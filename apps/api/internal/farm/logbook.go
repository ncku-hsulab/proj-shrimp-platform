package farm

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
)

// AlgaeOutput stores the field worksheet's observed figures. Missing counts are
// unknown. Never substitute container counts or a model estimate for volume.
type AlgaeOutput struct {
	Tube    *int     `json:"tube,omitempty" minimum:"0" maximum:"1000000000"`
	Flask   *int     `json:"flask,omitempty" minimum:"0" maximum:"1000000000"`
	Flab    *int     `json:"flab,omitempty" minimum:"0" maximum:"1000000000"`
	Cab     *int     `json:"cab,omitempty" minimum:"0" maximum:"1000000000"`
	UsedL   *float64 `json:"usedL,omitempty" minimum:"0" maximum:"1000000000"`
	Density string   `json:"density,omitempty" maxLength:"100" doc:"保留量測值與原單位"`
	Grade   string   `json:"grade,omitempty" enum:"A,B,C"`
}

type WorkStart struct {
	ID        string       `json:"id" format:"uuid"`
	Site      string       `json:"site" enum:"annan,hualien"`
	At        string       `json:"at" format:"date-time"`
	Kind      string       `json:"kind" enum:"handover,incident,maintenance,cleaning,visit,algae,preparation,other"`
	Title     string       `json:"title" minLength:"1" maxLength:"120"`
	Detail    string       `json:"detail" minLength:"1" maxLength:"4000"`
	Pond      string       `json:"pond,omitempty" maxLength:"24"`
	CycleID   string       `json:"cycleId,omitempty" maxLength:"64"`
	Equipment string       `json:"equipment,omitempty" maxLength:"400"`
	Due       string       `json:"due,omitempty" format:"date"`
	Done      bool         `json:"done"`
	Lot       string       `json:"lot,omitempty" maxLength:"80"`
	Unit      string       `json:"unit,omitempty" enum:"g,份,顆,塊,盒,包"`
	Output    *AlgaeOutput `json:"output,omitempty"`
}

type WorkUpdate struct {
	ID       string `json:"id" format:"uuid"`
	Version  int    `json:"version" minimum:"1"`
	At       string `json:"at" format:"date-time"`
	Action   string `json:"action" enum:"note,close,reopen,void,store,issue"`
	Detail   string `json:"detail" minLength:"1" maxLength:"4000"`
	Quantity *int   `json:"quantity,omitempty" minimum:"1" maximum:"1000000000"`
	Pond     string `json:"pond,omitempty" maxLength:"24" doc:"領用去向，不計入實際投餵"`
}

type WorkStep struct {
	ID       string `json:"id"`
	Actor    string `json:"actor"`
	At       string `json:"at" format:"date-time"`
	Recorded string `json:"recorded" format:"date-time"`
	Action   string `json:"action" enum:"start,note,close,reopen,void,store,issue"`
	Detail   string `json:"detail"`
	Quantity *int   `json:"quantity,omitempty"`
	Pond     string `json:"pond,omitempty"`
}

type WorkItem struct {
	Start   WorkStart  `json:"start"`
	Version int        `json:"version"`
	Updated string     `json:"updated" format:"date-time"`
	Status  string     `json:"status" enum:"open,done,void"`
	Stock   int        `json:"stock" doc:"目前可領庫存，整數依原單位"`
	Steps   []WorkStep `json:"steps" nullable:"false"`
}

type Logbook struct {
	Month string     `json:"month"`
	Site  string     `json:"site" enum:"annan,hualien"`
	Items []WorkItem `json:"items" nullable:"false" doc:"所選月份有作業及先前月份至今未結案的工作，含完整歷程和目前狀態"`
}

type WorkReceipt struct {
	ID        string `json:"id" doc:"原始工作單識別碼"`
	Duplicate bool   `json:"duplicate"`
}

