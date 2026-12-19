// Command inspect-hualien reads one local legacy export. It never opens the
// platform database and emits only aggregate counts and fixed text.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
)

const (
	maxBytes = 20 << 20 // matches the legacy restore screen
	usage    = "用法　inspect-hualien [-json] [單一 JSON 檔或 -]\n未指定路徑時從標準輸入讀取。唯讀檢查，不匯入或上傳。"
	scope    = "僅檢查這一份 JSON。未核對其他池期、安南原表、完整歷史或照片本體，仍須人工對帳。"
)

func main() { os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr)) }

func run(args []string, in io.Reader, out, errOut io.Writer) int {
	options := flag.NewFlagSet("inspect-hualien", flag.ContinueOnError)
	// flag and os errors can contain filenames or user-provided strings.
	options.SetOutput(io.Discard)
	asJSON := options.Bool("json", false, "輸出 JSON")
	err := options.Parse(args)
	if errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(out, usage)
		return 0
	}
	if err != nil || options.NArg() > 1 {
		fmt.Fprintln(errOut, usage)
		return 2
	}

	if path := options.Arg(0); path != "" && path != "-" {
		info, statErr := os.Stat(path)
		if statErr != nil || !info.Mode().IsRegular() {
			fmt.Fprintln(errOut, "請指定一份可讀取的本機 JSON 檔。")
			return 2
		}
		file, openErr := os.Open(path)
		if openErr != nil {
			fmt.Fprintln(errOut, "無法開啟檔案，請檢查讀取權限。")
			return 2
		}
		defer file.Close()
		in = file
	}
	data, err := io.ReadAll(io.LimitReader(in, maxBytes+1))
	if err != nil {
		fmt.Fprintln(errOut, "讀取失敗，請確認來源完整後再試。")
		return 2
	}
	if len(data) > maxBytes {
		fmt.Fprintln(errOut, "輸入超過 20 MiB，請改用單期封存或另行核對。")
		return 2
	}
	result, err := inspect(data)
	if err != nil {
		fmt.Fprintln(errOut, err)
		return 2
	}
	if *asJSON {
		encoder := json.NewEncoder(out)
		encoder.SetIndent("", "  ")
		err = encoder.Encode(result)
	} else {
		err = result.writeText(out)
	}
	if err != nil {
		fmt.Fprintln(errOut, "無法輸出健檢結果。")
		return 2
	}
	if result.Status == "conflict" {
		return 1
	}
	return 0
}

type report struct {
	Format   string    `json:"format"`
	Version  int       `json:"version"`
	Status   string    `json:"status"`
	Counts   counts    `json:"counts"`
	Coverage []field   `json:"coverage"`
	Findings []finding `json:"findings"`
	Scope    string    `json:"scope"`
}

type counts struct {
	Ponds           int `json:"ponds"`
	Records         int `json:"records"`
	FeedEntries     int `json:"feedEntries"`
	FeedMonths      int `json:"feedMonths"`
	PondJournals    int `json:"pondJournals"`
	FarmJournals    int `json:"farmJournals"`
	ImageReferences int `json:"imageReferences"`
	WaterZeros      int `json:"waterZeros"`
	FeedZeros       int `json:"feedZeros"`
	LegacyFeed      int `json:"legacyFeed"`
}

type field struct {
	Field   string `json:"field"`
	Label   string `json:"label"`
	Present int    `json:"present"`
	Total   int    `json:"total"`
}

type finding struct {
	Code    string `json:"code"`
	Level   string `json:"level"`
	Count   int    `json:"count"`
	Message string `json:"message"`
}

func (r report) writeText(out io.Writer) error {
	form := "現況或歷史版本"
	if r.Format == "archive" {
		form = "單期封存"
	}
	c := r.Counts
	if _, err := fmt.Fprintf(out, "花蓮池誌移轉前健檢　%s v%d\n池別 %d 筆，巡池紀錄 %d 筆，日投料 %d 筆，月料號 %d 筆\n池月誌 %d 筆，場務記事 %d 筆，照片參照 %d 個\n水質零值 %d 格，實投零克 %d 筆，巡池舊投餌欄 %d 筆\n\n欄位覆蓋（有值筆數／檢查筆數）\n", form, r.Version, c.Ponds, c.Records, c.FeedEntries, c.FeedMonths, c.PondJournals, c.FarmJournals, c.ImageReferences, c.WaterZeros, c.FeedZeros, c.LegacyFeed); err != nil {
		return err
	}
	for _, v := range r.Coverage {
		if v.Total > 0 {
			if _, err := fmt.Fprintf(out, "  %s　%d／%d\n", v.Label, v.Present, v.Total); err != nil {
				return err
			}
		}
	}
	if len(r.Findings) == 0 {
		fmt.Fprintln(out, "\n本次檢查範圍內未發現衝突。")
	}
	for _, f := range r.Findings {
		level := "提醒"
		if f.Level == "conflict" {
			level = "衝突"
		}
		if _, err := fmt.Fprintf(out, "[%s] %d 處　%s\n", level, f.Count, f.Message); err != nil {
			return err
		}
	}
	_, err := fmt.Fprintln(out, "\n"+r.Scope)
	return err
}
