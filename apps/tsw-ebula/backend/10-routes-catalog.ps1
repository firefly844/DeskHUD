# TSW Companion Backend Module 10: Route Catalog, Stitched Chains & Services
function Get-SupplementalServiceFiles([string]$svcDir, [string]$routeKey) {
    $resList = New-Object 'System.Collections.Generic.List[string]'
    if ([string]::IsNullOrWhiteSpace($svcDir) -or [string]::IsNullOrWhiteSpace($routeKey)) { return ,$resList }
    $rk = ($routeKey.ToLowerInvariant() -replace '[^a-z0-9]+', '')
    if (-not $rk) { return ,$resList }

    $mapPath = Join-Path $svcDir "_supplemental_map.json"
    if (-not (Test-Path -LiteralPath $mapPath) -and $script:PakRoutesDir -and (Test-Path -LiteralPath $script:PakRoutesDir)) {
        try { $null = [XeneonHud.TswPakExtractor]::BuildSupplementalTimetableMap($svcDir, $script:PakRoutesDir) } catch {}
    }
    if (-not (Test-Path -LiteralPath $mapPath)) { return ,$resList }

    try {
        $jss = New-Object System.Web.Script.Serialization.JavaScriptSerializer
        $jss.MaxJsonLength = 16 * 1024 * 1024
        $mapObj = $jss.DeserializeObject([System.IO.File]::ReadAllText($mapPath, [System.Text.Encoding]::UTF8))
        if ($null -eq $mapObj) { return ,$resList }
        foreach ($mk in $mapObj.Keys) {
            if (([string]$mk).ToLowerInvariant() -eq $rk) {
                foreach ($fn in @($mapObj[$mk])) {
                    $fp = Join-Path $svcDir ([string]$fn)
                    if ((Test-Path -LiteralPath $fp) -and -not $resList.Contains($fp)) {
                        $resList.Add($fp)
                    }
                }
            }
        }
    } catch {}
    return ,$resList
}

$script:MergedServicesCache = @{}

