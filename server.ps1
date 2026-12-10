param(
    [int]$Port = 18765,
    [string]$BindHost = ""
)

$script:ExplicitBindHost = -not [string]::IsNullOrWhiteSpace($BindHost)

$ErrorActionPreference = "Continue"
$RootDir    = Split-Path -Parent $MyInvocation.MyCommand.Path
$PublicDir  = Join-Path $RootDir "public"
$LibDir     = Join-Path $RootDir "lib"
$AppsDir    = Join-Path $RootDir "apps"
$ConfigPath = Join-Path $RootDir "config.json"
$TokenPath  = Join-Path $RootDir ".discord_token"
$script:ServerBootId = [Guid]::NewGuid().ToString("N").Substring(0, 8)

# ---------------------------------------------------------------------------
# 1. Load Core .NET / C# Bridges (MiniHttpServer + Core AudioBridge)
# ---------------------------------------------------------------------------
Add-Type -AssemblyName System.Web.Extensions

$audioCs = Get-Content -Path (Join-Path $LibDir "AudioBridge.cs") -Raw -Encoding UTF8
$httpCs  = Get-Content -Path (Join-Path $LibDir "MiniHttpServer.cs") -Raw -Encoding UTF8

if (-not ([System.Management.Automation.PSTypeName]'XeneonHud.AudioBridge').Type) {
    Add-Type -TypeDefinition $audioCs -Language CSharp
}
if (-not ([System.Management.Automation.PSTypeName]'XeneonHud.MiniHttpServer').Type) {
    Add-Type -TypeDefinition $httpCs -Language CSharp
}

$appCatalogMgrPath = Join-Path $LibDir "AppCatalogManager.ps1"
if (Test-Path -LiteralPath $appCatalogMgrPath -PathType Leaf) {
    . $appCatalogMgrPath
}

# ---------------------------------------------------------------------------
# 2. Core Configuration Persistence (Preserves All Installed App Settings)
# ---------------------------------------------------------------------------
$script:Config = [ordered]@{
    swapSides         = $false
    clock24h          = $true
    dateLocale        = "de-DE"
    language          = "auto"
    accent            = "cyan"        # cyan | blurple | emerald | amber | rose | custom
    accentCustom      = "#38bdf8"
    panelWeights      = [ordered]@{}
    stageRailWidthPct = 22
    demoMode          = $false
    lanAccess         = $false
    appsCatalogRepo   = ""
    appsCatalogBranch = "main"
    enabledApps       = [ordered]@{}
}

function Normalize-HexColor([string]$hex, [string]$fallback = "#38bdf8") {
    if ([string]::IsNullOrWhiteSpace($hex)) { return $fallback }
    $s = $hex.Trim()
    if (-not $s.StartsWith("#")) { $s = "#" + $s }
    if ($s -match '^#([0-9a-fA-F]{3})$') {
        $c = $Matches[1]
        return ("#" + $c[0] + $c[0] + $c[1] + $c[1] + $c[2] + $c[2]).ToLowerInvariant()
    }
    if ($s -match '^#[0-9a-fA-F]{6}$') {
        return $s.ToLowerInvariant()
    }
    return $fallback
}

function Normalize-AccentChoice([string]$val) {
    $a = if ($null -ne $val) { $val.Trim().ToLowerInvariant() } else { "cyan" }
    if (@("cyan", "blurple", "emerald", "amber", "rose", "custom") -contains $a) { return $a }
    return "cyan"
}

function Clamp-PanelWeight($val) {
    if ($null -eq $val) { return $null }
    $d = 0.0
    try {
        if ($val -is [string]) {
            if (-not [double]::TryParse($val.Trim(), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$d)) {
                return $null
            }
        } else {
            $d = [double]$val
        }
    } catch {
        return $null
    }
    if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { return $null }
    if ($d -lt 0.4) { $d = 0.4 }
    if ($d -gt 3.0) { $d = 3.0 }
    return [math]::Round($d, 2)
}

function Clamp-StageRailWidthPct($val, [double]$fallback = 22.0) {
    if ($null -eq $val) { return $fallback }
    $d = $fallback
    try {
        if ($val -is [string]) {
            if (-not [double]::TryParse($val.Trim(), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$d)) {
                return $fallback
            }
        } else {
            $d = [double]$val
        }
    } catch {
        return $fallback
    }
    if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { return $fallback }
    if ($d -lt 15.0) { $d = 15.0 }
    if ($d -gt 45.0) { $d = 45.0 }
    return [math]::Round($d, 1)
}

function Load-Config {
    if (Test-Path $ConfigPath) {
        try {
            $loaded = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
            foreach ($prop in $loaded.PSObject.Properties) {
                $k = $prop.Name
                if ($k -eq "enabledApps" -and $null -ne $prop.Value) {
                    $map = [ordered]@{}
                    foreach ($ep in $prop.Value.PSObject.Properties) {
                        $map[$ep.Name] = [bool]$ep.Value
                    }
                    $script:Config["enabledApps"] = $map
                } elseif ($k -eq "panelWeights" -and $null -ne $prop.Value) {
                    $wMap = [ordered]@{}
                    foreach ($wp in $prop.Value.PSObject.Properties) {
                        $cw = Clamp-PanelWeight $wp.Value
                        if ($null -ne $cw -and -not [string]::IsNullOrWhiteSpace($wp.Name)) {
                            $wMap[$wp.Name] = $cw
                        }
                    }
                    $script:Config["panelWeights"] = $wMap
                } elseif ($k -eq "stageRailWidthPct") {
                    $script:Config["stageRailWidthPct"] = Clamp-StageRailWidthPct $prop.Value 22.0
                } elseif ($k -eq "accent") {
                    $script:Config["accent"] = Normalize-AccentChoice ([string]$prop.Value)
                } elseif ($k -eq "accentCustom") {
                    $script:Config["accentCustom"] = Normalize-HexColor ([string]$prop.Value) "#38bdf8"
                } else {
                    $script:Config[$k] = $prop.Value
                }
            }
        } catch {
            Write-Warning "Could not load config.json: $($_.Exception.Message)"
        }
    }
}

function Save-Config {
    try {
        $json = $script:Config | ConvertTo-Json -Depth 6
        [System.IO.File]::WriteAllText($ConfigPath, $json, [System.Text.UTF8Encoding]::new($false))
    } catch {
        Write-Warning "Could not save config.json: $($_.Exception.Message)"
    }
}

Load-Config

