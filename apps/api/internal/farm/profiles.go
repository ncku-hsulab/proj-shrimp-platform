package farm

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"github.com/google/uuid"
)

// The batch ID never changes when a batch is split or sent to a second site.
// Profile changes describe that batch. They cannot change lot names, stocking
// dates, hatch counts, parents from a spawn, or any stock movement.
type FamilyInfo struct {
	Family     string `json:"family,omitempty" maxLength:"60"`
	Generation string `json:"generation,omitempty" maxLength:"32"`
	Genes      string `json:"genes,omitempty" maxLength:"160"`
	Mother     string `json:"mother,omitempty" maxLength:"48"`
	Father     string `json:"father,omitempty" maxLength:"48"`
	Method     string `json:"method,omitempty" maxLength:"64"`
}

type ProfileChange struct {
	RequestID string     `json:"requestId" format:"uuid"`
	Site      string     `json:"site" enum:"annan,hualien"`
	Version   int        `json:"version" minimum:"0"`
	Info      FamilyInfo `json:"info"`
	Reason    string     `json:"reason" minLength:"1" maxLength:"500"`
}
type ProfileVersion struct {
	Version int        `json:"version" doc:"0 為原放養或分苗時的申報資料"`
	Info    FamilyInfo `json:"info"`
	Actor   string     `json:"actor"`
	Site    string     `json:"site" enum:"annan,hualien"`
	At      string     `json:"at" format:"date-time"`
	Reason  string     `json:"reason,omitempty"`
}

func (i *FamilyInfo) normalize() error {
	for _, f := range []struct {
		v     *string
		limit int
	}{{&i.Family, 60}, {&i.Generation, 32}, {&i.Genes, 160}, {&i.Mother, 48}, {&i.Father, 48}, {&i.Method, 64}} {
		*f.v = strings.TrimSpace(*f.v)
		if textTooLong(f.limit, *f.v) {
			return errors.New("家系欄位過長，請核對填寫內容")
		}
	}
	return nil
}

func profileOrigin(tx *sql.Tx, c *Change, b Batch) error {
	_, err := tx.Exec(`INSERT INTO batch_profiles(batch_id,version,family,generation,genes,mother,father,method,site,actor,at,reason)
 VALUES(?,0,?,?,?,?,?,?,?,?,?,'')`, b.ID, b.Family, b.Generation, b.Genes, b.Mother, b.Father, b.Method, c.Site, c.Actor, c.At)
	return err
}

const profileSelect = `SELECT version,family,generation,genes,mother,father,method,site,actor,at,reason FROM batch_profiles `

func readProfile(r interface{ Scan(...any) error }) (ProfileVersion, error) {
	var v ProfileVersion
	i := &v.Info
	err := r.Scan(&v.Version, &i.Family, &i.Generation, &i.Genes, &i.Mother, &i.Father, &i.Method, &v.Site, &v.Actor, &v.At, &v.Reason)
	return v, err
}
func (s *Store) SaveProfile(ctx context.Context, actor Actor, batch string, change ProfileChange) (ProfileVersion, error) {
	var empty ProfileVersion
	if !actor.Allowed(change.Site) || actor.Role == "sensor" {
		return empty, ErrForbidden
	}
	change.Reason = strings.TrimSpace(change.Reason)
	if uuid.Validate(change.RequestID) != nil || uuid.Validate(batch) != nil || change.Version < 0 || change.Reason == "" || textTooLong(500, change.Reason) {
		return empty, errors.New("請確認批次和異動原因")
	}
	if err := change.Info.normalize(); err != nil {
		return empty, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return empty, err
	}
	defer tx.Rollback()
	// A destination only participates once actual stock is received. Looking
	// at a pending shipment or acknowledging a zero delivery is insufficient.
	var resident, fromSpawn bool
	if err = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM legs WHERE batch_id=? AND site=? AND delta>0),
 EXISTS(SELECT 1 FROM brood_spawns WHERE batch_id=?)`, batch, change.Site, batch).Scan(&resident, &fromSpawn); err != nil {
		return empty, err
	}
	if !resident {
		return empty, ErrForbidden
	}
	replay, err := readProfile(tx.QueryRow(profileSelect+"WHERE batch_id=? AND request_id=?", batch, change.RequestID))
	if err == nil {
		if replay.Site != change.Site || replay.Actor != actor.Name || replay.Info != change.Info || replay.Reason != change.Reason || replay.Version != change.Version+1 {
			return empty, conflict("異動編號已使用")
		}
		return replay, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return empty, err
	}
	var used bool
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM batch_profiles WHERE request_id=?)", change.RequestID).Scan(&used); err != nil {
		return empty, err
	}
	if used {
		return empty, conflict("異動編號已使用")
	}
	old, err := readProfile(tx.QueryRow(profileSelect+"WHERE batch_id=? ORDER BY version DESC LIMIT 1", batch))
	if err != nil {
		return empty, err
	}
	if old.Version != change.Version {
		return empty, conflict("家系資料已有更新，請核對後再儲存")
	}
	i := change.Info
	if fromSpawn && (i.Family == "" || i.Generation == "") {
		return empty, errors.New("請核對子代家系與代數")
	}
	if fromSpawn && (i.Mother != old.Info.Mother || i.Father != old.Info.Father || i.Method != old.Info.Method) {
		return empty, errors.New("親本與授精方式沿用原始繁殖紀錄")
	}
	if old.Info == i {
		return empty, errors.New("請先修改家系資料")
	}
	v := ProfileVersion{Site: change.Site, Version: old.Version + 1, Info: i, Actor: actor.Name, At: timestamp(s.now()), Reason: change.Reason}
	_, err = tx.Exec(`INSERT INTO batch_profiles(batch_id,version,family,generation,genes,mother,father,method,site,actor,at,reason,request_id)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, batch, v.Version, i.Family, i.Generation, i.Genes, i.Mother, i.Father, i.Method, v.Site, v.Actor, v.At, v.Reason, change.RequestID)
	if err != nil {
		return empty, err
	}
	return v, tx.Commit()
}
