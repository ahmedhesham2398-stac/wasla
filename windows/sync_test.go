package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestSync(t *testing.T) {
	seg := map[int64]Segment{}
	ev := map[int64]string{}
	down, revoked := false, false
	end := "18:00"
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if down {
			w.WriteHeader(503)
			return
		}
		if r.URL.Path == "/config.json" {
			w.Write([]byte(`{"url":"` + "http://" + r.Host + `","key":"k"}`))
			return
		}
		if r.URL.Path == "/rest/v1/rpc/device_pair" {
			w.Write([]byte(`{"token":"tk","name":"سارة","shiftStart":"00:00","shiftEnd":"23:59"}`))
			return
		}
		var q struct {
			Token string
			P     payload
		}
		json.NewDecoder(r.Body).Decode(&q)
		p := q.P
		if revoked || q.Token != "tk" {
			w.Write([]byte(`{"error":"unlinked"}`))
			return
		}
		if len(p.Segments) > 500 {
			t.Fatal("too big")
		}
		for _, x := range p.Segments {
			seg[x.Start] = x
		}
		for _, x := range p.Events {
			ev[x.At] = x.Type
		}
		json.NewEncoder(w).Encode(map[string]string{"name": "سارة", "shiftStart": "10:00", "shiftEnd": end})
	}))
	defer s.Close()
	server = s.URL
	tr, app, _ := mk(t, "10:00", "18:00")
	tr.link = Link{}
	if tr.Action("start", time.Now()) == nil {
		t.Fatal("started unlinked")
	}
	if err := tr.Pair("abcd-2345"); err != nil || tr.link.Token != "tk" || tr.set.Name != "سارة" {
		t.Fatal(err, tr.set)
	}
	n := time.Date(2026, 12, 28, 10, 0, 0, 0, time.Local)
	tr.link.AckS, tr.link.AckE = n.UnixMilli()-1, n.UnixMilli()-1
	tr.set = Settings{"سارة", "10:00", "18:00"}
	if err := tr.Action("start", n); err != nil {
		t.Fatal(err)
	}
	run(tr, n, n.Add(time.Minute))
	tr.Sync(n.Add(time.Minute))
	run(tr, n.Add(time.Minute), n.Add(2*time.Minute)) // نفس البرنامج بيكمل
	down = true
	x := n.Add(2 * time.Minute)
	for i := 0; i < 900; i++ { // نت مقطوع وبرامج كتير
		*app = string(rune('A' + i%7))
		x = x.Add(2 * time.Second)
		tr.Tick(x)
	}
	if tr.Sync(x) == nil {
		t.Fatal("should fail")
	}
	down, end = false, "17:00"
	if err := tr.Sync(x); err != nil {
		t.Fatal(err)
	}
	if len(seg) != len(tr.day.Segments) || len(ev) != 1 {
		t.Fatal(len(seg), len(tr.day.Segments), ev)
	}
	for _, y := range tr.day.Segments {
		if seg[y.Start].End != y.End {
			t.Fatal("stale segment")
		}
	}
	if tr.shiftEnd.Hour() != 17 {
		t.Fatal("admin shift change ignored", tr.shiftEnd)
	}
	revoked = true
	tr.Sync(x)
	if tr.mode != "off" || tr.link.Token != "" {
		t.Fatal("still tracking after unlink")
	}
}
