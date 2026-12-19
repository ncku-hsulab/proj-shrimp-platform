package farm

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
)

// MonthReport is a consistent snapshot of all occupied and closed pond cycles.
// AsOf is the Taipei month cutoff; GeneratedAt includes later corrections and
// explicit cross-midnight shifts as known when the report was generated.
type MonthReport struct {
	Site        string     `json:"site" enum:"annan,hualien"`
	Month       string     `json:"month"`
	AsOf        string     `json:"asOf" format:"date-time"`
	GeneratedAt string     `json:"generatedAt" format:"date-time"`
	Revision    int        `json:"revision"`
	Rows        []MonthRow `json:"rows" nullable:"false"`
}

type SampleScope struct {
	Date    string `json:"date" format:"date"`
	BatchID string `json:"batchId,omitempty" doc:"空白為整池抽樣"`
	Sex     string `json:"sex" enum:"mixed,male,female"`
}

type MonthRow struct {
	Pond             string       `json:"pond"`
	Zone             string       `json:"zone"`
	Cycle            Cycle        `json:"cycle"`
	Status           string       `json:"status" enum:"active,holding,closed" doc:"本月底或資料截止時的池況"`
	BatchIDs         []string     `json:"batchIds" nullable:"false" doc:"本月有存量或異動的批次"`
	OpeningCount     int          `json:"openingCount" doc:"月初前一刻帳列尾數，含眼標個體"`
	ClosingCount     int          `json:"closingCount" doc:"截至本月底或清池的帳列尾數，含眼標個體"`
	Stocked          int          `json:"stocked" doc:"新放養與新分苗尾數"`
	MovedIn          int          `json:"movedIn" doc:"同場其他池移入尾數"`
	MovedOut         int          `json:"movedOut" doc:"同場移至其他池尾數"`
	Sent             int          `json:"sent" doc:"跨場寄出尾數"`
	Received         int          `json:"received" doc:"跨場逐池分配實收尾數"`
	Lost             int          `json:"lost" doc:"登記減損尾數，交接差額不推定為減損"`
	Retired          int          `json:"retired" doc:"種蝦個體移除尾數"`
	Harvested        int          `json:"harvested" doc:"間捕及收成尾數"`
	ActiveDates      []string     `json:"activeDates" nullable:"false" doc:"本月在養作業日（台北日期，依日期升序）"`
	ActiveDays       int          `json:"activeDays" doc:"本期有在養存量或實際投料、停餌紀錄的作業日數，整日蓄養不計"`
	FeedDays         int          `json:"feedDays" doc:"有實投或停餌的作業日數"`
	StoppedDays      int          `json:"stoppedDays" doc:"同一作業日所登各筆皆明確停餌"`
	MissingFeedDays  int          `json:"missingFeedDays" doc:"尚無實投或停餌記錄的在養日數"`
	MissingOffers    int          `json:"missingOffers"`
	OtherUnits       bool         `json:"otherUnits"`
	OfferedG         *float64     `json:"offeredG,omitempty" doc:"已知實投重量合計，不含非重量單位"`
	FeedReason       string       `json:"feedReason,omitempty"`
	WaterCount       int          `json:"waterCount" doc:"水質紀錄筆數，含複測和月檢"`
	SensorWaterCount int          `json:"sensorWaterCount"`
	SampleDays       int          `json:"sampleDays"`
	LatestSample     *SampleScope `json:"latestSample,omitempty" doc:"最近一次均重對應的抽樣日期、批次與性別"`
	LatestWeightG    *float64     `json:"latestWeightG,omitempty"`
	LatestADG        *float64     `json:"latestAdg,omitempty"`
	EstimatedCount   *int         `json:"estimatedCount,omitempty"`
	EstimateDate     string       `json:"estimateDate,omitempty" format:"date"`
	FCRBasis         *FCRBasis    `json:"fcrBasis,omitempty"`
	FCR              *float64     `json:"fcr,omitempty"`
	FCRReason        string       `json:"fcrReason,omitempty"`
	FCRStart         string       `json:"fcrStart,omitempty" format:"date"`
	FCREnd           string       `json:"fcrEnd,omitempty" format:"date"`
	FCRMissingDays   int          `json:"fcrMissingDays"`
}

