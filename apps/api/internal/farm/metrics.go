package farm

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"time"
)

// MetricInput represents a current, unsuperseded event in one pond cycle.
// Stock movements are included even if they carry no observation.
type MetricInput struct {
	ID, BatchID  string
	At           time.Time
	Observation  Observation
	StockChange  bool
	PartialBatch bool // a named lot shared this pond with other lots
}

type Metrics struct {
	Month          string        `json:"month" doc:"YYYY-MM，空字串代表全期"`
	Growth         []GrowthPoint `json:"growth" nullable:"false"`
	Feeding        []FeedDay     `json:"feeding" nullable:"false"`
	PlannedG       *float64      `json:"plannedG,omitempty" doc:"有登記的預計重量合計 g"`
	OfferedG       *float64      `json:"offeredG,omitempty" doc:"有登記的實投重量合計 g，不含其他單位"`
	ResidualG      *float64      `json:"residualG,omitempty" doc:"殘餌完整回秤時的總重量 g"`
	ConsumedG      *float64      `json:"consumedG,omitempty" doc:"完整實投與回秤差額 g，非直接量測的攝食量"`
	RecordedDays   int           `json:"recordedDays" doc:"有實投紀錄或確認停餌的作業日數"`
	MissingOffers  int           `json:"missingOffers" doc:"有餌料項目但未登記實投量的筆數"`
	OtherUnits     bool          `json:"otherUnits" doc:"含非重量單位，未列入公克合計"`
	SampleDays     int           `json:"sampleDays" doc:"實際秤重日數"`
	LatestWeightG  *float64      `json:"latestWeightG,omitempty"`
	LatestADG      *float64      `json:"latestAdg,omitempty" doc:"最近一次同批同性別群每日平均增重 g/日"`
	EstimatedCount *int          `json:"estimatedCount,omitempty" doc:"最近一次全池推估尾數"`
	EstimateDate   string        `json:"estimateDate,omitempty" format:"date"`
	FCRBasis       *FCRBasis     `json:"fcrBasis,omitempty" doc:"前後月全池估值與投料區間，缺值不以零替代"`
	FCR            *float64      `json:"fcr,omitempty" doc:"前後月末次秤重日間，已登記投料量除以估計增重"`
	FCRReason      string        `json:"fcrReason,omitempty"`
	FCRMissingDays int           `json:"fcrMissingDays" doc:"投料區間內缺少數據的天數"`
	FCRStart       string        `json:"fcrStart,omitempty" format:"date" doc:"不含此日"`
	FCREnd         string        `json:"fcrEnd,omitempty" format:"date" doc:"含此日"`
}

// FCRPoint describes the eligible whole-pond observations for one month.
// A count may come from an earlier observation than the final weighing.
type FCRPoint struct {
	LastWeightDate string   `json:"lastWeightDate,omitempty" format:"date" doc:"該月最後有效全池秤重日"`
	MeanWeightG    *float64 `json:"meanWeightG,omitempty" doc:"該月可比秤重的平均值 g／尾"`
	EstimatedCount *int     `json:"estimatedCount,omitempty" doc:"同一存量期間可用的全池推估尾數"`
	EstimateDate   string   `json:"estimateDate,omitempty" format:"date" doc:"實際推估日，可沿用上一月同一存量期間的數值"`
	BiomassG       *float64 `json:"biomassG,omitempty" doc:"月均重乘推估尾數，單位 g"`
}

type FCRBasis struct {
	Previous       FCRPoint `json:"previous"`
	Current        FCRPoint `json:"current"`
	GainG          *float64 `json:"gainG,omitempty" doc:"可比兩月的全池推估重量變化 g"`
	OfferedG       *float64 `json:"offeredG,omitempty" doc:"兩次末次秤重日之間已知實投重量 g，前日不含、後日含"`
	CompleteDays   int      `json:"completeDays" doc:"有完整重量或明確停餌的作業日數"`
	IncompleteDays int      `json:"incompleteDays" doc:"缺全部或部分實投重量的作業日數"`
}

