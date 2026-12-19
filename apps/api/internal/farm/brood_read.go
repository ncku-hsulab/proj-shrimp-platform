package farm

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
)

// BroodView separates the current roster from permanent records of visits and observations.
type BroodView struct {
	Animals       []BroodAnimal      `json:"animals" nullable:"false"`
	Retired       []BroodAnimal      `json:"retired" nullable:"false"`
	Movements     []BroodMovement    `json:"movements" nullable:"false"`
	Visits        []BroodVisit       `json:"visits" nullable:"false"`
	Spawns        []BroodSpawn       `json:"spawns" nullable:"false"`
	Observations  []BroodObservation `json:"observations" nullable:"false"`
	SameTimeOrder map[string]int     `json:"sameTimeOrder,omitempty" doc:"同一時刻以帳本次序排序，索引為動作與紀錄 ID"`
}

type BroodAnimal struct {
	ID         string   `json:"id"`
	Tag        string   `json:"tag"`
	Sex        string   `json:"sex" enum:"F,M"`
	Pond       string   `json:"pond"`
	BatchID    string   `json:"batchId"`
	TaggedAt   string   `json:"taggedAt" format:"date-time"`
	UpdatedAt  string   `json:"updatedAt" format:"date-time"`
	WeightG    *float64 `json:"weightG,omitempty"`
	OvaryStage *float64 `json:"ovaryStage,omitempty"`
	VisitID    string   `json:"visitId,omitempty"`
	RetiredAt  string   `json:"retiredAt,omitempty" format:"date-time"`
	Reason     string   `json:"reason,omitempty"`
}

type BroodMovement struct {
	ID       string `json:"id"`
	AnimalID string `json:"animalId"`
	From     string `json:"from,omitempty" doc:"上眼標時未從其他缸移入"`
	Pond     string `json:"pond"`
	At       string `json:"at" format:"date-time"`
	Actor    string `json:"actor"`
}

type BroodVisit struct {
	ID         string `json:"id"`
	AnimalID   string `json:"animalId"`
	Tag        string `json:"tag"`
	From       string `json:"from"`
	Pond       string `json:"pond"`
	DepartedAt string `json:"departedAt" format:"date-time"`
	ReturnedAt string `json:"returnedAt,omitempty" format:"date-time"`
	RetiredAt  string `json:"retiredAt,omitempty" format:"date-time"`
	Reason     string `json:"reason,omitempty"`
	SpawnID    string `json:"spawnId,omitempty"`
}

type BroodSpawn struct {
	ID                string            `json:"id"`
	CycleID           string            `json:"cycleId,omitempty" doc:"母蝦產卵當時的原池期"`
	VisitID           string            `json:"visitId"`
	Tag               string            `json:"tag"`
	Pond              string            `json:"pond"`
	SpawnedAt         string            `json:"spawnedAt" format:"date-time"`
	Eggs              *int              `json:"eggs,omitempty"`
	FertilityPct      *float64          `json:"fertilityPct,omitempty"`
	Method            string            `json:"method,omitempty"`
	Father            string            `json:"father,omitempty"`
	Status            string            `json:"status" enum:"spawned,hatched,distributed,ended"`
	HatchedAt         string            `json:"hatchedAt,omitempty" format:"date-time"`
	N2                int               `json:"n2,omitempty"`
	TemporaryLocation string            `json:"temporaryLocation,omitempty"`
	NurseryPrep       string            `json:"nurseryPrep,omitempty"`
	Handover          string            `json:"handover,omitempty"`
	N5                int               `json:"n5,omitempty"`
	EndedAt           string            `json:"endedAt,omitempty" format:"date-time"`
	Reason            string            `json:"reason,omitempty"`
	BatchID           string            `json:"batchId,omitempty"`
	Name              string            `json:"name,omitempty"`
	Family            string            `json:"family,omitempty"`
	Generation        string            `json:"generation,omitempty"`
	DistributedAt     string            `json:"distributedAt,omitempty" format:"date-time"`
	Allocations       []BroodAllocation `json:"allocations" nullable:"false"`
	Readings          []BroodEggReading `json:"readings,omitempty" nullable:"false" doc:"分次補登的卵數和受精率，依觀測時間由新到舊"`
}

