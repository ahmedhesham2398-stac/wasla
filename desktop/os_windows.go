package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	version  = syscall.NewLazyDLL("version.dll")
	dwmapi   = syscall.NewLazyDLL("dwmapi.dll")

	pForeground = user32.NewProc("GetForegroundWindow")
	pWndPid     = user32.NewProc("GetWindowThreadProcessId")
	pEnum       = user32.NewProc("EnumWindows")
	pEnumChild  = user32.NewProc("EnumChildWindows")
	pVisible    = user32.NewProc("IsWindowVisible")
	pTextLen    = user32.NewProc("GetWindowTextLengthW")
	pGetWindow  = user32.NewProc("GetWindow")
	pGetLong    = user32.NewProc("GetWindowLongW")
	pMsgBox     = user32.NewProc("MessageBoxW")
	pOpenProc   = kernel32.NewProc("OpenProcess")
	pImageName  = kernel32.NewProc("QueryFullProcessImageNameW")
	pVerSize    = version.NewProc("GetFileVersionInfoSizeW")
	pVerInfo    = version.NewProc("GetFileVersionInfoW")
	pVerQuery   = version.NewProc("VerQueryValueW")
	pDwmAttr    = dwmapi.NewProc("DwmGetWindowAttribute")
)

var (
	ownMu  sync.Mutex
	ownPid uint32
	names  = map[string]string{}
)

func u16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func wndPid(h uintptr) uint32 {
	var pid uint32
	pWndPid.Call(h, uintptr(unsafe.Pointer(&pid)))
	return pid
}

func exePath(pid uint32) string {
	h, _, _ := pOpenProc.Call(0x1000, 0, uintptr(pid)) // QUERY_LIMITED_INFORMATION
	if h == 0 {
		return ""
	}
	defer syscall.CloseHandle(syscall.Handle(h))
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	r, _, _ := pImageName.Call(h, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n)))
	if r == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf[:n])
}

