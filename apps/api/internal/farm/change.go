package farm

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

type Batch struct {
	Genes      string `json:"genes,omitempty" maxLength:"160"`
	ID         string `json:"id,omitempty"`
	Name       string `json:"name" minLength:"1" maxLength:"96"`
	Family     string `json:"family,omitempty" maxLength:"60"`
	Generation string `json:"generation,omitempty" maxLength:"32"`
	Mother     string `json:"mother,omitempty" maxLength:"48"`
	Father     string `json:"father,omitempty" maxLength:"48"`
	SpawnDate  string `json:"spawnDate,omitempty" maxLength:"10"`
	Method     string `json:"method,omitempty" maxLength:"64"`
	Stage      string `json:"stage,omitempty" maxLength:"32"`
	Raw        string `json:"raw,omitempty" maxLength:"160"`
	Sex        string `json:"sex,omitempty" enum:"mixed,male,female,unknown"`
	N5         int    `json:"n5,omitempty" minimum:"0" maximum:"1000000000"`
}

type Change struct {
	ID, Site, Pond, BatchID, CycleID, Actor, At string
	Sex                                         string
	affected                                    map[string]string
	stockChanged                                map[string]bool
}
type state struct {
	status, cycle, last string
	version             int
}

func pondState(tx *sql.Tx, site, code string) (state, error) {
	var p state
	err := tx.QueryRow("SELECT status,cycle_id,last_change,version FROM ponds WHERE site=? AND code=?", site, code).Scan(&p.status, &p.cycle, &p.last, &p.version)
	if errors.Is(err, sql.ErrNoRows) {
		return p, fmt.Errorf("找不到池缸 %s", code)
	}
	return p, err
}

func (c *Change) touch(pond, cycle string, stock bool) {
	if c.affected == nil {
		c.affected = map[string]string{}
		c.stockChanged = map[string]bool{}
	}
	c.affected[pond] = cycle
	if stock {
		c.stockChanged[pond] = true
	}
	if c.Pond == pond {
		c.CycleID = cycle
	}
}
func (c *Change) finish(tx *sql.Tx) error {
	for code := range c.affected {
		at := ""
		if c.stockChanged[code] {
			at = c.At
		}
		if _, err := tx.Exec("UPDATE ponds SET version=version+1,last_change=MAX(last_change,?) WHERE site=? AND code=?", at, c.Site, code); err != nil {
			return err
		}
	}
	return nil
}

// Stock events cannot reorder past allocations or silently change occupied periods.
// Daily observations instead resolve their actual period and holdings at event time.
func (c *Change) writable(tx *sql.Tx, pond string) (state, error) {
	p, err := pondState(tx, c.Site, pond)
	if err != nil {
		return p, err
	}
	if p.status == "disabled" {
		return p, errors.New(pond + " 已停用")
	}
	var latest string
	if err = tx.QueryRow(`SELECT COALESCE(MAX(t.at),'') FROM event_ponds t JOIN events e ON e.id=t.event_id
		WHERE t.site=? AND t.pond=? AND `+pondActivity("?"), c.Site, pond, p.cycle).Scan(&latest); err != nil {
		return p, err
	}
	if c.At < p.last || c.At < latest {
		return p, errors.New(pond + " 已有較晚的異動，請核對發生順序")
	}
	return p, nil
}
func (c *Change) ensureCycle(tx *sql.Tx, pond string) (string, error) {
	p, err := c.writable(tx, pond)
	if err != nil {
		return "", err
	}
	if p.status == "holding" {
		return "", errors.New(pond + " 目前蓄養中，請先恢復養殖")
	}
	if p.cycle == "" {
		p.cycle = uuid.NewString()
		if _, err = tx.Exec("INSERT INTO cycles(id,site,pond,opened_at) VALUES(?,?,?,?)", p.cycle, c.Site, pond, c.At); err != nil {
			return "", err
		}
		if _, err = tx.Exec("UPDATE ponds SET status='active',cycle_id=? WHERE site=? AND code=?", p.cycle, c.Site, pond); err != nil {
			return "", err
		}
	}
	c.touch(pond, p.cycle, true)
	return p.cycle, nil
}

func sexValue(s string) string {
	if s == "" {
		return "mixed"
	}
	return s
}

