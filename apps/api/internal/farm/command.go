package farm

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// The HTTP layer binds Data to one concrete request schema per route.
type Entry struct {
	PondOnly   bool   `json:"pondOnly,omitempty" doc:"明確指定盤點待核期間的池位紀錄，不開池或推定批次"`
	ID         string `json:"id" format:"uuid" doc:"此筆操作的固定識別碼，重試時沿用"`
	Site       string `json:"site" enum:"annan,hualien"`
	Pond       string `json:"pond" maxLength:"24" doc:"實際池缸，零實收時留空字串"`
	Version    int    `json:"version" minimum:"0"`
	At         string `json:"at" format:"date-time"`
	CycleID    string `json:"cycleId,omitempty" maxLength:"64"`
	BatchID    string `json:"batchId,omitempty" maxLength:"64"`
	Sex        string `json:"sex,omitempty" enum:"mixed,male,female,unknown"`
	Note       string `json:"note,omitempty" maxLength:"1000"`
	Supersedes string `json:"supersedes,omitempty" maxLength:"64" doc:"要訂正的原始作業，備註請填寫原因"`
}

type Payload struct {
	Observation *Observation  `json:"observation,omitempty"`
	Stock       *Stocking     `json:"stock,omitempty"`
	Move        *Movement     `json:"move,omitempty"`
	Receive     *Receipt      `json:"receive,omitempty"`
	Harvest     *Harvest      `json:"harvest,omitempty"`
	Lifecycle   *Lifecycle    `json:"lifecycle,omitempty"`
	Brood       *BroodCommand `json:"brood,omitempty"`
	Lab         *LabRecord    `json:"lab,omitempty"`
}
type LabRecord struct {
	Reference  string `json:"reference" minLength:"1" maxLength:"128"`
	Item       string `json:"item" minLength:"1" maxLength:"80"`
	Result     string `json:"result" enum:"pending,positive,negative,inconclusive,untested"`
	ReportDate string `json:"reportDate,omitempty" format:"date"`
}

type Command struct {
	Entry
	Payload
}
type Saved struct {
	ID        string `json:"id"`
	Summary   string `json:"summary"`
	BatchID   string `json:"batchId,omitempty"`
	Duplicate bool   `json:"duplicate"`
}
type Actor struct{ Name, Role, Site string }

func (a Actor) Allowed(site string) bool {
	return a.Name != "" && (a.Role == "operator" || a.Role == "admin" || a.Role == "sensor") && (a.Site == "" || a.Site == site)
}

var ErrConflict = errors.New("資料版本不符")
var ErrForbidden = errors.New("目前帳號無此操作權限")

func conflict(message string) error { return fmt.Errorf("%w，%s", ErrConflict, message) }

// Apply persists a change, the signed legs, sensor/manual provenance and the
// replay receipt in one transaction. A failed allocation never debits the source.
func (s *Store) Apply(ctx context.Context, a Actor, cmd Command) (Saved, error) {
	if !a.Allowed(cmd.Site) || a.Role == "sensor" && (cmd.Observation == nil || cmd.Observation.Water == nil || cmd.Supersedes != "") {
		return Saved{}, ErrForbidden
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Saved{}, err
	}
	defer tx.Rollback()
	result, err := s.apply(tx, a, cmd)
	if err != nil {
		return Saved{}, err
	}
	return result, tx.Commit()
}