type BroodEggReading struct {
	ID           string   `json:"id"`
	At           string   `json:"at" format:"date-time"`
	Actor        string   `json:"actor"`
	Eggs         *int     `json:"eggs,omitempty"`
	FertilityPct *float64 `json:"fertilityPct,omitempty"`
	Note         string   `json:"note,omitempty"`
}

type BroodObservation struct {
	ID               string   `json:"id"`
	AnimalID         string   `json:"animalId"`
	Tag              string   `json:"tag"`
	Pond             string   `json:"pond"`
	At               string   `json:"at" format:"date-time"`
	Actor            string   `json:"actor"`
	WeightG          *float64 `json:"weightG,omitempty"`
	OvaryStage       *float64 `json:"ovaryStage,omitempty"`
	StageNotMeasured string   `json:"stageNotMeasured,omitempty"`
	ShellStatus      string   `json:"shellStatus,omitempty" enum:"changed,pending,unmarked"`
	ShellPrevious    string   `json:"shellPrevious,omitempty"`
	ShellCurrent     string   `json:"shellCurrent,omitempty"`
	ShellNote        string   `json:"shellNote,omitempty"`
	Note             string   `json:"note,omitempty"`
}

// TaggedCount counts only live, physically present individuals. The group's untagged
// balance has already been reduced when each tag was assigned.
func TaggedCount(tx *sql.Tx, pond string) (int, error) {
	var count int
	err := tx.QueryRow("SELECT count(*) FROM brood_animals WHERE pond = ? AND retired_at IS NULL", pond).Scan(&count)
	return count, err
}

// AwaitingBroodReturn checks whether a maturation tank still has a mother
// away in a spawning bucket. This does not add her to the physical headcount.
func AwaitingBroodReturn(tx *sql.Tx, pond string) (bool, error) {
	var pending bool
	err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM brood_visits WHERE from_pond=? AND returned_at IS NULL AND retired_at IS NULL)", pond).Scan(&pending)
	return pending, err
}

// ReadBrood reads all projections in the caller's snapshot.
func ReadBrood(tx *sql.Tx) (BroodView, error) {
	view := BroodView{Animals: []BroodAnimal{}, Retired: []BroodAnimal{}}
	// The most recent weight and stage can come from different observations, including stage 0.
	err := each(tx, `
		SELECT a.id, a.tag, a.sex, a.pond, a.batch_id, a.tagged_at, a.updated_at, coalesce(v.id, ''),
		       coalesce(a.retired_at,''), coalesce(a.reason,''),
		       (SELECT weight_g FROM brood_observations WHERE animal_id = a.id AND weight_g IS NOT NULL ORDER BY at DESC, rowid DESC LIMIT 1),
		       (SELECT ovary_stage FROM brood_observations WHERE animal_id = a.id AND ovary_stage IS NOT NULL ORDER BY at DESC, rowid DESC LIMIT 1)
		  FROM brood_animals a LEFT JOIN brood_visits v ON v.animal_id = a.id AND v.returned_at IS NULL AND v.retired_at IS NULL
		 ORDER BY a.retired_at DESC, a.pond, a.tag`, func(r *sql.Rows) error {
		var a BroodAnimal
		if err := r.Scan(&a.ID, &a.Tag, &a.Sex, &a.Pond, &a.BatchID, &a.TaggedAt, &a.UpdatedAt, &a.VisitID, &a.RetiredAt, &a.Reason, &a.WeightG, &a.OvaryStage); err != nil {
			return err
		}
		if a.RetiredAt == "" {
			view.Animals = append(view.Animals, a)
		} else {
			view.Retired = append(view.Retired, a)
		}
		return nil
	})
	if err != nil {
		return BroodView{}, err
	}

	view.Movements, err = readBroodRows(tx, `
		SELECT id, animal_id, from_pond, pond, at, actor FROM brood_movements ORDER BY at DESC, rowid DESC`, func(r *sql.Rows, m *BroodMovement) error {
		return r.Scan(&m.ID, &m.AnimalID, &m.From, &m.Pond, &m.At, &m.Actor)
	})
	if err != nil {
		return BroodView{}, err
	}

	view.Visits, err = readBroodRows(tx, `
		SELECT v.id, a.id, a.tag, v.from_pond, v.pond, v.departed_at, coalesce(v.returned_at, ''),
		       coalesce(v.retired_at, ''), CASE WHEN v.retired_at IS NOT NULL THEN a.reason ELSE '' END, coalesce(s.id, '')
		  FROM brood_visits v JOIN brood_animals a ON a.id = v.animal_id LEFT JOIN brood_spawns s ON s.visit_id = v.id
		 ORDER BY v.departed_at DESC, v.rowid DESC`, func(r *sql.Rows, v *BroodVisit) error {
		return r.Scan(&v.ID, &v.AnimalID, &v.Tag, &v.From, &v.Pond, &v.DepartedAt, &v.ReturnedAt, &v.RetiredAt, &v.Reason, &v.SpawnID)
	})
	if err != nil {
		return BroodView{}, err
	}

	view.Spawns, err = readBroodSpawns(tx)
	if err != nil {
		return BroodView{}, err
	}
	err = readBroodEvents(tx, &view)
	return view, err
}

