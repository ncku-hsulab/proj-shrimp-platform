package httpapi

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/google/uuid"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

const changesURL = "/api/v1/changes"

type testStream struct {
	t *testing.T
	*bufio.Reader
}

func openChanges(s apiFixture, server *httptest.Server, user string) testStream {
	t := s.t
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
	t.Cleanup(cancel)
	request, err := http.NewRequestWithContext(ctx, "GET", server.URL+changesURL, nil)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Authorization", "Bearer "+s.tokens[user])
	request.Header.Set("Accept-Encoding", "gzip")
	res, err := server.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	if res.StatusCode != 200 || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") ||
		!strings.Contains(res.Header.Get("Cache-Control"), "no-store") || res.Header.Get("Content-Encoding") != "" ||
		res.Header.Get("X-Accel-Buffering") != "no" {
		t.Fatalf("unexpected SSE response: %d %v", res.StatusCode, res.Header)
	}
	return testStream{t, bufio.NewReader(res.Body)}
}

// Exact bytes also rule out accidental extra fields, identifiers, actor names,
// bearer credentials, comments from non-visible operations or other event types.
func (stream testStream) expect(want farm.Revisions) {
	stream.t.Helper()
	body := fmt.Sprintf(`{"board":%d,"work":%d,"paper":%d,"photos":%d,"materials":%d,"day":%q}`, want.Board, want.Work, want.Paper, want.Photos, want.Materials, want.Day)
	for _, line := range []string{"event: revisions\n", "data: " + body + "\n", "\n"} {
		got, err := stream.ReadString('\n')
		if err != nil || got != line {
			stream.t.Fatalf("stream got %q (%v), want %q", got, err, line)
		}
	}
}