func (c *Change) leg(tx *sql.Tx, pond, batch, sex string, delta int, reason string) error {
	if delta == 0 || delta > 1e9 || delta < -1e9 {
		return errors.New("請填寫有效尾數")
	}
	if batch == "" {
		return errors.New("請先選擇批次")
	}
	sex = sexValue(sex)
	if sex != "mixed" && sex != "male" && sex != "female" && sex != "unknown" {
		return errors.New("請選擇有效的性別群組")
	}
	cycle, err := c.ensureCycle(tx, pond)
	if err != nil {
		return err
	}
	if delta > 0 && strings.HasPrefix(pond, "SP") {
		n, err := TaggedCount(tx, pond)
		if err != nil {
			return err
		}
		if n > 0 {
			return errors.New("已有待產母蝦，不可混入群體")
		}
	}
	if delta < 0 {
		var available int
		if err = tx.QueryRow("SELECT COALESCE(SUM(delta),0) FROM legs WHERE cycle_id=? AND batch_id=? AND sex=?", cycle, batch, sex).Scan(&available); err != nil {
			return err
		}
		if available < -delta {
			return fmt.Errorf("%s 此批群體僅餘 %d 尾，無法移出 %d 尾", pond, available, -delta)
		}
	}
	_, err = tx.Exec("INSERT INTO legs(event_id,at,site,pond,cycle_id,batch_id,sex,delta,reason) VALUES(?,?,?,?,?,?,?,?,?)", c.ID, c.At, c.Site, pond, cycle, batch, sex, delta, reason)
	return err
}

// Stock accepts an internal batch ID to split a single hatch among nursery tanks.
// External stocking never trusts a client-supplied batch ID.
func (c *Change) Stock(tx *sql.Tx, pond string, b Batch, count int) (string, error) {
	return c.stockLeg(tx, pond, b, count, "stock")
}
func (c *Change) stockLeg(tx *sql.Tx, pond string, b Batch, count int, reason string) (string, error) {
	b.Name = strings.TrimSpace(b.Name)
	b.Genes = strings.TrimSpace(b.Genes)
	if textTooLong(160, b.Genes) {
		return "", errors.New("基因欄位過長")
	}
	if b.Name == "" || count <= 0 || b.N5 < 0 {
		return "", errors.New("請填批次名稱與正數尾數")
	}
	if b.SpawnDate != "" {
		if _, err := time.Parse(time.DateOnly, b.SpawnDate); err != nil || b.SpawnDate > c.At[:10] {
			return "", errors.New("請核對產卵日期")
		}
	}
	if b.ID == "" {
		b.ID = uuid.NewString()
	}
	b.Sex = sexValue(b.Sex)
	var exists string
	err := tx.QueryRow("SELECT id FROM batches WHERE name=?", b.Name).Scan(&exists)
	if err == nil && exists != b.ID {
		return "", errors.New("批次名已使用。同批分缸請從來源池移出")
	}
	if errors.Is(err, sql.ErrNoRows) {
		_, err = tx.Exec("INSERT INTO batches(id,name,family,generation,mother,father,spawn_date,method,stage,raw,sex,n5) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", b.ID, b.Name, b.Family, b.Generation, b.Mother, b.Father, b.SpawnDate, b.Method, b.Stage, b.Raw, b.Sex, b.N5)
		if err == nil {
			err = profileOrigin(tx, c, b)
		}
	}
	if err != nil {
		return "", err
	}
	if err = c.leg(tx, pond, b.ID, b.Sex, count, reason); err != nil {
		return "", err
	}
	c.BatchID = b.ID
	return b.ID, nil
}
func (c *Change) Tag(tx *sql.Tx, pond, batchID string, n int) error {
	if n <= 0 {
		return errors.New("標記數量應大於零")
	}
	return c.leg(tx, pond, batchID, c.Sex, -n, "tag")
}
func (c *Change) TouchBrood(tx *sql.Tx, pond string, delta int) error {
	if delta > 0 {
		_, err := c.ensureCycle(tx, pond)
		return err
	}
	p, err := c.writable(tx, pond)
	if err != nil {
		return err
	}
	if delta < 0 && p.status != "active" {
		return errors.New("請先核對原缸狀態")
	}
	c.touch(pond, p.cycle, true)
	return nil
}
