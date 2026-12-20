@echo off
cd /d "%~dp0"
start "" http://localhost:4250
node serve.mjs
pause
