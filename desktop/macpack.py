import struct,zipfile,subprocess,io,os,time
# ملف واحد لإنتل و Apple Silicon
A=[(0x01000007,3,open('/tmp/w-amd64','rb').read()),(0x0100000C,0,open('/tmp/w-arm64','rb').read())]
off=1<<14;h=struct.pack('>II',0xCAFEBABE,2);body=b'';P=[]
for c,s,b in A:
    h+=struct.pack('>IIIII',c,s,off,len(b),14);P.append((off,b));off=(off+len(b)+16383)&~16383
o=bytearray(P[-1][0]+len(P[-1][1]));o[:len(h)]=h
for x,b in P:o[x:x+len(b)]=b
ic=b''
for t,n in((b'ic07',128),(b'ic08',256),(b'ic09',512)):
    p=f'/tmp/mi{n}.png'
    if subprocess.call(['rsvg-convert','-w',str(n),'web/icon.svg','-o',p],stderr=-3) if os.path.exists('/usr/bin/rsvg-convert') else 1:subprocess.check_call(['convert','-background','none','web/icon.svg','-resize',str(n),p])
    d=open(p,'rb').read();ic+=t+struct.pack('>I',len(d)+8)+d
icns=b'icns'+struct.pack('>I',len(ic)+8)+ic
pl='''<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleName</key><string>Wasla</string><key>CFBundleDisplayName</key><string>وصلة</string><key>CFBundleIdentifier</key><string>io.github.ahmedhesham2398-stac.wasla</string><key>CFBundleVersion</key><string>0.5.0</string><key>CFBundleShortVersionString</key><string>0.5.0</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleExecutable</key><string>launch</string><key>CFBundleIconFile</key><string>wasla</string><key>LSMinimumSystemVersion</key><string>12.0</string><key>NSMicrophoneUsageDescription</key><string>عشان ترد على مكالمات المسؤول وتبعت رسايل صوتية</string><key>LSUIElement</key><true/><key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array></dict></plist>'''
run='#!/bin/sh\nD="$(cd "$(dirname "$0")" && pwd)"\nnohup "$D/wasla" >/dev/null 2>&1 &\n'
txt='''وصلة لماك - نسخة تجريبية 0.3 (macOS 12 أو أحدث، ومحتاج Google Chrome أو Edge)

1. اسحب Wasla لمجلد Applications.
2. افتحه. لو ماك رفض لأن البرنامج من غير توقيع Apple: افتح System Settings ثم Privacy & Security، وانزل تحت واضغط Open Anyway. اعمل ده بس لو نزّلته من موقع وصلة نفسه.
3. اختار أدمن أو موظف.
'''
z=zipfile.ZipFile('dist/Wasla-Mac.zip','w',zipfile.ZIP_DEFLATED)
def add(n,d,m=0o644):
    i=zipfile.ZipInfo(n,time.localtime()[:6]);i.create_system=3;i.external_attr=(0o100000|m)<<16;i.compress_type=8;z.writestr(i,d)
R='Wasla.app/Contents/'
add(R+'Info.plist',pl);add(R+'MacOS/launch',run,0o755);add(R+'MacOS/wasla',bytes(o),0o755);add(R+'Resources/wasla.icns',icns);add('اقرأني.txt',txt);z.close()
open('/tmp/fat','wb').write(o)
