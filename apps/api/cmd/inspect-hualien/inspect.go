package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Decode only the columns needed for the checks. No source row, key, value or
// identifier is retained in the public report.
type export struct {
	Version                         int                        `json:"version"`
	Timezone                        string                     `json:"timezone"`
	Thresholds                      map[string]json.RawMessage `json:"thresholds"`
	Ponds                           json.RawMessage            `json:"ponds"`
	Records                         json.RawMessage            `json:"records"`
	FeedEntries                     json.RawMessage            `json:"feedEntries"`
	FeedMonths                      json.RawMessage            `json:"feedMonths"`
	PondJournals                    json.RawMessage            `json:"pondJournals"`
	FarmJournals                    json.RawMessage            `json:"farmJournals"`
	Snapshot                        json.RawMessage            `json:"snapshot"`
	ID, PondID, ClosedOn, CreatedAt string
	Summary                         struct{ Records, FeedEntries, FeedMonths, PondJournals *int }
}

type pond struct {
	ID, Name, MapSlot, Stage, Lifecycle, Generation  string
	CycleID, CycleStartedOn, ClosedOn, LastArchiveID string
	StockingCount                                    *float64
	FamilyProfile                                    struct {
		Family, EyeTag, StockingDate, StockingStage, Insemination string
		Images                                                    []json.RawMessage
	}
}

type record struct {
	ID, PondID, Time, GrowthMeasuredAt, WaterColor, Stage, Kind, UpdatedAt string
	DateOnly                                                               bool
	Values                                                                 map[string]*float64
	PHRange                                                                *struct{ Min, Max *float64 }
	WaterSource                                                            struct {
		Qualifiers map[string]json.RawMessage
		DateOnly   bool
	}
	Growth   struct{ Weight, Count, Feed *float64 }
	Sampling *struct {
		TotalWeight, SampleCount, Weight *float64
		DateOnly                         bool
	}
}

type entry struct {
	PondID, Date, Event string
	Grams               *float64
}
type feedMonth struct {
	PondID, Code string
	Year, Month  int
}
type journal struct {
	ID, PondID, Date, Month string
	Photos                  []json.RawMessage
}

type bounds struct {
	start, end string
	harvested  bool
}
type checks struct {
	report
	archive  export
	periods  map[string]bounds
	seen     map[[3]string]bool
	slots    map[string]bool
	legacyKG map[[2]string]float64
	fields   map[string]int
}

var (
	errInvalidJSON   = errors.New("請提供一份完整 UTF-8 JSON。請勿傳入 ZIP、Excel 或多份串接的 JSON。")
	errInvalidFormat = errors.New("無法辨識格式。請使用池誌 v1 至 v3 的 JSON 還原檔或單期封存 JSON。")
	errInvalidRows   = errors.New("資料表型別或筆數不符，請重新匯出原始 JSON 並核對版本。")
)

