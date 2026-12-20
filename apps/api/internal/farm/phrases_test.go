package farm

import (
	"errors"
	"testing"
)

func TestPhrasesCAS(t *testing.T) {
	s := startOperations(t, ":memory:").db
	actor := Actor{Name: "x", Role: "operator", Site: "annan"}
	ctx := t.Context()
	p, err := s.Phrases(ctx, "annan")
	if err != nil || p.Version != 0 {
		t.Fatal(err)
	}
	p.Causes = []string{"檢查"}
	saved, err := s.SavePhrases(ctx, actor, p)
	if err != nil || saved.Version != 1 {
		t.Fatal(err)
	}
	if _, err = s.SavePhrases(ctx, actor, p); !errors.Is(err, ErrConflict) {
		t.Fatal("stale update", err)
	}
	p.Site = "hualien"
	if _, err = s.SavePhrases(ctx, actor, p); !errors.Is(err, ErrForbidden) {
		t.Fatal("cross site", err)
	}
	p, err = s.Phrases(ctx, "hualien")
	if err != nil || p.Version != 0 {
		t.Fatal(err)
	}
	saved.Responses = []string{"x", " x "}
	if _, err = s.SavePhrases(ctx, actor, saved); err == nil {
		t.Fatal("duplicate")
	}
	saved.Responses = []string{}
	saved, err = s.SavePhrases(ctx, actor, saved)
	if err != nil || saved.Version != 2 {
		t.Fatal(err)
	}
	got, err := s.Phrases(ctx, "annan")
	if err != nil || got.Version != 2 || len(got.Responses) != 0 {
		t.Fatal(err)
	}
}
