# TSW Companion Backend Module 60: Route/Segment Element Editor API
function Convert-StoreToCompareDto($store, [string]$segFilter) {
    if ($null -eq $store) { return $null }

    $varOut = New-Object System.Collections.Generic.List[object]
    if ($store.trackVariants) {
        foreach ($tv in $store.trackVariants) {
            if ($null -eq $tv -or $null -eq $tv.nodes -or $tv.nodes.Count -eq 0) { continue }
            $nodesOut = New-Object System.Collections.Generic.List[object]
            foreach ($n in $tv.nodes) {
                $nodesOut.Add(@(
                    [math]::Round([double]$n.km, 3),
                    [math]::Round([double]$n.lat, 6),
                    [math]::Round([double]$n.lon, 6)
                ))
            }
            $varOut.Add([ordered]@{
                variantId = [string]$tv.variantId
                direction = [string]$tv.direction
                minKm     = [math]::Round([double]$tv.minKm, 3)
                maxKm     = [math]::Round([double]$tv.maxKm, 3)
                samples   = [int]$tv.samples
                segmentId = $segFilter
                nodes     = $nodesOut.ToArray()
            })
        }
    }

    $ancOut = New-Object System.Collections.Generic.List[object]
    if ($store.signalAnchors) {
        foreach ($sa in $store.signalAnchors) {
            if ($null -eq $sa) { continue }
            $ancOut.Add([ordered]@{
                id         = [string]$sa.id
                kind       = [string]$sa.kind
                tag        = [string]$sa.tag
                label      = [string]$sa.label
                refCode    = [string]$sa.refCode
                dir        = [string]$sa.dir
                km         = [math]::Round([double]$sa.km, 3)
                ormLat     = [math]::Round([double]$sa.ormLat, 6)
                ormLon     = [math]::Round([double]$sa.ormLon, 6)
                tswLat     = [math]::Round([double]$sa.tswLat, 6)
                tswLon     = [math]::Round([double]$sa.tswLon, 6)
                shiftM     = [math]::Round([double]$sa.shiftM, 1)
                confidence = [math]::Round([double]$sa.confidence, 2)
                samples    = [int]$sa.samples
                source     = [string]$sa.source
                variantId  = [string]$sa.variantId
                segmentId  = $segFilter
            })
        }
    }

    $tswOut = New-Object System.Collections.Generic.List[object]
    if ($store.tswOnlyEntries) {
        foreach ($te in $store.tswOnlyEntries) {
            if ($null -eq $te) { continue }
            $tswOut.Add([ordered]@{
                id        = [string]$te.id
                kind      = [string]$te.kind
                tag       = [string]$te.tag
                label     = [string]$te.label
                detail    = [string]$te.detail
                dir       = [string]$te.dir
                km        = [math]::Round([double]$te.km, 3)
                lat       = [math]::Round([double]$te.lat, 6)
                lon       = [math]::Round([double]$te.lon, 6)
                vmax      = [math]::Round([double]$te.vmax, 0)
                refCode   = [string]$te.refCode
                variantId = [string]$te.variantId
                segmentId = $segFilter
            })
        }
    }

    $prnOut = New-Object System.Collections.Generic.List[object]
    if ($store.prunedEntries) {
        foreach ($pr in $store.prunedEntries) {
            if ($null -eq $pr) { continue }
            $prnOut.Add([ordered]@{
                entryKey    = [string]$pr.entryKey
                kind        = [string]$pr.kind
                tag         = [string]$pr.tag
                dir         = [string]$pr.dir
                km          = [math]::Round([double]$pr.km, 3)
                ormLat      = [math]::Round([double]$pr.ormLat, 6)
                ormLon      = [math]::Round([double]$pr.ormLon, 6)
                hiddenInTsw = [bool]$pr.hiddenInTsw
                verified    = [bool]$pr.verified
                updatedAt   = [string]$pr.updatedAt
                segmentId   = $segFilter
            })
        }
    }

    $manOut = New-Object System.Collections.Generic.List[object]
    if ($store.manualEdits) {
        foreach ($me in $store.manualEdits) {
            if ($null -eq $me) { continue }
            $manOut.Add([ordered]@{
                editId    = [string]$me.editId
                op        = [string]$me.op
                targetKey = [string]$me.targetKey
                km        = [math]::Round([double]$me.km, 3)
                lat       = [math]::Round([double]$me.lat, 6)
                lon       = [math]::Round([double]$me.lon, 6)
                kind      = [string]$me.kind
                tag       = [string]$me.tag
                label     = [string]$me.label
                dir       = [string]$me.dir
                vmax      = [math]::Round([double]$me.vmax, 0)
                segmentId = $segFilter
            })
        }
    }

    $dscOut = New-Object System.Collections.Generic.List[object]
    if ($store.discoveredSegments) {
        foreach ($ds in $store.discoveredSegments) {
            if ($null -eq $ds) { continue }
            $tpOut = New-Object System.Collections.Generic.List[object]
            if ($ds.trackPoints) {
                foreach ($tp in $ds.trackPoints) {
                    $tpOut.Add(@(
                        [math]::Round([double]$tp.km, 3),
                        [math]::Round([double]$tp.lat, 6),
                        [math]::Round([double]$tp.lon, 6)
                    ))
                }
            }
            $dscOut.Add([ordered]@{
                segmentId   = [string]$ds.segmentId
                fromNode    = [string]$ds.fromNode
                toNode      = [string]$ds.toNode
                lengthKm    = [math]::Round([double]$ds.lengthKm, 3)
                updatedAt   = [string]$ds.updatedAt
                trackPoints = $tpOut.ToArray()
                entryCount  = if ($ds.entries) { $ds.entries.Count } else { 0 }
            })
        }
    }

    return [ordered]@{
        routeId            = [string]$store.routeId
        routeName          = [string]$store.routeName
        dlcId              = [string]$store.dlcId
        segmentId          = [string]$store.segmentId
        updatedAt          = [string]$store.updatedAt
        mergedTrackCount   = if ($store.mergedTrack) { $store.mergedTrack.Count } else { 0 }
        trackVariants      = $varOut.ToArray()
        signalAnchors      = $ancOut.ToArray()
        tswOnlyEntries     = $tswOut.ToArray()
        prunedEntries      = $prnOut.ToArray()
        manualEdits        = $manOut.ToArray()
        discoveredSegments = $dscOut.ToArray()
    }
}

function Get-CandidateSegmentsForCompare([string]$dlcId, $routeObj) {
    $out = New-Object System.Collections.Generic.List[object]
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    $addCand = {
        param([string]$sid, [double]$startKm, [double]$endKm)
        $cleanSid = [XeneonHud.TswGeoMapper]::SanitizeRouteId($sid)
        if (-not $cleanSid -or -not $seen.Add($cleanSid)) { return }
        $so = Load-GlobalSegmentObject $cleanSid
        if ($null -eq $so) { return }
        $midLat = 0.0; $midLon = 0.0; $pts = New-Object System.Collections.Generic.List[object]
        if ($so.entries) {
            foreach ($re in @($so.entries)) {
                $rLat = if ($null -ne $re.ormLat -and [math]::Abs([double]$re.ormLat) -gt 1.0) { [double]$re.ormLat } elseif ($null -ne $re.lat) { [double]$re.lat } else { 0.0 }
                $rLon = if ($null -ne $re.ormLon -and [math]::Abs([double]$re.ormLon) -gt 1.0) { [double]$re.ormLon } elseif ($null -ne $re.lon) { [double]$re.lon } else { 0.0 }
                if ([math]::Abs($rLat) -gt 1.0 -and [math]::Abs($rLon) -gt 1.0) {
                    $pts.Add(@([math]::Round($rLat, 5), [math]::Round($rLon, 5)))
                }
            }
            if ($pts.Count -gt 0) {
                $m = $pts[[int]($pts.Count / 2)]
                $midLat = [double]$m[0]; $midLon = [double]$m[1]
            }
        }
        $out.Add([ordered]@{
            segmentId = $cleanSid
            fromNode  = if ($so.fromNode) { [string]$so.fromNode } else { "" }
            toNode    = if ($so.toNode) { [string]$so.toNode } else { "" }
            lengthKm  = if ($null -ne $so.lengthKm) { [math]::Round([double]$so.lengthKm, 2) } else { 0 }
            startKm   = [math]::Round($startKm, 2)
            endKm     = [math]::Round($endKm, 2)
            midLat    = $midLat
            midLon    = $midLon
        })
    }

    if ($null -ne $routeObj -and $null -ne $routeObj.segmentSpans) {
        foreach ($sp in @($routeObj.segmentSpans)) {
            if ($sp.segmentId) {
                & $addCand ([string]$sp.segmentId) ([double]$sp.startKm) ([double]$sp.endKm)
            }
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($dlcId)) {
        $safeDlc = [XeneonHud.TswGeoMapper]::SanitizeRouteId($dlcId)
        foreach ($nf in (Get-NetworkConfigFiles)) {
            $no = Read-Utf8JsonObject $nf.FullName
            if ($null -eq $no -or -not $no.dlcId) { continue }
            $nd = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$no.dlcId)
            if ($nd -ne $safeDlc) { continue }
            foreach ($sRef in @($no.segments)) {
                $sid = if ($sRef -is [string]) { [string]$sRef } elseif ($sRef.segmentId) { [string]$sRef.segmentId } elseif ($sRef.id) { [string]$sRef.id } else { "" }
                if ($sid) { & $addCand $sid 0.0 0.0 }
            }
        }
    }
    return $out.ToArray()
}

