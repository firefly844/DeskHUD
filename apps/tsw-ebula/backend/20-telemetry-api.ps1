# TSW Companion Backend Module 20: Live Telemetry, Routes, Vmax & Action Endpoints
function Handle-TswTelemetryRequest($req, $res, [string]$path) {
                if ($path -eq "/api/tsw/fast" -and $req.Method -eq "GET") {
                $s = $script:TswBridge.GetSnapshot()
                Send-Json $res ([ordered]@{
                    apiConnected          = $s.apiConnected
                    inCab                 = $s.inCab
                    freecamActive         = $s.freecamActive
                    reverser              = $s.reverser
                    speedKmh              = [math]::Round([double]$s.speedKmh, 1)
                    speedLimitKmh         = [math]::Round([double]$s.speedLimitKmh, 0)
                    trainMaxSpeedKmh      = [math]::Round([double]$s.trainMaxSpeedKmh, 0)
                    nextSpeedLimitKmh     = [math]::Round([double]$s.nextSpeedLimitKmh, 0)
                    nextSpeedLimitDistM   = [math]::Round([double]$s.nextSpeedLimitDistM, 0)
                    pzbActive             = $s.pzbActive
                    pzbMonitoringSpeedKmh = [math]::Round([double]$s.pzbMonitoringSpeedKmh, 1)
                    pzbProgramMode        = $s.pzbProgramMode
                    pzbTargetSpeedKmh     = $s.pzbTargetSpeedKmh
                    pzbInfluenceLabel     = $s.pzbInfluenceLabel
                    pzb1000Hz             = $s.pzb1000Hz
                    pzb500Hz              = $s.pzb500Hz
                    pzbRestricted         = $s.pzbRestricted
                    pzbBefehl40           = $s.pzbBefehl40
                    pzbEmergency          = $s.pzbEmergency
                    pzbVariant            = $s.pzbVariant
                    indusiActive          = $s.indusiActive
                    indusiBlueLight       = $s.indusiBlueLight
                    indusiYellowLight     = $s.indusiYellowLight
                    indusiYellowFlashing  = $s.indusiYellowFlashing
                    indusiVigilanceTimer  = $s.indusiVigilanceTimer
                    indusi1000SpeedKmh    = $s.indusi1000SpeedKmh
                    indusi500SpeedKmh     = $s.indusi500SpeedKmh
                    lzbActive             = $s.lzbActive
                    lzbHasLiveState       = $s.lzbHasLiveState
                    lzbShowDistBar        = $s.lzbShowDistBar
                    lzbTargetActive       = $s.lzbTargetActive
                    lzbMaxSpeedKmh        = [math]::Round([double]$s.lzbMaxSpeedKmh, 1)
                    lzbTargetSpeedKmh     = [math]::Round([double]$s.lzbTargetSpeedKmh, 0)
                    lzbTargetDistM        = [math]::Round([double]$s.lzbTargetDistM, 0)
                    lzbOverspeedState     = $s.lzbOverspeedState
                    lzbHasOverspeedEp     = $s.lzbHasOverspeedEp
                    lzbEndeState          = $s.lzbEndeState
                    etcsActive            = $s.etcsActive
                    gntEnabled            = $s.gntEnabled
                    gntActive             = $s.gntActive
                    gntOnBrakeCurve       = $s.gntOnBrakeCurve
                    gntPermittedSpeedKmh  = [math]::Round([double]$s.gntPermittedSpeedKmh, 1)
                    neitecActive          = $s.neitecActive
                    afbActive             = $s.afbActive
                    afbTargetKmh          = [math]::Round([double]$s.afbTargetKmh, 0)
                    afbPreselectKmh       = [math]::Round([double]$s.afbPreselectKmh, 0)
                    sifaActive            = $s.sifaActive
                    autoSifaEnabled       = $s.autoSifaEnabled
                    autoSifaPressCount    = $s.autoSifaPressCount
                    autoSifaStatus        = $s.autoSifaStatus
                    lat                   = $s.lat
                    lon                   = $s.lon
                    heading               = $s.heading
                    odometerKm            = $s.odometerKm
                    gpsHz                 = $s.gpsHz
                    gpsTickMs             = $s.gpsTickMs
                    gpsBufferedCount      = $s.gpsBufferedCount
                    lastUpdateMs          = $s.lastUpdateMs
                })
                return $true
            }
            if ($path -eq "/api/tsw/routes" -and $req.Method -eq "GET") {
                $qRid = if ($req.Query.ContainsKey("routeId")) { [string]$req.Query["routeId"] } else { "" }
                $qDlc = if ($req.Query.ContainsKey("dlc")) { [string]$req.Query["dlc"] } else { "" }
                if (-not [string]::IsNullOrWhiteSpace($qRid)) {
                    $oneR = Get-CustomTswRouteById $qRid
                    if ($null -eq $oneR) {
                        Send-Json $res ([ordered]@{ ok = $false; error = "Strecke '$qRid' nicht gefunden."; routesVersion = $script:RoutesVersion })
                    } else {
                        Send-Json $res ([ordered]@{ ok = $true; route = $oneR; routesVersion = $script:RoutesVersion })
                    }
                } elseif (-not [string]::IsNullOrWhiteSpace($qDlc)) {
                    Send-Json $res ([ordered]@{ ok = $true; routes = @(Get-CustomTswRoutesByDlc $qDlc); routesVersion = $script:RoutesVersion })
                } else {
                    Send-Json $res ([ordered]@{ ok = $true; routes = @(Get-CustomTswRoutesCatalog); compact = $true; routesVersion = $script:RoutesVersion })
                }
                return $true
            }

            if ($path -eq "/api/tsw/train-vmax" -and $req.Method -eq "GET") {
                $vmaxFile = Join-Path $script:TswAppDir "train-vmax.json"; if (-not (Test-Path $vmaxFile) -and (Test-Path (Join-Path $RootDir "train-vmax.json"))) { $vmaxFile = Join-Path $RootDir "train-vmax.json" }
                if (Test-Path $vmaxFile) {
                    try {
                        $rawVmax = [System.IO.File]::ReadAllText($vmaxFile, [System.Text.Encoding]::UTF8)
                        $bytes = [System.Text.Encoding]::UTF8.GetBytes($rawVmax)
                        Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                    } catch {
                        Send-Json $res ([ordered]@{ ok = $false; overrides = @{}; freightRules = @(); trains = @() })
                    }
                } else {
                    Send-Json $res ([ordered]@{ ok = $false; overrides = @{}; freightRules = @(); trains = @() })
                }
                return $true
            }

            if ($path -eq "/api/tsw/train-vmax" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $vmaxFile = Join-Path $script:TswAppDir "train-vmax.json"; if (-not (Test-Path $vmaxFile) -and (Test-Path (Join-Path $RootDir "train-vmax.json"))) { $vmaxFile = Join-Path $RootDir "train-vmax.json" }
                $ok = $false
                $errMsg = ""
                $ovKey = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace($body.key)) { ([string]$body.key).Trim() } else { "" }
                $act = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace($body.action)) { ([string]$body.action).Trim().ToLowerInvariant() } else { "set" }
                $ovVal = if ($null -ne $body -and $null -ne $body.vmax) { [int][Math]::Round([double]$body.vmax) } else { 0 }
                if ([string]::IsNullOrWhiteSpace($ovKey)) {
                    $errMsg = "missing key"
                } elseif ($act -eq "set" -and ($ovVal -lt 20 -or $ovVal -gt 400)) {
                    $errMsg = "invalid vmax"
                } else {
                    try {
                        $doc = $null
                        if (Test-Path $vmaxFile) {
                            $doc = [System.IO.File]::ReadAllText($vmaxFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
                        }
                        $ovMap = [ordered]@{}
                        if ($null -ne $doc -and $null -ne $doc.overrides) {
                            foreach ($p in $doc.overrides.PSObject.Properties) {
                                if (-not [string]::IsNullOrWhiteSpace($p.Name)) {
                                    $ovMap[$p.Name] = $p.Value
                                }
                            }
                        }
                        if ($act -eq "delete" -or $act -eq "remove") {
                            $matchKey = $null
                            foreach ($k in @($ovMap.Keys)) {
                                if ($k.Equals($ovKey, [System.StringComparison]::OrdinalIgnoreCase)) { $matchKey = $k; break }
                            }
                            if ($null -ne $matchKey) { $ovMap.Remove($matchKey) }
                        } else {
                            $matchKey = $null
                            foreach ($k in @($ovMap.Keys)) {
                                if ($k.Equals($ovKey, [System.StringComparison]::OrdinalIgnoreCase)) { $matchKey = $k; break }
                            }
                            if ($null -ne $matchKey) { $ovMap[$matchKey] = $ovVal } else { $ovMap[$ovKey] = $ovVal }
                        }
                        $outObj = [ordered]@{
                            _info        = if ($null -ne $doc -and $null -ne $doc._info) { $doc._info } else { "Manuelle Zug-Vmax-Bibliothek fuer Xeneon Edge HUD." }
                            overrides    = $ovMap
                            freightRules = if ($null -ne $doc -and $null -ne $doc.freightRules) { @($doc.freightRules) } else { @() }
                            trains       = if ($null -ne $doc -and $null -ne $doc.trains) { @($doc.trains) } else { @() }
                        }
                        $jsonOut = $outObj | ConvertTo-Json -Depth 6
                        [System.IO.File]::WriteAllText($vmaxFile, $jsonOut, [System.Text.UTF8Encoding]::new($false))
                        $ok = $true
                    } catch {
                        $errMsg = $_.Exception.Message
                    }
                }
                Send-Json $res ([ordered]@{ ok = $ok; action = $act; key = $ovKey; vmax = $ovVal; error = $errMsg })
                return $true
            }

            if ($path -eq "/api/tsw/services" -and $req.Method -eq "GET") {
                $sKey = if ($req.Query.ContainsKey("key")) { [string]$req.Query["key"] } else { "" }
                $sGrp = if ($req.Query.ContainsKey("group")) { [string]$req.Query["group"] } else { "" }
                $rawJson = Get-TswServices $sKey $sGrp
                if (-not [string]::IsNullOrWhiteSpace($rawJson)) {
                    $bytes = [System.Text.Encoding]::UTF8.GetBytes($rawJson)
                    Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                } else {
                    Send-Json $res ([ordered]@{ ok = $false; services = @() })
                }
                return $true
            }

            if ($path -eq "/api/tsw/scan-paks" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $svcDir = Join-Path $script:RoutesDir "services"
                    $pakDir = if ($null -ne $body -and $null -ne $body.PSObject.Properties["pakDir"] -and -not [string]::IsNullOrWhiteSpace([string]$body.pakDir)) {
                        ([string]$body.pakDir).Trim().Trim('"')
                    } else {
                        Get-ConfiguredTswPakDir
                    }
                    $rep = [XeneonHud.TswPakExtractor]::ScanAllLocalPaks($svcDir, $pakDir)
                    Send-Json $res ([ordered]@{
                        ok                = $rep.ok
                        tswDir            = $rep.tswDir
                        error             = $rep.error
                        paksScanned       = $rep.paksScanned
                        routesExtracted   = $rep.routesExtracted
                        totalServices     = $rep.totalServices
                        passengerServices = $rep.passengerServices
                        freightServices   = $rep.freightServices
                        elapsedMs         = $rep.elapsedMs
                        routes            = @($rep.routes)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/export-diag" -and $req.Method -eq "POST") {
                $ok = $false
                $outPath = Join-Path $RootDir "tsw-api-export.json"
                $bytes = 0
                $errMsg = ""
                try {
                    $snap = Get-TswSnapshot
                    $apiKey = [string]$script:Config.tswApiKey
                    if ([string]::IsNullOrWhiteSpace($apiKey) -and -not [string]::IsNullOrWhiteSpace($snap.apiKeySource) -and (Test-Path $snap.apiKeySource)) {
                        $apiKey = (Get-Content -LiteralPath $snap.apiKeySource -Raw -Encoding UTF8).Trim()
                    }
                    $tswHost = if ([string]::IsNullOrWhiteSpace($script:Config.tswHost)) { "127.0.0.1" } else { [string]$script:Config.tswHost }
                    $tswPort = if ($script:Config.tswPort -gt 0) { [int]$script:Config.tswPort } else { 31270 }
                    $headers = @{}
                    if (-not [string]::IsNullOrWhiteSpace($apiKey)) { $headers["DTGCommKey"] = $apiKey }

                    $rawEndpoints = [ordered]@{}
                    $fetchTswJson = {
                        param([string]$epPath)
                        $url = "http://${tswHost}:${tswPort}${epPath}"
                        try {
                            $r = Invoke-WebRequest -Uri $url -Headers $headers -UseBasicParsing -TimeoutSec 2
                            $txt = $r.Content
                            try { $txt = [System.Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) } catch {}
                            try { return ($txt | ConvertFrom-Json) } catch { return $txt }
                        } catch {
                            return ("ERR: " + $_.Exception.Message)
                        }
                    }

                    $probePaths = @(
                        "/get/DriverAid.Data",
                        "/get/DriverAid.PlayerInfo",
                        "/get/Objectives.Current",
                        "/get/Objectives.Completed",
                        "/get/Objectives.Failed",
                        "/list/Objectives",
                        "/get/CurrentDrivableActor/PIS_Manager.Property.FinalDestination",
                        "/get/CurrentDrivableActor/PIS_Manager.Property.Current%20Service%20Destinations",
                        "/get/CurrentDrivableActor/PIS_Manager.Property.Upcoming%20Services%20Destinations"
                    )
                    foreach ($ep in $probePaths) {
                        $rawEndpoints[$ep] = (& $fetchTswJson $ep)
                    }

                    # Fetch exact schedule/location/status fields of Objectives/0..N
                    $objKeyEps = @(
                        "ObjectName",
                        "ObjectClass",
                        "Property.bHasScheduledCompletionTime",
                        "Property.bTreatCompletionTimeAsArrivalTime",
                        "Property.ScheduledCompletionTime",
                        "Property.CompletionTime",
                        "Property.StartTime",
                        "Property.bIsGoVia",
                        "Function.IsCompleted",
                        "Function.IsActive",
                        "Function.GetWorldLocation"
                    )
                    $objListNode = $rawEndpoints["/list/Objectives"]
                    $objCount = if ($null -ne $objListNode -and $null -ne $objListNode.Nodes) { [Math]::Min(35, @($objListNode.Nodes).Count) } else { 9 }
                    for ($oi = 0; $oi -lt $objCount; $oi++) {
                        $itemData = [ordered]@{}
                        foreach ($epN in $objKeyEps) {
                            $itemData[$epN] = (& $fetchTswJson ("/get/Objectives/${oi}." + $epN))
                        }
                        $rawEndpoints["Objectives/${oi}"] = $itemData
                    }

                    # Also inspect CurrentDrivableActor cab switches & train protection nodes (NeiTec_GST, GNT, Tilt, LZB, PZB, ETCS)
                    $cdaListNode = (& $fetchTswJson "/list/CurrentDrivableActor")
                    $rawEndpoints["/list/CurrentDrivableActor"] = $cdaListNode
                    if ($null -ne $cdaListNode -and $null -ne $cdaListNode.Nodes) {
                        $cabProbes = [ordered]@{}
                        foreach ($cn in @($cdaListNode.Nodes)) {
                            $cnName = if ($cn.Name) { [string]$cn.Name } else { [string]$cn }
                            if ($cnName -match 'gnt|neitec|gst|tilt|lzb|pzb|indusi|i60|pz80|etcs|afb|sifa|alerter|vigil') {
                                $sub = (& $fetchTswJson ("/list/CurrentDrivableActor/" + $cnName))
                                $entry = [ordered]@{ list = $sub; values = [ordered]@{} }
                                if ($null -ne $sub -and $null -ne $sub.Endpoints) {
                                    foreach ($se in @($sub.Endpoints)) {
                                        $seName = if ($se.Name) { [string]$se.Name } else { [string]$se }
                                        if ($cnName -match 'gnt|neitec|gst|tilt|sifa|alerter|vigil|indusi|i60|pz80' -or $seName -match 'CurrentValue|Active|Enabled|State|Get|Value|Mode|Warning|Light') {
                                            $entry.values[$seName] = (& $fetchTswJson ("/get/CurrentDrivableActor/" + $cnName + "." + $seName))
                                        }
                                    }
                                }
                                $cabProbes[$cnName] = $entry
                            }
                        }
                        $rawEndpoints["CabProtectionProbes"] = $cabProbes
                    }

                    # Also inspect CurrentFormation (consist length, mass, vehicles)
                    $cfListNode = (& $fetchTswJson "/list/CurrentFormation")
                    $rawEndpoints["/list/CurrentFormation"] = $cfListNode
                    if ($null -ne $cfListNode -and $null -ne $cfListNode.Nodes -and @($cfListNode.Nodes).Count -gt 0) {
                        $v0N = if ($cfListNode.Nodes[0].Name) { [string]$cfListNode.Nodes[0].Name } else { "0" }
                        $rawEndpoints["/list/CurrentFormation/" + $v0N] = (& $fetchTswJson ("/list/CurrentFormation/" + $v0N))
                    }

                    $exportObj = [ordered]@{
                        exportedAt   = [DateTime]::Now.ToString("o")
                        snapshot     = $snap
                        rawEndpoints = $rawEndpoints
                    }
                    $jsonText = $exportObj | ConvertTo-Json -Depth 10
                    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                    [System.IO.File]::WriteAllText($outPath, $jsonText, $utf8NoBom)
                    $bytes = $utf8NoBom.GetByteCount($jsonText)
                    $ok = $true
                } catch {
                    $errMsg = $_.Exception.Message
                }
                Send-Json $res ([ordered]@{ ok = $ok; file = "tsw-api-export.json"; path = $outPath; bytes = $bytes; error = $errMsg })
                return $true
            }

            if ($path -eq "/api/tsw/export-route" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $ok = $false
                $errMsg = ""
                $safeName = ""
                $outPath = ""
                $bytes = 0
                try {
                    $rawName = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.filename)) { [string]$body.filename } else { "streckenplan.txt" }
                    $safeName = ($rawName -replace '[^A-Za-z0-9._\-]', '-') -replace '\.{2,}', '.'
                    if (-not $safeName.EndsWith(".txt")) { $safeName += ".txt" }
                    $content = if ($null -ne $body -and $null -ne $body.content) { [string]$body.content } else { "" }
                    $expDir = Join-Path $RootDir "exports"
                    if (-not (Test-Path -LiteralPath $expDir)) { New-Item -ItemType Directory -Path $expDir -Force | Out-Null }
                    $outPath = Join-Path $expDir $safeName
                    $utf8Bom = New-Object System.Text.UTF8Encoding($true)
                    [System.IO.File]::WriteAllText($outPath, $content, $utf8Bom)
                    $bytes = $utf8Bom.GetByteCount($content)
                    $ok = $true
                } catch {
                    $errMsg = $_.Exception.Message
                }
                Send-Json $res ([ordered]@{ ok = $ok; file = "exports/$safeName"; path = $outPath; bytes = $bytes; error = $errMsg })
                return $true
            }

            if ($path -eq "/api/tsw/hud/context" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    if ($null -ne $body) {
                        if ($null -ne $body.PSObject.Properties["routeId"]) { $script:LastHudLiveCtx["routeId"] = [string]$body.routeId }
                        if ($null -ne $body.PSObject.Properties["segmentId"]) { $script:LastHudLiveCtx["segmentId"] = [string]$body.segmentId }
                        if ($null -ne $body.PSObject.Properties["dlcId"]) { $script:LastHudLiveCtx["dlcId"] = [string]$body.dlcId }
                        if ($null -ne $body.PSObject.Properties["effectiveKm"] -and $null -ne $body.effectiveKm) { $script:LastHudLiveCtx["effectiveKm"] = [double]$body.effectiveKm }
                        if ($null -ne $body.PSObject.Properties["displayKm"] -and $null -ne $body.displayKm) { $script:LastHudLiveCtx["displayKm"] = [double]$body.displayKm }
                        if ($null -ne $body.PSObject.Properties["direction"] -and $body.direction) { $script:LastHudLiveCtx["direction"] = ([string]$body.direction).Trim().ToLowerInvariant() }
                        if ($null -ne $body.PSObject.Properties["serviceName"]) { $script:LastHudLiveCtx["serviceName"] = [string]$body.serviceName }
                        $script:LastHudLiveCtx["updatedMs"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    }
                    Send-Json $res ([ordered]@{ ok = $true })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/open-editor" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    if ($null -ne $body) {
                        if ($body.routeId) { $script:LastHudLiveCtx["routeId"] = [string]$body.routeId }
                        if ($null -ne $body.km) { $script:LastHudLiveCtx["effectiveKm"] = [double]$body.km }
                        if ($null -ne $body.displayKm) { $script:LastHudLiveCtx["displayKm"] = [double]$body.displayKm }
                        if ($body.direction) { $script:LastHudLiveCtx["direction"] = ([string]$body.direction).Trim().ToLowerInvariant() }
                        if ($null -ne $body.segmentId) { $script:LastHudLiveCtx["segmentId"] = [string]$body.segmentId }
                        $script:LastHudLiveCtx["updatedMs"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    }
                    $rIdArg = if ($null -ne $body -and $body.routeId) { [System.Uri]::EscapeDataString([string]$body.routeId) } elseif ($script:LastHudLiveCtx["routeId"]) { [System.Uri]::EscapeDataString([string]$script:LastHudLiveCtx["routeId"]) } else { "" }
                    $hostHeader = if ($req.Headers -and $req.Headers.ContainsKey("Host") -and -not [string]::IsNullOrWhiteSpace($req.Headers["Host"])) { [string]$req.Headers["Host"] } else { "127.0.0.1:18765" }
                    $editorUrl = "http://$hostHeader/apps/tsw-ebula/editor.html"
                    if ($rIdArg) { $editorUrl += "?routeId=$rIdArg" }

                    $appBrowser = $null
                    foreach ($cand in @(
                        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
                        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
                        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
                        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
                    )) {
                        if ($cand -and (Test-Path -LiteralPath $cand)) { $appBrowser = $cand; break }
                    }
                    if ($null -eq $appBrowser) {
                        $cmdEdge = Get-Command "msedge.exe" -ErrorAction SilentlyContinue
                        if ($cmdEdge) { $appBrowser = $cmdEdge.Source }
                    }
                    $mode = "default-browser"
                    if ($appBrowser) {
                        $null = Start-Process -FilePath $appBrowser -ArgumentList @("--app=$editorUrl", "--window-size=1260,860") -ErrorAction Stop
                        $mode = "app-window"
                    } else {
                        $null = Start-Process -FilePath $editorUrl -ErrorAction Stop
                    }
                    Send-Json $res ([ordered]@{ ok = $true; url = $editorUrl; mode = $mode })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/action" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $act = if ($null -ne $body) { [string]$body.action } else { "" }
                $ok = $false
                switch ($act) {
                    "adjust-km" {
                        $delta = if ($null -ne $body.deltaKm) { [double]$body.deltaKm } else { 0.0 }
                        [Nullable[double]]$exact = if ($null -ne $body.exactKm) { [double]$body.exactKm } else { $null }
                        $script:TswBridge.AdjustOdometer($delta, $exact)
                        $ok = $true
                    }
                    "reconnect" {
                        $script:TswBridge.Configure([string]$script:Config.tswHost, [int]$script:Config.tswPort, [string]$script:Config.tswApiKey, ($script:Config.gameMode -ne "off"))
                        $ok = $true
                    }
                }
                Send-Json $res ([ordered]@{ ok = $ok; tsw = Get-TswSnapshot })
                return $true
            }
    return $false
}