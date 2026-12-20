package farm

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

type observation struct {
	Site   string         `json:"site"`
	Pond   string         `json:"pond"`
	Kind   string         `json:"kind"`
	Day    string         `json:"day"`
	Source string         `json:"source"`
	Fields map[string]any `json:"fields"`
}

func (o observation) validate() error {
	if o.Site != "annan" && o.Site != "hualien" || strings.TrimSpace(o.Kind) == "" || strings.TrimSpace(o.Source) == "" || len(o.Fields) == 0 {
		return errors.New("缺少場別、類別、來源或內容")
	}
	if o.Day != "" {
		layout := "2006-01-02"
		if len(o.Day) == 7 {
			layout = "2006-01"
		}
		if _, err := time.Parse(layout, o.Day); err != nil {
			return errors.New("日期格式有誤")
		}
	}
	for k, v := range o.Fields {
		if strings.TrimSpace(k) == "" {
			return errors.New("欄名空白")
		}
		switch value := v.(type) {
		case string:
		case nil:
			delete(o.Fields, k)
		case json.Number, bool:
			o.Fields[k] = fmt.Sprint(value)
		default:
			return errors.New("欄位必須是單值")
		}
	}
	if len(o.Fields) == 0 {
		return errors.New("沒有可讀取的欄位")
	}
	return nil
}

// ImportArchive consumes normalized JSONL from a trusted local export. One
// transaction per stream, including retries. This never generates live events.
func (s *Store) ImportArchive(ctx context.Context, input io.Reader) (int64, int64, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()
	var mode string
	if err = tx.QueryRowContext(ctx, "SELECT value FROM settings WHERE key='mode'").Scan(&mode); err != nil || mode != "field" {
		return 0, 0, errors.New("僅可匯入已初始化的現場資料庫")
	}
	stmt, err := tx.PrepareContext(ctx, `INSERT INTO source_records(site,pond,day,kind,source,fields) VALUES(?,?,?,?,?,?) ON CONFLICT(site,source,day,pond,kind,fields) DO NOTHING`)
	if err != nil {
		return 0, 0, err
	}
	defer stmt.Close()
	sc := bufio.NewScanner(input)
	sc.Buffer(nil, 4<<20)
	var lines, added int64
	for sc.Scan() {
		lines++
		var row observation
		dec := json.NewDecoder(bytes.NewReader(sc.Bytes()))
		dec.UseNumber()
		dec.DisallowUnknownFields()
		if dec.Decode(&row) != nil || dec.Decode(new(any)) != io.EOF {
			return 0, 0, fmt.Errorf("第 %d 行非有效的歷史紀錄", lines)
		}
		if err = row.validate(); err != nil {
			return 0, 0, fmt.Errorf("第 %d 行：%w", lines, err)
		}
		fields, err := json.Marshal(row.Fields)
		if err != nil {
			return 0, 0, err
		}
		result, err := stmt.ExecContext(ctx, row.Site, row.Pond, row.Day, row.Kind, row.Source, string(fields))
		if err != nil {
			return 0, 0, err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return 0, 0, err
		}
		added += n
	}
	if err = sc.Err(); err != nil {
		return 0, 0, err
	}
	if err = tx.Commit(); err != nil {
		return 0, 0, err
	}
	return added, lines - added, nil
}
