package farm

import (
	"context"
	"github.com/google/uuid"
	"testing"
)

func TestRoundRollbackAndRetry(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()
	actor := Actor{Name: "operator", Role: "operator", Site: "hualien"}
	var r Round
	for _, code := range []string{"12E-1", "12E-2"} {
		e := Entry{ID: uuid.NewString(), Site: "hualien", Pond: code, At: timestamp(s.now())}
		if _, err = s.Apply(ctx, actor, Command{Entry: e, Payload: Payload{Stock: &Stocking{Batch: Batch{Name: code}, Basis: "counted", Count: 20}}}); err != nil {
			t.Fatal(err)
		}
		e.ID = uuid.NewString()
		e.Version = 1
		r.Items = append(r.Items, RoundItem{Entry: e, Water: &Water{Kind: "routine", PH: number(7.)}})
	}
	r.Items[1].Water.PH = number(15.)
	if _, err = s.SaveRound(ctx, actor, r); err == nil {
		t.Fatal("should reject invalid second row")
	}
	page, err := s.Events(ctx, Filter{Kind: "water"})
	if err != nil || len(page.Items) != 0 {
		t.Fatal("must not leave partial round", err)
	}
	r.Items[1].Water.PH = number(0.)
	if _, err = s.SaveRound(ctx, actor, r); err != nil {
		t.Fatal(err)
	}
	result, err := s.SaveRound(ctx, actor, r)
	if err != nil || len(result.Items) != 2 || !result.Items[0].Duplicate {
		t.Fatal(err)
	}
	page, err = s.Events(ctx, Filter{Kind: "water"})
	if err != nil || len(page.Items) != 2 {
		t.Fatal("unexpected duplicate", err)
	}
}
