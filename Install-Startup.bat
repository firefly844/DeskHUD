@echo off
title Modular Desk HUD (DeskHUD) - Autostart
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-Startup.ps1" -Interactive %*
pause
