package farm

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

type Stocking struct {
	Batch Batch  `json:"batch"`
	Count int    `json:"count" minimum:"1" maximum:"1000000000"`
	Basis string `json:"basis" enum:"counted,estimated,weighed"`
}

type Allocation struct {
	Pond    string `json:"pond" minLength:"1" maxLength:"24"`
	Count   int    `json:"count" minimum:"1" maximum:"1000000000"`
	Version int    `json:"version" minimum:"0"`
	Sex     string `json:"sex,omitempty" enum:"male,female,mixed,unknown"`
}

type Movement struct {
	Reason       string       `json:"reason" enum:"transfer,retain,separate,loss,send"`
	Count        int          `json:"count" minimum:"1" maximum:"1000000000"`
	Basis        string       `json:"basis" enum:"counted,estimated,weighed"`
	Destinations []Allocation `json:"destinations,omitempty" nullable:"false" maxItems:"50"`
	Stage        string       `json:"stage,omitempty" maxLength:"24"`
	BagWeightG   *float64     `json:"bagWeightG,omitempty" exclusiveMinimum:"0"`
	MeanWeightG  *float64     `json:"meanWeightG,omitempty" exclusiveMinimum:"0"`
}
type Receipt struct {
	ShipmentID    string       `json:"shipmentId" minLength:"1"`
	Received      int          `json:"received" minimum:"0" maximum:"1000000000"`
	ReceivedStage string       `json:"receivedStage,omitempty" maxLength:"24" doc:"收方實際觀察到的階段，零實收或未觀察請留空"`
	Basis         string       `json:"basis" enum:"counted,estimated,weighed"`
	Destinations  []Allocation `json:"destinations" nullable:"false" maxItems:"50"`
	Explanation   string       `json:"explanation,omitempty" maxLength:"800"`
}
type Harvest struct {
	Count       int      `json:"count" minimum:"1" maximum:"1000000000"`
	MeanWeightG float64  `json:"meanWeightG" exclusiveMinimum:"0"`
	Destination string   `json:"destination" minLength:"1" maxLength:"120"`
	Purpose     string   `json:"purpose" enum:"food,breeding,export,other"`
	Boxes       *int     `json:"boxes,omitempty" minimum:"0"`
	WeightKg    *float64 `json:"weightKg,omitempty" exclusiveMinimum:"0"`
}
type Lifecycle struct {
	Groups []Stocking `json:"groups,omitempty" maxItems:"32"`
	Action string     `json:"action" enum:"hold,resume,close,disable,enable,inventory,vacant"`
	Reason string     `json:"reason,omitempty" maxLength:"400"`
}

func (c *Change) allocate(tx *sql.Tx, dest []Allocation, total int, reason string) error {
	sum := 0
	seen := map[string]bool{}
	for _, d := range dest {
		sex := d.Sex
		if sex == "" {
			sex = sexValue(c.Sex)
		}
		if (reason != "receive" && d.Pond == c.Pond && !(reason == "separate" && sex != sexValue(c.Sex))) || seen[d.Pond+"/"+sex] {
			return errors.New("請核對來源、目的地與性別，勿重複選取同一組")
		}
		seen[d.Pond+"/"+sex] = true
		if d.Count <= 0 {
			return errors.New("各池移入尾數必須大於零")
		}
		if (sexValue(c.Sex) == "male" || sexValue(c.Sex) == "female") && sex != c.Sex {
			return errors.New("已區分性別的群體不可直接改性別")
		}
		p, err := c.writable(tx, d.Pond)
		if err != nil {
			return err
		}
		if p.version != d.Version {
			return conflict(d.Pond + " 已有新紀錄，請重新核對目的池")
		}
		if err = c.leg(tx, d.Pond, c.BatchID, sex, d.Count, reason); err != nil {
			return err
		}
		sum += d.Count
	}
	if sum != total {
		return fmt.Errorf("分配合計 %d 尾，應為 %d 尾，請重新核對", sum, total)
	}
	return nil
}
func validBasis(s string) bool { return s == "counted" || s == "estimated" || s == "weighed" }

