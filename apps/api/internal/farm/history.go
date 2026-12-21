package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"
)

// Snapshot is an effective-time view using the corrections valid today.
// It is read-only: a historical pond never carries the live write version.
type Snapshot struct {
	Archive      []ArchiveCoverage  `json:"archive,omitempty"`
	ArchiveKinds []ArchiveKindCount `json:"archiveKinds,omitempty"`

	Site    string     `json:"site" enum:"annan,hualien"`
	At      string     `json:"at" format:"date-time"`
	Ponds   []Pond     `json:"ponds" nullable:"false"`
	Pending []Shipment `json:"pending" nullable:"false"`
}

// A cycle occupies [opened_at, closed_at). Reopening the same pond at the
// instant of closure therefore selects only the new cycle.
const historyCycles = `WITH live AS (
	SELECT id, pond, opened_at FROM cycles
	WHERE site=?1 AND opened_at<=?2 AND (closed_at IS NULL OR closed_at>?2)
) `

func (s *Store) History(ctx context.Context, site, at string) (Snapshot, error) {
	return s.history(ctx, site, at, false)
}

// HistoryFor keeps the actor's archive permissions separate from live pond access.
func (s *Store) HistoryFor(ctx context.Context, actor Actor, site, at string) (Snapshot, error) {
	return s.history(ctx, site, at, canReadArchive(actor, site))
}

func (s *Store) history(ctx context.Context, site, at string, withArchive bool) (Snapshot, error) {
	if site != "annan" && site != "hualien" {
		return Snapshot{}, errors.New("請選擇安南或花蓮場")
	}
	when, err := time.Parse(time.RFC3339, at)
	if err != nil || when.Year() < 1900 || when.After(s.now()) {
		return Snapshot{}, errors.New("請指定有效的歷史日期和時間")
	}
	cutoff := timestamp(when)
	return read(ctx, s, func(tx *sql.Tx) (Snapshot, error) {
		view := Snapshot{Site: site, At: cutoff, Ponds: []Pond{}}
		err := each(tx, historyCycles+`
			SELECT p.code,p.zone,coalesce(c.id,''),coalesce(c.opened_at,''),
				coalesce((SELECT t.at FROM event_ponds t JOIN events e ON e.id=t.event_id
					WHERE t.site=p.site AND t.pond=p.code AND t.at<=?2 AND `+pondActivity("c.id")+`
					ORDER BY t.at DESC LIMIT 1),''),
				coalesce((SELECT json_extract(e.payload,'$.lifecycle.action')
					FROM event_ponds t JOIN events e ON e.id=t.event_id
					WHERE t.site=p.site AND t.pond=p.code AND t.at<=?2
						AND e.kind='lifecycle' AND e.replaced_by=''
					ORDER BY t.at DESC,e.seq DESC LIMIT 1),'')
			FROM ponds p LEFT JOIN live c ON c.pond=p.code WHERE p.site=?1 ORDER BY p.rowid`, func(r *sql.Rows) error {
			p := Pond{Holdings: []Holding{}, Status: "empty"}
			p.Site = site
			var action string
			if err := r.Scan(&p.Code, &p.Zone, &p.CycleID, &p.OpenedAt, &p.LatestAt, &action); err != nil {
				return err
			}
			switch {
			case p.CycleID != "" && action == "hold":
				p.Status = "holding"
			case p.CycleID != "":
				p.Status = "active"
			case action == "disable":
				p.Status = "disabled"
			}
			view.Ponds = append(view.Ponds, p)
			return nil
		}, site, cutoff)
		if err != nil {
			return Snapshot{}, err
		}

		byCode := make(map[string]*Pond, len(view.Ponds))
		for i := range view.Ponds {
			byCode[view.Ponds[i].Code] = &view.Ponds[i]
		}
		err = each(tx, historyCycles+`
			SELECT c.pond,l.batch_id,l.sex,sum(l.delta)
			FROM live c JOIN legs l ON l.cycle_id=c.id WHERE l.at<=?2
			GROUP BY l.cycle_id,l.batch_id,l.sex HAVING sum(l.delta)>0 ORDER BY min(l.id)`, func(r *sql.Rows) error {
			var code string
			var h Holding
			if err := r.Scan(&code, &h.BatchID, &h.Sex, &h.Count); err != nil {
				return err
			}
			p := byCode[code]
			p.Holdings = append(p.Holdings, h)
			return nil
		}, site, cutoff)
		if err != nil {
			return Snapshot{}, err
		}
		if site == "annan" {
			if err := historyTags(tx, cutoff, byCode); err != nil {
				return Snapshot{}, err
			}
		}
		if err := historyObservations(tx, site, cutoff, byCode); err != nil {
			return Snapshot{}, err
		}
		view.Pending, err = historyPending(tx, site, cutoff)
		if err != nil {
			return Snapshot{}, err
		}
		if withArchive {
			if err := readArchiveCoverage(tx, &view); err != nil {
				return Snapshot{}, err
			}
		}
		return view, nil
	})
}