function Get-TswServices([string]$key, [string]$group) {
    $svcDir = Join-Path $script:RoutesDir "services"
    if (-not (Test-Path $svcDir)) { return $null }
    try {
        $loadWithSupps = {
            param([string]$primaryPath)
            $pKey = (([System.IO.Path]::GetFileNameWithoutExtension($primaryPath)) -replace '^local-', '').ToLowerInvariant()
            $suppFiles = Get-SupplementalServiceFiles $svcDir $pKey
            if ($null -eq $suppFiles -or $suppFiles.Count -eq 0) {
                return [System.IO.File]::ReadAllText($primaryPath, [System.Text.Encoding]::UTF8)
            }
            $sigParts = New-Object 'System.Collections.Generic.List[string]'
            $sigParts.Add($primaryPath + "|" + (Get-Item -LiteralPath $primaryPath).LastWriteTimeUtc.Ticks)
            foreach ($sf in $suppFiles) {
                $sigParts.Add($sf + "|" + (Get-Item -LiteralPath $sf).LastWriteTimeUtc.Ticks)
            }
            $cacheSig = [string]::Join(";", $sigParts.ToArray())
            if ($script:MergedServicesCache.ContainsKey($pKey) -and $script:MergedServicesCache[$pKey].sig -eq $cacheSig) {
                return $script:MergedServicesCache[$pKey].json
            }

            $jss = New-Object System.Web.Script.Serialization.JavaScriptSerializer
            $jss.MaxJsonLength = 64 * 1024 * 1024
            $pObj = $jss.DeserializeObject([System.IO.File]::ReadAllText($primaryPath, [System.Text.Encoding]::UTF8))
            $mergedSvcs = New-Object 'System.Collections.Generic.List[object]'
            if ($null -ne $pObj -and $pObj.ContainsKey("services") -and $null -ne $pObj["services"]) {
                foreach ($sv in $pObj["services"]) { $mergedSvcs.Add($sv) }
            }
            foreach ($sf in $suppFiles) {
                try {
                    $sObj = $jss.DeserializeObject([System.IO.File]::ReadAllText($sf, [System.Text.Encoding]::UTF8))
                    if ($null -ne $sObj -and $sObj.ContainsKey("services") -and $null -ne $sObj["services"]) {
                        foreach ($sv in $sObj["services"]) { $mergedSvcs.Add($sv) }
                    }
                } catch {}
            }
            $pObj["services"] = $mergedSvcs.ToArray()
            $pObj["serviceCount"] = $mergedSvcs.Count
            $outJson = $jss.Serialize($pObj)
            $script:MergedServicesCache[$pKey] = @{ sig = $cacheSig; json = $outJson }
            return $outJson
        }

        $gLow = if ([string]::IsNullOrWhiteSpace($group)) { "" } else { $group.Trim().ToLowerInvariant() }
        $groupMap = @{
            "shb"  = "stuttgartheilbronn"
            "ld"   = "leipzigdresden"
            "rt"   = "leipzigs2"
            "ftf"  = "frankfurtfulda"
            "fsn"  = "frankfurtsbahn"
            "hma"  = "munichaugsburg"
            "skw"  = "kasselwurzburg"
            "ska"  = "kolnaachen"
            "dra"  = "dresdenriesa"
            "dcz"  = "dresdenchem"
            "bro"  = "bremenoldenburg"
            "hbk"  = "hamburglubeck"
            "lfr"  = "leftrhine"
            "mkn"  = "mannheimkaiserslautern"
            "msb"  = "mainspessartbahn"
            "mwb"  = "mittenwaldbahn"
            "rsn"  = "ruhrsiegnord"
            "srm"  = "salzburgrosenheim"
            "sem"  = "semmeringbahn"
            "vrbg" = "vorarlberg"
            "hrr"  = "duisburgbochum"
            "rro"  = "wuppertal"
            "lzn"  = "luzernsursee"
            "arl"  = "arosaline"
            "nl"   = "zwollegroningen"
        }

        $safeKey = if ([string]::IsNullOrWhiteSpace($key)) { "" } else { ($key.ToLowerInvariant() -replace '[^a-z0-9\-]+', '') }
        $normKey = ($safeKey -replace '[^a-z0-9]+', '')
        $mapped = if ($gLow -and $groupMap.ContainsKey($gLow)) { $groupMap[$gLow] } else { $gLow }

        # 1) Prefer locally extracted TSW .pak timetables (local-*.json — includes ALL passenger + freight services!)
        $localFiles = @(Get-ChildItem -Path $svcDir -Filter "local-*.json" -File -ErrorAction SilentlyContinue)
        if ($localFiles.Count -gt 0) {
            foreach ($tryName in @($normKey, $mapped)) {
                if ([string]::IsNullOrWhiteSpace($tryName) -or $tryName.Length -lt 4) { continue }
                $exactLocal = Join-Path $svcDir ("local-" + $tryName + ".json")
                if (Test-Path $exactLocal) {
                    return (& $loadWithSupps $exactLocal)
                }
                $hitLocal = $localFiles | Where-Object {
                    $bn = ($_.BaseName -replace '^local-','').ToLowerInvariant()
                    $bn -eq $tryName -or $bn.Contains($tryName) -or $tryName.Contains($bn)
                } | Select-Object -First 1
                if ($null -ne $hitLocal) {
                    return (& $loadWithSupps $hitLocal.FullName)
                }
            }
            # Also check _local_index.json aliases (strict match or >= 8-char specific key — NEVER match generic 5-char "sbahn" onto "leipzigs2sbahn"!)
            $idxPath = Join-Path $svcDir "_local_index.json"
            if (Test-Path $idxPath) {
                $idxObj = Get-Content -Path $idxPath -Raw -Encoding UTF8 | ConvertFrom-Json
                foreach ($tryName in @($normKey, $mapped)) {
                    if ([string]::IsNullOrWhiteSpace($tryName) -or $tryName.Length -lt 4) { continue }
                    foreach ($prop in $idxObj.PSObject.Properties) {
                        $pk = $prop.Name.ToLowerInvariant()
                        if ($pk -eq $tryName -or ($pk.Length -ge 8 -and ($pk.Contains($tryName) -or $tryName.Contains($pk)))) {
                            $targetP = Join-Path $svcDir ([string]$prop.Value)
                            if (Test-Path $targetP) { return (& $loadWithSupps $targetP) }
                        }
                    }
                }
            }
            # Leipzig-Dresden (TSW 6 extension of Dresden-Riesa) fallback: if local-leipzigdresden.json is not scanned yet, reuse local-dresdenriesa.json
            if ($gLow -eq "ld" -or $normKey -match "leipzigdresden") {
                $draFallback = Join-Path $svcDir "local-dresdenriesa.json"
                if (Test-Path $draFallback) { return (& $loadWithSupps $draFallback) }
            }
        }

        # 2) Fallback: static service JSON files
        if (-not [string]::IsNullOrWhiteSpace($safeKey)) {
            $exact = Join-Path $svcDir ($safeKey + ".json")
            if (Test-Path $exact) {
                return Get-Content -Path $exact -Raw -Encoding UTF8
            }
        }
        if (-not [string]::IsNullOrWhiteSpace($mapped)) {
            $cand = Get-ChildItem -Path $svcDir -Filter "*.json" -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -notlike "_*" -and $_.BaseName.ToLowerInvariant().Contains($mapped) } |
                Select-Object -First 1
            if ($null -ne $cand) {
                return Get-Content -Path $cand.FullName -Raw -Encoding UTF8
            }
        }
    } catch {}
    return $null
}

function Read-Utf8JsonObject([string]$filePath) {
    if ([string]::IsNullOrWhiteSpace($filePath) -or -not (Test-Path -LiteralPath $filePath)) { return $null }
    $raw = [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8)
    $fixed = [XeneonHud.TswGeoMapper]::FixMojibakeUtf8($raw)
    return ($fixed | ConvertFrom-Json)
}