if (-not $script:ExplicitBindHost) {
    $BindHost = if ([bool]$script:Config.lanAccess) { "0.0.0.0" } else { "127.0.0.1" }
}

# ---------------------------------------------------------------------------
# 3. Modular Lego App Discovery & Lifecycle Manager (apps/<id>/manifest.json)
# ---------------------------------------------------------------------------
$script:InstalledApps = @()
$script:LoadedAppIds  = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)

function Get-AppFnId([string]$appId) {
    return ($appId -replace '[^a-zA-Z0-9]+', '_')
}

function ConvertTo-StringArray($val) {
    $out = New-Object System.Collections.Generic.List[string]
    if ($null -eq $val) { return ,($out.ToArray()) }
    if ($val -is [string]) {
        if (-not [string]::IsNullOrWhiteSpace($val)) { $out.Add($val.Trim()) }
        return ,($out.ToArray())
    }
    if ($val -is [System.Collections.IEnumerable]) {
        foreach ($item in $val) {
            if ($null -ne $item) {
                $s = [string]$item
                if (-not [string]::IsNullOrWhiteSpace($s)) { $out.Add($s.Trim()) }
            }
        }
        return ,($out.ToArray())
    }
    $sOne = [string]$val
    if (-not [string]::IsNullOrWhiteSpace($sOne)) { $out.Add($sOne.Trim()) }
    return ,($out.ToArray())
}

function Is-StageSlot([string]$slotName) {
    if ([string]::IsNullOrWhiteSpace($slotName)) { return $false }
    $low = $slotName.Trim().ToLowerInvariant()
    return ($low -eq "stage" -or $low -eq "game")
}

function Test-AnyLoadedAppHasCapability([string]$cap) {
    if ([string]::IsNullOrWhiteSpace($cap)) { return $false }
    foreach ($a in $script:InstalledApps) {
        if (-not $script:LoadedAppIds.Contains($a.id)) { continue }
        if ($null -ne $a.capabilities -and ($a.capabilities -contains $cap)) { return $true }
    }
    return $false
}

function Is-AppEnabled([string]$appId, [bool]$defaultVal = $true) {
    $ea = $script:Config["enabledApps"]
    if ($null -ne $ea -and $ea.Contains($appId)) {
        return [bool]$ea[$appId]
    }
    return $defaultVal
}

