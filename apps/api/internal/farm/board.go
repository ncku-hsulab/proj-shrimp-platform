package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

type Holding struct {
	BatchID string `json:"batchId"`
	Sex     string `json:"sex" enum:"mixed,male,female,unknown"`
	Count   int    `json:"count"`
}
type Pond struct {
	Position
	PendingInventory bool      `json:"pendingInventory,omitempty" doc:"有匯入原表、此池尚未建立過池期，可依池位暫記日常作業"`
	Version          int       `json:"version"`
	Status           string    `json:"status" enum:"active,empty,holding,disabled"`
	CycleID          string    `json:"cycleId,omitempty"`
	OpenedAt         string    `json:"openedAt,omitempty"`
	Holdings         []Holding `json:"holdings" nullable:"false"`
	Tagged           int       `json:"tagged"`
	Water            *Water    `json:"water,omitempty"`
	WaterAt          string    `json:"waterAt,omitempty"`
	Sample           *Sample   `json:"sample,omitempty"`
	SampleAt         string    `json:"sampleAt,omitempty"`
	LatestAt         string    `json:"latestAt,omitempty"`
	TodayFeeds       int       `json:"todayFeeds"`
	TodayGrams       float64   `json:"todayGrams"`
	HasWeight        bool      `json:"hasWeight"`
	OtherUnits       bool      `json:"otherUnits"`
	Attention        bool      `json:"attention"`
}
type Shipment struct {
	ID          string   `json:"id"`
	Source      string   `json:"source" enum:"annan,hualien"`
	Target      string   `json:"target" enum:"annan,hualien"`
	Pond        string   `json:"pond"`
	BatchID     string   `json:"batchId"`
	At          string   `json:"at"`
	Sent        int      `json:"sent"`
	Received    *int     `json:"received,omitempty"`
	ArrivedAt   string   `json:"arrivedAt,omitempty"`
	Explanation string   `json:"explanation,omitempty"`
	Sender      string   `json:"sender"`
	Receiver    string   `json:"receiver,omitempty"`
	SentStage   string   `json:"sentStage,omitempty" doc:"送方於移出時登記的階段，未登記則留空"`
	Note        string   `json:"note,omitempty"`
	Basis       string   `json:"basis"`
	Sex         string   `json:"sex"`
	Receipt     *Receipt `json:"receipt,omitempty"`
}

type Board struct {
	ProfileVersions map[string]int      `json:"profileVersions,omitempty" doc:"已修訂家系的批次版號"`
	BatchSites      map[string][]string `json:"batchSites,omitempty" doc:"依實際存量異動與交接目的地索引批次，含已結束的池期"`
	Ponds           []Pond              `json:"ponds" nullable:"false"`
	Batches         []Batch             `json:"batches" nullable:"false"`
	Shipments       []Shipment          `json:"shipments" nullable:"false"`
	Now             string              `json:"now"`
	Revision        int                 `json:"revision"`
}

