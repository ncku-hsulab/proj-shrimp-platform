package farm

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"unicode/utf8"
)

type Phrases struct {
	Site      string   `json:"site" enum:"annan,hualien"`
	Version   int      `json:"version" minimum:"0"`
	Causes    []string `json:"causes" nullable:"false" maxItems:"12"`
	Responses []string `json:"responses" nullable:"false" maxItems:"12"`
}

func (s *Store) Phrases(ctx context.Context, site string) (Phrases, error) {
	if site != "annan" && site != "hualien" {
		return Phrases{}, errors.New("場別錯誤")
	}
	var raw string
	err := s.db.QueryRowContext(ctx, "SELECT value FROM settings WHERE key=?", "phrases/"+site).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return Phrases{Site: site, Causes: []string{"水質變化", "攝食減少", "設備異常", "原因待查"}, Responses: []string{"已複測水質", "已通知值班人員", "已留樣送檢", "交由下一班追蹤"}}, nil
	}
	if err != nil {
		return Phrases{}, err
	}
	var p Phrases
	err = json.Unmarshal([]byte(raw), &p)
	return p, err
}

func (s *Store) SavePhrases(ctx context.Context, actor Actor, p Phrases) (Phrases, error) {
	if !actor.Allowed(p.Site) || actor.Role == "sensor" {
		return Phrases{}, ErrForbidden
	}
	if p.Site != "annan" && p.Site != "hualien" {
		return Phrases{}, errors.New("場別錯誤")
	}
	for _, group := range [][]string{p.Causes, p.Responses} {
		if group == nil || len(group) > 12 {
			return Phrases{}, errors.New("每類最多 12 個快捷語")
		}
		seen := map[string]bool{}
		for i, v := range group {
			v = strings.TrimSpace(v)
			if v == "" || utf8.RuneCountInString(v) > 60 || seen[v] || strings.ContainsAny(v, "\r\n\x00") {
				return Phrases{}, errors.New("快捷語不可重複或留空，單句限 60 字")
			}
			group[i] = v
			seen[v] = true
		}
	}
	expected := p.Version
	p.Version++
	raw, err := json.Marshal(p)
	if err != nil {
		return Phrases{}, err
	}
	key := "phrases/" + p.Site
	// Do not let a client invent a version for a missing site preference.
	result, err := s.db.ExecContext(ctx, `INSERT INTO settings(key,value)
 SELECT ?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM settings WHERE key=?)
 ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(settings.value,'$.version')=?`, key, string(raw), expected, key, expected)
	if err != nil {
		return Phrases{}, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return Phrases{}, err
	}
	if count != 1 {
		return Phrases{}, conflict("快捷語已更新，請載入最新版本")
	}
	return p, nil
}