func (s *Store) apply(tx *sql.Tx, a Actor, cmd Command) (Saved, error) {
	var saved Saved
	count := 0
	for _, ok := range []bool{cmd.Observation != nil, cmd.Stock != nil, cmd.Move != nil, cmd.Receive != nil, cmd.Harvest != nil, cmd.Lifecycle != nil, cmd.Brood != nil, cmd.Lab != nil} {
		if ok {
			count++
		}
	}
	if count != 1 {
		return saved, errors.New("每次請送出一種操作")
	}
	if uuid.Validate(cmd.ID) != nil {
		return saved, errors.New("請提供有效的作業識別碼")
	}
	body, err := json.Marshal(cmd)
	if err != nil {
		return saved, err
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(body))
	var hash, by string
	err = tx.QueryRow("SELECT id,summary,batch_id,request_hash,actor FROM events WHERE id=?", cmd.ID).Scan(&saved.ID, &saved.Summary, &saved.BatchID, &hash, &by)
	if err == nil {
		if hash != digest || by != a.Name {
			return Saved{}, conflict("作業代碼已被其他內容使用")
		}
		saved.Duplicate = true
		return saved, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return saved, err
	}
	if cmd.Supersedes != "" && (strings.TrimSpace(cmd.Note) == "" || cmd.Observation == nil && cmd.Lab == nil) {
		return saved, errors.New("更正僅適用日常或送檢紀錄，請註明原因")
	}
	when, err := time.Parse(time.RFC3339, cmd.At)
	now := s.now()
	if err != nil || when.After(now.Add(time.Minute)) || when.Year() < 1900 {
		return saved, errors.New("請核對發生日期與時間，不可預填未發生的作業")
	}
	var p state
	noArrival := cmd.Receive != nil && cmd.Receive.Received == 0
	if noArrival {
		if cmd.Pond != "" || cmd.CycleID != "" || len(cmd.Receive.Destinations) != 0 {
			return saved, errors.New("零實收只登交接單，請清空接收池")
		}
	} else {
		p, err = pondState(tx, cmd.Site, cmd.Pond)
		if err != nil {
			return saved, err
		}
	}
	if cmd.Version != p.version {
		return saved, conflict(cmd.Pond + " 已有新紀錄，請重新核對後再送出")
	}
	if cmd.CycleID != "" && cmd.CycleID != p.cycle {
		return saved, conflict("池期已改變，請回到原池期核對")
	}
	c := Change{ID: cmd.ID, Site: cmd.Site, Pond: cmd.Pond, BatchID: cmd.BatchID, CycleID: p.cycle, Actor: a.Name, At: timestamp(when), Sex: cmd.Sex}
	if x := cmd.Lab; x != nil && x.ReportDate != "" {
		if _, err := time.Parse(time.DateOnly, x.ReportDate); err != nil {
			return saved, errors.New("請填寫有效的報告日")
		}
		if x.ReportDate < c.At[:10] || x.ReportDate > now.In(taipei).Format(time.DateOnly) {
			return saved, errors.New("報告日不可早於送檢日或晚於今日（台北時間）")
		}
	}
	if !noArrival {
		c.touch(cmd.Pond, p.cycle, false)
	}
	if cmd.PondOnly {
		if err := validatePondOnly(tx, a, cmd); err != nil {
			return saved, err
		}
	}
	if cmd.Observation != nil {
		if cmd.Site == "hualien" && cmd.Observation.Check != nil {
			return saved, errors.New("花蓮育成作業不含育苗鏡檢")
		}
		cmd.Observation, err = bindMaterials(tx, cmd)
		if err != nil {
			return saved, err
		}
	}
	kind, summary, slot, err := c.execute(tx, cmd, p, when)
	if err != nil {
		return saved, err
	}
	if cmd.PondOnly {
		summary = "池位紀錄 · " + summary
		// With no cycle, meal and month uniqueness must still be local to this pond.
		if slot != "" {
			slot += "/" + c.Site + "/" + c.Pond
		}
	}
	if cmd.Supersedes != "" {
		res, err := tx.Exec("UPDATE events SET replaced_by=? WHERE id=? AND cycle_id=? AND kind=? AND replaced_by='' AND source='manual' AND batch_id=? AND site=? AND pond=?", c.ID, cmd.Supersedes, c.CycleID, kind, c.BatchID, c.Site, c.Pond)
		if err != nil {
			return saved, err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return saved, err
		}
		if n != 1 {
			return saved, conflict("原作業已更正、不同批次或無法替換")
		}
	}
	if slot != "" {
		var n int
		if err = tx.QueryRow("SELECT COUNT(*) FROM events WHERE cycle_id=? AND kind=? AND slot=? AND replaced_by=''", c.CycleID, kind, slot).Scan(&n); err != nil {
			return saved, err
		}
		if n > 0 {
			return saved, conflict("該日餐次或月份已有紀錄，請由原紀錄更正")
		}
	}
	data, err := json.Marshal(cmd.Payload)
	if err != nil {
		return saved, err
	}
	source := "manual"
	if a.Role == "sensor" {
		source = "sensor"
	}
	_, err = tx.Exec(`INSERT INTO events(id,actor,source,site,pond,cycle_id,batch_id,kind,at,recorded,summary,note,payload,supersedes,slot,request_hash)
 VALUES(?,?,?,?,NULLIF(?,''),?,?,?,?,?,?,?,?,?,?,?)`, c.ID, c.Actor, source, c.Site, c.Pond, c.CycleID, c.BatchID, kind, c.At, timestamp(now), summary, cmd.Note, string(data), cmd.Supersedes, slot, digest)
	if err != nil {
		return saved, err
	}
	for code, cycle := range c.affected {
		if _, err = tx.Exec("INSERT INTO event_ponds(event_id,site,pond,cycle_id,at) VALUES(?,?,?,?,?)", c.ID, c.Site, code, cycle, c.At); err != nil {
			return saved, err
		}
	}
	if err = c.finish(tx); err != nil {
		return saved, err
	}
	return Saved{ID: c.ID, Summary: summary, BatchID: c.BatchID}, nil
}

