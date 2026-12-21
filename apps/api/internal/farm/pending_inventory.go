package farm

import (
	"database/sql"
	"errors"
)

// An archive site can start logging while its initial inventory is reconciled.
// A closed cycle is evidence of a real vacancy, so it never re-enters this mode.
const pendingInventorySQL = `p.status='empty' AND p.cycle_id=''
 AND EXISTS (SELECT 1 FROM source_records WHERE site=p.site)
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
