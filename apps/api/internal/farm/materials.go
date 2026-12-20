package farm

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
)

type Material struct {
	Visual      *MaterialVisual `json:"visual,omitempty"`
	ID          string          `json:"id" format:"uuid"`
	Site        string          `json:"site" enum:"annan,hualien"`
	Code        string          `json:"code" minLength:"1" maxLength:"80" doc:"場內不重複的料號或品號"`
	Category    string          `json:"category" enum:"feed,fresh,live,additive,carbon"`
	Version     int             `json:"version" minimum:"0" doc:"新增填 0，編輯沿用目前版本"`
	Name        string          `json:"name" minLength:"1" maxLength:"100"`
	Unit        string          `json:"unit" enum:"g,kg,mL,L,尾,隻,顆,塊"`
	FromWeightG *float64        `json:"fromWeightG,omitempty" minimum:"0" maximum:"1000000" doc:"進貨試算的均重下限 g／尾，含下限，未指定時不套用"`
	PackKg      *float64        `json:"packKg,omitempty" exclusiveMinimum:"0" maximum:"1000000" doc:"每包公斤數，未知留空"`
	Active      bool            `json:"active"`
	Note        string          `json:"note,omitempty" maxLength:"500"`
}
type MaterialChange struct {
	RequestID string   `json:"requestId" format:"uuid"`
	Item      Material `json:"item"`
}
type MaterialRecord struct {
	Item  Material `json:"item"`
	At    string   `json:"at" format:"date-time"`
	Actor string   `json:"actor"`
}
type Catalog struct {
	RecentLots map[string][]string `json:"recentLots,omitempty"`
	Items      []MaterialRecord    `json:"items" nullable:"false"`
}
type MaterialRef struct {
	ID      string `json:"id" format:"uuid"`
	Version int    `json:"version" minimum:"1"`
}

func materialUnit(u string) string {
	switch u {
	case "g", "kg":
		return "mass"
	case "mL", "L":
		return "volume"
	case "尾", "隻", "顆", "塊":
		return u
	}
	return ""
}
func additiveKind(category string) bool { return category == "additive" || category == "carbon" }

func (m *Material) normalize() error {
	m.Code, m.Name, m.Note = strings.TrimSpace(m.Code), strings.TrimSpace(m.Name), strings.TrimSpace(m.Note)
	if uuid.Validate(m.ID) != nil || m.Version < 0 || (m.Site != "annan" && m.Site != "hualien") {
		return errors.New("請核對品項編號、版本及場別")
	}
	if m.Code == "" || m.Name == "" || textTooLong(80, m.Code) || textTooLong(100, m.Name) || textTooLong(500, m.Note) || strings.IndexFunc(m.Code+m.Name, unicode.IsControl) >= 0 {
		return errors.New("請填寫品號與品名，並確認欄位長度")
	}
	switch m.Category {
	case "feed", "fresh", "live", "additive", "carbon":
	default:
		return errors.New("請選擇品項類別")
	}
	if materialUnit(m.Unit) == "" {
		return errors.New("請選擇常用單位")
	}
	if m.FromWeightG != nil && (m.Category != "feed" || materialUnit(m.Unit) != "mass" || outOfRange(m.FromWeightG, 1e6)) {
		return errors.New("換料均重須為非負數，僅適用以重量登記的配合飼料")
	}
	if m.PackKg != nil && (materialUnit(m.Unit) != "mass" || outOfRange(m.PackKg, 1e6) || *m.PackKg == 0) {
		return errors.New("每包重量需為正數，僅適用重量單位")
	}
	return m.Visual.normalize()
}

type materialScanner interface{ Scan(...any) error }

func scanMaterial(row materialScanner) (MaterialRecord, error) {
	var v MaterialRecord
	m := &v.Item
	var visual string
	err := row.Scan(&m.ID, &m.Site, &m.Code, &m.Category, &m.Version, &m.Name, &m.Unit, &m.PackKg, &m.FromWeightG, &m.Active, &m.Note, &v.Actor, &v.At, &visual)
	if err == nil && visual != "" {
		err = json.Unmarshal([]byte(visual), &m.Visual)
	}
	return v, err
}

const latestMaterials = `SELECT id,site,code,category,version,name,unit,pack_kg,from_weight_g,active,note,updated_by,updated_at,coalesce((SELECT data FROM material_visuals mv WHERE mv.material_id=current_materials.id AND mv.version=current_materials.version),'') FROM current_materials`
const materialHistory = `SELECT m.id,m.site,m.code,m.category,v.version,v.name,v.unit,v.pack_kg,v.from_weight_g,v.active,v.note,v.updated_by,v.updated_at,coalesce((SELECT data FROM material_visuals mv WHERE mv.material_id=m.id AND mv.version=v.version),'') FROM materials m JOIN material_versions v ON v.material_id=m.id`