func read[T any](ctx context.Context, s *Store, fn func(*sql.Tx) (T, error)) (T, error) {
	var zero T
	tx, err := s.reads.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return zero, err
	}
	defer tx.Rollback()
	v, err := fn(tx)
	// Navigation can cancel the request between Next and Scan. database/sql
	// may close the rows or roll back the transaction before Scan returns.
	if cause := ctx.Err(); cause != nil {
		return zero, cause
	}
	return v, err
}
func each(tx *sql.Tx, q string, fn func(*sql.Rows) error, args ...any) error {
	rows, err := tx.Query(q, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err = fn(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (s *Store) Board(ctx context.Context) (Board, error) {
	return read(ctx, s, func(tx *sql.Tx) (Board, error) {
		b := Board{Now: timestamp(s.now()), Ponds: []Pond{}, Batches: []Batch{}, Shipments: []Shipment{}}
		if err := tx.QueryRow(boardRevisionSQL).Scan(&b.Revision); err != nil {
			return b, err
		}
		index := map[string]int{}
		scopes := map[[2]string]int{}
		err := each(tx, `SELECT p.site,p.code,p.zone,p.version,p.status,p.cycle_id,COALESCE(c.opened_at,''),`+pendingInventorySQL+`,
   (SELECT count(*) FROM brood_animals WHERE p.site='annan' AND pond=p.code AND retired_at IS NULL),
   COALESCE((SELECT t.at FROM event_ponds t JOIN events e ON e.id=t.event_id
       WHERE t.site=p.site AND t.pond=p.code AND `+pondActivity("p.cycle_id")+` ORDER BY t.at DESC LIMIT 1),'')
   FROM ponds p LEFT JOIN cycles c ON c.id=p.cycle_id ORDER BY p.rowid`, func(r *sql.Rows) error {
			p := Pond{Holdings: []Holding{}}
			if err := r.Scan(&p.Site, &p.Code, &p.Zone, &p.Version, &p.Status, &p.CycleID, &p.OpenedAt, &p.PendingInventory, &p.Tagged, &p.LatestAt); err != nil {
				return err
			}
			if p.CycleID != "" {
				index[p.CycleID] = len(b.Ponds)
			}
			if p.CycleID != "" || p.PendingInventory {
				scopes[[2]string{p.Site, p.Code}] = len(b.Ponds)
			}
			b.Ponds = append(b.Ponds, p)
			return nil
		})
		if err != nil {
			return b, err
		}
		err = each(tx, `SELECT l.cycle_id,l.batch_id,l.sex,SUM(l.delta) FROM legs l JOIN ponds p ON p.cycle_id=l.cycle_id
   GROUP BY l.cycle_id,l.batch_id,l.sex HAVING SUM(l.delta)>0 ORDER BY MIN(l.id)`, func(r *sql.Rows) error {
			var id string
			var h Holding
			if err := r.Scan(&id, &h.BatchID, &h.Sex, &h.Count); err != nil {
				return err
			}
			p := &b.Ponds[index[id]]
			p.Holdings = append(p.Holdings, h)
			return nil
		})
		if err != nil {
			return b, err
		}
		// A pond summary needs only the most recent water/sample and today's meals.
		err = each(tx, `SELECT e.site,e.pond,e.kind,e.at,e.payload FROM ponds p JOIN events e ON e.cycle_id=p.cycle_id AND e.site=p.site AND e.pond=p.code
   WHERE e.replaced_by='' AND (
    (e.kind='feed' AND e.slot>=? AND e.slot<?) OR
    (e.kind IN ('water','sample') AND e.seq=(SELECT seq FROM events x WHERE x.cycle_id=e.cycle_id AND x.site=e.site AND x.pond=e.pond AND x.kind=e.kind AND x.replaced_by='' ORDER BY x.at DESC,`+effectiveSeq("x")+` DESC LIMIT 1)) OR
    (e.kind='journal' AND json_extract(e.payload,'$.observation.journal.kind')='incident' AND COALESCE(json_extract(e.payload,'$.observation.journal.result'),'')='')
   )`, func(r *sql.Rows) error {
			var site, pond, kind, at, body string
			var data Payload
			if err := r.Scan(&site, &pond, &kind, &at, &body); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(body), &data); err != nil {
				return err
			}
			i, ok := scopes[[2]string{site, pond}]
			if !ok {
				return nil
			}
			p := &b.Ponds[i]
			switch kind {
			case "water":
				p.Water = data.Observation.Water
				p.WaterAt = at
			case "sample":
				p.Sample = data.Observation.Sample
				p.SampleAt = at
			case "feed":
				p.addFeed(*data.Observation.Feed)
			case "journal":
				p.Attention = true
			}
			return nil
		}, b.Now[:10]+"/", b.Now[:10]+"0")
		if err != nil {
			return b, err
		}
		// Current holdings alone would hide a batch after harvest. An incoming
		// batch is already relevant to the destination while awaiting receipt.
		b.BatchSites = make(map[string][]string)
		err = each(tx, `SELECT batch_id, site FROM legs UNION SELECT batch_id,target FROM shipments ORDER BY 1,2`, func(r *sql.Rows) error {
			var batchID, site string
			if err := r.Scan(&batchID, &site); err != nil {
				return err
			}
			b.BatchSites[batchID] = append(b.BatchSites[batchID], site)
			return nil
		})
		if err != nil {
			return b, err
		}
		b.ProfileVersions = make(map[string]int)
		err = each(tx, `SELECT b.id,b.name,p.family,p.generation,p.mother,p.father,b.spawn_date,p.method,b.stage,b.raw,b.sex,b.n5,p.genes,p.version
 FROM batches b JOIN current_batch_profiles p ON p.batch_id=b.id ORDER BY b.rowid DESC`, func(r *sql.Rows) error {
			var x Batch
			var version int
			if err := r.Scan(&x.ID, &x.Name, &x.Family, &x.Generation, &x.Mother, &x.Father, &x.SpawnDate, &x.Method, &x.Stage, &x.Raw, &x.Sex, &x.N5, &x.Genes, &version); err != nil {
				return err
			}
			if version > 0 {
				b.ProfileVersions[x.ID] = version
			}
			b.Batches = append(b.Batches, x)
			return nil
		})
		if err != nil {
			return b, err
		}
		err = each(tx, `SELECT s.id,s.source,s.target,s.pond,s.batch_id,s.at,s.sent,s.received,s.arrived_at,s.explanation,s.sender,s.receiver,s.note,s.basis,s.sex,
  COALESCE(json_extract(dispatch.payload,'$.move.stage'),''),COALESCE(e.payload,'{}')
  FROM shipments s JOIN events dispatch ON dispatch.id=s.id LEFT JOIN events e ON s.receipt=e.id
  ORDER BY s.arrived_at='' DESC,s.at DESC`, func(r *sql.Rows) error {
			var x Shipment
			var raw string
			var data Payload
			if err := r.Scan(&x.ID, &x.Source, &x.Target, &x.Pond, &x.BatchID, &x.At, &x.Sent, &x.Received, &x.ArrivedAt, &x.Explanation, &x.Sender, &x.Receiver, &x.Note, &x.Basis, &x.Sex, &x.SentStage, &raw); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(raw), &data); err != nil {
				return err
			}
			x.Receipt = data.Receive
			b.Shipments = append(b.Shipments, x)
			return nil
		})
		return b, err
	})
}
func (s *Store) Brood(ctx context.Context) (BroodView, error) { return read(ctx, s, ReadBrood) }

type Event struct {
	ID         string  `json:"id"`
	Kind       string  `json:"kind" enum:"water,feed,additive,sample,journal,check,stock,move,harvest,receive,lifecycle,brood,lab"`
	Site       string  `json:"site" enum:"annan,hualien"`
	Pond       string  `json:"pond"`
	CycleID    string  `json:"cycleId,omitempty"`
	BatchID    string  `json:"batchId,omitempty"`
	Actor      string  `json:"actor"`
	Source     string  `json:"source"`
	At         string  `json:"at"`
	Recorded   string  `json:"recorded"`
	Summary    string  `json:"summary"`
	Note       string  `json:"note,omitempty"`
	Supersedes string  `json:"supersedes,omitempty"`
	ReplacedBy string  `json:"replacedBy,omitempty"`
	PaperID    string  `json:"paperId,omitempty" doc:"原始紙單識別碼"`
	PaperIndex *int    `json:"paperIndex,omitempty" doc:"紙單列索引，從 0 開始"`
	Data       Payload `json:"data"`
}
type Filter struct {
	Site   string `query:"site" enum:"annan,hualien"`
	Pond   string `query:"pond" maxLength:"24"`
	Cycle  string `query:"cycle" maxLength:"64"`
	Batch  string `query:"batch" maxLength:"64"`
	Kind   string `query:"kind" maxLength:"24"`
	From   string `query:"from" format:"date"`
	To     string `query:"to" format:"date"`
	Search string `query:"search" maxLength:"128"`
	Before string `query:"before" maxLength:"64"`
	Limit  int    `query:"limit" default:"60" minimum:"1" maximum:"300"`
	Audit  bool   `query:"audit"`
	// Samples sent out whose result has not come back.
	AwaitingResult bool `query:"awaitingResult" doc:"只列尚待回報的送檢紀錄"`
}
type Page struct {
	Items []Event `json:"items" nullable:"false"`
	Next  string  `json:"next,omitempty"`
}

func (s *Store) Events(ctx context.Context, f Filter) (Page, error) {
	return read(ctx, s, func(tx *sql.Tx) (Page, error) { return events(tx, f) })
}
func events(tx *sql.Tx, f Filter) (Page, error) {
	return readEvents(tx, f, false)
}
func readEvents(tx *sql.Tx, f Filter, diary bool) (Page, error) {
	where := []string{"1=1"}
	args := []any{}
	add := func(q string, a ...any) { where = append(where, q); args = append(args, a...) }
	order, cursor := "e.seq", "cursor.seq"
	if !f.Audit {
		add("e.replaced_by=''")
		order, cursor = effectiveSeq("e"), effectiveSeq("cursor")
	}
	if diary {
		add("(e.kind IN ('journal','additive') OR e.note<>'')")
	}
	if f.Site != "" {
		add("e.site=?", f.Site)
	}
	if f.Pond != "" && f.Cycle != "" {
		add("e.id IN (SELECT event_id FROM event_ponds WHERE cycle_id=? AND pond=?)", f.Cycle, f.Pond)
	} else if f.Pond != "" {
		add("e.id IN (SELECT event_id FROM event_ponds WHERE pond=?)", f.Pond)
	} else if f.Cycle != "" {
		add("e.id IN (SELECT event_id FROM event_ponds WHERE cycle_id=?)", f.Cycle)
	}
	if f.Batch != "" {
		add("(e.batch_id=? OR e.id IN (SELECT event_id FROM legs WHERE batch_id=?))", f.Batch, f.Batch)
	}
	if f.From != "" {
		add("e.at>=?", f.From)
	}
	if f.To != "" {
		add("e.at<?", f.To+"Z")
	}
	if f.Kind != "" {
		add("e.kind=?", f.Kind)
	}
	if f.AwaitingResult {
		add("e.kind='lab' AND json_extract(e.payload,'$.lab.result')='pending'")
	}
	extra := ""
	if f.Search != "" {
		extra = " LEFT JOIN current_batch_profiles profile ON profile.batch_id=b.id "
		add("instr(lower(COALESCE(e.pond,'')||' '||e.summary||' '||e.note||' '||e.actor||' '||COALESCE(b.name,'')||' '||COALESCE(b.family,'')||' '||COALESCE(profile.family,'')||' '||COALESCE(profile.genes,'')||' '||COALESCE(pr.paper_id,'')||' '||e.id),lower(?))>0", strings.TrimSpace(f.Search))
	}
	if f.Before != "" {
		add("(e.at,"+order+")<(SELECT cursor.at,"+cursor+" FROM events cursor WHERE cursor.id=?)", f.Before)
	}
	if f.Limit <= 0 {
		f.Limit = 60
	}
	args = append(args, f.Limit+1)
	page := Page{Items: []Event{}}
	err := each(tx, `SELECT e.id,e.kind,e.site,COALESCE(e.pond,''),e.cycle_id,e.batch_id,e.actor,e.source,e.at,e.recorded,e.summary,e.note,e.supersedes,e.replaced_by,COALESCE(pr.paper_id,''),pr.row_index,e.payload
 FROM events e LEFT JOIN batches b ON b.id=e.batch_id LEFT JOIN paper_rows pr ON pr.entry_id=e.id `+extra+` WHERE `+strings.Join(where, " AND ")+" ORDER BY e.at DESC,"+order+" DESC LIMIT ?", func(r *sql.Rows) error {
		var x Event
		var raw string
		if err := r.Scan(&x.ID, &x.Kind, &x.Site, &x.Pond, &x.CycleID, &x.BatchID, &x.Actor, &x.Source, &x.At, &x.Recorded, &x.Summary, &x.Note, &x.Supersedes, &x.ReplacedBy, &x.PaperID, &x.PaperIndex, &raw); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(raw), &x.Data); err != nil {
			return err
		}
		page.Items = append(page.Items, x)
		return nil
	}, args...)
	if len(page.Items) > f.Limit {
		page.Items = page.Items[:f.Limit]
		page.Next = page.Items[len(page.Items)-1].ID
	}
	return page, err
}