func (c *Change) execute(tx *sql.Tx, cmd Command, p state, when time.Time) (kind, summary, slot string, err error) {
	switch {
	case cmd.Observation != nil || cmd.Lab != nil:
		kind, summary, slot, err = c.observe(tx, cmd, p, when)
	case cmd.Stock != nil:
		if !validBasis(cmd.Stock.Basis) || cmd.Stock.Batch.ID != "" || cmd.BatchID != "" {
			return "", "", "", errors.New("請核對放養方式，既有批次請用移缸")
		}
		_, err = c.Stock(tx, cmd.Pond, cmd.Stock.Batch, cmd.Stock.Count)
		kind = "stock"
		summary = fmt.Sprintf("放養 %s · %d 尾", cmd.Stock.Batch.Name, cmd.Stock.Count)
	case cmd.Move != nil:
		kind = "move"
		summary, err = c.move(tx, *cmd.Move, cmd.Note)
	case cmd.Receive != nil:
		kind = "receive"
		summary, err = c.receive(tx, *cmd.Receive)
	case cmd.Harvest != nil:
		kind = "harvest"
		summary, err = c.harvest(tx, *cmd.Harvest)
	case cmd.Lifecycle != nil:
		if cmd.BatchID != "" {
			return "", "", "", errors.New("池況異動不指定批次")
		}
		kind = "lifecycle"
		summary, err = c.lifecycle(tx, *cmd.Lifecycle)
	case cmd.Brood != nil:
		if p.status == "disabled" || p.status == "holding" {
			if err := cmd.Brood.checkInactiveBucket(tx, c.Pond); err != nil {
				return "", "", "", err
			}
		}
		kind = "brood"
		summary, err = ApplyBrood(tx, *cmd.Brood, c)
	default:
		err = errors.New("請選擇作業")
	}
	return
}

func observationStatusAt(tx *sql.Tx, cycle, at string, order int64) (string, error) {
	var action string
	err := tx.QueryRow(`SELECT json_extract(payload,'$.lifecycle.action') FROM events
		WHERE cycle_id=? AND (at,seq)<(?,?) AND kind='lifecycle'
		ORDER BY at DESC,seq DESC LIMIT 1`, cycle, at, order).Scan(&action)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", err
	}
	if action == "hold" {
		return "holding", nil
	}
	return "active", nil
}

