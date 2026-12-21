package farm

import (
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	_ "modernc.org/sqlite"
	"net/url"
	"os"
	"path/filepath"
	"time"
)

//go:embed schema.sql
var schema string

//go:embed brood.sql
var broodSchema string

//go:embed evidence.sql
var evidenceSchema string

//go:embed logbook.sql
var workSchema string

//go:embed paper.sql
var paperSchema string

//go:embed revisions.sql
var revisionSchema string

//go:embed materials.sql
var materialsSchema string

//go:embed profiles.sql
var profilesSchema string

var taipei = time.FixedZone("Asia/Taipei", 8*60*60)

const clockLayout = "2006-01-02T15:04:05Z07:00"

func timestamp(t time.Time) string { return t.In(taipei).Format(clockLayout) }
func parsed(s string) time.Time    { t, _ := time.Parse(time.RFC3339, s); return t }

type Store struct {
	db *sql.DB
	// reads never waits behind a long query on the writer's only connection.
	// In-memory databases exist on one connection, so there both are the same.
	reads *sql.DB
	now   func() time.Time
}

func Open(path string) (*Store, error) {
	dsn := ":memory:"
	if path != ":memory:" {
		path, err := filepath.Abs(path)
		if err != nil {
			return nil, err
		}
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return nil, err
		}
		f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
		if err != nil {
			return nil, err
		}
		if err = f.Close(); err != nil {
			return nil, err
		}
		dsn = (&url.URL{Scheme: "file", Path: path}).String()
	}
	db, err := sql.Open("sqlite", dsn+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	// One writer for the local node. Keep the connection alive for in-memory tests.
	db.SetMaxOpenConns(1)
	s := &Store{db: db, reads: db, now: time.Now}
	if err = s.migrate(); err != nil {
		db.Close()
		return nil, err
	}
	if path == ":memory:" {
		return s, nil
	}
	// WAL readers see the last committed state while a write is in progress.
	s.reads, err = sql.Open("sqlite", dsn+"?_pragma=query_only(1)&_pragma=busy_timeout(5000)")
	if err != nil {
		db.Close()
		return nil, err
	}
	s.reads.SetMaxOpenConns(readers)
	s.reads.SetMaxIdleConns(readers)
	return s, nil
}

// The dashboard opens with about five independent reads.
const readers = 4

func (s *Store) Close() error {
	if s.reads != s.db {
		return errors.Join(s.reads.Close(), s.db.Close())
	}
	return s.db.Close()
}

func (s *Store) migrate() error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var version int
	if err = tx.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version > 12 {
		return errors.New("資料庫版本較新，請先更新程式")
	}
	if version == 0 {
		if _, err = tx.Exec(schema + "\n" + broodSchema); err != nil {
			return fmt.Errorf("schema: %w", err)
		}
		for _, p := range layout() {
			if _, err = tx.Exec("INSERT INTO ponds(site,code,zone) VALUES(?,?,?)", p.Site, p.Code, p.Zone); err != nil {
				return err
			}
		}
		if _, err = tx.Exec("PRAGMA user_version=1"); err != nil {
			return err
		}
	}
	if version < 2 {
		if _, err = tx.Exec(evidenceSchema); err != nil {
			return fmt.Errorf("evidence schema: %w", err)
		}
		if _, err = tx.Exec("PRAGMA user_version=2"); err != nil {
			return err
		}
	}
	if version < 3 {
		if _, err = tx.Exec(workSchema); err != nil {
			return fmt.Errorf("work schema: %w", err)
		}
		if _, err = tx.Exec("PRAGMA user_version=3"); err != nil {
			return err
		}
	}
	if version < 4 {
		if _, err = tx.Exec(paperSchema); err != nil {
			return fmt.Errorf("paper schema: %w", err)
		}
		if _, err = tx.Exec("PRAGMA user_version=4"); err != nil {
			return err
		}
	}
	if version < 5 {
		if _, err = tx.Exec(revisionSchema); err != nil {
			return fmt.Errorf("paper revision schema: %w", err)
		}
		if _, err = tx.Exec("PRAGMA user_version=5"); err != nil {
			return err
		}
	}
	if version < 6 {
		if _, err = tx.Exec(materialsSchema); err != nil {
			return fmt.Errorf("materials schema: %w", err)
		}
		if _, err = tx.Exec("PRAGMA user_version=6"); err != nil {
			return err
		}
	}
	if version < 7 {
		if _, err = tx.Exec(profilesSchema); err != nil {
			return fmt.Errorf("batch profiles: %w", err)
		}
		if _, err = tx.Exec("PRAGMA user_version=7"); err != nil {
			return err
		}
	}
	if version < 8 {
		if _, err = tx.Exec(archiveSchema + "PRAGMA user_version=8"); err != nil {
			return fmt.Errorf("source archive: %w", err)
		}
	}
	if version < 9 {
		if _, err = tx.Exec(lineageSchema + "PRAGMA user_version=9"); err != nil {
			return err
		}
	}
	if version < 10 {
		if _, err = tx.Exec(materialVisualSchema + labReportSchema + "PRAGMA user_version=10"); err != nil {
			return err
		}
	}
	if version < 11 {
		if _, err = tx.Exec(`CREATE INDEX IF NOT EXISTS source_pond_day ON source_records(site,pond,day DESC,id);
        PRAGMA user_version=11;`); err != nil {
			return fmt.Errorf("source pond history: %w", err)
		}
	}
	if version < 12 {
		if _, err = tx.Exec(reconstructedSchema + "PRAGMA user_version=12"); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type Position struct {
	Site string `json:"site" enum:"annan,hualien"`
	Code string `json:"code"`
	Zone string `json:"zone"`
}

func layout() []Position {
	var positions []Position
	group := func(site, zone, pre string, from, to int) {
		for i := from; i <= to; i++ {
			positions = append(positions, Position{site, fmt.Sprintf("%s%d", pre, i), zone})
		}
	}
	for i := 1; i <= 3; i++ {
		group("annan", "育成後期區", fmt.Sprintf("NR%d-", i), 1, 6)
	}
	group("annan", "預苗區", "LR", 1, 10)
	group("annan", "產卵室", "SP", 1, 2)
	group("annan", "產卵室", "SP", 5, 9)
	for i := 1; i <= 2; i++ {
		group("annan", "肥育區", fmt.Sprintf("MT%d-", i), 1, 6)
	}
	group("annan", "催熟區", "M", 1, 4)
	group("annan", "半肥育區", "NR4-", 1, 4)
	group("annan", "育成前期區", "NR4-", 5, 13)
	group("annan", "RW 區", "RW", 1, 2)
	group("annan", "檢疫室", "D", 1, 6)
	for _, c := range "ABCDEF" {
		group("hualien", "十二池區", "12"+string(c)+"-", 1, 2)
	}
	group("hualien", "二池區", "2-", 1, 2)
	group("hualien", "六池區", "6-", 1, 6)
	return positions
}
