package farm

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Prepare locks each database into one mode. Loading an existing field database
// with -demo must never install demo credentials or synthetic data into it.
func (s *Store) Prepare(demo bool) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	mode := "field"
	if demo {
		mode = "demo"
	}
	var saved string
	err = tx.QueryRow("SELECT value FROM settings WHERE key='mode'").Scan(&saved)
	if err == nil {
		if saved != mode {
			return errors.New("資料庫用途不同，示範和現場請使用獨立資料庫")
		}
		if demo {
			if err = seedDemoMaterials(tx, s.now()); err != nil {
				return err
			}
			return tx.Commit()
		}
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	var n int
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM events) OR EXISTS(SELECT 1 FROM work_items) OR EXISTS(SELECT 1 FROM materials)").Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return errors.New("無法判別既有資料庫用途")
	}
	if _, err = tx.Exec("INSERT INTO settings(key,value) VALUES('mode',?)", mode); err != nil {
		return err
	}
	if demo {
		d := fixture{s: s, tx: tx, now: s.now().In(taipei).Truncate(time.Minute)}
		if err = seedDemoMaterials(tx, s.now()); err != nil {
			return err
		}
		d.populate()
		if d.err == nil {
			d.err = d.workExamples()
		}
		if d.err != nil {
			return d.err
		}
	}
	return tx.Commit()
}

type fixture struct {
	s   *Store
	tx  *sql.Tx
	now time.Time
	err error
}

func (d *fixture) add(site, pond, batch string, ago time.Duration, payload Payload) Saved {
	if d.err != nil {
		return Saved{}
	}
	p, err := pondState(d.tx, site, pond)
	if err != nil {
		d.err = err
		return Saved{}
	}
	entry := Entry{ID: uuid.NewString(), Site: site, Pond: pond, At: timestamp(d.now.Add(-ago)), Version: p.version, BatchID: batch}
	a := Actor{Name: map[string]string{"annan": "安南示範班", "hualien": "花蓮示範班"}[site], Role: "operator"}
	res, err := d.s.apply(d.tx, a, Command{Entry: entry, Payload: payload})
	if err != nil {
		d.err = fmt.Errorf("demo %s %s: %w", pond, entry.At, err)
	}
	return res
}
func day(n int) time.Duration        { return time.Duration(n) * 24 * time.Hour }
func number[T int | float64](v T) *T { return &v }
func (d *fixture) stock(site, pond string, b Batch, count, age int) string {
	return d.add(site, pond, "", day(age), Payload{Stock: &Stocking{Batch: b, Count: count, Basis: "counted"}}).BatchID
}