type GrowthPoint struct {
	ID             string   `json:"id"`
	Date           string   `json:"date" format:"date"`
	BatchID        string   `json:"batchId,omitempty"`
	Sex            string   `json:"sex" enum:"mixed,male,female"`
	WeightG        *float64 `json:"weightG,omitempty"`
	ADG            *float64 `json:"adg,omitempty"`
	PreviousDate   string   `json:"previousDate,omitempty" format:"date"`
	EstimatedCount *int     `json:"estimatedCount,omitempty"`
	StockChanged   bool     `json:"stockChanged" doc:"兩次秤重之間有批次或尾數異動"`
}

type FeedDay struct {
	Date          string   `json:"date" format:"date"`
	Meals         int      `json:"meals" doc:"記錄的餐次數，日總量為零餐次"`
	Stopped       bool     `json:"stopped" doc:"此日已登記的每筆投餵皆明確停餌"`
	PlannedG      *float64 `json:"plannedG,omitempty"`
	OfferedG      *float64 `json:"offeredG,omitempty"`
	ResidualG     *float64 `json:"residualG,omitempty"`
	ConsumedG     *float64 `json:"consumedG,omitempty"`
	MissingOffers int      `json:"missingOffers"`
	OtherUnits    bool     `json:"otherUnits"`
}

// NurserySurvival uses shipments at dispatch, not the recipient's headcount.
func NurserySurvival(retained, shipped, n5 *int) (*float64, string) {
	if n5 == nil || *n5 <= 0 {
		return nil, "缺少有效的同批 N5 尾數"
	}
	if retained == nil || shipped == nil || *retained < 0 || *shipped < 0 {
		return nil, "缺少同批保種或寄出尾數"
	}
	if *retained > *n5 || *shipped > *n5-*retained {
		return nil, "保種與寄出合計超過 N5，請核對批次"
	}
	rate := 100 * float64(*retained+*shipped) / float64(*n5)
	return &rate, ""
}

type massTally struct {
	planned, offered, residual            *float64
	missingOffers                         int
	missingResidual, otherUnits, recorded bool
}

func addGrams(dst **float64, amount *float64, scale float64) {
	if amount == nil {
		return
	}
	if *dst == nil {
		*dst = new(float64)
	}
	**dst += *amount * scale
}

func (t *massTally) add(f Feed) {
	if f.Stopped {
		t.recorded = true
		zero := 0.0
		addGrams(&t.offered, &zero, 1)
		addGrams(&t.residual, &zero, 1)
	}
	for _, line := range f.Lines {
		if !f.Stopped && line.Offered == nil {
			t.missingOffers++
		}
		if line.Offered != nil {
			t.recorded = true
		}
		scale := 1.0
		switch line.Unit {
		case "kg":
			scale = 1000
		case "g":
		default:
			t.otherUnits = true
			continue
		}
		addGrams(&t.planned, line.Planned, scale)
		if f.Stopped {
			continue
		}
		addGrams(&t.offered, line.Offered, scale)
		if line.Residual != nil {
			addGrams(&t.residual, line.Residual, scale)
		} else if line.Offered != nil && *line.Offered == 0 {
			addGrams(&t.residual, line.Offered, scale)
		} else {
			// A visual yes/no is not a measured residual weight.
			t.missingResidual = true
		}
	}
}

func (t massTally) report(day *FeedDay) error {
	for _, v := range []*float64{t.planned, t.offered, t.residual} {
		if outOfRange(v, math.MaxFloat64) {
			return fmt.Errorf("投餵合計超出數值範圍")
		}
	}
	day.PlannedG, day.OfferedG = t.planned, t.offered
	day.OtherUnits, day.MissingOffers = t.otherUnits, t.missingOffers
	if !t.missingResidual && t.missingOffers == 0 && t.offered != nil && t.residual != nil {
		day.ResidualG = t.residual
		diff := *t.offered - *t.residual
		day.ConsumedG = &diff
	}
	return nil
}

