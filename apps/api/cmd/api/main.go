package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/httpapi"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
func run() error {
	demo := flag.Bool("demo", false, "本機合成資料模式")
	addr := flag.String("addr", "127.0.0.1:8740", "監聽位址")
	database := flag.String("db", "", "SQLite 檔案")
	web := flag.String("web", "", "TanStack Start 編譯輸出")
	keys := flag.String("keys", "", "使用者和服務金鑰指紋 JSON 檔")
	flag.Parse()
	var auth access.Provider
	if *demo {
		host, _, err := net.SplitHostPort(*addr)
		if err != nil || !httpapi.Loopback(host) {
			return errors.New("示範模式僅可綁定本機")
		}
		if *keys != "" {
			return errors.New("示範模式不可載入正式授權")
		}
		auth = access.Demo{}
		if *database == "" {
			*database = "data/demo.sqlite"
		}
	} else {
		if *keys == "" || *database == "" {
			return errors.New("請指定 -keys 和 -db 或以 -demo 在本機使用合成資料")
		}
		k, err := access.Load(*keys)
		if err != nil {
			return err
		}
		auth = k
	}
	db, err := farm.Open(*database)
	if err != nil {
		return err
	}
	defer db.Close()
	if err = db.Prepare(*demo); err != nil {
		return err
	}
	handler := httpapi.Handler(db, auth, *demo, *web)
	server := http.Server{Addr: *addr, Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	server.RegisterOnShutdown(handler.StopStreams)
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	stopped := make(chan error, 1)
	go func() {
		<-ctx.Done()
		wait, stop := context.WithTimeout(context.Background(), 8*time.Second)
		defer stop()
		stopped <- server.Shutdown(wait)
	}()
	fmt.Printf("草蝦養殖管理平台  http://%s  demo=%t\n", *addr, *demo)
	if err = server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return <-stopped
}
