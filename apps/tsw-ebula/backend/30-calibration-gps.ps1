# TSW Companion Backend Module 30: GPS Tracking, Calibration, Drafts & Network Stitching
function Invalidate-PendingCalibCache {
    $script:PendingCalibCache = $null
}

function Get-PendingCalibSummary {
    if ($null -ne $script:PendingCalibCache) {
        return $script:PendingCalibCache
    }
    $items = New-Object System.Collections.Generic.List[object]
    $totPts = 0; $totAnc = 0; $totSig = 0; $totSpd = 0; $totPruned = 0; $totDisc = 0
    if ($script:PendingGpsTracksDir -and (Test-Path -LiteralPath $script:PendingGpsTracksDir)) {
        $pFiles = Get-ChildItem -Path $script:PendingGpsTracksDir -Filter "*.gps.json.gz" -File -ErrorAction SilentlyContinue | Sort-Object Name
        foreach ($pf in $pFiles) {
            try {
                $st = [XeneonHud.TswGeoMapper]::LoadStore($pf.FullName)
                $ptsCnt = if ($st.mergedTrack) { $st.mergedTrack.Count } else { 0 }
                $varCnt = if ($st.trackVariants) { $st.trackVariants.Count } else { 0 }
                $ancCnt = if ($st.signalAnchors) { $st.signalAnchors.Count } else { 0 }
                $tswSig = 0; $tswSpd = 0
                if ($st.tswOnlyEntries) {
                    foreach ($te in $st.tswOnlyEntries) {
                        if ($te.kind -eq "speed") { $tswSpd++ } else { $tswSig++ }
                    }
                }
                $prnCnt = if ($st.prunedEntries) { $st.prunedEntries.Count } else { 0 }
                $dscCnt = if ($st.discoveredSegments) { $st.discoveredSegments.Count } else { 0 }
                $dirSet = New-Object System.Collections.Generic.List[string]
                if ($st.sessions) {
                    foreach ($sr in $st.sessions) {
                        $sd = ([string]$sr.direction).Trim().ToLowerInvariant()
                        if (($sd -eq "asc" -or $sd -eq "desc") -and -not $dirSet.Contains($sd)) { $dirSet.Add($sd) }
                    }
                }
                if ($st.signalAnchors) {
                    foreach ($sa in $st.signalAnchors) {
                        $ad = ([string]$sa.dir).Trim().ToLowerInvariant()
                        if (($ad -eq "asc" -or $ad -eq "desc") -and -not $dirSet.Contains($ad)) { $dirSet.Add($ad) }
                    }
                }
                $totPts += $ptsCnt
                $totAnc += $ancCnt
                $totSig += $tswSig
                $totSpd += $tswSpd
                $totPruned += $prnCnt
                $totDisc += $dscCnt
                $items.Add([ordered]@{
                    file        = $pf.Name
                    dlcId       = [string]$st.dlcId
                    segmentId   = [string]$st.segmentId
                    routeId     = [string]$st.routeId
                    routeName   = [string]$st.routeName
                    updatedAt   = [string]$st.updatedAt
                    trackPoints = $ptsCnt
                    variants    = $varCnt
                    anchors     = $ancCnt
                    tswSignals  = $tswSig
                    tswSpeeds   = $tswSpd
                    pruned      = $prnCnt
                    discovered  = $dscCnt
                    dirs        = $dirSet.ToArray()
                })
            } catch {}
        }
    }
    $summary = [ordered]@{
        totalFiles       = $items.Count
        totalTrackPoints = $totPts
        totalAnchors     = $totAnc
        totalTswSignals  = $totSig
        totalTswSpeeds   = $totSpd
        totalPruned      = $totPruned
        totalDiscovered  = $totDisc
        items            = $items.ToArray()
    }
    $script:PendingCalibCache = $summary
    return $summary
}

            function Invoke-GhostPruneOnEntries($gpsStore, $entryList, $obsList, [string]$targetDir, [double]$expMinKm, [double]$expMaxKm, [double]$sigTolKm, [double]$spdTolKm, [double]$maxLateralM = 12.0) {
                $specs = New-Object 'System.Collections.Generic.List[XeneonHud.PruneEntrySpec]'
                for ($pi = 0; $pi -lt $entryList.Count; $pi++) {
                    $pe = $entryList[$pi]
                    $sp = New-Object XeneonHud.PruneEntrySpec
                    $sp.index = $pi
                    $sp.kind = if ($pe.kind) { [string]$pe.kind } else { "" }
                    $sp.tag = if ($pe.tag) { [string]$pe.tag } else { "" }
                    $sp.label = if ($pe.label) { [string]$pe.label } else { "" }
                    $sp.dir = if ($pe.dir) { [string]$pe.dir } else { "" }
                    $sp.km = if ($null -ne $pe.km) { [double]$pe.km } else { 0.0 }
                    $sp.lat = if ($null -ne $pe.lat) { [double]$pe.lat } else { 0.0 }
                    $sp.lon = if ($null -ne $pe.lon) { [double]$pe.lon } else { 0.0 }
                    $sp.vmax = if ($null -ne $pe.vmax) { [double]$pe.vmax } else { 0.0 }
                    $sp.alreadyVerified = ([bool]$pe.verified -or ([string]$pe.detail -match 'TSW Kalibriert|\(TSW\)'))
                    $sp.currentlyHidden = [bool]$pe.hiddenInTsw
                    $specs.Add($sp)
                }

                $decs = [XeneonHud.TswGeoMapper]::EvaluateGhostPrune($gpsStore, $specs, $obsList, $targetDir, $expMinKm, $expMaxKm, $sigTolKm, $spdTolKm, 0.15, $null, $maxLateralM)
                $prunedSig = 0; $prunedSpd = 0; $restored = 0; $verCnt = 0
                foreach ($d in $decs) {
                    if (-not $d.eligible) { continue }
                    $targetE = $entryList[$d.index]
                    if ($d.hiddenInTsw) {
                        $targetE | Add-Member -NotePropertyName "hiddenInTsw" -NotePropertyValue $true -Force
                        $targetE | Add-Member -NotePropertyName "verified" -NotePropertyValue $false -Force
                        if ($targetE.kind -eq "speed") { $prunedSpd++ } else { $prunedSig++ }
                    } elseif ($d.matchedTsw -or $d.verified) {
                        $targetE | Add-Member -NotePropertyName "hiddenInTsw" -NotePropertyValue $false -Force
                        $targetE | Add-Member -NotePropertyName "verified" -NotePropertyValue $true -Force
                        $verCnt++
                        if ($d.reason -eq "restored_matched") { $restored++ }
                    }
                }
                return @{ prunedSignals = $prunedSig; prunedSpeeds = $prunedSpd; restored = $restored; verified = $verCnt; decisions = $decs }
            }

