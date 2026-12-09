# TSW Companion Backend Module 50: UE4 PAK Extraction & Auto-Build Pipeline
$script:PakSaveCorridorCode = @'
param(
    [string]$routesDir,
    [string]$segmentsDir,
    [string]$gpsTracksDir,
    [string]$dlcId,
    [string]$dlcLabel,
    [string]$segId,
    [string]$lineId,
    [string]$fromNode,
    [string]$toNode,
    [string]$viaStation,
    [string]$trainNumber,
    [int]$serviceCount,
    $rRes,
    $finalEntries,
    [bool]$ormEnriched,
    [string]$sessPrefix,
    $vzgSegments = @(),
    [bool]$isGntRoute = $false,
    [string]$gntLabel = ""
)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$segPath = Join-Path $segmentsDir ($segId + ".json")
$netDir  = Join-Path $routesDir $dlcId
$netPath = Join-Path $netDir "network.json"

$dictHasKey = {
    param($dict, [string]$k)
    if ($null -eq $dict) { return $false }
    if ($dict -is [System.Collections.Generic.IDictionary[string, object]]) { return $dict.ContainsKey($k) }
    if ($dict -is [System.Collections.Hashtable]) { return $dict.ContainsKey($k) }
    return $dict.Contains($k)
}
$segOutEnts = New-Object System.Collections.Generic.List[object]
$anchorList = New-Object 'System.Collections.Generic.List[XeneonHud.SignalAnchor]'
$maxVmax = 160
foreach ($e in $finalEntries) {
    if ($e -is [System.Collections.IDictionary]) {
        $ekm = [double]$e["km"]; $elat = [double]$e["lat"]; $elon = [double]$e["lon"]
        $eoLat = [double]$e["ormLat"]; $eoLon = [double]$e["ormLon"]
        $evmax = [double]$e["vmax"]; $ekind = [string]$e["kind"]; $elbl = [string]$e["label"]
        $edet = [string]$e["detail"]; $etag = [string]$e["tag"]; $edir = [string]$e["dir"]
        $eref = if (& $dictHasKey $e "ref") { [string]$e["ref"] } else { "" }
        if (-not $eref -and (& $dictHasKey $e "refCode")) { $eref = [string]$e["refCode"] }
        $eds = [string]$e["ds100"]; $elen = [double]$e["lengthM"]
        $ehp = [bool]$e["isHp"]; $epor = [bool]$e["isPortal"]; $ezs3 = [bool]$e["isZs3"]; $egrad = [double]$e["grad"]
        $egnt = if (& $dictHasKey $e "isGnt") { [bool]$e["isGnt"] } else { $false }
        $egntReg = if (& $dictHasKey $e "gntRegVmax") { [double]$e["gntRegVmax"] } else { 0.0 }
        $etime = [string]$e["time"]; $earr = [string]$e["arr"]; $edep = [string]$e["dep"]
        $edoor = [string]$e["door"]; $eplat = [string]$e["platform"]
        $esched = [bool]$e["isScheduledStop"]; $epass = [bool]$e["isPassingStation"]; $efin = [bool]$e["isFinalStop"]
        $etun = if (& $dictHasKey $e "isTunnelExt") { [bool]$e["isTunnelExt"] } else { $false }
        $etoff = if (& $dictHasKey $e "tunnelOffsetMin") { [double]$e["tunnelOffsetMin"] } else { 0.0 }
        $esrc = if (& $dictHasKey $e "source") { [string]$e["source"] } else { "" }
    } else {
        $ekm = [double]$e.km; $elat = [double]$e.lat; $elon = [double]$e.lon
        $eoLat = [double]$e.ormLat; $eoLon = [double]$e.ormLon
        $evmax = [double]$e.vmax; $ekind = [string]$e.kind; $elbl = [string]$e.label
        $edet = [string]$e.detail; $etag = [string]$e.tag; $edir = [string]$e.dir
        $eref = [string]$e.refCode; $eds = [string]$e.ds100; $elen = [double]$e.lengthM
        $ehp = [bool]$e.isHp; $epor = [bool]$e.isPortal; $ezs3 = [bool]$e.isZs3; $egrad = [double]$e.grad
        $egnt = ($null -ne $e.PSObject.Properties["isGnt"] -and [bool]$e.isGnt)
        $egntReg = if ($null -ne $e.PSObject.Properties["gntRegVmax"] -and $null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
        $etime = [string]$e.time; $earr = [string]$e.arr; $edep = [string]$e.dep
        $edoor = [string]$e.door; $eplat = [string]$e.platform
        $esched = [bool]$e.isScheduledStop; $epass = [bool]$e.isPassingStation; $efin = [bool]$e.isFinalStop
        $etun = [bool]$e.isTunnelExt; $etoff = [double]$e.tunnelOffsetMin
        $esrc = if ($null -ne $e.PSObject.Properties["source"] -and $e.source) { [string]$e.source } else { "" }
    }
    if ([math]::Abs($eoLat) -le 1.0 -or [math]::Abs($eoLon) -le 1.0) { $eoLat = $elat; $eoLon = $elon }
    $evInt = [int][math]::Round($evmax)
    if ($evInt -gt $maxVmax -and $evInt -le 350) { $maxVmax = $evInt }

    $segOutEnts.Add([ordered]@{
        km               = [math]::Round($ekm, 3)
        lat              = [math]::Round($elat, 6)
        lon              = [math]::Round($elon, 6)
        ormLat           = [math]::Round($eoLat, 6)
        ormLon           = [math]::Round($eoLon, 6)
        vmax             = [math]::Round($evmax, 0)
        kind             = $ekind
        label            = $elbl
        detail           = $edet
        tag              = $etag
        dir              = $edir
        ref              = $eref
        ds100            = $eds
        lengthM          = [math]::Round($elen, 0)
        isHp             = $ehp
        isPortal         = $epor
        isZs3            = $ezs3
        isGnt            = $egnt
        gntRegVmax       = [math]::Round($egntReg, 0)
        grad             = [math]::Round($egrad, 1)
        time             = $etime
        arr              = $earr
        dep              = $edep
        door             = $edoor
        platform         = $eplat
        isScheduledStop  = $esched
        isPassingStation = $epass
        isFinalStop      = $efin
        isTunnelExt      = $etun
        tunnelOffsetMin  = [math]::Round($etoff, 1)
        source           = $esrc
    })

    if (($ekind -eq "station" -or $etag -match '^(Esig|Asig|Zsig|Bk|Sbk|Ls)$') -and
        [math]::Abs($elat) -gt 1.0 -and [math]::Abs($elon) -gt 1.0) {
        $anc = New-Object XeneonHud.SignalAnchor
        $anc.kind = if ($ekind -eq "station") { "station" } else { "signal" }
        $anc.tag = $etag
        $anc.label = $elbl
        $anc.refCode = $eref
        $anc.dir = $edir
        $anc.km = [math]::Round($ekm, 3)
        $anc.id = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "pak:{0}:{1}:{2:0.000}", $anc.kind, $(if ($anc.dir) { $anc.dir } else { "all" }), $anc.km)
        $anc.ormLat = $eoLat; $anc.ormLon = $eoLon
        $anc.tswLat = $elat; $anc.tswLon = $elon
        $anc.shiftM = 0.0
        $anc.confidence = 1.0
        $anc.samples = 1
        $anc.source = "pak-extracted"
        $anchorList.Add($anc)
    }
}

$lenKm = [math]::Round([double]$rRes.lengthKm, 3)
$vzgOutList = New-Object System.Collections.Generic.List[object]
if ($null -ne $vzgSegments) {
    foreach ($vs in @($vzgSegments)) {
        if ($null -ne $vs) { $vzgOutList.Add($vs) }
    }
}
$segFileObj = [ordered]@{
    segmentId   = $segId
    dlcId       = $dlcId
    fromNode    = $fromNode
    toNode      = $toNode
    lengthKm    = $lenKm
    source      = "pak-extracted"
    ormEnriched = $ormEnriched
    isGntRoute  = $isGntRoute
    entries     = $segOutEnts.ToArray()
    vzgSegments = $vzgOutList.ToArray()
    protZones   = @()
}
if (-not (Test-Path -LiteralPath $segmentsDir)) { $null = New-Item -ItemType Directory -Path $segmentsDir -Force }
$segJson = $segFileObj | ConvertTo-Json -Depth 6
$segTmp = $segPath + ".tmp." + [Guid]::NewGuid().ToString("N").Substring(0, 6)
[System.IO.File]::WriteAllText($segTmp, $segJson, $utf8NoBom)
[System.IO.File]::Copy($segTmp, $segPath, $true)
try { [System.IO.File]::Delete($segTmp) } catch {}

$gpsPath = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($gpsTracksDir, $dlcId, $segId)
if ($anchorList.Count -gt 0) {
    $null = [XeneonHud.TswGeoMapper]::MergeAnchors($gpsPath, "seg:" + $segId, "$fromNode -> $toNode", $dlcId, $segId, $anchorList)
}
$geoPts = New-Object 'System.Collections.Generic.List[XeneonHud.GeoTrackPoint]'
foreach ($pt in $rRes.polyline) {
    $gp = New-Object XeneonHud.GeoTrackPoint
    $gp.km = [double]$pt[0]; $gp.lat = [double]$pt[1]; $gp.lon = [double]$pt[2]
    $gp.dir = "asc"; $gp.spd = 100.0
    $geoPts.Add($gp)
}
$sessId = $sessPrefix + "-" + [DateTime]::UtcNow.ToString("yyyyMMdd-HHmmss", [System.Globalization.CultureInfo]::InvariantCulture)
$null = [XeneonHud.TswGeoMapper]::AppendSessionPoints($gpsPath, "seg:" + $segId, "$fromNode -> $toNode", $dlcId, $segId, $sessId, "asc", "PAK-AutoBuild", "", $geoPts)

if (-not (Test-Path -LiteralPath $netDir)) { $null = New-Item -ItemType Directory -Path $netDir -Force }
$netObj = $null
if (Test-Path -LiteralPath $netPath) {
    try { $netObj = ([System.IO.File]::ReadAllText($netPath, $utf8NoBom)) | ConvertFrom-Json } catch {}
}
$nodesList = New-Object System.Collections.Generic.List[object]
$segsList  = New-Object System.Collections.Generic.List[string]
$linesList = New-Object System.Collections.Generic.List[object]
if ($null -ne $netObj) {
    foreach ($n in @($netObj.nodes)) { if ($null -ne $n) { $nodesList.Add($n) } }
    foreach ($s in @($netObj.segments)) {
        $sidStr = [string]$s
        if ($sidStr -and -not $segsList.Contains($sidStr)) { $segsList.Add($sidStr) }
    }
    foreach ($l in @($netObj.lines)) {
        if ($null -ne $l -and [string]$l.id -ne $lineId) { $linesList.Add($l) }
    }
}
if (-not $segsList.Contains($segId)) { $segsList.Add($segId) }

$pFirst = $rRes.polyline[0]
$pLast  = $rRes.polyline[$rRes.polyline.Count - 1]
$fromLat = [math]::Round([double]$pFirst[1], 5); $fromLon = [math]::Round([double]$pFirst[2], 5)
$toLat   = [math]::Round([double]$pLast[1], 5);  $toLon   = [math]::Round([double]$pLast[2], 5)
foreach ($ep in @(@($fromNode, $fromLat, $fromLon), @($toNode, $toLat, $toLon))) {
    $epName = [string]$ep[0]
    $epSlug = [XeneonHud.TswGeoMapper]::SanitizeRouteId($epName)
    $hasNode = $false
    foreach ($exn in $nodesList) {
        if ([string]$exn.id -eq $epSlug -or [string]$exn.label -eq $epName) { $hasNode = $true; break }
    }
    if (-not $hasNode -and $epSlug -and [math]::Abs([double]$ep[1]) -gt 1.0) {
        $nodesList.Add([ordered]@{ id = $epSlug; label = $epName; lat = $ep[1]; lon = $ep[2]; radiusM = 400 })
    }
}

$gntTag = if ($isGntRoute) { if (-not [string]::IsNullOrWhiteSpace($gntLabel)) { $gntLabel.Trim().ToUpperInvariant() } else { "GNT" } } else { "" }
$routeDisplay = if (-not [string]::IsNullOrWhiteSpace($viaStation)) { "$fromNode – $toNode (via $viaStation)" } else { "$fromNode – $toNode" }
if ($isGntRoute -and $routeDisplay -notmatch "\($gntTag\)$") { $routeDisplay = "$routeDisplay ($gntTag)" }
$effSvcCnt = [math]::Max(1, $serviceCount)
$linesList.Add([ordered]@{
    id           = $lineId
    serviceKey   = $dlcId
    group        = if ($netObj -and $netObj.group) { [string]$netObj.group } else { "PAK" }
    folderLabel  = if ($netObj -and $netObj.folderLabel) { [string]$netObj.folderLabel } else { $dlcLabel }
    name         = $routeDisplay
    route        = $routeDisplay
    trainNumber  = $trainNumber
    br           = if ($isGntRoute) { $gntTag } else { "PZB" }
    isGntRoute   = $isGntRoute
    vmax         = $maxVmax
    serviceCount = $effSvcCnt
    ormEnriched  = $ormEnriched
    segments     = @([ordered]@{ segmentId = $segId; dir = "asc" })
})

$newNet = [ordered]@{
    schemaVersion = 1
    dlcId         = $dlcId
    serviceKey    = if ($netObj -and $netObj.serviceKey) { [string]$netObj.serviceKey } else { $dlcId }
    group         = if ($netObj -and $netObj.group) { [string]$netObj.group } else { "PAK" }
    folder        = $dlcId
    folderLabel   = if ($netObj -and $netObj.folderLabel) { [string]$netObj.folderLabel } else { $dlcLabel }
    nodes         = $nodesList.ToArray()
    segments      = $segsList.ToArray()
    lines         = $linesList.ToArray()
}
$netJson = $newNet | ConvertTo-Json -Depth 7
$netTmp = $netPath + ".tmp." + [Guid]::NewGuid().ToString("N").Substring(0, 6)
[System.IO.File]::WriteAllText($netTmp, $netJson, $utf8NoBom)
[System.IO.File]::Copy($netTmp, $netPath, $true)
try { [System.IO.File]::Delete($netTmp) } catch {}

return [ordered]@{
    lengthKm   = $lenKm
    entryCount = $segOutEnts.Count
    maxVmax    = $maxVmax
}
'@

