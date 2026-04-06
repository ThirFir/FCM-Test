@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch-fcm-web-tester.ps1" %*
set "CODEX_LAUNCH_EXIT=%errorlevel%"
if not "%CODEX_LAUNCH_EXIT%"=="0" (
  echo.
  echo Launcher failed with exit code %CODEX_LAUNCH_EXIT%.
  echo Check ".runtime\logs\launcher-error.log" if it exists.
  echo.
  pause
)
exit /b %CODEX_LAUNCH_EXIT%
