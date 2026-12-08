# Modular Desk HUD (DeskHUD) — GitHub App-Bausteine Catalog & Installer
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Test-ValidAppId([string]$AppId) {
    if ([string]::IsNullOrWhiteSpace($AppId)) { return $false }
    return ($AppId.Trim() -match '^[a-z0-9][a-z0-9_-]{0,47}$')
}

function Normalize-GitHubRepoSpec([string]$RawRepo) {
    if ([string]::IsNullOrWhiteSpace($RawRepo)) { return "" }
    $r = $RawRepo.Trim()
    if ($r -match 'github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?$') {
        $r = $Matches[1]
    }
    $r = $r.Trim('/')
    if ($r -match '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' -and ($r -notmatch '\.\.')) {
        return $r
    }
    return ""
}

function Normalize-GitHubBranch([string]$RawBranch) {
    if ([string]::IsNullOrWhiteSpace($RawBranch)) { return "main" }
    $b = $RawBranch.Trim()
    if ($b -match '^[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*$' -and ($b -notmatch '\.\.')) {
        return $b
    }
    return "main"
}

function Compare-AppVersions([string]$VerA, [string]$VerB) {
    $aStr = if ([string]::IsNullOrWhiteSpace($VerA)) { "0" } else { $VerA.Trim() -replace '^v', '' }
    $bStr = if ([string]::IsNullOrWhiteSpace($VerB)) { "0" } else { $VerB.Trim() -replace '^v', '' }
    $aParts = @($aStr -split '\.')
    $bParts = @($bStr -split '\.')
    $maxLen = [math]::Max($aParts.Count, $bParts.Count)
    for ($i = 0; $i -lt $maxLen; $i++) {
        $av = 0
        $bv = 0
        if ($i -lt $aParts.Count) {
            $mA = [regex]::Match($aParts[$i], '^\d+')
            if ($mA.Success) { $av = [int]$mA.Value }
        }
        if ($i -lt $bParts.Count) {
            $mB = [regex]::Match($bParts[$i], '^\d+')
            if ($mB.Success) { $bv = [int]$mB.Value }
        }
        if ($av -lt $bv) { return -1 }
        if ($av -gt $bv) { return 1 }
    }
    return 0
}

function Get-LocalAppCatalog([string]$RootDir, [object[]]$InstalledApps) {
    $catPath = Join-Path $RootDir "apps-catalog.json"
    $defRepo = ""
    $defBranch = "main"
    $entries = New-Object System.Collections.Generic.List[object]

    if (Test-Path -LiteralPath $catPath -PathType Leaf) {
        try {
            $raw = [System.IO.File]::ReadAllText($catPath, [System.Text.Encoding]::UTF8)
            $parsed = $raw | ConvertFrom-Json
            if ($null -ne $parsed) {
                if ($null -ne $parsed.PSObject.Properties["defaultRepo"] -and $parsed.defaultRepo) {
                    $defRepo = [string]$parsed.defaultRepo
                }
                if ($null -ne $parsed.PSObject.Properties["defaultBranch"] -and $parsed.defaultBranch) {
                    $defBranch = [string]$parsed.defaultBranch
                }
                if ($null -ne $parsed.PSObject.Properties["apps"] -and $null -ne $parsed.apps) {
                    foreach ($item in @($parsed.apps)) {
                        if ($null -eq $item -or [string]::IsNullOrWhiteSpace([string]$item.id)) { continue }
                        $entries.Add($item)
                    }
                }
            }
        } catch {}
    }

    if ($entries.Count -eq 0 -and $null -ne $InstalledApps) {
        foreach ($a in $InstalledApps) {
            $entries.Add([ordered]@{
                id             = [string]$a.id
                name           = [string]$a.name
                description    = [string]$a.description
                version        = [string]$a.version
                slot           = [string]$a.slot
                order          = [int]$a.order
                defaultEnabled = [bool]$a.defaultEnabled
                capabilities   = @($a.capabilities)
                path           = "apps/" + [string]$a.id
            })
        }
    }

    return [ordered]@{
        defaultRepo   = $defRepo
        defaultBranch = $defBranch
        apps          = @($entries.ToArray())
    }
}

