package farm

import (
	"database/sql"
	"encoding/json"
	"math"
	"slices"
	"strconv"
	"strings"
)

type ArchiveCoverage struct {
	Pond     string            `json:"pond"`
	Days     []ArchiveCountDay `json:"days" nullable:"false" doc:"原表登記日與筆數。含當日，不代表當時已發生。"`
	Readings []ArchiveReading  `json:"readings" nullable:"false" doc:"依時間由舊至新，最多 24 筆，不影響庫存。"`
}

type ArchiveCountDay struct {
	Day   string `json:"day" format:"date"`
	Count int    `json:"count"`
}

type ArchiveKindCount struct {
	Kind  string `json:"kind"`
	Count int    `json:"count"`
}

type ArchiveReading struct {
	At          string   `json:"at" doc:"台北時間 RFC3339 或 YYYY-MM-DD。僅有日期時只列回看日之前的紀錄。"`
	Temperature *float64 `json:"temperature,omitempty"`
	Oxygen      *float64 `json:"oxygen,omitempty"`
	PH          *float64 `json:"ph,omitempty"`
	FeedG       *float64 `json:"feedG,omitempty"`
	WeightG     *float64 `json:"weightG,omitempty"`
}

// Archive rows are evidence of a dated entry, not evidence of an open cycle.
// Only exact pond codes qualify. Earlier readings remain separate from signed data.
func readArchiveCoverage(tx *sql.Tx, view *Snapshot) error {
	day := view.At[:10]
	start := parsed(view.At).AddDate(0, 0, -29).Format("2006-01-02")
	kinds := map[string]int{}
	ponds := map[string]*ArchiveCoverage{}
	for _, p := range view.Ponds {
		ponds[p.Code] = &ArchiveCoverage{Pond: p.Code, Readings: []ArchiveReading{}}
	}
	scan := func(r *sql.Rows) error {
		var code, d, kind, raw string
		if err := r.Scan(&code, &d, &kind, &raw); err != nil {
			return err
		}
		if d == day {
			kinds[kind]++
		}
		p := ponds[code]
		if p == nil {
			return nil
		}
		if len(p.Days) == 0 || p.Days[len(p.Days)-1].Day != d {
			p.Days = append(p.Days, ArchiveCountDay{Day: d})
		}
		p.Days[len(p.Days)-1].Count++
		p.Readings = append(p.Readings, archiveMeasurements(d, kind, raw, view.At)...)
		return nil
	}
	if err := each(tx, `SELECT pond,day,kind,fields FROM source_records WHERE site=? AND day BETWEEN ? AND ? AND `+verifiedDay+` ORDER BY day,id`, scan, view.Site, start, day); err != nil {
		return err
	}
	for _, p := range view.Ponds {
		coverage := ponds[p.Code]
		if len(coverage.Readings) < 24 {
			if err := readPreviousMeasurements(tx, view.Site, start, day, coverage); err != nil {
				return err
			}
		}
		if len(coverage.Days) == 0 {
			continue
		}
		slices.SortStableFunc(coverage.Readings, func(a, b ArchiveReading) int { return strings.Compare(a.At, b.At) })
		if n := len(coverage.Readings); n > 24 {
			coverage.Readings = coverage.Readings[n-24:]
		}
		view.Archive = append(view.Archive, *coverage)
	}
	for k, n := range kinds {
		view.ArchiveKinds = append(view.ArchiveKinds, ArchiveKindCount{Kind: k, Count: n})
	}
	slices.SortFunc(view.ArchiveKinds, func(a, b ArchiveKindCount) int {
		if a.Count != b.Count {
			return b.Count - a.Count
		}
		return strings.Compare(a.Kind, b.Kind)
	})
	return nil
}

const previousArchiveSQL = `SELECT day,kind,fields,` + verifiedDay + ` FROM source_records INDEXED BY source_pond_day
 WHERE site=? AND pond=? AND day>='1900-01-01' AND day<? AND length(day)=10
 ORDER BY day DESC,id`

// Keep a sparse pond's last readings even when the last measurement is
// years old. The cutoff is a date strictly before the replay day. Consume
// complete dates to avoid truncating a day with multiple readings.
func readPreviousMeasurements(tx *sql.Tx, site, before, cutoffDay string, p *ArchiveCoverage) error {
	rows, err := tx.Query(previousArchiveSQL, site, p.Pond, before)
	if err != nil {
		return err
	}
	defer rows.Close()
	var last string
	var latest ArchiveCountDay
	for rows.Next() {
		var d, kind, raw string
		var verified sql.NullBool
		if err := rows.Scan(&d, &kind, &raw, &verified); err != nil {
			return err
		}
		if !verified.Bool {
			continue
		}
		if d != last {
			if len(p.Readings) >= 24 {
				break
			}
			last = d
			if latest.Day == "" {
				latest.Day = d
			}
		}
		if latest.Day == d {
			latest.Count++
		}
		p.Readings = append(p.Readings, archiveMeasurements(d, kind, raw, before)...)
	}
	if latest.Day != "" && (len(p.Days) == 0 || p.Days[0].Day == cutoffDay) {
		p.Days = append([]ArchiveCountDay{latest}, p.Days...)
	}
	return rows.Err()
}

func archiveMeasurements(day, kind, raw, cutoff string) []ArchiveReading {
	if kind != "水質" && kind != "日投料" && kind != "成長量測" {
		return nil
	}
	var fields map[string]any
	if json.Unmarshal([]byte(raw), &fields) != nil {
		return nil
	}
	number := func(key string) *float64 {
		v, ok := fields[key].(float64)
		if !ok {
			text, _ := fields[key].(string)
			var err error
			v, err = strconv.ParseFloat(strings.TrimSpace(text), 64)
			if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
				return nil
			}
		}
		return &v
	}
	var rows []ArchiveReading
	if kind == "水質" {
		for _, clock := range []string{"", "09:00", "17:00", "23:00"} {
			prefix, at := "", day
			if clock != "" {
				prefix = clock + " "
				at = day + "T" + clock + ":00+08:00"
			}
			if at > cutoff || at == cutoff[:10] {
				continue
			}
			r := ArchiveReading{At: at, Temperature: number(prefix + "水溫（W Temp）"), Oxygen: number(prefix + "溶氧（mg/L）"), PH: number(prefix + "pH")}
			if r.Temperature != nil || r.Oxygen != nil || r.PH != nil {
				rows = append(rows, r)
			}
		}
	} else if day < cutoff[:10] {
		if kind == "日投料" {
			if v := number("日投料量（g）"); v != nil {
				rows = append(rows, ArchiveReading{At: day, FeedG: v})
			}
		} else if v := number("均重（g/尾）"); v != nil {
			rows = append(rows, ArchiveReading{At: day, WeightG: v})
		}
	}
	return rows
}
