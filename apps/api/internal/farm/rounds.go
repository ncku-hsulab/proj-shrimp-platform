package farm

import (
	"context"
	"errors"
	"fmt"
)

type RoundItem struct {
	Entry Entry  `json:"entry"`
	Water *Water `json:"water,omitempty"`
	Feed  *Feed  `json:"feed,omitempty"`
}
type Round struct {
	Items []RoundItem `json:"items" minItems:"1" maxItems:"92" nullable:"false"`
}
type RoundResult struct {
	Items []Saved `json:"items" nullable:"false"`
}

// SaveRound is all-or-nothing. Each row uses the same validation, identity,
// version and idempotency guards as a single pond operation.
func (s *Store) SaveRound(ctx context.Context, actor Actor, round Round) (RoundResult, error) {
	var empty RoundResult
	if len(round.Items) == 0 || len(round.Items) > 92 {
		return empty, errors.New("請選擇巡池項目")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return empty, err
	}
	defer tx.Rollback()
	first := round.Items[0]
	seen := map[string]bool{}
	result := RoundResult{Items: make([]Saved, 0, len(round.Items))}
	for _, x := range round.Items {
		if !actor.Allowed(x.Entry.Site) || actor.Role == "sensor" {
			return empty, ErrForbidden
		}
		if first.Entry.Site != x.Entry.Site || seen[x.Entry.Pond] || x.Entry.Supersedes != "" || x.Entry.At != first.Entry.At || first.Water != nil && x.Water == nil || first.Feed != nil && x.Feed == nil {
			return empty, errors.New("巡池需同場、同項、同一時間，每池限一列")
		}
		if x.Feed != nil && x.Entry.Site != "hualien" {
			return empty, errors.New("安南投料請依餐次分別登記")
		}
		seen[x.Entry.Pond] = true
		c := Command{Entry: x.Entry, Payload: Payload{Observation: &Observation{Water: x.Water, Feed: x.Feed}}}
		saved, err := s.apply(tx, actor, c)
		if err != nil {
			return empty, fmt.Errorf("%s（本次巡池未新增資料）%w", x.Entry.Pond, err)
		}
		result.Items = append(result.Items, saved)
	}
	return result, tx.Commit()
}
