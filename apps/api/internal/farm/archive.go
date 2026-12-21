package farm

import (
	"context"
	"encoding/json"
	"strings"
)

// Source observations may have month precision and no provable active cycle.
// Never use them as inventory movements or as a replacement for signed events.
const archiveSchema = `
CREATE TABLE IF NOT EXISTS source_records (
 id INTEGER PRIMARY KEY,
 site TEXT NOT NULL CHECK (site IN ('annan','hualien')),
 day TEXT NOT NULL,
 pond TEXT NOT NULL,
 kind TEXT NOT NULL,
 source TEXT NOT NULL,
 fields TEXT NOT NULL CHECK(json_valid(fields) AND json_type(fields)='object'),
 UNIQUE(site,source,day,pond,kind,fields)
);
CREATE INDEX IF NOT EXISTS source_time ON source_records(site,day DESC,id DESC);
CREATE INDEX IF NOT EXISTS source_kind ON source_records(site,kind);
CREATE INDEX IF NOT EXISTS source_pond ON source_records(site,pond);
`

const verifiedDay = `length(day)=10 AND date(day,'+0 days')=day AND coalesce(json_extract(fields,'$.日期待核'),'')=''`

func canReadArchive(a Actor, site string) bool {
	return (a.Site == "" || a.Site == site) && a.Role != "sensor"
}

type ArchiveQuery struct {
	Day     string `query:"day" format:"date"`
	Summary bool   `query:"summary"`
	Site    string `path:"site" enum:"annan,hualien"`
	Pond    string `query:"pond" maxLength:"128"`
	Kind    string `query:"kind" maxLength:"128"`
	Month   string `query:"month" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	Search  string `query:"search" maxLength:"100"`
	Offset  int    `query:"offset" minimum:"0"`
}

type SourceRecord struct {
	ID     int64             `json:"id"`
	Day    string            `json:"day"`
	Pond   string            `json:"pond"`
	Kind   string            `json:"kind"`
	Source string            `json:"source"`
	Fields map[string]string `json:"fields"`
}
type ArchiveMonth struct {
	Month   string `json:"month"`
	Records int    `json:"records"`
	Ponds   int    `json:"ponds"`
}
type ArchivePage struct {
	Months []ArchiveMonth `json:"months,omitempty"`
	Kinds  []string       `json:"kinds"`
	Ponds  []string       `json:"ponds"`
	Total  int            `json:"total"`
	Items  []SourceRecord `json:"items"`
}

func (s *Store) HasArchive(ctx context.Context) (bool, error) {
	var anyRows bool
	err := s.reads.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM source_records)").Scan(&anyRows)
	return anyRows, err
}
func (s *Store) Archive(ctx context.Context, actor Actor, q ArchiveQuery) (ArchivePage, error) {
	page := ArchivePage{Kinds: []string{}, Ponds: []string{}, Items: []SourceRecord{}}
	if !canReadArchive(actor, q.Site) {
		return page, ErrForbidden
	}
	if q.Summary {
		rows, err := s.reads.QueryContext(ctx, `SELECT substr(day,1,7),count(*),count(DISTINCT nullif(pond,'')) FROM source_records WHERE site=? AND day GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]*' AND substr(day,6,2) BETWEEN '01' AND '12' GROUP BY 1 ORDER BY 1 DESC`, q.Site)
		if err != nil {
			return page, err
		}
		defer rows.Close()
		for rows.Next() {
			var m ArchiveMonth
			if err = rows.Scan(&m.Month, &m.Records, &m.Ponds); err != nil {
				return page, err
			}
			page.Months = append(page.Months, m)
			page.Total += m.Records
		}
		return page, rows.Err()
	}
	options := func(query string, list *[]string) error {
		rows, err := s.reads.QueryContext(ctx, query, q.Site)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var v string
			if err = rows.Scan(&v); err != nil {
				return err
			}
			*list = append(*list, v)
		}
		return rows.Err()
	}
	if err := options("SELECT DISTINCT kind FROM source_records WHERE site=? ORDER BY kind", &page.Kinds); err != nil {
		return page, err
	}
	if err := options("SELECT DISTINCT pond FROM source_records WHERE site=? AND pond<>'' ORDER BY pond", &page.Ponds); err != nil {
		return page, err
	}
	where := " FROM source_records WHERE site=?"
	args := []any{q.Site}
	if q.Pond != "" {
		where += " AND pond=?"
		args = append(args, q.Pond)
	}
	if q.Kind != "" {
		where += " AND kind=?"
		args = append(args, q.Kind)
	}
	if q.Day != "" {
		where += " AND day=? AND " + verifiedDay
		args = append(args, q.Day)
	}
	if q.Month != "" {
		where += " AND substr(day,1,7)=?"
		args = append(args, q.Month)
	}
	if needle := strings.TrimSpace(q.Search); needle != "" {
		where += " AND instr(lower(pond||' '||day||' '||kind||' '||fields||' '||source),lower(?))>0"
		args = append(args, needle)
	}
	if err := s.reads.QueryRowContext(ctx, "SELECT count(*)"+where, args...).Scan(&page.Total); err != nil {
		return page, err
	}
	rows, err := s.reads.QueryContext(ctx, "SELECT id,day,pond,kind,source,fields"+where+" ORDER BY day DESC,id DESC LIMIT 50 OFFSET ?", append(args, q.Offset)...)
	if err != nil {
		return page, err
	}
	defer rows.Close()
	for rows.Next() {
		var r SourceRecord
		var fields string
		if err = rows.Scan(&r.ID, &r.Day, &r.Pond, &r.Kind, &r.Source, &fields); err != nil {
			return page, err
		}
		if err = json.Unmarshal([]byte(fields), &r.Fields); err != nil {
			return page, err
		}
		page.Items = append(page.Items, r)
	}
	return page, rows.Err()
}
