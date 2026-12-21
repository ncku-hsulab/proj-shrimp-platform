package farm

import (
	"errors"
	"testing"
)

func TestHistoricalStepsDoNotChangeStock(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if err = s.Prepare(false); err != nil {
		t.Fatal(err)
	}
	stmt := `INSERT INTO historical_steps VALUES ('annan','example','F1',?,'移池','LR1','LR2','10 尾','sheet 1')`
	if _, err = s.db.Exec(stmt, "2025-02-29"); err == nil {
		t.Fatal("accepted invalid date")
	}
	if _, err = s.db.Exec(stmt, "2025-02-28"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.db.Exec(stmt, "2025-02-28"); err == nil {
		t.Fatal("duplicate")
	}
	actor := Actor{Role: "viewer", Site: "annan"}
	got, err := s.HistoricalSteps(t.Context(), actor, "annan")
	if err != nil || len(got) != 1 || got[0].Origin != "LR1" || got[0].Pond != "LR2" {
		t.Fatal(got, err)
	}
	if _, err = s.HistoricalSteps(t.Context(), actor, "hualien"); !errors.Is(err, ErrForbidden) {
		t.Fatal(err)
	}
	var n int
	if err = s.db.QueryRow("SELECT (SELECT count(*) FROM legs)+(SELECT count(*) FROM cycles)").Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
}
