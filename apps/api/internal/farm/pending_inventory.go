package farm

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// An archive site can start logging while its initial inventory is reconciled.
// A closed cycle is evidence of a real vacancy, so it never re-enters this mode.
const pendingInventorySQL = `p.status='empty' AND p.cycle_id=''
 AND EXISTS (SELECT 1 FROM source_records WHERE site=p.site)
 AND NOT EXISTS (SELECT 1 FROM events WHERE site=p.site AND pond=p.code AND kind='lifecycle' AND json_extract(payload,'$.lifecycle.action')='vacant')
 AND NOT EXISTS (SELECT 1 FROM cycles WHERE site=p.site AND pond=p.code)`

func validatePondOnly(tx *sql.Tx, a Actor, cmd Command) error {
	if a.Role == "sensor" {
		return ErrForbidden
	}
	if cmd.BatchID != "" || cmd.Sex != "" || cmd.CycleID != "" || (cmd.Observation == nil && cmd.Lab == nil) {
		return errors.New("池位紀錄只能登記未指定批次的日常作業或送檢")
	}
	var allowed bool
	if err := tx.QueryRow("SELECT "+pendingInventorySQL+" FROM ponds p WHERE p.site=? AND p.code=?", cmd.Site, cmd.Pond).Scan(&allowed); err != nil {
		return err
	}
	if !allowed {
		return conflict("池位已變更，請重新選擇登記池位")
	}
	return nil
}

// Confirm a baseline once, at the time of inspection. Older observations
// keep their original scope. No harvest or historical arrival is inferred.
func (c *Change) confirmInventory(tx *sql.Tx, l Lifecycle) (string, error) {
	var pending bool
	if err := tx.QueryRow("SELECT "+pendingInventorySQL+" FROM ponds p WHERE p.site=? AND p.code=?", c.Site, c.Pond).Scan(&pending); err != nil {
		return "", err
	}
	if !pending {
		return "", conflict("本池已完成盤點或入池，請重新整理")
	}
	if _, err := c.writable(tx, c.Pond); err != nil {
		return "", err
	}
	if c.Sex != "" || (l.Action == "vacant") != (len(l.Groups) == 0) || len(l.Groups) > 32 {
		return "", errors.New("請核對空池或在養群體")
	}
	if l.Action == "vacant" {
		c.touch(c.Pond, "", true)
		return "現場盤點 · 確認空池", nil
	}
	seen := map[[2]string]bool{}
	ids := map[string]string{}
	total := 0
	for _, g := range l.Groups {
		b := g.Batch
		b.Name = strings.TrimSpace(b.Name)
		key := [2]string{b.Name, sexValue(b.Sex)}
		if seen[key] || !validBasis(g.Basis) || g.Count < 1 || g.Count > 1e9 {
			return "", errors.New("請核對批次、性別、尾數與計數依據，勿重複填寫")
		}
		seen[key] = true
		if b.Raw != "" {
			var family string
			if err := tx.QueryRow("SELECT family FROM historical_steps WHERE site=? AND batch=? ORDER BY day DESC LIMIT 1", c.Site, b.Raw).Scan(&family); err != nil {
				return "", conflict("查無對應的歷史批次，請重新核對")
			}
			expected := b.Family
			if b.Generation != "" {
				expected += " F" + b.Generation
			}
			if expected != family {
				return "", conflict("家系已變更，請重新核對")
			}
		}
		if b.ID != "" {
			// Reuse a local batch or a shared original key evidenced at the receiving site.
			var ok bool
			if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM batches b WHERE b.id=? AND b.name=? AND (EXISTS(SELECT 1 FROM legs l WHERE l.batch_id=b.id AND l.site=?) OR EXISTS(SELECT 1 FROM historical_steps h WHERE h.site=? AND h.batch=b.name AND b.raw=h.batch)))", b.ID, b.Name, c.Site, c.Site).Scan(&ok); err != nil {
				return "", err
			}
			if !ok {
				return "", conflict("查無本場既有批次，請核對批號")
			}
		} else if id := ids[b.Name]; id != "" {
			b.ID = id
		}
		id, err := c.stockLeg(tx, c.Pond, b, g.Count, "inventory")
		if err != nil {
			return "", err
		}
		ids[b.Name] = id
		total += g.Count
	}
	if len(ids) > 1 {
		c.BatchID = ""
	}
	return fmt.Sprintf("現場盤點開期 · %d 批 · %d 尾", len(ids), total), nil
}
