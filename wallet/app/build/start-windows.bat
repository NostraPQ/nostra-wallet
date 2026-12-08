@echo off
rem Opens the Nostra wallet. This folder carries its own Node.js (runtime\node.exe), so nothing has to be installed.
cd /d "%~dp0"
if exist "runtime\node.exe" (
  start "Nostra Wallet" /min "runtime\node.exe" wallet\app\start.mjs --app %*
  exit /b
)
where node >nul 2>nul
if errorlevel 1 (
  echo This copy of the Nostra wallet needs Node.js 22 or newer. It is free from nodejs.org.
  pause
  exit /b 1
)
node wallet\app\start.mjs %*
pause
