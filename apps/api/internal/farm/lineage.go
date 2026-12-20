package farm

import (
	"database/sql"
	"encoding/json"
	"strconv"
)

const lineageSchema = `
CREATE TABLE IF NOT EXISTS source_lineages(
 site TEXT NOT NULL CHECK(site IN ('annan','hualien')),
 id TEXT NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data,'$.id')=id),
 PRIMARY KEY(site,id)
);`

type Lineage struct {
	ID         string         `json:"id"`
	BatchID    string         `json:"batchId,omitempty"`
	Name       string         `json:"name"`
	Family     string         `json:"family"`
	Generation string         `json:"generation,omitempty"`
	Mother     string         `json:"mother"`
	Genes      string         `json:"genes"`
	Pond       string         `json:"pond"`
	Source     string         `json:"source"`
	Points     []LineagePoint `json:"points" nullable:"false"`
}
type LineagePoint struct {
	Day          string   `json:"day" format:"date"`
	Grams        float64  `json:"grams"`
	SampleCount  int      `json:"sampleCount,omitempty"`
	TotalWeightG *float64 `json:"totalWeightG,omitempty"`
}

// Replay membership at measurement time. Current occupancy cannot establish
// which offspring were sampled before a transfer or a correction.
func readLineages(tx *sql.Tx, site, asOf string) ([]Lineage, error) {
	var out []Lineage
	err := each(tx, "SELECT data FROM source_lineages WHERE site=? ORDER BY id", func(r *sql.Rows) error {
		var data string
		if err := r.Scan(&data); err != nil {
			return err
		}
		var series Lineage
		if err := json.Unmarshal([]byte(data), &series); err != nil {
			return err
		}
		out = append(out, series)
		return nil
	}, site)
	if err != nil {
		return nil, err
	}
	type position struct{ count, index int }
	var previous string
	var active map[string]position
	err = each(tx, `SELECT l.cycle_id,l.at,`+effectiveSeq("e")+`,MIN(l.id),l.pond,l.batch_id,SUM(l.delta),b.name,p.family,p.generation,p.mother,p.genes,''
 FROM legs l JOIN events e ON l.event_id=e.id JOIN batches b ON b.id=l.batch_id JOIN current_batch_profiles p ON p.batch_id=b.id
 WHERE l.site=? AND l.at<=? AND e.replaced_by=''
 GROUP BY l.event_id,l.cycle_id,l.batch_id HAVING SUM(l.delta)<>0
 UNION ALL SELECT e.cycle_id,e.at,`+effectiveSeq("e")+`,0,e.pond,e.batch_id,0,'','','','','',e.payload
 FROM events e WHERE e.site=? AND e.at<=? AND e.kind='sample' AND e.replaced_by=''
 ORDER BY 1,2,3,4`, func(r *sql.Rows) error {
		var line Lineage
		var cycle, at, raw string
		var seq, leg, delta int
		if err := r.Scan(&cycle, &at, &seq, &leg, &line.Pond, &line.BatchID, &delta, &line.Name, &line.Family, &line.Generation, &line.Mother, &line.Genes, &raw); err != nil {
			return err
		}
		if cycle != previous {
			active = make(map[string]position)
			previous = cycle
		}
		batch := line.BatchID
		if delta != 0 {
			pos := active[batch]
			pos.count += delta
			if pos.count <= 0 {
				delete(active, batch)
				return nil
			}
			if delta > 0 {
				line.ID = batch + "/" + cycle + "/" + strconv.Itoa(leg)
				line.Source = "入池 " + at[:10]
				line.Points = []LineagePoint{}
				pos.index = len(out)
				out = append(out, line)
			}
			active[batch] = pos
			return nil
		}
		if batch == "" && len(active) == 1 {
			for id := range active {
				batch = id
			}
		}
		pos, ok := active[batch]
		if !ok {
			return nil
		}
		var data Payload
		if err := json.Unmarshal([]byte(raw), &data); err != nil {
			return err
		}
		if data.Observation == nil {
			return nil
		}
		v := data.Observation.Sample
		if v == nil || v.TotalWeightG == nil || v.SampleCount == nil || *v.SampleCount < 1 || sexValue(v.Sex) != "mixed" {
			return nil
		}
		row := &out[pos.index]
		row.Points = append(row.Points, LineagePoint{
			Day: at[:10], Grams: *v.TotalWeightG / float64(*v.SampleCount),
			SampleCount: *v.SampleCount, TotalWeightG: v.TotalWeightG,
		})
		return nil
	}, site, asOf, site, asOf)
	return out, err
}
