package farm

import "context"

// Date-only evidence belongs to a separate ledger. A transfer can have a
// measured mass but no headcount, or a known destination without an exit date.
const reconstructedSchema = `
CREATE TABLE IF NOT EXISTS historical_steps (
 site TEXT NOT NULL CHECK(site IN ('annan','hualien')),
 batch TEXT NOT NULL CHECK(batch<>''),
 family TEXT NOT NULL,
 day TEXT NOT NULL CHECK(length(day)=10 AND date(day,'+0 days') IS day),
 kind TEXT NOT NULL,
 origin TEXT NOT NULL, pond TEXT NOT NULL, amount TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source<>''),
 PRIMARY KEY(site,batch,day,kind,origin,pond,source)
) WITHOUT ROWID;`

type HistoricalStep struct {
	Batch  string `json:"batch"`
	Family string `json:"family"`
	Day    string `json:"day"`
	Kind   string `json:"kind"`
	Origin string `json:"origin"`
	Pond   string `json:"pond"`
	Amount string `json:"amount"`
	Source string `json:"source"`
}

func (s *Store) HistoricalSteps(ctx context.Context, actor Actor, site string) ([]HistoricalStep, error) {
	if !canReadArchive(actor, site) {
		return nil, ErrForbidden
	}
	rows, err := s.reads.QueryContext(ctx, `SELECT batch,family,day,kind,origin,pond,amount,source FROM historical_steps WHERE site=? ORDER BY day DESC,batch,pond,kind`, site)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	steps := []HistoricalStep{}
	for rows.Next() {
		var r HistoricalStep
		if err = rows.Scan(&r.Batch, &r.Family, &r.Day, &r.Kind, &r.Origin, &r.Pond, &r.Amount, &r.Source); err != nil {
			return nil, err
		}
		steps = append(steps, r)
	}
	return steps, rows.Err()
}
