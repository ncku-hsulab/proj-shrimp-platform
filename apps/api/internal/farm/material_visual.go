package farm

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"errors"
	"image/png"
	"strings"
	"unicode"
)

const materialVisualSchema = `
CREATE TABLE IF NOT EXISTS material_visuals (
 material_id TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),
 PRIMARY KEY(material_id,version),
 FOREIGN KEY(material_id,version) REFERENCES material_versions(material_id,version)
) STRICT;`

type MaterialVisual struct {
	Shape string `json:"shape" enum:"feed,live,fresh,additive,carbon,jar,image"`
	Tone  int    `json:"tone" minimum:"0" maximum:"3"`
	Label string `json:"label,omitempty" maxLength:"3"`
	PNG   string `json:"png,omitempty" maxLength:"32768"`
}

func (v *MaterialVisual) normalize() error {
	if v == nil {
		return nil
	}
	v.Label = strings.TrimSpace(v.Label)
	invalid := errors.New("請確認圖示樣式、顏色與代號")
	if v.Tone < 0 || v.Tone > 3 || textTooLong(3, v.Label) || strings.IndexFunc(v.Label, unicode.IsControl) >= 0 {
		return invalid
	}
	switch v.Shape {
	case "feed", "fresh", "live", "additive", "carbon", "jar":
		if v.PNG != "" {
			return invalid
		}
		return nil
	case "image":
	default:
		return invalid
	}
	// Restrict decoding before allocating the raster. Persist only a newly
	// encoded thumbnail so no original metadata or trailing bytes survive.
	if len(v.PNG) > 32768 {
		return invalid
	}
	data, err := base64.StdEncoding.DecodeString(v.PNG)
	if err != nil {
		return invalid
	}
	config, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width > 64 || config.Height > 64 {
		return invalid
	}
	raster, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return invalid
	}
	var clean bytes.Buffer
	if err = png.Encode(&clean, raster); err != nil {
		return err
	}
	v.PNG = base64.StdEncoding.EncodeToString(clean.Bytes())
	return nil
}

// Only suggest a lot already written against this exact product and site.
// These are usage records, not proof that supplies remain in stock.
func recentLots(tx *sql.Tx, site string) (map[string][]string, error) {
	lots := make(map[string][]string)
	err := each(tx, `WITH lot AS (
 SELECT json_extract(payload,'$.observation.additive.material.id') id,
 trim(json_extract(payload,'$.observation.additive.lot')) label,MAX(at) recent
 FROM events WHERE site=? AND kind='additive' AND replaced_by=''
 GROUP BY 1,2
 ) SELECT id,label FROM lot WHERE id<>'' AND label<>'' ORDER BY recent DESC,label`, func(r *sql.Rows) error {
		var id, label string
		if err := r.Scan(&id, &label); err != nil {
			return err
		}
		if len(lots[id]) < 6 {
			lots[id] = append(lots[id], label)
		}
		return nil
	}, site)
	return lots, err
}
