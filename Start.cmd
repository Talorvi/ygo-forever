@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0node.exe" (
  "%~dp0node.exe" "%~dp0desktop.js"
) else (
  node "%~dp0desktop.js"
)
if errorlevel 1 pause
