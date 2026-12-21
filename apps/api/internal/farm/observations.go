package farm

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

// Observation carries exactly one kind of field record. A nil measurement is
// unknown. Zero is a measurement and must survive JSON round trips.
type Observation struct {
	Additive *Additive `json:"additive,omitempty"`
	Water    *Water    `json:"water,omitempty"`
	Feed     *Feed     `json:"feed,omitempty"`
	Sample   *Sample   `json:"sample,omitempty"`
	Check    *Check    `json:"check,omitempty"`
	Journal  *Journal  `json:"journal,omitempty"`
}

type Water struct {
	Kind        string   `json:"kind" enum:"routine,retest,monthly" doc:"例行、複測或月檢"`
	Temperature *float64 `json:"temperature,omitempty" minimum:"0" maximum:"60" doc:"水溫 °C"`
	PH          *float64 `json:"ph,omitempty" minimum:"0" maximum:"14" doc:"單點 pH，與區間擇一"`
	PHMin       *float64 `json:"phMin,omitempty" minimum:"0" maximum:"14" doc:"pH 區間下限"`
	PHMax       *float64 `json:"phMax,omitempty" minimum:"0" maximum:"14" doc:"pH 區間上限"`
	Salinity    *float64 `json:"salinity,omitempty" minimum:"0" doc:"鹽度 ppt"`
	Oxygen      *float64 `json:"oxygen,omitempty" minimum:"0" doc:"溶氧 mg/L"`
	KH          *float64 `json:"kh,omitempty" minimum:"0" doc:"總鹼度，以 CaCO₃ 計 mg/L"`
	TAN         *float64 `json:"tan,omitempty" minimum:"0" doc:"總氨氮 ppm"`
	Nitrite     *float64 `json:"nitrite,omitempty" minimum:"0" doc:"亞硝酸離子 NO₂⁻ ppm，不與 NO₂-N 混用"`
	Vibrio      *float64 `json:"vibrio,omitempty" minimum:"0" doc:"弧菌數 CFU/mL"`
	TBC         *float64 `json:"tbc,omitempty" minimum:"0" doc:"總生菌數 CFU/mL"`
	Calcium     *float64 `json:"calcium,omitempty" minimum:"0" doc:"鈣離子 mg/L"`
	Color       string   `json:"color,omitempty" maxLength:"80" doc:"水色可單獨記錄"`
}

type Feed struct {
	Day     string     `json:"day,omitempty" format:"date" doc:"作業日，預設台北當日。安南跨午夜可指定前一日"`
	Mode    string     `json:"mode" enum:"daily,meal" doc:"花蓮日總量或安南逐餐"`
	Meal    int        `json:"meal,omitempty" minimum:"1" doc:"安南餐次，從 1 開始"`
	Stopped bool       `json:"stopped,omitempty" doc:"明確停餌，實投為零"`
	Lines   []FeedLine `json:"lines,omitempty" nullable:"false" maxItems:"100" doc:"每種料號一列，停餌可省略"`
}

type FeedLine struct {
	Material     *MaterialRef `json:"material,omitempty"`
	Code         string       `json:"code" minLength:"1" maxLength:"80" doc:"料號或餌料名稱"`
	Unit         string       `json:"unit" enum:"g,kg,mL,L,尾,隻,顆,塊"`
	Planned      *float64     `json:"planned,omitempty" minimum:"0" doc:"原訂量"`
	Offered      *float64     `json:"offered,omitempty" minimum:"0" doc:"實投量，零代表確認未投"`
	Residual     *float64     `json:"residual,omitempty" minimum:"0" doc:"回秤殘餌量"`
	ResidualSeen *bool        `json:"residualSeen,omitempty" doc:"僅目視有無殘餌，無法替代回秤值"`
}