function Handle-TswCalibRequest($req, $res, [string]$path) {
            if ($path -eq "/api/tsw/gps/flush" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $ok = $false
                $errMsg = ""
                $resObj = [ordered]@{ ok = $false; appended = 0; totalRawPoints = 0; mergedPoints = 0; sessionCount = 0; anchorCount = 0; trackVariantCount = 0; gpsHz = 0.0 }
                try {
                    $rId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeId)) { [string]$body.routeId } else { "" }
                    $rName = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeName)) { [string]$body.routeName } else { $rId }
                    $dlcId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [string]$body.dlcId } else { $rId }
                    $segId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [string]$body.segmentId } else { "" }
                    $dir = if ($null -ne $body -and ([string]$body.direction).Trim().ToLowerInvariant() -eq "desc") { "desc" } else { "asc" }
                    $effDir = if ($null -ne $body -and $body.segDir) { (([string]$body.segDir).Trim().ToLowerInvariant()) } else { $dir }
                    if ($effDir -ne "asc" -and $effDir -ne "desc") { $effDir = $dir }
                    $loco = if ($null -ne $body -and $null -ne $body.loco) { [string]$body.loco } else { "" }
                    $svc = if ($null -ne $body -and $null -ne $body.service) { [string]$body.service } else { "" }
                    $sessId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.sessionId)) { [string]$body.sessionId } else { "" }
                    $hasSegKm = ($null -ne $body -and $null -ne $body.segKm)
                    $hasRefKm = ($null -ne $body -and $null -ne $body.refKm)
                    if (-not [string]::IsNullOrWhiteSpace($rId)) {
                        $script:LastHudLiveCtx["routeId"] = $rId
                        if ($hasRefKm) { $script:LastHudLiveCtx["effectiveKm"] = [double]$body.refKm }
                        if ($null -ne $body.displayKm) { $script:LastHudLiveCtx["displayKm"] = [double]$body.displayKm }
                        $script:LastHudLiveCtx["direction"] = $dir
                        $script:LastHudLiveCtx["segmentId"] = $segId
                        $script:LastHudLiveCtx["updatedMs"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    }
                    if (Test-IsPakRouteOrSegment $rId $segId) {
                        $rawSkip = $script:TswBridge.DrainGpsSamples($script:LastGpsDrainSeq)
                        $snapSkip = $script:TswBridge.GetSnapshot()
                        $maxSkipSeq = $script:LastGpsDrainSeq
                        foreach ($smp in $rawSkip) {
                            if ($smp.seq -gt $maxSkipSeq) { $maxSkipSeq = $smp.seq }
                        }
                        if ($maxSkipSeq -gt $script:LastGpsDrainSeq) { $script:LastGpsDrainSeq = $maxSkipSeq }
                        Send-Json $res ([ordered]@{
                            ok      = $true
                            skipped = $true
                            staged  = $false
                            reason  = "pak-route"
                            gpsHz   = $snapSkip.gpsHz
                        })
                        return $true
                    }
                    $refKm = if ($segId -and $hasSegKm) { [double]$body.segKm } elseif ($hasRefKm) { [double]$body.refKm } else { 0.0 }
                    $refOdoKm = if ($null -ne $body -and $null -ne $body.refOdoKm) { [double]$body.refOdoKm } else { 0.0 }
                    $dirSign = if ($effDir -eq "desc") { -1.0 } else { 1.0 }

                    $rawSamples = $script:TswBridge.DrainGpsSamples($script:LastGpsDrainSeq)
                    $snapNow = $script:TswBridge.GetSnapshot()
                    $maxSeq = $script:LastGpsDrainSeq
                    $pts = New-Object 'System.Collections.Generic.List[XeneonHud.GeoTrackPoint]'
                    foreach ($smp in $rawSamples) {
                        if ($smp.seq -gt $maxSeq) { $maxSeq = $smp.seq }
                        $pt = New-Object XeneonHud.GeoTrackPoint
                        $pt.tsMs = $smp.tsMs
                        $pt.lat = $smp.lat
                        $pt.lon = $smp.lon
                        $pt.hdg = $smp.heading
                        $pt.spd = $smp.speedKmh
                        $pt.odo = $smp.odometerKm
                        $pt.km = if ($hasRefKm -or $hasSegKm) { [math]::Round($refKm + $dirSign * ($smp.odometerKm - $refOdoKm), 3) } else { [math]::Round($smp.odometerKm, 3) }
                        $pt.dir = $effDir
                        $pts.Add($pt)
                    }
                    if ($maxSeq -gt $script:LastGpsDrainSeq) { $script:LastGpsDrainSeq = $maxSeq }

                    $gpsKeyId = if ($segId) { [XeneonHud.TswGeoMapper]::GetCalibrationKey($dlcId, $segId) } else { $rId }
                    if (-not [string]::IsNullOrWhiteSpace($gpsKeyId) -and $pts.Count -gt 0) {
                        $gpsPath = if ($segId) { [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $segId) } else { [XeneonHud.TswGeoMapper]::GetTrackFilePath($script:PendingGpsTracksDir, $rId) }
                        $sum = [XeneonHud.TswGeoMapper]::AppendSessionPoints($gpsPath, $rId, $rName, $dlcId, $segId, $sessId, $effDir, $loco, $svc, $pts)
                        Invalidate-PendingCalibCache
                        $resObj = [ordered]@{
                            ok                = $true
                            staged            = $true
                            routeId           = [string]$sum["routeId"]
                            dlcId             = $dlcId
                            segmentId         = $segId
                            sessionId         = [string]$sum["sessionId"]
                            appended          = [int]$sum["appended"]
                            splits            = [int]$sum["splits"]
                            totalRawPoints    = [int]$sum["totalRawPoints"]
                            mergedPoints      = [int]$sum["mergedPoints"]
                            sessionCount      = [int]$sum["sessionCount"]
                            coveredMinKm      = [double]$sum["coveredMinKm"]
                            coveredMaxKm      = [double]$sum["coveredMaxKm"]
                            anchorCount       = [int]$sum["anchorCount"]
                            trackVariantCount = [int]$sum["trackVariantCount"]
                            activeVariantId   = [string]$sum["activeVariantId"]
                            gpsHz             = $snapNow.gpsHz
                        }
                    } elseif (-not [string]::IsNullOrWhiteSpace($gpsKeyId)) {
                        $gpsPath = if ($segId) { [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $segId) } else { [XeneonHud.TswGeoMapper]::ResolveExistingTrackFilePath($script:PendingGpsTracksDir, $rId) }
                        $st = [XeneonHud.TswGeoMapper]::LoadStore($gpsPath)
                        $totRaw = 0
                        foreach ($sr in $st.sessions) { $totRaw += if ($sr.pointCount -gt 0) { $sr.pointCount } else { $sr.points.Count } }
                        $resObj = [ordered]@{
                            ok                = $true
                            staged            = $true
                            routeId           = $rId
                            dlcId             = $dlcId
                            segmentId         = $segId
                            sessionId         = $sessId
                            appended          = 0
                            splits            = 0
                            totalRawPoints    = $totRaw
                            mergedPoints      = $st.mergedTrack.Count
                            sessionCount      = $st.sessions.Count
                            anchorCount       = $st.signalAnchors.Count
                            trackVariantCount = if ($st.trackVariants) { $st.trackVariants.Count } else { 0 }
                            gpsHz             = $snapNow.gpsHz
                        }
                    } else {
                        $resObj["ok"] = $true
                        $resObj["gpsHz"] = $snapNow.gpsHz
                    }
                    $ok = $true
                } catch {
                    $errMsg = $_.Exception.Message
                    $resObj["error"] = $errMsg
                }
                Send-Json $res $resObj
                return $true
            }

            if ($path -eq "/api/tsw/calib/auto-commit" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $rId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeId)) { [string]$body.routeId } else { "" }
                    $dlcId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [string]$body.dlcId } else { $rId }
                    $segId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [string]$body.segmentId } else { "" }
                    if ([string]::IsNullOrWhiteSpace($rId) -and [string]::IsNullOrWhiteSpace($segId)) { throw "Fehlende routeId/segmentId" }

                    if (Test-IsPakRouteOrSegment $rId $segId) {
                        Send-Json $res ([ordered]@{
                            ok      = $true
                            skipped = $true
                            reason  = "pak-route"
                            pending = (Get-PendingCalibSummary)
                        })
                        return $true
                    }

                    $inDir = if ($null -ne $body.direction -and ([string]$body.direction).Trim().ToLowerInvariant() -eq "desc") { "desc" } else { "asc" }
                    $pruneAuto = if ($null -ne $body -and $null -ne $body.pruneUnmatchedSignals) { [bool]$body.pruneUnmatchedSignals } else { $true }
                    $maxLatM = if ($null -ne $body -and $null -ne $body.maxLateralM) { [double]$body.maxLateralM } else { 12.0 }
                    $expMinKm = if ($null -ne $body -and $null -ne $body.minKm) { [double]$body.minKm } else { [double]::NaN }
                    $expMaxKm = if ($null -ne $body -and $null -ne $body.maxKm) { [double]$body.maxKm } else { [double]::NaN }
                    $inStations = if ($null -ne $body.stations) { @($body.stations) } else { @() }
                    $inSignals  = if ($null -ne $body.signals)  { @($body.signals) }  else { @() }
                    $inSpeeds   = if ($null -ne $body.speeds)   { @($body.speeds) }   else { @() }

                    $targetObj = if ($segId) { Load-GlobalSegmentObject $segId } else { $null }
                    if ($null -eq $targetObj -and -not [string]::IsNullOrWhiteSpace($rId)) {
                        $targetObj = Get-CustomTswRouteById $rId
                    }

                    $gpsPath = if ($segId) {
                        [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $segId)
                    } else {
                        [XeneonHud.TswGeoMapper]::GetTrackFilePath($script:PendingGpsTracksDir, $rId)
                    }
                    $routeTitle = if ($null -ne $targetObj -and $targetObj.name) { [string]$targetObj.name } else { $rId }
                    $entries = if ($null -ne $targetObj -and $null -ne $targetObj.entries) { @($targetObj.entries) } else { @() }

                    # Build anchors (12m lateral protection enforced in MergeAnchors)
                    $anchorList = New-Object 'System.Collections.Generic.List[XeneonHud.SignalAnchor]'
                    $tswOnlyList = New-Object 'System.Collections.Generic.List[XeneonHud.VerifiedTswEntry]'
                    $seenTswIds = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

                    foreach ($csig in $inSignals) {
                        $sLat = [double]$csig.lat; $sLon = [double]$csig.lon; $sKm = [math]::Round([double]$csig.km, 3)
                        if ([math]::Abs($sLat) -lt 1.0 -or [math]::Abs($sLon) -lt 1.0) { continue }
                        $sTag = [string]$csig.tag; $sLbl = [string]$csig.label; $sDet = [string]$csig.detail
                        if ([string]::IsNullOrWhiteSpace($sTag) -or [string]::IsNullOrWhiteSpace($sLbl)) { continue }
                        $sDir = if ($csig.dir) { ([string]$csig.dir).Trim().ToLowerInvariant() } else { $inDir }

                        $matchSig = $null
                        $bestGap = 0.22
                        foreach ($e in $entries) {
                            if ($e.kind -ne "marker") { continue }
                            if ($e.tag -notmatch '^(Esig|Asig|Zsig|Ls|Bk|Sbk)$') { continue }
                            $eDir = if ($e.dir) { ([string]$e.dir).Trim().ToLowerInvariant() } else { "" }
                            if ($eDir -and $sDir -and $eDir -ne $sDir) { continue }
                            $g = [math]::Abs([double]$e.km - $sKm)
                            if ($g -lt $bestGap) {
                                $eLat = if ($e.ormLat) { [double]$e.ormLat } else { [double]$e.lat }
                                $eLon = if ($e.ormLon) { [double]$e.ormLon } else { [double]$e.lon }
                                if ([math]::Abs($eLat) -gt 1.0 -and [XeneonHud.TswGeoMapper]::HaversineM($eLat, $eLon, $sLat, $sLon) -gt 180.0 -and $g -gt 0.08) { continue }
                                $bestGap = $g; $matchSig = $e
                            }
                        }

                        if ($null -ne $matchSig) {
                            $oLat = if ($matchSig.ormLat) { [double]$matchSig.ormLat } else { [double]$matchSig.lat }
                            $oLon = if ($matchSig.ormLon) { [double]$matchSig.ormLon } else { [double]$matchSig.lon }
                            if ([math]::Abs($oLat) -gt 1.0) {
                                $anc = New-Object XeneonHud.SignalAnchor
                                $anc.id = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "sig:{0}:{1:0.00}", $sDir, $sKm)
                                $anc.kind = "signal"; $anc.tag = $sTag; $anc.label = $sLbl
                                $anc.refCode = if ($csig.ref) { [string]$csig.ref } elseif ($matchSig.ref) { [string]$matchSig.ref } else { "" }
                                $anc.dir = $sDir; $anc.km = $sKm
                                $anc.ormLat = $oLat; $anc.ormLon = $oLon; $anc.tswLat = $sLat; $anc.tswLon = $sLon
                                $anc.samples = 1; $anc.source = "always-on"
                                $anchorList.Add($anc)
                            }
                        } else {
                            # TSW-only signal missing from ORM (e.g. historic Formsignal): stage in pending tswOnlyEntries!
                            $veId = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "tsw:sig:{0}:{1:0.00}", $sDir, $sKm)
                            if ($seenTswIds.Add($veId)) {
                                $ve = New-Object XeneonHud.VerifiedTswEntry
                                $ve.id = $veId
                                $ve.kind = "marker"; $ve.tag = $sTag; $ve.label = $sLbl
                                $ve.detail = if ($sDet) { $sDet } else { "TSW Live Signal" }
                                $ve.dir = $sDir; $ve.km = $sKm; $ve.lat = $sLat; $ve.lon = $sLon
                                $ve.refCode = if ($csig.ref) { [string]$csig.ref } else { "" }
                                $tswOnlyList.Add($ve)
                            }
                        }
                    }

                    foreach ($stItem in $inStations) {
                        $tLat = [double]$stItem.lat; $tLon = [double]$stItem.lon
                        $oLat = if ($stItem.origLat) { [double]$stItem.origLat } else { 0.0 }
                        $oLon = if ($stItem.origLon) { [double]$stItem.origLon } else { 0.0 }
                        if ([math]::Abs($oLat) -gt 1.0 -and [math]::Abs($tLat) -gt 1.0) {
                            $stAnc = New-Object XeneonHud.SignalAnchor
                            $stAnc.id = "st:" + ([string]$stItem.origLabel)
                            $stAnc.kind = "station"
                            $stAnc.tag = if ($stItem.isHp) { "Hp" } else { "Bf" }
                            $stAnc.label = [string]$stItem.origLabel
                            $stAnc.dir = $inDir
                            $stAnc.km = if ($null -ne $stItem.origKm) { [double]$stItem.origKm } else { 0.0 }
                            $stAnc.ormLat = $oLat; $stAnc.ormLon = $oLon; $stAnc.tswLat = $tLat; $stAnc.tswLon = $tLon
                            $stAnc.samples = 1; $stAnc.source = "always-on"
                            $anchorList.Add($stAnc)
                        }
                    }

                    foreach ($csp in $inSpeeds) {
                        $pLat = [double]$csp.lat; $pLon = [double]$csp.lon
                        $pVmax = [int][math]::Round([double]$csp.vmax)
                        if ([math]::Abs($pLat) -lt 1.0 -or [math]::Abs($pLon) -lt 1.0 -or $pVmax -lt 20 -or $pVmax -gt 160) { continue }
                        $pKm = [math]::Round([double]$csp.km, 3)
                        $pDir = if ($csp.dir) { ([string]$csp.dir).Trim().ToLowerInvariant() } else { $inDir }

                        $matchSp = $null
                        $bestSpGap = 0.26
                        foreach ($e in $entries) {
                            if ($e.kind -ne "speed") { continue }
                            $eDir = if ($e.dir) { ([string]$e.dir).Trim().ToLowerInvariant() } else { "" }
                            if ($eDir -and $pDir -and $eDir -ne $pDir) { continue }
                            $g = [math]::Abs([double]$e.km - $pKm)
                            if ($g -lt $bestSpGap) { $bestSpGap = $g; $matchSp = $e }
                        }
                        $differsFromOrm = ($null -eq $matchSp) -or ([math]::Abs([double]$matchSp.vmax - $pVmax) -ge 1.0) -or ($bestSpGap -ge 0.03)
                        if ($differsFromOrm) {
                            $veSpId = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "tsw:spd:{0}:{1:0.00}", $pDir, $pKm)
                            if ($seenTswIds.Add($veSpId)) {
                                $veSp = New-Object XeneonHud.VerifiedTswEntry
                                $veSp.id = $veSpId
                                $veSp.kind = "speed"; $veSp.tag = "Lf 7"
                                $veSp.label = "Vmax $pVmax km/h"
                                $veSp.detail = "Lf 7 $([char]0x00B7) Geschwindigkeitstafel (TSW)"
                                $veSp.dir = $pDir; $veSp.km = $pKm; $veSp.lat = $pLat; $veSp.lon = $pLon
                                $veSp.vmax = [double]$pVmax
                                $tswOnlyList.Add($veSp)
                            }
                        }
                    }

                    $ancRes = [XeneonHud.TswGeoMapper]::MergeAnchors($gpsPath, $rId, $routeTitle, $dlcId, $segId, $anchorList)
                    $gpsStore = [XeneonHud.TswGeoMapper]::LoadStore($gpsPath)

                    # Track-scoped auto-pruning (staged in pending store until user approves!)
                    $pruneRes = @{ prunedSignals = 0; prunedSpeeds = 0; restored = 0; verified = 0; decisions = @() }
                    $prunedRecs = New-Object 'System.Collections.Generic.List[XeneonHud.PrunedEntryRecord]'
                    if ($pruneAuto -and $entries.Count -gt 0) {
                        $obsPrune = New-Object 'System.Collections.Generic.List[XeneonHud.ObservedPruneItem]'
                        foreach ($csig in $inSignals) {
                            $oi = New-Object XeneonHud.ObservedPruneItem
                            $oi.kind = "signal"; $oi.tag = if ($csig.tag) { [string]$csig.tag } else { "" }
                            $oi.dir = if ($csig.dir) { ([string]$csig.dir).Trim().ToLowerInvariant() } else { $inDir }
                            $oi.km = [double]$csig.km; $oi.lat = [double]$csig.lat; $oi.lon = [double]$csig.lon
                            $obsPrune.Add($oi)
                        }
                        foreach ($csp in $inSpeeds) {
                            $oi = New-Object XeneonHud.ObservedPruneItem
                            $oi.kind = "speed"; $oi.tag = "Lf 7"
                            $oi.dir = if ($csp.dir) { ([string]$csp.dir).Trim().ToLowerInvariant() } else { $inDir }
                            $oi.km = [double]$csp.km; $oi.lat = [double]$csp.lat; $oi.lon = [double]$csp.lon; $oi.vmax = [double]$csp.vmax
                            $obsPrune.Add($oi)
                        }
                        $pruneRes = Invoke-GhostPruneOnEntries $gpsStore $entries $obsPrune $inDir $expMinKm $expMaxKm 0.25 0.30 $maxLatM
                        foreach ($d in $pruneRes.decisions) {
                            if (-not $d.eligible -or -not $d.inDrivenCoverage) { continue }
                            if ($d.reason -eq "outside_lateral_corridor" -or $d.reason -eq "no_tsw_evidence" -or $d.reason -eq "outside_coverage") { continue }
                            $pe = $entries[$d.index]
                            $oLat = if ($pe.ormLat) { [double]$pe.ormLat } else { [double]$pe.lat }
                            $oLon = if ($pe.ormLon) { [double]$pe.ormLon } else { [double]$pe.lon }
                            $pr = New-Object XeneonHud.PrunedEntryRecord
                            $pr.entryKey = [XeneonHud.TswGeoMapper]::BuildPruneEntryKey([string]$pe.kind, [string]$pe.tag, [string]$pe.dir, [double]$pe.km, $oLat, $oLon)
                            $pr.kind = [string]$pe.kind; $pr.tag = [string]$pe.tag
                            $pr.dir = if ($pe.dir) { [string]$pe.dir } else { "" }
                            $pr.km = [double]$pe.km; $pr.ormLat = $oLat; $pr.ormLon = $oLon
                            $pr.hiddenInTsw = [bool]$d.hiddenInTsw; $pr.verified = [bool]$d.verified
                            $prunedRecs.Add($pr)
                        }
                    }

                    $savePr = [XeneonHud.TswGeoMapper]::SavePrunedAndTswEntries($gpsPath, $rId, $routeTitle, $dlcId, $segId, $prunedRecs, $tswOnlyList)
                    Invalidate-PendingCalibCache

                    Send-Json $res ([ordered]@{
                        ok             = $true
                        staged         = $true
                        dlcId          = $dlcId
                        segmentId      = $segId
                        anchorCount    = [int]$ancRes["anchorCount"]
                        prunedSignals  = [int]$pruneRes.prunedSignals
                        prunedSpeeds   = [int]$pruneRes.prunedSpeeds
                        restored       = [int]$pruneRes.restored
                        verified       = [int]$pruneRes.verified
                        tswOnlyCount   = [int]$savePr["tswOnlyCount"]
                        prunedRecords  = [int]$savePr["prunedRecords"]
                        pending        = (Get-PendingCalibSummary)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/calib/pending" -and $req.Method -eq "GET") {
                Send-Json $res ([ordered]@{ ok = $true; pending = (Get-PendingCalibSummary) })
                return $true
            }

            if ($path -eq "/api/tsw/calib/pending/approve" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fDlc = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "" }
                    $fSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                    $fFile = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.file)) { [System.IO.Path]::GetFileName([string]$body.file) } else { "" }
                    $fTargetSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.targetSegmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.targetSegmentId) } else { "" }

                    $mOpts = New-Object XeneonHud.PendingMergeOptions
                    if ($null -ne $body) {
                        if ($null -ne $body.PSObject.Properties['includeTracks']) { $mOpts.includeTracks = [bool]$body.includeTracks }
                        if ($null -ne $body.PSObject.Properties['includeAnchors']) { $mOpts.includeAnchors = [bool]$body.includeAnchors }
                        if ($null -ne $body.PSObject.Properties['includeTswOnly']) { $mOpts.includeTswOnly = [bool]$body.includeTswOnly }
                        if ($null -ne $body.PSObject.Properties['includePruned']) { $mOpts.includePruned = [bool]$body.includePruned }
                        if ($null -ne $body.PSObject.Properties['includeDiscovered']) { $mOpts.includeDiscovered = [bool]$body.includeDiscovered }
                        if ($null -ne $body.PSObject.Properties['forceNewTrackVariant']) { $mOpts.forceNewTrackVariant = [bool]$body.forceNewTrackVariant }
                    }

                    $approved = 0
                    $resList = New-Object System.Collections.Generic.List[object]
                    if (Test-Path -LiteralPath $script:PendingGpsTracksDir) {
                        foreach ($pf in (Get-ChildItem -Path $script:PendingGpsTracksDir -Filter "*.gps.json.gz" -File -ErrorAction SilentlyContinue)) {
                            $st = [XeneonHud.TswGeoMapper]::LoadStore($pf.FullName)
                            $pDlc = if ($st.dlcId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$st.dlcId) } else { "" }
                            $pSeg = if ($st.segmentId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$st.segmentId) } else { "" }
                            if ($fFile -and $pf.Name -ne $fFile) { continue }
                            if ($fDlc -and $pDlc -ne $fDlc) { continue }
                            if ($fSeg -and $pSeg -ne $fSeg) { continue }

                            $effFinalSeg = if ($fTargetSeg) { $fTargetSeg } else { $pSeg }
                            if ($fTargetSeg -and $effFinalSeg -and $fFile) {
                                $ormNodes = Convert-OrmSegmentToMergedNodes $effFinalSeg
                                if ($ormNodes.Count -ge 2) {
                                    $null = [XeneonHud.TswGeoMapper]::RebaseStoreKmToSegment($pf.FullName, $effFinalSeg, $ormNodes)
                                }
                            }
                            $finalPath = if ($effFinalSeg) {
                                [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:GpsTracksDir, $(if ($pDlc) { $pDlc } else { "default" }), $effFinalSeg)
                            } else {
                                Join-Path $script:GpsTracksDir $pf.Name
                            }
                            $mr = [XeneonHud.TswGeoMapper]::MergePendingStoreIntoFinal($pf.FullName, $finalPath, $mOpts)
                            if ([bool]$mr["ok"]) {
                                $approved++
                                $resList.Add([ordered]@{
                                    file              = $pf.Name
                                    dlcId             = $pDlc
                                    segmentId         = $effFinalSeg
                                    pendingDeleted    = [bool]$mr["pendingDeleted"]
                                    forcedNewVariant  = [bool]$mr["forcedNewVariant"]
                                    createdVariantIds = $mr["createdVariantIds"]
                                })
                            }
                        }
                    }
                    if ($approved -gt 0) { $script:RoutesVersion++ }
                    Invalidate-PendingCalibCache
                    Send-Json $res ([ordered]@{
                        ok       = $true
                        approved = $approved
                        results  = $resList.ToArray()
                        pending  = (Get-PendingCalibSummary)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/calib/pending/remove-item" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fFile = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.file)) { [System.IO.Path]::GetFileName([string]$body.file) } else { "" }
                    $fDlc = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "" }
                    $fSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                    $cat = if ($null -ne $body -and $body.category) { [string]$body.category } else { "" }
                    $itemKey = if ($null -ne $body -and $body.itemKey) { [string]$body.itemKey } else { "" }
                    if ([string]::IsNullOrWhiteSpace($cat) -or [string]::IsNullOrWhiteSpace($itemKey)) {
                        throw "Fehlende category oder itemKey"
                    }
                    $targetPath = ""
                    if ($fFile) {
                        $targetPath = Join-Path $script:PendingGpsTracksDir $fFile
                    } elseif ($fDlc -and $fSeg) {
                        $cKey = [XeneonHud.TswGeoMapper]::GetCalibrationKey($fDlc, $fSeg)
                        $targetPath = Join-Path $script:PendingGpsTracksDir ($cKey + ".gps.json.gz")
                    }
                    if (-not $targetPath -or -not (Test-Path -LiteralPath $targetPath)) {
                        throw "Pending-Datei nicht gefunden."
                    }
                    $rr = [XeneonHud.TswGeoMapper]::RemovePendingItem($targetPath, $cat, $itemKey)
                    Invalidate-PendingCalibCache
                    Send-Json $res ([ordered]@{
                        ok          = [bool]$rr["ok"]
                        removed     = [int]$rr["removed"]
                        fileDeleted = [bool]$rr["fileDeleted"]
                        pending     = (Get-PendingCalibSummary)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/calib/reset-segment" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fDlc = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "" }
                    $fSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                    if ([string]::IsNullOrWhiteSpace($fDlc) -or [string]::IsNullOrWhiteSpace($fSeg)) {
                        throw "Fehlende dlcId oder segmentId"
                    }
                    $finalPath = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $fDlc, $fSeg)
                    $deleted = $false
                    $keptManual = 0
                    if ($finalPath -and (Test-Path -LiteralPath $finalPath)) {
                        $rr = [XeneonHud.TswGeoMapper]::ResetTswApiData($finalPath)
                        $deleted = [bool]$rr["deleted"]
                        $keptManual = [int]$rr["keptManualEdits"]
                        $script:RoutesVersion++
                    }
                    Send-Json $res ([ordered]@{
                        ok              = $true
                        deleted         = $deleted
                        keptManualEdits = $keptManual
                        routesVersion   = $script:RoutesVersion
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/calib/pending/split" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fFile = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.file)) { [System.IO.Path]::GetFileName([string]$body.file) } else { "" }
                    if (-not $fFile) { throw "Fehlender Dateiname" }
                    $srcPath = Join-Path $script:PendingGpsTracksDir $fFile
                    if (-not (Test-Path -LiteralPath $srcPath)) { throw "Pending-Datei '$fFile' nicht gefunden." }

                    $srcStore = [XeneonHud.TswGeoMapper]::LoadStore($srcPath)
                    $dlcId = if ($srcStore.dlcId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$srcStore.dlcId) } else { "default" }
                    $baseSeg = if ($srcStore.segmentId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$srcStore.segmentId) } else { "ride" }

                    $cutLat = if ($null -ne $body.cutLat) { [double]$body.cutLat } else { 0.0 }
                    $cutLon = if ($null -ne $body.cutLon) { [double]$body.cutLon } else { 0.0 }
                    $cutKm  = if ($null -ne $body.cutKm)  { [double]$body.cutKm }  else { 0.0 }

                    $tSegA = if ($body.targetSegA) { [string]$body.targetSegA } else { "__keep__" }
                    $tSegB = if ($body.targetSegB) { [string]$body.targetSegB } else { "__keep__" }
                    $cNameA = if ($body.customNameA) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.customNameA) } else { "" }
                    $cNameB = if ($body.customNameB) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.customNameB) } else { "" }

                    $stampSuffix = [DateTime]::UtcNow.ToString("HHmmss", [System.Globalization.CultureInfo]::InvariantCulture)
                    $segIdA = if ($tSegA -and $tSegA -ne "__keep__" -and $tSegA -ne "__custom__") {
                        [XeneonHud.TswGeoMapper]::SanitizeRouteId($tSegA)
                    } elseif ($cNameA) {
                        $cNameA
                    } else {
                        ($baseSeg -replace '-rest$', '') + "-a-" + $stampSuffix
                    }
                    $segIdB = if ($tSegB -and $tSegB -ne "__keep__" -and $tSegB -ne "__custom__") {
                        [XeneonHud.TswGeoMapper]::SanitizeRouteId($tSegB)
                    } elseif ($cNameB) {
                        $cNameB
                    } else {
                        ($baseSeg -replace '-rest$', '') + "-b-" + $stampSuffix
                    }
                    if ($segIdA -eq $segIdB) { $segIdB = $segIdB + "-2" }

                    $outPathA = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $segIdA)
                    $outPathB = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $segIdB)

                    $sr = [XeneonHud.TswGeoMapper]::SplitPendingStore($srcPath, $cutLat, $cutLon, $cutKm, $outPathA, $segIdA, $outPathB, $segIdB, $true)
                    if (-not [bool]$sr["ok"]) { throw "Schnitt fehlgeschlagen." }

                    if ([bool]$sr["wroteA"] -and (Test-Path -LiteralPath $outPathA)) {
                        $ormA = Convert-OrmSegmentToMergedNodes $segIdA
                        if ($ormA.Count -ge 2) {
                            $null = [XeneonHud.TswGeoMapper]::RebaseStoreKmToSegment($outPathA, $segIdA, $ormA)
                        }
                    }
                    if ([bool]$sr["wroteB"] -and (Test-Path -LiteralPath $outPathB)) {
                        $ormB = Convert-OrmSegmentToMergedNodes $segIdB
                        if ($ormB.Count -ge 2) {
                            $null = [XeneonHud.TswGeoMapper]::RebaseStoreKmToSegment($outPathB, $segIdB, $ormB)
                        }
                    }

                    Invalidate-PendingCalibCache
                    Send-Json $res ([ordered]@{
                        ok       = $true
                        cutKm    = $sr["cutKm"]
                        fileA    = [string]$sr["fileA"]
                        fileB    = [string]$sr["fileB"]
                        segIdA   = $segIdA
                        segIdB   = $segIdB
                        pointsA  = [int]$sr["pointsA"]
                        pointsB  = [int]$sr["pointsB"]
                        anchorsA = [int]$sr["anchorsA"]
                        anchorsB = [int]$sr["anchorsB"]
                        pending  = (Get-PendingCalibSummary)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/calib/pending/assign-segment" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fFile = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.file)) { [System.IO.Path]::GetFileName([string]$body.file) } else { "" }
                    $targetSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.targetSegmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.targetSegmentId) } else { "" }
                    if (-not $fFile -or -not $targetSeg) { throw "Fehlende Datei oder targetSegmentId" }
                    $srcPath = Join-Path $script:PendingGpsTracksDir $fFile
                    if (-not (Test-Path -LiteralPath $srcPath)) { throw "Pending-Datei '$fFile' nicht gefunden." }

                    $srcStore = [XeneonHud.TswGeoMapper]::LoadStore($srcPath)
                    $dlcId = if ($srcStore.dlcId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$srcStore.dlcId) } else { "default" }
                    $dstPath = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $targetSeg)
                    $ormNodes = Convert-OrmSegmentToMergedNodes $targetSeg
                    $null = [XeneonHud.TswGeoMapper]::RebaseStoreKmToSegment($srcPath, $targetSeg, $ormNodes)
                    if ($srcPath -ne $dstPath) {
                        if (Test-Path -LiteralPath $dstPath) {
                            $mOpts = New-Object XeneonHud.PendingMergeOptions
                            $null = [XeneonHud.TswGeoMapper]::MergePendingStoreIntoFinal($srcPath, $dstPath, $mOpts)
                        } else {
                            Move-Item -LiteralPath $srcPath -Destination $dstPath -Force
                        }
                    }
                    Invalidate-PendingCalibCache
                    Send-Json $res ([ordered]@{
                        ok        = $true
                        file      = [System.IO.Path]::GetFileName($dstPath)
                        segmentId = $targetSeg
                        pending   = (Get-PendingCalibSummary)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/calib/pending/discard" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $fDlc = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "" }
                    $fSeg = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                    $fFile = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.file)) { [string]$body.file } else { "" }
                    $discarded = 0
                    if (Test-Path -LiteralPath $script:PendingGpsTracksDir) {
                        foreach ($pf in (Get-ChildItem -Path $script:PendingGpsTracksDir -Filter "*.gps.json.gz" -File -ErrorAction SilentlyContinue)) {
                            $st = [XeneonHud.TswGeoMapper]::LoadStore($pf.FullName)
                            $pDlc = if ($st.dlcId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$st.dlcId) } else { "" }
                            $pSeg = if ($st.segmentId) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$st.segmentId) } else { "" }
                            if ($fFile -and $pf.Name -ne $fFile) { continue }
                            if ($fDlc -and $pDlc -ne $fDlc) { continue }
                            if ($fSeg -and $pSeg -ne $fSeg) { continue }
                            Remove-Item -LiteralPath $pf.FullName -Force -ErrorAction SilentlyContinue
                            $discarded++
                        }
                    }
                    Invalidate-PendingCalibCache
                    Send-Json $res ([ordered]@{
                        ok        = $true
                        discarded = $discarded
                        pending   = (Get-PendingCalibSummary)
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/network/segments" -and $req.Method -eq "GET") {
                try {
                    if ($null -ne $script:NetworkSegmentsRespCache -and $script:NetworkSegmentsRespCacheVersion -eq $script:RoutesVersion) {
                        Send-Json $res $script:NetworkSegmentsRespCache
                        return $true
                    }
                    $segList = New-Object System.Collections.Generic.List[object]
                    if (Test-Path -LiteralPath $script:SegmentsDir) {
                        foreach ($sf in (Get-ChildItem -Path $script:SegmentsDir -Filter "*.json" -File -ErrorAction SilentlyContinue | Sort-Object Name)) {
                            $so = Read-Utf8JsonObject $sf.FullName
                            if ($null -ne $so) {
                                $segList.Add([ordered]@{
                                    segmentId  = if ($so.segmentId) { [string]$so.segmentId } else { $sf.BaseName }
                                    fromNode   = [string]$so.fromNode
                                    toNode     = [string]$so.toNode
                                    lengthKm   = [double]$so.lengthKm
                                    entryCount = if ($so.entries) { @($so.entries).Count } else { 0 }
                                })
                            }
                        }
                    }
                    $netList = New-Object System.Collections.Generic.List[object]
                    foreach ($nf in (Get-NetworkConfigFiles)) {
                        $no = Read-Utf8JsonObject $nf.FullName
                        if ($null -ne $no) { $netList.Add($no) }
                    }
                    $discList = New-Object System.Collections.Generic.List[object]
                    if (Test-Path -LiteralPath $script:GpsTracksDir) {
                        foreach ($gf in (Get-ChildItem -Path $script:GpsTracksDir -Filter "*.gps.json*" -File -ErrorAction SilentlyContinue)) {
                            $gst = [XeneonHud.TswGeoMapper]::LoadStore($gf.FullName)
                            if ($null -ne $gst -and $null -ne $gst.discoveredSegments) {
                                foreach ($ds in $gst.discoveredSegments) {
                                    $discList.Add([ordered]@{
                                        segmentId       = [string]$ds.segmentId
                                        dlcId           = [string]$gst.dlcId
                                        routeId         = [string]$gst.routeId
                                        fromNode        = [string]$ds.fromNode
                                        toNode          = [string]$ds.toNode
                                        lengthKm        = [double]$ds.lengthKm
                                        trackPointCount = if ($ds.trackPoints) { $ds.trackPoints.Count } else { 0 }
                                        entryCount      = if ($ds.entries) { $ds.entries.Count } else { 0 }
                                        updatedAt       = [string]$ds.updatedAt
                                    })
                                }
                            }
                        }
                    }
                    $payload = [ordered]@{ ok = $true; segments = $segList.ToArray(); networks = $netList.ToArray(); discoveredSegments = $discList.ToArray() }
                    $script:NetworkSegmentsRespCache = $payload
                    $script:NetworkSegmentsRespCacheVersion = $script:RoutesVersion
                    Send-Json $res $payload
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/network/stitch" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $dlcId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [string]$body.dlcId } else { "freeroam" }
                    $chain = if ($null -ne $body -and $null -ne $body.segments) { @($body.segments) } else { @() }
                    if ($chain.Count -eq 0) { throw "Keine Segmente für Stitch angegeben." }
                    $meta = @{
                        id          = if ($body.routeId) { [string]$body.routeId } else { "freeroam-" + $dlcId }
                        serviceKey  = $dlcId
                        group       = if ($body.group) { [string]$body.group } else { "" }
                        folder      = if ($body.folder) { [string]$body.folder } else { "" }
                        folderLabel = if ($body.folderLabel) { [string]$body.folderLabel } else { "" }
                        name        = if ($body.name) { [string]$body.name } else { "Freeroam Route" }
                        route       = if ($body.route) { [string]$body.route } else { "" }
                        trainNumber = if ($body.trainNumber) { [string]$body.trainNumber } else { "FREEROAM" }
                        br          = if ($body.br) { [string]$body.br } else { "PZB" }
                        vmax        = if ($null -ne $body.vmax) { [int]$body.vmax } else { 160 }
                    }
                    $stitched = Build-StitchedRouteFromChain $dlcId $chain $meta $body.networkMeta
                    if ($null -eq $stitched) { throw "Segment-Kette konnte nicht zusammengestellt werden." }
                    Send-Json $res ([ordered]@{ ok = $true; route = $stitched })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/segments/draft" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $rId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeId)) { [string]$body.routeId } else { "" }
                    $rName = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeName)) { [string]$body.routeName } else { "" }
                    $dlcId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "unknown" }
                    $parentSegId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                    if (Test-IsPakRouteOrSegment $rId $parentSegId) {
                        Send-Json $res ([ordered]@{
                            ok      = $true
                            skipped = $true
                            reason  = "pak-route"
                        })
                        return $true
                    }
                    $depNode = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.departureNode)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.departureNode) } else { "node" }
                    $depLabel = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.departureLabel)) { [string]$body.departureLabel } else { $depNode }
                    $retNode = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.returnNode)) { [string]$body.returnNode } else { "Ende (Auto-Segment)" }
                    $pts = if ($null -ne $body.points) { @($body.points) } else { @() }
                    if ($pts.Count -lt 2) { throw "Zu wenige GPS-Punkte für Streckensegment." }

                    $stamp = [DateTime]::UtcNow.ToString("yyyyMMdd-HHmmss", [System.Globalization.CultureInfo]::InvariantCulture)
                    $segKeyId = "auto-" + $dlcId + "-" + $depNode + "-" + $stamp

                    $rec = New-Object XeneonHud.DiscoveredSegmentRecord
                    $rec.segmentId = $segKeyId
                    $rec.fromNode = $depLabel
                    $rec.toNode = $retNode
                    $rec.trackPoints = New-Object 'System.Collections.Generic.List[XeneonHud.MergedTrackNode]'
                    $rec.entries = New-Object 'System.Collections.Generic.List[XeneonHud.SegmentEntrySpec]'

                    $cumDistM = 0.0
                    for ($i = 0; $i -lt $pts.Count; $i++) {
                        $p = $pts[$i]
                        $pLat = [double]$p.lat; $pLon = [double]$p.lon
                        if ($i -gt 0) {
                            $cumDistM += [XeneonHud.TswGeoMapper]::HaversineM([double]$pts[$i - 1].lat, [double]$pts[$i - 1].lon, $pLat, $pLon)
                        }
                        $mn = New-Object XeneonHud.MergedTrackNode
                        $mn.km = [math]::Round($cumDistM / 1000.0, 3)
                        $mn.lat = [math]::Round($pLat, 6)
                        $mn.lon = [math]::Round($pLon, 6)
                        $mn.samples = 1
                        $rec.trackPoints.Add($mn)
                    }
                    $totalKm = [math]::Round($cumDistM / 1000.0, 3)
                    $rec.lengthKm = $totalKm

                    $seStart = New-Object XeneonHud.SegmentEntrySpec
                    $seStart.km = 0.0; $seStart.lat = [double]$pts[0].lat; $seStart.lon = [double]$pts[0].lon
                    $seStart.kind = "station"; $seStart.tag = "Bf"; $seStart.label = $depLabel
                    $seStart.detail = "Auto-Discovery Knoten"; $seStart.verified = $true
                    $rec.entries.Add($seStart)

                    if ($null -ne $body.signals) {
                        foreach ($sg in @($body.signals)) {
                            $seSig = New-Object XeneonHud.SegmentEntrySpec
                            $seSig.km = [math]::Round($(if ($null -ne $sg.km) { [double]$sg.km } else { 0.0 }), 3)
                            $seSig.lat = [double]$sg.lat; $seSig.lon = [double]$sg.lon
                            $seSig.kind = "marker"; $seSig.tag = [string]$sg.tag; $seSig.label = [string]$sg.label
                            $seSig.detail = "TSW Live (Segment)"; $seSig.verified = $true
                            $rec.entries.Add($seSig)
                        }
                    }

                    $lastP = $pts[$pts.Count - 1]
                    $seEnd = New-Object XeneonHud.SegmentEntrySpec
                    $seEnd.km = $totalKm; $seEnd.lat = [double]$lastP.lat; $seEnd.lon = [double]$lastP.lon
                    $seEnd.kind = "station"; $seEnd.tag = "Bf"; $seEnd.label = $retNode
                    $seEnd.detail = "Auto-Discovery Ende"; $seEnd.verified = $true
                    $rec.entries.Add($seEnd)

                    $gpsPath = if ($parentSegId) {
                        [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:PendingGpsTracksDir, $dlcId, $parentSegId)
                    } elseif ($rId) {
                        [XeneonHud.TswGeoMapper]::GetTrackFilePath($script:PendingGpsTracksDir, $rId)
                    } else {
                        [XeneonHud.TswGeoMapper]::GetTrackFilePath($script:PendingGpsTracksDir, $dlcId)
                    }
                    $sv = [XeneonHud.TswGeoMapper]::SaveDiscoveredSegment($gpsPath, $rId, $rName, $dlcId, $parentSegId, $rec)
                    Invalidate-PendingCalibCache
                    Send-Json $res ([ordered]@{
                        ok                    = [bool]$sv["ok"]
                        autoApproved          = $true
                        storedWithCalibration = $true
                        segmentId             = [string]$sv["segmentId"]
                        merged                = [bool]$sv["merged"]
                        discoveredCount       = [int]$sv["discoveredCount"]
                        file                  = [string]$sv["file"]
                        routesVersion         = $script:RoutesVersion
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/geo/reproject-route" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $rId = if ($null -ne $body -and -not [string]::IsNullOrWhiteSpace([string]$body.routeId)) { [string]$body.routeId } else { "" }
                    if ([string]::IsNullOrWhiteSpace($rId)) { throw "Fehlende routeId" }
                    $pruneUnmatched = if ($null -ne $body -and $null -ne $body.pruneUnmatchedSignals) { [bool]$body.pruneUnmatchedSignals } else { $false }
                    $pruneDir = if ($null -ne $body -and $body.direction) { ([string]$body.direction).Trim().ToLowerInvariant() } else { "" }
                    $sigTolKm = if ($null -ne $body -and $null -ne $body.signalTolKm) { [double]$body.signalTolKm } else { 0.25 }
                    $spdTolKm = if ($null -ne $body -and $null -ne $body.speedTolKm) { [double]$body.speedTolKm } else { 0.30 }

                    $stitchedRoute = Get-CustomTswRouteById $rId
                    if ($null -eq $stitchedRoute -or $null -eq $stitchedRoute.segmentSpans -or @($stitchedRoute.segmentSpans).Count -eq 0) {
                        throw "Segmentierte Strecke für '$rId' nicht gefunden."
                    }
                    $dlcId = if ($stitchedRoute.dlcId) { [string]$stitchedRoute.dlcId } else { $rId }
                    $routeTitle = if ($stitchedRoute.name) { [string]$stitchedRoute.name } else { $rId }
                    $totalEffAnchors = 0
                    $totalPrunedSig = 0
                    $totalPrunedSpd = 0
                    $totalRestored = 0
                    $totalVerified = 0
                    foreach ($sp in @($stitchedRoute.segmentSpans)) {
                        $segId = [string]$sp.segmentId
                        $gpsPath = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:GpsTracksDir, $dlcId, $segId)
                        if (-not (Test-Path -LiteralPath $gpsPath)) { continue }
                        $st = [XeneonHud.TswGeoMapper]::LoadStore($gpsPath)
                        $effAnc = [XeneonHud.TswGeoMapper]::BuildEffectiveAnchorList($st.signalAnchors)
                        $totalEffAnchors += $effAnc.Count
                        if ($pruneUnmatched) {
                            $segObj = Load-GlobalSegmentObject $segId
                            if ($null -ne $segObj -and $null -ne $segObj.entries) {
                                $segEntries = @($segObj.entries)
                                $isSegDesc = ([string]$sp.dir -eq "desc")
                                $effPruneDir = if ($pruneDir -eq "asc" -or $pruneDir -eq "desc") {
                                    if ($isSegDesc) { if ($pruneDir -eq "desc") { "asc" } else { "desc" } } else { $pruneDir }
                                } else { "" }
                                $pRes = Invoke-GhostPruneOnEntries $st $segEntries $null $effPruneDir ([double]::NaN) ([double]::NaN) $sigTolKm $spdTolKm 12.0
                                $prunedRecs = New-Object 'System.Collections.Generic.List[XeneonHud.PrunedEntryRecord]'
                                foreach ($d in $pRes.decisions) {
                                    if (-not $d.eligible -or -not $d.inDrivenCoverage) { continue }
                                    if ($d.reason -eq "outside_lateral_corridor" -or $d.reason -eq "no_tsw_evidence" -or $d.reason -eq "outside_coverage") { continue }
                                    $pe = $segEntries[$d.index]
                                    $oLat = if ($pe.ormLat) { [double]$pe.ormLat } else { [double]$pe.lat }
                                    $oLon = if ($pe.ormLon) { [double]$pe.ormLon } else { [double]$pe.lon }
                                    $pr = New-Object XeneonHud.PrunedEntryRecord
                                    $pr.entryKey = [XeneonHud.TswGeoMapper]::BuildPruneEntryKey([string]$pe.kind, [string]$pe.tag, [string]$pe.dir, [double]$pe.km, $oLat, $oLon)
                                    $pr.kind = [string]$pe.kind; $pr.tag = [string]$pe.tag
                                    $pr.dir = if ($pe.dir) { [string]$pe.dir } else { "" }
                                    $pr.km = [double]$pe.km; $pr.ormLat = $oLat; $pr.ormLon = $oLon
                                    $pr.hiddenInTsw = [bool]$d.hiddenInTsw; $pr.verified = [bool]$d.verified
                                    $prunedRecs.Add($pr)
                                }
                                $null = [XeneonHud.TswGeoMapper]::SavePrunedAndTswEntries($gpsPath, $rId, $routeTitle, $dlcId, $segId, $prunedRecs, $null)
                                $totalPrunedSig += [int]$pRes.prunedSignals
                                $totalPrunedSpd += [int]$pRes.prunedSpeeds
                                $totalRestored += [int]$pRes.restored
                                $totalVerified += [int]$pRes.verified
                            }
                        }
                    }
                    if ($totalEffAnchors -eq 0) { throw "Keine gültigen Signal-/Bahnhof-Ankerpunkte für '$rId' vorhanden." }
                    $script:RoutesVersion++
                    Send-Json $res ([ordered]@{
                        ok = $true
                        routeId = $rId
                        backup = ""
                        updated = $totalEffAnchors
                        snappedToTrack = $totalEffAnchors
                        skippedAnchors = 0
                        removedIncompatible = 0
                        effectiveAnchors = $totalEffAnchors
                        pruneApplied = $pruneUnmatched
                        prunedSignals = $totalPrunedSig
                        prunedSpeeds = $totalPrunedSpd
                        restoredEntries = $totalRestored
                        verifiedCount = $totalVerified
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }
    return $false
}