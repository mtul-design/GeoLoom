@echo off
setlocal
cd /d "%~dp0" || exit /b 1
python -X utf8 angle.py --route flight --seconds 20 --cold --backend d3d11 vulkan
pause
