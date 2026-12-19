package farm

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

// BroodCommand records a single action. The source pond, group and effective
// time belong to the enclosing Change, not to the client-supplied eye tag.
type BroodCommand struct {
	Action            string            `json:"action" enum:"tag,move,observe,visit,spawn,recordEggs,return,hatch,end,distribute,retire"`
	Tag               string            `json:"tag,omitempty" maxLength:"48" doc:"在場眼標，指定產卵紀錄後可省略"`
	Sex               string            `json:"sex,omitempty" enum:"F,M" doc:"上眼標時填 F 母或 M 公"`
	To                string            `json:"to,omitempty" maxLength:"32" doc:"移缸或移出待產的目的缸。回缸時由往返紀錄決定"`
	ToVersion         *int              `json:"toVersion,omitempty" minimum:"0" doc:"所選移入缸版本，避免覆寫同時發生的異動"`
	WeightG           *float64          `json:"weightG,omitempty" exclusiveMinimum:"0" doc:"個體體重 g"`
	OvaryStage        *float64          `json:"ovaryStage,omitempty" minimum:"0" doc:"母蝦卵巢實測階段，0 與未量測分開"`
	StageNotMeasured  string            `json:"stageNotMeasured,omitempty" maxLength:"240" doc:"本次未測卵巢階段的原因，與實測值擇一"`
	ShellStatus       string            `json:"shellStatus,omitempty" enum:"changed,pending,unmarked" doc:"本次殼標紀錄，補貼或更換、待核對、尚未貼標"`
	ShellPrevious     string            `json:"shellPrevious,omitempty" maxLength:"48" doc:"原殼標，僅記錄已知內容"`
	ShellCurrent      string            `json:"shellCurrent,omitempty" maxLength:"48" doc:"本次殼標，不變更眼標或個體身分"`
	ShellNote         string            `json:"shellNote,omitempty" maxLength:"500" doc:"殼標變更或待核說明"`
	Eggs              *int              `json:"eggs,omitempty" minimum:"0" maximum:"1000000000" doc:"產卵數，未計數可省略"`
	FertilityPct      *float64          `json:"fertilityPct,omitempty" minimum:"0" maximum:"100" doc:"受精率 %，未量測可省略"`
	Method            string            `json:"method,omitempty" maxLength:"64" doc:"交配方式"`
	Father            string            `json:"father,omitempty" maxLength:"48" doc:"已知父系或公蝦眼標"`
	SpawnID           string            `json:"spawnId,omitempty" maxLength:"96" doc:"補登卵況、孵化、結束、分苗指定該次產卵"`
	N2                int               `json:"n2,omitempty" minimum:"1" maximum:"1000000000" doc:"確認孵化的 N2 估計尾數"`
	TemporaryLocation string            `json:"temporaryLocation,omitempty" maxLength:"120" doc:"N2 暫置位置，僅作交接參考"`
	NurseryPrep       string            `json:"nurseryPrep,omitempty" maxLength:"500" doc:"育苗缸準備情形，不預占池缸"`
	Handover          string            `json:"handover,omitempty" maxLength:"500" doc:"孵化交班事項"`
	N5                int               `json:"n5,omitempty" minimum:"1" maximum:"1000000000" doc:"此次分配的 N5 總尾數"`
	Family            string            `json:"family,omitempty" maxLength:"60" doc:"子代家系"`
	Generation        string            `json:"generation,omitempty" maxLength:"32" doc:"子代代數，雜交時由人員核對"`
	Name              string            `json:"name,omitempty" maxLength:"96" doc:"子代批次名，預設以母蝦眼標和產卵日組成"`
	Allocations       []BroodAllocation `json:"allocations,omitempty" nullable:"false" maxItems:"10" doc:"同批分配各育苗缸，合計需等於 N5"`
	Reason            string            `json:"reason,omitempty" maxLength:"500" doc:"結束產苗或移除個體的原因"`
	Note              string            `json:"note,omitempty" maxLength:"2000"`
}

type BroodAllocation struct {
	Pond    string `json:"pond" minLength:"1" maxLength:"32"`
	Count   int    `json:"count" minimum:"1" maximum:"1000000000"`
	Version *int   `json:"version,omitempty" minimum:"0" doc:"所選育苗缸版本"`
}