// A missing item ID requests the site's active and retired items, once each.
// The maintenance screen asks for the full audit trail only when opened.
func (s *Store) Catalog(ctx context.Context, site, id string) (Catalog, error) {
	if site != "annan" && site != "hualien" {
		return Catalog{}, errors.New("請選擇場別")
	}
	return read(ctx, s, func(tx *sql.Tx) (Catalog, error) {
		q := latestMaterials + " WHERE site=? ORDER BY active DESC, category, code"
		args := []any{site}
		if id != "" {
			q = materialHistory + " WHERE m.site=? AND m.id=? ORDER BY v.version DESC"
			args = append(args, id)
		}
		rows, err := tx.Query(q, args...)
		if err != nil {
			return Catalog{}, err
		}
		defer rows.Close()
		out := Catalog{Items: []MaterialRecord{}}
		for rows.Next() {
			r, err := scanMaterial(rows)
			if err != nil {
				return Catalog{}, err
			}
			out.Items = append(out.Items, r)
		}
		if err := rows.Err(); err != nil {
			return Catalog{}, err
		}
		if id == "" {
			out.RecentLots, err = recentLots(tx, site)
		}
		return out, err
	})
}

func (s *Store) SaveMaterial(ctx context.Context, a Actor, change MaterialChange) (MaterialRecord, error) {
	if !a.Allowed(change.Item.Site) || a.Role == "sensor" {
		return MaterialRecord{}, ErrForbidden
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return MaterialRecord{}, err
	}
	defer tx.Rollback()
	saved, err := saveMaterial(tx, a, change, s.now())
	if err != nil {
		return MaterialRecord{}, err
	}
	return saved, tx.Commit()
}
func saveMaterial(tx *sql.Tx, a Actor, change MaterialChange, now time.Time) (MaterialRecord, error) {
	var empty MaterialRecord
	if uuid.Validate(change.RequestID) != nil {
		return empty, errors.New("請核對異動編號")
	}
	m := change.Item
	if err := m.normalize(); err != nil {
		return empty, err
	}
	body, err := json.Marshal(m)
	if err != nil {
		return empty, err
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(body))
	var by, stored string
	err = tx.QueryRow("SELECT updated_by,request_hash FROM material_versions WHERE request_id=?", change.RequestID).Scan(&by, &stored)
	if err == nil {
		if by != a.Name || stored != hash {
			return empty, conflict("異動編號已使用")
		}
		return scanMaterial(tx.QueryRow(materialHistory+" WHERE v.request_id=?", change.RequestID))
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return empty, err
	}
	if m.Version == 0 {
		var dupe bool
		if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM materials WHERE id=? OR (site=? AND code=?))", m.ID, m.Site, m.Code).Scan(&dupe); err != nil {
			return empty, err
		}
		if dupe {
			return empty, conflict("品號已存在，請編輯或重新啟用原品項")
		}
		if _, err = tx.Exec("INSERT INTO materials(id,site,code,category) VALUES(?,?,?,?)", m.ID, m.Site, m.Code, m.Category); err != nil {
			return empty, err
		}
	} else {
		prev, err := scanMaterial(tx.QueryRow(latestMaterials+" WHERE site=? AND id=?", m.Site, m.ID))
		if errors.Is(err, sql.ErrNoRows) || err == nil && prev.Item.Version != m.Version {
			return empty, conflict("品項已變更，請核對最新資料")
		}
		if err != nil {
			return empty, err
		}
		if prev.Item.Code != m.Code || prev.Item.Category != m.Category {
			return empty, errors.New("原品號與類別須保留，換料請另建品項")
		}
	}
	if m.Active && m.FromWeightG != nil {
		var duplicate bool
		if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM current_materials WHERE site=? AND active=1 AND from_weight_g=? AND id<>?)", m.Site, *m.FromWeightG, m.ID).Scan(&duplicate); err != nil {
			return empty, err
		}
		if duplicate {
			return empty, conflict("此換料均重已有啟用中的料號，請確認後再儲存")
		}
	}
	m.Version++
	at := timestamp(now)
	_, err = tx.Exec(`INSERT INTO material_versions(material_id,version,name,unit,pack_kg,from_weight_g,active,note,updated_by,updated_at,request_id,request_hash)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, m.ID, m.Version, m.Name, m.Unit, m.PackKg, m.FromWeightG, m.Active, m.Note, a.Name, at, change.RequestID, hash)
	if err == nil && m.Visual != nil {
		raw, e := json.Marshal(m.Visual)
		if e != nil {
			return empty, e
		}
		_, err = tx.Exec("INSERT INTO material_visuals(material_id,version,data) VALUES(?,?,?)", m.ID, m.Version, string(raw))
	}
	return MaterialRecord{Item: m, Actor: a.Name, At: at}, err
}
