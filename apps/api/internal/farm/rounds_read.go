package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// RoundReferences is a read-only check for one shift, not a write token.
// All rows and sample hints are read in the same database snapshot.
type RoundReferences struct {
	Site string           `json:"site" enum:"annan,hualien"`
	Date string           `json:"date" format:"date"`
	Rows []RoundReference `json:"rows" nullable:"false"`
}

type RoundReference struct {
	Pond         string         `json:"pond"`
	CycleID      string         `json:"cycleId"`
	Version      int            `json:"version"`
	Entries      []Event        `json:"entries" nullable:"false" doc:"當日有效人工紀錄及各類最新感測讀值"`
	OlderSensors map[string]int `json:"olderSensors,omitempty" doc:"同日同類其餘感測讀值數，不重複計入最新一筆"`
	FeedCode     string         `json:"feedCode,omitempty" doc:"花蓮同池期同月可沿用的唯一抽樣料號"`
	SampleAt     string         `json:"sampleAt,omitempty" format:"date-time"`
	MixedCodes   bool           `json:"mixedCodes" doc:"同月有多個料號或混料，需逐一確認"`
}

func (s *Store) RoundReferences(ctx context.Context, site, date string) (RoundReferences, error) {
	d, err := time.ParseInLocation(time.DateOnly, date, taipei)
	if err != nil || d.Year() < 1900 || d.After(s.now()) || site != "annan" && site != "hualien" {
		return RoundReferences{}, errors.New("請選擇有效場別和巡池日期")
	}
	return read(ctx, s, func(tx *sql.Tx) (RoundReferences, error) {
		list := RoundReferences{Site: site, Date: date, Rows: []RoundReference{}}
		// Include even ponds without entries. A newly opened or changed
		// cycle must not inherit the previous occupant's reference data.
		index := map[string]int{}
		err := each(tx, `SELECT code,cycle_id,version FROM ponds
			WHERE site=? AND cycle_id<>'' AND status IN ('active','holding') ORDER BY rowid`, func(r *sql.Rows) error {
			item := RoundReference{Entries: []Event{}}
			if err := r.Scan(&item.Pond, &item.CycleID, &item.Version); err != nil {
				return err
			}
			index[item.CycleID] = len(list.Rows)
			list.Rows = append(list.Rows, item)
			return nil
		}, site)
		if err != nil || len(index) == 0 {
			return list, err
		}
		// A bounded number of queries per site, independent of the pond count.
		if err = readRoundEntries(tx, &list, index, d); err != nil {
			return list, err
		}
		if site == "hualien" {
			err = readRoundCodes(tx, &list, index, d)
		}
		return list, err
	})
}

// Retain all editable manual entries but ship only the most recent sensor
// reading per class and an exact count. Corrections preserve effective order.
func readRoundEntries(tx *sql.Tx, list *RoundReferences, index map[string]int, d time.Time) error {
	query := `WITH daily AS (
		SELECT e.id,e.at,e.cycle_id,e.source,` + effectiveSeq("e") + ` AS effective,
			coalesce(json_extract(e.payload,'$.observation.water.kind'),e.kind) AS category
		FROM ponds p JOIN events e ON e.cycle_id=p.cycle_id
		WHERE p.site=? AND p.status IN ('active','holding') AND e.replaced_by=''
			AND (e.kind='water' OR (p.site='hualien' AND e.kind='feed')) AND e.at>=? AND e.at<?
	), ranked AS (
		SELECT id,effective,
			row_number() OVER (PARTITION BY cycle_id,category,source ORDER BY at DESC,effective DESC) AS position,
			count(*) OVER (PARTITION BY cycle_id,category,source) AS total
		FROM daily
	)
	SELECT e.id,e.cycle_id,e.kind,e.actor,e.source,e.at,e.recorded,e.summary,e.note,e.supersedes,e.payload,r.total
	FROM ranked r JOIN events e ON e.id=r.id WHERE e.source<>'sensor' OR r.position=1
	ORDER BY e.at DESC,r.effective DESC`
	return each(tx, query, func(r *sql.Rows) error {
		var e Event
		var raw string
		var total int
		if err := r.Scan(&e.ID, &e.CycleID, &e.Kind, &e.Actor, &e.Source, &e.At, &e.Recorded, &e.Summary, &e.Note, &e.Supersedes, &raw, &total); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(raw), &e.Data); err != nil {
			return err
		}
		i, ok := index[e.CycleID]
		if !ok {
			return errors.New("巡池與池期資料不符")
		}
		item := &list.Rows[i]
		e.Site, e.Pond = list.Site, item.Pond
		item.Entries = append(item.Entries, e)
		if e.Source == "sensor" && total > 1 && e.Data.Observation != nil && e.Data.Observation.Water != nil {
			if item.OlderSensors == nil {
				item.OlderSensors = map[string]int{}
			}
			item.OlderSensors[e.Data.Observation.Water.Kind] = total - 1
		}
		return nil
	}, list.Site, timestamp(d), timestamp(d.AddDate(0, 0, 1)))
}

// Check the entire selected month for ambiguity, including later changes.
// Backfilling a date never offers a code first seen after the selected day.
func readRoundCodes(tx *sql.Tx, list *RoundReferences, index map[string]int, d time.Time) error {
	first := time.Date(d.Year(), d.Month(), 1, 0, 0, 0, 0, taipei)
	seen := map[string]string{}
	return each(tx, `SELECT p.cycle_id,e.at,json_extract(e.payload,'$.observation.sample.feedCode')
		FROM ponds p JOIN events e ON e.cycle_id=p.cycle_id
		WHERE p.site=? AND p.status='active' AND e.kind='sample' AND e.replaced_by='' AND e.at>=? AND e.at<?
		AND json_extract(e.payload,'$.observation.sample.feedCode') IS NOT NULL
		ORDER BY e.at DESC,`+effectiveSeq("e")+` DESC`, func(r *sql.Rows) error {
		var cycle, at, code string
		if err := r.Scan(&cycle, &at, &code); err != nil {
			return err
		}
		i, ok := index[cycle]
		if !ok {
			return errors.New("抽樣與池期資料不符")
		}
		item := &list.Rows[i]
		code = strings.TrimSpace(code)
		if code == "" || item.MixedCodes {
			return nil
		}
		if seen[cycle] != "" && seen[cycle] != code || strings.ContainsAny(code, "+,、，＋/／&＆；;\n") {
			item.MixedCodes = true
			item.FeedCode, item.SampleAt = "", ""
			return nil
		}
		seen[cycle] = code
		if at[:10] <= list.Date && item.FeedCode == "" {
			item.FeedCode, item.SampleAt = code, at
		}
		return nil
	}, list.Site, timestamp(first), timestamp(first.AddDate(0, 1, 0)))
}