func (c *Change) move(tx *sql.Tx, m Movement, note string) (string, error) {
	if m.Count < 1 || !validBasis(m.Basis) {
		return "", errors.New("請核對移出尾數與依據")
	}
	if (m.MeanWeightG == nil) != (m.BagWeightG == nil) {
		return "", errors.New("請同時提供袋重與均重")
	}
	if err := c.leg(tx, c.Pond, c.BatchID, c.Sex, -m.Count, m.Reason); err != nil {
		return "", err
	}
	switch m.Reason {
	case "transfer", "retain", "separate":
		if m.Reason == "retain" && c.Site != "annan" {
			return "", errors.New("保種請於安南登記")
		}
		if err := c.allocate(tx, m.Destinations, m.Count, m.Reason); err != nil {
			return "", err
		}
		var names []string
		for _, d := range m.Destinations {
			names = append(names, fmt.Sprintf("%s %d 尾", d.Pond, d.Count))
		}
		return map[string]string{"transfer": "移缸", "retain": "留種", "separate": "分群"}[m.Reason] + " → " + strings.Join(names, "、"), nil
	case "loss":
		if len(m.Destinations) != 0 || strings.TrimSpace(note) == "" {
			return "", errors.New("減損請填寫原因，不指定移入池")
		}
		return fmt.Sprintf("減損 %d 尾", m.Count), nil
	case "send":
		if len(m.Destinations) != 0 {
			return "", errors.New("送出時由收方決定分池")
		}
		target := "hualien"
		label := "花蓮"
		if c.Site == "hualien" {
			target = "annan"
			label = "安南"
		}
		_, err := tx.Exec("INSERT INTO shipments(id,at,source,pond,target,batch_id,sex,sent,note,basis,sender) VALUES(?,?,?,?,?,?,?,?,?,?,?)", c.ID, c.At, c.Site, c.Pond, target, c.BatchID, sexValue(c.Sex), m.Count, note, m.Basis, c.Actor)
		return fmt.Sprintf("送往%s · %d 尾", label, m.Count), err
	}
	return "", errors.New("請選擇移出原因")
}

