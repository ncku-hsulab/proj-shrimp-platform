package farm

import "context"

type Timeline struct {
	Days []TimelineDay `json:"days" nullable:"false"`
}

type TimelineDay struct {
	Day         string `json:"day" format:"date"`
	SourceCount int    `json:"sourceCount"`
	EventCount  int    `json:"eventCount"`
	LastEventAt string `json:"lastEventAt,omitempty" format:"date-time"`
}

// Count source observations separately from signed events. Both timestamps
// and source dates are stored in Taipei time. A transfer counts only once.
func (s *Store) Timeline(ctx context.Context, actor Actor, site string) (Timeline, error) {
	t := Timeline{Days: []TimelineDay{}}
	if !canReadArchive(actor, site) {
		return t, ErrForbidden
	}
	now := timestamp(s.now())
	rows, err := s.reads.QueryContext(ctx, `
	SELECT day, sum(sources), sum(events), max(latest) FROM (
		SELECT day, count(*) AS sources, 0 AS events, '' AS latest
		FROM source_records WHERE site=? AND day BETWEEN '1900-01-01' AND ?
		  AND `+verifiedDay+` GROUP BY day
		UNION ALL
		SELECT substr(at,1,10), 0, count(*), max(at)
		FROM events WHERE site=? AND at BETWEEN '1900-01-01' AND ? AND replaced_by=''
		GROUP BY 1
	) GROUP BY day ORDER BY day DESC`, site, now[:10], site, now)
	if err != nil {
		return t, err
	}
	defer rows.Close()
	for rows.Next() {
		var d TimelineDay
		if err := rows.Scan(&d.Day, &d.SourceCount, &d.EventCount, &d.LastEventAt); err != nil {
			return t, err
		}
		t.Days = append(t.Days, d)
	}
	return t, rows.Err()
}