// The legacy UI uses flat state for normal and cloud-history downloads.
// Individual archive downloads wrap exactly one pond in snapshot.
func inspect(data []byte) (report, error) {
	data = bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
	if !utf8.Valid(data) || !json.Valid(data) {
		return report{}, errInvalidJSON
	}
	var state export
	if json.Unmarshal(data, &state) != nil {
		return report{}, errInvalidFormat
	}
	c := checks{
		report:  report{Format: "state", Status: "no-findings", Scope: scope, Findings: []finding{}},
		periods: map[string]bounds{}, seen: map[[3]string]bool{}, slots: map[string]bool{},
		legacyKG: map[[2]string]float64{}, fields: map[string]int{},
	}
	if state.Snapshot != nil {
		if state.Version != 0 || state.Ponds != nil || state.Records != nil {
			return report{}, errInvalidFormat
		}
		c.archive = state
		c.Format = "archive"
		state = export{}
		if json.Unmarshal(c.archive.Snapshot, &state) != nil || state.Snapshot != nil {
			return report{}, errInvalidFormat
		}
	}
	if state.Version < 1 || state.Version > 3 || state.Ponds == nil || state.Records == nil {
		return report{}, errInvalidFormat
	}
	c.Version = state.Version
	if state.Thresholds == nil {
		c.conflict("thresholds", "缺少舊版還原所需的門檻設定")
	} else if state.Version > 1 {
		for _, key := range []string{"adg", "kh", "ph", "salinity", "tan", "nitrite", "vibrio", "temperature", "tbc"} {
			var threshold struct{ Enabled *bool }
			if json.Unmarshal(state.Thresholds[key], &threshold) != nil || threshold.Enabled == nil {
				c.conflict("thresholdEntry", "門檻項目或其啟用欄位缺漏，舊版無法完整還原")
			}
		}
	}
	if state.Timezone != "" && state.Timezone != "Asia/Taipei" {
		c.warn("timezone", "來源時區非台北，日期與班別需核對")
	}
	if state.Version == 3 && (state.FeedEntries == nil || state.FeedMonths == nil) {
		c.conflict("feedTables", "v3 應有日投料及月料號兩份陣列")
	}
	if state.Version < 3 {
		c.warn("legacy", "舊版可能由巡池投餌公斤數衍生日投料，請核對來源")
	}
	if !walk(state.Ponds, 1000, c.pond) || !walk(state.Records, 100000, c.record) ||
		!walk(state.FeedEntries, 200000, c.feed) || !walk(state.FeedMonths, 24000, c.feedMonth) ||
		!walk(state.PondJournals, 50000, c.pondJournal) || !walk(state.FarmJournals, 50000, c.farmJournal) {
		return report{}, errInvalidRows
	}
	if c.Format == "archive" {
		c.checkArchive()
	}
	if c.Counts.Ponds == 0 {
		c.warn("empty", "找不到池別，請確認是否為空白環境的匯出")
	}
	if c.Counts.ImageReferences > 0 {
		c.warn("images", "僅含照片參照，需另核對物件檔與存取權")
	}
	c.coverage()
	slices.SortFunc(c.Findings, func(a, b finding) int {
		if a.Level != b.Level {
			return strings.Compare(a.Level, b.Level)
		}
		return strings.Compare(a.Code, b.Code)
	})
	return c.report, nil
}

// A missing optional array is distinct from an explicitly malformed array.
// Stream the rows so a small file with many empty objects cannot cause a large
// preallocation of full record structures.
func walk[T any](raw json.RawMessage, limit int, visit func(T)) bool {
	if raw == nil {
		return true
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return false
	}
	for decoder.More() {
		var row *T
		limit--
		if limit < 0 || decoder.Decode(&row) != nil || row == nil {
			return false
		}
		visit(*row)
	}
	return true // the entire document has already passed json.Valid
}

func (c *checks) warn(code, msg string)     { c.issue("warning", code, msg) }
func (c *checks) conflict(code, msg string) { c.issue("conflict", code, msg) }
func (c *checks) issue(level, code, msg string) {
	if level == "conflict" {
		c.Status = "conflict"
	} else if c.Status != "conflict" {
		c.Status = "review"
	}
	for index, item := range c.Findings {
		if item.Code == code {
			c.Findings[index].Count++
			return
		}
	}
	c.Findings = append(c.Findings, finding{code, level, 1, msg})
}

func (c *checks) duplicate(table, id, day string) bool {
	key := [3]string{table, id, day}
	if c.seen[key] {
		return true
	}
	c.seen[key] = true
	return false
}

func (c *checks) cover(name string, ok bool) {
	if ok {
		c.fields[name]++
	}
}
func (c *checks) coverage() {
	n := c.Counts
	add := func(name, label string, total int) {
		c.Coverage = append(c.Coverage, field{name, label, c.fields[name], total})
	}
	add("location", "可辨識實體池", n.Ponds)
	add("cycleId", "池期編號", n.Ponds)
	add("batch", "家系或舊批次名稱", n.Ponds)
	add("family", "家系", n.Ponds)
	add("eyeTag", "母蝦眼標", n.Ponds)
	add("insemination", "授精方式", n.Ponds)
	add("stockingStage", "放苗階段", n.Ponds)
	add("stockingDate", "有效放苗日", n.Ponds)
	add("cycleStartedOn", "有效開養日", n.Ponds)
	add("stockingCount", "有效放養尾數", n.Ponds)
	add("pondId", "巡池可對回舊池", n.Records)
	add("time", "巡池時間格式有效", n.Records)
	add("dateOnly", "僅有日期精度", n.Records)
	add("water", "含水質或水色", n.Records)
	add("growth", "含生長資料", n.Records)
	add("sampling", "可從原始重量及樣本數回算均重", n.Records)
	add("grams", "有效實投克數", n.FeedEntries)
	add("feedCode", "月料號", n.FeedMonths)
}

var (
	twelve = regexp.MustCompile(`^(?:12)?([A-F])-?([12])$`)
	other  = regexp.MustCompile(`^(2-[12]|6-[1-6])$`)
)

