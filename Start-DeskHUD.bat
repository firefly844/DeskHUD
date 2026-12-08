@echo off
title Modular Desk HUD Server (http://127.0.0.1:18765)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port 18765
pause