func (s *Store) Month(ctx context.Context, site, month string) (MonthReport, error) {
	if site != "annan" && site != "hualien" {
		return MonthReport{}, errors.New("請選擇安南或花蓮場")
	}
	first, err := time.ParseInLocation("2006-01", month, taipei)
	if err != nil || first.Year() < 1900 {
		return MonthReport{}, errors.New("月份請填寫 YYYY-MM")
	}
	return read(ctx, s, func(tx *sql.Tx) (MonthReport, error) {
		now := s.now().In(taipei).Truncate(time.Second)
		if first.After(now) {
			return MonthReport{}, errors.New("請選擇已開始的月份")
		}
		end := first.AddDate(0, 1, 0)
		if now.Before(end) {
			end = now.Add(time.Second)
		}
		report := MonthReport{Site: site, Month: month, AsOf: timestamp(end.Add(-time.Second)), GeneratedAt: timestamp(now), Rows: []MonthRow{}}
		if err := tx.QueryRow("SELECT COALESCE(MAX(seq),0) FROM events").Scan(&report.Revision); err != nil {
			return MonthReport{}, err
		}
		// Include closures exactly at month start for reconciliation. A later
		// closure must not leak into the selected month's status or reason.
		err := each(tx, `SELECT p.code,p.zone,c.id,c.opened_at,COALESCE(c.closed_at,''),COALESCE(c.close_note,'')
        FROM cycles c JOIN ponds p ON p.site=c.site AND p.code=c.pond
        WHERE c.site=? AND c.opened_at<=? AND (c.closed_at IS NULL OR c.closed_at>=?)
        ORDER BY p.rowid,c.opened_at,c.rowid`, func(r *sql.Rows) error {
			row := MonthRow{Status: "active", BatchIDs: []string{}}
			if err := r.Scan(&row.Pond, &row.Zone, &row.Cycle.ID, &row.Cycle.OpenedAt, &row.Cycle.ClosedAt, &row.Cycle.Reason); err != nil {
				return err
			}
			if row.Cycle.ClosedAt > report.AsOf {
				row.Cycle.ClosedAt, row.Cycle.Reason = "", ""
			}
			report.Rows = append(report.Rows, row)
			return nil
		}, site, report.AsOf, timestamp(first))
		if err != nil {
			return MonthReport{}, err
		}
		for i := range report.Rows {
			if err := report.Rows[i].aggregate(tx, site, month, first, end, report.GeneratedAt); err != nil {
				return MonthReport{}, fmt.Errorf("%s 月結失敗，%w", report.Rows[i].Pond, err)
			}
		}
		return report, nil
	})
}

