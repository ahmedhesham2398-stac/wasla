//go:build !windows && !darwin

package main

import (
	"os"
	"strings"
	"time"
)

// نسخة اختبار فقط: بتقرا أسماء برامج وهمية من ملف.
func foregroundApp() string {
	b, _ := os.ReadFile(os.Getenv("WASLA_FAKE"))
	return strings.SplitN(strings.TrimSpace(string(b)), "\n", 2)[0]
}
func idleFor() time.Duration {
	b, _ := os.ReadFile(os.Getenv("WASLA_FAKE") + ".idle")
	d, _ := time.ParseDuration(strings.TrimSpace(string(b)))
	return d
}
func openApps() []string {
	b, _ := os.ReadFile(os.Getenv("WASLA_FAKE"))
	return strings.Split(strings.TrimSpace(string(b)), "\n")
}
func openWindow(dir, url string, w, h int) {}
func alert(s string)                       { println(s) }
