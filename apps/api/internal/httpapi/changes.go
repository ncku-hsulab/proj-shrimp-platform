package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type pulse struct {
	state        farm.RevisionSnapshot
	beat, failed bool
}

// One reader and ticker for the entire node, only while clients are listening.
// Writers just set a pending bit. A slow browser holds at most the newest pulse.
type changeFeed struct {
	shutdown    context.Context
	read        func(context.Context) (farm.RevisionSnapshot, error)
	interval    time.Duration
	mu          sync.Mutex
	clients     map[chan pulse]struct{}
	join, dirty chan struct{}
	stop        context.CancelFunc
}

func newFeed(shutdown context.Context, store *farm.Store) *changeFeed {
	return &changeFeed{shutdown: shutdown, read: store.RevisionSnapshot, interval: 15 * time.Second, clients: make(map[chan pulse]struct{})}
}

func signalFeed(ch chan struct{}) {
	select {
	case ch <- struct{}{}:
	default:
	}
}

func (f *changeFeed) subscribe() (<-chan pulse, func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.clients) == 0 {
		ctx, stop := context.WithCancel(f.shutdown)
		f.stop = stop
		f.join, f.dirty = make(chan struct{}, 1), make(chan struct{}, 1)
		go f.watch(ctx, f.join, f.dirty)
	}
	queue := make(chan pulse, 1)
	f.clients[queue] = struct{}{}
	signalFeed(f.join)
	return queue, func() {
		f.mu.Lock()
		defer f.mu.Unlock()
		delete(f.clients, queue)
		if len(f.clients) == 0 {
			f.stop()
			f.join, f.dirty = nil, nil
		}
	}
}

func (f *changeFeed) watch(ctx context.Context, join, dirty <-chan struct{}) {
	ticker := time.NewTicker(f.interval)
	defer ticker.Stop()
	var flush <-chan time.Time
	for {
		beat := false
		select {
		case <-ctx.Done():
			return
		case <-join: // Do not delay the first event on connect or reconnect.
		case <-ticker.C:
			beat = true
		case <-dirty:
			if flush == nil {
				flush = time.After(100 * time.Millisecond)
			}
			continue
		case <-flush:
		}
		flush = nil
		f.refresh(ctx, beat)
	}
}

func (f *changeFeed) refresh(ctx context.Context, beat bool) {
	// Only deliver to clients present before the read. A concurrent new
	// subscription has its own pending join and must not receive older data.
	f.mu.Lock()
	queues := make([]chan pulse, 0, len(f.clients))
	for queue := range f.clients {
		queues = append(queues, queue)
	}
	f.mu.Unlock()
	query, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	state, err := f.read(query)
	if ctx.Err() != nil {
		return
	}
	for _, queue := range queues {
		current := pulse{state: state, beat: beat, failed: err != nil}
		select {
		case pending := <-queue:
			current.beat = current.beat || pending.beat
		default:
		}
		queue <- current // This watcher is the only sender. Queues never close.
	}
}

// Called after the transaction and HTTP handler return. Replayed successful
// requests produce no event if all versions visible to that actor are equal.
func (f *changeFeed) onWrite(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			next.ServeHTTP(w, r)
			return
		}
		out := &postStatus{ResponseWriter: w}
		next.ServeHTTP(out, r)
		if out.status == 0 || out.status/100 == 2 {
			f.mu.Lock()
			signalFeed(f.dirty)
			f.mu.Unlock()
		}
	})
}

type postStatus struct {
	http.ResponseWriter
	status int
}

func (w *postStatus) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (w *postStatus) WriteHeader(status int) {
	if w.status == 0 && status >= 200 {
		w.status = status
	}
	w.ResponseWriter.WriteHeader(status)
}

func (f *changeFeed) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		http.Error(w, "只接受 GET", http.StatusMethodNotAllowed)
		return
	}
	actor := access.Current(r.Context())
	queue, leave := f.subscribe()
	defer leave()
	controller := http.NewResponseController(w)
	var previous farm.Revisions
	first := true
	for {
		select {
		case <-f.shutdown.Done():
			return
		case <-r.Context().Done():
			return
		case update := <-queue:
			if update.failed {
				if first {
					http.Error(w, "暫時無法讀取同步版本", http.StatusServiceUnavailable)
				}
				return
			}
			versions := update.state.VisibleTo(actor)
			if !first && !update.beat && versions == previous {
				continue
			}
			if first {
				h := w.Header()
				h.Set("Content-Type", "text/event-stream; charset=utf-8")
				h.Set("Cache-Control", "no-store, no-transform")
				h.Set("X-Accel-Buffering", "no")
				first = false
			}
			if err := sendRevisions(w, controller, versions); err != nil {
				return
			}
			previous = versions
		}
	}
}

func sendRevisions(w http.ResponseWriter, c *http.ResponseController, v farm.Revisions) error {
	// Clear the server's absolute WriteTimeout between frames, but retain a
	// short, per-flush limit for a client which stopped reading.
	if err := c.SetWriteDeadline(time.Now().Add(4 * time.Second)); err != nil && !errors.Is(err, http.ErrNotSupported) {
		return err
	}
	body, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if _, err = fmt.Fprintf(w, "event: revisions\ndata: %s\n\n", body); err != nil {
		return err
	}
	if err = c.Flush(); err != nil {
		return err
	}
	if err = c.SetWriteDeadline(time.Time{}); errors.Is(err, http.ErrNotSupported) {
		return nil
	}
	return err
}