func (d *fixture) populate() {
	const a, h = "annan", "hualien"
	// Same cohort, three different pond histories. All IDs and figures are fictional.
	lot := d.stock(a, "LR3", Batch{Name: "A017_示範01", Family: "A17", Generation: "F4", Mother: "A017", Method: "自然交配", Stage: "N5", N5: 50000, SpawnDate: d.now.Add(-day(93)).Format(time.DateOnly)}, 50000, 91)
	d.add(a, "LR3", lot, day(75), Payload{Move: &Movement{Reason: "retain", Count: 1260, Basis: "weighed", Stage: "PL12", Destinations: []Allocation{{Pond: "NR2-3", Count: 1260}}}})
	sent := d.add(a, "LR3", lot, day(74), Payload{Move: &Movement{Reason: "send", Count: 38600, Basis: "estimated", Stage: "PL13"}})
	d.add(h, "12E-1", "", day(74)-4*time.Hour, Payload{Receive: &Receipt{ShipmentID: sent.ID, Received: 38500, Basis: "estimated", Explanation: "兩場均採抽樣估算，差異保留待核", Destinations: []Allocation{{Pond: "12E-1", Count: 19000}, {Pond: "12C-1", Count: 19500}}}})
	// A previous cycle on a reused Hualien pond.
	prior := d.stock(h, "2-1", Batch{Name: "T006_示範05", Family: "T06", Stage: "PL13"}, 8200, 210)
	d.add(h, "2-1", prior, day(112), Payload{Harvest: &Harvest{Count: 8200, MeanWeightG: 19.5, Purpose: "food", Destination: "示範收成"}})
	d.add(h, "2-1", "", day(111), Payload{Lifecycle: &Lifecycle{Action: "close", Reason: "完成收成與清點"}})
	var parent string
	for i, pond := range strings.Fields("NR1-2 NR1-3 NR1-5 NR2-1 NR2-2 NR2-4 NR2-5 NR3-2 NR3-4 NR3-5 NR3-6 NR4-2 NR4-3 NR4-5 NR4-6 NR4-9 LR1 LR2 LR5 LR7 LR9 MT1-1 MT1-2 MT1-4 MT1-6 MT2-2 MT2-5 MT2-6 M1 M3 M4 RW1 RW2 D1 D3 D5 12C-2 12F-1 12A-1 12B-1 12B-2 12D-2 2-1 2-2 6-1 6-3 6-4 6-6") {
		site := a
		count := 300 + i*17
		stage := "育成"
		if strings.Contains(pond, "-") && pond[0] >= '0' && pond[0] <= '9' {
			site = h
			count = 9600 + i*30
			stage = "PL12"
		}
		if strings.HasPrefix(pond, "LR") {
			count = 38000 + i*350
			stage = "N5"
		}
		if strings.HasPrefix(pond, "M") {
			count = 28 + i
			stage = "種蝦"
		}
		id := d.stock(site, pond, Batch{Name: fmt.Sprintf("T%03d_示範%02d", i+27, i%7+1), Family: fmt.Sprintf("T%02d", i%9+1), Generation: fmt.Sprintf("F%d", i%4+1), Stage: stage}, count, 69+i%24)
		if pond == "MT1-2" {
			parent = id
		}
		if pond == "LR1" {
			d.add(site, pond, id, 3*time.Hour, Payload{Move: &Movement{Reason: "send", Count: 22800, Basis: "estimated", Stage: "PL11"}})
		}
		if pond == "LR2" || pond == "LR7" {
			d.add(site, pond, id, 5*time.Hour, Payload{Observation: &Observation{Check: &Check{SampleCount: number(50), Stages: []StageShare{{Stage: "Z2", Percent: number(80.)}, {Stage: "Z3", Percent: number(20.)}}, Activity: "游動良好", Feeding: "腸道飽滿"}}})
		}
		if pond == "2-1" {
			d.add(site, pond, id, day(8), Payload{Harvest: &Harvest{Count: 1860, MeanWeightG: 16.8, Purpose: "breeding", Destination: "示範分選"}})
		}
	}
	tags := []string{"T-031", "T-042", "T-053", "T-064", "T-075", "T-086"}
	for i, tag := range tags {
		sex := "F"
		if i == 3 {
			sex = "M"
		}
		d.add(a, "MT1-2", parent, day(54-i), Payload{Brood: &BroodCommand{Action: "tag", Tag: tag, Sex: sex, WeightG: number(42.5 + float64(i))}})
	}
	for i, tag := range tags[:4] {
		d.add(a, "MT1-2", parent, day(38-i), Payload{Brood: &BroodCommand{Action: "move", Tag: tag, To: "M1"}})
	}
	for i, tag := range tags[:3] {
		d.add(a, "M1", parent, day(7-i), Payload{Brood: &BroodCommand{Action: "observe", Tag: tag, WeightG: number(67.3 + float64(i)), OvaryStage: number(float64(2 + i))}})
	}
	d.add(a, "M1", parent, day(3), Payload{Brood: &BroodCommand{Action: "visit", Tag: "T-031", To: "SP1"}})
	d.add(a, "SP1", parent, day(2)+6*time.Hour, Payload{Brood: &BroodCommand{Action: "spawn", Tag: "T-031", Eggs: number(76000), FertilityPct: number(82.), Method: "自然交配"}})
	d.add(a, "SP1", parent, day(2), Payload{Brood: &BroodCommand{Action: "return", Tag: "T-031"}})
	d.add(a, "M1", parent, day(1), Payload{Brood: &BroodCommand{Action: "visit", Tag: "T-042", To: "SP2"}})
	for i, p := range layout() {
		st, err := pondState(d.tx, p.Site, p.Code)
		if err != nil {
			d.err = err
			return
		}
		if st.status != "active" || strings.HasPrefix(p.Code, "SP") {
			continue
		}
		focus := p.Code == "NR2-3" || p.Code == "12E-1" || p.Code == "12C-1"
		days := 5
		if focus {
			days = 63
		}
		for n := days; n >= 0; n-- {
			if n == 0 && i%3 == 0 && !focus {
				continue
			}
			ago := day(n) + time.Duration(30+i%13*10)*time.Minute
			temp := math.Round((27.6+math.Sin(float64(n+i)*.45)*.8)*10) / 10
			ph := math.Round((7.93+math.Cos(float64(n+i))*.16)*100) / 100
			oxygen := math.Round((6.25+math.Sin(float64(n+i)*.83)*.45)*10) / 10
			if n < 14 || n%7 == 0 {
				d.add(p.Site, p.Code, "", ago, Payload{Observation: &Observation{Water: &Water{Kind: "routine", Temperature: &temp, PH: &ph, Oxygen: &oxygen, Salinity: number(24. + float64(i%6)), Color: "淡茶色"}}})
			}
			if focus || i%3 == 1 {
				mode := "meal"
				meal := 1
				grams := float64(130 + i*3 + days - n)
				if p.Site == h {
					mode = "daily"
					meal = 0
					grams *= 9
				}
				d.add(p.Site, p.Code, "", ago+time.Hour, Payload{Observation: &Observation{Feed: &Feed{Mode: mode, Meal: meal, Lines: []FeedLine{{Code: "育成 3 號", Offered: &grams, Unit: "g"}}}}})
			}
			if n%7 == 0 && !strings.HasPrefix(p.Code, "LR") && p.Code[0] != 'M' {
				avg := math.Round((17.8+float64(i%5)*.54-float64(n)*(.20+.013*float64(i%3))+math.Cos(float64(n+i))*.37)*100) / 100
				est := 720 + i*4
				if p.Site == h {
					est = 8500 + i*8
				}
				if p.Code == "NR2-3" {
					est = 1180
				}
				if p.Code == "12E-1" {
					est = 17180
				}
				if p.Code == "12C-1" {
					est = 18040
				}
				batch := ""
				if focus {
					batch = lot
				}
				d.add(p.Site, p.Code, batch, ago+2*time.Hour, Payload{Observation: &Observation{Sample: &Sample{SampleCount: number(20), TotalWeightG: number(avg * 20), EstimatedCount: &est, FeedCode: "育成 3 號"}}})
			}
		}
		if p.Code == "NR3-4" || p.Code == "12B-1" || p.Code == "MT1-4" {
			d.add(p.Site, p.Code, "", 3*time.Hour, Payload{Observation: &Observation{Journal: &Journal{Kind: "incident", Text: "巡池時發現出水較緩，請下一班確認", Action: "已清理濾網"}}})
		}
		if p.Code == "NR4-5" || p.Code == "6-6" || p.Code == "NR1-2" {
			d.add(p.Site, p.Code, "", 10*time.Minute, Payload{Lifecycle: &Lifecycle{Action: "hold"}})
		}
	}
	d.add(a, "NR2-3", "", 20*time.Minute, Payload{Observation: &Observation{Journal: &Journal{Kind: "handover", Text: "同批已分至花蓮兩池，下一次秤重請一併比對。"}}})
	d.add(a, "D6", "", day(4), Payload{Lifecycle: &Lifecycle{Action: "disable", Reason: "維護中"}})
}