func (c *Change) observe(tx *sql.Tx, cmd Command, p state, when time.Time) (string, string, string, error) {
	var opened string
	if !cmd.PondOnly {
		if err := tx.QueryRow("SELECT opened_at FROM cycles WHERE id=?", p.cycle).Scan(&opened); err != nil || c.At < opened {
			return "", "", "", errors.New("發生時間不在目前池期，請核對日期與原池期")
		}
	}
	order, err := observationOrder(tx, cmd.Supersedes, c.At)
	if err != nil {
		return "", "", "", err
	}
	if c.BatchID != "" {
		// A mixed or unclassified group can yield a sex-specific sample.
		// A batch represented solely by the opposite sex cannot.
		sex := ""
		if o := cmd.Observation; o != nil && o.Sample != nil && (o.Sample.Sex == "male" || o.Sample.Sex == "female") {
			sex = o.Sample.Sex
		}
		var n int
		if err := tx.QueryRow(`SELECT COALESCE(SUM(l.delta),0) FROM legs l JOIN events e ON e.id=l.event_id
			WHERE l.cycle_id=? AND l.batch_id=? AND (l.at,e.seq)<(?,?)
			AND (?='' OR l.sex IN (?, 'mixed','unknown'))`, p.cycle, c.BatchID, c.At, order, sex, sex).Scan(&n); err != nil {
			return "", "", "", err
		}
		if n <= 0 {
			return "", "", "", errors.New("此時本池沒有該群體，請核對批次、性別與時間")
		}
	}
	status := p.status
	// While holding, only water may be added. For other records a revision
	// must start and end in active periods of this same cycle.
	if status == "holding" && cmd.Supersedes != "" && (cmd.Observation == nil || cmd.Observation.Water == nil) {
		var originalAt string
		var originalOrder int64
		err := tx.QueryRow(`SELECT old.at,`+effectiveSeq("old")+` FROM events old
			WHERE old.id=? AND old.cycle_id=? AND old.source='manual' AND old.replaced_by=''`,
			cmd.Supersedes, p.cycle).Scan(&originalAt, &originalOrder)
		if errors.Is(err, sql.ErrNoRows) {
			return "", "", "", conflict("請選擇本池期尚未更正的人工紀錄")
		}
		if err != nil {
			return "", "", "", err
		}
		status, err = observationStatusAt(tx, p.cycle, originalAt, originalOrder)
		if err != nil {
			return "", "", "", err
		}
	}
	if status == "active" {
		status, err = observationStatusAt(tx, p.cycle, c.At, order)
		if err != nil {
			return "", "", "", err
		}
	}
	if x := cmd.Lab; x != nil {
		if (!cmd.PondOnly && status != "active") || strings.TrimSpace(x.Item) == "" || strings.TrimSpace(x.Reference) == "" {
			return "", "", "", errors.New("請核對池況、檢測項目和送檢編號")
		}
		return "lab", x.Item + " · " + x.Reference, "", nil
	}
	o := cmd.Observation
	var kind string
	if cmd.PondOnly {
		kind, err = o.validateFields(c.Site)
	} else {
		kind, err = o.Validate(c.Site, status)
	}
	if err != nil {
		return "", "", "", err
	}
	if (o.Water != nil || o.Feed != nil || o.Additive != nil) && c.BatchID != "" {
		return "", "", "", errors.New("水質、投餵與添加劑以池缸為單位，無須指定批次")
	}
	var slot string
	if f := o.Feed; f != nil {
		day, err := f.WorkingDay(c.Site, when)
		if err != nil {
			return "", "", "", err
		}
		if !cmd.PondOnly && day < opened[:10] {
			return "", "", "", errors.New("作業日不可早於開養日")
		}
		slot = fmt.Sprintf("%s/%d", day, f.Meal)
	}
	if j := o.Journal; j != nil && j.Kind == "monthly" {
		slot = c.At[:7]
	}
	return kind, describe(*o), slot, nil
}

func describe(o Observation) string {
	var words []string
	switch {
	case o.Water != nil:
		x := o.Water
		for _, metric := range []struct {
			f      *float64
			format string
		}{{x.Temperature, "%g °C"}, {x.PH, "pH %g"}, {x.Oxygen, "溶氧 %g mg/L"}, {x.Salinity, "鹽度 %g ppt"}, {x.KH, "KH %g"}, {x.TAN, "TAN %g"}, {x.Nitrite, "亞硝酸 %g"}} {
			if metric.f != nil {
				words = append(words, fmt.Sprintf(metric.format, *metric.f))
			}
		}
		if x.Color != "" {
			words = append(words, x.Color)
		}
		if len(words) == 0 {
			words = append(words, "水質量測")
		}
	case o.Additive != nil:
		x := o.Additive
		words = append(words, fmt.Sprintf("%s %g %s", x.Code, x.Amount, x.Unit))
		if x.Lot != "" {
			words = append(words, "批號 "+x.Lot)
		}
	case o.Feed != nil:
		if o.Feed.Stopped {
			return "停餌"
		}
		if o.Feed.Meal > 0 {
			words = append(words, fmt.Sprintf("第 %d 餐", o.Feed.Meal))
		}
		for _, l := range o.Feed.Lines {
			if l.Offered != nil {
				words = append(words, fmt.Sprintf("%s %g %s", l.Code, *l.Offered, l.Unit))
			} else {
				words = append(words, l.Code+" 未記實投")
			}
		}
	case o.Sample != nil:
		if o.Sample.TotalWeightG != nil && o.Sample.SampleCount != nil {
			words = append(words, fmt.Sprintf("抽樣 %d 尾 · 均重 %.2f g", *o.Sample.SampleCount, *o.Sample.TotalWeightG/float64(*o.Sample.SampleCount)))
		}
		if x := o.Sample.EstimatedCount; x != nil {
			words = append(words, fmt.Sprintf("推估 %d 尾", *x))
		}
	case o.Check != nil:
		words = append(words, "鏡檢")
		for _, v := range o.Check.Stages {
			if v.Percent == nil {
				words = append(words, v.Stage)
			} else {
				words = append(words, fmt.Sprintf("%s %g%%", v.Stage, *v.Percent))
			}
		}
		if o.Check.Activity != "" {
			words = append(words, o.Check.Activity)
		}
	case o.Journal != nil:
		words = append(words, o.Journal.Text)
	}
	s := strings.Join(words, " · ")
	if utf8.RuneCountInString(s) > 100 {
		return string([]rune(s)[:100]) + "…"
	}
	return s
}