function Convert-JsonEntryToSegmentSpec($e) {
    $sp = New-Object XeneonHud.SegmentEntrySpec
    $sp.km = if ($null -ne $e.km) { [double]$e.km } else { 0.0 }
    $sp.lat = if ($null -ne $e.lat) { [double]$e.lat } else { 0.0 }
    $sp.lon = if ($null -ne $e.lon) { [double]$e.lon } else { 0.0 }
    $sp.ormLat = if ($null -ne $e.ormLat) { [double]$e.ormLat } else { $sp.lat }
    $sp.ormLon = if ($null -ne $e.ormLon) { [double]$e.ormLon } else { $sp.lon }
    if ($null -ne $e.vmax) { $sp.vmax = [double]$e.vmax; $sp.hasVmax = $true }
    $sp.kind = if ($e.kind) { [string]$e.kind } else { "" }
    $sp.label = if ($e.label) { [string]$e.label } else { "" }
    $sp.detail = if ($e.detail) { [string]$e.detail } else { "" }
    $sp.tag = if ($e.tag) { [string]$e.tag } else { "" }
    $sp.grad = if ($null -ne $e.grad) { [double]$e.grad } else { 0.0 }
    $sp.dir = if ($e.dir) { [string]$e.dir } else { "" }
    $sp.stationType = if ($e.stationType) { [string]$e.stationType } else { "" }
    $sp.bfNegM = if ($null -ne $e.bfNegM) { [double]$e.bfNegM } else { 0.0 }
    $sp.bfPosM = if ($null -ne $e.bfPosM) { [double]$e.bfPosM } else { 0.0 }
    $sp.hasZsig = [bool]$e.hasZsig
    $sp.ds100 = if ($e.ds100) { [string]$e.ds100 } else { "" }
    $sp.platformLenM = if ($null -ne $e.platformLenM) { [double]$e.platformLenM } else { 0.0 }
    $sp.sidingLenM = if ($null -ne $e.sidingLenM) { [double]$e.sidingLenM } else { 0.0 }
    $sp.refCode = if ($e.ref) { [string]$e.ref } else { "" }
    $sp.isHp = [bool]$e.isHp
    $sp.isPortal = [bool]$e.isPortal
    $sp.isZs3 = [bool]$e.isZs3
    $sp.noZs3 = [bool]$e.noZs3
    $sp.isGnt = [bool]$e.isGnt
    $sp.gntRegVmax = if ($null -ne $e.gntRegVmax) { [double]$e.gntRegVmax } else { 0.0 }
    $sp.lengthM = if ($null -ne $e.lengthM) { [double]$e.lengthM } else { 0.0 }
    $sp.showVmax = [bool]$e.showVmax
    $sp.hiddenInTsw = [bool]$e.hiddenInTsw
    $sp.verified = [bool]$e.verified
    $sp.tswOnly = [bool]$e.tswOnly
    $sp.segmentId = if ($e.segmentId) { [string]$e.segmentId } else { "" }
    $sp.platform = if ($e.platform) { [string]$e.platform } else { "" }
    $sp.isScheduledStop = [bool]$e.isScheduledStop
    $sp.isPassingStation = [bool]$e.isPassingStation
    $sp.isFinalStop = [bool]$e.isFinalStop
    $sp.isTunnelExt = [bool]$e.isTunnelExt
    $sp.tunnelOffsetMin = if ($null -ne $e.tunnelOffsetMin) { [double]$e.tunnelOffsetMin } else { 0.0 }
    return $sp
}

function Convert-SegmentSpecToPSObject([XeneonHud.SegmentEntrySpec]$s) {
    $o = [ordered]@{
        km     = $s.km
        lat    = $s.lat
        lon    = $s.lon
        vmax   = if ($s.hasVmax) { $s.vmax } else { 0 }
        kind   = $s.kind
        label  = $s.label
        detail = $s.detail
        tag    = $s.tag
        grad   = $s.grad
    }
    if ($s.ormLat -ne 0.0) { $o["ormLat"] = $s.ormLat; $o["ormLon"] = $s.ormLon }
    if ($s.dir) { $o["dir"] = $s.dir }
    if ($s.stationType) { $o["stationType"] = $s.stationType }
    if ($s.bfNegM -gt 0.0) { $o["bfNegM"] = $s.bfNegM }
    if ($s.bfPosM -gt 0.0) { $o["bfPosM"] = $s.bfPosM }
    if ($s.hasZsig) { $o["hasZsig"] = $true }
    if ($s.ds100) { $o["ds100"] = $s.ds100 }
    if ($s.platformLenM -gt 0.0) { $o["platformLenM"] = $s.platformLenM }
    if ($s.sidingLenM -gt 0.0) { $o["sidingLenM"] = $s.sidingLenM }
    if ($s.refCode) { $o["ref"] = $s.refCode }
    if ($s.isHp) { $o["isHp"] = $true }
    if ($s.isPortal) { $o["isPortal"] = $true }
    if ($s.isZs3) { $o["isZs3"] = $true }
    if ($s.noZs3) { $o["noZs3"] = $true }
    if ($s.isGnt) { $o["isGnt"] = $true }
    if ($s.gntRegVmax -gt 0.0) { $o["gntRegVmax"] = $s.gntRegVmax }
    if ($s.lengthM -gt 0.0) { $o["lengthM"] = $s.lengthM }
    if ($s.showVmax) { $o["showVmax"] = $true }
    if ($s.hiddenInTsw) { $o["hiddenInTsw"] = $true }
    if ($s.verified) { $o["verified"] = $true }
    if ($s.tswOnly) { $o["tswOnly"] = $true }
    if ($s.segmentId) { $o["segmentId"] = $s.segmentId }
    if ($s.entryKey) { $o["entryKey"] = $s.entryKey }
    if ($s.manualEditId) { $o["manualEditId"] = $s.manualEditId }
    if ($s.manualAdded) { $o["manualAdded"] = $true }
    if ($s.manualEdited) { $o["manualEdited"] = $true }
    if ($s.manualDeleted) { $o["manualDeleted"] = $true }
    if ($s.manualRestored) { $o["manualRestored"] = $true }
    if ($s.platform) { $o["platform"] = $s.platform }
    if ($s.isScheduledStop) { $o["isScheduledStop"] = $true }
    if ($s.isPassingStation) { $o["isPassingStation"] = $true }
    if ($s.isFinalStop) { $o["isFinalStop"] = $true }
    if ($s.isTunnelExt) { $o["isTunnelExt"] = $true }
    if ($s.tunnelOffsetMin -ne 0.0) { $o["tunnelOffsetMin"] = $s.tunnelOffsetMin }
    return [PSCustomObject]$o
}