type feedBucket struct {
	lastOfferRevision int // physical inventory at the last nonzero offer, even on an overnight shift
	day               FeedDay
	mass              massTally
	slots             map[int]bool
}

// stockRevision changes in effective event order, even within one Taipei day.
// Never adopt a count measured on the other side of a movement.
type weighing struct {
	GrowthPoint
	stockRevision int
	partial       bool
}

type weightSeries struct {
	previous, current *weighing
}

func (s *weightSeries) weigh(p *weighing, weight float64) {
	if s.current != nil && s.current.Date != p.Date {
		s.previous = s.current
	}
	p.WeightG = &weight
	if prev := s.previous; prev != nil {
		adg := (weight - *prev.WeightG) / float64(calendarDays(prev.Date, p.Date))
		p.PreviousDate, p.ADG = prev.Date, &adg
		p.StockChanged = p.stockRevision != prev.stockRevision
	}
	s.current = p
}

func calendarDays(from, to string) int {
	a, _ := time.Parse(time.DateOnly, from)
	b, _ := time.Parse(time.DateOnly, to)
	return int((b.Unix() - a.Unix()) / 86400)
}

// Measure reads the whole cycle so a monthly view can use the actual previous
// sample. Input order is preserved for its caller. Feed follows the explicit
// working day while other observations follow their physical Taipei date.
func Measure(site, month string, records []MetricInput) (Metrics, error) {
	if site != "annan" && site != "hualien" {
		return Metrics{}, fmt.Errorf("請選擇安南或花蓮場")
	}
	if month != "" {
		if _, err := time.Parse("2006-01", month); err != nil {
			return Metrics{}, fmt.Errorf("月份請填寫 YYYY-MM")
		}
	}
	result := Metrics{Month: month, Growth: []GrowthPoint{}, Feeding: []FeedDay{}}
	rows := slices.Clone(records)
	slices.SortStableFunc(rows, func(a, b MetricInput) int { return a.At.Compare(b.At) })
	feed := map[string]*feedBucket{}
	bySeries := map[[2]string]*weightSeries{}
	var totals massTally
	var samples []weighing
	var stockRevision int
	movementDays := map[string]int{}
	var lastWeigh string
	for _, r := range rows {
		if r.At.IsZero() {
			return Metrics{}, fmt.Errorf("紀錄缺少實際時間")
		}
		date := r.At.In(observationZone).Format(time.DateOnly)
		inMonth := strings.HasPrefix(date, month)
		if r.StockChange {
			stockRevision++
			movementDays[date] = stockRevision
		}
		o := r.Observation
		if o == (Observation{}) {
			continue
		}
		if _, err := o.Validate(site, "active"); err != nil {
			return Metrics{}, err
		}
		switch {
		case o.Feed != nil:
			f := o.Feed
			day, err := f.WorkingDay(site, r.At)
			if err != nil {
				return Metrics{}, err
			}
			b := feed[day]
			if b == nil {
				b = &feedBucket{day: FeedDay{Date: day, Stopped: true}, slots: map[int]bool{}}
				feed[day] = b
			}
			if b.slots[f.Meal] {
				return Metrics{}, fmt.Errorf("%s 已有相同餐次或日總量，請核對紀錄", day)
			}
			b.slots[f.Meal] = true
			b.day.Stopped = b.day.Stopped && f.Stopped
			if f.Mode == "meal" {
				b.day.Meals++
			}
			b.mass.add(*f)
			if slices.ContainsFunc(f.Lines, func(line FeedLine) bool { return line.Offered != nil && *line.Offered > 0 }) {
				b.lastOfferRevision = stockRevision
			}
			if strings.HasPrefix(day, month) {
				totals.add(*f)
			}
		case o.Sample != nil:
			s := o.Sample
			p := weighing{GrowthPoint: GrowthPoint{ID: r.ID, BatchID: r.BatchID, Date: date, Sex: s.Sex, EstimatedCount: s.EstimatedCount}, stockRevision: stockRevision}
			if p.Sex == "" {
				p.Sex = "mixed"
			}
			if s.TotalWeightG != nil {
				key := [2]string{r.BatchID, p.Sex}
				if bySeries[key] == nil {
					bySeries[key] = &weightSeries{}
				}
				bySeries[key].weigh(&p, *s.TotalWeightG/float64(*s.SampleCount))
				if inMonth {
					if date != lastWeigh {
						result.SampleDays++
						lastWeigh = date
					}
					result.LatestWeightG, result.LatestADG = p.WeightG, p.ADG
				}
			}
			p.partial = p.Sex != "mixed" || r.PartialBatch
			samples = append(samples, p)
			if !p.partial && inMonth && p.EstimatedCount != nil {
				result.EstimatedCount, result.EstimateDate = p.EstimatedCount, date
			}
			if inMonth {
				result.Growth = append(result.Growth, p.GrowthPoint)
			}
		case o.Check != nil && inMonth && o.Check.EstimatedCount != nil && !r.PartialBatch:
			result.EstimatedCount, result.EstimateDate = o.Check.EstimatedCount, date
		}
	}
	for day, b := range feed {
		if err := b.mass.report(&b.day); err != nil {
			return Metrics{}, err
		}
		if strings.HasPrefix(day, month) {
			if b.mass.recorded {
				result.RecordedDays++
			}
			result.Feeding = append(result.Feeding, b.day)
		}
	}
	slices.SortFunc(result.Feeding, func(a, b FeedDay) int { return strings.Compare(a.Date, b.Date) })
	var combined FeedDay
	if err := totals.report(&combined); err != nil {
		return Metrics{}, err
	}
	result.PlannedG, result.OfferedG = combined.PlannedG, combined.OfferedG
	result.ResidualG, result.ConsumedG = combined.ResidualG, combined.ConsumedG
	result.MissingOffers, result.OtherUnits = combined.MissingOffers, combined.OtherUnits
	result.FCRReason = result.monthlyFCR(samples, feed, movementDays)
	return result, nil
}