type Cycle struct {
	ID       string `json:"id"`
	OpenedAt string `json:"openedAt"`
	ClosedAt string `json:"closedAt,omitempty"`
	Reason   string `json:"reason,omitempty"`
}
type PondQuery struct {
	Site  string `path:"site" enum:"annan,hualien"`
	Pond  string `path:"pond" maxLength:"24"`
	Cycle string `query:"cycle" maxLength:"64"`
	Month string `query:"month" pattern:"^[0-9]{4}-(0[1-9]|1[012])$"`
}
type Detail struct {
	IndividualMonths []IndividualMonth `json:"individualMonths,omitempty" doc:"眼標觀測逐月統計，不併入全池抽樣"`
	Checklists       []ChecklistEntry  `json:"checklists,omitempty" doc:"有效巡檢，死亡觀察不扣庫存"`
	Cycles           []Cycle           `json:"cycles" nullable:"false"`
	Current          string            `json:"current,omitempty"`
	Metrics          Metrics           `json:"metrics"`
	Recent           []Event           `json:"recent" nullable:"false"`
	Water            []Reading         `json:"water" nullable:"false"`
}
type Reading struct {
	At   string `json:"at"`
	Data Water  `json:"data"`
}

func (s *Store) Detail(ctx context.Context, q PondQuery) (Detail, error) {
	return read(ctx, s, func(tx *sql.Tx) (Detail, error) {
		d := Detail{Cycles: []Cycle{}, Recent: []Event{}, Water: []Reading{}}
		p, err := pondState(tx, q.Site, q.Pond)
		if err != nil {
			return d, err
		}
		d.Current = p.cycle
		matched := q.Cycle == ""
		err = each(tx, "SELECT id,opened_at,COALESCE(closed_at,''),COALESCE(close_note,'') FROM cycles WHERE site=? AND pond=? ORDER BY opened_at DESC,rowid DESC", func(r *sql.Rows) error {
			var x Cycle
			if err := r.Scan(&x.ID, &x.OpenedAt, &x.ClosedAt, &x.Reason); err != nil {
				return err
			}
			if x.ID == q.Cycle {
				matched = true
				d.Current = x.ID
			}
			d.Cycles = append(d.Cycles, x)
			return nil
		}, q.Site, q.Pond)
		if err != nil {
			return d, err
		}
		if !matched {
			return d, errors.New("找不到此池期")
		}
		var series []MetricInput
		if d.Current != "" {
			series, err = cycleInputs(tx, d.Current, q.Month, "", func(event cycleEvent) {
				if w := event.Observation.Water; w != nil {
					d.Water = append(d.Water, Reading{event.at, *w})
				}
			})
			if err != nil {
				return d, err
			}
			f := Filter{Cycle: d.Current, Limit: 20}
			if q.Month != "" {
				f.From = q.Month + "-01"
				f.To = q.Month + "-31"
			}
			recent, err := events(tx, f)
			if err != nil {
				return d, err
			}
			d.Recent = recent.Items
			if q.Site == "annan" {
				if err := readFieldReport(tx, &d, q.Month); err != nil {
					return d, err
				}
			}
		}
		if d.Current == "" && len(d.Cycles) == 0 && p.status == "empty" {
			// Show pre-inventory entries only in this pond's activity, never in cycle metrics.
			f := Filter{Site: q.Site, Pond: q.Pond, Limit: 20}
			if q.Month != "" {
				f.From = q.Month + "-01"
				f.To = q.Month + "-31"
			}
			recent, err := events(tx, f)
			if err != nil {
				return d, err
			}
			d.Recent = recent.Items
		}
		d.Metrics, err = Measure(q.Site, q.Month, series)
		return d, err
	})
}

