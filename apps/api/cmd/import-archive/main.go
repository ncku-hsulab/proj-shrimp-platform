package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

func main() {
	path := flag.String("db", "", "現場 SQLite 副本")
	flag.Parse()
	if _, err := os.Stat(*path); err != nil {
		log.Fatal("請用 -db 指定既有的現場資料庫副本，從標準輸入讀取 JSONL")
	}
	db, err := farm.Open(*path)
	if err != nil {
		log.Fatal(err)
	}
	added, duplicates, err := db.ImportArchive(context.Background(), os.Stdin)
	closeErr := db.Close()
	if err != nil {
		log.Fatal(err)
	}
	if closeErr != nil {
		log.Fatal(closeErr)
	}
	fmt.Printf("新增 %d 筆，跳過 %d 筆相同來源與內容。\n", added, duplicates)
}