type Sample struct {
	Material       *MaterialRef `json:"material,omitempty"`
	TotalWeightG   *float64     `json:"totalWeightG,omitempty" minimum:"0" doc:"樣本總重 g"`
	SampleCount    *int         `json:"sampleCount,omitempty" minimum:"1" doc:"秤重樣本尾數"`
	EstimatedCount *int         `json:"estimatedCount,omitempty" minimum:"0" doc:"本期推估尾數，非樣本數"`
	FeedCode       string       `json:"feedCode,omitempty" maxLength:"80" doc:"採樣時使用的料號"`
	Sex            string       `json:"sex,omitempty" enum:"mixed,male,female" doc:"未分性別填 mixed 或省略"`
}

type Check struct {
	Stages         []StageShare `json:"stages,omitempty" nullable:"false" maxItems:"32" doc:"同次鏡檢可見多個發育階段"`
	SampleCount    *int         `json:"sampleCount,omitempty" minimum:"0" doc:"鏡檢樣本尾數，可記實測零尾"`
	SampleVolumeMl *float64     `json:"sampleVolumeMl,omitempty" exclusiveMinimum:"0" doc:"取樣水量 mL"`
	EstimatedCount *int         `json:"estimatedCount,omitempty" minimum:"0" doc:"全缸推估尾數"`
	Dead           *int         `json:"dead,omitempty" minimum:"0" doc:"樣本內死亡尾數"`
	Deformed       *int         `json:"deformed,omitempty" minimum:"0" doc:"樣本內畸形尾數"`
	Activity       string       `json:"activity,omitempty" maxLength:"200" doc:"活力觀察"`
	Feeding        string       `json:"feeding,omitempty" maxLength:"200" doc:"攝食情形"`
	Findings       string       `json:"findings,omitempty" maxLength:"2000" doc:"其他所見"`
}

type StageShare struct {
	Stage   string   `json:"stage" pattern:"^(N|Z|M|PL)[0-9]{0,4}$" doc:"發育階段，例如 N5、Z1、PL13"`
	Percent *float64 `json:"percent,omitempty" minimum:"0" maximum:"100" doc:"觀察比例 %，未估算則省略"`
}

// Inspection and a scanned checklist describe the same non-inventory observation.
type Inspection struct {
	Count       *int   `json:"count,omitempty" minimum:"0" maximum:"1000000000" doc:"現場觀察總隻數"`
	FemaleCount *int   `json:"femaleCount,omitempty" minimum:"0" maximum:"1000000000" doc:"現場觀察母蝦隻數"`
	MaleCount   *int   `json:"maleCount,omitempty" minimum:"0" maximum:"1000000000" doc:"現場觀察公蝦隻數"`
	Molts       *int   `json:"molts,omitempty" minimum:"0" maximum:"1000000000" doc:"脫殼數"`
	Deaths      *int   `json:"deaths,omitempty" minimum:"0" maximum:"1000000000" doc:"觀察死亡數，不扣除庫存"`
	ResidualM   string `json:"residualM,omitempty" enum:"yes,no" doc:"M 有無殘餌，未確認則省略"`
	ResidualK   string `json:"residualK,omitempty" enum:"yes,no" doc:"K 有無殘餌，未確認則省略"`
}

func (v Inspection) reading() PaperReading {
	return PaperReading{Count: v.Count, FemaleCount: v.FemaleCount, MaleCount: v.MaleCount, Molts: v.Molts, Deaths: v.Deaths, ResidualM: v.ResidualM, ResidualK: v.ResidualK}
}

type Journal struct {
	Inspection         *Inspection `json:"inspection,omitempty"`
	Kind               string      `json:"kind" enum:"monthly,incident,operation,handover" doc:"池月誌、異常、作業或交班"`
	Text               string      `json:"text" minLength:"1" maxLength:"20000" doc:"事件或月誌內容"`
	Cause              string      `json:"cause,omitempty" maxLength:"2000" doc:"可能原因"`
	Action             string      `json:"action,omitempty" maxLength:"2000" doc:"已採取處置"`
	Result             string      `json:"result,omitempty" maxLength:"2000" doc:"追蹤結果"`
	WaterChangePercent *float64    `json:"waterChangePercent,omitempty" minimum:"0" maximum:"100" doc:"換水比例 %"`
}

