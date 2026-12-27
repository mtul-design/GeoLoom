@echo off
setlocal
cd /d "%~dp0" || exit /b 1
python -X utf8 pilot.py --route northwest --seconds 20 --present
pause
