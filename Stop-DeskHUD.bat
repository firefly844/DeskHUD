@echo off
setlocal
title Stop Modular Desk HUD Server
cd /d "%~dp0"

echo Stopping Modular Desk HUD server...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$procIds = @(); try { $procIds += Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { ($_.Name -eq 'powershell.exe' -or $_.Name -eq 'pwsh.exe') -and $_.CommandLine -like '*server.ps1*' } | Select-Object -ExpandProperty ProcessId } catch {}; try { $procIds += Get-NetTCPConnection -LocalPort 18765 -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess } catch {}; foreach ($line in (netstat -ano 2>$null)) { if ($line -match '(?:127\.0\.0\.1|0\.0\.0\.0):18765\s+0\.0\.0\.0:0\s+\S+\s+(\d+)') { $procIds += [int]$Matches[1] } }; $procIds = $procIds | Where-Object { $_ -and $_ -ne $PID } | Sort-Object -Unique; if ($procIds) { foreach ($id in $procIds) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; Write-Host ('  Stopped PID ' + $id) }; for ($i = 0; $i -lt 20; $i++) { $busy = (netstat -ano 2>$null | Select-String '(?:127\.0\.0\.1|0\.0\.0\.0):18765\s+0\.0\.0\.0:0'); if (-not $busy) { break }; Start-Sleep -Milliseconds 250 }; Write-Host 'Modular Desk HUD server stopped.' -ForegroundColor Green } else { Write-Host 'No running Modular Desk HUD server found.' -ForegroundColor Yellow }; Start-Sleep -Milliseconds 1200"

exit /b 0