// Only measured values enter brood_observations. Replay notes against the
// active ID at the time of the event, including same-minute tag reassignments.
// A shell label is never used to resolve the identity of an animal.
func readBroodEvents(tx *sql.Tx, view *BroodView) error {
	type firstEvent struct {
		key string
		seq int
	}
	spawns := make(map[string]*BroodSpawn, len(view.Spawns))
	for i := range view.Spawns {
		spawns[view.Spawns[i].ID] = &view.Spawns[i]
	}
	view.Observations = []BroodObservation{}
	view.SameTimeOrder = map[string]int{}
	byTime := map[string]firstEvent{}
	tags, visits := map[string]string{}, map[string]string{}
	err := each(tx, `SELECT e.id,e.seq,e.at,e.actor,coalesce(o.pond,e.pond,''),
		coalesce(o.animal_id,''),o.weight_g,o.ovary_stage,coalesce(nullif(o.note,''),e.note),e.payload
		FROM events e LEFT JOIN brood_observations o ON o.id=e.id
		WHERE e.kind='brood' ORDER BY e.at,e.seq`, func(rows *sql.Rows) error {
		var o BroodObservation
		var raw []byte
		var seq int
		if err := rows.Scan(&o.ID, &seq, &o.At, &o.Actor, &o.Pond, &o.AnimalID, &o.WeightG, &o.OvaryStage, &o.Note, &raw); err != nil {
			return err
		}
		var event struct {
			Brood BroodCommand `json:"brood"`
		}
		if err := json.Unmarshal(raw, &event); err != nil {
			return err
		}
		cmd := event.Brood
		cmd.trimNotes()
		o.Tag = strings.ToUpper(strings.TrimSpace(cmd.Tag))
		if o.Note == "" {
			o.Note = strings.TrimSpace(cmd.Note)
		}
		id := o.ID
		switch cmd.Action {
		case "tag":
			tags[o.Tag] = id
		case "visit":
			visits[o.Tag] = id
		case "return":
			id = visits[o.Tag]
		case "retire":
			id = tags[o.Tag]
			delete(tags, o.Tag)
		case "observe":
			if o.AnimalID == "" {
				o.AnimalID = tags[o.Tag]
				if o.AnimalID == "" {
					return errors.New("觀測缺少對應的眼標個體")
				}
			}
			o.StageNotMeasured = cmd.StageNotMeasured
			o.ShellStatus, o.ShellPrevious, o.ShellCurrent, o.ShellNote = cmd.ShellStatus, cmd.ShellPrevious, cmd.ShellCurrent, cmd.ShellNote
		case "hatch", "end", "distribute", "recordEggs":
			spawn := spawns[cmd.SpawnID]
			if spawn == nil {
				return errors.New("找不到產苗後續對應的產卵紀錄")
			}
			if cmd.Action == "recordEggs" {
				spawn.Readings = append(spawn.Readings, BroodEggReading{ID: id, At: o.At, Actor: o.Actor, Eggs: cmd.Eggs, FertilityPct: cmd.FertilityPct, Note: o.Note})
			} else {
				id = spawn.ID
				if cmd.Action == "hatch" {
					spawn.TemporaryLocation, spawn.NurseryPrep, spawn.Handover = cmd.TemporaryLocation, cmd.NurseryPrep, cmd.Handover
				}
			}
		}
		if o.AnimalID != "" {
			view.Observations = append(view.Observations, o)
		}
		key := cmd.Action + "-" + id
		if other, ok := byTime[o.At]; ok {
			view.SameTimeOrder[other.key] = other.seq
			view.SameTimeOrder[key] = seq
		} else {
			byTime[o.At] = firstEvent{key, seq}
		}
		return nil
	})
	slices.Reverse(view.Observations)
	for _, spawn := range spawns {
		slices.Reverse(spawn.Readings)
	}
	return err
}