func (cmd BroodCommand) followsSpawn() bool {
	switch cmd.Action {
	case "recordEggs", "hatch", "end", "distribute":
		return true
	}
	return false
}

// An inactive bucket blocks work on the current cycle. A spawn from an
// archived cycle can still be followed without reactivating that bucket.
func (cmd BroodCommand) checkInactiveBucket(tx *sql.Tx, pond string) error {
	if cmd.followsSpawn() {
		var archived bool
		err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM brood_spawns s
			JOIN events e ON e.id=s.id JOIN cycles c ON c.id=e.cycle_id
			WHERE s.id=? AND c.site='annan' AND c.pond=? AND c.closed_at IS NOT NULL)`, cmd.SpawnID, pond).Scan(&archived)
		if err != nil || archived {
			return err
		}
	}
	return errors.New("此池不適用個體作業")
}

// ApplyBrood shares the caller's transaction with inventory, version checks
// and the event ledger. Any error must roll back the entire change.
func ApplyBrood(tx *sql.Tx, cmd BroodCommand, ctx *Change) (string, error) {
	if ctx == nil || ctx.Site != "annan" || ctx.Pond == "" {
		return "", errors.New("請選擇安南的池缸")
	}
	if ctx.ID == "" || len(ctx.At) < 10 {
		return "", errors.New("缺少事件編號或發生時間")
	}
	if err := cmd.prepare(); err != nil {
		return "", err
	}
	if cmd.followsSpawn() {
		return updateSpawn(tx, cmd, ctx)
	}
	if cmd.Action == "tag" {
		return tagAnimal(tx, cmd, ctx)
	}
	return updateAnimal(tx, cmd, ctx)
}

func (cmd *BroodCommand) trimNotes() {
	cmd.StageNotMeasured = strings.TrimSpace(cmd.StageNotMeasured)
	cmd.ShellPrevious = strings.TrimSpace(cmd.ShellPrevious)
	cmd.ShellCurrent = strings.TrimSpace(cmd.ShellCurrent)
	cmd.ShellNote = strings.TrimSpace(cmd.ShellNote)
	cmd.TemporaryLocation = strings.TrimSpace(cmd.TemporaryLocation)
	cmd.NurseryPrep = strings.TrimSpace(cmd.NurseryPrep)
	cmd.Handover = strings.TrimSpace(cmd.Handover)
}

func (cmd BroodCommand) hasShellRecord() bool {
	return cmd.ShellStatus != "" || cmd.ShellPrevious != "" || cmd.ShellCurrent != "" || cmd.ShellNote != ""
}

func (cmd *BroodCommand) prepare() error {
	cmd.trimNotes()
	cmd.Tag = strings.ToUpper(strings.TrimSpace(cmd.Tag))
	cmd.To = strings.ToUpper(strings.TrimSpace(cmd.To))
	cmd.Family = strings.TrimSpace(cmd.Family)
	cmd.Generation = strings.TrimSpace(cmd.Generation)
	cmd.Name = strings.TrimSpace(cmd.Name)
	cmd.Father = strings.TrimSpace(cmd.Father)
	cmd.Method = strings.TrimSpace(cmd.Method)
	cmd.Reason = strings.TrimSpace(cmd.Reason)
	cmd.Note = strings.TrimSpace(cmd.Note)
	for _, field := range []struct {
		text string
		max  int
	}{
		{cmd.Tag, 48}, {cmd.To, 32}, {cmd.Family, 60}, {cmd.Generation, 32}, {cmd.Name, 96},
		{cmd.Father, 48}, {cmd.Method, 64}, {cmd.SpawnID, 96}, {cmd.Reason, 500}, {cmd.Note, 2000},
		{cmd.StageNotMeasured, 240}, {cmd.ShellPrevious, 48}, {cmd.ShellCurrent, 48}, {cmd.ShellNote, 500},
		{cmd.TemporaryLocation, 120}, {cmd.NurseryPrep, 500}, {cmd.Handover, 500},
	} {
		if utf8.RuneCountInString(field.text) > field.max {
			return fmt.Errorf("內容太長，請限制在 %d 字內", field.max)
		}
	}
	switch cmd.Action {
	case "recordEggs", "hatch", "end", "distribute":
		if cmd.SpawnID == "" {
			return errors.New("請先選擇這次的產卵紀錄")
		}
	case "tag", "move", "observe", "visit", "spawn", "return", "retire":
		if cmd.Tag == "" {
			return errors.New("請填寫眼標")
		}
	default:
		return errors.New("請選擇有效的種蝦作業")
	}
	if (cmd.Action == "end" || cmd.Action == "retire") && cmd.Reason == "" {
		return errors.New("請填寫結束或移除原因")
	}
	if cmd.Action != "hatch" && (cmd.TemporaryLocation != "" || cmd.NurseryPrep != "" || cmd.Handover != "") {
		return errors.New("暫置、備缸與交班請在確認孵化時登記")
	}
	if cmd.Action != "observe" && (cmd.StageNotMeasured != "" || cmd.hasShellRecord()) {
		return errors.New("未測原因及殼標資料請在個體觀測登記")
	}
	switch cmd.ShellStatus {
	case "", "changed", "pending", "unmarked":
	default:
		return errors.New("請核對殼標狀況")
	}
	if cmd.StageNotMeasured != "" && cmd.OvaryStage != nil {
		return errors.New("卵巢階段實測值與未測原因請擇一登記")
	}
	if cmd.Action == "observe" && cmd.WeightG == nil && cmd.OvaryStage == nil && cmd.StageNotMeasured == "" && !cmd.hasShellRecord() {
		return errors.New("請登記觀測值、未測原因或殼標資料")
	}
	if v := cmd.WeightG; v != nil && (math.IsNaN(*v) || math.IsInf(*v, 0) || *v <= 0) {
		return errors.New("個體體重須大於零")
	}
	if v := cmd.OvaryStage; v != nil && (math.IsNaN(*v) || math.IsInf(*v, 0) || *v < 0) {
		return errors.New("請填寫有效的卵巢階段")
	}
	if cmd.Action != "spawn" && (cmd.Method != "" || cmd.Father != "") {
		return errors.New("交配資料請記在產卵事件")
	}
	if cmd.Action != "spawn" && cmd.Action != "recordEggs" && (cmd.Eggs != nil || cmd.FertilityPct != nil) {
		return errors.New("卵數、受精率請記在產卵或補登卵況")
	}
	if cmd.Action == "recordEggs" && cmd.Eggs == nil && cmd.FertilityPct == nil {
		return errors.New("請填寫卵數或受精率")
	}
	if cmd.Eggs != nil && (*cmd.Eggs < 0 || *cmd.Eggs > 1e9) {
		return errors.New("請核對卵數")
	}
	if pct := cmd.FertilityPct; pct != nil && (math.IsNaN(*pct) || *pct < 0 || *pct > 100) {
		return errors.New("受精率須介於 0 到 100%")
	}
	if cmd.Action != "hatch" && cmd.N2 != 0 {
		return errors.New("N2 數量請在確認孵化時記錄")
	}
	if cmd.Action != "distribute" && (cmd.N5 != 0 || len(cmd.Allocations) > 0 || cmd.Family != "" || cmd.Name != "" || cmd.Generation != "") {
		return errors.New("子代家系、代數、批次和分缸數量請在分苗時記錄")
	}
	return nil
}

func tagAnimal(tx *sql.Tx, cmd BroodCommand, c *Change) (string, error) {
	if cmd.Sex != "F" && cmd.Sex != "M" {
		return "", errors.New("請選擇母蝦或公蝦")
	}
	if c.Sex == "female" && cmd.Sex != "F" || c.Sex == "male" && cmd.Sex != "M" {
		return "", errors.New("眼標性別與來源群體不符")
	}
	if cmd.Sex == "M" && cmd.OvaryStage != nil {
		return "", errors.New("公蝦不能登記卵巢階段")
	}
	if strings.HasPrefix(c.Pond, "SP") {
		return "", errors.New("請在來源缸上眼標，再移入產卵桶")
	}
	var inUse bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM brood_animals WHERE tag=? AND (retired_at IS NULL OR retired_at>?))", cmd.Tag, c.At).Scan(&inUse); err != nil {
		return "", err
	}
	if inUse {
		return "", fmt.Errorf("眼標 %s 在該期間已有個體", cmd.Tag)
	}
	if err := c.Tag(tx, c.Pond, c.BatchID, 1); err != nil {
		return "", err
	}
	if err := c.TouchBrood(tx, c.Pond, 0); err != nil {
		return "", err
	}
	if _, err := tx.Exec(`INSERT INTO brood_animals(id,tag,sex,batch_id,pond,tagged_at,updated_at) VALUES(?,?,?,?,?,?,?)`,
		c.ID, cmd.Tag, cmd.Sex, c.BatchID, c.Pond, c.At, c.At); err != nil {
		return "", err
	}
	if err := recordBroodMove(tx, c, c.ID, "", c.Pond); err != nil {
		return "", err
	}
	if err := recordBroodReading(tx, c, cmd, c.ID, c.Pond); err != nil {
		return "", err
	}
	sex := "母蝦"
	if cmd.Sex == "M" {
		sex = "公蝦"
	}
	return fmt.Sprintf("%s %s 上眼標 %s，群體轉個體 1 尾", c.Pond, sex, cmd.Tag), nil
}

type presentAnimal struct {
	id, pond, batch, sex, updated, visit, from, spawn string
}

func updateAnimal(tx *sql.Tx, cmd BroodCommand, c *Change) (string, error) {
	var a presentAnimal
	err := tx.QueryRow(`
		SELECT a.id, a.pond, a.batch_id, a.sex, a.updated_at, coalesce(v.id,''), coalesce(v.from_pond,''), coalesce(s.id,'')
		  FROM brood_animals a LEFT JOIN brood_visits v ON a.id=v.animal_id AND v.returned_at IS NULL AND v.retired_at IS NULL
		  LEFT JOIN brood_spawns s ON s.visit_id=v.id WHERE a.tag=? AND a.retired_at IS NULL`, cmd.Tag).
		Scan(&a.id, &a.pond, &a.batch, &a.sex, &a.updated, &a.visit, &a.from, &a.spawn)
	if errors.Is(err, sql.ErrNoRows) {
		return "", fmt.Errorf("找不到眼標 %s 的在場個體", cmd.Tag)
	}
	if err != nil {
		return "", err
	}
	if a.pond != c.Pond || (c.BatchID != "" && a.batch != c.BatchID) {
		return "", fmt.Errorf("眼標 %s 目前在 %s，請核對來源缸與批次", cmd.Tag, a.pond)
	}
	if c.At < a.updated {
		return "", errors.New("這隻種蝦已有較晚的紀錄，請核對發生順序")
	}
	if (cmd.OvaryStage != nil || cmd.StageNotMeasured != "") && a.sex != "F" {
		return "", errors.New("公蝦不能登記卵巢階段")
	}
	c.BatchID = a.batch
	target, delta, summary, err := a.apply(tx, cmd, c)
	if err != nil {
		return "", err
	}
	if err := c.TouchBrood(tx, c.Pond, delta); err != nil {
		return "", err
	}
	if target != c.Pond {
		if err := checkBroodDestination(tx, c, target, cmd.ToVersion); err != nil {
			return "", err
		}
		if err := c.TouchBrood(tx, target, 1); err != nil {
			return "", err
		}
	}
	if cmd.Action == "move" {
		if err := recordBroodMove(tx, c, a.id, c.Pond, target); err != nil {
			return "", err
		}
	}
	if cmd.Action == "retire" {
		_, err = tx.Exec("UPDATE brood_animals SET updated_at=?,retired_at=?,reason=? WHERE id=?", c.At, c.At, cmd.Reason, a.id)
	} else {
		_, err = tx.Exec("UPDATE brood_animals SET pond=?,updated_at=? WHERE id=?", target, c.At, a.id)
	}
	if err != nil {
		return "", err
	}
	if err := recordBroodReading(tx, c, cmd, a.id, target); err != nil {
		return "", err
	}
	return summary, nil
}

func (a presentAnimal) apply(tx *sql.Tx, cmd BroodCommand, c *Change) (string, int, string, error) {
	switch cmd.Action {
	case "observe":
		var parts []string
		if cmd.WeightG != nil {
			parts = append(parts, fmt.Sprintf("體重 %g g", *cmd.WeightG))
		}
		if cmd.OvaryStage != nil {
			parts = append(parts, fmt.Sprintf("卵巢階段 %g", *cmd.OvaryStage))
		}
		if cmd.StageNotMeasured != "" {
			parts = append(parts, "本次未測卵巢階段")
		}
		if cmd.hasShellRecord() {
			parts = append(parts, "殼標紀錄")
		}
		return c.Pond, 0, fmt.Sprintf("%s 眼標 %s %s", c.Pond, cmd.Tag, strings.Join(parts, "，")), nil
	case "move":
		if a.visit != "" || !strings.HasPrefix(cmd.To, "M") || cmd.To == c.Pond {
			return "", 0, "", errors.New("請選擇另一座肥育或催熟缸，待產中的母蝦請先回原缸")
		}
		return cmd.To, -1, fmt.Sprintf("眼標 %s 從 %s 移至 %s", cmd.Tag, c.Pond, cmd.To), nil
	case "visit":
		if a.sex != "F" || !strings.HasPrefix(c.Pond, "M") || strings.HasPrefix(c.Pond, "MT") || a.visit != "" {
			return "", 0, "", errors.New("只有催熟缸內未移出待產的母蝦可移入產卵桶")
		}
		if !strings.HasPrefix(cmd.To, "SP") {
			return "", 0, "", errors.New("請選擇產卵桶")
		}
		if err := checkBroodBucket(tx, cmd.To); err != nil {
			return "", 0, "", err
		}
		_, err := tx.Exec("INSERT INTO brood_visits(id,animal_id,from_pond,pond,departed_at) VALUES(?,?,?,?,?)", c.ID, a.id, c.Pond, cmd.To, c.At)
		return cmd.To, -1, fmt.Sprintf("母蝦 %s 從 %s 移至 %s 待產", cmd.Tag, c.Pond, cmd.To), err
	case "spawn":
		if a.visit == "" || a.spawn != "" {
			return "", 0, "", errors.New("請選擇尚未登記產卵的待產母蝦")
		}
		_, err := tx.Exec(`INSERT INTO brood_spawns(id,visit_id,spawned_at,eggs,fertility_pct,method,father,status)
			VALUES(?,?,?,?,?,?,?,'spawned')`, c.ID, a.visit, c.At, cmd.Eggs, cmd.FertilityPct, cmd.Method, cmd.Father)
		return c.Pond, 0, fmt.Sprintf("%s 母蝦 %s 產卵", c.Pond, cmd.Tag), err
	case "return":
		if a.visit == "" || (cmd.To != "" && cmd.To != a.from) {
			return "", 0, "", errors.New("請核對待產紀錄，母蝦只能回到原催熟缸")
		}
		_, err := tx.Exec("UPDATE brood_visits SET returned_at=? WHERE id=?", c.At, a.visit)
		result := "未產"
		if a.spawn != "" {
			result = "已產卵"
		}
		return a.from, -1, fmt.Sprintf("母蝦 %s %s，從 %s 回到 %s", cmd.Tag, result, c.Pond, a.from), err
	case "retire":
		if a.visit != "" {
			if _, err := tx.Exec("UPDATE brood_visits SET retired_at=? WHERE id=?", c.At, a.visit); err != nil {
				return "", 0, "", err
			}
		}
		return c.Pond, -1, fmt.Sprintf("眼標 %s 移除，%s", cmd.Tag, cmd.Reason), nil
	default:
		return "", 0, "", errors.New("請先選擇個體作業")
	}
}

func checkBroodBucket(tx *sql.Tx, pond string) error {
	p, err := pondState(tx, "annan", pond)
	if err != nil {
		return err
	}
	n, err := TaggedCount(tx, pond)
	if err != nil {
		return err
	}
	var untagged int
	if err := tx.QueryRow("SELECT coalesce(sum(delta),0) FROM legs WHERE cycle_id=?", p.cycle).Scan(&untagged); err != nil {
		return err
	}
	if n > 0 || untagged > 0 {
		return fmt.Errorf("%s 已有個體或群體，請改選空桶", pond)
	}
	return nil
}

func recordBroodReading(tx *sql.Tx, c *Change, cmd BroodCommand, animalID, pond string) error {
	if cmd.WeightG == nil && cmd.OvaryStage == nil {
		return nil
	}
	_, err := tx.Exec(`INSERT INTO brood_observations(id,animal_id,pond,at,actor,weight_g,ovary_stage,note)
		VALUES(?,?,?,?,?,?,?,?)`, c.ID, animalID, pond, c.At, c.Actor, cmd.WeightG, cmd.OvaryStage, cmd.Note)
	return err
}

func recordBroodMove(tx *sql.Tx, c *Change, id, from, to string) error {
	_, err := tx.Exec(`INSERT INTO brood_movements(id,animal_id,from_pond,pond,at,actor)
		VALUES(?,?,?,?,?,?)`, c.ID, id, from, to, c.At, c.Actor)
	return err
}

func checkBroodDestination(tx *sql.Tx, c *Change, pond string, version *int) error {
	p, err := c.writable(tx, pond)
	if err != nil {
		return err
	}
	if p.status == "holding" {
		return fmt.Errorf("%s 蓄養中，請先恢復養殖", pond)
	}
	if version != nil && p.version != *version {
		return conflict(pond + " 已有新紀錄，請重新核對目的缸")
	}
	return nil
}

// A spawn and the mother's subsequent whereabouts are independent. The mother
// may have returned, been retired, or had her old tag reassigned before N5.
func updateSpawn(tx *sql.Tx, cmd BroodCommand, c *Change) (string, error) {
	if cmd.WeightG != nil || cmd.OvaryStage != nil {
		return "", errors.New("請在個體紀錄填寫體重或卵巢階段")
	}
	var s BroodSpawn
	var parentBatch, spawnCycle string
	err := tx.QueryRow(`SELECT s.id,s.status,s.spawned_at,coalesce(s.hatched_at,''),s.method,s.father,v.pond,a.tag,a.batch_id,e.cycle_id
		FROM brood_spawns s JOIN brood_visits v ON v.id=s.visit_id JOIN brood_animals a ON a.id=v.animal_id
		JOIN events e ON e.id=s.id AND e.kind='brood'
		WHERE s.id=?`, cmd.SpawnID).Scan(&s.ID, &s.Status, &s.SpawnedAt, &s.HatchedAt, &s.Method, &s.Father, &s.Pond, &s.Tag, &parentBatch, &spawnCycle)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errors.New("找不到這次的產卵紀錄")
	}
	if err != nil {
		return "", err
	}
	if c.Pond != s.Pond || (cmd.Tag != "" && cmd.Tag != s.Tag) || (c.BatchID != "" && c.BatchID != parentBatch) {
		return "", errors.New("產卵桶、母蝦眼標或親本批次與原紀錄不符")
	}
	if s.Status == "ended" || s.Status == "distributed" {
		return "", errors.New("本次產苗已結束或完成分配")
	}
	if c.At < s.SpawnedAt || (cmd.Action != "recordEggs" && c.At < s.HatchedAt) {
		return "", errors.New("時間不可早於原產卵或孵化紀錄")
	}
	if cmd.Action == "end" || cmd.Action == "distribute" {
		var later bool
		if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM events
			WHERE kind='brood' AND json_extract(payload,'$.brood.action')='recordEggs'
			AND json_extract(payload,'$.brood.spawnId')=? AND at>?)`, s.ID, c.At).Scan(&later); err != nil {
			return "", err
		}
		if later {
			return "", errors.New("已有較晚的卵況紀錄，請核對結束或分苗時間")
		}
	}
	// A new mother may have occupied this bucket since the original spawn.
	// Only the nursery allocations change physical stock here.
	c.BatchID = parentBatch
	c.touch(s.Pond, spawnCycle, false)
	switch cmd.Action {
	case "recordEggs":
		return eggReadingSummary(cmd, s), nil
	case "hatch":
		if s.Status != "spawned" || cmd.N2 < 1 || cmd.N2 > 1e9 {
			return "", errors.New("請選擇尚未孵化的紀錄並填入 N2 正數尾數")
		}
		_, err = tx.Exec("UPDATE brood_spawns SET status='hatched',hatched_at=?,n2=? WHERE id=?", c.At, cmd.N2, s.ID)
		return fmt.Sprintf("母蝦 %s 孵化紀錄，N2 %d 尾", s.Tag, cmd.N2), err
	case "end":
		_, err = tx.Exec("UPDATE brood_spawns SET status='ended',ended_at=?,reason=? WHERE id=?", c.At, cmd.Reason, s.ID)
		return fmt.Sprintf("母蝦 %s 本次產苗結束，%s", s.Tag, cmd.Reason), err
	case "distribute":
		if s.Status != "hatched" {
			return "", errors.New("請先記錄 N2 孵化結果")
		}
		return distributeBrood(tx, c, cmd, s)
	default:
		return "", errors.New("請選擇孵化、結束或分配")
	}
}