// Site tasks and pond entries have separate audit trails.
func (d *fixture) workExamples() error {
	actor := Actor{Name: "示範值班員", Role: "operator"}
	date := d.now.Format(time.DateOnly)
	count, litres := 4, 12.5
	for _, w := range []WorkStart{
		{Site: "annan", Kind: "handover", Title: "交接安南出苗與花蓮實收", Pond: "LR1", Detail: "請接班人核對送出單。若收方回報差額，請保留雙方數字。", Due: date},
		{Site: "annan", Kind: "maintenance", Title: "檢查檢疫室讀值紀錄", Pond: "D6", Equipment: "示範測站 D6", Detail: "核對設備時間與手寫表，確認前先保留停用狀態。"},
		{Site: "annan", Kind: "cleaning", Title: "器具清點與交還", Equipment: "週轉箱、工具籃", Detail: "已完成清點，收納在指定位置。", Done: true},
		{Site: "annan", Kind: "algae", Title: "藻房日誌", Detail: "示範工作表，未登記的項目留空。", Output: &AlgaeOutput{Tube: &count, UsedL: &litres, Grade: "B"}, Done: true},
		{Site: "annan", Kind: "preparation", Title: "確認本批成品數量", Lot: "DEMO-" + date, Unit: "份", Detail: "待接班後核對可領數量。"},
		{Site: "hualien", Kind: "handover", Title: "接苗與分池待確認", Detail: "請依交接單核對實際池號與尾數。", Due: date},
		{Site: "hualien", Kind: "visit", Title: "場區參訪", Detail: "已完成當日參訪登記。", Done: true},
	} {
		w.ID = uuid.NewString()
		w.At = timestamp(d.now)
		if _, err := d.s.applyWork(d.tx, actor, w.ID, &w, WorkUpdate{ID: w.ID, At: w.At, Action: "start", Detail: w.Detail}); err != nil {
			return err
		}
	}
	return nil
}

// Keep demo defaults out of field databases, including on upgrades.
func seedDemoMaterials(tx *sql.Tx, now time.Time) error {
	var any bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM materials)").Scan(&any); err != nil || any {
		return err
	}
	for _, site := range []string{"annan", "hualien"} {
		items := []Material{
			{Code: "育成 3 號", FromWeightG: number(15.), Category: "feed", Name: "育成顆粒料", Unit: "g", PackKg: number(20.)},
			{Code: "育成 2 號", FromWeightG: number(0.), Category: "feed", Name: "育成顆粒料", Unit: "g", PackKg: number(20.)},
			{Code: "A-01", Category: "additive", Name: "示範添加劑", Unit: "mL"},
			{Code: "C-01", Category: "carbon", Name: "示範碳源", Unit: "g"},
		}
		if site == "annan" {
			items = append(items, Material{Code: "F-01", Category: "fresh", Name: "生蚵", Unit: "g"})
		}
		for _, m := range items {
			m.ID = uuid.NewString()
			m.Site = site
			m.Active = true
			if _, err := saveMaterial(tx, Actor{Name: "示範班", Site: site, Role: "operator"}, MaterialChange{RequestID: uuid.NewString(), Item: m}, now); err != nil {
				return err
			}
		}
	}
	return nil
}