type biomassPoint struct {
	date, batch   string
	mean          float64
	weights       int
	stockRevision int
	partialWeight bool
}

// A count-only update may follow the weighing, but it must not cross a
// stock change. Fall back at most one month and never to another batch.
func (point biomassPoint) details(samples []weighing) FCRPoint {
	var result FCRPoint
	if point.weights == 0 {
		return result
	}
	result.MeanWeightG = &point.mean
	result.LastWeightDate = point.date
	if point.date == "" {
		return result
	}
	month, _ := time.Parse("2006-01", point.date[:7])
	from := month.AddDate(0, -1, 0).Format(time.DateOnly)
	until := month.AddDate(0, 1, 0).Format(time.DateOnly)
	for _, p := range slices.Backward(samples) {
		if p.Date < from {
			break
		}
		if p.partial || p.Date >= until || p.EstimatedCount == nil || p.stockRevision != point.stockRevision {
			continue
		}
		if point.batch != "" && p.BatchID != "" && p.BatchID != point.batch {
			continue
		}
		result.EstimatedCount, result.EstimateDate = p.EstimatedCount, p.Date
		grams := point.mean * float64(*p.EstimatedCount)
		if !outOfRange(&grams, math.MaxFloat64) {
			result.BiomassG = &grams
		}
		break
	}
	return result
}

