@echo off
cd /d "%~dp0"
start "" http://localhost:4200
node serve.mjs
pause