// Only project fields known at dispatch. A later receipt, including a zero
// receipt, ends transit at its effective time without leaking arrival details.
func historyPending(tx *sql.Tx, site, cutoff string) ([]Shipment, error) {
	pending := []Shipment{}
	err := each(tx, `SELECT s.id,s.source,s.pond,s.target,s.batch_id,s.sex,s.at,s.sent,s.basis,s.sender,s.note,
		COALESCE(json_extract(e.payload,'$.move.stage'),'')
		FROM shipments s JOIN events e ON e.id=s.id
		WHERE (s.source=?1 OR s.target=?1) AND s.at<=?2 AND (s.arrived_at='' OR s.arrived_at>?2)
		ORDER BY s.at,e.seq`, func(r *sql.Rows) error {
		var x Shipment
		if err := r.Scan(&x.ID, &x.Source, &x.Pond, &x.Target, &x.BatchID, &x.Sex, &x.At,
			&x.Sent, &x.Basis, &x.Sender, &x.Note, &x.SentStage); err != nil {
			return err
		}
		pending = append(pending, x)
		return nil
	}, site, cutoff)
	return pending, err
}

// A visit temporarily overrides the mother's usual pond. Read animal IDs,
// not reusable eye tags or the current brood_animals.pond value.
func historyTags(tx *sql.Tx, cutoff string, ponds map[string]*Pond) error {
	return each(tx, `WITH places AS (
		SELECT m.animal_id,m.pond,
			row_number() OVER (PARTITION BY m.animal_id ORDER BY m.at DESC,e.seq DESC) AS rank
		FROM brood_movements m JOIN events e ON m.id=e.id
		JOIN brood_animals a ON a.id=m.animal_id
		WHERE m.at<=?1 AND (a.retired_at IS NULL OR a.retired_at>?1)
	)
	SELECT coalesce(v.pond,m.pond),count(*)
	FROM places m LEFT JOIN brood_visits v ON v.animal_id=m.animal_id
		AND v.departed_at<=?1 AND (v.returned_at IS NULL OR v.returned_at>?1)
		AND (v.retired_at IS NULL OR v.retired_at>?1)
	WHERE m.rank=1 GROUP BY coalesce(v.pond,m.pond)`, func(r *sql.Rows) error {
		var code string
		var n int
		if err := r.Scan(&code, &n); err != nil {
			return err
		}
		ponds[code].Tagged = n
		return nil
	}, cutoff)
}

func historyObservations(tx *sql.Tx, site, cutoff string, ponds map[string]*Pond) error {
	// The feed slot uses the shift's working day. The effective timestamp still
	// gates every event, so an evening snapshot excludes later meals.
	return each(tx, historyCycles+`
		SELECT c.pond,e.kind,e.at,e.payload FROM live c JOIN events e ON e.cycle_id=c.id
		WHERE e.at<=?2 AND e.replaced_by='' AND (
			(e.kind='feed' AND e.slot>=?3 AND e.slot<?4) OR
			(e.kind IN ('water','sample') AND e.seq=(
				SELECT seq FROM events x WHERE x.cycle_id=e.cycle_id AND x.kind=e.kind
					AND x.replaced_by='' AND x.at<=?2 ORDER BY x.at DESC,`+effectiveSeq("x")+` DESC LIMIT 1)) OR
			(e.kind='journal' AND json_extract(e.payload,'$.observation.journal.kind')='incident'
				AND coalesce(json_extract(e.payload,'$.observation.journal.result'),'')='')
		) ORDER BY e.at,`+effectiveSeq("e"), func(r *sql.Rows) error {
		var code, kind, at, raw string
		if err := r.Scan(&code, &kind, &at, &raw); err != nil {
			return err
		}
		var data Payload
		if err := json.Unmarshal([]byte(raw), &data); err != nil {
			return err
		}
		p := ponds[code]
		switch kind {
		case "water":
			p.Water, p.WaterAt = data.Observation.Water, at
		case "sample":
			p.Sample, p.SampleAt = data.Observation.Sample, at
		case "journal":
			p.Attention = true
		case "feed":
			p.addFeed(*data.Observation.Feed)
		}
		return nil
	}, site, cutoff, cutoff[:10]+"/", cutoff[:10]+"0")
}
