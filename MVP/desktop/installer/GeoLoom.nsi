Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
ShowInstDetails nevershow
ShowUninstDetails nevershow
RequestExecutionLevel user

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "1.0.0"
!endif
!ifndef VERSION_QUAD
  !define VERSION_QUAD "1.0.0.0"
!endif

!define APP_NAME "GeoLoom"
!define APP_EXE "GeoLoom.exe"
!define WEBVIEW2_CLIENT "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define REPO_URL "https://github.com/mtul-design/GeoLoom"
!define PROJECT_DIR "${__FILEDIR__}\..\.."
!define ICON_FILE "${PROJECT_DIR}\app\GeoLoom.ico"
!define PUBLISH_DIR "${PROJECT_DIR}\artifacts\publish"
!define BOOTSTRAPPER_FILE "${PROJECT_DIR}\artifacts\tools\MicrosoftEdgeWebview2Setup.exe"
!define OUTFILE "${PROJECT_DIR}\artifacts\GeoLoom-Setup-${APP_VERSION}.exe"

Name "${APP_NAME} ${APP_VERSION}"
Caption "Установка ${APP_NAME} ${APP_VERSION}"
BrandingText "${APP_NAME}"
Icon "${ICON_FILE}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\GeoLoom"
InstallDirRegKey HKCU "Software\GeoLoom" "InstallDir"

VIProductVersion "${VERSION_QUAD}"
VIAddVersionKey "ProductName" "GeoLoom"
VIAddVersionKey "FileDescription" "GeoLoom — настольный атлас"
VIAddVersionKey "CompanyName" "GeoLoom"
VIAddVersionKey "FileVersion" "${VERSION_QUAD}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © GeoLoom"

!define MUI_ABORTWARNING
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_WELCOMEPAGE_TITLE "Установка ${APP_NAME} ${APP_VERSION}"
!define MUI_WELCOMEPAGE_TEXT "GeoLoom устанавливается для текущего пользователя — права администратора не нужны.$\r$\n$\r$\nВ комплект входит всё необходимое для запуска без .NET. Если в системе нет Microsoft Edge WebView2 Runtime, установщик скачает и установит его.$\r$\n$\r$\nНажмите «Далее»."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "GeoLoom установлен"
!define MUI_FINISHPAGE_TEXT "GeoLoom ${APP_VERSION} установлен.$\r$\n$\r$\nЯрлыки добавлены в меню «Пуск» и на рабочий стол. Профиль пользователя хранится отдельно в %LOCALAPPDATA%\GeoLoom\Desktop и не удаляется при удалении программы."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить GeoLoom"
!define MUI_FINISHPAGE_LINK "GeoLoom на GitHub"
!define MUI_FINISHPAGE_LINK_LOCATION "${REPO_URL}"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Function CheckWebView2
  StrCpy $0 0
  SetRegView 64
  ReadRegStr $1 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_CLIENT}" "pv"
  ${If} $1 != ""
  ${AndIf} $1 != "0.0.0.0"
    StrCpy $0 1
    Goto check_done
  ${EndIf}
  ReadRegStr $1 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_CLIENT}" "pv"
  ${If} $1 != ""
  ${AndIf} $1 != "0.0.0.0"
    StrCpy $0 1
    Goto check_done
  ${EndIf}
  ReadRegStr $1 HKCU "Software\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_CLIENT}" "pv"
  ${If} $1 != ""
  ${AndIf} $1 != "0.0.0.0"
    StrCpy $0 1
    Goto check_done
  ${EndIf}
  ReadRegStr $1 HKCU "Software\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_CLIENT}" "pv"
  ${If} $1 != ""
  ${AndIf} $1 != "0.0.0.0"
    StrCpy $0 1
  ${EndIf}
  check_done:
  SetRegView 32
FunctionEnd

Section "GeoLoom" SecMain
  DetailPrint "Проверка запущенных копий GeoLoom…"
  nsExec::ExecToStack 'cmd /c tasklist /FI "IMAGENAME eq GeoLoom.exe" /NH /FO CSV | find /I "GeoLoom.exe"'
  Pop $0
  Pop $1
  ${If} $0 == 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "GeoLoom уже запущен. Закройте его и запустите установщик снова." /SD IDOK
    Abort
  ${EndIf}

  DetailPrint "Проверка Microsoft Edge WebView2 Runtime…"
  Call CheckWebView2
  ${If} $0 == 0
    InitPluginsDir
    File /oname=$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe "${BOOTSTRAPPER_FILE}"
    DetailPrint "Установка Microsoft Edge WebView2 Runtime…"
    ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install' $2
    Call CheckWebView2
    ${If} $0 == 0
      MessageBox MB_OK|MB_ICONSTOP "Не удалось установить Microsoft Edge WebView2 Runtime (код $2).$\r$\n$\r$\nПроверьте подключение к интернету и запустите установщик снова.$\r$\nИли установите Runtime вручную: https://go.microsoft.com/fwlink/p/?LinkId=2124703" /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}

  SetOutPath "$INSTDIR"
  SetDetailsPrint none
  File /r "${PUBLISH_DIR}\*.*"
  SetDetailsPrint textonly
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\GeoLoom"
  CreateShortCut "$SMPROGRAMS\GeoLoom\GeoLoom.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortCut "$SMPROGRAMS\GeoLoom\Удалить GeoLoom.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\GeoLoom.lnk" "$INSTDIR\${APP_EXE}"

  WriteRegStr HKCU "Software\GeoLoom" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "DisplayName" "GeoLoom ${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "Publisher" "GeoLoom"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "DisplayIcon" "$INSTDIR\${APP_EXE},0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "URLInfoAbout" "${REPO_URL}"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\GeoLoom.lnk"
  Delete "$SMPROGRAMS\GeoLoom\GeoLoom.lnk"
  Delete "$SMPROGRAMS\GeoLoom\Удалить GeoLoom.lnk"
  RMDir "$SMPROGRAMS\GeoLoom"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GeoLoom"
  DeleteRegKey HKCU "Software\GeoLoom"
  !include "${PROJECT_DIR}\artifacts\uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DetailPrint "Профиль пользователя сохранён в $LOCALAPPDATA\GeoLoom\Desktop"
SectionEnd
