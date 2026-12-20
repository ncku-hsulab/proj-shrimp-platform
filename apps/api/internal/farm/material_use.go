package farm

import (
	"database/sql"
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"math"
	"strings"
)

// Additives have their own occurrence time and unit. They never occupy a
// ration slot, update a feed total, or imply a withdrawal from inventory.
type Additive struct {
	Material MaterialRef `json:"material"`
	Code     string      `json:"code" minLength:"1" maxLength:"80"`
	Amount   float64     `json:"amount" exclusiveMinimum:"0" doc:"本次實際添加量"`
	Unit     string      `json:"unit" enum:"g,kg,mL,L,尾,隻,顆,塊"`
	Lot      string      `json:"lot,omitempty" maxLength:"80" doc:"產品批號"`
}

func (x Additive) validate() error {
	if uuid.Validate(x.Material.ID) != nil || x.Material.Version < 1 || strings.TrimSpace(x.Code) == "" || textTooLong(80, x.Code, x.Lot) {
		return errors.New("請選擇添加劑並核對產品批號")
	}
	if materialUnit(x.Unit) == "" || x.Amount <= 0 || outOfRange(&x.Amount, math.MaxFloat64/1000) {
		return errors.New("請填寫正數的添加量與單位")
	}
	return nil
}

// Resolve older, code-only forms too. A recognised additive must never pass
// as a feed, including in a pasted multi-pond round or a scanned paper form.
// Old free-text feed codes remain legible before a site has a full catalog.
func resolveMaterial(tx *sql.Tx, site, code, unit string, ref *MaterialRef, additive bool, prior *MaterialRef) (*MaterialRef, error) {
	code = strings.TrimSpace(code)
	if code == "" && ref == nil && !additive {
		return nil, nil
	}
	existing := prior != nil && ref != nil && *prior == *ref
	var r MaterialRecord
	var err error
	if existing {
		r, err = scanMaterial(tx.QueryRow(materialHistory+" WHERE m.site=? AND m.id=? AND v.version=?", site, ref.ID, ref.Version))
	} else {
		r, err = scanMaterial(tx.QueryRow(latestMaterials+" WHERE site=? AND code=?", site, code))
	}
	if errors.Is(err, sql.ErrNoRows) {
		if !additive && ref == nil {
			return nil, nil
		}
		return nil, errors.New("找不到本場品項，請重新選擇")
	}
	if err != nil {
		return nil, err
	}
	m := r.Item
	if !strings.EqualFold(m.Code, code) || ref != nil && (ref.ID != m.ID || ref.Version != m.Version) {
		return nil, conflict("品項已變更，請重新選擇")
	}
	if !m.Active {
		return nil, conflict("此品項已停用，請選擇其他品項")
	}
	if additiveKind(m.Category) != additive {
		return nil, errors.New("餌料與添加劑需分開登記")
	}
	if unit != "" && materialUnit(unit) != materialUnit(m.Unit) {
		return nil, errors.New("用量單位與品項不符")
	}
	return &MaterialRef{ID: m.ID, Version: m.Version}, nil
}

func bindMaterials(tx *sql.Tx, cmd Command) (*Observation, error) {
	o := *cmd.Observation
	if o.Feed == nil && o.Additive == nil && o.Sample == nil {
		return &o, nil
	}
	var old Payload
	if cmd.Supersedes != "" {
		var data string
		err := tx.QueryRow("SELECT payload FROM events WHERE id=? AND site=? AND pond=? AND cycle_id=?", cmd.Supersedes, cmd.Site, cmd.Pond, cmd.CycleID).Scan(&data)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if err == nil {
			if err = json.Unmarshal([]byte(data), &old); err != nil {
				return nil, err
			}
		}
	}
	prev := old.Observation
	if o.Additive != nil {
		var previous *MaterialRef
		if prev != nil && prev.Additive != nil {
			previous = &prev.Additive.Material
		}
		x := *o.Additive
		x.Code, x.Lot = strings.TrimSpace(x.Code), strings.TrimSpace(x.Lot)
		if _, err := resolveMaterial(tx, cmd.Site, x.Code, x.Unit, &x.Material, true, previous); err != nil {
			return nil, err
		}
		o.Additive = &x
	}
	if o.Sample != nil {
		var previous *MaterialRef
		if prev != nil && prev.Sample != nil {
			previous = prev.Sample.Material
		}
		x := *o.Sample
		x.FeedCode = strings.TrimSpace(x.FeedCode)
		ref, err := resolveMaterial(tx, cmd.Site, x.FeedCode, "", x.Material, false, previous)
		if err != nil {
			return nil, err
		}
		x.Material = ref
		o.Sample = &x
	}
	if o.Feed != nil {
		f := *o.Feed
		if len(f.Lines) > 100 {
			return nil, errors.New("一筆投餵最多 100 種餌料")
		}
		f.Lines = append([]FeedLine(nil), f.Lines...)
		for i := range f.Lines {
			l := &f.Lines[i]
			l.Code = strings.TrimSpace(l.Code)
			var prior *MaterialRef
			if prev != nil && prev.Feed != nil {
				for _, v := range prev.Feed.Lines {
					if strings.EqualFold(v.Code, l.Code) {
						prior = v.Material
						break
					}
				}
			}
			ref, err := resolveMaterial(tx, cmd.Site, l.Code, l.Unit, l.Material, false, prior)
			if err != nil {
				return nil, err
			}
			l.Material = ref
		}
		o.Feed = &f
	}
	return &o, nil
}