function Get-ManualEditsSummaryForStore([string]$storePath, [string]$segmentId) {
    $out = New-Object System.Collections.Generic.List[object]
    if (-not $storePath -or -not (Test-Path -LiteralPath $storePath)) { return ,$out }
    $st = [XeneonHud.TswGeoMapper]::LoadStore($storePath)
    if ($st.manualEdits) {
        foreach ($me in $st.manualEdits) {
            $out.Add([ordered]@{
                editId    = $me.editId
                op        = $me.op
                segmentId = $segmentId
                targetKey = $me.targetKey
                label     = $me.label
                tag       = $me.tag
                km        = $me.km
                updatedAt = $me.updatedAt
            })
        }
    }
    return ,$out
}

function Build-ManualEditObject($body, [string]$op, $toSegKmFn, $toSegDirFn) {
    $el = $body.element
    $routeKm = if ($null -ne $el -and $null -ne $el.km) { [double]$el.km } elseif ($null -ne $body.origKm) { [double]$body.origKm } else { 0.0 }

    $me = New-Object XeneonHud.ManualElementEdit
    $me.editId = if ($body.editId) { [string]$body.editId } else { "" }
    $me.op = $op
    $me.targetKey = if ($body.targetKey) { [string]$body.targetKey } else { "" }

    $oKmIn = if ($null -ne $body.origKm) { [double]$body.origKm } else { $routeKm }
    $me.origKm = & $toSegKmFn $oKmIn
    $me.origOrmLat = if ($null -ne $body.origOrmLat) { [double]$body.origOrmLat } else { 0.0 }
    $me.origOrmLon = if ($null -ne $body.origOrmLon) { [double]$body.origOrmLon } else { 0.0 }
    $me.origKind = if ($body.origKind) { [string]$body.origKind } else { "" }
    $me.origTag = if ($body.origTag) { [string]$body.origTag } else { "" }
    $me.origDir = & $toSegDirFn ([string]$body.origDir)
    $me.origLabel = if ($body.origLabel) { [string]$body.origLabel } else { "" }

    if ($null -ne $el) {
        $me.km = & $toSegKmFn ([double]$(if ($null -ne $el.km) { $el.km } else { $oKmIn }))
        $me.lat = if ($null -ne $el.lat) { [double]$el.lat } else { 0.0 }
        $me.lon = if ($null -ne $el.lon) { [double]$el.lon } else { 0.0 }
        $me.vmax = if ($null -ne $el.vmax) { [double]$el.vmax } else { 0.0 }
        $me.hasVmax = ($me.vmax -gt 0.0)
        $me.kind = if ($el.kind) { [string]$el.kind } else { "marker" }
        $me.tag = if ($el.tag) { [string]$el.tag } else { "Inf" }
        $me.label = if ($el.label) { [string]$el.label } else { "" }
        $me.detail = if ($null -ne $el.detail) { [string]$el.detail } else { "" }
        $me.dir = & $toSegDirFn ([string]$el.dir)
        $me.refCode = if ($null -ne $el.ref) { [string]$el.ref } else { "" }
        $me.ds100 = if ($null -ne $el.ds100) { [string]$el.ds100 } else { "" }
        $me.platformLenM = if ($null -ne $el.platformLenM) { [double]$el.platformLenM } else { 0.0 }
        $me.sidingLenM = if ($null -ne $el.sidingLenM) { [double]$el.sidingLenM } else { 0.0 }
        $me.lengthM = if ($null -ne $el.lengthM) { [double]$el.lengthM } else { 0.0 }
        $me.grad = if ($null -ne $el.grad) { [double]$el.grad } else { 0.0 }
        $me.isHp = [bool]$el.isHp
        $me.isPortal = [bool]$el.isPortal
        $me.isZs3 = [bool]$el.isZs3
    }
    return $me
}

function Build-SegmentEditorView([string]$segmentId, [string]$reqDlcId) {
    $safeSeg = [XeneonHud.TswGeoMapper]::SanitizeRouteId($segmentId)
    if ([string]::IsNullOrWhiteSpace($safeSeg)) { throw "Fehlende segmentId" }
    $segObj = Load-GlobalSegmentObject $safeSeg
    if ($null -eq $segObj) { throw "Segment '$safeSeg' nicht gefunden." }

    $dlcSet = New-Object 'System.Collections.Generic.HashSet[string]'
    $availableDlcs = New-Object System.Collections.Generic.List[string]
    $usedByRoutes = New-Object System.Collections.Generic.List[object]

    foreach ($nf in (Get-NetworkConfigFiles)) {
        $no = Read-Utf8JsonObject $nf.FullName
        if ($null -eq $no -or -not $no.dlcId) { continue }
        $usesSeg = $false
        foreach ($s in @($no.segments)) {
            $sid = if ($s -is [string]) { [string]$s } else { [string]$s.segmentId }
            if ($sid -eq $safeSeg) { $usesSeg = $true; break }
        }
        if ($usesSeg) {
            $d = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$no.dlcId)
            if ($d -and $dlcSet.Add($d)) { $availableDlcs.Add($d) }
        }
    }

    if ($segObj.dlcId) {
        $d0 = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$segObj.dlcId)
        if ($d0 -and $dlcSet.Add($d0)) { $availableDlcs.Add($d0) }
    }

    if (Test-Path -LiteralPath $script:GpsTracksDir) {
        foreach ($tf in (Get-ChildItem -Path $script:GpsTracksDir -Filter ("*__" + $safeSeg + ".gps.json*") -File -ErrorAction SilentlyContinue)) {
            $idx = $tf.Name.IndexOf("__")
            if ($idx -gt 0) {
                $dGps = [XeneonHud.TswGeoMapper]::SanitizeRouteId($tf.Name.Substring(0, $idx))
                if ($dGps -and $dlcSet.Add($dGps)) { $availableDlcs.Add($dGps) }
            }
        }
    }

    $allR = Get-CustomTswRoutesCatalog
    foreach ($r in $allR) {
        if ($null -eq $r.segmentSpans) { continue }
        $matchSpan = $false
        foreach ($sp in @($r.segmentSpans)) {
            if ([string]$sp.segmentId -eq $safeSeg) { $matchSpan = $true; break }
        }
        if ($matchSpan) {
            $rd = if ($r.dlcId) { [string]$r.dlcId } elseif ($r.serviceKey) { [string]$r.serviceKey } else { "" }
            if ($rd -and $dlcSet.Add($rd)) { $availableDlcs.Add($rd) }
            $usedByRoutes.Add([ordered]@{ id = [string]$r.id; name = [string]$r.name; dlcId = $rd })
        }
    }

    if ($availableDlcs.Count -eq 0) { $availableDlcs.Add("default") }

    $effDlc = if (-not [string]::IsNullOrWhiteSpace($reqDlcId)) {
        [XeneonHud.TswGeoMapper]::SanitizeRouteId($reqDlcId)
    } else {
        $availableDlcs[0]
    }
    if (-not $dlcSet.Contains($effDlc)) { $availableDlcs.Insert(0, $effDlc) }

    $fromN = if ($segObj.fromNode) { [string]$segObj.fromNode } else { "Start" }
    $toN = if ($segObj.toNode) { [string]$segObj.toNode } else { "Ende" }
    $lenK = if ($null -ne $segObj.lengthKm) { [double]$segObj.lengthKm } else { 0.0 }
    $meta = @{
        id      = "seg:" + $safeSeg
        dlcId   = $effDlc
        name    = "$safeSeg ($fromN -> $toN)"
        route   = "$fromN - $toN"
        folder  = "segments"
        vmax    = 160
        br      = "PZB"
    }
    $viewRoute = Build-StitchedRouteFromChain $effDlc @(@{ segmentId = $safeSeg; dir = "asc" }) $meta $null
    $spPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $effDlc, $safeSeg)
    $editsOut = Get-ManualEditsSummaryForStore $spPath $safeSeg

    return [ordered]@{
        segmentId     = $safeSeg
        dlcId         = $effDlc
        fromNode      = $fromN
        toNode        = $toN
        lengthKm      = $lenK
        availableDlcs = $availableDlcs.ToArray()
        usedByRoutes  = $usedByRoutes.ToArray()
        segment       = $viewRoute
        manualEdits   = $editsOut.ToArray()
    }
}

