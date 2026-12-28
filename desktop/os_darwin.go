package main

import (
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	ownMu  sync.Mutex
	ownPid int
	quoted = regexp.MustCompile(`"([^"]*)"\s*$`)
	asnRe  = regexp.MustCompile(`(ASN:0x[0-9a-f]+-0x[0-9a-f]+)-"([^"]*)"`)
	idleRe = regexp.MustCompile(`"HIDIdleTime"\s*=\s*(\d+)`)
	pidRe  = regexp.MustCompile(`"pid"\s*=\s*(\d+)`)
)

func sh(name string, args ...string) string {
	b, _ := exec.Command(name, args...).Output()
	return strings.TrimSpace(string(b))
}

// أسماء البرامج من lsappinfo: من غير عناوين شبابيك ومن غير أي إذن إضافي
func foregroundApp() string {
	asn := sh("/usr/bin/lsappinfo", "front")
	if asn == "" || strings.Contains(asn, "NULL") {
		return ""
	}
	if m := pidRe.FindStringSubmatch(sh("/usr/bin/lsappinfo", "info", "-only", "pid", asn)); m != nil {
		pid, _ := strconv.Atoi(m[1])
		ownMu.Lock()
		own := pid == ownPid
		ownMu.Unlock()
		if own {
			return "وصلة"
		}
	}
	m := quoted.FindStringSubmatch(sh("/usr/bin/lsappinfo", "info", "-only", "name", asn))
	if m == nil {
		return ""
	}
	if m[1] == "loginwindow" || m[1] == "ScreenSaverEngine" {
		return lockedApp
	}
	return m[1]
}

func openApps() []string {
	set := map[string]bool{}
	for _, m := range asnRe.FindAllStringSubmatch(sh("/usr/bin/lsappinfo", "visibleProcessList"), -1) {
		if n := strings.ReplaceAll(m[2], "_", " "); n != "" && n != "loginwindow" {
			set[n] = true
		}
	}
	out := []string{}
	for n := range set {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}

func idleFor() time.Duration {
	if m := idleRe.FindStringSubmatch(sh("/usr/sbin/ioreg", "-c", "IOHIDSystem", "-r", "-d", "1")); m != nil {
		n, _ := strconv.ParseInt(m[1], 10, 64)
		return time.Duration(n)
	}
	return 0
}

func openWindow(dir, url string, w, h int) {
	home, _ := os.UserHomeDir()
	for _, root := range []string{"/Applications/", home + "/Applications/"} {
		for _, n := range []string{"Google Chrome", "Microsoft Edge"} {
			bin := root + n + ".app/Contents/MacOS/" + n
			if _, err := os.Stat(bin); err != nil {
				continue
			}
			c := exec.Command(bin, "--app="+url, "--user-data-dir="+dir+"/window", fmt.Sprintf("--window-size=%d,%d", w, h),
				"--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-background-timer-throttling",
				"--disable-backgrounding-occluded-windows", "--autoplay-policy=no-user-gesture-required")
			if c.Start() != nil {
				continue
			}
			ownMu.Lock()
			first := ownPid == 0
			if first {
				ownPid = c.Process.Pid
			}
			ownMu.Unlock()
			go func() {
				c.Wait()
				if first {
					ownMu.Lock()
					ownPid = 0
					ownMu.Unlock()
				}
			}()
			return
		}
	}
	exec.Command("/usr/bin/open", url).Start()
}

func alert(s string) {
	exec.Command("/usr/bin/osascript", "-e", "display alert \"وصلة\" message \""+strings.ReplaceAll(s, `"`, "")+"\"").Run()
}
