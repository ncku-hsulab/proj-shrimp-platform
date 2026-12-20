package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

var errPaperMissing = errors.New("找不到這張紙單，請核對單號與來源")

func paperAccess(a Actor, site string) bool {
	return a.Name != "" && (a.Role == "admin" || a.Role == "operator") &&
		(site == "" || a.Site == "" || a.Site == site)
}

func validPaperID(id string) bool {
	return len(id) == 36 && uuid.Validate(id) == nil && id != uuid.Nil.String()
}

func (x *PaperIssue) prepare() error {
	x.ID = strings.ToLower(x.ID)
	if !validPaperID(x.ID) || (x.Site != "annan" && x.Site != "hualien") {
		return errors.New("請核對紙單編號與場別")
	}
	if date, err := time.Parse(time.DateOnly, x.Date); err != nil || date.Year() < 1900 {
		return errors.New("請核對紙單作業日")
	}
	x.FeedCode = strings.TrimSpace(x.FeedCode)
	switch x.Kind {
	case "water", "feed":
	case "weigh", "checklist":
		if x.Site != "annan" {
			return errors.New("個體秤重與巡檢紙單只適用於安南")
		}
	default:
		return errors.New("請選擇紙單種類")
	}
	if x.Kind == "feed" {
		if x.FeedCode == "" || textTooLong(80, x.FeedCode) {
			return errors.New("整張投餵單請指定一種料號，最多 80 字")
		}
		if x.Site == "annan" && x.Meal < 1 || x.Site == "hualien" && x.Meal != 0 {
			return errors.New("安南請指定餐次，花蓮日總量不分餐次")
		}
	} else if x.FeedCode != "" || x.Meal != 0 {
		return errors.New("只有投餵紙單能指定料號與餐次")
	}
	if len(x.Rows) < 1 || len(x.Rows) > 16 {
		return errors.New("每張紙單請選一到十六列")
	}
	seen := make(map[string]bool)
	rows := make([]PaperTarget, len(x.Rows))
	for i, row := range x.Rows {
		row.Pond = strings.ToUpper(strings.TrimSpace(row.Pond))
		row.Tag = strings.ToUpper(strings.TrimSpace(row.Tag))
		if row.Pond == "" || textTooLong(24, row.Pond) || textTooLong(48, row.Tag) || (x.Kind == "weigh") != (row.Tag != "") {
			return fmt.Errorf("第 %d 列請核對池缸，僅個體秤重需填眼標", i+1)
		}
		key := row.Pond
		if x.Kind == "weigh" {
			key = row.Tag
		}
		if seen[key] {
			return fmt.Errorf("第 %d 列的池缸或眼標重複", i+1)
		}
		seen[key] = true
		rows[i] = row
	}
	x.Rows = rows
	return nil
}

// Retry issuance against the stored identities, even if the pond or tag has
// since changed. Never regenerate a printed row from today's roster.
func (f PaperForm) matches(a Actor, x PaperIssue) bool {
	if f.IssuedBy != a.Name || f.Site != x.Site || f.Date != x.Date || f.Kind != x.Kind ||
		f.FeedCode != x.FeedCode || f.Meal != x.Meal || len(f.Rows) != len(x.Rows) {
		return false
	}
	for i, row := range x.Rows {
		if row.Pond != f.Rows[i].Pond || row.Tag != f.Rows[i].Tag {
			return false
		}
	}
	return true
}

func bindPaperRow(tx *sql.Tx, x PaperIssue, target PaperTarget) (PaperRow, error) {
	row := PaperRow{Pond: target.Pond, Tag: target.Tag}
	var status, opened string
	err := tx.QueryRow(`SELECT p.status, c.id, c.opened_at FROM ponds p
		JOIN cycles c ON c.id=p.cycle_id AND c.closed_at IS NULL
		WHERE p.site=? AND p.code=?`, x.Site, row.Pond).Scan(&status, &row.CycleID, &opened)
	if errors.Is(err, sql.ErrNoRows) {
		return row, errors.New("請選擇有開放池期的池缸")
	}
	if err != nil {
		return row, err
	}
	if opened[:10] > x.Date || (status != "active" && !(x.Kind == "water" && status == "holding")) {
		return row, errors.New("作業日或作業種類與目前池期不符")
	}
	if x.Kind == "weigh" {
		err = tx.QueryRow(`SELECT id,batch_id FROM brood_animals
			WHERE tag=? AND pond=? AND retired_at IS NULL AND substr(tagged_at,1,10)<=?`,
			row.Tag, row.Pond, x.Date).Scan(&row.AnimalID, &row.BatchID)
		if errors.Is(err, sql.ErrNoRows) {
			return row, errors.New("此眼標不在指定缸內或作業日早於上標日")
		}
	}
	return row, err
}

