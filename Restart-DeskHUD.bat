@echo off
setlocal
title Restart Modular Desk HUD Server
cd /d "%~dp0"

echo Stopping existing Modular Desk HUD server...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$procIds = @(); try { $procIds += Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { ($_.Name -eq 'powershell.exe' -or $_.Name -eq 'pwsh.exe') -and $_.CommandLine -like '*server.ps1*' } | Select-Object -ExpandProperty ProcessId } catch {}; try { $procIds += Get-NetTCPConnection -LocalPort 18765 -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess } catch {}; foreach ($line in (netstat -ano 2>$null)) { if ($line -match '(?:127\.0\.0\.1|0\.0\.0\.0):18765\s+0\.0\.0\.0:0\s+\S+\s+(\d+)') { $procIds += [int]$Matches[1] } }; $procIds = $procIds | Where-Object { $_ -and $_ -ne $PID } | Sort-Object -Unique; if ($procIds) { foreach ($id in $procIds) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; Write-Host ('  Stopped PID ' + $id) }; for ($i = 0; $i -lt 20; $i++) { $busy = (netstat -ano 2>$null | Select-String '(?:127\.0\.0\.1|0\.0\.0\.0):18765\s+0\.0\.0\.0:0'); if (-not $busy) { break }; Start-Sleep -Milliseconds 250 } } else { Write-Host '  No running server found.' }"

echo Starting Modular Desk HUD server...
wscript.exe "%~dp0Start-DeskHUD-Silent.vbs"

echo Waiting for http://127.0.0.1:18765 ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok = $false; $deadline = [DateTime]::UtcNow.AddSeconds(10); while ([DateTime]::UtcNow -lt $deadline) { $c = New-Object System.Net.Sockets.TcpClient; try { $ar = $c.BeginConnect('127.0.0.1', 18765, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(300, $false) -and $c.Connected) { $c.EndConnect($ar); $ok = $true; break } } catch {} finally { $c.Close() }; Start-Sleep -Milliseconds 250 }; if ($ok) { Write-Host 'Modular Desk HUD is online at http://127.0.0.1:18765' -ForegroundColor Green; Start-Sleep -Milliseconds 1200; exit 0 } else { Write-Host 'Server did not respond on http://127.0.0.1:18765 within timeout.' -ForegroundColor Red; exit 1 }"

if errorlevel 1 (
    echo.
    echo Tip: Run Start-DeskHUD.bat to view detailed server output.
    pause
    exit /b 1
)

exit /b 0