func readBroodSpawns(tx *sql.Tx) ([]BroodSpawn, error) {
	spawns, err := readBroodRows(tx, `
		SELECT s.id, e.cycle_id, v.id, a.tag, v.pond, s.spawned_at, s.eggs, s.fertility_pct, s.method, s.father, s.status,
		       coalesce(s.hatched_at, ''), coalesce(s.n2, 0), coalesce(s.n5, 0), coalesce(s.ended_at, ''), coalesce(s.reason, ''),
		       coalesce(s.batch_id, ''), coalesce(s.name, ''), coalesce(s.family, ''), coalesce(s.generation, ''), coalesce(s.distributed_at, '')
		  FROM brood_spawns s JOIN brood_visits v ON v.id = s.visit_id JOIN brood_animals a ON a.id = v.animal_id
		  JOIN events e ON e.id = s.id
		 ORDER BY s.spawned_at DESC, s.rowid DESC`, func(r *sql.Rows, s *BroodSpawn) error {
		s.Allocations = []BroodAllocation{}
		return r.Scan(&s.ID, &s.CycleID, &s.VisitID, &s.Tag, &s.Pond, &s.SpawnedAt, &s.Eggs, &s.FertilityPct, &s.Method, &s.Father, &s.Status,
			&s.HatchedAt, &s.N2, &s.N5, &s.EndedAt, &s.Reason, &s.BatchID, &s.Name, &s.Family, &s.Generation, &s.DistributedAt)
	})
	if err != nil || len(spawns) == 0 {
		return spawns, err
	}
	indices := make(map[string]int, len(spawns))
	for i := range spawns {
		indices[spawns[i].ID] = i
	}
	err = each(tx, "SELECT spawn_id, pond, count FROM brood_allocations ORDER BY spawn_id, pond", func(rows *sql.Rows) error {
		var id string
		var entry BroodAllocation
		if err := rows.Scan(&id, &entry.Pond, &entry.Count); err != nil {
			return err
		}
		spawns[indices[id]].Allocations = append(spawns[indices[id]].Allocations, entry)
		return nil
	})
	return spawns, err
}

func readBroodRows[T any](tx *sql.Tx, query string, scan func(*sql.Rows, *T) error) ([]T, error) {
	result := []T{}
	err := each(tx, query, func(rows *sql.Rows) error {
		var item T
		if err := scan(rows, &item); err != nil {
			return err
		}
		result = append(result, item)
		return nil
	})
	return result, err
}
