@echo off
setlocal
set "WEBVIEW2_USER_DATA_FOLDER=%LOCALAPPDATA%\GeoLoom\TileRetentionTest"
if not exist "%~dp0GeoLoom.exe" (
  echo Place this launcher next to GeoLoom.exe in the test build.
  exit /b 1
)
start "" "%~dp0GeoLoom.exe"
