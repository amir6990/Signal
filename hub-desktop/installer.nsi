; Finance Hub — Windows installer (per-user: no administrator rights needed)
Unicode true
!include "MUI2.nsh"
!define APP "Finance Hub"
!ifndef VER
  !define VER "1.0.0"
!endif
Name "${APP} ${VER}"
OutFile "dist\FinanceHub-Setup-${VER}.exe"
InstallDir "$LOCALAPPDATA\Programs\Finance Hub"
InstallDirRegKey HKCU "Software\FinanceHub" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Finance Hub.exe"
!define MUI_FINISHPAGE_RUN_TEXT "اجرای Finance Hub"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Farsi"
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VER}.0"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductName" "${APP}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileDescription" "${APP} installer"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileVersion" "${VER}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "CompanyName" "Amir Darvishi"
VIAddVersionKey /LANG=${LANG_ENGLISH} "LegalCopyright" "Amir Darvishi"

Function .onInit
  ; an open copy locks its files: wait up to 10 s for a closing window and for its processes to let go of the program file,
  ; then ask (a silent install stops with an error instead)
  StrCpy $1 0
  wait:
    FindWindow $0 "Chrome_WidgetWin_1" "Finance Hub"
    StrCmp $0 0 0 busy
    IfFileExists "$INSTDIR\Finance Hub.exe" 0 done
    ClearErrors
    FileOpen $2 "$INSTDIR\Finance Hub.exe" a
    IfErrors busy
    FileClose $2
    Goto done
  busy:
    IntOp $1 $1 + 1
    IntCmp $1 20 ask 0 ask
    Sleep 500
    Goto wait
  ask:
    IfSilent 0 +2
      Abort   ; silent install with the app still open: exit code 2
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Finance Hub باز است. لطفاً آن را ببندید و OK بزنید." IDOK wait
    Abort
  done:
FunctionEnd

Var LOG
Var TRY
Function Log
  Exch $3
  FileWrite $LOG "$3$\r$\n"
  Pop $3
FunctionEnd
!macro LOG msg
  Push "${msg}"
  Call Log
!macroend

Section "Install"
  FileOpen $LOG "$TEMP\FinanceHub-install.log" w
  !insertmacro LOG "Finance Hub ${VER} install to $INSTDIR"
  SetOutPath "$INSTDIR"
  ; your data (in AppData\Roaming\Finance Hub) is never touched by an install or an update
  ; a file held for a moment (closing processes, antivirus scan) is retried, not fatal: copy in «skip if locked» mode, check, retry up to 10 times
  StrCpy $TRY 0
  copy:
    IntOp $TRY $TRY + 1
    ClearErrors
    SetOverwrite try
    File /r "dist\win-unpacked\*.*"
    IfErrors 0 copied
    !insertmacro LOG "attempt $TRY: some files could not be written yet"
    IntCmp $TRY 10 last 0 last
    Sleep 1000
    Goto copy
  last:
    SetOverwrite on
    ClearErrors
    File /r "dist\win-unpacked\*.*"
    IfErrors 0 copied
    !insertmacro LOG "failed: files still locked after 10 attempts"
    FileClose $LOG
    MessageBox MB_ICONSTOP "نصب کامل نشد: برخی فایل‌های برنامه هنوز در حال استفاده‌اند. رایانه را یک بار دوباره راه‌اندازی کنید و نصب را تکرار کنید." /SD IDOK
    Abort
  copied:
  SetOverwrite on
  !insertmacro LOG "files copied (attempt $TRY)"
  WriteUninstaller "$INSTDIR\Uninstall Finance Hub.exe"
  CreateShortCut "$DESKTOP\Finance Hub.lnk" "$INSTDIR\Finance Hub.exe" "" "$INSTDIR\Finance Hub.exe" 0
  CreateDirectory "$SMPROGRAMS\Finance Hub"
  CreateShortCut "$SMPROGRAMS\Finance Hub\Finance Hub.lnk" "$INSTDIR\Finance Hub.exe" "" "$INSTDIR\Finance Hub.exe" 0
  CreateShortCut "$SMPROGRAMS\Finance Hub\Uninstall Finance Hub.lnk" "$INSTDIR\Uninstall Finance Hub.exe"
  WriteRegStr HKCU "Software\FinanceHub" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "DisplayName" "${APP}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "Publisher" "Amir Darvishi"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "DisplayIcon" "$INSTDIR\Finance Hub.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "UninstallString" '"$INSTDIR\Uninstall Finance Hub.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "QuietUninstallString" '"$INSTDIR\Uninstall Finance Hub.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub" "NoRepair" 1
  !insertmacro LOG "shortcuts and uninstall entry written; done"
  FileClose $LOG
SectionEnd

Section "Uninstall"
  ; removes the program only; the data folder (AppData\Roaming\Finance Hub) is kept so a reinstall finds everything as it was
  Delete "$DESKTOP\Finance Hub.lnk"
  RMDir /r "$SMPROGRAMS\Finance Hub"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub"
  DeleteRegKey HKCU "Software\FinanceHub"
SectionEnd