func (o *AlgaeOutput) validate() error {
	if o == nil {
		return errors.New("請填藻房紀錄")
	}
	recorded := strings.TrimSpace(o.Density) != "" || o.Grade != "" || o.UsedL != nil
	if o.Grade != "" && o.Grade != "A" && o.Grade != "B" && o.Grade != "C" || textTooLong(100, o.Density) {
		return errors.New("請核對密度與飽滿度")
	}
	if o.UsedL != nil && (math.IsNaN(*o.UsedL) || *o.UsedL < 0 || *o.UsedL > 1e9) {
		return errors.New("取用量不可為負值或超過上限")
	}
	for _, n := range []*int{o.Tube, o.Flask, o.Flab, o.Cab} {
		if n == nil {
			continue
		}
		if *n < 0 || *n > 1e9 {
			return errors.New("容器數請填非負整數")
		}
		recorded = true
	}
	if !recorded {
		return errors.New("藻房紀錄至少需要一個觀測值")
	}
	return nil
}

func (w WorkStart) validate(tx *sql.Tx) error {
	if w.Site != "annan" && (w.Kind == "algae" || w.Kind == "preparation") {
		return errors.New("本場未啟用藻房或備餌庫存作業")
	}
	if strings.TrimSpace(w.Title) == "" || textTooLong(120, w.Title) || textTooLong(400, w.Equipment) {
		return errors.New("請核對工作標題及器具")
	}
	if w.Pond != "" {
		if _, err := pondState(tx, w.Site, w.Pond); err != nil {
			return err
		}
	}
	if w.CycleID != "" {
		var opened string
		err := tx.QueryRow("SELECT opened_at FROM cycles WHERE id=? AND site=? AND pond=?", w.CycleID, w.Site, w.Pond).Scan(&opened)
		if errors.Is(err, sql.ErrNoRows) || err == nil && opened > w.At {
			return errors.New("指定池期與場別、池位或時間不符")
		}
		if err != nil {
			return err
		}
	}
	if w.Due != "" {
		if _, err := time.Parse(time.DateOnly, w.Due); err != nil || w.Due < w.At[:10] {
			return errors.New("交辦期限不得早於登記的工作日")
		}
	}
	if w.Kind != "preparation" && (w.Lot != "" || w.Unit != "") {
		return errors.New("只有備餌單能指定庫存批號和單位")
	}
	if w.Kind != "algae" && w.Output != nil {
		return errors.New("藻房產量請另開藻房紀錄")
	}
	switch w.Kind {
	case "handover", "incident", "maintenance", "cleaning", "visit", "other":
	case "algae":
		return w.Output.validate()
	case "preparation":
		if w.Lot == "" || textTooLong(80, w.Lot) {
			return errors.New("請填寫備餌批號")
		}
		switch w.Unit {
		case "g", "份", "顆", "塊", "盒", "包":
		default:
			return errors.New("請指定備餌庫存單位")
		}
		var exists bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM work_items WHERE site=? AND lot=? COLLATE NOCASE AND status<>'void')", w.Site, w.Lot).Scan(&exists); err != nil {
			return err
		}
		if exists {
			return conflict("該場已有此備餌批號，請使用原始工作單")
		}
	default:
		return errors.New("請選擇場務類別")
	}
	return nil
}

func (s *Store) StartWork(ctx context.Context, a Actor, start WorkStart) (WorkReceipt, error) {
	return s.writeWork(ctx, a, start.ID, &start, WorkUpdate{ID: start.ID, Action: "start", At: start.At, Detail: start.Detail})
}

func (s *Store) UpdateWork(ctx context.Context, a Actor, id string, step WorkUpdate) (WorkReceipt, error) {
	if step.Action == "start" {
		return WorkReceipt{}, errors.New("請另建工作單")
	}
	return s.writeWork(ctx, a, id, nil, step)
}

// The task's version and balance are updated in the same transaction as the
// append-only log. Server-provided actor, timestamp and request identity survive retries.
func (s *Store) writeWork(ctx context.Context, a Actor, taskID string, start *WorkStart, step WorkUpdate) (WorkReceipt, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return WorkReceipt{}, err
	}
	defer tx.Rollback()
	saved, err := s.applyWork(tx, a, taskID, start, step)
	if err != nil {
		return WorkReceipt{}, err
	}
	return saved, tx.Commit()
}

