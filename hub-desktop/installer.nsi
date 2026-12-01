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
  ; an open copy would lock its files: ask the user to close it first
  FindWindow $0 "" "Finance Hub"
  StrCmp $0 0 +3
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Finance Hub باز است. لطفاً آن را ببندید و OK بزنید." IDOK +2
    Abort
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"   ; an update replaces the program files only; your data (in AppData\Roaming\Finance Hub) is not touched
  File /r "dist\win-unpacked\*.*"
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
SectionEnd

Section "Uninstall"
  ; removes the program only; the data folder (AppData\Roaming\Finance Hub) is kept so a reinstall finds everything as it was
  Delete "$DESKTOP\Finance Hub.lnk"
  RMDir /r "$SMPROGRAMS\Finance Hub"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinanceHub"
  DeleteRegKey HKCU "Software\FinanceHub"
SectionEnd