function Find-SignalAcrossSegments($body) {
    $qDlc = if ($null -ne $body -and $body.PSObject.Properties["dlcId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) {
        [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId)
    } else { "" }
    $qSeg = if ($null -ne $body -and $body.PSObject.Properties["segmentId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) {
        [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId)
    } else { "" }
    $qKind  = if ($null -ne $body -and $body.PSObject.Properties["kind"] -and $body.kind) { ([string]$body.kind).Trim().ToLowerInvariant() } else { "" }
    $qTag   = if ($null -ne $body -and $body.PSObject.Properties["tag"] -and $body.tag) { ([string]$body.tag).Trim() } else { "" }
    $qLbl   = if ($null -ne $body -and $body.PSObject.Properties["label"] -and $body.label) { ([string]$body.label).Trim() } else { "" }
    $qDet   = if ($null -ne $body -and $body.PSObject.Properties["detail"] -and $body.detail) { ([string]$body.detail).Trim() } else { "" }
    $qRef   = if ($null -ne $body -and $body.PSObject.Properties["ref"] -and $body.ref) { ([string]$body.ref).Trim() } else { "" }
    $qLat   = if ($null -ne $body -and $null -ne $body.PSObject.Properties["lat"] -and $null -ne $body.lat) { [double]$body.lat } else { 0.0 }
    $qLon   = if ($null -ne $body -and $null -ne $body.PSObject.Properties["lon"] -and $null -ne $body.lon) { [double]$body.lon } else { 0.0 }
    $scope  = if ($null -ne $body -and $body.PSObject.Properties["scope"] -and ([string]$body.scope).Trim().ToLowerInvariant() -eq "all") { "all" } else { "dlc" }

    $sigIdToken = ""
    if ($qDet -match '(?i)\b([A-Za-z0-9]{2,}_[A-Za-z0-9_]{2,})\b') {
        $sigIdToken = $Matches[1].Trim()
    }
    $qLblNorm = ($qLbl.ToLowerInvariant() -replace '\s+', ' ').Trim()
    $qLblCore = ($qLblNorm -replace '^(?:esig|zsig|asig|bksig|bk|sbk|ls)\s+', '').Trim()
    $qRefNorm = ($qRef.ToLowerInvariant() -replace '\s+', '').Trim()
    $qSigNum = ""
    if ($qLblCore -match '([A-Za-z]?\s*\d{2,4}[A-Za-z]?)$') { $qSigNum = ($Matches[1] -replace '\s+', '').ToLowerInvariant() }
    $hasGps = ([math]::Abs($qLat) -gt 1.0 -and [math]::Abs($qLon) -gt 1.0)

    $matches = New-Object System.Collections.Generic.List[object]
    $seenKeys = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

    if (-not (Test-Path -LiteralPath $script:SegmentsDir)) {
        return [ordered]@{ ok = $true; count = 0; scope = $scope; sigIdToken = $sigIdToken; matches = @() }
    }

    $segFiles = Get-ChildItem -LiteralPath $script:SegmentsDir -Filter "*.json" -File | Sort-Object Name
    foreach ($sf in $segFiles) {
        $candSegId = [System.IO.Path]::GetFileNameWithoutExtension($sf.Name)
        if ($scope -eq "dlc" -and $qDlc -and $sf.Name.StartsWith("seg-pak-") -and -not $sf.Name.StartsWith("seg-pak-" + $qDlc + "-")) {
            continue
        }
        $segObj = Load-GlobalSegmentObject $candSegId
        if ($null -eq $segObj -or $null -eq $segObj.entries) { continue }
        $candDlc = if ($segObj.PSObject.Properties["dlcId"] -and $segObj.dlcId) {
            [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$segObj.dlcId)
        } elseif ($sf.Name -match '^seg-pak-([a-z0-9]+)-') {
            $Matches[1]
        } else {
            "default"
        }
        if ($scope -eq "dlc" -and $qDlc -and $candDlc -ne $qDlc) { continue }

        $hitList = New-Object System.Collections.Generic.List[object]
        foreach ($e in @($segObj.entries)) {
            if ($null -eq $e) { continue }
            $eKind = if ($e.PSObject.Properties["kind"] -and $e.kind) { ([string]$e.kind).Trim().ToLowerInvariant() } else { "" }
            $eTag  = if ($e.PSObject.Properties["tag"] -and $e.tag) { ([string]$e.tag).Trim() } else { "" }
            $eLbl  = if ($e.PSObject.Properties["label"] -and $e.label) { ([string]$e.label).Trim() } else { "" }
            $eDet  = if ($e.PSObject.Properties["detail"] -and $e.detail) { ([string]$e.detail).Trim() } else { "" }
            $eRef  = if ($e.PSObject.Properties["ref"] -and $e.ref) { ([string]$e.ref).Trim() } elseif ($e.PSObject.Properties["refCode"] -and $e.refCode) { ([string]$e.refCode).Trim() } else { "" }
            $eDir  = if ($e.PSObject.Properties["dir"] -and $e.dir) { ([string]$e.dir).Trim().ToLowerInvariant() } else { "" }
            $eKm   = if ($e.PSObject.Properties["km"] -and $null -ne $e.km) { [double]$e.km } else { 0.0 }
            $eLat  = if ($e.PSObject.Properties["lat"] -and $null -ne $e.lat) { [double]$e.lat } else { 0.0 }
            $eLon  = if ($e.PSObject.Properties["lon"] -and $null -ne $e.lon) { [double]$e.lon } else { 0.0 }

            $reason = ""
            # 1) Exact UE4 Signal-ID in detail (e.g. TS_Esig_R918)
            if ($sigIdToken -and $eDet -and ($eDet.IndexOf($sigIdToken, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)) {
                $reason = "Signal-ID"
            }

            $eLblNorm = ($eLbl.ToLowerInvariant() -replace '\s+', ' ').Trim()
            $eLblCore = ($eLblNorm -replace '^(?:esig|zsig|asig|bksig|bk|sbk|ls)\s+', '').Trim()
            $eRefNorm = ($eRef.ToLowerInvariant() -replace '\s+', '').Trim()

            # 2) Tight GPS proximity (<= 30 m) + compatible type/name
            if (-not $reason -and $hasGps -and [math]::Abs($eLat) -gt 1.0 -and [math]::Abs($eLon) -gt 1.0) {
                $dM = [XeneonHud.TswGeoMapper]::HaversineM($qLat, $qLon, $eLat, $eLon)
                if ($dM -le 30.0) {
                    $compat = ($qKind -eq $eKind) -and (
                        ($qLblCore -and $eLblCore -and $qLblCore -eq $eLblCore) -or
                        ($qRefNorm -and $eRefNorm -and $qRefNorm -eq $eRefNorm) -or
                        ($qSigNum -and $eLblNorm -and ($eLblNorm -replace '\s+', '').EndsWith($qSigNum))
                    )
                    if ($compat) { $reason = "GPS" }
                }
            }

            # 3) Exact label / signal-code match within same DLC
            if (-not $reason -and $qDlc -and $candDlc -eq $qDlc -and $qKind -eq $eKind -and $qLblNorm.Length -ge 4) {
                if ($eLblNorm -eq $qLblNorm -or ($qLblCore.Length -ge 4 -and $eLblCore -eq $qLblCore)) {
                    $reason = "Name"
                }
            }

            if ($reason) {
                $hitList.Add([PSCustomObject]@{
                    entry  = $e
                    km     = $eKm
                    dir    = $eDir
                    reason = $reason
                })
            }
        }

        if ($hitList.Count -eq 0) { continue }

        # Overlay effective manual edits for matched segments so UI displays live Zs3/Vmax state
        $effEntries = $null
        try {
            $view = Build-SegmentEditorView $candSegId $candDlc
            if ($null -ne $view -and $null -ne $view.segment -and $null -ne $view.segment.entries) {
                $effEntries = @($view.segment.entries)
            }
        } catch {}

        $fromN = if ($segObj.PSObject.Properties["fromNode"] -and $segObj.fromNode) { [string]$segObj.fromNode } else { $candSegId }
        $toN   = if ($segObj.PSObject.Properties["toNode"] -and $segObj.toNode) { [string]$segObj.toNode } else { "" }
        $segLabel = if ($toN) { "$fromN -> $toN" } else { $fromN }

        foreach ($h in $hitList) {
            $effE = $h.entry
            if ($null -ne $effEntries) {
                $bestCand = $null
                $bestGap = 0.08
                foreach ($ve in $effEntries) {
                    if ($null -eq $ve) { continue }
                    $vDir = if ($ve.PSObject.Properties["dir"] -and $ve.dir) { ([string]$ve.dir).Trim().ToLowerInvariant() } else { "" }
                    if ($h.dir -and $vDir -and $h.dir -ne $vDir) { continue }
                    $g = [math]::Abs([double]$ve.km - $h.km)
                    if ($g -lt $bestGap) {
                        $bestGap = $g
                        $bestCand = $ve
                    }
                }
                if ($null -ne $bestCand) { $effE = $bestCand }
            }

            $outKm  = [math]::Round([double]$effE.km, 3)
            $outDir = if ($effE.PSObject.Properties["dir"] -and $effE.dir) { [string]$effE.dir } else { "" }
            $uniqKey = "$candSegId|$outDir|$($outKm.ToString('0.000', [System.Globalization.CultureInfo]::InvariantCulture))"
            if (-not $seenKeys.Add($uniqKey)) { continue }

            $outTag   = if ($effE.PSObject.Properties["tag"] -and $effE.tag) { [string]$effE.tag } else { "" }
            $outKind  = if ($effE.PSObject.Properties["kind"] -and $effE.kind) { [string]$effE.kind } else { "marker" }
            $outLbl   = if ($effE.PSObject.Properties["label"] -and $effE.label) { [string]$effE.label } else { "" }
            $outDet   = if ($effE.PSObject.Properties["detail"] -and $effE.detail) { [string]$effE.detail } else { "" }
            $outVmax  = if ($effE.PSObject.Properties["vmax"] -and $null -ne $effE.vmax) { [int][math]::Round([double]$effE.vmax) } else { 0 }
            $outZs3   = ($null -ne $effE.PSObject.Properties["isZs3"] -and [bool]$effE.isZs3)
            $outGnt   = ($null -ne $effE.PSObject.Properties["isGnt"] -and [bool]$effE.isGnt)
            $outGntReg = if ($null -ne $effE.PSObject.Properties["gntRegVmax"] -and $null -ne $effE.gntRegVmax) { [int][math]::Round([double]$effE.gntRegVmax) } else { 0 }
            $outKey   = if ($effE.PSObject.Properties["entryKey"] -and $effE.entryKey) { [string]$effE.entryKey } else { "" }
            $outLat   = if ($effE.PSObject.Properties["lat"] -and $null -ne $effE.lat) { [double]$effE.lat } else { 0.0 }
            $outLon   = if ($effE.PSObject.Properties["lon"] -and $null -ne $effE.lon) { [double]$effE.lon } else { 0.0 }
            $outOLat  = if ($effE.PSObject.Properties["ormLat"] -and $null -ne $effE.ormLat) { [double]$effE.ormLat } else { $outLat }
            $outOLon  = if ($effE.PSObject.Properties["ormLon"] -and $null -ne $effE.ormLon) { [double]$effE.ormLon } else { $outLon }
            $outDel   = ($null -ne $effE.PSObject.Properties["manualDeleted"] -and [bool]$effE.manualDeleted) -or ($null -ne $effE.PSObject.Properties["hiddenInTsw"] -and [bool]$effE.hiddenInTsw)

            $matches.Add([PSCustomObject]@{
                segmentId   = $candSegId
                dlcId       = $candDlc
                segLabel    = $segLabel
                isCurrent   = ($candSegId -eq $qSeg)
                km          = $outKm
                dir         = $outDir
                kind        = $outKind
                tag         = $outTag
                label       = $outLbl
                detail      = $outDet
                vmax        = $outVmax
                isZs3       = $outZs3
                isGnt       = $outGnt
                gntRegVmax  = $outGntReg
                lat         = $outLat
                lon         = $outLon
                ormLat      = $outOLat
                ormLon      = $outOLon
                entryKey    = $outKey
                hidden      = $outDel
                matchReason = $h.reason
            })
        }
    }

    $sorted = @($matches | Sort-Object @{ Expression = { if ($_.isCurrent) { 0 } else { 1 } } }, dlcId, segmentId, km)
    return [ordered]@{
        ok         = $true
        count      = $sorted.Count
        scope      = $scope
        sigIdToken = $sigIdToken
        matches    = $sorted
    }
}

function Handle-TswEditorRequest($req, $res, [string]$path) {
            if ($path -eq "/api/tsw/editor/delete-segment" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $rawSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [string]$body.segmentId } else { "" }
                    $segId = [XeneonHud.TswGeoMapper]::SanitizeRouteId($rawSeg)
                    if ([string]::IsNullOrWhiteSpace($segId)) { throw "Fehlende segmentId" }

                    $deletedSegFile = $false
                    $segPath = Join-Path $script:SegmentsDir ($segId + ".json")
                    if (Test-Path -LiteralPath $segPath) {
                        Remove-Item -LiteralPath $segPath -Force -ErrorAction Stop
                        $deletedSegFile = $true
                    }

                    $deletedGpsFiles = 0
                    $removedPending = $false
                    foreach ($gDir in @($script:GpsTracksDir, $script:PendingGpsTracksDir)) {
                        if (-not $gDir -or -not (Test-Path -LiteralPath $gDir)) { continue }
                        foreach ($gf in @(Get-ChildItem -Path $gDir -Filter ("*__" + $segId + ".gps.json*") -File -ErrorAction SilentlyContinue)) {
                            Remove-Item -LiteralPath $gf.FullName -Force -ErrorAction SilentlyContinue
                            $deletedGpsFiles++
                            if ($gDir -eq $script:PendingGpsTracksDir) { $removedPending = $true }
                        }
                    }
                    if ($removedPending) { Invalidate-PendingCalibCache }

                    $updatedNetworks = 0
                    $removedLines = 0
                    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                    foreach ($nf in (Get-NetworkConfigFiles)) {
                        $no = Read-Utf8JsonObject $nf.FullName
                        if ($null -eq $no) { continue }
                        $changedNet = $false

                        $segsOut = New-Object System.Collections.Generic.List[string]
                        foreach ($s in @($no.segments)) {
                            $sidStr = if ($s -is [string]) { [string]$s } elseif ($s -and $s.segmentId) { [string]$s.segmentId } elseif ($s -and $s.id) { [string]$s.id } else { "" }
                            if ($sidStr -eq $segId) {
                                $changedNet = $true
                            } elseif ($sidStr) {
                                $segsOut.Add($sidStr)
                            }
                        }

                        $linesOut = New-Object System.Collections.Generic.List[object]
                        foreach ($ln in @($no.lines)) {
                            if ($null -eq $ln) { continue }
                            $refsSeg = $false
                            foreach ($sp in @($ln.segments)) {
                                $spId = if ($sp -is [string]) { [string]$sp } elseif ($sp -and $sp.segmentId) { [string]$sp.segmentId } elseif ($sp -and $sp.id) { [string]$sp.id } else { "" }
                                if ($spId -eq $segId) { $refsSeg = $true; break }
                            }
                            if ($refsSeg) {
                                $changedNet = $true
                                $removedLines++
                            } else {
                                $linesOut.Add($ln)
                            }
                        }

                        if ($changedNet) {
                            $updatedNetworks++
                            if ($segsOut.Count -eq 0 -and $linesOut.Count -eq 0 -and [string]$no.group -eq "PAK") {
                                Remove-Item -LiteralPath $nf.FullName -Force -ErrorAction SilentlyContinue
                            } else {
                                $nodesOut = New-Object System.Collections.Generic.List[object]
                                foreach ($nd in @($no.nodes)) { if ($null -ne $nd) { $nodesOut.Add($nd) } }
                                $newNet = [ordered]@{
                                    schemaVersion = if ($null -ne $no.schemaVersion) { [int]$no.schemaVersion } else { 1 }
                                    dlcId         = [string]$no.dlcId
                                    serviceKey    = [string]$no.serviceKey
                                    group         = [string]$no.group
                                    folder        = [string]$no.folder
                                    folderLabel   = [string]$no.folderLabel
                                    nodes         = $nodesOut.ToArray()
                                    segments      = $segsOut.ToArray()
                                    lines         = $linesOut.ToArray()
                                }
                                $netJson = $newNet | ConvertTo-Json -Depth 7
                                $netTmp = $nf.FullName + ".tmp." + [Guid]::NewGuid().ToString("N").Substring(0, 6)
                                [System.IO.File]::WriteAllText($netTmp, $netJson, $utf8NoBom)
                                [System.IO.File]::Copy($netTmp, $nf.FullName, $true)
                                try { [System.IO.File]::Delete($netTmp) } catch {}
                            }
                        }
                    }

                    $script:SegObjCache = $null
                    if ($null -ne $script:PakAutoBuildBySig) { $script:PakAutoBuildBySig.Clear() }
                    $script:RoutesVersion++

                    Send-Json $res ([ordered]@{
                        ok                 = $true
                        segmentId          = $segId
                        deletedSegmentFile = $deletedSegFile
                        deletedGpsFiles    = $deletedGpsFiles
                        updatedNetworks    = $updatedNetworks
                        removedLines       = $removedLines
                        routesVersion      = $script:RoutesVersion
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/editor/live" -and $req.Method -eq "GET") {
                try {
                    $snap = $script:TswBridge.GetSnapshot()
                    $reqRid = if ($req.Query.ContainsKey("routeId")) { [string]$req.Query["routeId"] } else { "" }
                    $projKm = $null; $projSegId = ""; $projDistM = -1.0
                    if (-not [string]::IsNullOrWhiteSpace($reqRid) -and [math]::Abs($snap.lat) -gt 1.0 -and [math]::Abs($snap.lon) -gt 1.0) {
                        $targetR = Get-CustomTswRouteById $reqRid
                        if ($null -ne $targetR -and $null -ne $targetR.entries) {
                            $bestD = 1e9; $bestKm = 0.0; $bestSeg = ""
                            $ents = @($targetR.entries)
                            for ($i = 0; $i -lt $ents.Count; $i++) {
                                $e = $ents[$i]
                                if ($null -eq $e.lat -or [math]::Abs([double]$e.lat) -le 1.0) { continue }
                                $d = [XeneonHud.TswGeoMapper]::HaversineM($snap.lat, $snap.lon, [double]$e.lat, [double]$e.lon)
                                if ($d -lt $bestD) {
                                    $bestD = $d
                                    $bestKm = [double]$e.km
                                    $bestSeg = if ($e.segmentId) { [string]$e.segmentId } else { "" }
                                }
                            }
                            if ($bestD -lt 5000.0) {
                                $projKm = [math]::Round($bestKm, 3)
                                $projSegId = $bestSeg
                                $projDistM = [math]::Round($bestD, 1)
                            }
                        }
                    }
                    Send-Json $res ([ordered]@{
                        ok            = $true
                        routesVersion = $script:RoutesVersion
                        apiConnected  = [bool]$snap.apiConnected
                        inCab         = [bool]$snap.inCab
                        lat           = [math]::Round([double]$snap.lat, 6)
                        lon           = [math]::Round([double]$snap.lon, 6)
                        heading       = [math]::Round([double]$snap.heading, 1)
                        speedKmh      = [math]::Round([double]$snap.speedKmh, 1)
                        routeName     = [string]$snap.routeName
                        serviceName   = [string]$snap.serviceName
                        hudContext    = $script:LastHudLiveCtx
                        projKm        = $projKm
                        projSegId     = $projSegId
                        projDistM     = $projDistM
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/editor/compare" -and $req.Method -eq "GET") {
                try {
                    $qFile = if ($req.Query.ContainsKey("file")) { [System.IO.Path]::GetFileName([string]$req.Query["file"]) } else { "" }
                    $qDlc = if ($req.Query.ContainsKey("dlcId") -and -not [string]::IsNullOrWhiteSpace([string]$req.Query["dlcId"])) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$req.Query["dlcId"]) } else { "" }
                    $qSeg = if ($req.Query.ContainsKey("segmentId") -and -not [string]::IsNullOrWhiteSpace([string]$req.Query["segmentId"])) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$req.Query["segmentId"]) } else { "" }
                    $qRid = if ($req.Query.ContainsKey("routeId")) { [string]$req.Query["routeId"] } else { "" }

                    if ($qRid -and -not $qSeg -and -not $qFile) {
                        $routeObj = Get-CustomTswRouteById $qRid
                        if ($null -eq $routeObj) { throw "Strecke '$qRid' nicht gefunden." }
                        $effDlc = if ($routeObj.dlcId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$routeObj.dlcId) } elseif ($routeObj.serviceKey) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$routeObj.serviceKey) } else { [XeneonHud.TswGeoMapper]::SanitizeRouteId($qRid) }

                        $ormPolys = New-Object System.Collections.Generic.List[object]
                        $ormEnts = New-Object System.Collections.Generic.List[object]
                        $oldVars = New-Object System.Collections.Generic.List[object]
                        $oldAncs = New-Object System.Collections.Generic.List[object]
                        $oldTsw = New-Object System.Collections.Generic.List[object]
                        $oldPrn = New-Object System.Collections.Generic.List[object]
                        $oldMan = New-Object System.Collections.Generic.List[object]
                        $newVars = New-Object System.Collections.Generic.List[object]
                        $newAncs = New-Object System.Collections.Generic.List[object]
                        $newTsw = New-Object System.Collections.Generic.List[object]
                        $newPrn = New-Object System.Collections.Generic.List[object]
                        $newDsc = New-Object System.Collections.Generic.List[object]
                        $segIdList = New-Object System.Collections.Generic.List[string]
                        $maxShift = 0.0

                        if ($routeObj.segmentSpans -and @($routeObj.segmentSpans).Count -gt 0) {
                            $seenSegs = New-Object 'System.Collections.Generic.HashSet[string]'
                            foreach ($sp in @($routeObj.segmentSpans)) {
                                $sid = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$sp.segmentId)
                                if (-not $sid -or -not $seenSegs.Add($sid)) { continue }
                                $segIdList.Add($sid)

                                $rawOrm = Get-RawOrmSegmentCompareData $sid
                                if ($rawOrm.polyline -and $rawOrm.polyline.Count -gt 0) { $ormPolys.Add($rawOrm.polyline) }
                                foreach ($oe in $rawOrm.entries) { $ormEnts.Add($oe) }

                                $oldPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $effDlc, $sid)
                                if ($oldPath -and (Test-Path -LiteralPath $oldPath)) {
                                    $oDto = Convert-StoreToCompareDto ([XeneonHud.TswGeoMapper]::LoadStore($oldPath)) $sid
                                    if ($null -ne $oDto) {
                                        foreach ($v in $oDto.trackVariants) { $oldVars.Add($v) }
                                        foreach ($a in $oDto.signalAnchors) { $oldAncs.Add($a) }
                                        foreach ($t in $oDto.tswOnlyEntries) { $oldTsw.Add($t) }
                                        foreach ($p in $oDto.prunedEntries) { $oldPrn.Add($p) }
                                        foreach ($m in $oDto.manualEdits) { $oldMan.Add($m) }
                                    }
                                }

                                $pKey = [XeneonHud.TswGeoMapper]::GetCalibrationKey($effDlc, $sid)
                                $newPath = Join-Path $script:PendingGpsTracksDir ($pKey + ".gps.json.gz")
                                if (Test-Path -LiteralPath $newPath) {
                                    $nDto = Convert-StoreToCompareDto ([XeneonHud.TswGeoMapper]::LoadStore($newPath)) $sid
                                    if ($null -ne $nDto) {
                                        foreach ($v in $nDto.trackVariants) { $newVars.Add($v) }
                                        foreach ($a in $nDto.signalAnchors) {
                                            $newAncs.Add($a)
                                            if ([double]$a.shiftM -gt $maxShift) { $maxShift = [double]$a.shiftM }
                                        }
                                        foreach ($t in $nDto.tswOnlyEntries) { $newTsw.Add($t) }
                                        foreach ($p in $nDto.prunedEntries) { $newPrn.Add($p) }
                                        foreach ($d in $nDto.discoveredSegments) { $newDsc.Add($d) }
                                    }
                                }
                            }
                        } else {
                            $polyLegacy = New-Object System.Collections.Generic.List[object]
                            foreach ($re in @($routeObj.entries)) {
                                if ($null -eq $re) { continue }
                                $rLat = if ($null -ne $re.ormLat -and [math]::Abs([double]$re.ormLat) -gt 1.0) { [double]$re.ormLat } elseif ($null -ne $re.lat) { [double]$re.lat } else { 0.0 }
                                $rLon = if ($null -ne $re.ormLon -and [math]::Abs([double]$re.ormLon) -gt 1.0) { [double]$re.ormLon } elseif ($null -ne $re.lon) { [double]$re.lon } else { 0.0 }
                                if ([math]::Abs($rLat) -le 1.0 -or [math]::Abs($rLon) -le 1.0) { continue }
                                $polyLegacy.Add(@([math]::Round([double]$re.km, 3), [math]::Round($rLat, 6), [math]::Round($rLon, 6)))
                                $ormEnts.Add([ordered]@{
                                    km = [math]::Round([double]$re.km, 3); lat = [math]::Round($rLat, 6); lon = [math]::Round($rLon, 6)
                                    kind = [string]$re.kind; tag = [string]$re.tag; label = [string]$re.label
                                    detail = [string]$re.detail; dir = [string]$re.dir; vmax = if ($null -ne $re.vmax) { [math]::Round([double]$re.vmax, 0) } else { 0 }
                                    ref = [string]$re.ref; ds100 = [string]$re.ds100; segmentId = ""
                                })
                            }
                            if ($polyLegacy.Count -gt 0) { $ormPolys.Add($polyLegacy.ToArray()) }
                            $fp = [XeneonHud.TswGeoMapper]::ResolveExistingTrackFilePath($script:GpsTracksDir, $qRid)
                            if ($fp -and (Test-Path -LiteralPath $fp)) {
                                $oDto = Convert-StoreToCompareDto ([XeneonHud.TswGeoMapper]::LoadStore($fp)) ""
                                if ($null -ne $oDto) {
                                    foreach ($v in $oDto.trackVariants) { $oldVars.Add($v) }
                                    foreach ($a in $oDto.signalAnchors) { $oldAncs.Add($a) }
                                    foreach ($t in $oDto.tswOnlyEntries) { $oldTsw.Add($t) }
                                    foreach ($p in $oDto.prunedEntries) { $oldPrn.Add($p) }
                                    foreach ($m in $oDto.manualEdits) { $oldMan.Add($m) }
                                }
                            }
                        }

                        Send-Json $res ([ordered]@{
                            ok        = $true
                            mode      = "route"
                            routeId   = $qRid
                            routeName = [string]$routeObj.name
                            dlcId     = $effDlc
                            segments  = $segIdList.ToArray()
                            orm       = [ordered]@{ polylines = $ormPolys.ToArray(); entries = $ormEnts.ToArray() }
                            old       = [ordered]@{
                                trackVariants = $oldVars.ToArray(); signalAnchors = $oldAncs.ToArray()
                                tswOnlyEntries = $oldTsw.ToArray(); prunedEntries = $oldPrn.ToArray(); manualEdits = $oldMan.ToArray()
                            }
                            new       = [ordered]@{
                                trackVariants = $newVars.ToArray(); signalAnchors = $newAncs.ToArray()
                                tswOnlyEntries = $newTsw.ToArray(); prunedEntries = $newPrn.ToArray(); discoveredSegments = $newDsc.ToArray()
                            }
                            summary   = [ordered]@{
                                oldVariants   = $oldVars.Count; newVariants = $newVars.Count
                                oldAnchors    = $oldAncs.Count; newAnchors  = $newAncs.Count
                                newTswOnly    = $newTsw.Count;  newPruned   = $newPrn.Count
                                newDiscovered = $newDsc.Count;  manualEdits = $oldMan.Count
                                maxShiftM     = [math]::Round($maxShift, 1)
                            }
                        })
                        return $true
                    }

                    $pendingPath = ""
                    $newStore = $null
                    if ($qFile) {
                        $pendingPath = Join-Path $script:PendingGpsTracksDir $qFile
                        if (Test-Path -LiteralPath $pendingPath) {
                            $newStore = [XeneonHud.TswGeoMapper]::LoadStore($pendingPath)
                            if (-not $qDlc -and $newStore.dlcId) { $qDlc = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$newStore.dlcId) }
                            if (-not $qSeg -and $newStore.segmentId) { $qSeg = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$newStore.segmentId) }
                        }
                    }
                    if ([string]::IsNullOrWhiteSpace($qSeg)) { throw "Fehlende segmentId oder gültige Pending-Datei" }
                    if ([string]::IsNullOrWhiteSpace($qDlc)) {
                        if (Test-Path -LiteralPath $script:GpsTracksDir) {
                            $hitGps = Get-ChildItem -Path $script:GpsTracksDir -Filter ("*__" + $qSeg + ".gps.json*") -File -ErrorAction SilentlyContinue | Select-Object -First 1
                            if ($null -ne $hitGps) {
                                $uIdx = $hitGps.Name.IndexOf("__")
                                if ($uIdx -gt 0) { $qDlc = [XeneonHud.TswGeoMapper]::SanitizeRouteId($hitGps.Name.Substring(0, $uIdx)) }
                            }
                        }
                        if ([string]::IsNullOrWhiteSpace($qDlc)) {
                            foreach ($nf in (Get-NetworkConfigFiles)) {
                                $no = Read-Utf8JsonObject $nf.FullName
                                if ($null -eq $no -or -not $no.dlcId) { continue }
                                foreach ($sRef in @($no.segments)) {
                                    $sid = if ($sRef -is [string]) { [string]$sRef } elseif ($sRef.segmentId) { [string]$sRef.segmentId } elseif ($sRef.id) { [string]$sRef.id } else { "" }
                                    if ($sid -eq $qSeg) { $qDlc = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$no.dlcId); break }
                                }
                                if (-not [string]::IsNullOrWhiteSpace($qDlc)) { break }
                            }
                        }
                        if ([string]::IsNullOrWhiteSpace($qDlc)) { $qDlc = "default" }
                    }

                    if (-not $pendingPath) {
                        $pKey = [XeneonHud.TswGeoMapper]::GetCalibrationKey($qDlc, $qSeg)
                        $candP = Join-Path $script:PendingGpsTracksDir ($pKey + ".gps.json.gz")
                        if (Test-Path -LiteralPath $candP) {
                            $pendingPath = $candP
                            $qFile = [System.IO.Path]::GetFileName($candP)
                            $newStore = [XeneonHud.TswGeoMapper]::LoadStore($candP)
                        }
                    }

                    $rawOrm = Get-RawOrmSegmentCompareData $qSeg
                    $matchedRoute = $null
                    if ($null -ne $newStore -and -not [string]::IsNullOrWhiteSpace([string]$newStore.routeId)) {
                        $matchedRoute = Get-CustomTswRouteById ([string]$newStore.routeId)
                    }

                    $ormPolysOut = if ($rawOrm.polyline -and $rawOrm.polyline.Count -gt 0) { ,@($rawOrm.polyline) } else { @() }
                    $ormEntriesOut = $rawOrm.entries
                    $oldDto = $null

                    $segFileObj = Load-GlobalSegmentObject $qSeg
                    if ($null -eq $segFileObj -and $null -ne $matchedRoute) {
                        $rOrmPolys = New-Object System.Collections.Generic.List[object]
                        $rOrmEnts  = New-Object System.Collections.Generic.List[object]
                        $rOldVars  = New-Object System.Collections.Generic.List[object]
                        $rOldAncs  = New-Object System.Collections.Generic.List[object]
                        $rOldTsw   = New-Object System.Collections.Generic.List[object]
                        $rOldPrn   = New-Object System.Collections.Generic.List[object]
                        $rOldMan   = New-Object System.Collections.Generic.List[object]
                        if ($matchedRoute.segmentSpans -and @($matchedRoute.segmentSpans).Count -gt 0) {
                            $seenSegs = New-Object 'System.Collections.Generic.HashSet[string]'
                            foreach ($sp in @($matchedRoute.segmentSpans)) {
                                $sid = [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$sp.segmentId)
                                if (-not $sid -or -not $seenSegs.Add($sid)) { continue }
                                $sOrm = Get-RawOrmSegmentCompareData $sid
                                if ($sOrm.polyline -and $sOrm.polyline.Count -gt 0) { $rOrmPolys.Add($sOrm.polyline) }
                                foreach ($oe in $sOrm.entries) { $rOrmEnts.Add($oe) }
                                $sOldPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $qDlc, $sid)
                                if ($sOldPath -and (Test-Path -LiteralPath $sOldPath)) {
                                    $soDto = Convert-StoreToCompareDto ([XeneonHud.TswGeoMapper]::LoadStore($sOldPath)) $sid
                                    if ($null -ne $soDto) {
                                        foreach ($v in $soDto.trackVariants) { $rOldVars.Add($v) }
                                        foreach ($a in $soDto.signalAnchors) { $rOldAncs.Add($a) }
                                        foreach ($t in $soDto.tswOnlyEntries) { $rOldTsw.Add($t) }
                                        foreach ($p in $soDto.prunedEntries) { $rOldPrn.Add($p) }
                                        foreach ($m in $soDto.manualEdits) { $rOldMan.Add($m) }
                                    }
                                }
                            }
                            $ormPolysOut = $rOrmPolys.ToArray()
                            $ormEntriesOut = $rOrmEnts.ToArray()
                            $oldDto = [ordered]@{
                                trackVariants  = $rOldVars.ToArray()
                                signalAnchors  = $rOldAncs.ToArray()
                                tswOnlyEntries = $rOldTsw.ToArray()
                                prunedEntries  = $rOldPrn.ToArray()
                                manualEdits    = $rOldMan.ToArray()
                            }
                        }
                    } else {
                        $oldPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $qDlc, $qSeg)
                        $oldStore = if ($oldPath -and (Test-Path -LiteralPath $oldPath)) { [XeneonHud.TswGeoMapper]::LoadStore($oldPath) } else { $null }
                        $oldDto = Convert-StoreToCompareDto $oldStore $qSeg
                    }

                    $candSegs = Get-CandidateSegmentsForCompare $qDlc $matchedRoute
                    $newDto = Convert-StoreToCompareDto $newStore $qSeg
                    $maxShift = 0.0
                    if ($null -ne $newDto -and $newDto.signalAnchors) {
                        foreach ($sa in $newDto.signalAnchors) {
                            if ([double]$sa.shiftM -gt $maxShift) { $maxShift = [double]$sa.shiftM }
                        }
                    }

                    Send-Json $res ([ordered]@{
                        ok                = $true
                        mode              = "segment"
                        dlcId             = $qDlc
                        segmentId         = $qSeg
                        isWholeDrive      = ($null -eq $segFileObj)
                        routeId           = if ($newStore) { [string]$newStore.routeId } else { "" }
                        routeName         = if ($matchedRoute) { [string]$matchedRoute.name } elseif ($newStore) { [string]$newStore.routeName } else { "" }
                        pendingFile       = $qFile
                        fromNode          = if ($rawOrm.fromNode) { $rawOrm.fromNode } elseif ($matchedRoute) { [string]$matchedRoute.name } else { "" }
                        toNode            = $rawOrm.toNode
                        lengthKm          = $rawOrm.lengthKm
                        hasOld            = ($null -ne $oldDto)
                        hasNew            = ($null -ne $newDto)
                        candidateSegments = $candSegs
                        orm               = [ordered]@{ polylines = $ormPolysOut; entries = $ormEntriesOut }
                        old               = $oldDto
                        new               = $newDto
                        summary           = [ordered]@{
                            oldVariants   = if ($oldDto) { $oldDto.trackVariants.Count } else { 0 }
                            newVariants   = if ($newDto) { $newDto.trackVariants.Count } else { 0 }
                            oldAnchors    = if ($oldDto) { $oldDto.signalAnchors.Count } else { 0 }
                            newAnchors    = if ($newDto) { $newDto.signalAnchors.Count } else { 0 }
                            newTswOnly    = if ($newDto) { $newDto.tswOnlyEntries.Count } else { 0 }
                            newPruned     = if ($newDto) { $newDto.prunedEntries.Count } else { 0 }
                            newDiscovered = if ($newDto) { $newDto.discoveredSegments.Count } else { 0 }
                            manualEdits   = if ($oldDto) { $oldDto.manualEdits.Count } else { 0 }
                            maxShiftM     = [math]::Round($maxShift, 1)
                        }
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/editor/route" -and $req.Method -eq "GET") {
                try {
                    $rId = if ($req.Query.ContainsKey("routeId")) { [string]$req.Query["routeId"] } else { "" }
                    if ([string]::IsNullOrWhiteSpace($rId)) { throw "Fehlende routeId" }
                    $routeObj = Get-CustomTswRouteById $rId
                    if ($null -eq $routeObj) { throw "Strecke '$rId' nicht gefunden." }

                    $editsOut = New-Object System.Collections.Generic.List[object]
                    $dlcId = if ($routeObj.dlcId) { [string]$routeObj.dlcId } elseif ($routeObj.serviceKey) { [string]$routeObj.serviceKey } else { [string]$routeObj.id }
                    if ($routeObj.segmentSpans -and @($routeObj.segmentSpans).Count -gt 0) {
                        $seenSegs = New-Object 'System.Collections.Generic.HashSet[string]'
                        foreach ($sp in @($routeObj.segmentSpans)) {
                            $sid = [string]$sp.segmentId
                            if (-not $sid -or -not $seenSegs.Add($sid)) { continue }
                            $spPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $dlcId, $sid)
                            foreach ($item in (Get-ManualEditsSummaryForStore $spPath $sid)) { $editsOut.Add($item) }
                        }
                    } else {
                        $fp = [XeneonHud.TswGeoMapper]::ResolveExistingTrackFilePath($script:GpsTracksDir, $rId)
                        foreach ($item in (Get-ManualEditsSummaryForStore $fp "")) { $editsOut.Add($item) }
                    }
                    Send-Json $res ([ordered]@{ ok = $true; routesVersion = $script:RoutesVersion; route = $routeObj; manualEdits = $editsOut.ToArray() })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/editor/segment" -and $req.Method -eq "GET") {
                try {
                    $segId = if ($req.Query.ContainsKey("segmentId")) { [string]$req.Query["segmentId"] } else { "" }
                    $reqDlc = if ($req.Query.ContainsKey("dlcId")) { [string]$req.Query["dlcId"] } else { "" }
                    $view = Build-SegmentEditorView $segId $reqDlc
                    Send-Json $res ([ordered]@{
                        ok            = $true
                        routesVersion = $script:RoutesVersion
                        segmentId     = $view.segmentId
                        dlcId         = $view.dlcId
                        fromNode      = $view.fromNode
                        toNode        = $view.toNode
                        lengthKm      = $view.lengthKm
                        availableDlcs = $view.availableDlcs
                        usedByRoutes  = $view.usedByRoutes
                        segment       = $view.segment
                        manualEdits   = $view.manualEdits
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/editor/element" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $mode = if ($null -ne $body -and $body.mode) { ([string]$body.mode).Trim().ToLowerInvariant() } else { "route" }
                    $op = if ($null -ne $body -and $null -ne $body.op) { ([string]$body.op).Trim().ToLowerInvariant() } else { "edit" }

                    if ($mode -eq "segment") {
                        $segId = if ($null -ne $body.segmentId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                        if ([string]::IsNullOrWhiteSpace($segId)) { throw "Fehlende segmentId" }
                        $segObj = Load-GlobalSegmentObject $segId
                        if ($null -eq $segObj) { throw "Segment '$segId' nicht gefunden." }
                        $dlcId = if ($null -ne $body.dlcId -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) {
                            [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId)
                        } elseif ($segObj.dlcId) {
                            [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$segObj.dlcId)
                        } else {
                            "default"
                        }

                        if ($op -eq "undo") {
                            $uEditId = if ($body.editId) { [string]$body.editId } else { "" }
                            if ([string]::IsNullOrWhiteSpace($uEditId)) { throw "Fehlende editId für Undo" }
                            $removedAny = $false
                            $spPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $dlcId, $segId)
                            if (Test-Path -LiteralPath $spPath) {
                                $rm = [XeneonHud.TswGeoMapper]::RemoveManualEdit($spPath, $uEditId)
                                if ([bool]$rm["removed"]) { $removedAny = $true }
                            }
                            if ($removedAny) { $script:RoutesVersion++ }
                            $view = Build-SegmentEditorView $segId $dlcId
                            Send-Json $res ([ordered]@{
                                ok            = $true
                                removed       = $removedAny
                                routesVersion = $script:RoutesVersion
                                segmentId     = $segId
                                dlcId         = $dlcId
                                segment       = $view.segment
                                manualEdits   = $view.manualEdits
                            })
                            return $true
                        }

                        $segLenKm = if ($null -ne $segObj.lengthKm) { [double]$segObj.lengthKm } else { 999.0 }
                        $toSegKmDirect = {
                            param([double]$rk)
                            if ($segLenKm -gt 0.0) { return [math]::Round([math]::Max(0.0, [math]::Min($segLenKm, $rk)), 3) }
                            return [math]::Round([math]::Max(0.0, $rk), 3)
                        }
                        $toSegDirDirect = {
                            param([string]$d)
                            $nd = if ($d) { $d.Trim().ToLowerInvariant() } else { "" }
                            if ($nd -ne "asc" -and $nd -ne "desc") { return "" }
                            return $nd
                        }
                        $me = Build-ManualEditObject $body $op $toSegKmDirect $toSegDirDirect
                        $storePath = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:GpsTracksDir, $dlcId, $segId)
                        $svRes = [XeneonHud.TswGeoMapper]::SaveManualEdit($storePath, "seg:" + $segId, $segId, $dlcId, $segId, $me)
                        $script:RoutesVersion++
                        $view = Build-SegmentEditorView $segId $dlcId
                        Send-Json $res ([ordered]@{
                            ok            = $true
                            editId        = [string]$svRes["editId"]
                            segmentId     = $segId
                            dlcId         = $dlcId
                            routesVersion = $script:RoutesVersion
                            segment       = $view.segment
                            manualEdits   = $view.manualEdits
                        })
                        return $true
                    }

                    $rId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeId)) { [string]$body.routeId } else { "" }
                    if ([string]::IsNullOrWhiteSpace($rId)) { throw "Fehlende routeId" }

                    $routeObj = Get-CustomTswRouteById $rId
                    if ($null -eq $routeObj) { throw "Strecke '$rId' nicht gefunden." }

                    $dlcId = if ($routeObj.dlcId) { [string]$routeObj.dlcId } elseif ($routeObj.serviceKey) { [string]$routeObj.serviceKey } else { [string]$routeObj.id }
                    $isSegmented = ($null -ne $routeObj.segmentSpans -and @($routeObj.segmentSpans).Count -gt 0)
                    $reqSegId = if ($null -ne $body.segmentId) { [string]$body.segmentId } else { "" }
                    $el = $body.element

                    if ($op -eq "undo") {
                        $uEditId = if ($body.editId) { [string]$body.editId } else { "" }
                        if ([string]::IsNullOrWhiteSpace($uEditId)) { throw "Fehlende editId für Undo" }
                        $removedAny = $false
                        if ($isSegmented) {
                            $seenS = New-Object 'System.Collections.Generic.HashSet[string]'
                            foreach ($sp in @($routeObj.segmentSpans)) {
                                $sid = [string]$sp.segmentId
                                if (-not $sid -or -not $seenS.Add($sid)) { continue }
                                if ($reqSegId -and $sid -ne $reqSegId) { continue }
                                $spPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $dlcId, $sid)
                                if (Test-Path -LiteralPath $spPath) {
                                    $rm = [XeneonHud.TswGeoMapper]::RemoveManualEdit($spPath, $uEditId)
                                    if ([bool]$rm["removed"]) { $removedAny = $true }
                                }
                            }
                        } else {
                            $fp = [XeneonHud.TswGeoMapper]::GetTrackFilePath($script:GpsTracksDir, $rId)
                            $rm = [XeneonHud.TswGeoMapper]::RemoveManualEdit($fp, $uEditId)
                            if ([bool]$rm["removed"]) { $removedAny = $true }
                        }
                        if ($removedAny) { $script:RoutesVersion++ }
                        $updR = Get-CustomTswRouteById $rId
                        Send-Json $res ([ordered]@{ ok = $true; removed = $removedAny; routesVersion = $script:RoutesVersion; route = $updR })
                        return $true
                    }

                    $routeKm = if ($null -ne $el -and $null -ne $el.km) { [double]$el.km } elseif ($null -ne $body.origKm) { [double]$body.origKm } else { 0.0 }
                    $targetSegId = ""
                    $targetSpan = $null
                    if ($isSegmented) {
                        $spans = @($routeObj.segmentSpans)
                        if ($reqSegId) {
                            $targetSpan = $spans | Where-Object { $_.segmentId -eq $reqSegId } | Select-Object -First 1
                        }
                        if ($null -eq $targetSpan) {
                            $bestGap = 1e9
                            foreach ($sp in $spans) {
                                if ($routeKm -ge [double]$sp.startKm -and $routeKm -le [double]$sp.endKm) { $targetSpan = $sp; break }
                                $g = if ($routeKm -lt [double]$sp.startKm) { [double]$sp.startKm - $routeKm } else { $routeKm - [double]$sp.endKm }
                                if ($g -lt $bestGap) { $bestGap = $g; $targetSpan = $sp }
                            }
                        }
                        if ($null -ne $targetSpan) { $targetSegId = [string]$targetSpan.segmentId }
                    }

                    $isSegDesc = ($null -ne $targetSpan -and $targetSpan.dir -eq "desc")
                    $toSegKm = {
                        param([double]$rk)
                        if ($null -eq $targetSpan) { return [math]::Round($rk, 3) }
                        $off = $rk - [double]$targetSpan.startKm
                        $lk = if ($isSegDesc) { [double]$targetSpan.lengthKm - $off } else { $off }
                        return [math]::Round([math]::Max(0.0, [math]::Min([double]$targetSpan.lengthKm, $lk)), 3)
                    }
                    $toSegDir = {
                        param([string]$d)
                        $nd = if ($d) { $d.Trim().ToLowerInvariant() } else { "" }
                        if ($nd -ne "asc" -and $nd -ne "desc") { return "" }
                        if ($isSegDesc) { if ($nd -eq "asc") { return "desc" } else { return "asc" } }
                        return $nd
                    }

                    $me = Build-ManualEditObject $body $op $toSegKm $toSegDir

                    $storePath = if ($targetSegId) {
                        [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:GpsTracksDir, $dlcId, $targetSegId)
                    } else {
                        [XeneonHud.TswGeoMapper]::GetTrackFilePath($script:GpsTracksDir, $rId)
                    }
                    $svRes = [XeneonHud.TswGeoMapper]::SaveManualEdit($storePath, $rId, [string]$routeObj.name, $dlcId, $targetSegId, $me)
                    $script:RoutesVersion++

                    $updR = Get-CustomTswRouteById $rId
                    Send-Json $res ([ordered]@{
                        ok            = $true
                        editId        = [string]$svRes["editId"]
                        segmentId     = $targetSegId
                        routesVersion = $script:RoutesVersion
                        route         = $updR
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/segments/find-signal" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fRes = Find-SignalAcrossSegments $body
                    Send-Json $res $fRes
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }
    return $false
}