func (c *Change) receive(tx *sql.Tx, r Receipt) (string, error) {
	var target, at, arrived, batch, sex string
	var sent int
	err := tx.QueryRow("SELECT target,batch_id,sent,at,arrived_at,sex FROM shipments WHERE id=?", r.ShipmentID).Scan(&target, &batch, &sent, &at, &arrived, &sex)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && target != c.Site) {
		return "", errors.New("交接單不存在或收方不符")
	}
	if err != nil {
		return "", err
	}
	if c.BatchID != "" && c.BatchID != batch || c.Sex != "" && c.Sex != sex {
		return "", errors.New("收貨群體與交接單的批次或性別不符")
	}
	c.BatchID, c.Sex = batch, sex
	if arrived != "" {
		return "", conflict("此交接單已簽收")
	}
	if c.At < at {
		return "", errors.New("到貨時間不可早於送出時間")
	}
	if r.Received < 0 || !validBasis(r.Basis) {
		return "", errors.New("請核對實收量與計數方式")
	}
	if r.Received == 0 && r.ReceivedStage != "" {
		return "", errors.New("零實收請勿填寫到池階段")
	}
	if textTooLong(24, r.ReceivedStage) || r.ReceivedStage != "" && strings.TrimSpace(r.ReceivedStage) == "" {
		return "", errors.New("到池階段請留空或填寫 24 字以內的觀測")
	}
	if r.Received != sent && strings.TrimSpace(r.Explanation) == "" {
		return "", errors.New("實收與送出有差異，請註明情況，不明可填待核")
	}
	if r.Received > 0 && (len(r.Destinations) == 0 || r.Destinations[0].Pond != c.Pond) {
		return "", errors.New("請選擇實際接收池")
	}
	if err = c.allocate(tx, r.Destinations, r.Received, "receive"); err != nil {
		return "", err
	}
	_, err = tx.Exec("UPDATE shipments SET received=?,arrived_at=?,receipt=?,explanation=?,receiver=? WHERE id=?", r.Received, c.At, c.ID, r.Explanation, c.Actor, r.ShipmentID)
	return fmt.Sprintf("簽收 %d 尾 · 差額 %+d", r.Received, r.Received-sent), err
}
func (c *Change) harvest(tx *sql.Tx, h Harvest) (string, error) {
	if h.Count <= 0 || h.MeanWeightG <= 0 || strings.TrimSpace(h.Destination) == "" {
		return "", errors.New("請填寫收成尾數、均重與去向")
	}
	if err := c.leg(tx, c.Pond, c.BatchID, c.Sex, -h.Count, "harvest"); err != nil {
		return "", err
	}
	return fmt.Sprintf("收成 %d 尾 · %g g／尾 → %s", h.Count, h.MeanWeightG, h.Destination), nil
}
func (c *Change) lifecycle(tx *sql.Tx, l Lifecycle) (string, error) {
	if l.Action == "inventory" || l.Action == "vacant" {
		return c.confirmInventory(tx, l)
	}
	if len(l.Groups) > 0 {
		return "", errors.New("只有首次盤點可填寫在池群體")
	}
	var p state
	var err error
	if l.Action == "enable" {
		p, err = pondState(tx, c.Site, c.Pond)
		if err == nil && c.At < p.last {
			return "", errors.New("不可早於停用時間")
		}
	} else {
		p, err = c.writable(tx, c.Pond)
	}
	if err != nil {
		return "", err
	}
	if c.Site == "annan" && (l.Action == "hold" || l.Action == "close") {
		pending, err := AwaitingBroodReturn(tx, c.Pond)
		if err != nil {
			return "", err
		}
		if pending {
			return "", errors.New("尚有母蝦待回原缸，請完成往返再變更池況")
		}
	}
	status, summary := "", ""
	cycle := p.cycle
	switch l.Action {
	case "hold":
		if p.status == "active" {
			status = "holding"
			summary = "轉為蓄養"
		}
	case "resume":
		if p.status == "holding" {
			status = "active"
			summary = "恢復養殖"
		}
	case "disable":
		if p.status == "empty" {
			status = "disabled"
			summary = "停用池位"
		}
	case "enable":
		if p.status == "disabled" {
			status = "empty"
			summary = "啟用池位"
		}
	case "close":
		if p.cycle == "" || strings.TrimSpace(l.Reason) == "" {
			return "", errors.New("請選擇有效池期並填寫清池原因")
		}
		var balance int
		if err = tx.QueryRow("SELECT COALESCE(SUM(delta),0) FROM legs WHERE cycle_id=?", cycle).Scan(&balance); err != nil {
			return "", err
		}
		n, err := TaggedCount(tx, c.Pond)
		if err != nil {
			return "", err
		}
		if balance+n > 0 {
			return "", fmt.Errorf("尚有 %d 尾群體、%d 尾個體，請先記錄收成、移出或減損", balance, n)
		}
		var entries string
		if err = tx.QueryRow("SELECT COALESCE(json_group_array(event_id),'[]') FROM event_ponds WHERE cycle_id=?", cycle).Scan(&entries); err != nil {
			return "", err
		}
		snapshot, err := json.Marshal(map[string]any{"entries": json.RawMessage(entries), "version": p.version, "status": p.status, "closedBy": c.Actor})
		if err != nil {
			return "", err
		}
		if _, err = tx.Exec("UPDATE cycles SET closed_at=?,close_note=?,snapshot=? WHERE id=?", c.At, l.Reason, string(snapshot), cycle); err != nil {
			return "", err
		}
		status = "empty"
		cycle = ""
		summary = "清池封存 · " + l.Reason
	}
	if status == "" {
		return "", errors.New("目前池況不能執行這項操作")
	}
	c.touch(c.Pond, p.cycle, true)
	_, err = tx.Exec("UPDATE ponds SET status=?,cycle_id=? WHERE site=? AND code=?", status, cycle, c.Site, c.Pond)
	return summary, err
}
