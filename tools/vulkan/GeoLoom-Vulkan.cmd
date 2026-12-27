@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "..\..\artifacts\vulkan\elev.f32" goto missing
if not exist "..\..\artifacts\vulkan\detail.rgba" goto missing
python -X utf8 pilot.py --width 1440 --height 810
if errorlevel 1 pause
exit /b
:missing
echo Local terrain data is missing. Run python tools/vulkan/scene.py and python tools/vulkan/detail.py from the repository root.
pause
exit /b 1