// Independent measurements are stored in the event ledger, preserving the
// initial counts on the spawn and any subsequent measurements.
func eggReadingSummary(cmd BroodCommand, s BroodSpawn) string {
	values := []string{}
	if cmd.Eggs != nil {
		values = append(values, fmt.Sprintf("卵數 %d 顆", *cmd.Eggs))
	}
	if cmd.FertilityPct != nil {
		values = append(values, fmt.Sprintf("受精率 %g%%", *cmd.FertilityPct))
	}
	return fmt.Sprintf("母蝦 %s 補登卵況，%s", s.Tag, strings.Join(values, "，"))
}

func distributeBrood(tx *sql.Tx, c *Change, cmd BroodCommand, s BroodSpawn) (string, error) {
	if cmd.Family == "" || cmd.Generation == "" {
		return "", errors.New("請核對子代家系與代數")
	}
	if cmd.N5 < 1 || cmd.N5 > 1e9 || len(cmd.Allocations) == 0 || len(cmd.Allocations) > 10 {
		return "", errors.New("請填寫 N5 總尾數並選擇育苗缸")
	}
	remaining := cmd.N5
	seen := make(map[string]bool)
	for _, entry := range cmd.Allocations {
		if !strings.HasPrefix(entry.Pond, "LR") || seen[entry.Pond] {
			return "", errors.New("請選擇不同的 LR 育苗缸")
		}
		seen[entry.Pond] = true
		if entry.Count < 1 || entry.Count > remaining {
			return "", errors.New("每缸須分配正數尾數，合計不可超過 N5")
		}
		if err := checkBroodDestination(tx, c, entry.Pond, entry.Version); err != nil {
			return "", err
		}
		remaining -= entry.Count
	}
	if remaining != 0 {
		return "", fmt.Errorf("還有 %d 尾未分配，請核對 N5 總尾數", remaining)
	}
	date := s.SpawnedAt[:10]
	raw := s.Tag + "_" + strings.ReplaceAll(date, "-", "")
	name := cmd.Name
	if name == "" {
		name = raw
	}
	b := Batch{ID: uuid.NewString(), Name: name, Family: cmd.Family, Generation: cmd.Generation,
		Mother: s.Tag, Father: s.Father, Method: s.Method, SpawnDate: date, Stage: "N5", Raw: raw, N5: cmd.N5}
	for _, entry := range cmd.Allocations {
		if _, err := c.Stock(tx, entry.Pond, b, entry.Count); err != nil {
			return "", err
		}
		if _, err := tx.Exec("INSERT INTO brood_allocations(spawn_id,pond,count) VALUES(?,?,?)", s.ID, entry.Pond, entry.Count); err != nil {
			return "", err
		}
	}
	_, err := tx.Exec(`UPDATE brood_spawns SET status='distributed',distributed_at=?,batch_id=?,n5=?,name=?,family=?,generation=? WHERE id=?`,
		c.At, b.ID, b.N5, b.Name, b.Family, b.Generation, s.ID)
	return fmt.Sprintf("%s · N5 共 %d 尾，分入 %d 缸", b.Name, b.N5, len(cmd.Allocations)), err
}
