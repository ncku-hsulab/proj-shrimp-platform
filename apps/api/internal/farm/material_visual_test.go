package farm

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/png"
	"testing"
)

func TestVisualAndPreviousProductLots(t *testing.T) {
	o := startOperations(t, ":memory:")
	item := product("hualien", "additive", "A", "mL")
	item.Visual = &MaterialVisual{Shape: "jar", Tone: 3, Label: "01"}
	first := o.material(item)
	first.Visual = &MaterialVisual{Shape: "carbon"}
	second := o.material(first)
	o.save(o.command(item.Site, "6-1", "", "03-01T10:00", stockBody("Example", 100)))
	for i, lot := range []string{"old", "new", "new"} {
		o.save(o.command(item.Site, "6-1", "", []string{"03-01T11:00", "03-01T12:00", "03-01T13:00"}[i], recorded(Observation{Additive: &Additive{Material: MaterialRef{ID: second.ID, Version: second.Version}, Code: item.Code, Amount: 2, Unit: item.Unit, Lot: lot}})))
	}
	history, err := o.db.Catalog(t.Context(), item.Site, item.ID)
	if err != nil || len(history.Items) != 2 || history.Items[0].Item.Visual.Shape != "carbon" || history.Items[1].Item.Visual.Label != "01" {
		t.Fatal(history, err)
	}
	list, err := o.db.Catalog(t.Context(), item.Site, "")
	lots := list.RecentLots[item.ID]
	if err != nil || len(lots) != 2 || lots[0] != "new" || lots[1] != "old" {
		t.Fatal(list, err)
	}
	other, err := o.db.Catalog(t.Context(), "annan", "")
	if err != nil || len(other.RecentLots) > 0 {
		t.Fatal(other, err)
	}
}

func TestVisualImageLimits(t *testing.T) {
	for _, size := range []int{64, 65} {
		var data bytes.Buffer
		if err := png.Encode(&data, image.NewRGBA(image.Rect(0, 0, size, size))); err != nil {
			t.Fatal(err)
		}
		icon := MaterialVisual{Shape: "image", PNG: base64.StdEncoding.EncodeToString(append(data.Bytes(), 1, 2, 3))}
		original := icon.PNG
		if err := icon.normalize(); (err == nil) != (size == 64) || err == nil && icon.PNG == original {
			t.Fatal(size, err)
		}
	}
	for _, v := range []MaterialVisual{{Shape: "image", PNG: "PHN2Zz4="}, {Shape: "feed", Tone: 8}, {Shape: "jar", Label: "XYZQ"}} {
		if err := v.normalize(); err == nil {
			t.Fatal("accepted invalid icon")
		}
	}
}