// Only recognize the names and common aliases on the Hualien map. No fuzzy
// matching is used, particularly for ambiguous partial names and reservoirs.
func pondCode(raw string) string {
	name := strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return -1
		case strings.ContainsRune("‐‑–—－", r):
			return '-'
		case r >= '！' && r <= '～':
			r -= 0xfee0
		}
		return unicode.ToUpper(r)
	}, raw)
	name = strings.TrimSuffix(name, "池")
	if m := twelve.FindStringSubmatch(name); m != nil {
		return "12" + m[1] + "-" + m[2]
	}
	if other.MatchString(name) {
		return name
	}
	return ""
}

func present(s string) bool { return strings.TrimSpace(s) != "" }
func validDate(s string) bool {
	d, err := time.Parse(time.DateOnly, s)
	return err == nil && d.Year() >= 1900 && d.Year() <= 2200
}
func validTime(s string) bool {
	if len(s) != 16 {
		return false
	}
	_, err := time.Parse("2006-01-02T15:04", s)
	return err == nil
}
func whole(v *float64) bool {
	return v != nil && *v >= 0 && *v <= 9007199254740991 && math.Trunc(*v) == *v
}

func (c *checks) pond(p pond) {
	c.Counts.Ponds++
	f := p.FamilyProfile
	c.Counts.ImageReferences += len(f.Images)
	archived := p.Lifecycle == "harvested"
	if !present(p.ID) || c.duplicate("pond", p.ID, "") {
		c.conflict("pondId", "池別編號缺漏或重複")
	}
	if !present(p.Name) || c.duplicate("name", strings.TrimSpace(p.Name), "") {
		c.conflict("pondName", "池名缺漏或重複")
	}
	if !present(p.Stage) {
		c.conflict("pondStage", "池別缺少蝦隻階段")
	}
	if p.Lifecycle != "" && !archived && p.Lifecycle != "active" && p.Lifecycle != "holding" {
		c.conflict("lifecycle", "未知的池期狀態")
	}
	code, slot := pondCode(p.Name), pondCode(p.MapSlot)
	if code == "" {
		c.warn("unknownPond", "舊池名不在花蓮 20 個養殖池別與已知別名內")
	}
	if p.MapSlot != "" && slot == "" {
		c.warn("unknownSlot", "舊圖位未辨識，請排除蓄水池")
	}
	if code != "" && slot != "" && code != slot {
		c.conflict("slotMismatch", "池名與平面圖位置不一致")
	}
	if code == "" {
		code = slot
	}
	c.cover("location", code != "")
	if code != "" {
		if c.slots[code] && !archived {
			c.conflict("slotCollision", "多筆未清池批次指向同一實體池")
		}
		if !archived {
			c.slots[code] = true
		}
	}
	if !present(p.CycleID) {
		c.warn("missingCycle", "未提供池期編號，需用紀錄核對實際期別")
	} else if c.duplicate("cycle", p.CycleID, "") {
		c.conflict("cycleId", "池期編號重複")
	}
	batch := present(f.Family) || present(p.Generation)
	if !batch {
		c.warn("missingBatch", "家系與舊批次名稱均缺漏，不可推定血緣")
	}
	c.cover("cycleId", present(p.CycleID))
	c.cover("batch", batch)
	c.cover("family", present(f.Family))
	c.cover("eyeTag", present(f.EyeTag))
	c.cover("stockingStage", present(f.StockingStage))
	c.cover("insemination", present(f.Insemination))
	c.cover("stockingCount", whole(p.StockingCount))
	if p.StockingCount != nil && !whole(p.StockingCount) {
		c.conflict("stockingCount", "放養尾數須為非負整數")
	}
	start, stock := p.CycleStartedOn, f.StockingDate
	c.cover("cycleStartedOn", validDate(start))
	c.cover("stockingDate", validDate(stock))
	if start == "" && stock == "" {
		c.warn("missingStart", "開養日與放苗日均缺漏，無法核對本期範圍")
	}
	if start != "" && !validDate(start) || stock != "" && !validDate(stock) {
		c.conflict("startDate", "開養日或放苗日格式無效")
	}
	if validDate(start) && validDate(stock) && start != stock {
		c.warn("differentStart", "開養日與放苗日不同，需核對移池或日期更正")
	}
	if !validDate(start) {
		start = ""
	}
	if validDate(stock) {
		start = max(start, stock)
	}
	end := c.archive.ClosedOn
	if archived {
		end = p.ClosedOn
		if !validDate(end) || !present(p.LastArchiveID) {
			c.conflict("missingArchive", "已清池但缺少有效清池日或封存連結")
		}
	}
	if validDate(end) && end < start {
		c.conflict("dateOrder", "清池日早於開養日或放苗日")
	}
	if present(p.ID) {
		c.periods[p.ID] = bounds{start, end, archived}
	}
}