function Convert-NodesToTrackPoly($nodes, [double]$minStepM = 30.0, [bool]$reverse = $false, [double]$offsetKm = 0.0, [double]$spanLenKm = 0.0) {
    $poly = New-Object System.Collections.Generic.List[object]
    if ($null -eq $nodes) { return ,$poly }
    $arr = @($nodes)
    $cnt = $arr.Count
    if ($cnt -eq 0) { return ,$poly }
    $lastLat = 0.0; $lastLon = 0.0
    for ($idx = 0; $idx -lt $cnt; $idx++) {
        $n = if ($reverse) { $arr[$cnt - 1 - $idx] } else { $arr[$idx] }
        if ($null -eq $n) { continue }
        $lat = [double]$n.lat; $lon = [double]$n.lon
        if ([math]::Abs($lat) -le 1.0 -or [math]::Abs($lon) -le 1.0) { continue }
        $isEdge = ($idx -eq 0 -or $idx -eq ($cnt - 1))
        if (-not $isEdge -and $lastLat -ne 0.0) {
            $d = [XeneonHud.TswGeoMapper]::HaversineM($lastLat, $lastLon, $lat, $lon)
            if ($d -lt $minStepM) { continue }
        }
        $localKm = if ($null -ne $n.km) { [double]$n.km } else { 0.0 }
        $routeKm = if ($reverse -and $spanLenKm -gt 0.0) { $offsetKm + ($spanLenKm - $localKm) } else { $offsetKm + $localKm }
        # Full 6-decimal (~11 cm) GPS resolution for automatic track & branch detection
        $poly.Add(@([math]::Round($lat, 6), [math]::Round($lon, 6), [math]::Round($routeKm, 3)))
        $lastLat = $lat; $lastLon = $lon
    }
    return ,$poly
}

function Load-GlobalSegmentObject([string]$segmentId) {
    $safeSeg = [XeneonHud.TswGeoMapper]::SanitizeRouteId($segmentId)
    if ($null -ne $script:SegObjCache -and $script:SegObjCache.ContainsKey($safeSeg)) {
        return $script:SegObjCache[$safeSeg]
    }
    $segPath = Join-Path $script:SegmentsDir ($safeSeg + ".json")
    if (-not (Test-Path -LiteralPath $segPath)) { return $null }
    $obj = Read-Utf8JsonObject $segPath
    if ($null -ne $script:SegObjCache -and $null -ne $obj) {
        $script:SegObjCache[$safeSeg] = $obj
    }
    return $obj
}

