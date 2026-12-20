package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
)

type Leg struct {
	EventID string `json:"eventId"`
	At      string `json:"at"`
	Site    string `json:"site" enum:"annan,hualien"`
	Pond    string `json:"pond"`
	CycleID string `json:"cycleId"`
	Sex     string `json:"sex"`
	Reason  string `json:"reason"`
	Delta   int    `json:"delta"`
}

type LotSample struct {
	At      string  `json:"at"`
	WeightG float64 `json:"weightG"`
	Sex     string  `json:"sex"`
	Scope   string  `json:"scope" enum:"batch,pond"`
}
type Stay struct {
	Site    string      `json:"site" enum:"annan,hualien"`
	Pond    string      `json:"pond"`
	CycleID string      `json:"cycleId"`
	Count   int         `json:"count"`
	First   string      `json:"first"`
	Last    string      `json:"last"`
	Samples []LotSample `json:"samples" nullable:"false"`
}
type Trace struct {
	Profiles       []ProfileVersion `json:"profiles,omitempty" doc:"同批家系異動，新至舊，含原始登記"`
	FromSpawn      bool             `json:"fromSpawn,omitempty"`
	Legs           []Leg            `json:"legs" nullable:"false"`
	Stays          []Stay           `json:"stays" nullable:"false"`
	Retained       *int             `json:"retained,omitempty"`
	Sent           *int             `json:"sent,omitempty"`
	Survival       *float64         `json:"survival,omitempty"`
	SurvivalReason string           `json:"survivalReason,omitempty"`
}

func (s *Store) Trace(ctx context.Context, batch string) (Trace, error) {
	return read(ctx, s, func(tx *sql.Tx) (Trace, error) {
		t := Trace{Legs: []Leg{}, Stays: []Stay{}}
		var n5 int
		if err := tx.QueryRow("SELECT n5 FROM batches WHERE id=?", batch).Scan(&n5); err != nil {
			return t, errors.New("找不到此批次")
		}
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM brood_spawns WHERE batch_id=?)", batch).Scan(&t.FromSpawn); err != nil {
			return t, err
		}
		if err := each(tx, profileSelect+"WHERE batch_id=? ORDER BY version DESC", func(rows *sql.Rows) error {
			v, err := readProfile(rows)
			if err != nil {
				return err
			}
			t.Profiles = append(t.Profiles, v)
			return nil
		}, batch); err != nil {
			return t, err
		}
		index := map[string]int{}
		err := each(tx, `SELECT event_id,at,site,pond,cycle_id,sex,reason,delta FROM legs WHERE batch_id=? ORDER BY at,id`, func(r *sql.Rows) error {
			var l Leg
			if err := r.Scan(&l.EventID, &l.At, &l.Site, &l.Pond, &l.CycleID, &l.Sex, &l.Reason, &l.Delta); err != nil {
				return err
			}
			t.Legs = append(t.Legs, l)
			if _, ok := index[l.CycleID]; !ok {
				index[l.CycleID] = len(t.Stays)
				t.Stays = append(t.Stays, Stay{Site: l.Site, Pond: l.Pond, CycleID: l.CycleID, First: l.At, Samples: []LotSample{}})
			}
			stay := &t.Stays[index[l.CycleID]]
			stay.Count += l.Delta
			stay.Last = l.At
			return nil
		}, batch)
		if err != nil {
			return t, err
		}
		// Preserve the scope of an observation. A pond-wide mean is shown as
		// context only and is never duplicated as an individual batch measurement.
		err = each(tx, `SELECT e.at,e.cycle_id,e.batch_id,e.payload FROM events e WHERE
   e.cycle_id IN (SELECT cycle_id FROM legs WHERE batch_id=?) AND e.kind='sample' AND e.replaced_by=''
   AND (e.batch_id='' OR e.batch_id=?) AND
   (SELECT COALESCE(SUM(l.delta),0) FROM legs l JOIN events op ON l.event_id=op.id WHERE l.batch_id=? AND l.cycle_id=e.cycle_id AND (l.at,op.seq)<=(e.at,`+effectiveSeq("e")+`))>0
   ORDER BY e.at,`+effectiveSeq("e"), func(r *sql.Rows) error {
			var at, cycle, scope, raw string
			if err := r.Scan(&at, &cycle, &scope, &raw); err != nil {
				return err
			}
			var data Payload
			if err := json.Unmarshal([]byte(raw), &data); err != nil {
				return err
			}
			v := data.Observation.Sample
			if v.TotalWeightG == nil || v.SampleCount == nil || *v.SampleCount < 1 {
				return nil
			}
			x := LotSample{At: at, WeightG: *v.TotalWeightG / float64(*v.SampleCount), Scope: "batch", Sex: sexValue(v.Sex)}
			if scope == "" {
				x.Scope = "pond"
			}
			stay := &t.Stays[index[cycle]]
			stay.Samples = append(stay.Samples, x)
			return nil
		}, batch, batch, batch)
		t.summarizeNursery(n5)
		return t, err
	})
}

// Retained and Sent are movement totals. They represent unique animals only
// before a retained or returning group merges with uncounted stock or leaves
// Annan again. In those cases keep the ledger visible and withhold the ratio.
func (t *Trace) summarizeNursery(n5 int) {
	type group struct {
		count     int
		accounted bool
	}
	groups := map[[2]string]group{} // one batch, separated by cycle and sex
	redistributed := map[string]bool{}
	var retained, sent int
	t.Retained, t.Sent, t.Survival, t.SurvivalReason = nil, nil, nil, ""
	for _, leg := range t.Legs {
		if leg.Site != "annan" {
			continue
		}
		key := [2]string{leg.CycleID, leg.Sex}
		current := groups[key]
		if leg.Delta < 0 {
			switch leg.Reason {
			case "retain", "send":
				if leg.Reason == "send" {
					sent -= leg.Delta
					t.Sent = &sent
				} else {
					retained -= leg.Delta
					t.Retained = &retained
				}
				if current.accounted && t.SurvivalReason == "" {
					t.SurvivalReason = "留種或回流後再次留種或送出，尾數可能重複，請核對出苗紀錄"
				}
			case "transfer", "separate":
				// A single debit precedes all destination credits of the
				// same movement, including same-pond sex separation.
				redistributed[leg.EventID] = current.accounted
			}
		} else {
			incoming := leg.Reason == "retain" || leg.Reason == "receive" || redistributed[leg.EventID]
			if current.count > 0 && current.accounted != incoming {
				t.SurvivalReason = "已留種或回流的群體與尚未出苗的群體混合，請核對實際去向"
			}
			current.accounted = incoming
		}
		current.count += leg.Delta
		groups[key] = current
	}
	if t.SurvivalReason == "" {
		t.Survival, t.SurvivalReason = NurserySurvival(t.Retained, t.Sent, &n5)
	}
}
