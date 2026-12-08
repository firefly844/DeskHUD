param(
    [switch]$Uninstall,
    [switch]$Interactive,
    [string]$StartupDir = ""
)

$ErrorActionPreference = "Stop"

try {
    $RootDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    if ([string]::IsNullOrWhiteSpace($StartupDir)) {
        $StartupDir = [Environment]::GetFolderPath("Startup")
    }
    if ([string]::IsNullOrWhiteSpace($StartupDir) -and -not [string]::IsNullOrWhiteSpace($env:APPDATA)) {
        $StartupDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup"
    }
    if ([string]::IsNullOrWhiteSpace($StartupDir)) {
        throw "Windows-Autostart-Ordner konnte nicht ermittelt werden."
    }

    $ShortcutPath        = Join-Path $StartupDir "DeskHUD.lnk"
    $LegacyShortcutNames = @("XeneonEdgeHUD.lnk", "Start-XeneonHUD-Silent.lnk", "XeneonHUD.lnk")
    $vbsPath             = Join-Path $RootDir "Start-DeskHUD-Silent.vbs"
    $serverPath          = Join-Path $RootDir "server.ps1"

    function Remove-LegacyShortcuts {
        $removed = 0
        foreach ($legacyName in $LegacyShortcutNames) {
            $legacyPath = Join-Path $StartupDir $legacyName
            if (Test-Path -LiteralPath $legacyPath -PathType Leaf) {
                Remove-Item -LiteralPath $legacyPath -Force
                Write-Host "Veraltete Autostart-Verknüpfung entfernt: $legacyName" -ForegroundColor Yellow
                $removed++
            }
        }
        return $removed
    }

    function Install-StartupShortcut {
        if (-not (Test-Path -LiteralPath $vbsPath -PathType Leaf)) {
            throw "Start-DeskHUD-Silent.vbs nicht gefunden unter: $vbsPath"
        }
        if (-not (Test-Path -LiteralPath $serverPath -PathType Leaf)) {
            throw "server.ps1 nicht gefunden unter: $serverPath"
        }
        if (-not (Test-Path -LiteralPath $StartupDir -PathType Container)) {
            $null = New-Item -Path $StartupDir -ItemType Directory -Force
        }

        $null = Remove-LegacyShortcuts

        $wscriptPath = Join-Path $env:SystemRoot "System32\wscript.exe"
        if (-not (Test-Path -LiteralPath $wscriptPath -PathType Leaf)) {
            $wscriptPath = "wscript.exe"
        }

        $shell = New-Object -ComObject WScript.Shell
        $shortcut = $shell.CreateShortcut($ShortcutPath)
        $shortcut.TargetPath       = $wscriptPath
        $shortcut.Arguments        = "`"$vbsPath`""
        $shortcut.WorkingDirectory = $RootDir
        $shortcut.WindowStyle      = 7
        $shortcut.Description      = "Modular Desk HUD (DeskHUD) Server"
        $shortcut.Save()

        if (-not (Test-Path -LiteralPath $ShortcutPath -PathType Leaf)) {
            throw "Autostart-Verknüpfung wurde nicht erstellt: $ShortcutPath"
        }
        $verify = $shell.CreateShortcut($ShortcutPath)
        if ([string]::IsNullOrWhiteSpace($verify.Arguments) -or $verify.Arguments -notmatch 'Start-DeskHUD-Silent\.vbs') {
            throw "Autostart-Verknüpfung konnte nicht verifiziert werden: $ShortcutPath"
        }

        Write-Host ""
        Write-Host "Installiert! Modular Desk HUD (DeskHUD) startet nun automatisch mit Windows." -ForegroundColor Green
        Write-Host "Shortcut : $ShortcutPath" -ForegroundColor Gray
        Write-Host "Target   : $($verify.TargetPath)" -ForegroundColor Gray
        Write-Host "Script   : $vbsPath" -ForegroundColor Gray
    }

    function Uninstall-StartupShortcut {
        $removedAny = $false
        if (Test-Path -LiteralPath $ShortcutPath -PathType Leaf) {
            Remove-Item -LiteralPath $ShortcutPath -Force
            Write-Host "Modular Desk HUD (DeskHUD) aus dem Windows-Autostart entfernt." -ForegroundColor Yellow
            $removedAny = $true
        }
        if ((Remove-LegacyShortcuts) -gt 0) {
            $removedAny = $true
        }
        if (-not $removedAny) {
            Write-Host "Keine DeskHUD-Autostart-Verknüpfung gefunden." -ForegroundColor Gray
        }
    }

    if ($Uninstall) {
        Uninstall-StartupShortcut
        exit 0
    }

    if ($Interactive) {
        Write-Host ""
        Write-Host "==================================================" -ForegroundColor Cyan
        Write-Host "  Modular Desk HUD (DeskHUD) — Windows Autostart" -ForegroundColor White
        Write-Host "==================================================" -ForegroundColor Cyan
        Write-Host "  DeskHUD-Ordner  : $RootDir" -ForegroundColor Gray
        Write-Host "  Autostart-Ordner: $StartupDir" -ForegroundColor Gray

        $hasCurrent = Test-Path -LiteralPath $ShortcutPath -PathType Leaf
        if ($hasCurrent) {
            $wsRead = New-Object -ComObject WScript.Shell
            $curSc  = $wsRead.CreateShortcut($ShortcutPath)
            Write-Host "  Aktueller Status: Installiert (DeskHUD.lnk)" -ForegroundColor Green
            Write-Host "    Args   : $($curSc.Arguments)" -ForegroundColor DarkGray
            Write-Host "    WorkDir: $($curSc.WorkingDirectory)" -ForegroundColor DarkGray
        } else {
            Write-Host "  Aktueller Status: Nicht installiert" -ForegroundColor Yellow
        }

        $foundLegacy = @()
        foreach ($legacyName in $LegacyShortcutNames) {
            if (Test-Path -LiteralPath (Join-Path $StartupDir $legacyName) -PathType Leaf) {
                $foundLegacy += $legacyName
            }
        }
        if ($foundLegacy.Count -gt 0) {
            Write-Host ("  Altlasten       : " + ($foundLegacy -join ", ") + " (werden entfernt)") -ForegroundColor Yellow
        }

        Write-Host ""
        Write-Host "  [1] Autostart installieren / aktualisieren (Standard bei Enter)" -ForegroundColor White
        Write-Host "  [2] Autostart entfernen" -ForegroundColor White
        Write-Host "  [0] Abbrechen" -ForegroundColor Gray
        Write-Host ""

        $choice = Read-Host "Auswahl [1/2/0]"
        if ($null -eq $choice) { $choice = "" }
        $choice = $choice.Trim()

        if ([string]::IsNullOrEmpty($choice) -or $choice -eq "1") {
            Install-StartupShortcut
            exit 0
        } elseif ($choice -eq "2") {
            Uninstall-StartupShortcut
            exit 0
        } elseif ($choice -eq "0") {
            Write-Host "Abgebrochen." -ForegroundColor Gray
            exit 0
        } else {
            Write-Host "Ungültige Auswahl: '$choice'. Bitte 1, 2 oder 0 eingeben." -ForegroundColor Red
            exit 1
        }
    }

    Install-StartupShortcut
    exit 0
} catch {
    Write-Host ("Fehler beim Einrichten des Autostarts: " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
