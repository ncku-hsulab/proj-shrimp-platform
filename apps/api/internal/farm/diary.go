package farm

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// Diary counts effective events once, even when a transfer touches two ponds.
// Day links open the event ledger, so the date is the actual Taipei timestamp.
// Feed mass in the monthly close still belongs to the feed's working day.
type Diary struct {
	Site  string     `json:"site" enum:"annan,hualien"`
	Month string     `json:"month"`
	Pond  string     `json:"pond,omitempty"`
	Notes []Event    `json:"notes" nullable:"false" doc:"有效池誌、添加劑及附註的作業，依發生時間倒序"`
	Days  []DayCount `json:"days" nullable:"false"`
}
type DayCount struct {
	Date  string `json:"date" format:"date"`
	Count int    `json:"count"`
}
type DiaryQuery struct {
	Site  string `path:"site" enum:"annan,hualien"`
	Month string `query:"month" required:"true" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	Pond  string `query:"pond" maxLength:"24"`
}

func (s *Store) Diary(ctx context.Context, q DiaryQuery) (Diary, error) {
	first, err := time.ParseInLocation("2006-01", q.Month, taipei)
	if err != nil || first.Year() < 1900 || first.After(s.now()) || q.Site != "annan" && q.Site != "hualien" {
		return Diary{}, errors.New("請選擇有效場別和月份")
	}
	return read(ctx, s, func(tx *sql.Tx) (Diary, error) {
		d := Diary{Site: q.Site, Month: q.Month, Pond: q.Pond, Notes: []Event{}, Days: []DayCount{}}
		end := first.AddDate(0, 1, 0)
		sqlText := `SELECT substr(e.at,1,10),COUNT(*) FROM events e
   WHERE e.site=? AND e.at>=? AND e.at<? AND e.replaced_by=''`
		args := []any{q.Site, timestamp(first), timestamp(end)}
		if q.Pond != "" {
			if _, err := pondState(tx, q.Site, q.Pond); err != nil {
				return d, err
			}
			sqlText += ` AND e.id IN (SELECT event_id FROM event_ponds WHERE site=? AND pond=?)`
			args = append(args, q.Site, q.Pond)
		}
		err := each(tx, sqlText+" GROUP BY 1 ORDER BY 1 DESC", func(r *sql.Rows) error {
			var day DayCount
			if err := r.Scan(&day.Date, &day.Count); err != nil {
				return err
			}
			d.Days = append(d.Days, day)
			return nil
		}, args...)
		if err != nil {
			return d, err
		}
		filter := Filter{Site: q.Site, Pond: q.Pond, From: q.Month + "-01", To: end.AddDate(0, 0, -1).Format(time.DateOnly), Limit: 300}
		for {
			page, err := readEvents(tx, filter, true)
			if err != nil {
				return d, err
			}
			d.Notes = append(d.Notes, page.Items...)
			if page.Next == "" {
				break
			}
			filter.Before = page.Next
		}
		return d, nil
	})
}
