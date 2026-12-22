@echo off
title Hospital HMS Launcher
echo Cleaning up old node processes...
taskkill /F /IM node.exe >nul 2>&1
timeout /t 1 /nobreak >nul
cd /d "%~dp0"
echo Starting Hospital HMS on http://localhost:5173 (API: http://127.0.0.1:3001)...
npm run dev
pause
