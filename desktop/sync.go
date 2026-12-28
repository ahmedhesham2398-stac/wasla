package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// لينك الموقع على GitHub Pages. عنوان القاعدة بيتقري من config.json اللي عليه.
var server = "https://ahmedhesham2398-stac.github.io/wasla"

type config struct {
	URL string `json:"url"`
	Key string `json:"key"`

	Version string `json:"version"`
}

var conf config // بيتقري من goroutine واحدة في المرة (confMu)
var confMu sync.Mutex

func getConfig() (config, error) {
	confMu.Lock()
	defer confMu.Unlock()
	if conf.URL != "" {
		return conf, nil
	}
	resp, err := client.Get(server + "/config.json")
	if err != nil {
		return conf, errors.New("مفيش اتصال بالموقع، اتأكد من النت")
	}
	defer resp.Body.Close()
	var c config
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<14)).Decode(&c) != nil || c.URL == "" {
		return conf, errors.New("الموقع لسه مش جاهز")
	}
	if !strings.HasPrefix(c.URL, "https://") && !strings.HasPrefix(c.URL, "http://127.0.0.1:") {
		return conf, errors.New("إعدادات الموقع مش صحيحة")
	}
	conf = c
	return conf, nil
}

type Link struct {
	Token string `json:"token"`
	AckS  int64  `json:"ackSeg"`
	AckE  int64  `json:"ackEvent"`
}

type remote struct {
	Token, Name, ShiftStart, ShiftEnd, Error string
}

var client = &http.Client{Timeout: 20 * time.Second}
var errUnlinked = errors.New("الجهاز ده مش مربوط")

