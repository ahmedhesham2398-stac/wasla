Target amd64-unicode
Unicode true
!include "MUI2.nsh"
Name "وصلة"
OutFile "dist/Wasla-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Wasla"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "0.3.0.0"
VIAddVersionKey "ProductName" "Wasla"
VIAddVersionKey "FileDescription" "Wasla Setup"
VIAddVersionKey "FileVersion" "0.3.0"
VIAddVersionKey "LegalCopyright" "Wasla"
!define MUI_ICON "dist/wasla.ico"
!define MUI_UNICON "dist/wasla.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Wasla.exe"
!define MUI_FINISHPAGE_RUN_TEXT "افتح وصلة دلوقتي"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"
!define UK "Software\Microsoft\Windows\CurrentVersion\Uninstall\Wasla"
Section
  nsExec::Exec 'taskkill /F /IM Wasla.exe'
  Sleep 500
  SetOutPath "$INSTDIR"
  File "dist/Wasla.exe"
  File /oname=Font-License-OFL.txt "dist/OFL.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\وصلة.lnk" "$INSTDIR\Wasla.exe"
  CreateShortcut "$SMPROGRAMS\وصلة.lnk" "$INSTDIR\Wasla.exe"
  WriteRegStr HKCU "${UK}" "DisplayName" "وصلة"
  WriteRegStr HKCU "${UK}" "DisplayIcon" "$INSTDIR\Wasla.exe"
  WriteRegStr HKCU "${UK}" "DisplayVersion" "0.3.0"
  WriteRegStr HKCU "${UK}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UK}" "NoModify" 1
  WriteRegDWORD HKCU "${UK}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM Wasla.exe'
  Sleep 500
  Delete "$INSTDIR\Wasla.exe"
  Delete "$INSTDIR\Font-License-OFL.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\وصلة.lnk"
  Delete "$SMPROGRAMS\وصلة.lnk"
  RMDir /r "$APPDATA\Wasla"
  DeleteRegKey HKCU "${UK}"
SectionEnd