// The numerator contains every known gram. A day with only some entries
// completed contributes its measured amount but still counts as incomplete.
func (basis *FCRBasis) feedWindow(feed map[string]*feedBucket, lastRevision int) string {
	begin, _ := time.Parse(time.DateOnly, basis.Previous.LastWeightDate)
	end, _ := time.Parse(time.DateOnly, basis.Current.LastWeightDate)
	var crossedStock, otherUnits bool
	// Iterate dates in order for reproducible floating-point sums.
	for d := begin.AddDate(0, 0, 1); !d.After(end); d = d.AddDate(0, 0, 1) {
		b := feed[d.Format(time.DateOnly)]
		if b == nil {
			basis.IncompleteDays++
			continue
		}
		crossedStock = crossedStock || b.lastOfferRevision > lastRevision
		otherUnits = otherUnits || b.day.OtherUnits
		addGrams(&basis.OfferedG, b.day.OfferedG, 1)
		if b.day.MissingOffers > 0 || b.day.OfferedG == nil || b.day.OtherUnits {
			basis.IncompleteDays++
		} else {
			basis.CompleteDays++
		}
	}
	switch {
	case outOfRange(basis.OfferedG, math.MaxFloat64):
		basis.OfferedG = nil
		return "區間投料合計超出數值範圍"
	case crossedStock:
		return "跨夜投料前已有存量異動，無法比對全池增重"
	case otherUnits:
		return "區間含非重量餌料，無法換算 FCR"
	case basis.OfferedG == nil:
		return "兩次秤重間沒有實投量或停餌紀錄"
	}
	return ""
}

// For the Hualien ledger the last weighing dates define the feed interval,
// but each biomass estimate uses its own monthly mean and estimated count.
func (m *Metrics) monthlyFCR(samples []weighing, feed map[string]*feedBucket, movementDays map[string]int) string {
	if m.Month == "" {
		return "選擇月份後可查詢月 FCR"
	}
	start, _ := time.Parse("2006-01", m.Month)
	previous := start.AddDate(0, -1, 0).Format("2006-01")
	var first, last biomassPoint
	for _, p := range samples {
		var end *biomassPoint
		switch p.Date[:7] {
		case previous:
			end = &first
		case m.Month:
			end = &last
		default:
			continue
		}
		if p.partial {
			end.partialWeight = end.partialWeight || p.WeightG != nil
			continue
		}
		if end.batch != "" && p.BatchID != "" && end.batch != p.BatchID {
			return "月份內有多個批次，無法比對全池增重"
		}
		if p.BatchID != "" {
			end.batch = p.BatchID
		}
		if p.WeightG != nil {
			if end.weights > 0 && end.stockRevision != p.stockRevision {
				return "同月秤重間有存量異動，無法比對全池增重"
			}
			end.stockRevision = p.stockRevision
			end.weights++
			end.mean += (*p.WeightG - end.mean) / float64(end.weights)
			if *p.WeightG > 0 {
				end.date = p.Date
			}
		}
	}
	basis := &FCRBasis{Previous: first.details(samples), Current: last.details(samples)}
	if first.weights > 0 || last.weights > 0 {
		m.FCRBasis = basis
	}
	if first.date == "" || last.date == "" {
		if first.date == "" && first.partialWeight || last.date == "" && last.partialWeight {
			return "只有部分批次或性別的秤重，無法比對全池增重"
		}
		return "前月或本月缺少有效秤重"
	}
	m.FCRStart, m.FCREnd = first.date, last.date
	feedReason := basis.feedWindow(feed, last.stockRevision)
	m.FCRMissingDays = basis.IncompleteDays
	if first.batch != "" && last.batch != "" && first.batch != last.batch {
		return "前月與本月批次不同"
	}
	if first.stockRevision != last.stockRevision {
		return "秤重區間有存量異動，無法比對全池增重"
	}
	if movementDays[last.date] > last.stockRevision {
		return "末次秤重當日另有存量異動，日投料無法分攤"
	}
	a, b := basis.Previous, basis.Current
	if a.EstimatedCount == nil || b.EstimatedCount == nil || *a.EstimatedCount <= 0 || *b.EstimatedCount <= 0 {
		return "缺少可比對的全池推估尾數"
	}
	if a.BiomassG == nil || b.BiomassG == nil {
		return "全池推估重量超出數值範圍"
	}
	gain := *b.BiomassG - *a.BiomassG
	basis.GainG = &gain
	if gain <= 0 {
		return "全池推估重量未增加或無法計算"
	}
	if feedReason != "" {
		return feedReason
	}
	value := *basis.OfferedG / gain
	if math.IsInf(value, 0) || math.IsNaN(value) {
		return "FCR 超出數值範圍"
	}
	m.FCR = &value
	return ""
}