function Invoke-HttpGetUtf8Text([string]$Url, [int]$TimeoutMs = 10000) {
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Method = "GET"
    $req.Timeout = $TimeoutMs
    $req.ReadWriteTimeout = $TimeoutMs
    $req.UserAgent = "DeskHUD-AppManager/1.0"
    $req.Headers["Cache-Control"] = "no-cache"
    $resp = $null
    try {
        $resp = [System.Net.HttpWebResponse]$req.GetResponse()
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        $txt = $sr.ReadToEnd()
        $sr.Close()
        return $txt
    } finally {
        if ($null -ne $resp) { try { $resp.Close() } catch {} }
    }
}

function Get-DeskHudAppCatalog([string]$RootDir, [object[]]$InstalledApps, [string]$RepoSpec, [string]$Branch) {
    $localCat = Get-LocalAppCatalog $RootDir $InstalledApps
    $effRepo = Normalize-GitHubRepoSpec $RepoSpec
    if ([string]::IsNullOrWhiteSpace($effRepo)) {
        $effRepo = Normalize-GitHubRepoSpec $localCat.defaultRepo
    }
    $effBranchRaw = if (-not [string]::IsNullOrWhiteSpace($Branch)) { $Branch } else { $localCat.defaultBranch }
    $effBranch = Normalize-GitHubBranch $effBranchRaw

    $installedById = @{}
    if ($null -ne $InstalledApps) {
        foreach ($inst in $InstalledApps) {
            $installedById[[string]$inst.id] = $inst
        }
    }

    $source = "local"
    $remoteError = ""
    $catalogAppsRaw = @($localCat.apps)

    if (-not [string]::IsNullOrWhiteSpace($effRepo)) {
        $rawUrl = "https://raw.githubusercontent.com/$effRepo/$effBranch/apps-catalog.json"
        try {
            $remoteJson = Invoke-HttpGetUtf8Text $rawUrl 10000
            $remoteObj = $remoteJson | ConvertFrom-Json
            if ($null -eq $remoteObj -or $null -eq $remoteObj.PSObject.Properties["apps"]) {
                throw "Ungültiges Format in apps-catalog.json"
            }
            $catalogAppsRaw = @($remoteObj.apps)
            $source = "github"
        } catch {
            $source = "local-fallback"
            $remoteError = $_.Exception.Message
        }
    }

    $seenIds = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    $merged = New-Object System.Collections.Generic.List[object]

    foreach ($cApp in $catalogAppsRaw) {
        if ($null -eq $cApp) { continue }
        $cid = ([string]$cApp.id).Trim()
        if (-not (Test-ValidAppId $cid)) { continue }
        [void]$seenIds.Add($cid)

        $instObj = if ($installedById.ContainsKey($cid)) { $installedById[$cid] } else { $null }
        $isInstalled = ($null -ne $instObj)
        $instVer = if ($isInstalled) { [string]$instObj.version } else { "" }
        $catVer  = if ($cApp.version) { [string]$cApp.version } else { "1.0.0" }
        $hasUpdate = $isInstalled -and ((Compare-AppVersions $catVer $instVer) -gt 0)
        $isEnabled = if ($isInstalled) { (Is-AppEnabled $cid $instObj.defaultEnabled) } else { $false }

        $caps = New-Object System.Collections.Generic.List[string]
        if ($null -ne $cApp.capabilities) {
            foreach ($cp in @($cApp.capabilities)) {
                $cps = [string]$cp
                if (-not [string]::IsNullOrWhiteSpace($cps)) { $caps.Add($cps.Trim()) }
            }
        }

        $merged.Add([ordered]@{
            id               = $cid
            name             = if ($cApp.name) { [string]$cApp.name } else { $cid }
            description      = if ($cApp.description) { [string]$cApp.description } else { "" }
            version          = $catVer
            installedVersion = $instVer
            installed        = $isInstalled
            updateAvailable  = $hasUpdate
            enabled          = $isEnabled
            slot             = if ($cApp.slot) { [string]$cApp.slot } else { "main" }
            order            = if ($null -ne $cApp.order) { [int]$cApp.order } else { 50 }
            capabilities     = @($caps.ToArray())
            source           = $source
        })
    }

    if ($null -ne $InstalledApps) {
        foreach ($inst in $InstalledApps) {
            if ($seenIds.Contains([string]$inst.id)) { continue }
            $merged.Add([ordered]@{
                id               = [string]$inst.id
                name             = [string]$inst.name
                description      = [string]$inst.description
                version          = [string]$inst.version
                installedVersion = [string]$inst.version
                installed        = $true
                updateAvailable  = $false
                enabled          = (Is-AppEnabled $inst.id $inst.defaultEnabled)
                slot             = [string]$inst.slot
                order            = [int]$inst.order
                capabilities     = @($inst.capabilities)
                source           = "local-only"
            })
        }
    }

    $sortedMerged = @($merged.ToArray() | Sort-Object @{ Expression = { [int]$_.order } }, @{ Expression = { [string]$_.id } })

    return [ordered]@{
        ok             = $true
        repo           = $effRepo
        branch         = $effBranch
        defaultRepo    = [string]$localCat.defaultRepo
        source         = $source
        remoteError    = $remoteError
        installedCount = if ($null -ne $InstalledApps) { $InstalledApps.Count } else { 0 }
        apps           = $sortedMerged
    }
}