func (s *Store) applyWork(tx *sql.Tx, a Actor, taskID string, start *WorkStart, step WorkUpdate) (WorkReceipt, error) {
	var empty WorkReceipt
	if a.Name == "" || a.Role != "operator" && a.Role != "admin" {
		return empty, ErrForbidden
	}
	if uuid.Validate(taskID) != nil || uuid.Validate(step.ID) != nil {
		return empty, errors.New("請提供有效場務識別碼")
	}
	now := s.now()
	at, err := time.Parse(time.RFC3339, step.At)
	if err != nil || at.Year() < 1900 || at.After(now.Add(time.Minute)) {
		return empty, errors.New("請核對實際作業時間")
	}
	if strings.TrimSpace(step.Detail) == "" || textTooLong(4000, step.Detail) {
		return empty, errors.New("請填寫工作內容或結果")
	}
	digest, err := json.Marshal(struct {
		ID     string
		Open   *WorkStart
		Change WorkUpdate
	}{taskID, start, step})
	if err != nil {
		return empty, err
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(digest))
	step.At = timestamp(at)
	var state workState
	if start != nil {
		state.site = start.Site
	} else {
		err = tx.QueryRow("SELECT site,category,status,stock,version,latest FROM work_items WHERE id=?", taskID).Scan(&state.site, &state.kind, &state.status, &state.stock, &state.version, &state.last)
		if errors.Is(err, sql.ErrNoRows) {
			return empty, errors.New("找不到這張場務單")
		}
		if err != nil {
			return empty, err
		}
	}
	if state.site != "annan" && state.site != "hualien" || !a.Allowed(state.site) {
		return empty, ErrForbidden
	}
	var by, prior string
	err = tx.QueryRow("SELECT actor,request_hash FROM work_steps WHERE id=?", step.ID).Scan(&by, &prior)
	if err == nil {
		if by != a.Name || prior != hash {
			return empty, conflict("識別碼已由不同內容使用")
		}
		return WorkReceipt{ID: taskID, Duplicate: true}, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return empty, err
	}
	if start != nil {
		start.At = step.At
		err = start.insert(tx)
	} else {
		err = state.update(tx, taskID, step)
	}
	if err != nil {
		return empty, err
	}
	_, err = tx.Exec(`INSERT INTO work_steps(id,task,at,recorded,actor,action,detail,quantity,pond,request_hash) VALUES (?,?,?,?,?,?,?,?,?,?)`,
		step.ID, taskID, step.At, timestamp(now), a.Name, step.Action, step.Detail, step.Quantity, step.Pond, hash)
	if err != nil {
		return empty, err
	}
	return WorkReceipt{ID: taskID}, nil
}

type workState struct {
	site, kind, status, last string
	stock, version           int
}

func (start *WorkStart) insert(tx *sql.Tx) error {
	start.Lot = strings.TrimSpace(start.Lot)
	start.Title = strings.TrimSpace(start.Title)
	if err := start.validate(tx); err != nil {
		return err
	}
	raw, err := json.Marshal(start)
	if err != nil {
		return err
	}
	status := "open"
	if start.Done {
		status = "done"
	}
	_, err = tx.Exec(`INSERT INTO work_items(id,site,pond,cycle_id,category,lot,began,latest,opening,version,status,stock)
   VALUES(?,?,NULLIF(?,''),NULLIF(?,''),?,?,?,?,?,1,?,0)`, start.ID, start.Site, start.Pond, start.CycleID, start.Kind, start.Lot, start.At, start.At, string(raw), status)
	return err
}

