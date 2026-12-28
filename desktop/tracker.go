package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

type Settings struct {
	Name  string `json:"name"`
	Start string `json:"start"` // "10:00"
	End   string `json:"end"`   // "18:00"
}

type Segment struct {
	Kind  string `json:"kind"` // app | break
	App   string `json:"app"`
	Start int64  `json:"start"`
	End   int64  `json:"end"`
}

type Event struct {
	At   int64  `json:"at"`
	Type string `json:"type"` // start break resume end auto closed
}

type Day struct {
	Date     string    `json:"date"`
	Segments []Segment `json:"segments"`
	Events   []Event   `json:"events"`
}

type State struct {
	Mode       string   `json:"mode"` // off | working | break
	Current    string   `json:"current"`
	Open       []string `json:"open"`
	WorkMs     int64    `json:"workMs"`
	BreakMs    int64    `json:"breakMs"`
	InShift    bool     `json:"inShift"`
	ShiftEndMs int64    `json:"shiftEndMs"`
	Now        int64    `json:"now"`
	Date       string   `json:"date"`
	Settings   Settings `json:"settings"`
	Linked     bool     `json:"linked"`
	SyncErr    string   `json:"syncErr"`
	Idle       bool     `json:"idle"`
	SinceMs    int64    `json:"sinceMs"`
	IdleMs     int64    `json:"idleMs"`
	SyncedMs   int64    `json:"syncedMs"`
	Site       string   `json:"site"`
}

const (
	maxGap    = 10 * time.Second // أكتر من كده يبقى الجهاز كان نايم
	graceGone = 20 * time.Second
	keepDays  = 60
	idleQuit  = 16 * time.Minute // يستنى الموظف يكمّل الدخول بـ Gmail ويرجع
	idleAfter = 10 * time.Minute // من غير ماوس أو كيبورد
	noApp     = "مفيش برنامج مفتوح"
	lockedApp = "الجهاز مقفول"
)

type Tracker struct {
	mu       sync.Mutex
	dir      string
	set      Settings
	day      Day
	mode     string
	shiftEnd time.Time
	last     time.Time
	current  string
	open     []string
	emp, all int
	empGone  time.Time
	allGone  time.Time
	saved    time.Time
	idle     bool
	ended    string
	since    time.Time // نشط أو واقف من إمتى
	idleFor  func() time.Duration
	fg       func() string
	opened   func() []string
	link     Link
	syncErr  string
	synced   time.Time
}

func ms(v int64) time.Time { return time.UnixMilli(v) }

var hhmm = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
var dateRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

func NewTracker(dir string, fg func() string, opened func() []string) *Tracker {
	t := &Tracker{dir: dir, fg: fg, opened: opened, idleFor: func() time.Duration { return 0 }, mode: "off", set: Settings{Start: "10:00", End: "18:00"}}
	if b, err := os.ReadFile(filepath.Join(dir, "settings.json")); err == nil {
		json.Unmarshal(b, &t.set)
	}
	t.loadLink()
	now := time.Now()
	t.empGone, t.allGone = now, now
	t.day = t.load(t.shiftDate(now))
	t.purge(now)
	return t
}

func at(day time.Time, s string) time.Time {
	c, _ := time.Parse("15:04", s)
	return time.Date(day.Year(), day.Month(), day.Day(), c.Hour(), c.Minute(), 0, 0, day.Location())
}

// shift returns the shift window containing now (supports shifts past midnight).
func (t *Tracker) shift(now time.Time) (time.Time, time.Time, bool) {
	for _, off := range []int{0, -1} {
		d := now.AddDate(0, 0, off)
		s, e := at(d, t.set.Start), at(d, t.set.End)
		if !e.After(s) {
			e = at(d.AddDate(0, 0, 1), t.set.End)
		}
		if !now.Before(s) && now.Before(e) {
			return s, e, true
		}
	}
	return time.Time{}, time.Time{}, false
}

func (t *Tracker) shiftDate(now time.Time) string {
	if s, _, ok := t.shift(now); ok {
		return s.Format("2006-01-02")
	}
	return now.Format("2006-01-02")
}