func (p *Pond) addFeed(feed Feed) {
	p.TodayFeeds++
	var mass massTally
	mass.add(feed)
	if mass.offered != nil {
		p.HasWeight = true
		p.TodayGrams += *mass.offered
	}
	p.OtherUnits = p.OtherUnits || mass.otherUnits
}

// A movement can touch multiple ponds. Use only this cycle's signed legs,
// never the full shipment count or a different destination's allocation.
type cycleEvent struct {
	MetricInput
	at, source string
	delta      int64
	body       Payload
}

// Detail and monthly close share one effective ledger. Earlier stock changes
// and samples establish the scope and ADG baseline. Only two feed months are
// needed for FCR, and cross-midnight entries follow the explicit working day.
func cycleInputs(tx *sql.Tx, cycle, month, through string, visit func(cycleEvent)) ([]MetricInput, error) {
	return cycleWindow(tx, cycle, month, through, "", visit)
}

func cycleWindow(tx *sql.Tx, cycle, month, through, since string, visit func(cycleEvent)) ([]MetricInput, error) {
	query := `SELECT e.id,e.at,e.source,e.pond=t.pond,e.batch_id,e.payload,
   (SELECT SUM(l.delta) FROM legs l WHERE l.event_id=e.id AND l.cycle_id=t.cycle_id)
   FROM event_ponds t JOIN events e ON e.id=t.event_id
   WHERE t.cycle_id=? AND e.replaced_by='' AND e.kind NOT IN ('journal','lab')`
	args := []any{cycle}
	if through != "" {
		query += " AND e.at<=?"
		args = append(args, through)
	}
	if since != "" {
		// Only stock events preceding the window can affect today's population.
		query += ` AND (e.kind IN ('stock','move','receive','harvest','brood') OR
  (e.kind IN ('sample','feed','additive') AND e.at>=?))`
		args = append(args, since)
	}
	var next string
	if month != "" {
		start, err := time.Parse("2006-01", month)
		if err != nil {
			return nil, errors.New("月份請填寫 YYYY-MM")
		}
		previous := start.AddDate(0, -1, 0).Format(time.DateOnly)
		next = start.AddDate(0, 1, 0).Format(time.DateOnly)
		// An Annan overnight meal may land on the first day of the
		// following month. Fetch that day's inventory changes to detect
		// a different population at feeding, not to change month-end stock.
		afterShift := start.AddDate(0, 1, 1).Format(time.DateOnly)
		query += ` AND ((e.kind='feed' AND e.slot>=? AND e.slot<?)
      OR (e.kind<>'feed' AND e.at<? AND (e.kind NOT IN ('water','check') OR e.at>=?))
      OR (e.site='annan' AND e.kind IN ('stock','move','receive','harvest','brood') AND e.at>=? AND e.at<?))`
		args = append(args, previous, next, next, start.Format(time.DateOnly), next, afterShift)
	}
	query += " ORDER BY e.at," + effectiveSeq("e")
	var series []MetricInput
	balances := map[string]int64{}
	err := each(tx, query, func(r *sql.Rows) error {
		var v cycleEvent
		var raw string
		var origin bool
		var delta sql.NullInt64
		if err := r.Scan(&v.ID, &v.at, &v.source, &origin, &v.BatchID, &raw, &delta); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(raw), &v.body); err != nil {
			return err
		}
		v.At = parsed(v.at)
		// Keep individually tagged animals in the physical head count.
		if b := v.body.Brood; b != nil {
			switch b.Action {
			case "tag":
				delta.Int64++
			case "move", "visit", "return", "retire":
				delta.Valid = true
				delta.Int64 = 1
				if origin {
					delta.Int64 = -1
				}
			}
		}
		if delta.Valid {
			v.delta = delta.Int64
			v.StockChange = v.delta != 0
			balances[v.BatchID] += v.delta
			if balances[v.BatchID] == 0 {
				delete(balances, v.BatchID)
			}
		}
		if v.body.Observation != nil {
			v.Observation = *v.body.Observation
			v.PartialBatch = v.BatchID != "" && len(balances) > 1
		}
		if next == "" || v.at < next || v.Observation.Feed != nil {
			visit(v)
		}
		if v.StockChange || v.Observation.Sample != nil || v.Observation.Feed != nil || v.Observation.Check != nil {
			series = append(series, v.MetricInput)
		}
		return nil
	}, args...)
	return series, err
}
