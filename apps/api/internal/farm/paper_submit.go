package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Checklist numbers describe what staff saw. They never create a movement
// or amend the balance. Keep unclassified animals and missing counts distinct.
func (r PaperReading) checklist() (string, error) {
	parts := []string{"紙本巡檢"}
	for _, item := range []struct {
		label string
		n     *int
	}{
		{"在池", r.Count}, {"母", r.FemaleCount}, {"公", r.MaleCount},
		{"脫殼", r.Molts}, {"死亡", r.Deaths},
	} {
		if item.n == nil {
			continue
		}
		if *item.n < 0 || *item.n > 1_000_000_000 {
			return "", errors.New("巡檢隻數請填寫非負整數並核對範圍")
		}
		parts = append(parts, fmt.Sprintf("%s %d 隻", item.label, *item.n))
	}
	if r.Count != nil {
		if r.FemaleCount != nil && *r.FemaleCount > *r.Count || r.MaleCount != nil && *r.MaleCount > *r.Count {
			return "", errors.New("母蝦或公蝦隻數不可超過在池總數")
		}
		if r.FemaleCount != nil && r.MaleCount != nil && *r.FemaleCount+*r.MaleCount != *r.Count {
			return "", errors.New("請核對公母隻數加總與在池總數")
		}
	}
	for _, item := range []struct{ code, value string }{{"M", r.ResidualM}, {"K", r.ResidualK}} {
		switch item.value {
		case "yes":
			parts = append(parts, item.code+" 有殘餌")
		case "no":
			parts = append(parts, item.code+" 無殘餌")
		case "":
		default:
			return "", errors.New("殘餌請核對有無，未確認時留空並將原記號寫入備註")
		}
	}
	if len(parts) == 1 && r.Note == "" {
		return "", errors.New("請填寫巡檢觀察或原紙記號")
	}
	return strings.Join(parts, " · "), nil
}

func (r PaperReading) payload(f PaperForm, row PaperRow) (Payload, error) {
	water := r.Temperature != nil || r.PH != nil || r.Oxygen != nil || r.Salinity != nil
	feed := r.OfferedG != nil || r.Stopped != nil
	checklist := r.Count != nil || r.FemaleCount != nil || r.MaleCount != nil || r.Molts != nil ||
		r.Deaths != nil || r.ResidualM != "" || r.ResidualK != ""
	if water && f.Kind != "water" || feed && f.Kind != "feed" || r.WeightG != nil && f.Kind != "weigh" || checklist && f.Kind != "checklist" {
		return Payload{}, errors.New("讀值與紙單種類不符，請核對欄位")
	}
	var o Observation
	switch f.Kind {
	case "water":
		o.Water = &Water{Kind: "routine", Temperature: r.Temperature, PH: r.PH, Oxygen: r.Oxygen, Salinity: r.Salinity}
	case "feed":
		mode := "daily"
		if f.Site == "annan" {
			mode = "meal"
		}
		o.Feed = &Feed{
			Day: f.Date, Mode: mode, Meal: f.Meal, Stopped: r.Stopped != nil && *r.Stopped,
			Lines: []FeedLine{{Code: f.FeedCode, Unit: "g", Offered: r.OfferedG}},
		}
	case "weigh":
		return Payload{Brood: &BroodCommand{Action: "observe", Tag: row.Tag, WeightG: r.WeightG, Note: r.Note}}, nil
	case "checklist":
		text, err := r.checklist()
		if err != nil {
			return Payload{}, err
		}
		o.Journal = &Journal{Kind: "operation", Text: text}
	default:
		return Payload{}, errors.New("無法辨識紙單種類")
	}
	return Payload{Observation: &o}, nil
}