function Build-StitchedRouteFromChain([string]$dlcId, $chainItems, $metaProps, $networkMeta) {
    $stitchInputs = New-Object 'System.Collections.Generic.List[XeneonHud.SegmentStitchInput]'
    foreach ($ci in @($chainItems)) {
        $segId = ""
        $segDir = "asc"
        if ($ci -is [string]) {
            $segId = [string]$ci
        } elseif ($null -ne $ci) {
            if ($ci.segmentId) { $segId = [string]$ci.segmentId }
            elseif ($ci.id) { $segId = [string]$ci.id }
            if ($ci.dir) { $segDir = ([string]$ci.dir).Trim().ToLowerInvariant() }
        }
        if ([string]::IsNullOrWhiteSpace($segId)) { continue }
        $segObj = Load-GlobalSegmentObject $segId
        if ($null -eq $segObj) { continue }

        $inp = New-Object XeneonHud.SegmentStitchInput
        $inp.segmentId = $segId
        $inp.dir = if ($segDir -eq "desc") { "desc" } else { "asc" }
        $inp.fromNode = if ($segObj.fromNode) { [string]$segObj.fromNode } else { "" }
        $inp.toNode = if ($segObj.toNode) { [string]$segObj.toNode } else { "" }
        $inp.lengthKm = if ($null -ne $segObj.lengthKm) { [double]$segObj.lengthKm } else { 0.0 }

        # Strictly DLC-scoped calibration & pruning store: (dlcId + segmentId)
        $scopedPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $dlcId, $segId)
        if (Test-Path -LiteralPath $scopedPath) {
            $inp.dlcStore = [XeneonHud.TswGeoMapper]::LoadStore($scopedPath)
        }

        $inp.entries = New-Object 'System.Collections.Generic.List[XeneonHud.SegmentEntrySpec]'
        if ($null -ne $segObj.entries) {
            foreach ($se in @($segObj.entries)) {
                $inp.entries.Add((Convert-JsonEntryToSegmentSpec $se))
            }
        }
        $inp.vzgSegments = New-Object 'System.Collections.Generic.List[XeneonHud.VzgSegmentSpec]'
        if ($null -ne $segObj.vzgSegments) {
            foreach ($vs in @($segObj.vzgSegments)) {
                $vSpec = New-Object XeneonHud.VzgSegmentSpec
                $vSpec.sign = if ($null -ne $vs.sign -and [int]$vs.sign -lt 0) { -1 } else { 1 }
                $vSpec.keep = if ($null -ne $vs.keep) { [bool]$vs.keep } else { $true }
                $vSpec.anchors = New-Object 'System.Collections.Generic.List[XeneonHud.VzgAnchorSpec]'
                foreach ($va in @($vs.anchors)) {
                    $aSpec = New-Object XeneonHud.VzgAnchorSpec
                    $aSpec.t = [double]$va.t
                    $aSpec.v = [double]$va.v
                    $vSpec.anchors.Add($aSpec)
                }
                $inp.vzgSegments.Add($vSpec)
            }
        }
        $inp.protZones = New-Object 'System.Collections.Generic.List[XeneonHud.ProtZoneSpec]'
        if ($null -ne $segObj.protZones) {
            foreach ($pz in @($segObj.protZones)) {
                if ($null -eq $pz) { continue }
                if ($null -eq $pz.PSObject.Properties["fromKm"] -or $null -eq $pz.PSObject.Properties["toKm"]) { continue }
                $fKm = [double]$pz.fromKm
                $tKm = [double]$pz.toKm
                if ([math]::Abs($tKm - $fKm) -le 0.05) { continue }
                $pSpec = New-Object XeneonHud.ProtZoneSpec
                $pSpec.fromKm = $fKm
                $pSpec.toKm = $tKm
                $pSpec.system = if ($pz.PSObject.Properties["system"] -and $pz.system) { [string]$pz.system } else { "LZB" }
                $inp.protZones.Add($pSpec)
            }
        }
        $stitchInputs.Add($inp)
    }

    if ($stitchInputs.Count -eq 0) { return $null }
    $stRes = [XeneonHud.TswGeoMapper]::StitchSegments($stitchInputs)

    $outEntries = New-Object System.Collections.Generic.List[object]
    foreach ($e in $stRes.entries) { $outEntries.Add((Convert-SegmentSpecToPSObject $e)) }

    $outVzg = New-Object System.Collections.Generic.List[object]
    foreach ($vs in $stRes.vzgSegments) {
        $ancArr = New-Object System.Collections.Generic.List[object]
        foreach ($va in $vs.anchors) { $ancArr.Add([PSCustomObject]@{ t = $va.t; v = $va.v }) }
        $outVzg.Add([PSCustomObject]@{ tMin = $vs.tMin; tMax = $vs.tMax; sign = $vs.sign; keep = $true; anchors = $ancArr.ToArray() })
    }

    $outProt = New-Object System.Collections.Generic.List[object]
    foreach ($pz in $stRes.protZones) {
        $outProt.Add([PSCustomObject]@{ fromKm = $pz.fromKm; toKm = $pz.toKm; system = $pz.system })
    }

    $outSpans = New-Object System.Collections.Generic.List[object]
    foreach ($sp in $stRes.segmentSpans) {
        $outSpans.Add([PSCustomObject]@{
            segmentId = $sp.segmentId
            dir       = $sp.dir
            startKm   = $sp.startKm
            endKm     = $sp.endKm
            lengthKm  = $sp.lengthKm
            fromNode  = $sp.fromNode
            toNode    = $sp.toNode
        })
    }

    $outPoly = New-Object System.Collections.Generic.List[object]
    $outVarPolys = New-Object System.Collections.Generic.List[object]
    $outDiscPolys = New-Object System.Collections.Generic.List[object]
    $inpIdx = 0
    foreach ($sp in $stRes.segmentSpans) {
        $srcInp = if ($inpIdx -lt $stitchInputs.Count) { $stitchInputs[$inpIdx] } else { $null }
        $inpIdx++
        if ($null -ne $srcInp -and $null -ne $srcInp.dlcStore) {
            $isDescSp = ($sp.dir -eq "desc")
            if ($null -ne $srcInp.dlcStore.mergedTrack -and $srcInp.dlcStore.mergedTrack.Count -ge 2) {
                $subPoly = Convert-NodesToTrackPoly $srcInp.dlcStore.mergedTrack 30.0 $isDescSp ([double]$sp.startKm) ([double]$sp.lengthKm)
                foreach ($pt in $subPoly) { $outPoly.Add($pt) }
            }
            if ($null -ne $srcInp.dlcStore.trackVariants -and $srcInp.dlcStore.trackVariants.Count -gt 1) {
                foreach ($tv in $srcInp.dlcStore.trackVariants) {
                    if ($null -ne $tv.nodes -and $tv.nodes.Count -ge 2) {
                        $vp = Convert-NodesToTrackPoly $tv.nodes 30.0 $isDescSp ([double]$sp.startKm) ([double]$sp.lengthKm)
                        if ($vp.Count -ge 2) { $outVarPolys.Add($vp.ToArray()) }
                    }
                }
            }
            if ($null -ne $srcInp.dlcStore.discoveredSegments) {
                foreach ($ds in $srcInp.dlcStore.discoveredSegments) {
                    if ($null -ne $ds.trackPoints -and $ds.trackPoints.Count -ge 2) {
                        $dPoly = Convert-NodesToTrackPoly $ds.trackPoints 30.0 $false 0.0 0.0
                        if ($dPoly.Count -ge 2) { $outDiscPolys.Add($dPoly.ToArray()) }
                    }
                }
            }
        }
    }

    $isPakRoute = $false
    if ($outSpans.Count -gt 0) {
        $isPakRoute = $true
        foreach ($sp in $outSpans) {
            if (-not ([string]$sp.segmentId).StartsWith("seg-pak-", [System.StringComparison]::OrdinalIgnoreCase)) {
                $isPakRoute = $false
                break
            }
        }
    }

    $routeHash = [ordered]@{
        id             = if ($metaProps["id"]) { $metaProps["id"] } else { "stitched-" + $dlcId }
        serviceKey     = if ($metaProps["serviceKey"]) { $metaProps["serviceKey"] } else { $dlcId }
        dlcId          = $dlcId
        source         = "orm-segment-stitch"
        isPakRoute     = $isPakRoute
        group          = if ($metaProps["group"]) { $metaProps["group"] } else { "" }
        folder         = if ($metaProps["folder"]) { $metaProps["folder"] } else { "" }
        folderLabel    = if ($metaProps["folderLabel"]) { $metaProps["folderLabel"] } else { "" }
        name           = if ($metaProps["name"]) { $metaProps["name"] } else { $dlcId }
        route          = if ($metaProps["route"]) { $metaProps["route"] } else { "" }
        trainNumber    = if ($metaProps["trainNumber"]) { $metaProps["trainNumber"] } else { "" }
        br             = if ($metaProps["br"]) { $metaProps["br"] } else { "PZB" }
        vmax           = if ($null -ne $metaProps["vmax"]) { [int]$metaProps["vmax"] } else { 160 }
        serviceCount   = if ($null -ne $metaProps["serviceCount"]) { [int]$metaProps["serviceCount"] } else { 0 }
        calibrated     = [bool]$stRes.calibrated
        calibratedDirs = $stRes.calibratedDirs.ToArray()
        entries        = $outEntries.ToArray()
        segmentSpans   = $outSpans.ToArray()
    }
    if ($null -ne $metaProps["ormEnriched"]) { $routeHash["ormEnriched"] = [bool]$metaProps["ormEnriched"] }
    if ($null -ne $metaProps["isGntRoute"]) { $routeHash["isGntRoute"] = [bool]$metaProps["isGntRoute"] }
    if ($outPoly.Count -ge 2) { $routeHash["trackPoly"] = $outPoly.ToArray() }
    if ($outVarPolys.Count -gt 0) { $routeHash["trackPolys"] = $outVarPolys.ToArray() }
    if ($outDiscPolys.Count -gt 0) { $routeHash["discoveredPolys"] = $outDiscPolys.ToArray() }
    if ($metaProps["era"]) { $routeHash["era"] = $metaProps["era"] }
    if ($metaProps["year"]) { $routeHash["year"] = [int]$metaProps["year"] }
    if ($metaProps["railType"]) { $routeHash["railType"] = $metaProps["railType"] }
    if ($outVzg.Count -gt 0) { $routeHash["vzgSegments"] = $outVzg.ToArray() }
    if ($outProt.Count -gt 0) { $routeHash["protZones"] = $outProt.ToArray() }
    if ($null -ne $networkMeta) { $routeHash["networkMeta"] = $networkMeta }
    return [PSCustomObject]$routeHash
}