// A reply changes only this work item. An issue can reference a destination
// pond but never creates a feeding entry or edits a pond balance.
func (state workState) update(tx *sql.Tx, taskID string, step WorkUpdate) error {
	status, stock := state.status, state.stock
	if step.Version != state.version {
		return conflict("工作單已有新回覆，請核對最新狀態")
	}
	if step.At < state.last {
		return errors.New("回覆時間不得早於上一筆工作")
	}
	if status == "void" || status == "done" && step.Action != "reopen" && step.Action != "void" {
		return conflict("此單已經結束，請核對狀態")
	}
	if step.Action != "issue" && step.Pond != "" {
		return errors.New("只有領用才可指定目的池")
	}
	if step.Action != "issue" && step.Action != "store" && step.Quantity != nil {
		return errors.New("只有入庫或領用才可填寫數量")
	}
	switch step.Action {
	case "note":
	case "reopen":
		if status != "done" {
			return errors.New("此單尚未結案")
		}
		status = "open"
	case "close":
		if stock != 0 {
			return errors.New("尚有備餌庫存，請先核對領用紀錄")
		}
		status = "done"
	case "void":
		var hasStockHistory bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM work_steps WHERE task=? AND quantity IS NOT NULL)", taskID).Scan(&hasStockHistory); err != nil {
			return err
		}
		if hasStockHistory {
			return errors.New("已有出入庫紀錄，請保留原單並補充說明")
		}
		status = "void"
	case "store", "issue":
		if state.kind != "preparation" || step.Quantity == nil || *step.Quantity <= 0 || *step.Quantity > 1e9 {
			return errors.New("備餌單須填寫正整數數量")
		}
		if step.Action == "issue" {
			if step.Pond != "" {
				if _, err := pondState(tx, state.site, step.Pond); err != nil {
					return err
				}
			}
			if stock < *step.Quantity {
				return errors.New("本次領用超出此批可用庫存")
			}
			stock -= *step.Quantity
		} else {
			if stock > 1e9-*step.Quantity {
				return errors.New("此批庫存超過登記上限")
			}
			stock += *step.Quantity
		}
	default:
		return errors.New("請選擇場務操作")
	}
	_, err := tx.Exec("UPDATE work_items SET latest=?,version=version+1,status=?,stock=? WHERE id=?", step.At, status, stock, taskID)
	return err
}

func (s *Store) Logbook(ctx context.Context, site, month string) (Logbook, error) {
	first, err := time.ParseInLocation("2006-01", month, taipei)
	if err != nil || first.Year() < 1900 || first.After(s.now()) || site != "annan" && site != "hualien" {
		return Logbook{}, errors.New("請選擇有效場別和作業月份")
	}
	return read(ctx, s, func(tx *sql.Tx) (Logbook, error) {
		book := Logbook{Site: site, Month: month, Items: []WorkItem{}}
		start, end := timestamp(first), timestamp(first.AddDate(0, 1, 0))
		// Selected month activity plus carried open work. Show today's state and
		// the complete thread, without hiding earlier entries in an active lot.
		const filter = ` WHERE w.site=? AND w.began<? AND (w.status='open' OR EXISTS (
 SELECT 1 FROM work_steps x WHERE x.task=w.id AND x.at>=? AND x.at<?))`
		ids := map[string]int{}
		err := each(tx, `SELECT id,opening,status,stock,version,latest FROM work_items w`+filter+` ORDER BY latest DESC,id`, func(r *sql.Rows) error {
			var id, raw string
			var item WorkItem
			if err := r.Scan(&id, &raw, &item.Status, &item.Stock, &item.Version, &item.Updated); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(raw), &item.Start); err != nil {
				return err
			}
			item.Steps = []WorkStep{}
			ids[id] = len(book.Items)
			book.Items = append(book.Items, item)
			return nil
		}, site, end, start, end)
		if err != nil {
			return book, err
		}
		if len(ids) == 0 {
			return book, nil
		}
		err = each(tx, `SELECT s.task,s.id,s.actor,s.at,s.recorded,s.action,s.detail,s.quantity,s.pond FROM work_steps s
    JOIN work_items w ON w.id=s.task`+filter+` ORDER BY s.seq`, func(r *sql.Rows) error {
			var task string
			var v WorkStep
			if err := r.Scan(&task, &v.ID, &v.Actor, &v.At, &v.Recorded, &v.Action, &v.Detail, &v.Quantity, &v.Pond); err != nil {
				return err
			}
			i, ok := ids[task]
			if !ok {
				return errors.New("場務關聯不完整")
			}
			book.Items[i].Steps = append(book.Items[i].Steps, v)
			return nil
		}, site, end, start, end)
		return book, err
	})
}
