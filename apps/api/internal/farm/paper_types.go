package farm

// PaperIssue fixes the printed row order. The store resolves every target
// to the active cycle and, for individual weigh-ins, the immutable animal ID.
type PaperIssue struct {
	ID       string        `json:"id" format:"uuid" doc:"每張紙單的固定識別碼，補印沿用原單"`
	Site     string        `json:"site" enum:"annan,hualien"`
	Date     string        `json:"date" format:"date" doc:"台北作業日"`
	Kind     string        `json:"kind" enum:"water,feed,weigh,checklist"`
	FeedCode string        `json:"feedCode,omitempty" maxLength:"80" doc:"投餵紙單整頁使用同一料號，單位 g"`
	Meal     int           `json:"meal,omitempty" minimum:"1" doc:"安南逐餐投餵的餐次，從 1 開始"`
	Rows     []PaperTarget `json:"rows" minItems:"1" maxItems:"16" nullable:"false"`
}

type PaperTarget struct {
	Pond string `json:"pond" minLength:"1" maxLength:"24"`
	Tag  string `json:"tag,omitempty" maxLength:"48" doc:"安南個體秤重必填眼標"`
}

type PaperSubmit struct {
	At        string         `json:"at" format:"date-time" doc:"同張單共用的現場觀測時間，分次回填請沿用首次時間"`
	Confirmed bool           `json:"confirmed" doc:"核對紙單與讀值後才可入帳"`
	Rows      []PaperReading `json:"rows" minItems:"1" maxItems:"16" nullable:"false"`
}

// An absent measurement stays unknown. Neither a zero nor a tick is inferred.
type PaperReading struct {
	Index       int      `json:"index" minimum:"0" maximum:"15" doc:"從 0 開始的紙單列索引"`
	Version     int      `json:"version" minimum:"0" doc:"本次核對時的池位版本，同池多眼標填同一版"`
	Temperature *float64 `json:"temperature,omitempty" minimum:"0" maximum:"60" doc:"水溫 °C"`
	PH          *float64 `json:"ph,omitempty" minimum:"0" maximum:"14"`
	Oxygen      *float64 `json:"oxygen,omitempty" minimum:"0" doc:"溶氧 mg/L"`
	Salinity    *float64 `json:"salinity,omitempty" minimum:"0" doc:"鹽度 ppt"`
	OfferedG    *float64 `json:"offeredG,omitempty" minimum:"0" doc:"實投量 g"`
	Stopped     *bool    `json:"stopped,omitempty" doc:"明確停餌"`
	WeightG     *float64 `json:"weightG,omitempty" exclusiveMinimum:"0" doc:"眼標個體體重 g"`
	Count       *int     `json:"count,omitempty" minimum:"0" maximum:"1000000000" doc:"現場觀察總隻數"`
	FemaleCount *int     `json:"femaleCount,omitempty" minimum:"0" maximum:"1000000000" doc:"現場觀察母蝦隻數"`
	MaleCount   *int     `json:"maleCount,omitempty" minimum:"0" maximum:"1000000000" doc:"現場觀察公蝦隻數"`
	Molts       *int     `json:"molts,omitempty" minimum:"0" maximum:"1000000000" doc:"脫殼數"`
	Deaths      *int     `json:"deaths,omitempty" minimum:"0" maximum:"1000000000" doc:"觀察死亡數，不扣除庫存"`
	ResidualM   string   `json:"residualM,omitempty" enum:"yes,no" doc:"M 有無殘餌，未確認則省略"`
	ResidualK   string   `json:"residualK,omitempty" enum:"yes,no" doc:"K 有無殘餌，未確認則省略"`
	Note        string   `json:"note,omitempty" maxLength:"1000" doc:"可保留待查的紙本原始符號"`
}

type PaperForm struct {
	ID       string     `json:"id" format:"uuid"`
	Site     string     `json:"site" enum:"annan,hualien"`
	Date     string     `json:"date" format:"date"`
	Kind     string     `json:"kind" enum:"water,feed,weigh,checklist"`
	FeedCode string     `json:"feedCode,omitempty"`
	Meal     int        `json:"meal,omitempty"`
	IssuedAt string     `json:"issuedAt" format:"date-time"`
	IssuedBy string     `json:"issuedBy"`
	At       string     `json:"at,omitempty" format:"date-time" doc:"首次入帳後鎖定的觀測時間"`
	Rows     []PaperRow `json:"rows" nullable:"false"`
}

type PaperRow struct {
	Pond      string        `json:"pond"`
	CycleID   string        `json:"cycleId"`
	Tag       string        `json:"tag,omitempty"`
	AnimalID  string        `json:"animalId,omitempty"`
	BatchID   string        `json:"batchId,omitempty"`
	EntryID   string        `json:"entryId,omitempty" doc:"此列原始入帳紀錄"`
	EnteredAt string        `json:"enteredAt,omitempty" format:"date-time"`
	EnteredBy string        `json:"enteredBy,omitempty"`
	Reading   *PaperReading `json:"reading,omitempty"`
}

type PaperList struct {
	Items []PaperForm `json:"items" nullable:"false" doc:"最近開立的 30 份紙單"`
}