function Get-NetworkConfigFiles {
    if (-not (Test-Path $script:RoutesDir)) { return @() }
    $rootFull = [System.IO.Path]::GetFullPath($script:RoutesDir).TrimEnd('\')
    $files = Get-ChildItem -Path $script:RoutesDir -Filter "network.json" -File -Recurse -ErrorAction SilentlyContinue | Where-Object {
        $dirFull = [System.IO.Path]::GetFullPath($_.DirectoryName)
        $rel = if ($dirFull.Length -gt $rootFull.Length) { $dirFull.Substring($rootFull.Length).TrimStart('\') } else { "" }
        $topSeg = if ($rel) { ($rel -split '\\')[0].ToLowerInvariant() } else { "" }
        ($topSeg -ne "_backups") -and ($topSeg -ne "services") -and ($topSeg -ne "unowned")
    } | Sort-Object FullName
    return @($files)
}

function Ensure-RouteCatalogIndex {
    if ($null -ne $script:RouteCatalogCache -and $script:RouteCatalogCacheVersion -eq $script:RoutesVersion -and $null -ne $script:RouteIndexByIdCache) {
        return
    }
    $catList = New-Object System.Collections.Generic.List[object]
    $byId = @{}
    $byDlc = @{}
    if (Test-Path $script:RoutesDir) {
        try {
            $rootFull = [System.IO.Path]::GetFullPath($script:RoutesDir).TrimEnd('\')
            foreach ($nf in (Get-NetworkConfigFiles)) {
                try {
                    $netObj = Read-Utf8JsonObject $nf.FullName
                    if ($null -eq $netObj) { continue }
                    $dirFull = [System.IO.Path]::GetFullPath($nf.DirectoryName)
                    $folder = if ($dirFull.Length -gt $rootFull.Length) { ($dirFull.Substring($rootFull.Length).TrimStart('\') -replace '\\', '/') } else { "" }
                    $dlcId = if ($netObj.dlcId) { [string]$netObj.dlcId } else { $folder }

                    $minLat = 90.0; $maxLat = -90.0; $minLon = 180.0; $maxLon = -180.0
                    foreach ($nd in @($netObj.nodes)) {
                        if ($null -eq $nd) { continue }
                        $la = if ($null -ne $nd.lat) { [double]$nd.lat } else { 0.0 }
                        $lo = if ($null -ne $nd.lon) { [double]$nd.lon } else { 0.0 }
                        if ([math]::Abs($la) -gt 1.0 -and [math]::Abs($lo) -gt 1.0) {
                            if ($la -lt $minLat) { $minLat = $la }
                            if ($la -gt $maxLat) { $maxLat = $la }
                            if ($lo -lt $minLon) { $minLon = $lo }
                            if ($lo -gt $maxLon) { $maxLon = $lo }
                        }
                    }
                    $bbox = if ($minLat -le $maxLat -and $minLon -le $maxLon) {
                        [PSCustomObject]@{
                            minLat = [math]::Round($minLat, 4)
                            maxLat = [math]::Round($maxLat, 4)
                            minLon = [math]::Round($minLon, 4)
                            maxLon = [math]::Round($maxLon, 4)
                        }
                    } else { $null }

                    foreach ($line in @($netObj.lines)) {
                        if ($null -eq $line) { continue }
                        $lid = if ($line.id) { [string]$line.id } else { "" }
                        if (-not $lid) { continue }
                        $meta = @{
                            id           = $lid
                            serviceKey   = if ($line.serviceKey) { [string]$line.serviceKey } elseif ($netObj.serviceKey) { [string]$netObj.serviceKey } else { $dlcId }
                            group        = if ($line.group) { [string]$line.group } elseif ($netObj.group) { [string]$netObj.group } else { "" }
                            folder       = $folder
                            folderLabel  = if ($line.folderLabel) { [string]$line.folderLabel } elseif ($netObj.folderLabel) { [string]$netObj.folderLabel } else { "" }
                            name         = if ($line.name) { [string]$line.name } else { "" }
                            route        = if ($line.route) { [string]$line.route } else { "" }
                            trainNumber  = if ($line.trainNumber) { [string]$line.trainNumber } else { "" }
                            br           = if ($line.br) { [string]$line.br } else { "PZB" }
                            vmax         = if ($null -ne $line.vmax) { [int]$line.vmax } else { 160 }
                            serviceCount = if ($null -ne $line.serviceCount) { [int]$line.serviceCount } else { 0 }
                            era          = if ($line.era) { [string]$line.era } elseif ($netObj.era) { [string]$netObj.era } else { "" }
                            year         = if ($null -ne $line.year) { [int]$line.year } else { 0 }
                            railType     = if ($line.railType) { [string]$line.railType } else { "" }
                            ormEnriched  = if ($null -ne $line.PSObject.Properties["ormEnriched"]) { $line.ormEnriched } else { $null }
                            isGntRoute   = (($null -ne $line.PSObject.Properties["isGntRoute"] -and [bool]$line.isGntRoute) -or ($lid -match '-gnt$') -or ($line.br -match '^(GNT|EPS)$'))
                        }

                        $spansStub = New-Object System.Collections.Generic.List[object]
                        $isPakRoute = $false
                        foreach ($ci in @($line.segments)) {
                            $sid = ""
                            $sdir = "asc"
                            if ($ci -is [string]) { $sid = [string]$ci }
                            elseif ($null -ne $ci) {
                                if ($ci.segmentId) { $sid = [string]$ci.segmentId } elseif ($ci.id) { $sid = [string]$ci.id }
                                if ($ci.dir) { $sdir = ([string]$ci.dir).Trim().ToLowerInvariant() }
                            }
                            if ([string]::IsNullOrWhiteSpace($sid)) { continue }
                            if ($spansStub.Count -eq 0) { $isPakRoute = $true }
                            if (-not $sid.StartsWith("seg-pak-", [System.StringComparison]::OrdinalIgnoreCase)) { $isPakRoute = $false }
                            $spansStub.Add([PSCustomObject]@{ segmentId = $sid; dir = if ($sdir -eq "desc") { "desc" } else { "asc" } })
                        }

                        $byId[$lid] = [PSCustomObject]@{
                            dlcId  = $dlcId
                            folder = $folder
                            netObj = $netObj
                            line   = $line
                            meta   = $meta
                        }
                        foreach ($dk in @($folder, $dlcId)) {
                            if ([string]::IsNullOrWhiteSpace($dk)) { continue }
                            if (-not $byDlc.ContainsKey($dk)) {
                                $byDlc[$dk] = New-Object 'System.Collections.Generic.List[string]'
                            }
                            if (-not $byDlc[$dk].Contains($lid)) {
                                $byDlc[$dk].Add($lid)
                            }
                        }

                        $catHash = [ordered]@{
                            id             = $lid
                            serviceKey     = $meta["serviceKey"]
                            dlcId          = $dlcId
                            source         = "orm-segment-stitch"
                            isPakRoute     = $isPakRoute
                            group          = $meta["group"]
                            folder         = $folder
                            folderLabel    = $meta["folderLabel"]
                            name           = $meta["name"]
                            route          = $meta["route"]
                            trainNumber    = $meta["trainNumber"]
                            br             = $meta["br"]
                            vmax           = $meta["vmax"]
                            serviceCount   = $meta["serviceCount"]
                            calibrated     = $false
                            calibratedDirs = @()
                            entries        = @()
                            segmentSpans   = $spansStub.ToArray()
                            isStub         = $true
                        }
                        if ($null -ne $meta["ormEnriched"]) { $catHash["ormEnriched"] = [bool]$meta["ormEnriched"] }
                        if ($meta["isGntRoute"]) { $catHash["isGntRoute"] = $true }
                        if ($null -ne $bbox) { $catHash["bbox"] = $bbox }
                        if ($meta["era"]) { $catHash["era"] = $meta["era"] }
                        if ($meta["year"]) { $catHash["year"] = [int]$meta["year"] }
                        if ($meta["railType"]) { $catHash["railType"] = $meta["railType"] }
                        $catList.Add([PSCustomObject]$catHash)
                    }
                } catch {}
            }
        } catch {}
    }
    $script:RouteCatalogCache = $catList.ToArray()
    $script:RouteCatalogCacheVersion = $script:RoutesVersion
    $script:RouteIndexByIdCache = $byId
    $script:RoutesByDlcIndexCache = $byDlc
    $script:StitchedRouteByIdCache = @{}
    $script:StitchedRouteByIdCacheVersion = $script:RoutesVersion
    $script:NetworkMetaByDlcCache = @{}
    $script:NetworkMetaByDlcCacheVersion = $script:RoutesVersion
}

function Get-CustomTswRoutesCatalog {
    Ensure-RouteCatalogIndex
    return $script:RouteCatalogCache
}

function Get-NetworkMetaForDlc([string]$dlcKey, $netObj, [string]$folder) {
    if ($null -eq $script:NetworkMetaByDlcCache -or $script:NetworkMetaByDlcCacheVersion -ne $script:RoutesVersion) {
        $script:NetworkMetaByDlcCache = @{}
        $script:NetworkMetaByDlcCacheVersion = $script:RoutesVersion
    }
    if ($dlcKey -and $script:NetworkMetaByDlcCache.ContainsKey($dlcKey)) {
        return $script:NetworkMetaByDlcCache[$dlcKey]
    }
    $segEdges = New-Object System.Collections.Generic.List[object]
    $didInitSegCache = ($null -eq $script:SegObjCache)
    if ($didInitSegCache) { $script:SegObjCache = @{} }
    try {
        foreach ($sRef in @($netObj.segments)) {
            $sid = if ($sRef -is [string]) { [string]$sRef } elseif ($sRef.segmentId) { [string]$sRef.segmentId } elseif ($sRef.id) { [string]$sRef.id } else { "" }
            if (-not $sid) { continue }
            $sObj = Load-GlobalSegmentObject $sid
            if ($null -ne $sObj) {
                $fLat = 0.0; $fLon = 0.0; $tLat = 0.0; $tLon = 0.0; $fHdg = 0.0; $tHdg = 0.0
                if ($null -ne $sObj.entries -and @($sObj.entries).Count -gt 0) {
                    $entArr = @($sObj.entries)
                    $firstE = $entArr[0]; $lastE = $entArr[$entArr.Count - 1]
                    $fLat = [double]$firstE.lat; $fLon = [double]$firstE.lon
                    $tLat = [double]$lastE.lat; $tLon = [double]$lastE.lon
                    if ($entArr.Count -ge 2) {
                        $fNext = $entArr[[math]::Min(3, $entArr.Count - 1)]
                        $tPrev = $entArr[[math]::Max(0, $entArr.Count - 4)]
                        $cosF = [math]::Cos($fLat * [math]::PI / 180.0)
                        $fHdg = [math]::Round((([math]::Atan2(($fNext.lon - $fLon) * 111320 * $cosF, ($fNext.lat - $fLat) * 111132) * 180.0 / [math]::PI) + 360.0) % 360.0, 1)
                        $tHdg = [math]::Round((([math]::Atan2(($tPrev.lon - $tLon) * 111320 * $cosF, ($tPrev.lat - $tLat) * 111132) * 180.0 / [math]::PI) + 360.0) % 360.0, 1)
                    }
                }
                $segEdges.Add([PSCustomObject]@{
                    segmentId = $sid
                    fromNode  = [string]$sObj.fromNode
                    toNode    = [string]$sObj.toNode
                    lengthKm  = [double]$sObj.lengthKm
                    startLat  = $fLat; startLon = $fLon; startBearing = $fHdg
                    endLat    = $tLat; endLon   = $tLon; endBearing   = $tHdg
                })
            }
        }
    } finally {
        if ($didInitSegCache) { $script:SegObjCache = $null }
    }
    $netMeta = [PSCustomObject]@{
        dlcId       = $dlcKey
        folder      = $folder
        folderLabel = if ($netObj.folderLabel) { [string]$netObj.folderLabel } else { "" }
        nodes       = @($netObj.nodes)
        segments    = $segEdges.ToArray()
    }
    if ($dlcKey) { $script:NetworkMetaByDlcCache[$dlcKey] = $netMeta }
    return $netMeta
}

function Get-CustomTswRouteById([string]$routeId) {
    if ([string]::IsNullOrWhiteSpace($routeId)) { return $null }
    Ensure-RouteCatalogIndex
    if ($null -eq $script:StitchedRouteByIdCache -or $script:StitchedRouteByIdCacheVersion -ne $script:RoutesVersion) {
        $script:StitchedRouteByIdCache = @{}
        $script:StitchedRouteByIdCacheVersion = $script:RoutesVersion
    }
    if ($script:StitchedRouteByIdCache.ContainsKey($routeId)) {
        return $script:StitchedRouteByIdCache[$routeId]
    }
    if ($null -eq $script:RouteIndexByIdCache -or -not $script:RouteIndexByIdCache.ContainsKey($routeId)) {
        return $null
    }
    $rec = $script:RouteIndexByIdCache[$routeId]
    $didInitSegCache = ($null -eq $script:SegObjCache)
    if ($didInitSegCache) { $script:SegObjCache = @{} }
    try {
        $netMeta = Get-NetworkMetaForDlc $rec.dlcId $rec.netObj $rec.folder
        $stitched = Build-StitchedRouteFromChain $rec.dlcId $rec.line.segments $rec.meta $netMeta
        if ($null -ne $stitched) {
            $script:StitchedRouteByIdCache[$routeId] = $stitched
        }
        return $stitched
    } finally {
        if ($didInitSegCache) { $script:SegObjCache = $null }
    }
}

function Get-CustomTswRoutesByDlc([string]$dlcKey) {
    if ([string]::IsNullOrWhiteSpace($dlcKey)) { return @() }
    Ensure-RouteCatalogIndex
    if ($null -eq $script:RoutesByDlcIndexCache -or -not $script:RoutesByDlcIndexCache.ContainsKey($dlcKey)) {
        return @()
    }
    $ids = $script:RoutesByDlcIndexCache[$dlcKey]
    $resList = New-Object System.Collections.Generic.List[object]
    $didInitSegCache = ($null -eq $script:SegObjCache)
    if ($didInitSegCache) { $script:SegObjCache = @{} }
    try {
        foreach ($lid in $ids) {
            $r = Get-CustomTswRouteById $lid
            if ($null -ne $r) { $resList.Add($r) }
        }
    } finally {
        if ($didInitSegCache) { $script:SegObjCache = $null }
    }
    return $resList.ToArray()
}

function Test-IsPakRouteOrSegment([string]$routeId, [string]$segmentId) {
    if (-not [string]::IsNullOrWhiteSpace($routeId) -and $routeId.Trim().ToLowerInvariant().StartsWith("tsw-pak-")) {
        return $true
    }
    if (-not [string]::IsNullOrWhiteSpace($segmentId) -and $segmentId.Trim().ToLowerInvariant().StartsWith("seg-pak-")) {
        return $true
    }
    if (-not [string]::IsNullOrWhiteSpace($routeId)) {
        try {
            $allR = Get-CustomTswRoutesCatalog
            $hit = $allR | Where-Object { $_.id -eq $routeId } | Select-Object -First 1
            if ($null -ne $hit -and [bool]$hit.isPakRoute) { return $true }
        } catch {}
    }
    return $false
}