func TestChangeStreamVisibilityWritesAndGracefulShutdown(t *testing.T) {
	s := newAPI(t, false, "")
	s.request("", "GET", changesURL, nil, 401)
	s.request("測站", "GET", changesURL, nil, 403)
	s.request("訪客", "HEAD", changesURL, nil, 405)
	s.request("南場", "POST", changesURL, nil, 405)
	server := httptest.NewUnstartedServer(s.handler)
	// Several flushes happen after this initial absolute deadline.
	server.Config.WriteTimeout = 250 * time.Millisecond
	server.Config.RegisterOnShutdown(s.handler.(*Routes).StopStreams)
	server.Start()
	t.Cleanup(server.Close)
	now := time.Now().In(time.FixedZone("Taipei", 8*60*60))
	want := farm.Revisions{Day: now.Format(time.DateOnly)}
	south := openChanges(s, server, "南場")
	east := openChanges(s, server, "東場")
	viewer := openChanges(s, server, "訪客")
	for _, stream := range []testStream{south, east, viewer} {
		stream.expect(want)
	}

	entry := farm.Entry{ID: uuid.NewString(), Site: "annan", Pond: "LR1", At: now.Add(-time.Minute).Format(time.RFC3339)}
	stock := Write[farm.Stocking]{Entry: entry, Data: farm.Stocking{Batch: farm.Batch{Name: "保密的合成批次"}, Basis: "counted", Count: 20}}
	s.request("南場", "POST", "/api/v1/stock", stock, 200)
	want.Board = 1
	for _, stream := range []testStream{south, east, viewer} {
		stream.expect(want)
	}

	issue := farm.PaperIssue{ID: uuid.NewString(), Site: "annan", Kind: "checklist", Date: entry.At[:10], Rows: []farm.PaperTarget{{Pond: "LR1"}}}
	s.request("南場", "POST", "/api/v1/paper", issue, 200)
	want.Paper = 1
	south.expect(want)
	zero := 0
	submit := farm.PaperSubmit{At: entry.At, Confirmed: true, Rows: []farm.PaperReading{{Index: 0, Version: 1, Molts: &zero}}}
	s.request("南場", "POST", "/api/v1/paper/"+issue.ID+"/submit", submit, 200)
	want.Board = 2
	want.Paper = 2
	south.expect(want)
	outside := want
	outside.Paper = 0
	// Neither the viewer nor the east-site operator should have received
	// the preceding paper-only event, even as a duplicate of an older frame.
	east.expect(outside)
	viewer.expect(outside)
	openChanges(s, server, "東場").expect(outside)
	openChanges(s, server, "南場").expect(want)

	work := farm.WorkStart{ID: uuid.NewString(), Kind: "maintenance", Site: "annan", At: entry.At, Title: "內部單", Detail: "只給現場的內容"}
	s.request("南場", "POST", "/api/v1/work", work, 200)
	want.Work++
	south.expect(want)
	s.request("南場", "POST", "/api/v1/work", work, 200)
	step := farm.WorkUpdate{ID: uuid.NewString(), At: entry.At, Action: "close", Detail: "已核對", Version: 1}
	s.request("南場", "POST", "/api/v1/work/"+work.ID, step, 200)
	want.Work++
	south.expect(want)
	image := photoHTTP{t, s.handler, "/api/v1/events/" + entry.ID + "/photos?view=other"}
	image.request("Bearer "+s.tokens["南場"], "POST", image.path, "image/png", testPhotoBytes(t, "image/png"), 200)
	want.Photos++
	south.expect(want)
	openChanges(s, server, "南場").expect(want)
	board := parsedResponse[farm.Board](t, s.request("訪客", "GET", "/api/v1/board", nil, 200))
	if board.Revision != want.Board {
		t.Fatal("stream and board revisions diverged")
	}

	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	if err := server.Config.Shutdown(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := south.ReadByte(); err != io.EOF {
		t.Fatalf("stream did not end cleanly: %v", err)
	}
}

func TestChangeFeedSharesPollingCoalescesBurstsAndSleepsWhenEmpty(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		lifetime, cancel := context.WithCancel(t.Context())
		defer cancel()
		feed := newFeed(lifetime, &farm.Store{})
		var reads atomic.Int64
		feed.read = func(context.Context) (farm.RevisionSnapshot, error) {
			reads.Add(1)
			return farm.RevisionSnapshot{}, nil
		}
		var clients []<-chan pulse
		var leave []func()
		for range 16 {
			q, done := feed.subscribe()
			clients = append(clients, q)
			leave = append(leave, done)
		}
		synctest.Wait()
		initial := reads.Load()
		if initial == 0 {
			t.Fatal("missing initial read")
		}
		for _, q := range clients {
			if len(q) != 1 {
				t.Fatal("missing initial frame")
			}
		}
		// Deliberately do not drain any of the clients until after a heartbeat.
		post := func(status int) {
			handler := feed.onWrite(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) }))
			handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("POST", "/", nil))
		}
		post(409)
		time.Sleep(time.Second)
		synctest.Wait()
		if reads.Load() != initial {
			t.Fatal("a failed transaction triggered a refresh")
		}
		for range 100 {
			go post(200)
		}
		time.Sleep(time.Second)
		synctest.Wait()
		if reads.Load() != initial+1 {
			t.Fatalf("100 writes caused %d queries", reads.Load()-initial)
		}
		time.Sleep(14 * time.Second)
		synctest.Wait()
		if reads.Load() != initial+2 {
			t.Fatalf("unexpected heartbeat reads: %d", reads.Load()-initial-1)
		}
		for i, q := range clients {
			if len(q) != 1 || !(<-q).beat {
				t.Fatal("slow reader did not get the latest heartbeat")
			}
			leave[i]()
		}
		synctest.Wait()
		post(200)
		time.Sleep(time.Minute)
		synctest.Wait()
		if reads.Load() != initial+2 {
			t.Fatal("kept polling with no listeners")
		}
		q, done := feed.subscribe()
		defer done()
		synctest.Wait()
		if len(q) != 1 || reads.Load() != initial+3 {
			t.Fatal("reconnected client did not get a fresh snapshot")
		}
	})
}

func TestChangeFeedClientAbortCancelsOutstandingRead(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		feed := newFeed(t.Context(), &farm.Store{})
		started, ended := make(chan struct{}), make(chan struct{})
		feed.read = func(ctx context.Context) (farm.RevisionSnapshot, error) {
			close(started)
			<-ctx.Done()
			close(ended)
			return farm.RevisionSnapshot{}, ctx.Err()
		}
		req := httptest.NewRequestWithContext(ctx, "GET", changesURL, nil)
		go feed.ServeHTTP(httptest.NewRecorder(), req)
		<-started
		cancel()
		synctest.Wait()
		select {
		case <-ended:
		default:
			t.Fatal("database query survived the last connection")
		}
		if len(feed.clients) != 0 {
			t.Fatal("subscriber retained after cancellation")
		}
	})
}