// Validate also protects importers and callers that bypass HTTP validation.
func (o Observation) Validate(site, status string) (string, error) {
	if site != "annan" && site != "hualien" {
		return "", fmt.Errorf("請選擇安南或花蓮場")
	}
	switch status {
	case "holding":
		if o.Water == nil {
			return "", fmt.Errorf("蓄養中僅能登記水質")
		}
	case "active":
	case "empty":
		return "", fmt.Errorf("空池請先開養再登記")
	case "disabled":
		return "", fmt.Errorf("停用池位無法登記")
	default:
		return "", fmt.Errorf("無法辨識池位狀態")
	}
	return o.validateFields(site)
}

func (o Observation) validateFields(site string) (string, error) {
	n := 0
	for _, set := range []bool{o.Additive != nil, o.Water != nil, o.Feed != nil, o.Sample != nil, o.Check != nil, o.Journal != nil} {
		if set {
			n++
		}
	}
	if n != 1 {
		return "", fmt.Errorf("每次請登記一種紀錄")
	}
	var kind string
	var err error
	switch {
	case o.Water != nil:
		kind, err = "water", o.Water.validate()
	case o.Additive != nil:
		kind, err = "additive", o.Additive.validate()
	case o.Feed != nil:
		kind, err = "feed", o.Feed.validate(site)
	case o.Sample != nil:
		kind, err = "sample", o.Sample.validate()
	case o.Check != nil:
		kind, err = "check", o.Check.validate()
	case o.Journal != nil:
		if o.Journal.Inspection != nil && site != "annan" {
			return "", fmt.Errorf("本場未啟用肥育巡檢")
		}
		kind, err = "journal", o.Journal.validate()
	}
	if err != nil {
		return "", err
	}
	return kind, nil
}

func outOfRange(v *float64, max float64) bool {
	return v != nil && (math.IsNaN(*v) || math.IsInf(*v, 0) || *v < 0 || *v > max)
}

func textTooLong(limit int, values ...string) bool {
	for _, v := range values {
		if utf8.RuneCountInString(v) > limit {
			return true
		}
	}
	return false
}

func (w Water) validate() error {
	switch w.Kind {
	case "routine", "retest", "monthly":
	default:
		return fmt.Errorf("請選擇例行、複測或月檢")
	}
	if textTooLong(80, w.Color) {
		return fmt.Errorf("水色說明最多 80 字")
	}
	measured := strings.TrimSpace(w.Color) != ""
	for _, v := range []*float64{w.Temperature, w.PH, w.PHMin, w.PHMax, w.Salinity, w.Oxygen, w.KH, w.TAN, w.Nitrite, w.Vibrio, w.TBC, w.Calcium} {
		if outOfRange(v, math.MaxFloat64) {
			return fmt.Errorf("水質數據須為非負的有效數值")
		}
		measured = measured || v != nil
	}
	if !measured {
		return fmt.Errorf("請填寫至少一項水質數據或水色")
	}
	if w.Temperature != nil && *w.Temperature > 60 {
		return fmt.Errorf("水溫須介於 0 與 60 °C")
	}
	if outOfRange(w.PH, 14) || outOfRange(w.PHMin, 14) || outOfRange(w.PHMax, 14) {
		return fmt.Errorf("pH 須介於 0 與 14")
	}
	if w.PHMin != nil || w.PHMax != nil {
		if w.PH != nil {
			return fmt.Errorf("pH 請擇一填寫單值或區間")
		}
		if w.PHMin == nil || w.PHMax == nil || *w.PHMin > *w.PHMax {
			return fmt.Errorf("請確認 pH 區間上下限")
		}
	}
	return nil
}

var observationZone = time.FixedZone("Asia/Taipei", 8*60*60)