func (f PaperForm) observedAt(x PaperSubmit) (string, error) {
	if !x.Confirmed || len(x.Rows) < 1 || len(x.Rows) > len(f.Rows) {
		return "", errors.New("請核對原紙並確認至少一列讀值")
	}
	when, err := time.Parse(time.RFC3339, x.At)
	if err != nil {
		return "", errors.New("請核對觀測時間")
	}
	at := timestamp(when)
	if f.At != "" && f.At != at {
		return "", conflict("本紙單已有入帳資料，請沿用原觀測時間")
	}
	if f.Kind == "feed" {
		if _, err := (Feed{Day: f.Date}).WorkingDay(f.Site, when); err != nil {
			return "", err
		}
	} else if at[:10] != f.Date {
		return "", errors.New("觀測時間必須在紙單作業日內（台北時間）")
	}
	return at, nil
}

// An old eye tag can be reused after retirement. A matching tag, pond and
// even batch do not establish that this is still the animal on the sheet.
func (r PaperRow) verifyAnimal(tx *sql.Tx) error {
	var present bool
	err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM brood_animals
		WHERE id=? AND tag=? AND batch_id=? AND pond=? AND retired_at IS NULL)`,
		r.AnimalID, r.Tag, r.BatchID, r.Pond).Scan(&present)
	if err != nil {
		return err
	}
	if !present {
		return conflict("原眼標個體已移出、退場或換綁，請先核對原單")
	}
	return nil
}

func (s *Store) postPaperRow(tx *sql.Tx, a Actor, f PaperForm, r PaperReading, prior int) error {
	row := f.Rows[r.Index]
	r.Note = strings.TrimSpace(r.Note)
	if r.Version < 0 || textTooLong(1000, r.Note) {
		return errors.New("請核對池版本與備註長度")
	}
	if row.Reading != nil {
		// Version is the operator's concurrency check, not a measured value.
		// A successful retry keeps the first operator, event ID and version.
		r.Version = row.Reading.Version
		if !reflect.DeepEqual(*row.Reading, r) {
			return conflict("此列已入帳且讀值不同，請查閱原紀錄")
		}
		return nil
	}
	if f.Kind == "weigh" {
		if err := row.verifyAnimal(tx); err != nil {
			return err
		}
	}
	payload, err := r.payload(f, row)
	if err != nil {
		return err
	}
	// All submitted rows for a pond carry its version before this transaction.
	// Only successful, newly inserted siblings can advance it within the batch.
	entry := Entry{ID: uuid.NewString(), Site: f.Site, Pond: row.Pond, CycleID: row.CycleID,
		BatchID: row.BatchID, At: f.At, Version: r.Version + prior, Note: r.Note}
	saved, err := s.apply(tx, a, Command{Entry: entry, Payload: payload})
	if err != nil {
		return err
	}
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	result, err := tx.Exec(`UPDATE paper_rows SET entry_id=?,reading=?
		WHERE paper_id=? AND row_index=? AND entry_id IS NULL`, saved.ID, string(raw), f.ID, r.Index)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return conflict("此列已入帳，請重新核對紙單")
	}
	return nil
}

func (s *Store) SubmitPaper(ctx context.Context, a Actor, id string, x PaperSubmit) (PaperForm, error) {
	var empty PaperForm
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return empty, err
	}
	defer tx.Rollback()
	form, err := paperByID(tx, a, id)
	if err != nil {
		return empty, err
	}
	at, err := form.observedAt(x)
	if err != nil {
		return empty, err
	}
	if form.At == "" {
		if _, err = tx.Exec("UPDATE paper_forms SET observed_at=? WHERE id=?", at, form.ID); err != nil {
			return empty, err
		}
		form.At = at
	}
	seen := make(map[int]bool)
	posted := make(map[string]int)
	for _, reading := range x.Rows {
		i := reading.Index
		if i < 0 || i >= len(form.Rows) || seen[i] {
			return empty, errors.New("列號超出原紙單範圍或同列重複，這次未新增紀錄")
		}
		seen[i] = true
		row := form.Rows[i]
		if err := s.postPaperRow(tx, a, form, reading, posted[row.Pond]); err != nil {
			return empty, fmt.Errorf("第 %d 列（%s，這次未新增紀錄）%w", i+1, row.Pond, err)
		}
		if row.EntryID == "" {
			posted[row.Pond]++
		}
	}
	form, err = paperByID(tx, a, form.ID)
	if err != nil {
		return empty, err
	}
	return form, tx.Commit()
}