function Handle-TswPakRequest($req, $res, [string]$path) {
            if ($path -eq "/api/tsw/pak/browse-dir" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $save = if ($null -ne $body -and $null -ne $body.PSObject.Properties["save"]) { [bool]$body.save } else { $true }
                    $descText = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.description)) {
                        [string]$body.description
                    } else {
                        "Train Sim World- oder PAK/DLC-Ordner auswählen"
                    }
                    $candDirs = New-Object System.Collections.Generic.List[string]
                    if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.initialDir)) {
                        $candDirs.Add(([string]$body.initialDir).Trim().Trim('"'))
                    }
                    $cfgDir = Get-ConfiguredTswPakDir
                    if (-not [string]::IsNullOrWhiteSpace($cfgDir)) { $candDirs.Add($cfgDir) }
                    try {
                        $autoDir = [XeneonHud.TswPakExtractor]::DetectTswDir()
                        if (-not [string]::IsNullOrWhiteSpace($autoDir)) { $candDirs.Add($autoDir) }
                    } catch {}

                    $startDir = ""
                    foreach ($cd in $candDirs) {
                        if (-not [string]::IsNullOrWhiteSpace($cd) -and (Test-Path -LiteralPath $cd -PathType Container)) {
                            $startDir = $cd
                            break
                        }
                    }

                    $descB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($descText))
                    $initB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($startDir))
                    $staScript = @"
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
`$owner = New-Object System.Windows.Forms.Form
`$owner.TopMost = `$true
`$owner.ShowInTaskbar = `$false
`$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
`$owner.Location = New-Object System.Drawing.Point(-32000, -32000)
`$owner.Size = New-Object System.Drawing.Size(1, 1)
`$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
`$dlg.ShowNewFolderButton = `$false
`$dlg.Description = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('$descB64'))
`$initPath = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('$initB64'))
if (-not [string]::IsNullOrWhiteSpace(`$initPath) -and (Test-Path -LiteralPath `$initPath -PathType Container)) {
    `$dlg.SelectedPath = `$initPath
}
try {
    `$resDlg = `$dlg.ShowDialog(`$owner)
    if (`$resDlg -eq [System.Windows.Forms.DialogResult]::OK -and -not [string]::IsNullOrWhiteSpace(`$dlg.SelectedPath)) {
        Write-Output ([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes(`$dlg.SelectedPath)))
    }
} finally {
    try { `$dlg.Dispose() } catch {}
    try { `$owner.Dispose() } catch {}
}
"@
                    $encSta = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($staScript))
                    $psi = New-Object System.Diagnostics.ProcessStartInfo
                    $psi.FileName = "powershell.exe"
                    $psi.Arguments = "-NoProfile -STA -WindowStyle Hidden -EncodedCommand " + $encSta
                    $psi.UseShellExecute = $false
                    $psi.RedirectStandardOutput = $true
                    $psi.CreateNoWindow = $true
                    $proc = [System.Diagnostics.Process]::Start($psi)
                    $stdout = $proc.StandardOutput.ReadToEnd()
                    $proc.WaitForExit()

                    $chosenPath = ""
                    if (-not [string]::IsNullOrWhiteSpace($stdout)) {
                        $linesOut = @($stdout -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
                        if ($linesOut.Count -gt 0) {
                            $chosenB64 = $linesOut[$linesOut.Count - 1].Trim()
                            $chosenPath = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($chosenB64))
                        }
                    }

                    if ([string]::IsNullOrWhiteSpace($chosenPath)) {
                        Send-Json $res ([ordered]@{ ok = $true; cancelled = $true; path = ""; saved = $false })
                        return $true
                    }

                    $resolvedDlc = [XeneonHud.TswPakExtractor]::ResolvePakDir($chosenPath)
                    $pakCount = 0
                    if (-not [string]::IsNullOrEmpty($resolvedDlc) -and (Test-Path -LiteralPath $resolvedDlc -PathType Container)) {
                        $pakCount = [XeneonHud.TswPakExtractor]::FindPakFiles($resolvedDlc).Length
                    }
                    if ($save) {
                        $script:Config.tswPakDir = $chosenPath
                        if ($null -ne $script:PakAutoBuildBySig) { $script:PakAutoBuildBySig.Clear() }
                        Save-Config
                    }
                    Send-Json $res ([ordered]@{
                        ok             = $true
                        cancelled      = $false
                        path           = $chosenPath
                        resolvedDlcDir = $resolvedDlc
                        pakCount       = $pakCount
                        saved          = $save
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/set-dir" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $newDir = if ($null -ne $body -and $null -ne $body.PSObject.Properties["pakDir"]) {
                        ([string]$body.pakDir).Trim().Trim('"')
                    } else {
                        ""
                    }
                    $script:Config.tswPakDir = $newDir
                    if ($null -ne $script:PakAutoBuildBySig) { $script:PakAutoBuildBySig.Clear() }
                    Save-Config
                    $resolvedDlc = [XeneonHud.TswPakExtractor]::ResolvePakDir($newDir)
                    $pakCount = 0
                    if (-not [string]::IsNullOrEmpty($resolvedDlc) -and (Test-Path -LiteralPath $resolvedDlc -PathType Container)) {
                        $pakCount = [XeneonHud.TswPakExtractor]::FindPakFiles($resolvedDlc).Length
                    }
                    Send-Json $res ([ordered]@{
                        ok             = $true
                        pakDir         = $newDir
                        resolvedDlcDir = $resolvedDlc
                        pakCount       = $pakCount
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/routes" -and $req.Method -eq "GET") {
                try {
                    $cfgPakDir = Get-ConfiguredTswPakDir
                    $list = [XeneonHud.TswPakRouteExtractor]::ListLocalRoutePaks($script:PakRoutesDir, $cfgPakDir)
                    $resolvedDlc = [XeneonHud.TswPakExtractor]::ResolvePakDir($cfgPakDir)
                    $tswDir = if (-not [string]::IsNullOrWhiteSpace($cfgPakDir)) { $cfgPakDir } else { [XeneonHud.TswPakExtractor]::DetectTswDir() }
                    Send-Json $res ([ordered]@{
                        ok             = $true
                        tswDir         = $tswDir
                        customPakDir   = $cfgPakDir
                        resolvedDlcDir = $resolvedDlc
                        routes         = $list.ToArray()
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/extract-route" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $target = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.key)) { [string]$body.key } elseif ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.pakFile)) { [string]$body.pakFile } else { "" }
                    if ([string]::IsNullOrWhiteSpace($target)) { throw "Fehlender Parameter 'key' oder 'pakFile'." }
                    $force = if ($null -ne $body -and $null -ne $body.force) { [bool]$body.force } else { $false }
                    $rawJson = [XeneonHud.TswPakRouteExtractor]::ExtractOrLoadRouteJson($script:PakRoutesDir, $target, (Get-ConfiguredTswPakDir), $force)
                    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($rawJson)
                    Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/route" -and $req.Method -eq "GET") {
                try {
                    $target = if ($req.Query.ContainsKey("key")) { [string]$req.Query["key"] } else { "" }
                    if ([string]::IsNullOrWhiteSpace($target)) { throw "Fehlender Query-Parameter 'key'." }
                    $force = ($req.Query.ContainsKey("force") -and ([string]$req.Query["force"] -eq "1" -or [string]$req.Query["force"] -eq "true"))
                    $rawJson = [XeneonHud.TswPakRouteExtractor]::ExtractOrLoadRouteJson($script:PakRoutesDir, $target, (Get-ConfiguredTswPakDir), $force)
                    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($rawJson)
                    Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/services" -and $req.Method -eq "GET") {
                try {
                    $target = if ($req.Query.ContainsKey("key")) { [string]$req.Query["key"] } else { "" }
                    if ([string]::IsNullOrWhiteSpace($target)) { throw "Fehlender Query-Parameter 'key'." }
                    $force = ($req.Query.ContainsKey("force") -and ([string]$req.Query["force"] -eq "1" -or [string]$req.Query["force"] -eq "true"))
                    $normKey = [XeneonHud.TswPakRouteExtractor]::NormalizeKey($target)
                    $svcDir = Join-Path $script:RoutesDir "services"
                    if (-not (Test-Path -LiteralPath $svcDir)) {
                        $null = New-Item -ItemType Directory -Path $svcDir -Force
                    }
                    $localPath = Join-Path $svcDir ("local-" + $normKey + ".json")
                    if ($force -or -not (Test-Path -LiteralPath $localPath)) {
                        $allPaks = [XeneonHud.TswPakRouteExtractor]::ListLocalRoutePaks($script:PakRoutesDir, (Get-ConfiguredTswPakDir))
                        $matchPak = $null
                        foreach ($pk in $allPaks) {
                            if ($pk.key -ieq $normKey) { $matchPak = $pk; break }
                        }
                        if ($null -eq $matchPak) {
                            foreach ($pk in $allPaks) {
                                if ($pk.key.IndexOf($normKey, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                                    $normKey.IndexOf($pk.key, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
                                    $matchPak = $pk; break
                                }
                            }
                        }
                        if ($null -eq $matchPak) { throw "Keine passende PAK für '$target' gefunden." }
                        $extRep = [XeneonHud.TswPakExtractor]::ExtractSinglePakTimetable($matchPak.pakPath, $svcDir)
                        if (-not [bool]$extRep["ok"]) {
                            throw ([string]$extRep["error"])
                        }
                        $localPath = Join-Path $svcDir ([string]$extRep["outputFile"])
                    }
                    if (-not (Test-Path -LiteralPath $localPath)) { throw "Fahrplan-Datei nicht gefunden." }
                    $rawSvc = [System.IO.File]::ReadAllText($localPath, (New-Object System.Text.UTF8Encoding($false)))
                    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($rawSvc)
                    Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; services = @(); error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/route-service" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $target = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.key)) { [string]$body.key } else { "" }
                    if ([string]::IsNullOrWhiteSpace($target)) { throw "Fehlender Parameter 'key'." }
                    if ($null -eq $body.service) { throw "Fehlender Parameter 'service'." }
                    $svcObj = New-Object XeneonHud.PakTimetableService
                    $svcObj.id = if ($body.service.id) { [string]$body.service.id } else { "" }
                    $svcObj.name = if ($body.service.name) { [string]$body.service.name } else { "" }
                    $svcObj.title = if ($body.service.title) { [string]$body.service.title } else { "" }
                    $svcObj.serviceClass = if ($body.service.serviceClass) { [string]$body.service.serviceClass } else { "passenger" }
                    $svcObj.stops = New-Object 'System.Collections.Generic.List[XeneonHud.PakTimetableStop]'
                    if ($null -ne $body.service.stops) {
                        foreach ($st in @($body.service.stops)) {
                            $ps = New-Object XeneonHud.PakTimetableStop
                            $ps.name = if ($st.name) { [string]$st.name } else { "" }
                            $ps.station = if ($st.station) { [string]$st.station } else { "" }
                            $ps.arr = if ($st.arr) { [string]$st.arr } else { "" }
                            $ps.dep = if ($st.dep) { [string]$st.dep } else { "" }
                            $ps.door = if ($st.door) { [string]$st.door } else { "" }
                            $svcObj.stops.Add($ps)
                        }
                    }
                    $incBoth = if ($null -ne $body.PSObject.Properties['includeBothDirs']) { [bool]$body.includeBothDirs } else { $true }
                    $incShunt = if ($null -ne $body.PSObject.Properties['includeShuntSignals']) { [bool]$body.includeShuntSignals } else { $false }
                    $rRes = [XeneonHud.TswPakRouteExtractor]::RouteServiceOnPakGraph($script:PakRoutesDir, $target, (Get-ConfiguredTswPakDir), $svcObj, $incBoth, $incShunt)
                    $jss = New-Object System.Web.Script.Serialization.JavaScriptSerializer
                    $jss.MaxJsonLength = 32 * 1024 * 1024
                    $rawJson = $jss.Serialize($rRes)
                    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($rawJson)
                    Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/route-path" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $target = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.key)) { [string]$body.key } else { "" }
                    if ([string]::IsNullOrWhiteSpace($target)) { throw "Fehlender Parameter 'key'." }
                    $wpRaw = if ($null -ne $body -and $null -ne $body.waypoints) { @($body.waypoints) } else { @() }
                    if ($wpRaw.Count -lt 2) { throw "Mindestens 2 Wegpunkte benötigt." }
                    $wpList = New-Object 'System.Collections.Generic.List[XeneonHud.PakWaypoint]'
                    foreach ($w in $wpRaw) {
                        $pw = New-Object XeneonHud.PakWaypoint
                        $pw.lat = [double]$w.lat
                        $pw.lon = [double]$w.lon
                        $wpList.Add($pw)
                    }
                    $incBoth = if ($null -ne $body.PSObject.Properties['includeBothDirs']) { [bool]$body.includeBothDirs } else { $true }
                    $incShunt = if ($null -ne $body.PSObject.Properties['includeShuntSignals']) { [bool]$body.includeShuntSignals } else { $false }
                    $rRes = [XeneonHud.TswPakRouteExtractor]::RouteOnPakGraph($script:PakRoutesDir, $target, (Get-ConfiguredTswPakDir), $wpList, $incBoth, $incShunt)
                    $jss = New-Object System.Web.Script.Serialization.JavaScriptSerializer
                    $jss.MaxJsonLength = 32 * 1024 * 1024
                    $rawJson = $jss.Serialize($rRes)
                    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($rawJson)
                    Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/enrich-orm" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $polyRaw = if ($null -ne $body -and $null -ne $body.polyline) { @($body.polyline) } else { @() }
                    if ($polyRaw.Count -lt 2) { throw "Fehlende PAK-Polylinie." }
                    $pakPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                    foreach ($p in $polyRaw) {
                        $nd = New-Object XeneonHud.OrmTrackNode
                        if ($p -is [System.Array] -or $p -is [System.Collections.IList]) {
                            $nd.km = [double]$p[0]; $nd.lat = [double]$p[1]; $nd.lon = [double]$p[2]
                        } else {
                            $nd.km = [double]$p.km; $nd.lat = [double]$p.lat; $nd.lon = [double]$p.lon
                        }
                        $pakPoly.Add($nd)
                    }

                    $pakEnts = New-Object 'System.Collections.Generic.List[XeneonHud.OrmEntry]'
                    if ($null -ne $body.entries) {
                        foreach ($e in @($body.entries)) {
                            $oe = New-Object XeneonHud.OrmEntry
                            $oe.km = if ($null -ne $e.km) { [double]$e.km } else { 0.0 }
                            $oe.lat = if ($null -ne $e.lat) { [double]$e.lat } else { 0.0 }
                            $oe.lon = if ($null -ne $e.lon) { [double]$e.lon } else { 0.0 }
                            $oe.ormLat = if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { $oe.lat }
                            $oe.ormLon = if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { $oe.lon }
                            $oe.vmax = if ($null -ne $e.vmax) { [double]$e.vmax } else { 0.0 }
                            $oe.grad = if ($null -ne $e.grad) { [double]$e.grad } else { 0.0 }
                            $oe.kind = if ($e.kind) { [string]$e.kind } else { "" }
                            $oe.tag = if ($e.tag) { [string]$e.tag } else { "" }
                            $oe.label = if ($e.label) { [string]$e.label } else { "" }
                            $oe.detail = if ($e.detail) { [string]$e.detail } else { "" }
                            $oe.dir = if ($e.dir) { [string]$e.dir } else { "" }
                            $oe.refCode = if ($e.refCode) { [string]$e.refCode } elseif ($e.ref) { [string]$e.ref } else { "" }
                            $oe.ds100 = if ($e.ds100) { [string]$e.ds100 } else { "" }
                            $oe.lengthM = if ($null -ne $e.lengthM) { [double]$e.lengthM } else { 0.0 }
                            $oe.isHp = [bool]$e.isHp
                            $oe.isPortal = [bool]$e.isPortal
                            $oe.isZs3 = [bool]$e.isZs3
                            $oe.isGnt = ($null -ne $e.PSObject.Properties["isGnt"] -and [bool]$e.isGnt)
                            $oe.gntRegVmax = if ($null -ne $e.PSObject.Properties["gntRegVmax"] -and $null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
                            $oe.sigId = if ($e.sigId) { [string]$e.sigId } else { "" }
                            $oe.cls = if ($e.cls) { [string]$e.cls } else { "" }
                            $oe.source = if ($e.source) { [string]$e.source } else { "pak" }
                            $oe.time = if ($e.time) { [string]$e.time } else { "" }
                            $oe.arr = if ($e.arr) { [string]$e.arr } else { "" }
                            $oe.dep = if ($e.dep) { [string]$e.dep } else { "" }
                            $oe.door = if ($e.door) { [string]$e.door } else { "" }
                            $oe.platform = if ($e.platform) { [string]$e.platform } else { "" }
                            $oe.isScheduledStop = [bool]$e.isScheduledStop
                            $oe.isPassingStation = [bool]$e.isPassingStation
                            $oe.isFinalStop = [bool]$e.isFinalStop
                            $pakEnts.Add($oe)
                        }
                    }

                    $eRes = [XeneonHud.TswOrmRouter]::EnrichPakRouteWithOrm($pakPoly, $pakEnts)
                    Send-Json $res $eRes
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/save-segment" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $saveMode = if ($body.saveMode) { ([string]$body.saveMode).Trim().ToLowerInvariant() } else { "new-segment" }
                    $dlcId = if (-not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "default" }
                    $segIdRaw = if (-not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [string]$body.segmentId } else { "seg-" + $dlcId + "-" + [DateTime]::UtcNow.ToString("yyyyMMdd-HHmmss", [System.Globalization.CultureInfo]::InvariantCulture) }
                    $segId = [XeneonHud.TswGeoMapper]::SanitizeRouteId($segIdRaw)
                    if (-not $segId.StartsWith("seg-")) { $segId = "seg-" + $segId }

                    $fromNode = if ($body.fromNode) { [string]$body.fromNode } else { "Start" }
                    $toNode   = if ($body.toNode)   { [string]$body.toNode }   else { "Ziel" }
                    $lenKm    = if ($null -ne $body.lengthKm) { [math]::Round([double]$body.lengthKm, 3) } else { 0.0 }
                    $entsIn   = if ($null -ne $body.entries) { @($body.entries) } else { @() }
                    $polyIn   = if ($null -ne $body.polyline) { @($body.polyline) } else { @() }

                    if ($saveMode -eq "new-segment" -or $saveMode -eq "ebula-line") {
                        $segOutEnts = New-Object System.Collections.Generic.List[object]
                        foreach ($e in $entsIn) {
                            $refVal = if ($e.ref) { [string]$e.ref } elseif ($e.refCode) { [string]$e.refCode } else { "" }
                            $segOutEnts.Add([ordered]@{
                                km               = [math]::Round([double]$e.km, 3)
                                lat              = [math]::Round([double]$e.lat, 6)
                                lon              = [math]::Round([double]$e.lon, 6)
                                ormLat           = [math]::Round($(if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { [double]$e.lat }), 6)
                                ormLon           = [math]::Round($(if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { [double]$e.lon }), 6)
                                vmax             = [math]::Round([double]$e.vmax, 0)
                                kind             = [string]$e.kind
                                label            = [string]$e.label
                                detail           = [string]$e.detail
                                tag              = [string]$e.tag
                                dir              = [string]$e.dir
                                ref              = $refVal
                                ds100            = [string]$e.ds100
                                lengthM          = [math]::Round([double]$e.lengthM, 0)
                                isHp             = [bool]$e.isHp
                                isPortal         = [bool]$e.isPortal
                                isZs3            = [bool]$e.isZs3
                                isGnt            = ($null -ne $e.PSObject.Properties["isGnt"] -and [bool]$e.isGnt)
                                gntRegVmax       = if ($null -ne $e.PSObject.Properties["gntRegVmax"] -and $null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
                                grad             = [math]::Round([double]$e.grad, 1)
                                time             = if ($e.time) { [string]$e.time } else { "" }
                                arr              = if ($e.arr) { [string]$e.arr } else { "" }
                                dep              = if ($e.dep) { [string]$e.dep } else { "" }
                                door             = if ($e.door) { [string]$e.door } else { "" }
                                platform         = if ($e.platform) { [string]$e.platform } else { "" }
                                isScheduledStop  = [bool]$e.isScheduledStop
                                isPassingStation = [bool]$e.isPassingStation
                                isFinalStop      = [bool]$e.isFinalStop
                            })
                        }
                        $segFileObj = [ordered]@{
                            segmentId   = $segId
                            dlcId       = $dlcId
                            fromNode    = $fromNode
                            toNode      = $toNode
                            lengthKm    = $lenKm
                            source      = "pak-extracted"
                            entries     = $segOutEnts.ToArray()
                            vzgSegments = if ($null -ne $body.vzgSegments) { @($body.vzgSegments) } else { @() }
                            protZones   = @()
                        }
                        $segPath = Join-Path $script:SegmentsDir ($segId + ".json")
                        $segJson = $segFileObj | ConvertTo-Json -Depth 6
                        [System.IO.File]::WriteAllText($segPath, $segJson, (New-Object System.Text.UTF8Encoding($false)))
                    }

                    $gpsPath = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:GpsTracksDir, $dlcId, $segId)
                    $anchorList = New-Object 'System.Collections.Generic.List[XeneonHud.SignalAnchor]'
                    foreach ($e in $entsIn) {
                        $ek = [string]$e.kind
                        if ($ek -ne "station" -and [string]$e.tag -notmatch '^(Esig|Asig|Zsig|Bk|Sbk|Ls)$') { continue }
                        $tLat = [double]$e.lat
                        $tLon = [double]$e.lon
                        if ([math]::Abs($tLat) -le 1.0 -or [math]::Abs($tLon) -le 1.0) { continue }
                        $oLat = if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { $tLat }
                        $oLon = if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { $tLon }
                        $refVal = if ($e.ref) { [string]$e.ref } elseif ($e.refCode) { [string]$e.refCode } else { "" }
                        $anc = New-Object XeneonHud.SignalAnchor
                        $anc.kind = if ($ek -eq "station") { "station" } else { "signal" }
                        $anc.tag = [string]$e.tag
                        $anc.label = [string]$e.label
                        $anc.refCode = $refVal
                        $anc.dir = [string]$e.dir
                        $anc.km = [math]::Round([double]$e.km, 3)
                        $anc.id = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "pak:{0}:{1}:{2:0.000}", $anc.kind, $(if ($anc.dir) { $anc.dir } else { "all" }), $anc.km)
                        $anc.ormLat = $oLat; $anc.ormLon = $oLon
                        $anc.tswLat = $tLat; $anc.tswLon = $tLon
                        $anc.shiftM = 0.0
                        $anc.confidence = 1.0
                        $anc.samples = 1
                        $anc.source = "pak-extracted"
                        $anchorList.Add($anc)
                    }
                    if ($anchorList.Count -gt 0) {
                        $null = [XeneonHud.TswGeoMapper]::MergeAnchors($gpsPath, "seg:" + $segId, "$fromNode -> $toNode", $dlcId, $segId, $anchorList)
                    }

                    if ($polyIn.Count -ge 2) {
                        $geoPts = New-Object 'System.Collections.Generic.List[XeneonHud.GeoTrackPoint]'
                        foreach ($p in $polyIn) {
                            $gp = New-Object XeneonHud.GeoTrackPoint
                            $gp.km = [double]$p[0]; $gp.lat = [double]$p[1]; $gp.lon = [double]$p[2]
                            $gp.dir = "asc"; $gp.spd = 100.0
                            $geoPts.Add($gp)
                        }
                        $sessId = "pak-" + [DateTime]::UtcNow.ToString("yyyyMMdd-HHmmss", [System.Globalization.CultureInfo]::InvariantCulture)
                        $null = [XeneonHud.TswGeoMapper]::AppendSessionPoints($gpsPath, "seg:" + $segId, "$fromNode -> $toNode", $dlcId, $segId, $sessId, "asc", "PAK-Extract", "", $geoPts)
                    }

                    $savedLineId = ""
                    if ($saveMode -eq "ebula-line") {
                        $netDir = Join-Path $script:RoutesDir $dlcId
                        if (-not (Test-Path -LiteralPath $netDir)) { $null = New-Item -ItemType Directory -Path $netDir -Force }
                        $netPath = Join-Path $netDir "network.json"
                        $dlcLabel = if ($body.dlcName) { [string]$body.dlcName } else { $dlcId }
                        $svcTitle = if ($body.serviceTitle) { [string]$body.serviceTitle } else { "$fromNode - $toNode" }
                        $svcNum = if ($body.serviceName) { [string]$body.serviceName } else { "PAK" }
                        $lineIdRaw = $segId -replace '^seg-', 'tsw-'
                        $savedLineId = $lineIdRaw

                        $netObj = $null
                        if (Test-Path -LiteralPath $netPath) {
                            try { $netObj = Read-Utf8JsonObject $netPath } catch {}
                        }
                        $nodesList = New-Object System.Collections.Generic.List[object]
                        $segsList = New-Object System.Collections.Generic.List[string]
                        $linesList = New-Object System.Collections.Generic.List[object]
                        if ($null -ne $netObj) {
                            foreach ($n in @($netObj.nodes)) { if ($null -ne $n) { $nodesList.Add($n) } }
                            foreach ($s in @($netObj.segments)) {
                                $sidStr = [string]$s
                                if ($sidStr -and -not $segsList.Contains($sidStr)) { $segsList.Add($sidStr) }
                            }
                            foreach ($l in @($netObj.lines)) {
                                if ($null -ne $l -and [string]$l.id -ne $savedLineId) { $linesList.Add($l) }
                            }
                        }
                        if (-not $segsList.Contains($segId)) { $segsList.Add($segId) }

                        # Ensure endpoint nodes exist cleanly
                        $fromLat = if ($polyIn.Count -ge 1) { [math]::Round([double]$polyIn[0][1], 5) } else { 0.0 }
                        $fromLon = if ($polyIn.Count -ge 1) { [math]::Round([double]$polyIn[0][2], 5) } else { 0.0 }
                        $toLat = if ($polyIn.Count -ge 1) { [math]::Round([double]$polyIn[$polyIn.Count - 1][1], 5) } else { 0.0 }
                        $toLon = if ($polyIn.Count -ge 1) { [math]::Round([double]$polyIn[$polyIn.Count - 1][2], 5) } else { 0.0 }
                        foreach ($ep in @(@($fromNode, $fromLat, $fromLon), @($toNode, $toLat, $toLon))) {
                            $epName = [string]$ep[0]
                            $epSlug = [XeneonHud.TswGeoMapper]::SanitizeRouteId($epName)
                            $hasNode = $false
                            foreach ($exn in $nodesList) {
                                if ([string]$exn.id -eq $epSlug -or [string]$exn.label -eq $epName) { $hasNode = $true; break }
                            }
                            if (-not $hasNode -and $epSlug -and [math]::Abs([double]$ep[1]) -gt 1.0) {
                                $nodesList.Add([ordered]@{ id = $epSlug; label = $epName; lat = $ep[1]; lon = $ep[2]; radiusM = 400 })
                            }
                        }

                        $maxVmax = 160
                        foreach ($e in $entsIn) {
                            $ev = if ($null -ne $e.vmax) { [int][math]::Round([double]$e.vmax) } else { 0 }
                            if ($ev -gt $maxVmax -and $ev -le 350) { $maxVmax = $ev }
                        }
                        $linesList.Add([ordered]@{
                            id           = $savedLineId
                            serviceKey   = $dlcId
                            group        = if ($netObj -and $netObj.group) { [string]$netObj.group } else { "PAK" }
                            folderLabel  = if ($netObj -and $netObj.folderLabel) { [string]$netObj.folderLabel } else { $dlcLabel }
                            name         = $svcTitle
                            route        = "$fromNode – $toNode"
                            trainNumber  = $svcNum
                            br           = "PZB"
                            vmax         = $maxVmax
                            serviceCount = 1
                            segments     = @([ordered]@{ segmentId = $segId; dir = "asc" })
                        })

                        $newNet = [ordered]@{
                            schemaVersion = 1
                            dlcId         = $dlcId
                            serviceKey    = if ($netObj -and $netObj.serviceKey) { [string]$netObj.serviceKey } else { $dlcId }
                            group         = if ($netObj -and $netObj.group) { [string]$netObj.group } else { "PAK" }
                            folder        = $dlcId
                            folderLabel   = if ($netObj -and $netObj.folderLabel) { [string]$netObj.folderLabel } else { $dlcLabel }
                            nodes         = $nodesList.ToArray()
                            segments      = $segsList.ToArray()
                            lines         = $linesList.ToArray()
                        }
                        $netJson = $newNet | ConvertTo-Json -Depth 7
                        [System.IO.File]::WriteAllText($netPath, $netJson, (New-Object System.Text.UTF8Encoding($false)))
                    }

                    $script:SegObjCache = $null
                    $script:RoutesVersion++
                    Send-Json $res ([ordered]@{
                        ok            = $true
                        saveMode      = $saveMode
                        dlcId         = $dlcId
                        segmentId     = $segId
                        lineId        = $savedLineId
                        savedEntries  = $entsIn.Count
                        anchorCount   = $anchorList.Count
                        routesVersion = $script:RoutesVersion
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/auto-build" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $lat = if ($null -ne $body -and $null -ne $body.lat) { [double]$body.lat } else { 0.0 }
                    $lon = if ($null -ne $body -and $null -ne $body.lon) { [double]$body.lon } else { 0.0 }
                    $serviceName = if ($null -ne $body -and $null -ne $body.serviceName) { ([string]$body.serviceName).Trim() } else { "" }
                    $simTime = if ($null -ne $body -and $null -ne $body.simTime) { ([string]$body.simTime).Trim() } else { "" }
                    $routeName = if ($null -ne $body -and $null -ne $body.routeName) { ([string]$body.routeName).Trim() } else { "" }
                    $forceRebuild = ($null -ne $body -and [bool]$body.forceRebuild)
                    $fallbackOnly = ($null -ne $body -and [bool]$body.fallbackOnly)
                    $wantGnt = ($null -ne $body -and $null -ne $body.PSObject.Properties["isGnt"] -and [bool]$body.isGnt)
                    $aheadArr = @()
                    if ($null -ne $body -and $null -ne $body.aheadStations) {
                        $aheadArr = @($body.aheadStations | ForEach-Object { [string]$_ } | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
                    }

                    if ([math]::Abs($lat) -le 1.0 -and [math]::Abs($lon) -le 1.0) {
                        Send-Json $res ([ordered]@{ ok = $true; status = "no_match"; reason = "Keine gültige GPS-Position." })
                        return $true
                    }
                    $isNoServiceName = ([string]::IsNullOrWhiteSpace($serviceName) -or ($serviceName -match '^(none|null|n/a|undefined|-|--)$'))
                    if ($serviceName -match '^(none|null|n/a|undefined|-|--)$') {
                        $fallbackOnly = $true
                        $serviceName = ""
                    }

                    $svcNormSig = ($serviceName.ToLowerInvariant() -replace '[^a-z0-9]+', '')
                    $gntTagSig = if ($wantGnt) { "|gnt" } else { "|reg" }
                    $sigKey = (if (-not $fallbackOnly -and $svcNormSig.Length -ge 2) {
                        "svc:" + $svcNormSig + "|" + ([math]::Round($lat * 5.0)).ToString([System.Globalization.CultureInfo]::InvariantCulture) + "," + ([math]::Round($lon * 5.0)).ToString([System.Globalization.CultureInfo]::InvariantCulture)
                    } elseif (-not $fallbackOnly -and -not $isNoServiceName) {
                        $tmSig = if ($simTime -match '^(\d{1,2}:\d{2})') { $Matches[1] } else { "" }
                        "gps:" + ([math]::Round($lat * 20.0)).ToString([System.Globalization.CultureInfo]::InvariantCulture) + "," + ([math]::Round($lon * 20.0)).ToString([System.Globalization.CultureInfo]::InvariantCulture) + "|" + $tmSig
                    } else {
                        $ah0 = if ($aheadArr.Count -gt 0) { ($aheadArr[0].ToLowerInvariant() -replace '[^a-z0-9]+', '') } else { "" }
                        "fb:" + ([math]::Round($lat * 20.0)).ToString([System.Globalization.CultureInfo]::InvariantCulture) + "," + ([math]::Round($lon * 20.0)).ToString([System.Globalization.CultureInfo]::InvariantCulture) + "|" + $ah0
                    }) + $gntTagSig

                    if (-not $forceRebuild -and $script:PakAutoBuildBySig.ContainsKey($sigKey)) {
                        $prevId = [string]$script:PakAutoBuildBySig[$sigKey]
                        if ($prevId -and $script:PakAutoBuildJobs.ContainsKey($prevId)) {
                            $pj = $script:PakAutoBuildJobs[$prevId]
                            if ($pj["status"] -eq "building") {
                                Send-Json $res ([ordered]@{
                                    ok     = $true
                                    status = "building"
                                    jobId  = [string]$pj["jobId"]
                                    phase  = [string]$pj["phase"]
                                })
                                return $true
                            }
                            $ageSec = ([DateTime]::UtcNow - [DateTime]$pj["updatedUtc"]).TotalSeconds
                            if ($pj["status"] -eq "ready" -and $ageSec -le 20.0) {
                                if ([bool]$pj["needsRoutesBump"]) {
                                    $pj["needsRoutesBump"] = $false
                                    $script:SegObjCache = $null
                                    $script:RoutesVersion++
                                }
                                Send-Json $res ([ordered]@{
                                    ok               = $true
                                    status           = "ready"
                                    jobId            = [string]$pj["jobId"]
                                    dlcId            = [string]$pj["dlcId"]
                                    segmentId        = [string]$pj["segmentId"]
                                    lineId           = [string]$pj["lineId"]
                                    serviceName      = [string]$pj["serviceName"]
                                    fromNode         = [string]$pj["fromNode"]
                                    toNode           = [string]$pj["toNode"]
                                    reused           = [bool]$pj["reused"]
                                    scenarioFallback = [bool]$pj["scenarioFallback"]
                                    ormEnriched      = [bool]$pj["ormEnriched"]
                                    entryCount       = [int]$pj["entryCount"]
                                    lengthKm         = [double]$pj["lengthKm"]
                                    routesVersion    = $script:RoutesVersion
                                })
                                return $true
                            }
                        }
                    }

                    # Prune finished jobs (> 12) and dispose finished runspace handles
                    foreach ($hKey in @($script:PakAutoBuildHandles.Keys)) {
                        $hj = $script:PakAutoBuildJobs[$hKey]
                        if ($null -eq $hj -or $hj["status"] -ne "building") {
                            $hObj = $script:PakAutoBuildHandles[$hKey]
                            try { if ($null -ne $hObj.ps -and $null -ne $hObj.handle) { $null = $hObj.ps.EndInvoke($hObj.handle) } } catch {}
                            try { if ($null -ne $hObj.ps) { $hObj.ps.Dispose() } } catch {}
                            $script:PakAutoBuildHandles.Remove($hKey)
                        }
                    }
                    if ($script:PakAutoBuildJobs.Count -gt 12) {
                        $doneKeys = @($script:PakAutoBuildJobs.Keys | Where-Object { $script:PakAutoBuildJobs[$_]["status"] -ne "building" })
                        if ($doneKeys.Count -gt 8) {
                            $orderedDone = $doneKeys | Sort-Object { [DateTime]$script:PakAutoBuildJobs[$_]["updatedUtc"] }
                            for ($ri = 0; $ri -lt ($orderedDone.Count - 8); $ri++) {
                                $script:PakAutoBuildJobs.Remove($orderedDone[$ri])
                            }
                        }
                    }

                    $jobId = "ab-" + [Guid]::NewGuid().ToString("N").Substring(0, 10)
                    $job = [System.Collections.Hashtable]::Synchronized(@{
                        ok               = $true
                        jobId            = $jobId
                        sigKey           = $sigKey
                        status           = "building"
                        phase            = "Erkenne Strecken-PAK…"
                        dlcId            = ""
                        segmentId        = ""
                        lineId           = ""
                        serviceName      = ""
                        fromNode         = ""
                        toNode           = ""
                        reused           = $false
                        scenarioFallback = $false
                        ormEnriched      = $false
                        entryCount       = 0
                        lengthKm         = 0.0
                        needsRoutesBump  = $false
                        error            = ""
                        updatedUtc       = [DateTime]::UtcNow
                    })
                    $script:PakAutoBuildJobs[$jobId] = $job
                    $script:PakAutoBuildBySig[$sigKey] = $jobId

                    $bgWorker = {
                        param(
                            $job,
                            [string]$pakRoutesDir,
                            [string]$routesDir,
                            [string]$segmentsDir,
                            [string]$gpsTracksDir,
                            [double]$lat,
                            [double]$lon,
                            [string]$serviceName,
                            [string]$simTime,
                            [string]$routeName,
                            [string[]]$aheadArr,
                            [bool]$forceRebuild,
                            [bool]$fallbackOnly,
                            [string]$saveCorridorCode,
                            [string]$explicitPakDir,
                            [bool]$wantGnt
                        )
                        try {
                            $cands = [XeneonHud.TswPakRouteExtractor]::FindCandidatePaksByGps($pakRoutesDir, $explicitPakDir, $lat, $lon)
                            if ($null -eq $cands -or $cands.Count -eq 0) {
                                $job["status"] = "no_match"
                                $job["phase"] = "Kein passendes Strecken-PAK"
                                $job["error"] = "Kein lokales Strecken-PAK für GPS-Position."
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                return
                            }

                            $job["phase"] = "Prüfe PAK-Fahrplan…"
                            $job["updatedUtc"] = [DateTime]::UtcNow

                            $svcDir = Join-Path $routesDir "services"
                            if (-not (Test-Path -LiteralPath $svcDir)) { $null = New-Item -ItemType Directory -Path $svcDir -Force }

                            $aheadList = New-Object 'System.Collections.Generic.List[string]'
                            if ($null -ne $aheadArr) {
                                foreach ($ah in $aheadArr) {
                                    if (-not [string]::IsNullOrWhiteSpace($ah)) { $aheadList.Add($ah) }
                                }
                            }

                            $suppMap = @{}
                            $suppMapPath = Join-Path $svcDir "_supplemental_map.json"
                            if (-not (Test-Path -LiteralPath $suppMapPath)) {
                                try { $null = [XeneonHud.TswPakExtractor]::BuildSupplementalTimetableMap($svcDir, $pakRoutesDir) } catch {}
                            }
                            if (Test-Path -LiteralPath $suppMapPath) {
                                try {
                                    $jssMap = New-Object System.Web.Script.Serialization.JavaScriptSerializer
                                    $jssMap.MaxJsonLength = 16 * 1024 * 1024
                                    $mObj = $jssMap.DeserializeObject([System.IO.File]::ReadAllText($suppMapPath, [System.Text.Encoding]::UTF8))
                                    if ($null -ne $mObj) {
                                        foreach ($mk in $mObj.Keys) {
                                            $suppMap[([string]$mk).ToLowerInvariant()] = @($mObj[$mk])
                                        }
                                    }
                                } catch {}
                            }

                            $bestCand = $null
                            $bestMatch = $null
                            $bestTotalScore = -99999.0
                            $routeNameNorm = if ($routeName) { ($routeName.ToLowerInvariant() -replace '[^a-z0-9]+', '') } else { "" }
                            $maxCheck = [math]::Min(5, $cands.Count)
                            if (-not $fallbackOnly) {
                                for ($ci = 0; $ci -lt $maxCheck; $ci++) {
                                    $cand = $cands[$ci]
                                    $cKey = [string]$cand.key
                                    $svcFiles = New-Object 'System.Collections.Generic.List[string]'
                                    $localSvcPath = Join-Path $svcDir ("local-" + $cKey + ".json")
                                    if (-not (Test-Path -LiteralPath $localSvcPath)) {
                                        try {
                                            $extRep = [XeneonHud.TswPakExtractor]::ExtractSinglePakTimetable($cand.pakPath, $svcDir)
                                            if ($extRep["ok"] -and $extRep["outputFile"]) {
                                                $localSvcPath = Join-Path $svcDir ([string]$extRep["outputFile"])
                                            }
                                        } catch {}
                                    }
                                    if (Test-Path -LiteralPath $localSvcPath) { [void]$svcFiles.Add($localSvcPath) }
                                    $cKeyLow = $cKey.ToLowerInvariant()
                                    if ($suppMap.ContainsKey($cKeyLow)) {
                                        foreach ($sFn in $suppMap[$cKeyLow]) {
                                            $sFp = Join-Path $svcDir ([string]$sFn)
                                            if ((Test-Path -LiteralPath $sFp) -and -not $svcFiles.Contains($sFp)) {
                                                [void]$svcFiles.Add($sFp)
                                            }
                                        }
                                    }

                                    foreach ($svcFile in $svcFiles) {
                                        $mRes = [XeneonHud.TswPakRouteExtractor]::MatchServiceFromLocalJson($svcFile, $serviceName, $simTime, $aheadList)
                                        if ($null -eq $mRes -or -not $mRes.matched -or $null -eq $mRes.service) { continue }

                                        $sc = [double]$mRes.score - ([double]$cand.tileDistKm * 5.0)
                                        if ($routeNameNorm.Length -ge 4 -and ($routeNameNorm.Contains($cKey) -or $cKey.Contains($routeNameNorm))) {
                                            $sc += 35.0
                                        }
                                        if ($sc -gt $bestTotalScore) {
                                            $bestTotalScore = $sc
                                            $bestCand = $cand
                                            $bestMatch = $mRes
                                        }
                                    }
                                }
                            }

                            if ($null -eq $bestCand -or $null -eq $bestMatch) {
                                $bestFb = $null
                                $bestFbScore = -99999.0
                                for ($ci = 0; $ci -lt $maxCheck; $ci++) {
                                    $cand = $cands[$ci]
                                    $cDlc = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$cand.key)
                                    $fb = [XeneonHud.TswPakRouteExtractor]::MatchPrebuiltCorridorFallback($routesDir, $segmentsDir, $cDlc, $lat, $lon, $aheadList, $wantGnt)
                                    if ($null -eq $fb -or -not $fb.matched) { continue }
                                    $sc = [double]$fb.score - ([double]$cand.tileDistKm * 4.0)
                                    if ($routeNameNorm.Length -ge 4 -and ($routeNameNorm.Contains($cDlc) -or $cDlc.Contains($routeNameNorm))) {
                                        $sc += 35.0
                                    }
                                    if ($sc -gt $bestFbScore) {
                                        $bestFbScore = $sc
                                        $bestFb = $fb
                                    }
                                }
                                if ($null -ne $bestFb -and $bestFb.matched) {
                                    $job["dlcId"]            = [string]$bestFb.dlcId
                                    $job["segmentId"]        = [string]$bestFb.segmentId
                                    $job["lineId"]           = [string]$bestFb.lineId
                                    $job["serviceName"]      = if ($serviceName) { $serviceName } else { "Szenario/Freies Spiel" }
                                    $job["fromNode"]         = [string]$bestFb.fromNode
                                    $job["toNode"]           = [string]$bestFb.toNode
                                    $job["reused"]           = $true
                                    $job["scenarioFallback"] = $true
                                    $job["entryCount"]       = [int]$bestFb.entryCount
                                    $job["lengthKm"]         = [double]$bestFb.lengthKm
                                    $job["phase"]            = "Bereit (Szenario-Korridor)"
                                    $job["status"]           = "ready"
                                    $job["updatedUtc"]       = [DateTime]::UtcNow
                                    return
                                }
                                $job["status"] = "no_match"
                                $job["phase"] = "Dienst nicht im PAK"
                                $job["error"] = "Kein passender Dienst oder vorgebauter Korridor gefunden."
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                return
                            }

                            $dlcId = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$bestCand.key)
                            $pakObj = $null
                            $fromNode = if (-not [string]::IsNullOrWhiteSpace($bestMatch.fromStation)) { [string]$bestMatch.fromStation } else { "" }
                            $toNode   = if (-not [string]::IsNullOrWhiteSpace($bestMatch.toStation))   { [string]$bestMatch.toStation }   else { "Ziel" }
                            if ([string]::IsNullOrWhiteSpace($fromNode)) {
                                try {
                                    $pakObj = [XeneonHud.TswPakRouteExtractor]::LoadOrExtractRouteObject($pakRoutesDir, $dlcId, $explicitPakDir, $false)
                                    if ($null -ne $pakObj -and $pakObj.ok) {
                                        $fromNode = [XeneonHud.TswPakRouteExtractor]::FindNearestMarkerStationName($pakObj, $lat, $lon, 4500.0)
                                    }
                                } catch {}
                                if ([string]::IsNullOrWhiteSpace($fromNode)) { $fromNode = "Start" }
                            }
                            $fromSlug = [XeneonHud.TswPakRouteExtractor]::FoldSlug($fromNode, 22)
                            $toSlug   = [XeneonHud.TswPakRouteExtractor]::FoldSlug($toNode, 22)
                            $clsTag   = [XeneonHud.TswPakRouteExtractor]::ClassifyServiceTag($bestMatch.service)
                            if (-not $clsTag -and $null -ne $bestMatch.service -and [string]$bestMatch.service.serviceClass -ieq "freight") { $clsTag = "-frt" }
                            if (-not $clsTag -and $serviceName -match '^\s*S\s*-?\s*\d+') { $clsTag = "-sbahn" }
                            elseif (-not $clsTag -and $serviceName -match '^\s*(ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|EN|FLX|THA|EST|AVE|WB|IR)(?=$|[\s\-\d])') { $clsTag = "-fv" }
                            $segId    = [XeneonHud.TswGeoMapper]::SanitizeRouteId("seg-pak-" + $dlcId + "-" + $fromSlug + "-" + $toSlug + $clsTag)
                            $lineId   = $segId -replace '^seg-', 'tsw-'
                            $viaStation = ""

                            $segPath = Join-Path $segmentsDir ($segId + ".json")
                            $netDir  = Join-Path $routesDir $dlcId
                            $netPath = Join-Path $netDir "network.json"

                            $utf8NoBom = New-Object System.Text.UTF8Encoding($false)

                            $checkSegReusableFn = {
                                param([string]$sPath, [string]$nPath, [string]$lId)
                                if (-not (Test-Path -LiteralPath $sPath) -or -not (Test-Path -LiteralPath $nPath)) { return $false }
                                try {
                                    $nRaw = [System.IO.File]::ReadAllText($nPath, $utf8NoBom)
                                    $nObj = $nRaw | ConvertFrom-Json
                                    foreach ($el in @($nObj.lines)) {
                                        if ($null -ne $el -and [string]$el.id -eq $lId) { return $true }
                                    }
                                } catch {}
                                return $false
                            }

                            if (-not $forceRebuild -and (& $checkSegReusableFn $segPath $netPath $lineId)) {
                                # Verify intermediate stops do not diverge > 300m onto another branch
                                try {
                                    $pakObj = [XeneonHud.TswPakRouteExtractor]::LoadOrExtractRouteObject($pakRoutesDir, $dlcId, $explicitPakDir, $false)
                                    $exPoly = [XeneonHud.TswPakRouteExtractor]::LoadSegmentPolylinePoints($segPath)
                                    [string]$divVia = ""
                                    [double]$divM = 0.0
                                    if ($null -ne $pakObj -and $pakObj.ok -and $null -ne $exPoly -and $exPoly.Count -ge 2 -and
                                        [XeneonHud.TswPakRouteExtractor]::CheckServiceDivergence($pakObj, $bestMatch.service, $exPoly, 300.0, [ref]$divVia, [ref]$divM)) {
                                        $viaSlug = [XeneonHud.TswPakRouteExtractor]::FoldSlug($divVia, 16)
                                        $viaStation = $divVia
                                        $segId  = [XeneonHud.TswGeoMapper]::SanitizeRouteId($segId + "-via-" + $viaSlug)
                                        $lineId = $segId -replace '^seg-', 'tsw-'
                                        $segPath = Join-Path $segmentsDir ($segId + ".json")
                                    }
                                } catch {}

                                if (& $checkSegReusableFn $segPath $netPath $lineId) {
                                    $useSegId = $segId
                                    $useLineId = $lineId
                                    $useSegPath = $segPath
                                    $needBuildMissingGnt = $false
                                    if ($wantGnt -and $clsTag -ne "-frt" -and $clsTag -ne "-sbahn") {
                                        $gntSegId = $segId + "-gnt"
                                        $gntLineId = $lineId + "-gnt"
                                        $gntSegPath = Join-Path $segmentsDir ($gntSegId + ".json")
                                        if (& $checkSegReusableFn $gntSegPath $netPath $gntLineId) {
                                            $useSegId = $gntSegId
                                            $useLineId = $gntLineId
                                            $useSegPath = $gntSegPath
                                        } else {
                                            try {
                                                if ($null -eq $pakObj) { $pakObj = [XeneonHud.TswPakRouteExtractor]::LoadOrExtractRouteObject($pakRoutesDir, $dlcId, $explicitPakDir, $false) }
                                                if ($null -ne $pakObj -and $null -ne $pakObj.speeds) {
                                                    foreach ($spChk in $pakObj.speeds) {
                                                        if ($spChk.gntKmh -ge 5) { $needBuildMissingGnt = $true; break }
                                                    }
                                                }
                                            } catch {}
                                        }
                                    }
                                    if (-not $needBuildMissingGnt) {
                                        $exLen = 0.0; $exCnt = 0
                                        try {
                                            $exSegObj = ([System.IO.File]::ReadAllText($useSegPath, $utf8NoBom)) | ConvertFrom-Json
                                            if ($null -ne $exSegObj.lengthKm) { $exLen = [double]$exSegObj.lengthKm }
                                            if ($null -ne $exSegObj.entries)  { $exCnt = @($exSegObj.entries).Count }
                                        } catch {}
                                        $job["dlcId"]       = $dlcId
                                        $job["segmentId"]   = $useSegId
                                        $job["lineId"]      = $useLineId
                                        $job["serviceName"] = [string]$bestMatch.service.name
                                        $job["fromNode"]    = $fromNode
                                        $job["toNode"]      = $toNode
                                        $job["reused"]      = $true
                                        $job["entryCount"]  = $exCnt
                                        $job["lengthKm"]    = $exLen
                                        $job["phase"]       = "Bereit (Segment wiederverwendet)"
                                        $job["status"]      = "ready"
                                        $job["updatedUtc"]  = [DateTime]::UtcNow
                                        return
                                    }
                                }
                            }

                            if ($null -eq $pakObj) {
                                $job["phase"] = "Extrahiere PAK-Strecke…"
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                $pakObj = [XeneonHud.TswPakRouteExtractor]::LoadOrExtractRouteObject($pakRoutesDir, $dlcId, $explicitPakDir, $false)
                            }
                            if ($null -eq $pakObj -or -not $pakObj.ok) {
                                $job["status"] = "error"
                                $job["error"] = if ($pakObj -and $pakObj.error) { [string]$pakObj.error } else { "PAK-Extraktion fehlgeschlagen." }
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                return
                            }

                            $job["phase"] = "Route Fahrweg…"
                            $job["updatedUtc"] = [DateTime]::UtcNow
                            $rRes = [XeneonHud.TswPakRouteExtractor]::RouteServiceOnPakGraph($pakRoutesDir, $dlcId, $explicitPakDir, $bestMatch.service, $true, $false, $lat, $lon)
                            if ($null -eq $rRes -or -not $rRes.ok -or $null -eq $rRes.polyline -or $rRes.polyline.Count -lt 2) {
                                $fbList = New-Object 'System.Collections.Generic.List[string]'
                                if ($null -ne $aheadList) {
                                    foreach ($ahItem in $aheadList) {
                                        if (-not [string]::IsNullOrWhiteSpace([string]$ahItem)) { [void]$fbList.Add([string]$ahItem) }
                                    }
                                }
                                if (-not [string]::IsNullOrWhiteSpace($toNode) -and $toNode -ne "Ziel" -and -not $fbList.Contains($toNode)) {
                                    [void]$fbList.Add($toNode)
                                }
                                $fbMatch = [XeneonHud.TswPakRouteExtractor]::MatchPrebuiltCorridorFallback($routesDir, $segmentsDir, $dlcId, $lat, $lon, $fbList, $wantGnt)
                                if ($null -ne $fbMatch -and $fbMatch.matched) {
                                    $job["dlcId"]            = [string]$fbMatch.dlcId
                                    $job["segmentId"]        = [string]$fbMatch.segmentId
                                    $job["lineId"]           = [string]$fbMatch.lineId
                                    $job["serviceName"]      = if ($serviceName) { $serviceName } else { [string]$bestMatch.service.name }
                                    $job["fromNode"]         = [string]$fbMatch.fromNode
                                    $job["toNode"]           = [string]$fbMatch.toNode
                                    $job["reused"]           = $true
                                    $job["scenarioFallback"] = $true
                                    $job["entryCount"]       = [int]$fbMatch.entryCount
                                    $job["lengthKm"]         = [double]$fbMatch.lengthKm
                                    $job["phase"]            = "Bereit (Korridor-Fallback)"
                                    $job["status"]           = "ready"
                                    $job["updatedUtc"]       = [DateTime]::UtcNow
                                    return
                                }
                                $job["status"] = "error"
                                $job["error"] = if ($rRes -and $rRes.error) { [string]$rRes.error } else { "PAK-Routing fehlgeschlagen." }
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                return
                            }

                            $finalEntries = @($rRes.entries)
                            $ormEnriched = $false
                            $job["phase"] = "ORM-Abgleich (DS100/VzG/BÜ)…"
                            $job["updatedUtc"] = [DateTime]::UtcNow
                            try {
                                $ormPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                                foreach ($pt in $rRes.polyline) {
                                    $nd = New-Object XeneonHud.OrmTrackNode
                                    $nd.km  = [double]$pt[0]
                                    $nd.lat = [double]$pt[1]
                                    $nd.lon = [double]$pt[2]
                                    $ormPoly.Add($nd)
                                }
                                $ormEntsIn = New-Object 'System.Collections.Generic.List[XeneonHud.OrmEntry]'
                                foreach ($e in $rRes.entries) {
                                    $oe = New-Object XeneonHud.OrmEntry
                                    $oe.km = [double]$e.km
                                    $oe.lat = [double]$e.lat
                                    $oe.lon = [double]$e.lon
                                    $oe.ormLat = if ([math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { [double]$e.lat }
                                    $oe.ormLon = if ([math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { [double]$e.lon }
                                    $oe.vmax = [double]$e.vmax
                                    $oe.grad = [double]$e.grad
                                    $oe.kind = if ($e.kind) { [string]$e.kind } else { "" }
                                    $oe.tag = if ($e.tag) { [string]$e.tag } else { "" }
                                    $oe.label = if ($e.label) { [string]$e.label } else { "" }
                                    $oe.detail = if ($e.detail) { [string]$e.detail } else { "" }
                                    $oe.dir = if ($e.dir) { [string]$e.dir } else { "" }
                                    $oe.refCode = if ($e.refCode) { [string]$e.refCode } else { "" }
                                    $oe.ds100 = if ($e.ds100) { [string]$e.ds100 } else { "" }
                                    $oe.lengthM = [double]$e.lengthM
                                    $oe.isHp = [bool]$e.isHp
                                    $oe.isPortal = [bool]$e.isPortal
                                    $oe.isZs3 = [bool]$e.isZs3
                                    $oe.isGnt = ($null -ne $e.PSObject.Properties["isGnt"] -and [bool]$e.isGnt)
                                    $oe.gntRegVmax = if ($null -ne $e.PSObject.Properties["gntRegVmax"] -and $null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
                                    $oe.sigId = if ($e.sigId) { [string]$e.sigId } else { "" }
                                    $oe.cls = if ($e.cls) { [string]$e.cls } else { "" }
                                    $oe.source = if ($e.source) { [string]$e.source } else { "pak" }
                                    $oe.time = if ($e.time) { [string]$e.time } else { "" }
                                    $oe.arr = if ($e.arr) { [string]$e.arr } else { "" }
                                    $oe.dep = if ($e.dep) { [string]$e.dep } else { "" }
                                    $oe.door = if ($e.door) { [string]$e.door } else { "" }
                                    $oe.platform = if ($e.platform) { [string]$e.platform } else { "" }
                                    $oe.isScheduledStop = [bool]$e.isScheduledStop
                                    $oe.isPassingStation = [bool]$e.isPassingStation
                                    $oe.isFinalStop = [bool]$e.isFinalStop
                                    $oe.isTunnelExt = ($null -ne $e.PSObject.Properties["isTunnelExt"] -and [bool]$e.isTunnelExt)
                                    $oe.tunnelOffsetMin = if ($null -ne $e.PSObject.Properties["tunnelOffsetMin"] -and $null -ne $e.tunnelOffsetMin) { [double]$e.tunnelOffsetMin } else { 0.0 }
                                    $ormEntsIn.Add($oe)
                                }
                                $finalVzg = @()
                                $eRes = [XeneonHud.TswOrmRouter]::EnrichPakRouteWithOrm($ormPoly, $ormEntsIn, 10000)
                                if ($null -ne $eRes -and [bool]$eRes["ok"] -and $null -ne $eRes["entries"] -and @($eRes["entries"]).Count -gt 0) {
                                    $finalEntries = @($eRes["entries"])
                                    $ormEnriched = $true
                                    if ($eRes.ContainsKey("vzgSegments") -and $null -ne $eRes["vzgSegments"]) { $finalVzg = @($eRes["vzgSegments"]) }
                                }
                            } catch {}

                            $job["phase"] = "Speichere Segment & Linie…"
                            $job["updatedUtc"] = [DateTime]::UtcNow
                            $dlcLabel = if ($bestCand.name) { [string]$bestCand.name } else { $dlcId }
                            $saveFn = [scriptblock]::Create($saveCorridorCode)
                            $saveInfo = & $saveFn $routesDir $segmentsDir $gpsTracksDir $dlcId $dlcLabel $segId $lineId $fromNode $toNode $viaStation ([string]$bestMatch.service.name) 1 $rRes $finalEntries $ormEnriched "pak-auto" $finalVzg $false ""

                            $outSegId = $segId
                            $outLineId = $lineId
                            $outSaveInfo = $saveInfo
                            $outOrmEnriched = $ormEnriched
                            if ($rRes.hasGntData -and $clsTag -ne "-frt" -and $clsTag -ne "-sbahn") {
                                try {
                                    $gntRes = [XeneonHud.TswPakRouteExtractor]::RouteServiceOnPakGraph($pakRoutesDir, $dlcId, $explicitPakDir, $bestMatch.service, $true, $false, $lat, $lon, $true)
                                    if ($null -ne $gntRes -and $gntRes.ok -and $null -ne $gntRes.polyline -and $gntRes.polyline.Count -ge 2) {
                                        $gntFinalEntries = @($gntRes.entries)
                                        $gntOrmEnriched = $false
                                        $gntVzg = @()
                                        try {
                                            $gOrmPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                                            foreach ($pt in $gntRes.polyline) {
                                                $nd = New-Object XeneonHud.OrmTrackNode
                                                $nd.km = [double]$pt[0]; $nd.lat = [double]$pt[1]; $nd.lon = [double]$pt[2]
                                                $gOrmPoly.Add($nd)
                                            }
                                            $gOrmEntsIn = New-Object 'System.Collections.Generic.List[XeneonHud.OrmEntry]'
                                            foreach ($e in $gntRes.entries) {
                                                $oe = New-Object XeneonHud.OrmEntry
                                                $oe.km = [double]$e.km; $oe.lat = [double]$e.lat; $oe.lon = [double]$e.lon
                                                $oe.ormLat = if ([math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { [double]$e.lat }
                                                $oe.ormLon = if ([math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { [double]$e.lon }
                                                $oe.vmax = [double]$e.vmax; $oe.grad = [double]$e.grad
                                                $oe.kind = if ($e.kind) { [string]$e.kind } else { "" }
                                                $oe.tag = if ($e.tag) { [string]$e.tag } else { "" }
                                                $oe.label = if ($e.label) { [string]$e.label } else { "" }
                                                $oe.detail = if ($e.detail) { [string]$e.detail } else { "" }
                                                $oe.dir = if ($e.dir) { [string]$e.dir } else { "" }
                                                $oe.refCode = if ($e.refCode) { [string]$e.refCode } else { "" }
                                                $oe.ds100 = if ($e.ds100) { [string]$e.ds100 } else { "" }
                                                $oe.lengthM = [double]$e.lengthM
                                                $oe.isHp = [bool]$e.isHp; $oe.isPortal = [bool]$e.isPortal; $oe.isZs3 = [bool]$e.isZs3
                                                $oe.sigId = if ($e.sigId) { [string]$e.sigId } else { "" }
                                                $oe.cls = if ($e.cls) { [string]$e.cls } else { "" }
                                                $oe.source = if ($e.source) { [string]$e.source } else { "pak" }
                                                $oe.time = if ($e.time) { [string]$e.time } else { "" }
                                                $oe.arr = if ($e.arr) { [string]$e.arr } else { "" }
                                                $oe.dep = if ($e.dep) { [string]$e.dep } else { "" }
                                                $oe.door = if ($e.door) { [string]$e.door } else { "" }
                                                $oe.platform = if ($e.platform) { [string]$e.platform } else { "" }
                                                $oe.isScheduledStop = [bool]$e.isScheduledStop; $oe.isPassingStation = [bool]$e.isPassingStation; $oe.isFinalStop = [bool]$e.isFinalStop
                                                $oe.isTunnelExt = ($null -ne $e.PSObject.Properties["isTunnelExt"] -and [bool]$e.isTunnelExt)
                                                $oe.tunnelOffsetMin = if ($null -ne $e.PSObject.Properties["tunnelOffsetMin"] -and $null -ne $e.tunnelOffsetMin) { [double]$e.tunnelOffsetMin } else { 0.0 }
                                                $gOrmEntsIn.Add($oe)
                                            }
                                            $geRes = [XeneonHud.TswOrmRouter]::EnrichPakRouteWithOrm($gOrmPoly, $gOrmEntsIn, 10000)
                                            if ($null -ne $geRes -and [bool]$geRes["ok"] -and $null -ne $geRes["entries"] -and @($geRes["entries"]).Count -gt 0) {
                                                $gntFinalEntries = @($geRes["entries"])
                                                $gntOrmEnriched = $true
                                                if ($geRes.ContainsKey("vzgSegments") -and $null -ne $geRes["vzgSegments"]) { $gntVzg = @($geRes["vzgSegments"]) }
                                            }
                                        } catch {}
                                        $gntLbl = if ($gntRes.gntLabel) { [string]$gntRes.gntLabel } elseif ($rRes.gntLabel) { [string]$rRes.gntLabel } else { "GNT" }
                                        $gntSegId = $segId + "-gnt"
                                        $gntLineId = $lineId + "-gnt"
                                        $gntSaveInfo = & $saveFn $routesDir $segmentsDir $gpsTracksDir $dlcId $dlcLabel $gntSegId $gntLineId $fromNode $toNode $viaStation ([string]$bestMatch.service.name) 1 $gntRes $gntFinalEntries $gntOrmEnriched "pak-auto" $gntVzg $true $gntLbl
                                        if ($wantGnt) {
                                            $outSegId = $gntSegId
                                            $outLineId = $gntLineId
                                            $outSaveInfo = $gntSaveInfo
                                            $outOrmEnriched = $gntOrmEnriched
                                        }
                                    }
                                } catch {}
                            }

                            $job["dlcId"]           = $dlcId
                            $job["segmentId"]       = $outSegId
                            $job["lineId"]          = $outLineId
                            $job["serviceName"]     = [string]$bestMatch.service.name
                            $job["fromNode"]        = $fromNode
                            $job["toNode"]          = $toNode
                            $job["reused"]          = $false
                            $job["ormEnriched"]     = $outOrmEnriched
                            $job["entryCount"]      = [int]$outSaveInfo["entryCount"]
                            $job["lengthKm"]        = [double]$outSaveInfo["lengthKm"]
                            $job["needsRoutesBump"] = $true
                            $job["phase"]           = "Fertig"
                            $job["status"]          = "ready"
                            $job["updatedUtc"]      = [DateTime]::UtcNow
                        } catch {
                            $job["status"] = "error"
                            $job["error"] = $_.Exception.Message
                            $job["updatedUtc"] = [DateTime]::UtcNow
                        }
                    }

                    $ps = [powershell]::Create()
                    $null = $ps.AddScript($bgWorker)
                    $null = $ps.AddArgument($job)
                    $null = $ps.AddArgument($script:PakRoutesDir)
                    $null = $ps.AddArgument($script:RoutesDir)
                    $null = $ps.AddArgument($script:SegmentsDir)
                    $null = $ps.AddArgument($script:GpsTracksDir)
                    $null = $ps.AddArgument($lat)
                    $null = $ps.AddArgument($lon)
                    $null = $ps.AddArgument($serviceName)
                    $null = $ps.AddArgument($simTime)
                    $null = $ps.AddArgument($routeName)
                    $null = $ps.AddArgument($aheadArr)
                    $null = $ps.AddArgument($forceRebuild)
                    $null = $ps.AddArgument($fallbackOnly)
                    $null = $ps.AddArgument($script:PakSaveCorridorCode)
                    $null = $ps.AddArgument((Get-ConfiguredTswPakDir))
                    $null = $ps.AddArgument($wantGnt)
                    $asyncHandle = $ps.BeginInvoke()
                    $script:PakAutoBuildHandles[$jobId] = @{ ps = $ps; handle = $asyncHandle }

                    Send-Json $res ([ordered]@{
                        ok     = $true
                        status = "building"
                        jobId  = $jobId
                        phase  = [string]$job["phase"]
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; status = "error"; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/auto-build-status" -and $req.Method -eq "GET") {
                try {
                    $qJobId = if ($req.Query.ContainsKey("jobId")) { [string]$req.Query["jobId"] } else { "" }
                    if ([string]::IsNullOrWhiteSpace($qJobId) -or -not $script:PakAutoBuildJobs.ContainsKey($qJobId)) {
                        Send-Json $res ([ordered]@{ ok = $false; status = "error"; error = "Unbekannte jobId" })
                        return $true
                    }
                    $job = $script:PakAutoBuildJobs[$qJobId]
                    if ([bool]$job["needsRoutesBump"]) {
                        $job["needsRoutesBump"] = $false
                        $script:SegObjCache = $null
                        $script:RoutesVersion++
                    }
                    if ($job["status"] -ne "building" -and $script:PakAutoBuildHandles.ContainsKey($qJobId)) {
                        $hObj = $script:PakAutoBuildHandles[$qJobId]
                        try { if ($null -ne $hObj.ps -and $null -ne $hObj.handle) { $null = $hObj.ps.EndInvoke($hObj.handle) } } catch {}
                        try { if ($null -ne $hObj.ps) { $hObj.ps.Dispose() } } catch {}
                        $script:PakAutoBuildHandles.Remove($qJobId)
                    }
                    Send-Json $res ([ordered]@{
                        ok               = ($job["status"] -ne "error")
                        jobId            = [string]$job["jobId"]
                        status           = [string]$job["status"]
                        phase            = [string]$job["phase"]
                        dlcId            = [string]$job["dlcId"]
                        segmentId        = [string]$job["segmentId"]
                        lineId           = [string]$job["lineId"]
                        serviceName      = [string]$job["serviceName"]
                        fromNode         = [string]$job["fromNode"]
                        toNode           = [string]$job["toNode"]
                        reused           = [bool]$job["reused"]
                        scenarioFallback = [bool]$job["scenarioFallback"]
                        ormEnriched      = [bool]$job["ormEnriched"]
                        entryCount       = [int]$job["entryCount"]
                        lengthKm         = [double]$job["lengthKm"]
                        error            = [string]$job["error"]
                        routesVersion    = $script:RoutesVersion
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; status = "error"; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/batch-build" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    if ($null -ne $script:PakBatchJob -and $script:PakBatchJob["status"] -eq "running") {
                        Send-Json $res ([ordered]@{ ok = $false; error = "Batch-Vorbau läuft bereits."; job = $script:PakBatchJob })
                        return $true
                    }
                    if ($null -ne $script:PakBatchHandle) {
                        try { if ($null -ne $script:PakBatchHandle.ps -and $null -ne $script:PakBatchHandle.handle) { $null = $script:PakBatchHandle.ps.EndInvoke($script:PakBatchHandle.handle) } } catch {}
                        try { if ($null -ne $script:PakBatchHandle.ps) { $script:PakBatchHandle.ps.Dispose() } } catch {}
                        $script:PakBatchHandle = $null
                    }

                    $mode = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.mode)) { ([string]$body.mode).Trim().ToLowerInvariant() } else { "single" }
                    $key  = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.key))  { ([string]$body.key).Trim() } else { "" }
                    if ($mode -ne "all" -and [string]::IsNullOrWhiteSpace($key)) {
                        throw "Fehlender Parameter 'key' für Einzelstrecken-Vorbau."
                    }
                    $withOrm = if ($null -ne $body -and $null -ne $body.withOrm) { [bool]$body.withOrm } else { $true }
                    $includeFreight = if ($null -ne $body -and $null -ne $body.includeFreight) { [bool]$body.includeFreight } else { $true }
                    $includeDepot = if ($null -ne $body -and $null -ne $body.includeDepot) { [bool]$body.includeDepot } else { $false }
                    $forceRebuild = if ($null -ne $body -and $null -ne $body.forceRebuild) { [bool]$body.forceRebuild } else { $false }
                    $enrichMissingOrm = if ($null -ne $body -and $null -ne $body.enrichMissingOrm) { [bool]$body.enrichMissingOrm } else { $true }

                    $batchJobId = "bb-" + [Guid]::NewGuid().ToString("N").Substring(0, 10)
                    $bJob = [System.Collections.Hashtable]::Synchronized(@{
                        ok              = $true
                        jobId           = $batchJobId
                        status          = "running"
                        mode            = $mode
                        cancelRequested = $false
                        startedUtc      = [DateTime]::UtcNow
                        updatedUtc      = [DateTime]::UtcNow
                        phase           = "Liste lokale Strecken-PAKs…"
                        routeIdx        = 0
                        routeTotal      = 0
                        currentRoute    = ""
                        corridorIdx     = 0
                        corridorTotal   = 0
                        currentCorridor = ""
                        created         = 0
                        skipped         = 0
                        branchSplits    = 0
                        failed          = 0
                        ormRoutes       = 0
                        ormSkippedGps   = 0
                        ormBackfilled   = 0
                        skippedRoutes   = 0
                        needsRoutesBump = $false
                        error           = ""
                        recentLog       = [System.Collections.ArrayList]::Synchronized((New-Object System.Collections.ArrayList))
                    })
                    $script:PakBatchJob = $bJob

                    $batchWorker = {
                        param(
                            $job,
                            [string]$pakRoutesDir,
                            [string]$routesDir,
                            [string]$segmentsDir,
                            [string]$gpsTracksDir,
                            [string]$mode,
                            [string]$singleKey,
                            [bool]$withOrm,
                            [bool]$includeFreight,
                            [bool]$includeDepot,
                            [bool]$forceRebuild,
                            [string]$saveCorridorCode,
                            [bool]$enrichMissingOrm,
                            [string]$explicitPakDir
                        )
                        $pushLogFn = {
                            param([string]$msg)
                            if ([string]::IsNullOrWhiteSpace($msg)) { return }
                            $ts = [DateTime]::Now.ToString("HH:mm:ss", [System.Globalization.CultureInfo]::InvariantCulture)
                            [void]$job["recentLog"].Add("[$ts] $msg")
                            while ($job["recentLog"].Count -gt 50) {
                                try { $job["recentLog"].RemoveAt(0) } catch { break }
                            }
                            $job["updatedUtc"] = [DateTime]::UtcNow
                        }
                        try {
                            $allPaks = [XeneonHud.TswPakRouteExtractor]::ListLocalRoutePaks($pakRoutesDir, $explicitPakDir)
                            $targets = New-Object System.Collections.Generic.List[object]
                            if ($null -ne $allPaks) {
                                foreach ($pk in $allPaks) {
                                    if ($mode -eq "all") {
                                        $targets.Add($pk)
                                    } else {
                                        $pkNorm = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$pk.key)
                                        $skNorm = [XeneonHud.TswGeoMapper]::SanitizeRouteId($singleKey)
                                        if ([string]::Equals([string]$pk.key, $singleKey, [StringComparison]::OrdinalIgnoreCase) -or
                                            [string]::Equals([string]$pk.pakFile, $singleKey, [StringComparison]::OrdinalIgnoreCase) -or
                                            $pkNorm -eq $skNorm) {
                                            $targets.Add($pk)
                                            break
                                        }
                                    }
                                }
                            }
                            if ($targets.Count -eq 0) {
                                $job["status"] = "error"
                                $job["phase"] = "Keine passende Strecke"
                                $job["error"] = "Keine passende lokale PAK-Strecke gefunden."
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                return
                            }

                            $svcDir = Join-Path $routesDir "services"
                            if (-not (Test-Path -LiteralPath $svcDir)) { $null = New-Item -ItemType Directory -Path $svcDir -Force }
                            $saveFn = [scriptblock]::Create($saveCorridorCode)
                            $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                            $job["routeTotal"] = $targets.Count

                            for ($ri = 0; $ri -lt $targets.Count; $ri++) {
                                if ([bool]$job["cancelRequested"]) { break }
                                $pak = $targets[$ri]
                                $cKey = [string]$pak.key
                                $dlcId = [XeneonHud.TswGeoMapper]::SanitizeRouteId($cKey)
                                $dlcLabel = if ($pak.name) { [string]$pak.name } else { $dlcId }
                                $job["routeIdx"] = $ri + 1
                                $job["currentRoute"] = $dlcLabel
                                $job["corridorIdx"] = 0
                                $job["corridorTotal"] = 0
                                $job["currentCorridor"] = ""
                                $job["phase"] = "Extrahiere Fahrplan: $dlcLabel…"
                                $job["updatedUtc"] = [DateTime]::UtcNow

                                $localSvcPath = Join-Path $svcDir ("local-" + $cKey + ".json")
                                if (-not (Test-Path -LiteralPath $localSvcPath)) {
                                    try {
                                        $extRep = [XeneonHud.TswPakExtractor]::ExtractSinglePakTimetable($pak.pakPath, $svcDir)
                                        if ($extRep["ok"] -and $extRep["outputFile"]) {
                                            $localSvcPath = Join-Path $svcDir ([string]$extRep["outputFile"])
                                        }
                                    } catch {}
                                }
                                if (-not (Test-Path -LiteralPath $localSvcPath)) {
                                    $job["skippedRoutes"] = [int]$job["skippedRoutes"] + 1
                                    & $pushLogFn "Skip $dlcLabel (kein Fahrplan im PAK)"
                                    continue
                                }

                                $plans = [XeneonHud.TswPakRouteExtractor]::PlanCorridorsFromLocalJson($localSvcPath, $dlcId, $includeFreight, $includeDepot)
                                if ($null -eq $plans -or $plans.Count -eq 0) {
                                    $job["skippedRoutes"] = [int]$job["skippedRoutes"] + 1
                                    & $pushLogFn "Skip $dlcLabel (0 verwertbare Korridore)"
                                    continue
                                }

                                $job["phase"] = "Lade Gleisnetz: $dlcLabel…"
                                $job["updatedUtc"] = [DateTime]::UtcNow
                                $pakObj = [XeneonHud.TswPakRouteExtractor]::LoadOrExtractRouteObject($pakRoutesDir, $dlcId, $explicitPakDir, $false)
                                if ($null -eq $pakObj -or -not $pakObj.ok -or $null -eq $pakObj.ribbons -or $pakObj.ribbons.Count -eq 0) {
                                    $job["skippedRoutes"] = [int]$job["skippedRoutes"] + 1
                                    & $pushLogFn "Fehler $dlcLabel (Gleisnetz nicht extrahierbar)"
                                    continue
                                }

                                $netDir  = Join-Path $routesDir $dlcId
                                $netPath = Join-Path $netDir "network.json"
                                $existingLines = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::Ordinal)
                                if (Test-Path -LiteralPath $netPath) {
                                    try {
                                        $exNet = ([System.IO.File]::ReadAllText($netPath, $utf8NoBom)) | ConvertFrom-Json
                                        foreach ($el in @($exNet.lines)) {
                                            if ($null -ne $el -and $el.id) { [void]$existingLines.Add([string]$el.id) }
                                        }
                                    } catch {}
                                }

                                $dlcOsm = @{ attempted = $false; json = $null }
                                $dictHasKeyFn = {
                                    param($dict, [string]$k)
                                    if ($null -eq $dict) { return $false }
                                    if ($dict -is [System.Collections.Generic.IDictionary[string, object]]) { return $dict.ContainsKey($k) }
                                    if ($dict -is [System.Collections.Hashtable]) { return $dict.ContainsKey($k) }
                                    return $dict.Contains($k)
                                }
                                $ensureDlcOsmFn = {
                                    if ($withOrm -and -not [bool]$dlcOsm["attempted"]) {
                                        $dlcOsm["attempted"] = $true
                                        $prevPhase = [string]$job["phase"]
                                        $job["phase"] = "Lade ORM-Daten einmalig: $dlcLabel…"
                                        $job["updatedUtc"] = [DateTime]::UtcNow
                                        $stripBboxes = [XeneonHud.TswPakRouteExtractor]::ComputePakRouteStripBboxes($pakObj, 8)
                                        if ($null -ne $stripBboxes -and $stripBboxes.Count -gt 0) {
                                            try {
                                                [bool]$osmCached = $false
                                                $ormCacheDir = Join-Path $pakRoutesDir "orm-cache"
                                                $ormCacheFile = Join-Path $ormCacheDir ($dlcId + ".osm.json.gz")
                                                $loadedJson = [XeneonHud.TswOrmRouter]::FetchOrLoadCachedOverpassJsonForBboxes($ormCacheFile, $stripBboxes, 45000, [ref]$osmCached)
                                                if (-not [string]::IsNullOrEmpty($loadedJson)) {
                                                    $dlcOsm["json"] = $loadedJson
                                                    $job["ormRoutes"] = [int]$job["ormRoutes"] + 1
                                                    if ($osmCached) {
                                                        & $pushLogFn "  ORM-Abgleich für $dlcLabel aus lokalem Cache geladen"
                                                    } else {
                                                        $stripNote = if ($stripBboxes.Count -gt 1) { " ($($stripBboxes.Count) Streifen)" } else { "" }
                                                        & $pushLogFn "  ORM-Abgleich für $dlcLabel geladen$stripNote (lokal gecacht)"
                                                    }
                                                }
                                            } catch {
                                                $dlcOsm["json"] = $null
                                                & $pushLogFn "  ORM-Abgleich für $dlcLabel übersprungen ($($_.Exception.Message))"
                                            }
                                        }
                                        if ($prevPhase) { $job["phase"] = $prevPhase }
                                    }
                                }
                                $buildOrmEntriesFn = {
                                    param($rawEnts)
                                    $ormEntsIn = New-Object 'System.Collections.Generic.List[XeneonHud.OrmEntry]'
                                    foreach ($e in @($rawEnts)) {
                                        if ($null -eq $e) { continue }
                                        $oe = New-Object XeneonHud.OrmEntry
                                        $oe.km = if ($null -ne $e.km) { [double]$e.km } else { 0.0 }
                                        $oe.lat = if ($null -ne $e.lat) { [double]$e.lat } else { 0.0 }
                                        $oe.lon = if ($null -ne $e.lon) { [double]$e.lon } else { 0.0 }
                                        $oe.ormLat = if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { $oe.lat }
                                        $oe.ormLon = if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { $oe.lon }
                                        $oe.vmax = if ($null -ne $e.vmax) { [double]$e.vmax } else { 0.0 }
                                        $oe.grad = if ($null -ne $e.grad) { [double]$e.grad } else { 0.0 }
                                        $oe.kind = if ($e.kind) { [string]$e.kind } else { "" }
                                        $oe.tag = if ($e.tag) { [string]$e.tag } else { "" }
                                        $oe.label = if ($e.label) { [string]$e.label } else { "" }
                                        $oe.detail = if ($e.detail) { [string]$e.detail } else { "" }
                                        $oe.dir = if ($e.dir) { [string]$e.dir } else { "" }
                                        if ($e -is [System.Collections.IDictionary]) {
                                            $rf = if (& $dictHasKeyFn $e "ref") { [string]$e["ref"] } else { "" }
                                            if (-not $rf -and (& $dictHasKeyFn $e "refCode")) { $rf = [string]$e["refCode"] }
                                            $oe.refCode = $rf
                                        } else {
                                            $rf = if ($null -ne $e.PSObject.Properties["ref"] -and $e.ref) { [string]$e.ref } elseif ($null -ne $e.PSObject.Properties["refCode"] -and $e.refCode) { [string]$e.refCode } else { "" }
                                            $oe.refCode = $rf
                                        }
                                        $oe.ds100 = if ($e.ds100) { [string]$e.ds100 } else { "" }
                                        $oe.lengthM = if ($null -ne $e.lengthM) { [double]$e.lengthM } else { 0.0 }
                                        $oe.isHp = [bool]$e.isHp; $oe.isPortal = [bool]$e.isPortal; $oe.isZs3 = [bool]$e.isZs3
                                        $oe.isGnt = ($null -ne $e.PSObject.Properties["isGnt"] -and [bool]$e.isGnt)
                                        $oe.gntRegVmax = if ($null -ne $e.PSObject.Properties["gntRegVmax"] -and $null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
                                        $oe.sigId = if ($null -ne $e.PSObject.Properties["sigId"] -and $e.sigId) { [string]$e.sigId } else { "" }
                                        $oe.cls = if ($null -ne $e.PSObject.Properties["cls"] -and $e.cls) { [string]$e.cls } else { "" }
                                        $oe.source = if ($null -ne $e.PSObject.Properties["source"] -and $e.source) { [string]$e.source } else { "pak" }
                                        $oe.time = if ($e.time) { [string]$e.time } else { "" }
                                        $oe.arr = if ($e.arr) { [string]$e.arr } else { "" }
                                        $oe.dep = if ($e.dep) { [string]$e.dep } else { "" }
                                        $oe.door = if ($e.door) { [string]$e.door } else { "" }
                                        $oe.platform = if ($e.platform) { [string]$e.platform } else { "" }
                                        $oe.isScheduledStop = [bool]$e.isScheduledStop
                                        $oe.isPassingStation = [bool]$e.isPassingStation
                                        $oe.isFinalStop = [bool]$e.isFinalStop
                                        $oe.isTunnelExt = ($null -ne $e.PSObject.Properties["isTunnelExt"] -and [bool]$e.isTunnelExt)
                                        $oe.tunnelOffsetMin = if ($null -ne $e.PSObject.Properties["tunnelOffsetMin"] -and $null -ne $e.tunnelOffsetMin) { [double]$e.tunnelOffsetMin } else { 0.0 }
                                        $ormEntsIn.Add($oe)
                                    }
                                    return ,$ormEntsIn
                                }
                                $dictToSegEntriesFn = {
                                    param($rawEnts)
                                    $segOutEnts = New-Object System.Collections.Generic.List[object]
                                    foreach ($e in @($rawEnts)) {
                                        if ($null -eq $e) { continue }
                                        if ($e -is [System.Collections.IDictionary]) {
                                            $ekm = [double]$e["km"]; $elat = [double]$e["lat"]; $elon = [double]$e["lon"]
                                            $eoLat = [double]$e["ormLat"]; $eoLon = [double]$e["ormLon"]
                                            $evmax = [double]$e["vmax"]; $ekind = [string]$e["kind"]; $elbl = [string]$e["label"]
                                            $edet = [string]$e["detail"]; $etag = [string]$e["tag"]; $edir = [string]$e["dir"]
                                            $eref = if (& $dictHasKeyFn $e "ref") { [string]$e["ref"] } else { "" }
                                            if (-not $eref -and (& $dictHasKeyFn $e "refCode")) { $eref = [string]$e["refCode"] }
                                            $eds = [string]$e["ds100"]; $elen = [double]$e["lengthM"]
                                            $ehp = [bool]$e["isHp"]; $epor = [bool]$e["isPortal"]; $ezs3 = [bool]$e["isZs3"]; $egrad = [double]$e["grad"]
                                            $egnt = if (& $dictHasKeyFn $e "isGnt") { [bool]$e["isGnt"] } else { $false }
                                            $egntReg = if (& $dictHasKeyFn $e "gntRegVmax") { [double]$e["gntRegVmax"] } else { 0.0 }
                                            $etime = [string]$e["time"]; $earr = [string]$e["arr"]; $edep = [string]$e["dep"]
                                            $edoor = [string]$e["door"]; $eplat = [string]$e["platform"]
                                            $esched = [bool]$e["isScheduledStop"]; $epass = [bool]$e["isPassingStation"]; $efin = [bool]$e["isFinalStop"]
                                            $etun = if (& $dictHasKeyFn $e "isTunnelExt") { [bool]$e["isTunnelExt"] } else { $false }
                                            $etoff = if (& $dictHasKeyFn $e "tunnelOffsetMin") { [double]$e["tunnelOffsetMin"] } else { 0.0 }
                                            $esrc = if (& $dictHasKeyFn $e "source") { [string]$e["source"] } else { "" }
                                        } else {
                                            $ekm = [double]$e.km; $elat = [double]$e.lat; $elon = [double]$e.lon
                                            $eoLat = [double]$e.ormLat; $eoLon = [double]$e.ormLon
                                            $evmax = [double]$e.vmax; $ekind = [string]$e.kind; $elbl = [string]$e.label
                                            $edet = [string]$e.detail; $etag = [string]$e.tag; $edir = [string]$e.dir
                                            $eref = if ($null -ne $e.PSObject.Properties["ref"] -and $e.ref) { [string]$e.ref } elseif ($null -ne $e.PSObject.Properties["refCode"] -and $e.refCode) { [string]$e.refCode } else { "" }
                                            $eds = [string]$e.ds100; $elen = [double]$e.lengthM
                                            $ehp = [bool]$e.isHp; $epor = [bool]$e.isPortal; $ezs3 = [bool]$e.isZs3; $egrad = [double]$e.grad
                                            $egnt = ($null -ne $e.PSObject.Properties["isGnt"] -and [bool]$e.isGnt)
                                            $egntReg = if ($null -ne $e.PSObject.Properties["gntRegVmax"] -and $null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
                                            $etime = [string]$e.time; $earr = [string]$e.arr; $edep = [string]$e.dep
                                            $edoor = [string]$e.door; $eplat = [string]$e.platform
                                            $esched = [bool]$e.isScheduledStop; $epass = [bool]$e.isPassingStation; $efin = [bool]$e.isFinalStop
                                            $etun = ($null -ne $e.PSObject.Properties["isTunnelExt"] -and [bool]$e.isTunnelExt)
                                            $etoff = if ($null -ne $e.PSObject.Properties["tunnelOffsetMin"] -and $null -ne $e.tunnelOffsetMin) { [double]$e.tunnelOffsetMin } else { 0.0 }
                                            $esrc = if ($null -ne $e.PSObject.Properties["source"] -and $e.source) { [string]$e.source } else { "" }
                                        }
                                        if ([math]::Abs($eoLat) -le 1.0 -or [math]::Abs($eoLon) -le 1.0) { $eoLat = $elat; $eoLon = $elon }
                                        $segOutEnts.Add([ordered]@{
                                            km               = [math]::Round($ekm, 3)
                                            lat              = [math]::Round($elat, 6)
                                            lon              = [math]::Round($elon, 6)
                                            ormLat           = [math]::Round($eoLat, 6)
                                            ormLon           = [math]::Round($eoLon, 6)
                                            vmax             = [math]::Round($evmax, 0)
                                            kind             = $ekind
                                            label            = $elbl
                                            detail           = $edet
                                            tag              = $etag
                                            dir              = $edir
                                            ref              = $eref
                                            ds100            = $eds
                                            lengthM          = [math]::Round($elen, 0)
                                            isHp             = $ehp
                                            isPortal         = $epor
                                            isZs3            = $ezs3
                                            isGnt            = $egnt
                                            gntRegVmax       = [math]::Round($egntReg, 0)
                                            grad             = [math]::Round($egrad, 1)
                                            time             = $etime
                                            arr              = $earr
                                            dep              = $edep
                                            door             = $edoor
                                            platform         = $eplat
                                            isScheduledStop  = $esched
                                            isPassingStation = $epass
                                            isFinalStop      = $efin
                                            isTunnelExt      = $etun
                                            tunnelOffsetMin  = [math]::Round($etoff, 1)
                                            source           = $esrc
                                        })
                                    }
                                    return ,$segOutEnts
                                }
                                $queue = New-Object 'System.Collections.Generic.List[XeneonHud.PakCorridorPlan]'
                                $seenSegIds = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::Ordinal)
                                foreach ($pl in $plans) {
                                    if ($seenSegIds.Add([string]$pl.segmentId)) {
                                        $queue.Add($pl)
                                    }
                                }
                                $job["corridorTotal"] = $queue.Count
                                & $pushLogFn "Strecke ${dlcLabel}: $($queue.Count) Basis-Korridore geplant"

                                $qi = 0
                                while ($qi -lt $queue.Count) {
                                    if ([bool]$job["cancelRequested"]) { break }
                                    $plan = $queue[$qi]
                                    $qi++
                                    $job["corridorIdx"] = $qi
                                    $job["corridorTotal"] = $queue.Count
                                    $corrLabel = "$($plan.fromStation) – $($plan.toStation)"
                                    if ($plan.viaStation) { $corrLabel += " (via $($plan.viaStation))" }
                                    elseif ($plan.clsTag -eq "-sbahn") { $corrLabel += " [S]" }
                                    elseif ($plan.clsTag -eq "-frt") { $corrLabel += " [G]" }
                                    elseif ($plan.clsTag -eq "-fv") { $corrLabel += " [FV]" }
                                    $job["currentCorridor"] = $corrLabel
                                    $job["updatedUtc"] = [DateTime]::UtcNow

                                    $segId = [string]$plan.segmentId
                                    $lineId = [string]$plan.lineId
                                    $segPath = Join-Path $segmentsDir ($segId + ".json")

                                    try {
                                        if (-not $forceRebuild -and (Test-Path -LiteralPath $segPath) -and $existingLines.Contains($lineId)) {
                                            if ([string]::IsNullOrEmpty($plan.viaStation)) {
                                                $exPoly = [XeneonHud.TswPakRouteExtractor]::LoadSegmentPolylinePoints($segPath)
                                                if ($null -ne $exPoly -and $exPoly.Count -ge 2) {
                                                    $outliers = [XeneonHud.TswPakRouteExtractor]::DetectBranchOutliers($pakObj, $plan, $exPoly, 300.0)
                                                    foreach ($ol in $outliers) {
                                                        if ($seenSegIds.Add([string]$ol.segmentId)) {
                                                            $queue.Add($ol)
                                                            $job["branchSplits"] = [int]$job["branchSplits"] + 1
                                                            & $pushLogFn "  Abzweig-Split: $($ol.fromStation) – $($ol.toStation) via $($ol.viaStation) ($($ol.serviceCount) Züge)"
                                                        }
                                                    }
                                                }
                                            }

                                            if ($withOrm -and $enrichMissingOrm) {
                                                $exSegObj = $null
                                                try { $exSegObj = ([System.IO.File]::ReadAllText($segPath, $utf8NoBom)) | ConvertFrom-Json } catch {}
                                                $alreadyOrm = ($null -ne $exSegObj -and $null -ne $exSegObj.PSObject.Properties["ormEnriched"] -and [bool]$exSegObj.ormEnriched)
                                                if ($null -ne $exSegObj -and -not $alreadyOrm -and $null -ne $exSegObj.entries -and @($exSegObj.entries).Count -gt 0) {
                                                    $job["phase"] = "ORM nachrüsten ${dlcLabel}: $corrLabel…"
                                                    $job["updatedUtc"] = [DateTime]::UtcNow
                                                    & $ensureDlcOsmFn
                                                    $curOsmJson = [string]$dlcOsm["json"]
                                                    if (-not [string]::IsNullOrEmpty($curOsmJson)) {
                                                        $ormPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                                                        $gpsPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($gpsTracksDir, $dlcId, $segId)
                                                        if ($gpsPath -and (Test-Path -LiteralPath $gpsPath)) {
                                                            try {
                                                                $st = [XeneonHud.TswGeoMapper]::LoadStore($gpsPath)
                                                                if ($null -ne $st -and $null -ne $st.mergedTrack -and $st.mergedTrack.Count -ge 2) {
                                                                    foreach ($mt in $st.mergedTrack) {
                                                                        $nd = New-Object XeneonHud.OrmTrackNode
                                                                        $nd.km = [double]$mt.km; $nd.lat = [double]$mt.lat; $nd.lon = [double]$mt.lon
                                                                        $ormPoly.Add($nd)
                                                                    }
                                                                }
                                                            } catch {}
                                                        }
                                                        if ($ormPoly.Count -lt 2) {
                                                            $ormPoly.Clear()
                                                            $segPts = [XeneonHud.TswPakRouteExtractor]::LoadSegmentPolylinePoints($segPath)
                                                            if ($null -ne $segPts) {
                                                                foreach ($pt in $segPts) {
                                                                    $nd = New-Object XeneonHud.OrmTrackNode
                                                                    $nd.km = [double]$pt[0]; $nd.lat = [double]$pt[1]; $nd.lon = [double]$pt[2]
                                                                    $ormPoly.Add($nd)
                                                                }
                                                            }
                                                        }

                                                        if ($ormPoly.Count -ge 2) {
                                                            $ormEntsIn = & $buildOrmEntriesFn @($exSegObj.entries)
                                                            $eRes = [XeneonHud.TswOrmRouter]::EnrichPakRouteFromOsmJson($ormPoly, $ormEntsIn, $curOsmJson, $true)
                                                            if ($null -ne $eRes -and [bool]$eRes["ok"] -and $null -ne $eRes["entries"] -and @($eRes["entries"]).Count -gt 0) {
                                                                $bfEntries = & $dictToSegEntriesFn $eRes["entries"]
                                                                $bfLenKm = if ($null -ne $exSegObj.lengthKm) { [math]::Round([double]$exSegObj.lengthKm, 3) } else { 0.0 }
                                                                $bfVzgList = New-Object System.Collections.Generic.List[object]
                                                                $rawBfVzg = if ($eRes.ContainsKey("vzgSegments") -and $null -ne $eRes["vzgSegments"] -and @($eRes["vzgSegments"]).Count -gt 0) { $eRes["vzgSegments"] } elseif ($null -ne $exSegObj.vzgSegments) { $exSegObj.vzgSegments } else { $null }
                                                                if ($null -ne $rawBfVzg) {
                                                                    foreach ($vs in @($rawBfVzg)) {
                                                                        if ($null -ne $vs) { $bfVzgList.Add($vs) }
                                                                    }
                                                                }
                                                                $bfVzg = $bfVzgList.ToArray()
                                                                $bfProtList = New-Object System.Collections.Generic.List[object]
                                                                if ($null -ne $exSegObj.protZones) {
                                                                    foreach ($pz in @($exSegObj.protZones)) {
                                                                        if ($null -eq $pz) { continue }
                                                                        if ($null -eq $pz.PSObject.Properties["fromKm"] -or $null -eq $pz.PSObject.Properties["toKm"]) { continue }
                                                                        if ([math]::Abs([double]$pz.toKm - [double]$pz.fromKm) -le 0.05) { continue }
                                                                        $bfProtList.Add($pz)
                                                                    }
                                                                }
                                                                $bfProt = $bfProtList.ToArray()
                                                                $bfSegFileObj = [ordered]@{
                                                                    segmentId   = if ($exSegObj.segmentId) { [string]$exSegObj.segmentId } else { $segId }
                                                                    dlcId       = if ($exSegObj.dlcId) { [string]$exSegObj.dlcId } else { $dlcId }
                                                                    fromNode    = if ($exSegObj.fromNode) { [string]$exSegObj.fromNode } else { [string]$plan.fromStation }
                                                                    toNode      = if ($exSegObj.toNode) { [string]$exSegObj.toNode } else { [string]$plan.toStation }
                                                                    lengthKm    = $bfLenKm
                                                                    source      = if ($exSegObj.source) { [string]$exSegObj.source } else { "pak-extracted" }
                                                                    ormEnriched = $true
                                                                    entries     = $bfEntries.ToArray()
                                                                    vzgSegments = $bfVzg
                                                                    protZones   = $bfProt
                                                                }
                                                                $bfSegJson = $bfSegFileObj | ConvertTo-Json -Depth 6
                                                                $bfSegTmp = $segPath + ".tmp." + [Guid]::NewGuid().ToString("N").Substring(0, 6)
                                                                [System.IO.File]::WriteAllText($bfSegTmp, $bfSegJson, $utf8NoBom)
                                                                [System.IO.File]::Copy($bfSegTmp, $segPath, $true)
                                                                try { [System.IO.File]::Delete($bfSegTmp) } catch {}

                                                                if (Test-Path -LiteralPath $netPath) {
                                                                    $exNetObj = $null
                                                                    try { $exNetObj = ([System.IO.File]::ReadAllText($netPath, $utf8NoBom)) | ConvertFrom-Json } catch {}
                                                                    if ($null -ne $exNetObj) {
                                                                        $uNodes = New-Object System.Collections.Generic.List[object]
                                                                        $uSegs  = New-Object System.Collections.Generic.List[string]
                                                                        $uLines = New-Object System.Collections.Generic.List[object]
                                                                        foreach ($n in @($exNetObj.nodes)) { if ($null -ne $n) { $uNodes.Add($n) } }
                                                                        foreach ($s in @($exNetObj.segments)) {
                                                                            $ss = [string]$s
                                                                            if ($ss -and -not $uSegs.Contains($ss)) { $uSegs.Add($ss) }
                                                                        }
                                                                        foreach ($l in @($exNetObj.lines)) {
                                                                            if ($null -eq $l) { continue }
                                                                            if ([string]$l.id -eq $lineId) {
                                                                                if ($null -ne $l.PSObject.Properties["ormEnriched"]) {
                                                                                    $l.ormEnriched = $true
                                                                                } else {
                                                                                    $l | Add-Member -NotePropertyName "ormEnriched" -NotePropertyValue $true
                                                                                }
                                                                            }
                                                                            $uLines.Add($l)
                                                                        }
                                                                        $updNet = [ordered]@{
                                                                            schemaVersion = if ($null -ne $exNetObj.schemaVersion) { [int]$exNetObj.schemaVersion } else { 1 }
                                                                            dlcId         = if ($exNetObj.dlcId) { [string]$exNetObj.dlcId } else { $dlcId }
                                                                            serviceKey    = if ($exNetObj.serviceKey) { [string]$exNetObj.serviceKey } else { $dlcId }
                                                                            group         = if ($exNetObj.group) { [string]$exNetObj.group } else { "PAK" }
                                                                            folder        = if ($exNetObj.folder) { [string]$exNetObj.folder } else { $dlcId }
                                                                            folderLabel   = if ($exNetObj.folderLabel) { [string]$exNetObj.folderLabel } else { $dlcLabel }
                                                                            nodes         = $uNodes.ToArray()
                                                                            segments      = $uSegs.ToArray()
                                                                            lines         = $uLines.ToArray()
                                                                        }
                                                                        $updNetJson = $updNet | ConvertTo-Json -Depth 7
                                                                        $updNetTmp = $netPath + ".tmp." + [Guid]::NewGuid().ToString("N").Substring(0, 6)
                                                                        [System.IO.File]::WriteAllText($updNetTmp, $updNetJson, $utf8NoBom)
                                                                        [System.IO.File]::Copy($updNetTmp, $netPath, $true)
                                                                        try { [System.IO.File]::Delete($updNetTmp) } catch {}
                                                                    }
                                                                }

                                                                $job["ormBackfilled"] = [int]$job["ormBackfilled"] + 1
                                                                $job["needsRoutesBump"] = $true
                                                                $ormNote = if ($eRes.ContainsKey("skippedSections") -and [int]$eRes["skippedSections"] -gt 0 -and $eRes.ContainsKey("alignedRatio")) {
                                                                    "$([int][math]::Round([double]$eRes['alignedRatio'] * 100.0))%"
                                                                } else {
                                                                    "100%"
                                                                }
                                                                & $pushLogFn "  ↻ ORM nachgerüstet: $corrLabel ($ormNote)"
                                                                continue
                                                            } elseif ($null -ne $eRes -and [bool]$eRes["gpsMismatch"]) {
                                                                $job["ormSkippedGps"] = [int]$job["ormSkippedGps"] + 1
                                                                & $pushLogFn "  ⚠ ORM nur für Segment übersprungen ($corrLabel): $($eRes['error'])"
                                                            }
                                                        }
                                                    }
                                                }
                                            }

                                            $job["skipped"] = [int]$job["skipped"] + 1
                                            continue
                                        }

                                        $job["phase"] = "Route ${dlcLabel}: $corrLabel…"
                                        $job["updatedUtc"] = [DateTime]::UtcNow
                                        $rRes = [XeneonHud.TswPakRouteExtractor]::RouteServiceOnPakGraph($pakRoutesDir, $dlcId, $explicitPakDir, $plan.representative, $true, $false)
                                        if (($null -eq $rRes -or -not $rRes.ok -or $null -eq $rRes.polyline -or $rRes.polyline.Count -lt 2) -and $null -ne $plan.memberServices -and $plan.memberServices.Count -gt 1) {
                                            $triedSigs = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
                                            $repSig = ((@($plan.representative.stops | ForEach-Object { if ($_.station) { $_.station } else { $_.name } })) -join '|')
                                            [void]$triedSigs.Add($repSig)
                                            $altCount = 0
                                            foreach ($altSvc in $plan.memberServices) {
                                                if ([bool]$job["cancelRequested"]) { break }
                                                if ($null -eq $altSvc -or $null -eq $altSvc.stops -or $altSvc.stops.Count -lt 2) { continue }
                                                $altSig = ((@($altSvc.stops | ForEach-Object { if ($_.station) { $_.station } else { $_.name } })) -join '|')
                                                if (-not $triedSigs.Add($altSig)) { continue }
                                                $altCount++
                                                if ($altCount -gt 6) { break }
                                                $altRes = [XeneonHud.TswPakRouteExtractor]::RouteServiceOnPakGraph($pakRoutesDir, $dlcId, $explicitPakDir, $altSvc, $true, $false)
                                                if ($null -ne $altRes -and $altRes.ok -and $null -ne $altRes.polyline -and $altRes.polyline.Count -ge 2) {
                                                    $rRes = $altRes
                                                    $plan.representative = $altSvc
                                                    break
                                                }
                                            }
                                        }
                                        if ($null -eq $rRes -or -not $rRes.ok -or $null -eq $rRes.polyline -or $rRes.polyline.Count -lt 2) {
                                            $job["failed"] = [int]$job["failed"] + 1
                                            $errTxt = if ($rRes -and $rRes.error) { [string]$rRes.error } else { "Routing fehlgeschlagen" }
                                            & $pushLogFn "  ✗ $corrLabel ($errTxt)"
                                            continue
                                        }

                                        if ([string]::IsNullOrEmpty($plan.viaStation)) {
                                            $outliers = [XeneonHud.TswPakRouteExtractor]::DetectBranchOutliers($pakObj, $plan, $rRes.polyline, 300.0)
                                            foreach ($ol in $outliers) {
                                                if ($seenSegIds.Add([string]$ol.segmentId)) {
                                                    $queue.Add($ol)
                                                    $job["branchSplits"] = [int]$job["branchSplits"] + 1
                                                    & $pushLogFn "  Abzweig-Split: $($ol.fromStation) – $($ol.toStation) via $($ol.viaStation) ($($ol.serviceCount) Züge)"
                                                }
                                            }
                                        }

                                        & $ensureDlcOsmFn

                                        $finalEntries = @($rRes.entries)
                                        $ormEnriched = $false
                                        $ormPartialNote = ""
                                        $finalVzg = @()
                                        $curOsmJson2 = [string]$dlcOsm["json"]
                                        if ($withOrm -and -not [string]::IsNullOrEmpty($curOsmJson2)) {
                                            try {
                                                $ormPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                                                foreach ($pt in $rRes.polyline) {
                                                    $nd = New-Object XeneonHud.OrmTrackNode
                                                    $nd.km  = [double]$pt[0]
                                                    $nd.lat = [double]$pt[1]
                                                    $nd.lon = [double]$pt[2]
                                                    $ormPoly.Add($nd)
                                                }
                                                $ormEntsIn = & $buildOrmEntriesFn $rRes.entries
                                                $eRes = [XeneonHud.TswOrmRouter]::EnrichPakRouteFromOsmJson($ormPoly, $ormEntsIn, $curOsmJson2, $true)
                                                if ($null -ne $eRes -and [bool]$eRes["ok"] -and $null -ne $eRes["entries"] -and @($eRes["entries"]).Count -gt 0) {
                                                    $finalEntries = @($eRes["entries"])
                                                    $ormEnriched = $true
                                                    if ($eRes.ContainsKey("vzgSegments") -and $null -ne $eRes["vzgSegments"]) { $finalVzg = @($eRes["vzgSegments"]) }
                                                    if ($eRes.ContainsKey("skippedSections") -and [int]$eRes["skippedSections"] -gt 0) {
                                                        $alPct = if ($eRes.ContainsKey("alignedRatio")) { [int][math]::Round([double]$eRes["alignedRatio"] * 100.0) } else { 0 }
                                                        $ormPartialNote = " +ORM ($alPct%)"
                                                    }
                                                } elseif ($null -ne $eRes -and [bool]$eRes["gpsMismatch"]) {
                                                    $job["ormSkippedGps"] = [int]$job["ormSkippedGps"] + 1
                                                    & $pushLogFn "  ⚠ ORM nur für Segment übersprungen ($corrLabel): $($eRes['error'])"
                                                }
                                            } catch {}
                                        }

                                        $saveInfo = & $saveFn $routesDir $segmentsDir $gpsTracksDir $dlcId $dlcLabel $segId $lineId ([string]$plan.fromStation) ([string]$plan.toStation) ([string]$plan.viaStation) ([string]$plan.representative.name) ([int]$plan.serviceCount) $rRes $finalEntries $ormEnriched "pak-batch" $finalVzg $false ""
                                        [void]$existingLines.Add($lineId)
                                        $job["created"] = [int]$job["created"] + 1
                                        $job["needsRoutesBump"] = $true
                                        $ormTag = if (-not $ormEnriched) { "" } elseif ($ormPartialNote) { $ormPartialNote } else { " +ORM" }
                                        & $pushLogFn "  ✓ $corrLabel ($($saveInfo['lengthKm']) km, $($saveInfo['entryCount']) Eintr., $($plan.serviceCount) Züge$ormTag)"

                                        if ($rRes.hasGntData -and $plan.clsTag -ne "-frt" -and $plan.clsTag -ne "-sbahn") {
                                            try {
                                                $gntLbl = if ($rRes.gntLabel) { [string]$rRes.gntLabel } else { "GNT" }
                                                $gntSegId = $segId + "-gnt"
                                                $gntLineId = $lineId + "-gnt"
                                                $gntRes = [XeneonHud.TswPakRouteExtractor]::RouteServiceOnPakGraph($pakRoutesDir, $dlcId, $explicitPakDir, $plan.representative, $true, $false, $true)
                                                if ($null -ne $gntRes -and $gntRes.ok -and $null -ne $gntRes.polyline -and $gntRes.polyline.Count -ge 2) {
                                                    $gntFinalEntries = @($gntRes.entries)
                                                    $gntOrmEnriched = $false
                                                    $gntVzg = @()
                                                    if ($withOrm -and -not [string]::IsNullOrEmpty($curOsmJson2)) {
                                                        try {
                                                            $gOrmPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                                                            foreach ($pt in $gntRes.polyline) {
                                                                $nd = New-Object XeneonHud.OrmTrackNode
                                                                $nd.km = [double]$pt[0]; $nd.lat = [double]$pt[1]; $nd.lon = [double]$pt[2]
                                                                $gOrmPoly.Add($nd)
                                                            }
                                                            $gOrmEntsIn = & $buildOrmEntriesFn $gntRes.entries
                                                            $geRes = [XeneonHud.TswOrmRouter]::EnrichPakRouteFromOsmJson($gOrmPoly, $gOrmEntsIn, $curOsmJson2, $true)
                                                            if ($null -ne $geRes -and [bool]$geRes["ok"] -and $null -ne $geRes["entries"] -and @($geRes["entries"]).Count -gt 0) {
                                                                $gntFinalEntries = @($geRes["entries"])
                                                                $gntOrmEnriched = $true
                                                                if ($geRes.ContainsKey("vzgSegments") -and $null -ne $geRes["vzgSegments"]) { $gntVzg = @($geRes["vzgSegments"]) }
                                                            }
                                                        } catch {}
                                                    }
                                                    $gntSaveInfo = & $saveFn $routesDir $segmentsDir $gpsTracksDir $dlcId $dlcLabel $gntSegId $gntLineId ([string]$plan.fromStation) ([string]$plan.toStation) ([string]$plan.viaStation) ([string]$plan.representative.name) ([int]$plan.serviceCount) $gntRes $gntFinalEntries $gntOrmEnriched "pak-batch" $gntVzg $true $gntLbl
                                                    [void]$existingLines.Add($gntLineId)
                                                    $job["created"] = [int]$job["created"] + 1
                                                    & $pushLogFn "  ✓ $corrLabel ($gntLbl) ($($gntSaveInfo['lengthKm']) km, $($gntSaveInfo['entryCount']) Eintr.)"
                                                }
                                            } catch {}
                                        }
                                    } catch {
                                        $job["failed"] = [int]$job["failed"] + 1
                                        & $pushLogFn "  ✗ $corrLabel ($($_.Exception.Message))"
                                    }
                                }
                            }

                            if ([bool]$job["cancelRequested"]) {
                                $job["status"] = "cancelled"
                                $job["phase"] = "Abgebrochen"
                                & $pushLogFn "Vorbau abgebrochen."
                            } else {
                                $job["status"] = "done"
                                $job["phase"] = "Fertig"
                                & $pushLogFn "Fertig: $($job['created']) erstellt, $($job['ormBackfilled']) ORM nachgerüstet, $($job['skipped']) vorhanden, $($job['branchSplits']) Abzweig-Splits, $($job['failed']) Fehler."
                            }
                            $job["updatedUtc"] = [DateTime]::UtcNow
                        } catch {
                            $job["status"] = "error"
                            $job["phase"] = "Fehler"
                            $job["error"] = $_.Exception.Message
                            $job["updatedUtc"] = [DateTime]::UtcNow
                        }
                    }

                    $ps = [powershell]::Create()
                    $null = $ps.AddScript($batchWorker)
                    $null = $ps.AddArgument($bJob)
                    $null = $ps.AddArgument($script:PakRoutesDir)
                    $null = $ps.AddArgument($script:RoutesDir)
                    $null = $ps.AddArgument($script:SegmentsDir)
                    $null = $ps.AddArgument($script:GpsTracksDir)
                    $null = $ps.AddArgument($mode)
                    $null = $ps.AddArgument($key)
                    $null = $ps.AddArgument($withOrm)
                    $null = $ps.AddArgument($includeFreight)
                    $null = $ps.AddArgument($includeDepot)
                    $null = $ps.AddArgument($forceRebuild)
                    $null = $ps.AddArgument($script:PakSaveCorridorCode)
                    $null = $ps.AddArgument($enrichMissingOrm)
                    $null = $ps.AddArgument((Get-ConfiguredTswPakDir))
                    $asyncHandle = $ps.BeginInvoke()
                    $script:PakBatchHandle = @{ ps = $ps; handle = $asyncHandle }

                    Send-Json $res ([ordered]@{
                        ok     = $true
                        jobId  = $batchJobId
                        status = "running"
                        mode   = $mode
                        phase  = [string]$bJob["phase"]
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; status = "error"; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/batch-build-status" -and $req.Method -eq "GET") {
                try {
                    if ($null -eq $script:PakBatchJob) {
                        Send-Json $res ([ordered]@{ ok = $true; status = "idle" })
                        return $true
                    }
                    $bJob = $script:PakBatchJob
                    if ([bool]$bJob["needsRoutesBump"]) {
                        $bJob["needsRoutesBump"] = $false
                        $script:SegObjCache = $null
                        if ($null -ne $script:PakAutoBuildBySig) { $script:PakAutoBuildBySig.Clear() }
                        $script:RoutesVersion++
                    }
                    if ($bJob["status"] -ne "running" -and $null -ne $script:PakBatchHandle) {
                        try { if ($null -ne $script:PakBatchHandle.ps -and $null -ne $script:PakBatchHandle.handle) { $null = $script:PakBatchHandle.ps.EndInvoke($script:PakBatchHandle.handle) } } catch {}
                        try { if ($null -ne $script:PakBatchHandle.ps) { $script:PakBatchHandle.ps.Dispose() } } catch {}
                        $script:PakBatchHandle = $null
                    }
                    $elapsed = [math]::Round(([DateTime]::UtcNow - [DateTime]$bJob["startedUtc"]).TotalSeconds, 1)
                    $logsArr = @()
                    try { $logsArr = $bJob["recentLog"].ToArray() } catch {}
                    Send-Json $res ([ordered]@{
                        ok              = ($bJob["status"] -ne "error")
                        jobId           = [string]$bJob["jobId"]
                        status          = [string]$bJob["status"]
                        mode            = [string]$bJob["mode"]
                        phase           = [string]$bJob["phase"]
                        routeIdx        = [int]$bJob["routeIdx"]
                        routeTotal      = [int]$bJob["routeTotal"]
                        currentRoute    = [string]$bJob["currentRoute"]
                        corridorIdx     = [int]$bJob["corridorIdx"]
                        corridorTotal   = [int]$bJob["corridorTotal"]
                        currentCorridor = [string]$bJob["currentCorridor"]
                        created         = [int]$bJob["created"]
                        skipped         = [int]$bJob["skipped"]
                        branchSplits    = [int]$bJob["branchSplits"]
                        failed          = [int]$bJob["failed"]
                        ormRoutes       = [int]$bJob["ormRoutes"]
                        ormSkippedGps   = [int]$bJob["ormSkippedGps"]
                        ormBackfilled   = [int]$bJob["ormBackfilled"]
                        skippedRoutes   = [int]$bJob["skippedRoutes"]
                        elapsedSec      = $elapsed
                        routesVersion   = $script:RoutesVersion
                        error           = [string]$bJob["error"]
                        recentLog       = $logsArr
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; status = "error"; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/pak/batch-build-cancel" -and $req.Method -eq "POST") {
                try {
                    if ($null -ne $script:PakBatchJob -and $script:PakBatchJob["status"] -eq "running") {
                        $script:PakBatchJob["cancelRequested"] = $true
                        $script:PakBatchJob["phase"] = "Breche ab…"
                        $script:PakBatchJob["updatedUtc"] = [DateTime]::UtcNow
                    }
                    Send-Json $res ([ordered]@{ ok = $true })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }
    return $false
}