function Discover-Apps {
    $found = @()
    if (Test-Path $AppsDir) {
        $dirs = Get-ChildItem -Path $AppsDir -Directory -ErrorAction SilentlyContinue | Sort-Object Name
        foreach ($d in $dirs) {
            $mPath = Join-Path $d.FullName "manifest.json"
            if (-not (Test-Path $mPath)) { continue }
            try {
                $m = [System.IO.File]::ReadAllText($mPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
                if ($null -eq $m -or [string]::IsNullOrWhiteSpace($m.id)) { continue }
                $defEn = if ($null -ne $m.PSObject.Properties["defaultEnabled"]) { [bool]$m.defaultEnabled } else { $true }
                $schemaVer = if ($null -ne $m.PSObject.Properties["schemaVersion"] -and $null -ne $m.schemaVersion) { [int]$m.schemaVersion } else { 1 }
                $rawBackends = if ($null -ne $m.PSObject.Properties["backends"] -and $null -ne $m.backends) { $m.backends } else { $m.backend }
                $rawScripts  = if ($null -ne $m.PSObject.Properties["scripts"]  -and $null -ne $m.scripts)  { $m.scripts }  else { $m.script }
                $backendsArr = ConvertTo-StringArray $rawBackends
                $stylesArr   = ConvertTo-StringArray $m.styles
                $scriptsArr  = ConvertTo-StringArray $rawScripts
                $capsArr     = ConvertTo-StringArray $m.capabilities
                $slotVal     = if ($m.slot) { [string]$m.slot } else { "main" }
                if ($capsArr.Count -eq 0) {
                    if ($m.id -eq "media" -or $m.id -eq "discord") { $capsArr = @("audio") }
                    elseif (Is-StageSlot $slotVal) { $capsArr = @("stage") }
                }
                $layoutWeight = 1.0
                if ($null -ne $m.PSObject.Properties["layoutWeight"] -and $null -ne $m.layoutWeight) {
                    try { $layoutWeight = [double]$m.layoutWeight } catch { $layoutWeight = 1.0 }
                }
                $railFlex = if ($null -ne $m.PSObject.Properties["railFlex"] -and $m.railFlex) { [string]$m.railFlex } else { "" }
                $topbarCenter = if ($null -ne $m.PSObject.Properties["topbarCenter"] -and $m.topbarCenter) { [string]$m.topbarCenter } else { "" }
                $stageView    = if ($null -ne $m.PSObject.Properties["stageView"]    -and $m.stageView)    { [string]$m.stageView }    else { "" }

                $found += [pscustomobject]@{
                    id             = [string]$m.id
                    fnId           = Get-AppFnId ([string]$m.id)
                    schemaVersion  = $schemaVer
                    name           = if ($m.name) { [string]$m.name } else { [string]$m.id }
                    description    = if ($m.description) { [string]$m.description } else { "" }
                    version        = if ($m.version) { [string]$m.version } else { "1.0.0" }
                    order          = if ($null -ne $m.order) { [int]$m.order } else { 50 }
                    slot           = $slotVal
                    layoutWeight   = $layoutWeight
                    railFlex       = $railFlex
                    capabilities   = $capsArr
                    backends       = $backendsArr
                    backend        = if ($backendsArr.Count -gt 0) { $backendsArr[0] } else { "" }
                    topbar         = if ($m.topbar) { [string]$m.topbar } else { "" }
                    topbarCenter   = $topbarCenter
                    view           = if ($m.view) { [string]$m.view } else { "" }
                    stageView      = $stageView
                    settings       = if ($m.settings) { [string]$m.settings } else { "" }
                    styles         = $stylesArr
                    scripts        = $scriptsArr
                    script         = if ($scriptsArr.Count -gt 0) { $scriptsArr[0] } else { "" }
                    defaultEnabled = $defEn
                    dir            = $d.FullName
                }
            } catch {
                Write-Warning "Failed to load manifest in $($d.FullName): $($_.Exception.Message)"
            }
        }
    }
    $script:InstalledApps = @($found | Sort-Object order, id)

    # Ensure enabledApps map contains every installed app
    if ($null -eq $script:Config["enabledApps"]) { $script:Config["enabledApps"] = [ordered]@{} }
    foreach ($a in $script:InstalledApps) {
        if (-not $script:Config["enabledApps"].Contains($a.id)) {
            $script:Config["enabledApps"][$a.id] = $a.defaultEnabled
        }
    }
}

function Sync-EnabledApps {
    foreach ($a in $script:InstalledApps) {
        $en = Is-AppEnabled $a.id $a.defaultEnabled
        $isLoaded = $script:LoadedAppIds.Contains($a.id)
        if ($en -and -not $isLoaded) {
            try {
                $initFn = "Initialize-App_$($a.fnId)"
                if (Get-Command $initFn -ErrorAction SilentlyContinue) {
                    & $initFn $a.dir
                }
                [void]$script:LoadedAppIds.Add($a.id)
            } catch {
                Write-Warning "Failed to initialize app '$($a.id)': $($_.Exception.Message)"
            }
        } elseif (-not $en -and $isLoaded) {
            $shutFn = "Shutdown-App_$($a.fnId)"
            if (Get-Command $shutFn -ErrorAction SilentlyContinue) {
                try { & $shutFn } catch {}
            }
            [void]$script:LoadedAppIds.Remove($a.id)
        }
    }
}

function Get-AppsMetadata {
    $list = @()
    foreach ($a in $script:InstalledApps) {
        $list += [ordered]@{
            id           = $a.id
            name         = $a.name
            description  = $a.description
            version      = $a.version
            order        = $a.order
            slot         = $a.slot
            layoutWeight = $a.layoutWeight
            railFlex     = $a.railFlex
            capabilities = @($a.capabilities)
            hasStageView = [bool]((Is-StageSlot $a.slot) -or -not [string]::IsNullOrWhiteSpace($a.stageView))
            enabled      = (Is-AppEnabled $a.id $a.defaultEnabled)
        }
    }
    return @($list)
}

Discover-Apps
# Dot-source installed app backends at script scope so their functions persist across HTTP loop & live toggles
foreach ($appItem in $script:InstalledApps) {
    foreach ($relBe in @($appItem.backends)) {
        if ([string]::IsNullOrWhiteSpace($relBe)) { continue }
        $bp = Join-Path $appItem.dir ($relBe -replace '/', '\')
        if (Test-Path $bp) { . $bp }
    }
}
Sync-EnabledApps

# ---------------------------------------------------------------------------
# 4. Core Audio & Public Config Builders
# ---------------------------------------------------------------------------
function Get-AudioSnapshot($mediaSnapshot) {
    $master = [XeneonHud.AudioBridge]::GetMasterAudio()
    $mic    = [XeneonHud.AudioBridge]::GetMicAudio()
    $apps   = [XeneonHud.AudioBridge]::GetAppSessions()

    $discordSession = $null
    $mediaSession   = $null
    $mediaProcName  = ""
    if ($null -ne $mediaSnapshot -and $null -ne $mediaSnapshot.active) {
        $mediaProcName = [string]$mediaSnapshot.active.processName
    }

    $appList = @()
    foreach ($a in $apps) {
        $obj = [ordered]@{
            processName = $a.ProcessName
            displayName = $a.DisplayName
            volume      = $a.Volume
            muted       = $a.Muted
            peak        = [math]::Round($a.Peak, 3)
        }
        $appList += $obj
        if ($null -eq $discordSession -and $a.ProcessName -match '^(Discord|DiscordPTB|DiscordCanary|Vesktop)$') {
            $discordSession = $obj
        }
        if ($null -eq $mediaSession -and $mediaProcName -and $a.ProcessName -ieq $mediaProcName) {
            $mediaSession = $obj
        }
    }

    return [ordered]@{
        master = [ordered]@{
            volume = $master.Volume
            muted  = $master.Muted
            peak   = [math]::Round($master.Peak, 3)
            ok     = $master.Ok
        }
        mic = [ordered]@{
            volume = $mic.Volume
            muted  = $mic.Muted
            peak   = [math]::Round($mic.Peak, 3)
            ok     = $mic.Ok
        }
        discordApp = $discordSession
        mediaApp   = $mediaSession
        apps       = @($appList)
    }
}

function Get-PublicConfig {
    $eaCopy = [ordered]@{}
    foreach ($a in $script:InstalledApps) {
        $eaCopy[$a.id] = (Is-AppEnabled $a.id $a.defaultEnabled)
    }
    $pwCopy = [ordered]@{}
    if ($null -ne $script:Config["panelWeights"]) {
        foreach ($wk in @($script:Config["panelWeights"].Keys)) {
            $cw = Clamp-PanelWeight $script:Config["panelWeights"][$wk]
            if ($null -ne $cw) { $pwCopy[$wk] = $cw }
        }
    }
    $langVal = if ($script:Config["language"]) { ([string]$script:Config["language"]).Trim().ToLowerInvariant() } else { "auto" }
    if (@("auto", "de", "en") -notcontains $langVal) { $langVal = "auto" }
    $pub = [ordered]@{
        swapSides         = [bool]$script:Config.swapSides
        clock24h          = [bool]$script:Config.clock24h
        dateLocale        = if ($script:Config["dateLocale"]) { [string]$script:Config["dateLocale"] } else { "de-DE" }
        language          = $langVal
        accent            = Normalize-AccentChoice ([string]$script:Config.accent)
        accentCustom      = Normalize-HexColor ([string]$script:Config["accentCustom"]) "#38bdf8"
        panelWeights      = $pwCopy
        stageRailWidthPct = Clamp-StageRailWidthPct $script:Config["stageRailWidthPct"] 22.0
        demoMode          = [bool]$script:Config.demoMode
        lanAccess         = [bool]$script:Config.lanAccess
        appsCatalogRepo   = if ($script:Config["appsCatalogRepo"]) { [string]$script:Config["appsCatalogRepo"] } else { "" }
        appsCatalogBranch = if ($script:Config["appsCatalogBranch"]) { [string]$script:Config["appsCatalogBranch"] } else { "main" }
        enabledApps       = $eaCopy
    }
    foreach ($a in $script:InstalledApps) {
        if (-not $script:LoadedAppIds.Contains($a.id)) { continue }
        $cfgFn = "Get-AppPublicConfig_$($a.fnId)"
        if (Get-Command $cfgFn -ErrorAction SilentlyContinue) {
            & $cfgFn $pub
        }
    }
    return $pub
}

# ---------------------------------------------------------------------------
# 5. Server-Side Lego HTML Assembly (Zero Flicker, Zero Unused Assets!)
# ---------------------------------------------------------------------------
function Build-AssembledIndexHtml {
    $tplPath = Join-Path $PublicDir "index.html"
    $html = [System.IO.File]::ReadAllText($tplPath, [System.Text.Encoding]::UTF8)

    $verStamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $stylesSb       = New-Object System.Text.StringBuilder
    $topbarSb       = New-Object System.Text.StringBuilder
    $topbarCenterSb = New-Object System.Text.StringBuilder
    $mainViewsSb    = New-Object System.Text.StringBuilder
    $stageViewsSb   = New-Object System.Text.StringBuilder
    $settingsSb     = New-Object System.Text.StringBuilder
    $scriptsSb      = New-Object System.Text.StringBuilder
    $enabledIds     = @()
    $mainAppCount   = 0
    $stageViewCount = 0

    foreach ($a in $script:InstalledApps) {
        if (-not (Is-AppEnabled $a.id $a.defaultEnabled)) { continue }
        $enabledIds += $a.id
        foreach ($relCss in @($a.styles)) {
            if ([string]::IsNullOrWhiteSpace($relCss)) { continue }
            $p = Join-Path $a.dir ($relCss -replace '/', '\')
            if (Test-Path $p) {
                $mt = ([DateTimeOffset](Get-Item $p).LastWriteTimeUtc).ToUnixTimeSeconds()
                $urlCss = ($relCss -replace '\\', '/').TrimStart('/')
                [void]$stylesSb.AppendLine("  <link rel=`"stylesheet`" href=`"/apps/$($a.id)/$($urlCss)?v=$mt`" />")
            }
        }
        if ($a.topbar) {
            $p = Join-Path $a.dir ($a.topbar -replace '/', '\')
            if (Test-Path $p) {
                [void]$topbarSb.AppendLine([System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8))
            }
        }
        if ($a.topbarCenter) {
            $p = Join-Path $a.dir ($a.topbarCenter -replace '/', '\')
            if (Test-Path $p) {
                [void]$topbarCenterSb.AppendLine([System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8))
            }
        }
        if ($a.view) {
            $p = Join-Path $a.dir ($a.view -replace '/', '\')
            if (Test-Path $p) {
                $viewHtml = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
                if (Is-StageSlot $a.slot) {
                    [void]$stageViewsSb.AppendLine($viewHtml)
                    $stageViewCount++
                } else {
                    $pwMap = $script:Config["panelWeights"]
                    $hasCustomW = ($null -ne $pwMap -and $pwMap.Contains($a.id))
                    $effW = if ($hasCustomW) { Clamp-PanelWeight $pwMap[$a.id] } else { Clamp-PanelWeight $a.layoutWeight }
                    if ($null -eq $effW) { $effW = 1.0 }
                    $wStr = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "{0}", $effW)
                    $rfStr = if ($hasCustomW) { "$wStr 1 0" } elseif (-not [string]::IsNullOrWhiteSpace($a.railFlex)) { $a.railFlex } else { "1 1 0" }
                    $slotCls = if ($hasCustomW) { "hud-slot-item has-custom-weight" } else { "hud-slot-item" }
                    if ($html.Contains("<!-- APP_MAIN_VIEWS -->")) {
                        [void]$mainViewsSb.AppendLine("        <div class=`"$slotCls`" data-app-id=`"$($a.id)`" style=`"--panel-weight: $wStr; --rail-flex: $rfStr;`">")
                        [void]$mainViewsSb.AppendLine($viewHtml)
                        [void]$mainViewsSb.AppendLine("        </div>")
                    } else {
                        [void]$stageViewsSb.AppendLine($viewHtml)
                    }
                    $mainAppCount++
                }
            }
        }
        if ($a.stageView) {
            $p = Join-Path $a.dir ($a.stageView -replace '/', '\')
            if (Test-Path $p) {
                [void]$stageViewsSb.AppendLine([System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8))
                $stageViewCount++
            }
        }
        if ($a.settings) {
            $p = Join-Path $a.dir ($a.settings -replace '/', '\')
            if (Test-Path $p) {
                [void]$settingsSb.AppendLine([System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8))
            }
        }
        foreach ($relJs in @($a.scripts)) {
            if ([string]::IsNullOrWhiteSpace($relJs)) { continue }
            $p = Join-Path $a.dir ($relJs -replace '/', '\')
            if (Test-Path $p) {
                $mt = ([DateTimeOffset](Get-Item $p).LastWriteTimeUtc).ToUnixTimeSeconds()
                $urlJs = ($relJs -replace '\\', '/').TrimStart('/')
                [void]$scriptsSb.AppendLine("  <script src=`"/apps/$($a.id)/$($urlJs)?v=$mt`"></script>")
            }
        }
    }

    $metaList = @(Get-AppsMetadata)
    if ($metaList.Count -eq 0) {
        $appsJson = "[]"
    } else {
        $appsJson = ($metaList | ConvertTo-Json -Depth 4 -Compress)
        if ([string]::IsNullOrWhiteSpace($appsJson)) {
            $appsJson = "[]"
        } elseif (-not $appsJson.StartsWith("[")) {
            $appsJson = "[$appsJson]"
        }
    }
    $bootScript = "<script>window.__DESKHUD_APPS__ = $appsJson; window.__XENEON_APPS__ = window.__DESKHUD_APPS__;</script>"

    $rootClasses = @("hud-root", "main-count-$mainAppCount")
    foreach ($eid in $enabledIds) { $rootClasses += ("app-" + $eid) }
    if ($enabledIds.Count -eq 0) { $rootClasses += "no-apps-enabled" }
    if ($enabledIds.Count -eq 1) { $rootClasses += "single-app-mode" }
    if ($mainAppCount -ge 2) { $rootClasses += "has-multi-main" }
    if ($stageViewCount -ge 1) { $rootClasses += "has-stage-apps" }
    $coreCssVer = if (Test-Path (Join-Path $PublicDir "core.css")) { ([DateTimeOffset](Get-Item (Join-Path $PublicDir "core.css")).LastWriteTimeUtc).ToUnixTimeSeconds() } else { $verStamp }
    $coreJsVer  = if (Test-Path (Join-Path $PublicDir "core.js"))  { ([DateTimeOffset](Get-Item (Join-Path $PublicDir "core.js")).LastWriteTimeUtc).ToUnixTimeSeconds() }  else { $verStamp }

    $railPct = Clamp-StageRailWidthPct $script:Config["stageRailWidthPct"] 22.0
    $railPctStr = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "{0}%", $railPct)
    $html = $html.Replace("{{CORE_CSS_VER}}", [string]$coreCssVer)
    $html = $html.Replace("{{CORE_JS_VER}}", [string]$coreJsVer)
    $html = $html.Replace("{{HUD_ROOT_CLASSES}}", ($rootClasses -join " "))
    $html = $html.Replace("{{HUD_ROOT_STYLE}}", "--stage-rail-w: $railPctStr;")
    $html = $html.Replace("<!-- APP_BOOT_META -->", $bootScript)
    $html = $html.Replace("<!-- APP_STYLES -->", $stylesSb.ToString().TrimEnd())
    $html = $html.Replace("<!-- APP_TOPBAR_BUTTONS -->", $topbarSb.ToString().TrimEnd())
    $html = $html.Replace("<!-- APP_TOPBAR_CENTER -->", $topbarCenterSb.ToString().TrimEnd())
    $html = $html.Replace("<!-- APP_MAIN_VIEWS -->", $mainViewsSb.ToString().TrimEnd())
    $html = $html.Replace("<!-- APP_STAGE_VIEWS -->", $stageViewsSb.ToString().TrimEnd())
    $html = $html.Replace("<!-- APP_SETTINGS_SECTIONS -->", $settingsSb.ToString().TrimEnd())
    $html = $html.Replace("<!-- APP_SCRIPTS -->", $scriptsSb.ToString().TrimEnd())
    return $html
}

# ---------------------------------------------------------------------------
# 6. HTTP Server Loop
# ---------------------------------------------------------------------------
$MimeTypes = @{
    ".html"        = "text/html; charset=utf-8"
    ".css"         = "text/css; charset=utf-8"
    ".js"          = "application/javascript; charset=utf-8"
    ".json"        = "application/json; charset=utf-8"
    ".webmanifest" = "application/manifest+json; charset=utf-8"
    ".svg"         = "image/svg+xml"
    ".png"         = "image/png"
    ".jpg"         = "image/jpeg"
    ".ico"         = "image/x-icon"
}

$AllowedAppAssetExts = @(".html", ".css", ".js", ".json", ".svg", ".png", ".jpg", ".ico")

function Send-Response($ctx, [int]$statusCode, [byte[]]$bytes, [string]$contentType, [string]$cacheControl = "no-store") {
    $ctx.Send($statusCode, $bytes, $contentType, $cacheControl)
}

function Send-Json($ctx, $obj, [int]$statusCode = 200) {
    $json = $obj | ConvertTo-Json -Depth 8 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    Send-Response $ctx $statusCode $bytes "application/json; charset=utf-8" "no-store"
}

function Read-JsonBody($request) {
    if ([string]::IsNullOrWhiteSpace($request.BodyText)) { return $null }
    return ($request.BodyText | ConvertFrom-Json)
}

function Get-LanIPv4Addresses {
    $candidates = New-Object System.Collections.Generic.List[object]
    $virtualRx = 'vEthernet|WSL|Hyper-V|VirtualBox|VMware|ZeroTier|Tailscale|Loopback|Npcap'
    try {
        $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
        foreach ($nic in $nics) {
            if ($null -eq $nic) { continue }
            if ($nic.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
            if ($nic.NetworkInterfaceType -eq [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback) { continue }

            $name = [string]$nic.Name
            $desc = [string]$nic.Description
            $isVirtual = ($name -match $virtualRx) -or ($desc -match $virtualRx)
            $tier = if ($isVirtual) { 1 } else { 0 }

            $ipProps = $null
            try { $ipProps = $nic.GetIPProperties() } catch { continue }
            if ($null -eq $ipProps -or $null -eq $ipProps.UnicastAddresses) { continue }

            foreach ($ua in $ipProps.UnicastAddresses) {
                if ($null -eq $ua -or $null -eq $ua.Address) { continue }
                if ($ua.Address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) { continue }
                $ip = $ua.Address.ToString()
                if ([string]::IsNullOrWhiteSpace($ip)) { continue }
                if ($ip.StartsWith("127.") -or $ip.StartsWith("169.254.")) { continue }

                $addrBytes = $ua.Address.GetAddressBytes()
                $isRfc1918 = $false
                if ($addrBytes.Length -eq 4) {
                    $b0 = [int]$addrBytes[0]
                    $b1 = [int]$addrBytes[1]
                    if (($b0 -eq 192 -and $b1 -eq 168) -or ($b0 -eq 10) -or ($b0 -eq 172 -and $b1 -ge 16 -and $b1 -le 31)) {
                        $isRfc1918 = $true
                    }
                }
                $rfcRank = if ($isRfc1918) { 0 } else { 1 }

                $candidates.Add([pscustomobject]@{
                    ip      = $ip
                    tier    = $tier
                    rfcRank = $rfcRank
                })
            }
        }
    } catch {}

    $out = New-Object System.Collections.Generic.List[string]
    $seen = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($item in ($candidates | Sort-Object tier, rfcRank)) {
        if ($seen.Add($item.ip)) {
            $out.Add($item.ip)
        }
    }
    return ,($out.ToArray())
}

function Get-NetworkInfo {
    $ips = Get-LanIPv4Addresses
    $lanUrls = New-Object System.Collections.Generic.List[string]
    foreach ($ip in $ips) {
        if (-not [string]::IsNullOrWhiteSpace($ip)) {
            $lanUrls.Add("http://${ip}:${Port}")
        }
    }
    return [ordered]@{
        ok                 = $true
        bindHost           = $BindHost
        port               = $Port
        lanAccess          = [bool]$script:Config.lanAccess
        effectiveLanActive = ($BindHost -eq "0.0.0.0")
        localUrl           = "http://127.0.0.1:${Port}"
        lanUrls            = @($lanUrls.ToArray())
    }
}

$listener = New-Object XeneonHud.MiniHttpServer($BindHost, $Port)
$prefix = "http://${BindHost}:${Port}/"

try {
    $listener.Start()
} catch {
    Write-Error "Failed to start HTTP server on $prefix : $($_.Exception.Message)"
    exit 1
}

$activeAppNames = @($script:InstalledApps | Where-Object { Is-AppEnabled $_.id $_.defaultEnabled } | ForEach-Object { $_.id })
$netInfo = Get-NetworkInfo
Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  MODULAR DESK HUD (DeskHUD) SERVER RUNNING" -ForegroundColor White
Write-Host "  Local URL                  : $($netInfo.localUrl)/" -ForegroundColor Green
if ($BindHost -eq "0.0.0.0") {
    if ($netInfo.lanUrls.Count -gt 0) {
        foreach ($u in $netInfo.lanUrls) {
            Write-Host "  LAN URL                    : $u/" -ForegroundColor Green
        }
    } else {
        Write-Host "  LAN Mode                   : Active on 0.0.0.0:${Port} (no LAN IPv4 detected)" -ForegroundColor Yellow
    }
} elseif ($BindHost -ne "127.0.0.1") {
    Write-Host "  Bound URL                  : $prefix" -ForegroundColor Green
} else {
    Write-Host "  LAN / Tablet Mode          : Off (toggle in Settings to enable)" -ForegroundColor DarkGray
}
Write-Host ("  Active Lego Apps           : " + $(if ($activeAppNames.Count -gt 0) { $activeAppNames -join ", " } else { "(none - Core-Only)" })) -ForegroundColor Yellow
Write-Host "  Press Ctrl+C to stop" -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

try {
    while ($listener.IsListening) {
        $context = $listener.AcceptNext()
        if ($null -eq $context) { break }
        $req  = $context.Request
        $res  = $context
        $path = $req.Path

        try {
            if ($req.Method -eq "OPTIONS") {
                Send-Response $res 204 ([byte[]]@()) "text/plain"
                continue
            }

            if ($path -eq "/api/apps" -and $req.Method -eq "GET") {
                Send-Json $res ([ordered]@{ ok = $true; apps = @(Get-AppsMetadata) })
                continue
            }

            if ($path -eq "/api/apps/catalog" -and $req.Method -eq "GET") {
                try {
                    $qRepo   = if ($req.Query.ContainsKey("repo")) { [string]$req.Query["repo"] } else { [string]$script:Config["appsCatalogRepo"] }
                    $qBranch = if ($req.Query.ContainsKey("branch")) { [string]$req.Query["branch"] } else { [string]$script:Config["appsCatalogBranch"] }
                    $cat = Get-DeskHudAppCatalog $RootDir $script:InstalledApps $qRepo $qBranch
                    Send-Json $res $cat
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message; apps = @() }) 500
                }
                continue
            }

            if ($path -eq "/api/apps/install" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $appId  = if ($null -ne $body -and $null -ne $body.PSObject.Properties["id"]) { [string]$body.id } else { "" }
                    $repoIn = if ($null -ne $body -and $null -ne $body.PSObject.Properties["repo"] -and -not [string]::IsNullOrWhiteSpace([string]$body.repo)) {
                        [string]$body.repo
                    } else {
                        [string]$script:Config["appsCatalogRepo"]
                    }
                    $branchIn = if ($null -ne $body -and $null -ne $body.PSObject.Properties["branch"] -and -not [string]::IsNullOrWhiteSpace([string]$body.branch)) {
                        [string]$body.branch
                    } else {
                        [string]$script:Config["appsCatalogBranch"]
                    }
                    $normRepo = Normalize-GitHubRepoSpec $repoIn
                    if ([string]::IsNullOrWhiteSpace($normRepo)) {
                        $locCat = Get-LocalAppCatalog $RootDir $script:InstalledApps
                        $normRepo = Normalize-GitHubRepoSpec ([string]$locCat.defaultRepo)
                    }
                    $normBranch = Normalize-GitHubBranch $branchIn
                    $instRes = Install-DeskHudAppFromGitHub $appId $normRepo $normBranch $AppsDir
                    if (-not [string]::IsNullOrWhiteSpace($normRepo)) {
                        $script:Config.appsCatalogRepo = $normRepo
                        $script:Config.appsCatalogBranch = $normBranch
                    }
                    if ($null -eq $script:Config["enabledApps"]) { $script:Config["enabledApps"] = [ordered]@{} }
                    $script:Config["enabledApps"][$instRes.id] = $true
                    Save-Config
                    Send-Json $res ([ordered]@{
                        ok              = $true
                        id              = $instRes.id
                        name            = $instRes.name
                        version         = $instRes.version
                        updated         = $instRes.updated
                        filesInstalled  = $instRes.filesInstalled
                        filesPreserved  = $instRes.filesPreserved
                        restartRequired = $true
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message }) 400
                }
                continue
            }

            if ($path -eq "/api/apps/uninstall" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $appId = if ($null -ne $body -and $null -ne $body.PSObject.Properties["id"]) { [string]$body.id } else { "" }
                    if ($script:LoadedAppIds.Contains($appId)) {
                        $shutFn = "Shutdown-App_$(Get-AppFnId $appId)"
                        if (Get-Command $shutFn -ErrorAction SilentlyContinue) {
                            try { & $shutFn } catch {}
                        }
                        [void]$script:LoadedAppIds.Remove($appId)
                    }
                    $unRes = Uninstall-DeskHudApp $appId $AppsDir $script:InstalledApps
                    if ($null -ne $script:Config["enabledApps"] -and $script:Config["enabledApps"].Contains($unRes.id)) {
                        $script:Config["enabledApps"].Remove($unRes.id)
                    }
                    Save-Config
                    Send-Json $res ([ordered]@{ ok = $true; id = $unRes.id; restartRequired = $true })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message }) 400
                }
                continue
            }

            if ($path -eq "/api/state" -and $req.Method -eq "GET") {
                $stateBag = [ordered]@{
                    serverTimeMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    serverBootId = $script:ServerBootId
                    apps         = @(Get-AppsMetadata)
                    media        = $null
                    audio        = $null
                    discord      = $null
                    games        = [ordered]@{ active = "" }
                    config       = $null
                }
                foreach ($a in $script:InstalledApps) {
                    if (-not $script:LoadedAppIds.Contains($a.id)) { continue }
                    $stFn = "Get-AppState_$($a.fnId)"
                    if (Get-Command $stFn -ErrorAction SilentlyContinue) {
                        & $stFn $stateBag
                    }
                }
                if (Test-AnyLoadedAppHasCapability "audio") {
                    $stateBag["audio"] = Get-AudioSnapshot $stateBag["media"]
                }
                $stateBag["config"] = Get-PublicConfig
                Send-Json $res $stateBag
                continue
            }

            # Core Audio Endpoints (shared by Media and Discord standalone apps!)
            if ($path -eq "/api/audio/master" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                [Nullable[int]]$vol = if ($null -ne $body.volume) { [int]$body.volume } else { $null }
                [Nullable[bool]]$mut = if ($null -ne $body.muted) { [bool]$body.muted } else { $null }
                $ok = [XeneonHud.AudioBridge]::SetMasterAudio($vol, $mut)
                Send-Json $res ([ordered]@{ ok = $ok })
                continue
            }

            if ($path -eq "/api/audio/mic" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                [Nullable[int]]$vol = if ($null -ne $body.volume) { [int]$body.volume } else { $null }
                [Nullable[bool]]$mut = if ($null -ne $body.muted) { [bool]$body.muted } else { $null }
                $ok = [XeneonHud.AudioBridge]::SetMicAudio($vol, $mut)
                Send-Json $res ([ordered]@{ ok = $ok })
                continue
            }

            if ($path -eq "/api/audio/app" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                [Nullable[int]]$vol = if ($null -ne $body.volume) { [int]$body.volume } else { $null }
                [Nullable[bool]]$mut = if ($null -ne $body.muted) { [bool]$body.muted } else { $null }
                $ok = [XeneonHud.AudioBridge]::SetAppAudio([string]$body.processName, $vol, $mut)
                Send-Json $res ([ordered]@{ ok = $ok })
                continue
            }

            if ($path -eq "/api/system/focus-process" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $proc = if ($null -ne $body) { [string]$body.processName } else { "" }
                $ok = if ($proc) { [XeneonHud.AudioBridge]::FocusProcessWindow(@($proc)) } else { $false }
                Send-Json $res ([ordered]@{ ok = $ok })
                continue
            }

            if ($path -eq "/api/clipboard" -and $req.Method -eq "GET") {
                $clipText = ""
                try {
                    $raw = Get-Clipboard -Format Text -Raw -ErrorAction Stop
                    if ($null -ne $raw) { $clipText = [string]$raw }
                } catch {}
                Send-Json $res ([ordered]@{ ok = $true; text = $clipText.Trim() })
                continue
            }

            if ($path -eq "/api/system/network" -and $req.Method -eq "GET") {
                Send-Json $res (Get-NetworkInfo)
                continue
            }

            if ($path -eq "/api/system/open-browser" -and $req.Method -eq "POST") {
                $ok = $false
                try {
                    $browserHost = if ($BindHost -eq "0.0.0.0" -or [string]::IsNullOrWhiteSpace($BindHost)) { "127.0.0.1" } else { $BindHost }
                    Start-Process "http://${browserHost}:${Port}/?settings=1"
                    $ok = $true
                } catch {}
                Send-Json $res ([ordered]@{ ok = $ok })
                continue
            }

            if ($path -eq "/api/system/restart-server" -and $req.Method -eq "POST") {
                $ok = $false
                try {
                    $vbsPath   = Join-Path $RootDir "Start-DeskHUD-Silent.vbs"
                    $srvPath   = Join-Path $RootDir "server.ps1"
                    $useVbs    = (Test-Path $vbsPath) -and (-not $script:ExplicitBindHost) -and ($Port -eq 18765)
                    $escSrv    = $srvPath.Replace("'", "''")
                    $launchCmd = if ($useVbs) {
                        $escVbs = $vbsPath.Replace("'", "''")
                        "Start-Process -FilePath 'wscript.exe' -ArgumentList '""$escVbs""' -WindowStyle Hidden"
                    } elseif ($script:ExplicitBindHost) {
                        $escHost = $BindHost.Replace("'", "''")
                        "Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File','$escSrv','-Port','$Port','-BindHost','$escHost') -WindowStyle Hidden"
                    } else {
                        "Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File','$escSrv','-Port','$Port') -WindowStyle Hidden"
                    }
                    $helperScript = @"
`$oldPid = $PID
for (`$i = 0; `$i -lt 25; `$i++) {
    if (-not (Get-Process -Id `$oldPid -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 120
}
if (Get-Process -Id `$oldPid -ErrorAction SilentlyContinue) {
    Stop-Process -Id `$oldPid -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 250
}
for (`$i = 0; `$i -lt 25; `$i++) {
    `$busy = `$false
    try {
        `$conns = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
        `$busy = (`$conns.Count -gt 0)
    } catch {
        `$busy = `$false
    }
    if (-not `$busy) { break }
    Start-Sleep -Milliseconds 120
}
$launchCmd
"@
                    $encCmd = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($helperScript))
                    Send-Json $res ([ordered]@{ ok = $true; restarting = $true; bootId = $script:ServerBootId })
                    Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-EncodedCommand", $encCmd) -WindowStyle Hidden
                    $ok = $true
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message }) 500
                }
                if ($ok) { break }
                continue
            }

            if ($path -eq "/api/system/stop-server" -and $req.Method -eq "POST") {
                Send-Json $res ([ordered]@{ ok = $true; stopping = $true; bootId = $script:ServerBootId })
                Start-Sleep -Milliseconds 120
                break
            }

            if ($path -eq "/api/config" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $appsToggled = $false
                $restartRequired = $false
                if ($null -ne $body) {
                    if ($null -ne $body.PSObject.Properties["swapSides"])  { $script:Config.swapSides  = [bool]$body.swapSides }
                    if ($null -ne $body.PSObject.Properties["clock24h"])   { $script:Config.clock24h   = [bool]$body.clock24h }
                    if ($null -ne $body.PSObject.Properties["dateLocale"]) { $script:Config.dateLocale = [string]$body.dateLocale }
                    if ($null -ne $body.PSObject.Properties["language"]) {
                        $langVal = ([string]$body.language).Trim().ToLowerInvariant()
                        if (@("auto", "de", "en") -contains $langVal) {
                            $script:Config.language = $langVal
                        } else {
                            $script:Config.language = "auto"
                        }
                    }
                    if ($null -ne $body.PSObject.Properties["accent"])       { $script:Config.accent       = Normalize-AccentChoice ([string]$body.accent) }
                    if ($null -ne $body.PSObject.Properties["accentCustom"]) { $script:Config.accentCustom = Normalize-HexColor ([string]$body.accentCustom) "#38bdf8" }
                    if ($null -ne $body.PSObject.Properties["stageRailWidthPct"]) {
                        $script:Config.stageRailWidthPct = Clamp-StageRailWidthPct $body.stageRailWidthPct 22.0
                    }
                    if ($null -ne $body.PSObject.Properties["panelWeights"]) {
                        $newWeights = [ordered]@{}
                        if ($null -ne $body.panelWeights) {
                            foreach ($wp in $body.panelWeights.PSObject.Properties) {
                                if ([string]::IsNullOrWhiteSpace($wp.Name) -or $null -eq $wp.Value) { continue }
                                $cw = Clamp-PanelWeight $wp.Value
                                if ($null -ne $cw) {
                                    $newWeights[$wp.Name] = $cw
                                }
                            }
                        }
                        $script:Config["panelWeights"] = $newWeights
                    }
                    if ($null -ne $body.PSObject.Properties["demoMode"])   { $script:Config.demoMode   = [bool]$body.demoMode }
                    if ($null -ne $body.PSObject.Properties["lanAccess"]) {
                        $oldLan = [bool]$script:Config.lanAccess
                        $newLan = [bool]$body.lanAccess
                        $script:Config.lanAccess = $newLan
                        if ($newLan -ne $oldLan) { $restartRequired = $true }
                    }
                    if ($null -ne $body.PSObject.Properties["appsCatalogRepo"]) {
                        $rawRepo = ([string]$body.appsCatalogRepo).Trim()
                        if ([string]::IsNullOrWhiteSpace($rawRepo)) {
                            $script:Config.appsCatalogRepo = ""
                        } else {
                            $nr = Normalize-GitHubRepoSpec $rawRepo
                            if (-not [string]::IsNullOrWhiteSpace($nr)) { $script:Config.appsCatalogRepo = $nr }
                        }
                    }
                    if ($null -ne $body.PSObject.Properties["appsCatalogBranch"]) {
                        $script:Config.appsCatalogBranch = Normalize-GitHubBranch ([string]$body.appsCatalogBranch)
                    }
                    if ($null -ne $body.PSObject.Properties["enabledApps"] -and $null -ne $body.enabledApps) {
                        if ($null -eq $script:Config["enabledApps"]) { $script:Config["enabledApps"] = [ordered]@{} }
                        foreach ($ep in $body.enabledApps.PSObject.Properties) {
                            $newVal = [bool]$ep.Value
                            $oldVal = if ($script:Config["enabledApps"].Contains($ep.Name)) { [bool]$script:Config["enabledApps"][$ep.Name] } else { $true }
                            if ($newVal -ne $oldVal) { $appsToggled = $true }
                            $script:Config["enabledApps"][$ep.Name] = $newVal
                        }
                    }

                    foreach ($a in $script:InstalledApps) {
                        if (-not $script:LoadedAppIds.Contains($a.id)) { continue }
                        $appCfgFn = "Apply-AppConfig_$($a.fnId)"
                        if (Get-Command $appCfgFn -ErrorAction SilentlyContinue) {
                            & $appCfgFn $body
                        }
                    }

                    Save-Config
                    if ($appsToggled) { Sync-EnabledApps }
                }
                Send-Json $res ([ordered]@{ ok = $true; appsToggled = $appsToggled; restartRequired = $restartRequired; config = Get-PublicConfig; apps = @(Get-AppsMetadata) })
                continue
            }

            # Delegate app-specific /api/* routes to enabled Lego apps
            if ($path.StartsWith("/api/", [System.StringComparison]::OrdinalIgnoreCase)) {
                $handled = $false
                foreach ($a in $script:InstalledApps) {
                    if (-not $script:LoadedAppIds.Contains($a.id)) { continue }
                    $reqFn = "Handle-AppRequest_$($a.fnId)"
                    if (Get-Command $reqFn -ErrorAction SilentlyContinue) {
                        if (& $reqFn $req $res $path) {
                            $handled = $true
                            break
                        }
                    }
                }
                if ($handled) { continue }
                Send-Json $res ([ordered]@{ ok = $false; error = "Endpoint not available (app disabled or not installed)" }) 404
                continue
            }

            # Assembled Lego index.html for "/" and "/index.html"
            if ($path -eq "/" -or $path -eq "/index.html") {
                $html = Build-AssembledIndexHtml
                $bytes = [System.Text.Encoding]::UTF8.GetBytes($html)
                Send-Response $res 200 $bytes "text/html; charset=utf-8" "no-store, no-cache, must-revalidate"
                continue
            }

            # Serve allowed frontend assets from apps/<id>/<file>
            if ($path.StartsWith("/apps/", [System.StringComparison]::OrdinalIgnoreCase)) {
                $relApp = $path.Substring(6).TrimStart("/") -replace '/', '\'
                $fullAppPath = [System.IO.Path]::GetFullPath((Join-Path $AppsDir $relApp))
                $appsRootFull = [System.IO.Path]::GetFullPath($AppsDir)
                $ext = [System.IO.Path]::GetExtension($fullAppPath).ToLowerInvariant()
                if ($fullAppPath.StartsWith($appsRootFull, [System.StringComparison]::OrdinalIgnoreCase) -and ($AllowedAppAssetExts -contains $ext) -and (Test-Path $fullAppPath -PathType Leaf)) {
                    $ct = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { "application/octet-stream" }
                    $bytes = [System.IO.File]::ReadAllBytes($fullAppPath)
                    Send-Response $res 200 $bytes $ct "no-store, no-cache, must-revalidate"
                } else {
                    Send-Response $res 404 ([System.Text.Encoding]::UTF8.GetBytes("Not Found")) "text/plain"
                }
                continue
            }

            # Serve Core static files from public/
            $relPath = $path.TrimStart("/") -replace '/', '\'
            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $PublicDir $relPath))
            $pubRootFull = [System.IO.Path]::GetFullPath($PublicDir)
            if ($fullPath.StartsWith($pubRootFull, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $fullPath -PathType Leaf)) {
                $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                $ct = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { "application/octet-stream" }
                $bytes = [System.IO.File]::ReadAllBytes($fullPath)
                Send-Response $res 200 $bytes $ct "no-store, no-cache, must-revalidate"
            } else {
                Send-Response $res 404 ([System.Text.Encoding]::UTF8.GetBytes("Not Found")) "text/plain"
            }
        } catch {
            $errBytes = [System.Text.Encoding]::UTF8.GetBytes((@{ error = $_.Exception.Message } | ConvertTo-Json -Compress))
            Send-Response $res 500 $errBytes "application/json; charset=utf-8"
        }
    }
} finally {
    foreach ($a in $script:InstalledApps) {
        if (-not $script:LoadedAppIds.Contains($a.id)) { continue }
        $shutFn = "Shutdown-App_$($a.fnId)"
        if (Get-Command $shutFn -ErrorAction SilentlyContinue) {
            try { & $shutFn } catch {}
        }
    }
    try { $listener.Stop() } catch {}
}
