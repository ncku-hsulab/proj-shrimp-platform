package farm

import (
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestShipmentStageDistinctFromStockingAndReceipt(t *testing.T) {
	o := startOperations(t, ":memory:")
	lot := o.save(o.command("annan", "LR1", "", "02-01T09:00", stockBody("測試階段", 30))).BatchID
	transfer := moved("send", 30)
	transfer.Move.Stage = "PL15"
	sent := o.save(o.command("annan", "LR1", lot, "02-12T07:00", transfer))
	if s := o.board().Shipments[0]; s.SentStage != "PL15" || s.Receipt != nil {
		t.Fatalf("sent stage should be available to the recipient before acceptance: %+v", s)
	}
	r := Receipt{ShipmentID: sent.ID, Received: 30, Basis: "counted", Destinations: []Allocation{{Pond: "12E-1", Count: 14}, {Pond: "12E-2", Count: 16}}}
	arrival := o.command("hualien", "12E-1", "", "02-13T10:00", Payload{Receive: &r})
	for _, invalid := range []string{"  ", strings.Repeat("字", 25)} {
		r.ReceivedStage = invalid
		o.reject(arrival, nil)
	}
	r.ReceivedStage = "PL16"
	o.save(arrival)
	if retry := o.save(arrival); !retry.Duplicate {
		t.Fatal("receipt retry should be idempotent")
	}
	r.ReceivedStage = "PL17"
	o.reject(arrival, ErrConflict)

	b := o.board()
	s := b.Shipments[0]
	if b.Batches[0].Stage != "PL12" || s.SentStage != "PL15" || s.Receipt == nil || s.Receipt.ReceivedStage != "PL16" {
		t.Fatal("the three distinct observations must not overwrite each other", b.Batches[0], s)
	}
	for _, site := range []string{"annan", "hualien"} {
		h, err := o.db.History(t.Context(), site, "2028-02-12T18:00:00+08:00")
		if err != nil || len(h.Pending) != 1 || h.Pending[0].SentStage != "PL15" || h.Pending[0].Receipt != nil {
			t.Fatalf("history must show only the dispatch stage: %v %+v", err, h.Pending)
		}
	}
	for _, pond := range []string{"12E-1", "12E-2"} {
		events := o.events(Filter{Site: "hualien", Pond: pond, Kind: "receive"})
		if len(events.Items) != 1 || events.Items[0].Data.Receive.ReceivedStage != "PL16" {
			t.Fatalf("arrival not traceable to %s", pond)
		}
	}
}

func TestZeroReceiptWithoutAnAvailablePond(t *testing.T) {
	o := startOperations(t, ":memory:")
	lot := o.save(o.command("annan", "LR1", "", "02-01T09:00", stockBody("交接測試", 30))).BatchID
	sent := o.save(o.command("annan", "LR1", lot, "02-12T07:00", moved("send", 30)))
	for _, p := range o.board().Ponds {
		if p.Site == "hualien" {
			o.save(o.command(p.Site, p.Code, "", "02-12T10:00", changeStatus("disable")))
		}
	}
	before := o.board()
	if before.Shipments[0].SentStage != "" {
		t.Fatal("do not guess an unrecorded dispatch stage from the batch")
	}
	r := Receipt{ShipmentID: sent.ID, Received: 0, Basis: "counted", Destinations: []Allocation{}}
	entry := Entry{ID: uuid.NewString(), Site: "hualien", At: "2028-02-13T10:00:00+08:00"}
	cmd := Command{Entry: entry, Payload: Payload{Receive: &r}}
	o.reject(cmd, nil)
	r.Explanation = "交接差額待查"
	r.ReceivedStage = "PL16"
	o.reject(cmd, nil)
	r.ReceivedStage = ""
	o.rejectAs(operator("annan"), cmd, ErrForbidden)
	o.save(cmd)
	after := o.board()
	if !reflect.DeepEqual(before.Ponds, after.Ponds) || after.Shipments[0].Receipt == nil || after.Shipments[0].Receipt.ReceivedStage != "" {
		t.Fatal("zero receipt must have no arrival stage or pond write")
	}
}