function Test-ShouldPreserveAppRelativePath([string]$AppId, [string]$RelPath) {
    $norm = ($RelPath -replace '/', '\').TrimStart('\')
    if ([string]::IsNullOrWhiteSpace($norm)) { return $false }
    if ($norm -match '(^|\\)(_backups|unowned)(\\|$)') { return $true }
    if ($norm -match '\.(bak|log)$') { return $true }
    if ($norm -ieq '.discord_token' -or $norm -ieq 'tsw-api-export.json') { return $true }

    if ($AppId -ieq "calendar") {
        if ($norm -ieq "local-events.json" -or $norm -ieq "ics-cache.json") { return $true }
    }
    if ($AppId -ieq "tsw-ebula") {
        if ($norm -match '^(pak-routes|gps-tracks)(\\|$)') { return $true }
        if ($norm -match '^routes\\services\\local-.*\.json$') { return $true }
        if ($norm -match '^segments\\seg-pak-.*\.json$') { return $true }
        if ($norm -ieq "fis-defaults.json") { return $true }
        if ($norm -match '^announcements\\([^\\]+)(?:\\|$)') {
            if ($Matches[1] -ine "_default") { return $true }
        }
    }
    return $false
}

function Install-DeskHudAppFromZip([string]$ZipPath, [string]$AppId, [string]$TargetAppsDir) {
    $cleanId = if ($null -ne $AppId) { $AppId.Trim() } else { "" }
    if (-not (Test-ValidAppId $cleanId)) {
        throw "Ungültige App-ID: '$cleanId'"
    }
    if (-not (Test-Path -LiteralPath $ZipPath -PathType Leaf)) {
        throw "ZIP-Archiv nicht gefunden: $ZipPath"
    }

    $stageDir = Join-Path ([System.IO.Path]::GetTempPath()) ("deskhud-app-stage-" + [Guid]::NewGuid().ToString("N"))
    $zip = $null
    try {
        $null = New-Item -Path $stageDir -ItemType Directory -Force
        $stageFull = [System.IO.Path]::GetFullPath($stageDir).TrimEnd('\') + '\'
        $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)

        $escapedId = [regex]::Escape($cleanId)
        $entryPattern = "^(?:[^/]+/)?apps/$escapedId/(.+)$"
        $matchedCount = 0

        foreach ($entry in $zip.Entries) {
            $full = ($entry.FullName -replace '\\', '/').TrimStart('/')
            if ([string]::IsNullOrWhiteSpace($full) -or $full.EndsWith('/')) { continue }
            $m = [regex]::Match($full, $entryPattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
            if (-not $m.Success) { continue }

            $relUnix = $m.Groups[1].Value.TrimStart('/')
            if ([string]::IsNullOrWhiteSpace($relUnix)) { continue }
            $segs = $relUnix -split '/'
            $badSeg = $false
            foreach ($sg in $segs) {
                if ($sg -eq '..' -or $sg.Contains(':')) { $badSeg = $true; break }
            }
            if ($badSeg) {
                throw "Unsicherer Archivpfad abgelehnt: $relUnix"
            }

            $relWin = $relUnix -replace '/', '\'
            $destStage = [System.IO.Path]::GetFullPath((Join-Path $stageDir $relWin))
            if (-not $destStage.StartsWith($stageFull, [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "Archivpfad außerhalb des Zielordners abgelehnt: $relUnix"
            }

            $parentDir = Split-Path -Parent $destStage
            if (-not (Test-Path -LiteralPath $parentDir -PathType Container)) {
                $null = New-Item -Path $parentDir -ItemType Directory -Force
            }
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $destStage, $true)
            $matchedCount++
        }

        if ($matchedCount -eq 0) {
            throw "App '$cleanId' (apps/$cleanId/) wurde im Archiv nicht gefunden."
        }

        $manifestPath = Join-Path $stageDir "manifest.json"
        if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
            throw "manifest.json fehlt im extrahierten Baustein '$cleanId'."
        }
        $manifestObj = [System.IO.File]::ReadAllText($manifestPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        if ($null -eq $manifestObj -or [string]::IsNullOrWhiteSpace([string]$manifestObj.id)) {
            throw "Ungültige manifest.json in '$cleanId'."
        }
        if ([string]$manifestObj.id -ine $cleanId) {
            throw "manifest.id '$($manifestObj.id)' passt nicht zu '$cleanId'."
        }

        if (-not (Test-Path -LiteralPath $TargetAppsDir -PathType Container)) {
            $null = New-Item -Path $TargetAppsDir -ItemType Directory -Force
        }
        $targetAppDir = Join-Path $TargetAppsDir $cleanId
        $wasExisting = Test-Path -LiteralPath $targetAppDir -PathType Container
        if (-not $wasExisting) {
            $null = New-Item -Path $targetAppDir -ItemType Directory -Force
        }

        $copiedFiles = 0
        $preservedFiles = 0
        Get-ChildItem -LiteralPath $stageDir -Recurse -File | ForEach-Object {
            $rel = $_.FullName.Substring($stageFull.Length)
            $dest = Join-Path $targetAppDir $rel
            if ((Test-Path -LiteralPath $dest -PathType Leaf) -and (Test-ShouldPreserveAppRelativePath $cleanId $rel)) {
                $preservedFiles++
                return
            }
            $destParent = Split-Path -Parent $dest
            if (-not (Test-Path -LiteralPath $destParent -PathType Container)) {
                $null = New-Item -Path $destParent -ItemType Directory -Force
            }
            Copy-Item -LiteralPath $_.FullName -Destination $dest -Force
            $copiedFiles++
        }

        return [ordered]@{
            ok             = $true
            id             = [string]$manifestObj.id
            name           = if ($manifestObj.name) { [string]$manifestObj.name } else { $cleanId }
            version        = if ($manifestObj.version) { [string]$manifestObj.version } else { "1.0.0" }
            filesInstalled = $copiedFiles
            filesPreserved = $preservedFiles
            updated        = $wasExisting
        }
    } finally {
        if ($null -ne $zip) { try { $zip.Dispose() } catch {} }
        if (Test-Path -LiteralPath $stageDir) {
            Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

function Install-DeskHudAppFromGitHub([string]$AppId, [string]$RepoSpec, [string]$Branch, [string]$TargetAppsDir) {
    $effRepo = Normalize-GitHubRepoSpec $RepoSpec
    if ([string]::IsNullOrWhiteSpace($effRepo)) {
        throw "Bitte zuerst ein gültiges GitHub-Repo (z. B. owner/repo) angeben."
    }
    $effBranch = Normalize-GitHubBranch $Branch
    $zipUrl = "https://codeload.github.com/$effRepo/zip/refs/heads/$effBranch"
    $tmpZip = Join-Path ([System.IO.Path]::GetTempPath()) ("deskhud-gh-" + [Guid]::NewGuid().ToString("N") + ".zip")

    try {
        [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
        $wc = New-Object System.Net.WebClient
        $wc.Headers.Add("User-Agent", "DeskHUD-AppManager/1.0")
        try {
            $wc.DownloadFile($zipUrl, $tmpZip)
        } finally {
            $wc.Dispose()
        }
        return (Install-DeskHudAppFromZip $tmpZip $AppId $TargetAppsDir)
    } finally {
        if (Test-Path -LiteralPath $tmpZip) {
            Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue
        }
    }
}

function Uninstall-DeskHudApp([string]$AppId, [string]$TargetAppsDir, [object[]]$InstalledApps) {
    $cleanId = if ($null -ne $AppId) { $AppId.Trim() } else { "" }
    if (-not (Test-ValidAppId $cleanId)) {
        throw "Ungültige App-ID: '$cleanId'"
    }
    if ($null -ne $InstalledApps -and $InstalledApps.Count -le 1) {
        throw "Mindestens eine App muss installiert bleiben."
    }
    $targetDir = Join-Path $TargetAppsDir $cleanId
    if (-not (Test-Path -LiteralPath $targetDir -PathType Container)) {
        throw "App '$cleanId' ist nicht installiert."
    }
    Remove-Item -LiteralPath $targetDir -Recurse -Force
    return [ordered]@{
        ok = $true
        id = $cleanId
    }
}