// WorkingDay preserves the observed instant. A previous-day shift must be
// explicit and never follows automatically from a guessed shift boundary.
func (f Feed) WorkingDay(site string, at time.Time) (string, error) {
	if site != "annan" && site != "hualien" {
		return "", fmt.Errorf("請選擇安南或花蓮場")
	}
	if at.IsZero() {
		return "", fmt.Errorf("請填寫投餵時間")
	}
	local := at.In(observationZone)
	today := local.Format(time.DateOnly)
	if f.Day == "" || f.Day == today {
		return today, nil
	}
	if site == "annan" && f.Day == local.AddDate(0, 0, -1).Format(time.DateOnly) {
		return f.Day, nil
	}
	if site == "annan" {
		return "", fmt.Errorf("安南作業日限投餵當日或前一日")
	}
	return "", fmt.Errorf("花蓮日總量請使用投餵當日")
}

func (f Feed) validate(site string) error {
	if f.Day != "" {
		if _, err := time.Parse(time.DateOnly, f.Day); err != nil {
			return fmt.Errorf("作業日請填寫有效日期")
		}
	}
	if site == "annan" && (f.Mode != "meal" || f.Meal < 1) {
		return fmt.Errorf("安南請逐餐登記並填寫餐次")
	}
	if site == "hualien" && (f.Mode != "daily" || f.Meal != 0) {
		return fmt.Errorf("花蓮請按日登記總投料量")
	}
	if len(f.Lines) == 0 && !f.Stopped {
		return fmt.Errorf("請新增餌料或勾選停餌")
	}
	if len(f.Lines) > 100 {
		return fmt.Errorf("一筆投餵最多 100 種餌料")
	}
	codes := make(map[string]bool, len(f.Lines))
	for i, line := range f.Lines {
		code := strings.ToUpper(strings.TrimSpace(line.Code))
		if code == "" || textTooLong(80, line.Code) {
			return fmt.Errorf("第 %d 項請填寫 80 字內的料號", i+1)
		}
		if codes[code] {
			return fmt.Errorf("同一筆投餵的料號請勿重複")
		}
		codes[code] = true
		switch line.Unit {
		case "g", "kg", "mL", "L", "尾", "隻", "顆", "塊":
		default:
			return fmt.Errorf("第 %d 項請選擇餌料單位", i+1)
		}
		if line.Planned == nil && line.Offered == nil && line.Residual == nil && line.ResidualSeen == nil && !f.Stopped {
			return fmt.Errorf("第 %d 項請填寫預計量、實投量或殘餌情形", i+1)
		}
		for _, v := range []*float64{line.Planned, line.Offered, line.Residual} {
			if outOfRange(v, math.MaxFloat64/1000) {
				return fmt.Errorf("餌料數量須為非負的有效數值")
			}
		}
		if line.Residual != nil && line.Offered != nil && *line.Residual > *line.Offered {
			return fmt.Errorf("回秤殘餌不可大於實投量")
		}
		if line.ResidualSeen != nil && *line.ResidualSeen && line.Offered != nil && *line.Offered == 0 {
			return fmt.Errorf("未投餌時不可記有殘餌")
		}
		if line.Residual != nil && line.ResidualSeen != nil && (*line.Residual > 0) != *line.ResidualSeen {
			return fmt.Errorf("殘餌有無與回秤值不一致")
		}
		if f.Stopped && ((line.Offered != nil && *line.Offered != 0) || (line.Residual != nil && *line.Residual != 0) || (line.ResidualSeen != nil && *line.ResidualSeen)) {
			return fmt.Errorf("停餌時實投量及殘餌須為零")
		}
	}
	return nil
}