func (c *checks) period(id, date string) bool {
	p, ok := c.periods[id]
	if !ok {
		c.conflict("unknownReference", "紀錄參照不存在的池別")
		return false
	}
	if p.harvested {
		c.conflict("closedRecords", "已清池項目仍有現期紀錄")
	}
	if date != "" {
		start, end := p.start, p.end
		if len(date) == 7 {
			start = shortMonth(start)
			end = shortMonth(end)
		}
		if date < start || end != "" && date > end {
			c.conflict("outsideCycle", "紀錄日期超出可辨識的池期")
		}
	}
	return true
}

func shortMonth(s string) string {
	if validDate(s) {
		return s[:7]
	}
	return ""
}

func (c *checks) record(r record) {
	c.Counts.Records++
	if !present(r.ID) || c.duplicate("record", r.ID, "") {
		c.conflict("recordId", "巡池紀錄編號缺漏或重複")
	}
	if !present(r.Stage) || r.Values == nil || !present(r.UpdatedAt) {
		c.conflict("recordMetadata", "巡池紀錄缺少階段、量測欄或更新時間")
	}
	switch r.Kind {
	case "", "routine", "retest", "observation", "monthly":
	default:
		c.conflict("recordKind", "巡池紀錄類型無法辨識")
	}
	day := ""
	if validTime(r.Time) {
		day = r.Time[:10]
	} else {
		c.conflict("recordDate", "巡池時間缺漏或非有效的台北年月日時分")
	}
	c.cover("time", day != "")
	c.cover("pondId", c.period(r.PondID, day))
	c.cover("dateOnly", r.DateOnly || r.WaterSource.DateOnly || r.Sampling != nil && r.Sampling.DateOnly)
	if r.GrowthMeasuredAt != "" {
		if !validTime(r.GrowthMeasuredAt) {
			c.conflict("samplingDate", "原採樣日期無效")
		} else if r.GrowthMeasuredAt[:10] != day {
			c.warn("measurementDate", "原採樣日與巡池日不同，需核對量測時間")
		}
	}
	water := present(r.WaterColor) || r.PHRange != nil || len(r.WaterSource.Qualifiers) > 0
	for _, key := range []string{"kh", "ph", "salinity", "tan", "nitrite", "vibrio", "temperature", "tbc"} {
		if v := r.Values[key]; v != nil {
			water = true
			if *v == 0 {
				c.Counts.WaterZeros++
			}
			if *v < 0 || key == "ph" && *v > 14 || key == "temperature" && *v > 60 {
				c.conflict("waterValue", "水質欄位超出舊版允許範圍")
			}
		}
	}
	if ph := r.PHRange; ph != nil {
		if r.Values["ph"] != nil || ph.Min == nil || ph.Max == nil || *ph.Min < 0 || *ph.Max > 14 || *ph.Min > *ph.Max {
			c.conflict("phRange", "pH 區間無效或同時填入單值")
		}
	}
	if len(r.WaterSource.Qualifiers) > 0 {
		c.warn("qualifiers", "水質含原表限定符，需保留檢出限等原文")
	}
	c.cover("water", water)
	g, s := r.Growth, r.Sampling
	growth := g.Weight != nil || g.Count != nil || s != nil || r.Values["adg"] != nil
	c.cover("growth", growth)
	if growth && day != "" && c.duplicate("growth", r.PondID, day) {
		c.warn("repeatGrowth", "同一池同日有多筆生長紀錄，需核對是否重複採樣")
	}
	full := s != nil && s.TotalWeight != nil && *s.TotalWeight >= 0 && whole(s.SampleCount) && *s.SampleCount > 0
	c.cover("sampling", full)
	if g.Count != nil && !whole(g.Count) || g.Weight != nil && *g.Weight < 0 {
		c.conflict("growthValue", "均重或推估尾數無效")
	}
	if full {
		mean := *s.TotalWeight / *s.SampleCount
		for _, v := range []*float64{g.Weight, s.Weight} {
			if v != nil && math.Abs(*v-mean) > 1e-9*max(1.0, mean) {
				c.conflict("weightMismatch", "均重與樣本總重除以樣本數不符")
				break
			}
		}
	} else if g.Weight != nil || s != nil && (s.TotalWeight != nil || s.SampleCount != nil) {
		c.warn("missingSample", "僅有均重或缺少有效原始秤重，無法回算")
	}
	if g.Feed != nil {
		c.Counts.LegacyFeed++
		if *g.Feed < 0 {
			c.conflict("legacyFeedValue", "舊巡池投餌量為負數")
		}
		if day != "" {
			c.legacyKG[[2]string{r.PondID, day}] = *g.Feed
		}
	}
}

