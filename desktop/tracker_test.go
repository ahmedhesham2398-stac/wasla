package main

import (
	"testing"
	"time"
)

func mk(t *testing.T, s, e string) (*Tracker, *string, *int) {
	app, calls := "Photoshop", 0
	tr := NewTracker(t.TempDir(), func() string { calls++; return app }, func() []string { return nil })
	tr.set = Settings{Start: s, End: e}
	tr.emp = 1
	tr.link.Token = "x"
	return tr, &app, &calls
}
func run(tr *Tracker, from, to time.Time) {
	for x := from; !x.After(to); x = x.Add(2 * time.Second) {
		tr.Tick(x)
	}
}
func sum(d Day) (w, b time.Duration) {
	for _, s := range d.Segments {
		v := time.Duration(s.End-s.Start) * time.Millisecond
		if s.Kind == "break" {
			b += v
		} else {
			w += v
		}
	}
	return
}

func TestDay(t *testing.T) {
	tr, app, calls := mk(t, "10:00", "18:00")
	d := time.Date(2026, 12, 28, 0, 0, 0, 0, time.Local)
	h := func(H, M int) time.Time { return d.Add(time.Duration(H)*time.Hour + time.Duration(M)*time.Minute) }
	run(tr, h(9, 0), h(9, 30))
	if tr.Action("start", h(9, 30)) == nil {
		t.Fatal("started before shift")
	}
	if *calls != 0 {
		t.Fatal("read apps while off")
	}
	if err := tr.Action("start", h(10, 0)); err != nil {
		t.Fatal(err)
	}
	run(tr, h(10, 0), h(11, 0))
	*app = "WhatsApp"
	run(tr, h(11, 0), h(12, 0))
	tr.Action("break", h(12, 0))
	c := *calls
	run(tr, h(12, 0), h(12, 30))
	if *calls != c {
		t.Fatal("read apps on break")
	}
	tr.Action("resume", h(12, 30))
	run(tr, h(12, 30), h(13, 0))
	run(tr, h(15, 0), h(19, 0)) // نوم الجهاز ساعتين ثم تعدي نهاية الدوام
	if tr.mode != "off" {
		t.Fatal("not stopped at shift end")
	}
	w, b := sum(tr.day)
	if (w-(5*time.Hour+30*time.Minute)).Abs() > 10*time.Second || b != 30*time.Minute {
		t.Fatal(w, b)
	}
	last := tr.day.Segments[len(tr.day.Segments)-1]
	if ms(last.End).After(h(18, 0)) || tr.day.Events[len(tr.day.Events)-1].Type != "auto" {
		t.Fatal("tracked past end")
	}
	c = *calls
	run(tr, h(19, 0), h(20, 0))
	if *calls != c {
		t.Fatal("read apps after shift")
	}
}
func TestNight(t *testing.T) {
	tr, _, _ := mk(t, "22:00", "06:00")
	n := time.Date(2026, 12, 29, 1, 0, 0, 0, time.Local)
	if err := tr.Action("start", n); err != nil {
		t.Fatal(err)
	}
	if tr.day.Date != "2026-12-28" || tr.shiftEnd.Hour() != 6 || tr.shiftEnd.Day() != 29 {
		t.Fatal(tr.day.Date, tr.shiftEnd)
	}
}
func TestWindowClosed(t *testing.T) {
	tr, _, _ := mk(t, "10:00", "18:00")
	n := time.Date(2026, 12, 28, 10, 0, 0, 0, time.Local)
	tr.Action("start", n)
	tr.emp, tr.empGone = 0, n
	run(tr, n, n.Add(time.Minute))
	if tr.mode != "off" {
		t.Fatal("kept tracking with window closed")
	}
}

func TestIdle(t *testing.T) {
	tr, app, _ := mk(t, "10:00", "18:00")
	n := time.Date(2026, 12, 28, 10, 0, 0, 0, time.Local)
	tr.Action("start", n)
	run(tr, n, n.Add(5*time.Minute))
	tr.idleFor = func() time.Duration { return idleAfter }
	run(tr, n.Add(5*time.Minute), n.Add(8*time.Minute))
	if !tr.idle || (tr.since.Sub(n)-5*time.Minute).Abs() > 3*time.Second {
		t.Fatal("idle not detected", tr.since)
	}
	tr.idleFor = func() time.Duration { return 0 }
	run(tr, n.Add(8*time.Minute), n.Add(9*time.Minute))
	*app = lockedApp
	run(tr, n.Add(9*time.Minute), n.Add(10*time.Minute))
	s := tr.State(n.Add(10 * time.Minute))
	if !s.Idle || (time.Duration(s.IdleMs)*time.Millisecond-4*time.Minute).Abs() > 8*time.Second || (time.Duration(s.WorkMs)*time.Millisecond-6*time.Minute).Abs() > 8*time.Second {
		t.Fatal(s.Idle, s.IdleMs, s.WorkMs)
	}
}