func (s Sample) validate() error {
	switch s.Sex {
	case "", "mixed", "male", "female":
	default:
		return fmt.Errorf("請選擇混養、公或母")
	}
	if (s.TotalWeightG == nil) != (s.SampleCount == nil) {
		return fmt.Errorf("請一併填寫樣本總重與尾數")
	}
	if s.SampleCount == nil && s.EstimatedCount == nil {
		return fmt.Errorf("請填寫秤重資料或推估尾數")
	}
	if outOfRange(s.TotalWeightG, math.MaxFloat64) || s.SampleCount != nil && *s.SampleCount < 1 {
		return fmt.Errorf("樣本總重須非負，樣本尾數須為正整數")
	}
	if s.EstimatedCount != nil && *s.EstimatedCount < 0 {
		return fmt.Errorf("推估尾數不可為負")
	}
	if textTooLong(80, s.FeedCode) {
		return fmt.Errorf("料號最多 80 字")
	}
	return nil
}

var checkStagePattern = regexp.MustCompile("^(N|Z|M|PL)[0-9]{0,4}$")

func (c Check) validate() error {
	if len(c.Stages) == 0 && c.SampleCount == nil && c.EstimatedCount == nil && c.Dead == nil && c.Deformed == nil && strings.TrimSpace(c.Activity+c.Feeding+c.Findings) == "" {
		return fmt.Errorf("請填寫鏡檢所見或樣本數據")
	}
	if c.SampleCount != nil && *c.SampleCount < 0 {
		return fmt.Errorf("鏡檢樣本尾數不可為負")
	}
	if outOfRange(c.SampleVolumeMl, math.MaxFloat64) || c.SampleVolumeMl != nil && *c.SampleVolumeMl == 0 {
		return fmt.Errorf("取樣水量須大於零")
	}
	if c.EstimatedCount != nil && *c.EstimatedCount < 0 {
		return fmt.Errorf("推估尾數不可為負")
	}
	for _, n := range []*int{c.Dead, c.Deformed} {
		if n != nil && (*n < 0 || c.SampleCount != nil && *n > *c.SampleCount) {
			return fmt.Errorf("死亡或畸形尾數須介於零與樣本數之間")
		}
	}
	if textTooLong(200, c.Activity, c.Feeding) || textTooLong(2000, c.Findings) {
		return fmt.Errorf("活力與攝食各限 200 字，其他所見限 2,000 字")
	}
	if len(c.Stages) > 32 {
		return fmt.Errorf("鏡檢階段最多 32 項")
	}
	stages := make(map[string]bool, len(c.Stages))
	var percent float64
	for _, s := range c.Stages {
		if !checkStagePattern.MatchString(s.Stage) {
			return fmt.Errorf("請填寫發育階段，例如 N5、Z1、PL13")
		}
		if stages[s.Stage] {
			return fmt.Errorf("同一發育階段請勿重複填寫")
		}
		stages[s.Stage] = true
		if outOfRange(s.Percent, 100) {
			return fmt.Errorf("階段比例須介於 0 與 100%%")
		}
		if s.Percent != nil {
			percent += *s.Percent
		}
	}
	// It is valid to record only part of a stage distribution.
	if percent > 100+1e-9 {
		return fmt.Errorf("階段比例合計不可超過 100%%")
	}
	return nil
}

func (j Journal) validate() error {
	if j.Inspection != nil {
		if j.Kind != "operation" {
			return fmt.Errorf("巡檢應登記為作業")
		}
		if _, err := j.Inspection.reading().checklist(); err != nil {
			return err
		}
	}
	switch j.Kind {
	case "monthly", "incident", "operation", "handover":
	default:
		return fmt.Errorf("請選擇池月誌、異常、作業或交班")
	}
	if strings.TrimSpace(j.Text) == "" || textTooLong(20000, j.Text) {
		return fmt.Errorf("請填寫 20,000 字內的記事內容")
	}
	if textTooLong(2000, j.Cause, j.Action, j.Result) {
		return fmt.Errorf("原因、處置及結果各限 2,000 字")
	}
	if outOfRange(j.WaterChangePercent, 100) {
		return fmt.Errorf("換水比例須介於 0 與 100%%")
	}
	return nil
}
