@echo off
rem Opens the Nostra wallet. Needs Node.js 22 or newer (nodejs.org).
cd /d "%~dp0"
node start.mjs %*
pause