// Count each feed day once, excluding periods with no stock or wholly on
// hold. An explicit prior-day shift still belongs to its declared work day.
func (row *MonthRow) aggregate(tx *sql.Tx, site, month string, first, end time.Time, generated string) error {
	active := map[string]bool{}
	before := map[string]int{}
	batches := map[string]bool{}
	cursor := first
	advance := func(to time.Time) {
		if !cursor.Before(to) {
			return
		}
		if row.Status == "active" && row.ClosingCount > 0 {
			day := time.Date(cursor.Year(), cursor.Month(), cursor.Day(), 0, 0, 0, 0, taipei)
			for day.Before(to) && day.Before(end) {
				active[day.Format(time.DateOnly)] = true
				day = day.AddDate(0, 0, 1)
			}
		}
		cursor = to
	}
	inputs, err := cycleInputs(tx, row.Cycle.ID, month, generated, func(v cycleEvent) {
		if v.StockChange || v.body.Lifecycle != nil {
			advance(v.At.In(taipei))
		}
		if v.body.Lifecycle != nil {
			switch v.body.Lifecycle.Action {
			case "hold":
				row.Status = "holding"
			case "resume":
				row.Status = "active"
			case "close":
				row.Status = "closed"
			}
		}
		if v.StockChange {
			change := int(v.delta)
			row.ClosingCount += change
			if v.At.Before(first) {
				row.OpeningCount += change
				before[v.BatchID] += change
			} else {
				batches[v.BatchID] = true
				row.movement(v.body, change)
			}
		}
		if v.Observation.Water != nil {
			row.WaterCount++
			if v.source == "sensor" {
				row.SensorWaterCount++
			}
		}
		if f := v.Observation.Feed; f != nil {
			day, err := f.WorkingDay(site, v.At)
			if err == nil && strings.HasPrefix(day, month) && (f.Stopped || slices.ContainsFunc(f.Lines, func(line FeedLine) bool { return line.Offered != nil })) {
				active[day] = true
			}
		}
	})
	if err != nil {
		return err
	}
	advance(end)
	for id, n := range before {
		if n > 0 {
			batches[id] = true
		}
	}
	for id := range batches {
		row.BatchIDs = append(row.BatchIDs, id)
	}
	slices.Sort(row.BatchIDs)
	m, err := Measure(site, month, inputs)
	if err != nil {
		return err
	}
	row.ActiveDates = make([]string, 0, len(active))
	for date := range active {
		row.ActiveDates = append(row.ActiveDates, date)
	}
	slices.Sort(row.ActiveDates)
	row.ActiveDays, row.FeedDays = len(row.ActiveDates), m.RecordedDays
	row.MissingFeedDays = row.ActiveDays - row.FeedDays
	row.MissingOffers, row.OtherUnits, row.OfferedG = m.MissingOffers, m.OtherUnits, m.OfferedG
	for _, f := range m.Feeding {
		if f.Stopped {
			row.StoppedDays++
		}
	}
	switch {
	case m.OtherUnits && m.OfferedG == nil:
		row.FeedReason = "僅有非重量餌料，未折算公克"
	case m.OtherUnits:
		row.FeedReason = "另含非重量餌料，僅列已知公克"
	case m.MissingOffers > 0:
		row.FeedReason = "有餌料未記實投量"
	case m.OfferedG == nil && row.ActiveDays == 0:
		row.FeedReason = "本月無在養作業日"
	case m.OfferedG == nil:
		row.FeedReason = "尚未記錄實投或停餌"
	}
	row.SampleDays, row.LatestWeightG, row.LatestADG = m.SampleDays, m.LatestWeightG, m.LatestADG
	for _, p := range slices.Backward(m.Growth) {
		if p.WeightG != nil {
			row.LatestSample = &SampleScope{Date: p.Date, BatchID: p.BatchID, Sex: p.Sex}
			break
		}
	}
	row.EstimatedCount, row.EstimateDate = m.EstimatedCount, m.EstimateDate
	row.FCRBasis = m.FCRBasis
	row.FCR, row.FCRReason, row.FCRMissingDays = m.FCR, m.FCRReason, m.FCRMissingDays
	row.FCRStart, row.FCREnd = m.FCRStart, m.FCREnd
	return nil
}

func (row *MonthRow) movement(body Payload, delta int) {
	switch {
	case body.Stock != nil || body.Brood != nil && body.Brood.Action == "distribute":
		row.Stocked += delta
	case body.Receive != nil:
		row.Received += delta
	case body.Move != nil && body.Move.Reason == "send":
		row.Sent -= delta
	case body.Move != nil && body.Move.Reason == "loss":
		row.Lost -= delta
	case body.Harvest != nil:
		row.Harvested -= delta
	case body.Brood != nil && body.Brood.Action == "retire":
		row.Retired -= delta
	case delta > 0:
		row.MovedIn += delta
	default:
		row.MovedOut -= delta
	}
}
