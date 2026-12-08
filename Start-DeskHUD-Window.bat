@echo off
setlocal
title Modular Desk HUD (App-Fenster)
cd /d "%~dp0"
set "HUD_URL=http://127.0.0.1:18765"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $ar = $c.BeginConnect('127.0.0.1', 18765, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(300, $false) -and $c.Connected) { $c.EndConnect($ar); exit 0 } } catch {} finally { $c.Close() }; exit 1"
if errorlevel 1 (
    echo Starting Modular Desk HUD server...
    wscript.exe "%~dp0Start-DeskHUD-Silent.vbs"
    echo Waiting for %HUD_URL% ...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok = $false; $deadline = [DateTime]::UtcNow.AddSeconds(10); while ([DateTime]::UtcNow -lt $deadline) { $c = New-Object System.Net.Sockets.TcpClient; try { $ar = $c.BeginConnect('127.0.0.1', 18765, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(250, $false) -and $c.Connected) { $c.EndConnect($ar); $ok = $true; break } } catch {} finally { $c.Close() }; Start-Sleep -Milliseconds 250 }; if ($ok) { exit 0 } else { Write-Host 'Server did not respond on http://127.0.0.1:18765 within 10s.' -ForegroundColor Red; exit 1 }"
    if errorlevel 1 (
        echo.
        echo Tip: Run Start-DeskHUD.bat to view detailed server output.
        pause
        exit /b 1
    )
)

set "BROWSER_EXE="
for /f "delims=" %%I in ('where msedge.exe 2^>nul') do if not defined BROWSER_EXE set "BROWSER_EXE=%%I"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"

if not defined BROWSER_EXE (
    for /f "delims=" %%I in ('where chrome.exe 2^>nul') do if not defined BROWSER_EXE set "BROWSER_EXE=%%I"
)
if not defined BROWSER_EXE if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined BROWSER_EXE (
    start "" "%BROWSER_EXE%" --app=%HUD_URL%
) else (
    start "" "%HUD_URL%"
)
exit /b 0
