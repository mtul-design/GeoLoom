@echo off
setlocal
cd /d "%~dp0" || exit /b 1
python -X utf8 pilot.py --route flight --seconds 20 --present
pause
