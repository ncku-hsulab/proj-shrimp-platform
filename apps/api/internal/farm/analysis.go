package farm

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

type SiteAnalysis struct {
	Lineages []Lineage      `json:"lineages,omitempty"`
	Site     string         `json:"site" enum:"annan,hualien"`
	AsOf     string         `json:"asOf" format:"date-time"`
	Ponds    []PondAnalysis `json:"ponds" nullable:"false"`
}

type PondAnalysis struct {
	Pond      string        `json:"pond"`
	CycleID   string        `json:"cycleId"`
	RoutineAt string        `json:"routineAt,omitempty" format:"date-time" doc:"本池期最近一次記有例行指標的人工巡檢"`
	RetestAt  string        `json:"retestAt,omitempty" format:"date-time"`
	TBCAt     string        `json:"tbcAt,omitempty" format:"date-time"`
	VibrioAt  string        `json:"vibrioAt,omitempty" format:"date-time"`
	Feeding   []FeedDay     `json:"feeding" nullable:"false" doc:"近三十個作業日內已登記的投料，同池同日彙總"`
	Weights   []GrowthPoint `json:"weights" nullable:"false" doc:"本次尾數變動後近六十日的全池均重，排除單一性別及混池的部分批次"`
	Usage     []Usage       `json:"usage" nullable:"false" doc:"近七日已知實投與添加劑，保留原單位"`
}
type Usage struct {
	ID       string  `json:"id"`
	Date     string  `json:"date" format:"date"`
	Code     string  `json:"code"`
	Additive bool    `json:"additive"`
	Unit     string  `json:"unit"`
	Amount   float64 `json:"amount"`
}

// Use one read snapshot and the same working-day/stock rules as the monthly
// close. The client selects the stage. No estimator writes a ledger event.
func (s *Store) Analysis(ctx context.Context, site string) (SiteAnalysis, error) {
	if site != "annan" && site != "hualien" {
		return SiteAnalysis{}, errors.New("請選擇場別")
	}
	return read(ctx, s, func(tx *sql.Tx) (SiteAnalysis, error) {
		now := s.now().In(taipei)
		a := SiteAnalysis{Site: site, AsOf: timestamp(now), Ponds: []PondAnalysis{}}
		err := each(tx, `SELECT p.code,p.cycle_id,
   COALESCE(MAX(CASE WHEN w.kind='routine' AND w.measured THEN w.at END),''),
   COALESCE(MAX(CASE WHEN w.kind='retest' AND w.measured THEN w.at END),''),
   COALESCE(MAX(CASE WHEN w.tbc IS NOT NULL THEN w.at END),''),
   COALESCE(MAX(CASE WHEN w.vibrio IS NOT NULL THEN w.at END),'')
   FROM ponds p LEFT JOIN (
    SELECT cycle_id,at,json_extract(payload,'$.observation.water.kind') AS kind,
    COALESCE(json_extract(payload,'$.observation.water.tan'),json_extract(payload,'$.observation.water.nitrite'),
    json_extract(payload,'$.observation.water.kh'),json_extract(payload,'$.observation.water.ph'),
    json_extract(payload,'$.observation.water.phMin'),json_extract(payload,'$.observation.water.salinity')) IS NOT NULL AS measured,
    json_extract(payload,'$.observation.water.tbc') AS tbc,
    json_extract(payload,'$.observation.water.vibrio') AS vibrio
    FROM events WHERE site=? AND kind='water' AND replaced_by='' AND source<>'sensor' AND at<=?
   ) w ON w.cycle_id=p.cycle_id
   WHERE p.site=? AND p.status='active' GROUP BY p.rowid ORDER BY p.rowid`, func(r *sql.Rows) error {
			p := PondAnalysis{Feeding: []FeedDay{}, Weights: []GrowthPoint{}, Usage: []Usage{}}
			if err := r.Scan(&p.Pond, &p.CycleID, &p.RoutineAt, &p.RetestAt, &p.TBCAt, &p.VibrioAt); err != nil {
				return err
			}
			a.Ponds = append(a.Ponds, p)
			return nil
		}, site, a.AsOf, site)
		if err != nil {
			return a, err
		}
		for i := range a.Ponds {
			if err := readAnalysis(tx, &a.Ponds[i], site, now); err != nil {
				return a, err
			}
		}
		a.Lineages, err = readLineages(tx, site, a.AsOf)
		if err != nil {
			return a, err
		}
		return a, nil
	})
}

func readAnalysis(tx *sql.Tx, p *PondAnalysis, site string, now time.Time) error {
	week := now.AddDate(0, 0, -6).Format(time.DateOnly)
	month := now.AddDate(0, 0, -29).Format(time.DateOnly)
	earliest := now.AddDate(0, 0, -59).Format(time.DateOnly)
	var feed, samples []MetricInput
	var dayErr error
	_, err := cycleWindow(tx, p.CycleID, "", timestamp(now), earliest, func(e cycleEvent) {
		if e.StockChange {
			samples = nil
		}
		switch {
		case e.Observation.Feed != nil:
			f := e.Observation.Feed
			day, err := f.WorkingDay(site, e.At)
			if err != nil {
				dayErr = err
				return
			}
			if day < month {
				return
			}
			feed = append(feed, e.MetricInput)
			if day < week || f.Stopped {
				return
			}
			for _, line := range f.Lines {
				if line.Offered != nil {
					p.Usage = append(p.Usage, Usage{ID: e.ID, Date: day, Code: line.Code, Unit: line.Unit, Amount: *line.Offered})
				}
			}
		case e.Observation.Sample != nil:
			a := e.Observation.Sample
			if !e.PartialBatch && (a.Sex == "" || a.Sex == "mixed") && a.TotalWeightG != nil {
				samples = append(samples, e.MetricInput)
			}
		case e.Observation.Additive != nil && e.at[:10] >= week:
			v := e.Observation.Additive
			p.Usage = append(p.Usage, Usage{ID: e.ID, Date: e.at[:10], Code: v.Code, Unit: v.Unit, Amount: v.Amount, Additive: true})
		}
	})
	if err != nil {
		return err
	}
	if dayErr != nil {
		return dayErr
	}
	metrics, err := Measure(site, "", append(feed, samples...))
	if err != nil {
		return err
	}
	p.Feeding, p.Weights = metrics.Feeding, metrics.Growth
	return nil
}
