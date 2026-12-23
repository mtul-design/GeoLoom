@echo off
setlocal
set "page=%~dp0index.html"
powershell.exe -NoProfile -Command "$url=([uri]$env:page).AbsoluteUri; Start-Process -FilePath ('%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe') -ArgumentList @('--user-data-dir='+$env:LOCALAPPDATA+'\GeoLoom\Prototype2 --no-first-run --start-maximized --app='+$url) -WindowStyle Maximized"