func (c *checks) feed(e entry) {
	c.Counts.FeedEntries++
	date := e.Date
	if !validDate(date) {
		c.conflict("feedDate", "投料日期缺漏或無效")
		date = ""
	} else if c.duplicate("feed", e.PondID, date) {
		c.conflict("duplicateFeed", "同池同日有重複的日投料")
	}
	c.period(e.PondID, date)
	switch e.Event {
	case "", "none", "stocking", "harvest", "stopped", "other":
	default:
		c.conflict("feedEvent", "日投料事件類型無法辨識")
	}
	if e.Grams != nil {
		c.cover("grams", *e.Grams >= 0)
		if *e.Grams == 0 {
			c.Counts.FeedZeros++
		}
		if *e.Grams < 0 || e.Event == "stopped" && *e.Grams > 0 {
			c.conflict("feedValue", "投料為負或停餌仍有正投料量")
		}
		if kg, ok := c.legacyKG[[2]string{e.PondID, date}]; ok {
			if math.Abs(kg*1000-*e.Grams) > 1e-6 {
				c.conflict("feedMismatch", "同池同日的舊巡池公斤數與日投料公克數不一致")
			} else {
				c.warn("feedOverlap", "巡池與日投料同時有值，勿重複加總")
			}
		}
	}
	if e.Event == "harvest" {
		c.warn("harvest", "投料表有收成標記，需另分辨間捕與清池")
	}
}
func (c *checks) feedMonth(e feedMonth) {
	c.Counts.FeedMonths++
	c.cover("feedCode", present(e.Code))
	month := fmt.Sprintf("%04d-%02d", e.Year, e.Month)
	c.month(e.PondID, month, "feedMonth")
	if strings.ContainsAny(e.Code, "+＋") {
		c.warn("blend", "月碼含混料，實際比例需另查")
	}
}

func (c *checks) month(pond, month, kind string) {
	if !validDate(month + "-01") {
		c.conflict("month", "月份缺漏或無效")
		month = ""
	} else if c.duplicate(kind, pond, month) {
		c.conflict("duplicateMonth", "同池同月有重複的月誌或月料號")
	}
	c.period(pond, month)
}
func (c *checks) pondJournal(j journal) {
	c.Counts.PondJournals++
	c.Counts.ImageReferences += len(j.Photos)
	c.month(j.PondID, j.Month, "pondJournal")
}
func (c *checks) farmJournal(j journal) {
	c.Counts.FarmJournals++
	c.Counts.ImageReferences += len(j.Photos)
	if !present(j.ID) || c.duplicate("farmJournal", j.ID, "") {
		c.conflict("farmJournalId", "場務記事編號缺漏或重複")
	}
	if j.Date == "" && validDate(j.Month+"-01") {
		c.warn("monthOnly", "場務記事只知道月份，不可補成特定日期")
	} else if !validDate(j.Date) {
		c.conflict("farmDate", "場務記事日期缺漏或無效")
	}
}
func (c *checks) checkArchive() {
	a, n := c.archive, c.Counts
	if _, ok := c.periods[a.PondID]; !ok || !present(a.ID) || n.Ponds != 1 {
		c.conflict("archivePond", "封存缺少編號或未能對回唯一池別")
	}
	created, err := time.Parse(time.RFC3339, a.CreatedAt)
	if !validDate(a.ClosedOn) || err != nil {
		c.conflict("archiveDates", "缺少有效的實際清池日或封存建立時間")
	} else if a.ClosedOn > created.In(time.FixedZone("Taipei", 8*3600)).Format(time.DateOnly) {
		c.conflict("archiveOrder", "實際清池日比封存建立日還晚")
	}
	s := a.Summary
	for _, pair := range []struct {
		value *int
		count int
	}{{s.Records, n.Records}, {s.FeedEntries, n.FeedEntries}, {s.FeedMonths, n.FeedMonths}, {s.PondJournals, n.PondJournals}} {
		if pair.value != nil && *pair.value != pair.count {
			c.conflict("archiveSummary", "封存摘要筆數與快照不一致")
		}
	}
}
