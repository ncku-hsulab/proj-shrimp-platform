package farm

import (
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"time"
)

// Each animal contributes once to its observed pond and month. The independent
// animal ID survives tag reuse. These observations cannot establish a whole-
// pond weight, population, stock change or FCR.
type IndividualMonth struct {
	Month       string  `json:"month"`
	Individuals int     `json:"individuals" doc:"實秤個體數，同一個體在此池期及月份只計一次"`
	Readings    int     `json:"readings" doc:"含複秤的有效觀測筆數"`
	FirstDate   string  `json:"firstDate" format:"date" doc:"採用讀值的最早日期"`
	LastDate    string  `json:"lastDate" format:"date" doc:"採用讀值的最晚日期"`
	MeanWeightG float64 `json:"meanWeightG" doc:"每隻受測個體當月在此池期最後一次觀測的等權平均 g／尾"`
	MinWeightG  float64 `json:"minWeightG"`
	MaxWeightG  float64 `json:"maxWeightG"`
}

type ChecklistEntry struct {
	At      string       `json:"at" format:"date-time"`
	ID      string       `json:"id"`
	PaperID string       `json:"paperId"`
	Reading PaperReading `json:"reading"`
}

// The paper and observation rows both refer to one immutable event. Restrict
// to the active event version and the original cycle, even after a transfer.
func readFieldReport(tx *sql.Tx, d *Detail, month string) error {
	args := []any{d.Current}
	filter := ""
	if month != "" {
		filter = " AND e.at>=? AND e.at<?"
		start, err := time.Parse("2006-01", month)
		if err != nil {
			return err
		}
		args = append(args, start.Format(time.DateOnly), start.AddDate(0, 1, 0).Format(time.DateOnly))
	}
	err := each(tx, `WITH weights AS (
      SELECT substr(e.at,1,7) AS month,substr(e.at,1,10) AS day,o.weight_g,
        ROW_NUMBER() OVER (PARTITION BY substr(e.at,1,7),o.animal_id ORDER BY e.at DESC,e.seq DESC) AS rank
      FROM events e JOIN brood_observations o ON o.id=e.id AND o.pond=e.pond
      WHERE e.cycle_id=? AND e.kind='brood' AND e.replaced_by=''
        AND o.weight_g IS NOT NULL AND json_extract(e.payload,'$.brood.action')='observe'`+filter+`
    )
    SELECT month,count(*),count(*) FILTER (WHERE rank=1),
      min(day) FILTER (WHERE rank=1),max(day) FILTER (WHERE rank=1),
      avg(weight_g) FILTER (WHERE rank=1),min(weight_g) FILTER (WHERE rank=1),max(weight_g) FILTER (WHERE rank=1)
    FROM weights GROUP BY month ORDER BY month DESC`, func(r *sql.Rows) error {
		var x IndividualMonth
		if err := r.Scan(&x.Month, &x.Readings, &x.Individuals, &x.FirstDate, &x.LastDate, &x.MeanWeightG, &x.MinWeightG, &x.MaxWeightG); err != nil {
			return err
		}
		if math.IsInf(x.MeanWeightG, 0) || math.IsNaN(x.MeanWeightG) {
			return errors.New("個體均重超出數值範圍")
		}
		d.IndividualMonths = append(d.IndividualMonths, x)
		return nil
	}, args...)
	if err != nil {
		return err
	}

	// Multiple checks on the same day are multiple observations, never add
	// the counts together or treat a mortality sighting as a stock deduction.
	return each(tx, `SELECT e.at,e.id,COALESCE(r.paper_id,''),COALESCE(r.reading,json_extract(e.payload,'$.observation.journal.inspection')),e.note
      FROM events e LEFT JOIN paper_rows r ON r.entry_id=e.id
      LEFT JOIN paper_forms f ON f.id=r.paper_id
      WHERE e.cycle_id=? AND e.kind='journal' AND e.replaced_by='' AND (f.kind='checklist' OR json_extract(e.payload,'$.observation.journal.inspection') IS NOT NULL)`+filter+`
      ORDER BY e.at DESC,e.seq DESC`, func(r *sql.Rows) error {
		var x ChecklistEntry
		var raw, note string
		if err := r.Scan(&x.At, &x.ID, &x.PaperID, &raw, &note); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(raw), &x.Reading); err != nil {
			return err
		}
		if x.PaperID == "" {
			x.Reading.Note = note
		}
		d.Checklists = append(d.Checklists, x)
		return nil
	}, args...)
}