func description(path string) string {
	p := u16(path)
	size, _, _ := pVerSize.Call(uintptr(unsafe.Pointer(p)), 0)
	if size == 0 {
		return ""
	}
	buf := make([]byte, size)
	if r, _, _ := pVerInfo.Call(uintptr(unsafe.Pointer(p)), 0, size, uintptr(unsafe.Pointer(&buf[0]))); r == 0 {
		return ""
	}
	var ptr *uint16
	var n uint32
	langs := []string{"040904b0", "040904e4", "000004b0"}
	var tr *[2]uint16
	if r, _, _ := pVerQuery.Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(u16(`\VarFileInfo\Translation`))), uintptr(unsafe.Pointer(&tr)), uintptr(unsafe.Pointer(&n))); r != 0 && n >= 4 {
		langs = append([]string{fmt.Sprintf("%04x%04x", tr[0], tr[1])}, langs...)
	}
	for _, l := range langs {
		if r, _, _ := pVerQuery.Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(u16(`\StringFileInfo\`+l+`\FileDescription`))), uintptr(unsafe.Pointer(&ptr)), uintptr(unsafe.Pointer(&n))); r != 0 && n > 1 {
			if s := strings.TrimSpace(syscall.UTF16ToString(unsafe.Slice(ptr, n))); s != "" {
				return s
			}
		}
	}
	return ""
}

func appName(pid uint32) string {
	ownMu.Lock()
	defer ownMu.Unlock()
	if pid == 0 {
		return ""
	}
	if pid == ownPid {
		return "وصلة"
	}
	p := exePath(pid)
	if p == "" {
		return "برنامج نظام"
	}
	if n, ok := names[p]; ok {
		return n
	}
	exe := strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
	n := ""
	switch strings.ToLower(exe) {
	case "lockapp", "logonui":
		n = lockedApp
	default:
		n = description(p)
	}
	if n == "" {
		n = exe
	}
	names[p] = n
	return n
}

var childPid uint32
var childCB = syscall.NewCallback(func(h, parent uintptr) uintptr {
	if p := wndPid(h); p != 0 && p != uint32(parent) {
		childPid = p
		return 0
	}
	return 1
})

// realPid: برامج Microsoft Store بتظهر جوه ApplicationFrameHost
func realPid(h uintptr) uint32 {
	pid := wndPid(h)
	if strings.EqualFold(filepath.Base(exePath(pid)), "ApplicationFrameHost.exe") {
		childPid = 0
		pEnumChild.Call(h, childCB, uintptr(pid))
		if childPid != 0 {
			return childPid
		}
	}
	return pid
}

func foregroundApp() string {
	h, _, _ := pForeground.Call()
	if h == 0 {
		return ""
	}
	return appName(realPid(h))
}

var found map[string]bool
var enumCB = syscall.NewCallback(func(h, _ uintptr) uintptr {
	if v, _, _ := pVisible.Call(h); v == 0 {
		return 1
	}
	if n, _, _ := pTextLen.Call(h); n == 0 { // الطول بس، من غير ما نقرا العنوان
		return 1
	}
	if o, _, _ := pGetWindow.Call(h, 4); o != 0 { // GW_OWNER
		return 1
	}
	if ex, _, _ := pGetLong.Call(h, ^uintptr(19)); ex&0x80 != 0 { // WS_EX_TOOLWINDOW
		return 1
	}
	var cloaked uint32
	if pDwmAttr.Find() == nil {
		pDwmAttr.Call(h, 14, uintptr(unsafe.Pointer(&cloaked)), 4)
	}
	if cloaked != 0 {
		return 1
	}
	pid := realPid(h)
	if n := appName(pid); n != "" && n != "وصلة" && !isShell(h, pid) {
		found[n] = true
	}
	return 1
})

var pLastInput = user32.NewProc("GetLastInputInfo")
var pTick = kernel32.NewProc("GetTickCount")

// idleFor: من إمتى آخر حركة ماوس أو كيبورد. التوقيت بس، من غير ما نعرف اتكتب إيه.
func idleFor() time.Duration {
	in := struct{ size, at uint32 }{size: 8}
	if r, _, _ := pLastInput.Call(uintptr(unsafe.Pointer(&in))); r == 0 {
		return 0
	}
	now, _, _ := pTick.Call()
	return time.Duration(uint32(now)-in.at) * time.Millisecond
}

var pShell = user32.NewProc("GetShellWindow")

func isShell(h uintptr, pid uint32) bool { s, _, _ := pShell.Call(); return s == h }

func openApps() []string {
	found = map[string]bool{}
	pEnum.Call(enumCB, 0)
	out := []string{}
	for n := range found {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}

func browser() string {
	for _, root := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
		for _, p := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
			f := filepath.Join(root, p)
			if _, err := os.Stat(f); root != "" && err == nil {
				return f
			}
		}
	}
	return ""
}

func openWindow(dir, url string, w, h int) {
	b := browser()
	if b == "" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		return
	}
	c := exec.Command(b, "--app="+url, "--user-data-dir="+filepath.Join(dir, "window"), fmt.Sprintf("--window-size=%d,%d", w, h),
		"--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-background-timer-throttling",
		"--disable-backgrounding-occluded-windows", "--autoplay-policy=no-user-gesture-required", "--disable-features=msSleepingTabs,msEdgeSidebarV2,Translate")
	if c.Start() != nil {
		return
	}
	pid := uint32(c.Process.Pid)
	ownMu.Lock()
	if ownPid == 0 {
		ownPid = pid
		go func() {
			c.Wait()
			ownMu.Lock()
			ownPid = 0
			ownMu.Unlock()
		}()
	} else {
		go c.Wait() // الشباك اتفتح جوه نفس العملية الأولى
	}
	ownMu.Unlock()
}

func alert(s string) {
	pMsgBox.Call(0, uintptr(unsafe.Pointer(u16(s))), uintptr(unsafe.Pointer(u16("وصلة"))), 0x30)
}