func (t *Tracker) path(date string) string { return filepath.Join(t.dir, "days", date+".json") }

func (t *Tracker) load(date string) Day {
	d := Day{Date: date, Segments: []Segment{}, Events: []Event{}}
	if b, err := os.ReadFile(t.path(date)); err == nil {
		json.Unmarshal(b, &d)
	}
	return d
}

func writeFile(p string, v any) error {
	os.MkdirAll(filepath.Dir(p), 0o700)
	b, _ := json.Marshal(v)
	if err := os.WriteFile(p+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

func (t *Tracker) save(now time.Time) {
	if len(t.day.Events) == 0 {
		return
	}
	writeFile(t.path(t.day.Date), t.day)
	t.saved = now
}

func (t *Tracker) purge(now time.Time) {
	old := now.AddDate(0, 0, -keepDays).Format("2006-01-02")
	for _, d := range t.dates() {
		if d < old {
			os.Remove(t.path(d))
		}
	}
}

func (t *Tracker) dates() []string {
	out := []string{}
	es, _ := os.ReadDir(filepath.Join(t.dir, "days"))
	for _, e := range es {
		n := strings.TrimSuffix(e.Name(), ".json")
		if dateRe.MatchString(n) {
			out = append(out, n)
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(out)))
	return out
}

func (t *Tracker) Day(date string) (Day, error) {
	if !dateRe.MatchString(date) {
		return Day{}, errors.New("تاريخ غير صحيح")
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if date == t.day.Date {
		d := t.day
		d.Segments = append([]Segment{}, d.Segments...)
		d.Events = append([]Event{}, d.Events...)
		return d, nil
	}
	return t.load(date), nil
}

func (t *Tracker) event(typ string, now time.Time) {
	t.day.Events = append(t.day.Events, Event{now.UnixMilli(), typ})
}

func (t *Tracker) stop(typ string, now time.Time) {
	t.event(typ, now)
	t.ended = typ
	t.mode, t.current, t.open, t.idle, t.since = "off", "", nil, false, now
	t.save(now)
}

func (t *Tracker) Action(a string, now time.Time) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.step(now)
	switch {
	case a == "start" && t.mode == "off":
		if t.link.Token == "" {
			return errUnlinked
		}
		_, end, ok := t.shift(now)
		if !ok {
			return errors.New("إنت بره مواعيد الدوام دلوقتي، فالمتابعة مش هتشتغل")
		}
		if d := t.shiftDate(now); d != t.day.Date {
			t.day = t.load(d)
		}
		t.mode, t.shiftEnd, t.idle, t.since = "working", end, false, now
		t.event("start", now)
		t.ended = ""
	case a == "break" && t.mode == "working":
		t.mode, t.current, t.open, t.idle, t.since = "break", "", nil, false, now
		t.event("break", now)
	case a == "resume" && t.mode == "break":
		t.mode, t.since = "working", now
		t.event("resume", now)
	case a == "end" && t.mode != "off":
		t.stop("end", now)
	default:
		return errors.New("الخطوة دي مش متاحة دلوقتي")
	}
	t.last = now
	t.save(now)
	return nil
}

func (t *Tracker) SetSettings(s Settings, now time.Time) error {
	s.Name = strings.TrimSpace(s.Name)
	if r := []rune(s.Name); len(r) > 60 {
		s.Name = string(r[:60])
	}
	if !hhmm.MatchString(s.Start) || !hhmm.MatchString(s.End) || s.Start == s.End {
		return errors.New("اكتب مواعيد دوام صحيحة")
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	t.set = s
	if t.mode != "off" {
		if _, end, ok := t.shift(now); ok {
			t.shiftEnd = end
		} else {
			t.stop("auto", now)
		}
	}
	return writeFile(filepath.Join(t.dir, "settings.json"), s)
}

func (t *Tracker) add(kind, app string, from, to time.Time) {
	a, b := from.UnixMilli(), to.UnixMilli()
	if b <= a {
		return
	}
	if n := len(t.day.Segments); n > 0 {
		l := &t.day.Segments[n-1]
		if l.Kind == kind && l.App == app && a-l.End < 1500 {
			l.End = b
			return
		}
	}
	t.day.Segments = append(t.day.Segments, Segment{kind, app, a, b})
}

// step accounts for the time since the previous step, and enforces the shift end.
func (t *Tracker) step(now time.Time) {
	if t.mode == "off" {
		t.last = now
		return
	}
	upto := now
	if upto.After(t.shiftEnd) {
		upto = t.shiftEnd
	}
	if d := upto.Sub(t.last); d > 0 && (d <= maxGap || t.mode == "break") {
		if t.mode == "break" {
			t.add("break", "", t.last, upto)
		} else if t.idle {
			t.add("idle", "", t.last, upto)
		} else {
			// الوقت اللي فات بيتحسب على البرنامج اللي كان مفتوح
			if t.current != "" {
				t.add("app", t.current, t.last, upto)
			} else {
				t.add("app", noApp, t.last, upto)
			}
		}
	}
	t.last = now
	if !now.Before(t.shiftEnd) {
		t.stop("auto", t.shiftEnd)
	}
}

func (t *Tracker) Tick(now time.Time) {
	t.mu.Lock()
	working := t.mode == "working" && now.Before(t.shiftEnd)
	t.mu.Unlock()
	var cur string
	var open []string
	idle := false
	// أسماء البرامج بتتقري بس والموظف في وضع الشغل
	if working {
		cur, open = t.fg(), t.opened()
		idle = t.idleFor() >= idleAfter || cur == lockedApp
		if cur == "" {
			cur = noApp
		}
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if working && t.mode == "working" && t.current == "" {
		t.current = cur // أول قراءة بعد البداية أو البريك
	}
	t.step(now)
	if t.mode == "working" && working {
		t.current, t.open = cur, open
		if idle != t.idle {
			t.idle, t.since = idle, now
		}
	}
	if t.mode != "off" && t.emp == 0 && now.Sub(t.empGone) > graceGone {
		t.stop("closed", now)
	}
	if t.mode != "off" && now.Sub(t.saved) > 15*time.Second {
		t.save(now)
	}
}

func (t *Tracker) connect(emp bool, n int) {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := time.Now()
	t.all += n
	if t.all == 0 {
		t.allGone = now
	}
	if emp {
		t.emp += n
		if t.emp == 0 {
			t.empGone = now
		}
	}
}

func (t *Tracker) Loop(quit func()) {
	for now := range time.Tick(2 * time.Second) {
		t.Tick(now)
		t.mu.Lock()
		idle := t.all == 0 && t.mode == "off" && now.Sub(t.allGone) > idleQuit
		t.mu.Unlock()
		if idle {
			quit()
			return
		}
	}
}

func (t *Tracker) State(now time.Time) State {
	t.mu.Lock()
	defer t.mu.Unlock()
	_, _, in := t.shift(now)
	if t.mode == "off" {
		if d := t.shiftDate(now); d != t.day.Date {
			t.day = t.load(d)
		}
	}
	s := State{Mode: t.mode, Current: t.current, Open: append([]string{}, t.open...), InShift: in, Now: now.UnixMilli(), Date: t.day.Date, Settings: t.set, Linked: t.link.Token != "", SyncErr: t.syncErr, Site: server}
	s.Idle = t.idle
	if t.mode != "off" {
		s.SinceMs = t.since.UnixMilli()
	}
	if !t.synced.IsZero() {
		s.SyncedMs = t.synced.UnixMilli()
	}
	if t.mode != "off" {
		s.ShiftEndMs = t.shiftEnd.UnixMilli()
	}
	for _, g := range t.day.Segments {
		if g.Kind == "break" {
			s.BreakMs += g.End - g.Start
		} else if g.Kind == "idle" {
			s.IdleMs += g.End - g.Start
		} else {
			s.WorkMs += g.End - g.Start
		}
	}
	return s
}