func (s *Store) IssuePaper(ctx context.Context, a Actor, x PaperIssue) (PaperForm, error) {
	var empty PaperForm
	if !paperAccess(a, x.Site) {
		return empty, ErrForbidden
	}
	if err := x.prepare(); err != nil {
		return empty, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return empty, err
	}
	defer tx.Rollback()
	old, err := paperByID(tx, a, x.ID)
	if err == nil {
		if !old.matches(a, x) {
			return empty, conflict("此單號已開立，請取回原單或另開新單")
		}
		return old, nil
	}
	if !errors.Is(err, errPaperMissing) {
		return empty, err
	}
	if x.Kind == "feed" {
		if _, err = resolveMaterial(tx, x.Site, x.FeedCode, "g", nil, false, nil); err != nil {
			return empty, err
		}
	}
	form := PaperForm{ID: x.ID, Site: x.Site, Date: x.Date, Kind: x.Kind, FeedCode: x.FeedCode, Meal: x.Meal, IssuedAt: timestamp(s.now()), IssuedBy: a.Name}
	_, err = tx.Exec(`INSERT INTO paper_forms(id,site,work_date,kind,feed_code,meal,issued_at,issued_by)
		VALUES(?,?,?,?,?,?,?,?)`, form.ID, form.Site, form.Date, form.Kind, form.FeedCode, form.Meal, form.IssuedAt, form.IssuedBy)
	if err != nil {
		return empty, err
	}
	for i, target := range x.Rows {
		row, err := bindPaperRow(tx, x, target)
		if err != nil {
			return empty, fmt.Errorf("第 %d 列（%s）%w", i+1, target.Pond, err)
		}
		_, err = tx.Exec(`INSERT INTO paper_rows(paper_id,row_index,pond,cycle_id,tag,animal_id,batch_id)
			VALUES(?,?,?,?,?,NULLIF(?,''),NULLIF(?,''))`, x.ID, i, row.Pond, row.CycleID, row.Tag, row.AnimalID, row.BatchID)
		if err != nil {
			return empty, err
		}
		form.Rows = append(form.Rows, row)
	}
	return form, tx.Commit()
}

// Limit forms before joining rows so even the oldest sheet is complete.
func readPapers(tx *sql.Tx, site, id string) (PaperList, error) {
	selection, value := "site=?", site
	if id != "" {
		selection, value = "id=?", id
	}
	list := PaperList{Items: []PaperForm{}}
	err := each(tx, `WITH recent AS (
		SELECT rowid AS seq,* FROM paper_forms WHERE `+selection+`
		ORDER BY issued_at DESC,rowid DESC LIMIT 30
	)
	SELECT f.id,f.site,f.work_date,f.kind,f.feed_code,f.meal,f.issued_at,f.issued_by,f.observed_at,
		r.pond,r.cycle_id,r.tag,COALESCE(r.animal_id,''),COALESCE(r.batch_id,''),COALESCE(r.entry_id,''),
		COALESCE(e.recorded,''),COALESCE(e.actor,''),COALESCE(r.reading,'')
	FROM recent f JOIN paper_rows r ON r.paper_id=f.id LEFT JOIN events e ON e.id=r.entry_id
	ORDER BY f.issued_at DESC,f.seq DESC,r.row_index`, func(rows *sql.Rows) error {
		var f PaperForm
		var r PaperRow
		var reading string
		if err := rows.Scan(&f.ID, &f.Site, &f.Date, &f.Kind, &f.FeedCode, &f.Meal, &f.IssuedAt, &f.IssuedBy, &f.At,
			&r.Pond, &r.CycleID, &r.Tag, &r.AnimalID, &r.BatchID, &r.EntryID, &r.EnteredAt, &r.EnteredBy, &reading); err != nil {
			return err
		}
		if reading != "" {
			if err := json.Unmarshal([]byte(reading), &r.Reading); err != nil {
				return err
			}
		}
		if len(list.Items) == 0 || list.Items[len(list.Items)-1].ID != f.ID {
			list.Items = append(list.Items, f)
		}
		current := &list.Items[len(list.Items)-1]
		current.Rows = append(current.Rows, r)
		return nil
	}, value)
	return list, err
}

func paperByID(tx *sql.Tx, a Actor, id string) (PaperForm, error) {
	if !paperAccess(a, "") {
		return PaperForm{}, ErrForbidden
	}
	if !validPaperID(id) {
		return PaperForm{}, errors.New("請核對紙單識別碼")
	}
	list, err := readPapers(tx, "", strings.ToLower(id))
	if err != nil {
		return PaperForm{}, err
	}
	if len(list.Items) == 0 {
		return PaperForm{}, errPaperMissing
	}
	f := list.Items[0]
	if !paperAccess(a, f.Site) {
		return PaperForm{}, ErrForbidden
	}
	return f, nil
}

func (s *Store) Paper(ctx context.Context, a Actor, id string) (PaperForm, error) {
	return read(ctx, s, func(tx *sql.Tx) (PaperForm, error) { return paperByID(tx, a, id) })
}

func (s *Store) Papers(ctx context.Context, a Actor, site string) (PaperList, error) {
	if !paperAccess(a, site) {
		return PaperList{}, ErrForbidden
	}
	if site != "annan" && site != "hualien" {
		return PaperList{}, errors.New("請選擇安南或花蓮場")
	}
	return read(ctx, s, func(tx *sql.Tx) (PaperList, error) { return readPapers(tx, site, "") })
}