func call(fn string, body any) (remote, error) {
	var r remote
	c, err := getConfig()
	if err != nil {
		return r, err
	}
	b, _ := json.Marshal(body)
	req, err := http.NewRequest("POST", c.URL+"/rest/v1/rpc/"+fn, bytes.NewReader(b))
	if err != nil {
		return r, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("apikey", c.Key)
	resp, err := client.Do(req)
	if err != nil {
		return r, errors.New("مفيش اتصال بالموقع، اتأكد من النت")
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
	if resp.StatusCode != 200 || json.Unmarshal(raw, &r) != nil {
		return remote{}, errors.New("الموقع مش بيرد دلوقتي، جرّب كمان شوية")
	}
	if r.Error == "unlinked" {
		return r, errUnlinked
	}
	if r.Error != "" {
		return r, errors.New(r.Error)
	}
	return r, nil
}

// Chat بيبعت طلب المحادثة بمفتاح الجهاز، فالموظف بيوصل لمحادثته هو بس.
func (t *Tracker) Chat(op string, p json.RawMessage) ([]byte, error) {
	t.mu.Lock()
	tok := t.link.Token
	t.mu.Unlock()
	if tok == "" {
		return nil, errUnlinked
	}
	c, err := getConfig()
	if err != nil {
		return nil, err
	}
	if len(p) == 0 {
		p = json.RawMessage("{}")
	}
	b, _ := json.Marshal(map[string]any{"op": op, "p": p, "token": tok})
	req, err := http.NewRequest("POST", c.URL+"/rest/v1/rpc/chat", bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("apikey", c.Key)
	resp, err := client.Do(req)
	if err != nil {
		return nil, errors.New("مفيش اتصال بالموقع، اتأكد من النت")
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err == nil && resp.StatusCode == 200 {
		return raw, nil
	}
	var e struct{ Message string }
	if json.Unmarshal(raw, &e) == nil && resp.StatusCode < 500 {
		for _, r := range e.Message {
			if r >= 0x600 && r <= 0x6ff {
				return nil, errors.New(e.Message)
			}
		}
	}
	return nil, errors.New("الموقع مش بيرد دلوقتي، جرّب كمان شوية")
}

func (t *Tracker) linkPath() string { return filepath.Join(t.dir, "link.json") }

func (t *Tracker) loadLink() {
	if b, err := os.ReadFile(t.linkPath()); err == nil {
		json.Unmarshal(b, &t.link)
	}
}

func (t *Tracker) Pair(code string) error {
	code = strings.ToUpper(strings.Join(strings.Fields(strings.ReplaceAll(code, "-", "")), ""))
	host, _ := os.Hostname()
	r, err := call("device_pair", map[string]string{"code": code, "device": host})
	if err != nil {
		return err
	}
	if r.Token == "" {
		return errors.New("الموقع مش بيرد دلوقتي، جرّب كمان شوية")
	}
	now := time.Now()
	t.mu.Lock()
	// اللي اتسجل قبل الربط مش بيتبعت
	t.link = Link{Token: r.Token, AckS: now.UnixMilli(), AckE: now.UnixMilli()}
	writeFile(t.linkPath(), t.link)
	t.mu.Unlock()
	return t.SetSettings(Settings{r.Name, r.ShiftStart, r.ShiftEnd}, now)
}

type payload struct {
	Mode     string    `json:"mode"`
	Current  string    `json:"current"`
	Open     []string  `json:"open"`
	Idle     bool      `json:"idle"`
	Since    int64     `json:"since"`
	Ended    string    `json:"ended"`
	Date     string    `json:"date"`
	Segments []Segment `json:"segments"`
	Events   []Event   `json:"events"`
}

const batch = 400

// pending builds the oldest unsent batch; more=true when another one is waiting.
func (t *Tracker) pending(now time.Time) (p payload, ackS, ackE int64, more bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	p = payload{Mode: t.mode, Current: t.current, Open: append([]string{}, t.open...), Idle: t.idle, Since: t.since.UnixMilli(), Date: t.day.Date, Ended: t.ended, Segments: []Segment{}, Events: []Event{}}
	if t.since.IsZero() {
		p.Since = now.UnixMilli()
	}
	ackS, ackE = t.link.AckS, t.link.AckE
	oldest := now.AddDate(0, 0, -6).Format("2006-01-02")
	ds := t.dates()
	for i := len(ds) - 1; i >= 0; i-- {
		if ds[i] < oldest {
			continue
		}
		d := t.day
		if ds[i] != d.Date {
			d = t.load(ds[i])
		}
		for _, s := range d.Segments {
			if s.End > t.link.AckS && len(p.Segments) < batch {
				p.Segments = append(p.Segments, s)
				ackS = s.End
			} else if s.End > t.link.AckS {
				more = true
			}
		}
		for _, e := range d.Events {
			if e.At > t.link.AckE && len(p.Events) < 150 {
				p.Events = append(p.Events, e)
				ackE = e.At
			} else if e.At > t.link.AckE {
				more = true
			}
		}
		if len(p.Segments)+len(p.Events) > 0 {
			p.Date = ds[i]
			return p, ackS, ackE, more || i > 0
		}
	}
	return
}

func (t *Tracker) Sync(now time.Time) error {
	for range 20 {
		t.mu.Lock()
		tok := t.link.Token
		t.mu.Unlock()
		if tok == "" {
			return errUnlinked
		}
		p, s, e, more := t.pending(now)
		r, err := call("device_sync", map[string]any{"token": tok, "p": p})
		t.mu.Lock()
		if t.link.Token != tok {
			t.mu.Unlock()
			return nil
		}
		if err == errUnlinked {
			if t.mode != "off" {
				t.stop("closed", now)
			}
			t.link = Link{}
			os.Remove(t.linkPath())
			t.syncErr = "الجهاز اتفصل عن حسابك، اربطه تاني من الموقع"
			t.mu.Unlock()
			return err
		}
		if err != nil {
			t.syncErr = err.Error()
			t.mu.Unlock()
			return err
		}
		t.syncErr, t.synced = "", now
		t.link.AckS, t.link.AckE = s, e
		writeFile(t.linkPath(), t.link)
		same := t.set == Settings{r.Name, r.ShiftStart, r.ShiftEnd}
		t.mu.Unlock()
		if !same && r.ShiftStart != "" {
			t.SetSettings(Settings{r.Name, r.ShiftStart, r.ShiftEnd}, now)
		}
		if !more || len(p.Segments)+len(p.Events) == 0 {
			return nil
		}
	}
	return nil
}

func (t *Tracker) SyncLoop() {
	var last time.Time
	var mode string
	for now := range time.Tick(time.Second) {
		t.mu.Lock()
		linked, m := t.link.Token != "", t.mode
		if t.idle {
			m = "idle"
		}
		if m == "working" && t.current == "" {
			m = mode // استنى أول قراءة لاسم البرنامج
		}
		t.mu.Unlock()
		every := 5 * time.Minute
		if m != "off" {
			every = time.Minute
		}
		// الأدمن يشوف التغيير على طول، والتحديث العادي كل دقيقة
		if linked && (m != mode || now.Sub(last) >= every) {
			last, mode = now, m
			if t.Sync(now) != nil {
				last = now.Add(30*time.Second - every)
			}
		}
	}
}
