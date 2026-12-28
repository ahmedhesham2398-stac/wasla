package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

//go:embed web
var webFS embed.FS

const defaultPort = "47821"

var port = defaultPort

func base() string { return "http://127.0.0.1:" + port }

// guard: only this computer, only our own pages.
func guard(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != "127.0.0.1:"+port {
			http.Error(w, "forbidden", 403)
			return
		}
		if r.Method != "GET" && r.Header.Get("X-Wasla") != "1" {
			http.Error(w, "forbidden", 403)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'")
		h.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(400)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func routes(t *Tracker) http.Handler {
	m := http.NewServeMux()
	sub, _ := fs.Sub(webFS, "web")
	m.Handle("GET /", http.FileServer(http.FS(sub)))
	m.HandleFunc("GET /api/ping", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "wasla") })
	m.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, t.State(time.Now())) })
	m.HandleFunc("GET /api/stream", func(w http.ResponseWriter, r *http.Request) {
		f, ok := w.(http.Flusher)
		if !ok {
			return
		}
		emp := r.URL.Query().Get("who") == "employee"
		t.connect(emp, 1)
		defer t.connect(emp, -1)
		w.Header().Set("Content-Type", "text/event-stream")
		tick := time.NewTicker(time.Second)
		defer tick.Stop()
		for {
			b, _ := json.Marshal(t.State(time.Now()))
			if _, err := fmt.Fprintf(w, "data: %s\n\n", b); err != nil {
				return
			}
			f.Flush()
			select {
			case <-r.Context().Done():
				return
			case <-tick.C:
			}
		}
	})
	m.HandleFunc("POST /api/action", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Action string }
		json.NewDecoder(r.Body).Decode(&q)
		if err := t.Action(q.Action, time.Now()); err != nil {
			fail(w, err.Error())
			return
		}
		writeJSON(w, t.State(time.Now()))
	})
	m.HandleFunc("GET /api/day", func(w http.ResponseWriter, r *http.Request) {
		d, err := t.Day(r.URL.Query().Get("date"))
		if err != nil {
			fail(w, err.Error())
			return
		}
		writeJSON(w, d)
	})
	m.HandleFunc("POST /api/pair", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Code string }
		json.NewDecoder(r.Body).Decode(&q)
		if err := t.Pair(q.Code); err != nil {
			fail(w, err.Error())
			return
		}
		writeJSON(w, t.State(time.Now()))
	})
	m.HandleFunc("POST /api/open", func(w http.ResponseWriter, r *http.Request) {
		openWindow(t.dir, base()+"/", 430, 800)
		writeJSON(w, map[string]bool{"ok": true})
	})
	return guard(m)
}

func main() {
	if s := os.Getenv("WASLA_SERVER"); s != "" {
		server = s
	}
	if p := os.Getenv("WASLA_PORT"); p != "" {
		port = p
	}
	dir := os.Getenv("WASLA_DIR")
	if dir == "" {
		c, err := os.UserConfigDir()
		if err != nil {
			c = "."
		}
		dir = filepath.Join(c, "Wasla")
	}
	os.MkdirAll(dir, 0o700)
	ln, err := net.Listen("tcp", "127.0.0.1:"+port)
	if err != nil {
		// شغال بالفعل: افتح الشاشة الموجودة
		req, _ := http.NewRequest("POST", base()+"/api/open", nil)
		req.Header.Set("X-Wasla", "1")
		if resp, e := http.DefaultClient.Do(req); e != nil || resp.StatusCode != 200 {
			alert("وصلة مش قادرة تشتغل: برنامج تاني مستخدم نفس المنفذ " + port)
		}
		return
	}
	t := NewTracker(dir, foregroundApp, openApps)
	t.idleFor = idleFor
	go t.Loop(func() { os.Exit(0) })
	go t.SyncLoop()
	go http.Serve(ln, routes(t))
	if os.Getenv("WASLA_NOWINDOW") == "" {
		openWindow(dir, base()+"/", 430, 800)
	}
	select {}
}
