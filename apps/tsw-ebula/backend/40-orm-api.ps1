# TSW Companion Backend Module 40: OpenRailwayMap Lookup, Alignment & Enrichment
function Get-RawOrmSegmentCompareData([string]$segmentId) {
    $safeSeg = [XeneonHud.TswGeoMapper]::SanitizeRouteId($segmentId)
    $segObj = Load-GlobalSegmentObject $safeSeg
    $poly = New-Object System.Collections.Generic.List[object]
    $ents = New-Object System.Collections.Generic.List[object]
    $fromN = ""
    $toN = ""
    $lenK = 0.0
    if ($null -ne $segObj) {
        $fromN = if ($segObj.fromNode) { [string]$segObj.fromNode } else { "" }
        $toN = if ($segObj.toNode) { [string]$segObj.toNode } else { "" }
        $lenK = if ($null -ne $segObj.lengthKm) { [double]$segObj.lengthKm } else { 0.0 }
        if ($segObj.entries) {
            $sortedRaw = @($segObj.entries) | Sort-Object { if ($null -ne $_.km) { [double]$_.km } else { 0.0 } }
            foreach ($re in $sortedRaw) {
                if ($null -eq $re) { continue }
                $rLat = if ($null -ne $re.ormLat -and [math]::Abs([double]$re.ormLat) -gt 1.0) { [double]$re.ormLat } elseif ($null -ne $re.lat) { [double]$re.lat } else { 0.0 }
                $rLon = if ($null -ne $re.ormLon -and [math]::Abs([double]$re.ormLon) -gt 1.0) { [double]$re.ormLon } elseif ($null -ne $re.lon) { [double]$re.lon } else { 0.0 }
                if ([math]::Abs($rLat) -le 1.0 -or [math]::Abs($rLon) -le 1.0) { continue }
                $rKm = if ($null -ne $re.km) { [math]::Round([double]$re.km, 3) } else { 0.0 }
                $rLatR = [math]::Round($rLat, 6)
                $rLonR = [math]::Round($rLon, 6)
                $poly.Add(@($rKm, $rLatR, $rLonR))
                $ents.Add([ordered]@{
                    km        = $rKm
                    lat       = $rLatR
                    lon       = $rLonR
                    kind      = if ($re.kind) { [string]$re.kind } else { "" }
                    tag       = if ($re.tag) { [string]$re.tag } else { "" }
                    label     = if ($re.label) { [string]$re.label } else { "" }
                    detail    = if ($re.detail) { [string]$re.detail } else { "" }
                    dir       = if ($re.dir) { [string]$re.dir } else { "" }
                    vmax      = if ($null -ne $re.vmax) { [math]::Round([double]$re.vmax, 0) } else { 0 }
                    ref       = if ($re.ref) { [string]$re.ref } elseif ($re.refCode) { [string]$re.refCode } else { "" }
                    ds100     = if ($re.ds100) { [string]$re.ds100 } else { "" }
                    segmentId = $safeSeg
                })
            }
        }
    }
    return [ordered]@{
        segmentId = $safeSeg
        fromNode  = $fromN
        toNode    = $toN
        lengthKm  = [math]::Round($lenK, 3)
        polyline  = $poly.ToArray()
        entries   = $ents.ToArray()
    }
}

function Convert-OrmSegmentToMergedNodes([string]$segmentId) {
    $list = New-Object 'System.Collections.Generic.List[XeneonHud.MergedTrackNode]'
    $segObj = Load-GlobalSegmentObject $segmentId
    if ($null -eq $segObj -or -not $segObj.entries) { return ,$list }
    $sortedRaw = @($segObj.entries) | Sort-Object { if ($null -ne $_.km) { [double]$_.km } else { 0.0 } }
    foreach ($re in $sortedRaw) {
        if ($null -eq $re) { continue }
        $rLat = if ($null -ne $re.ormLat -and [math]::Abs([double]$re.ormLat) -gt 1.0) { [double]$re.ormLat } elseif ($null -ne $re.lat) { [double]$re.lat } else { 0.0 }
        $rLon = if ($null -ne $re.ormLon -and [math]::Abs([double]$re.ormLon) -gt 1.0) { [double]$re.ormLon } elseif ($null -ne $re.lon) { [double]$re.lon } else { 0.0 }
        if ([math]::Abs($rLat) -le 1.0 -or [math]::Abs($rLon) -le 1.0) { continue }
        $mn = New-Object XeneonHud.MergedTrackNode
        $mn.km = if ($null -ne $re.km) { [double]$re.km } else { 0.0 }
        $mn.lat = $rLat
        $mn.lon = $rLon
        $mn.samples = 1
        $list.Add($mn)
    }
    return ,$list
}

function Handle-TswOrmRequest($req, $res, [string]$path) {
            if ($path -eq "/api/tsw/orm/route" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $wpRaw = if ($null -ne $body -and $null -ne $body.waypoints) { @($body.waypoints) } else { @() }
                    if ($wpRaw.Count -lt 2) { throw "Mindestens Start- und Zielpunkt nötig." }
                    $wpList = New-Object 'System.Collections.Generic.List[XeneonHud.OrmWaypoint]'
                    foreach ($w in $wpRaw) {
                        $ow = New-Object XeneonHud.OrmWaypoint
                        $ow.lat = [double]$w.lat
                        $ow.lon = [double]$w.lon
                        $wpList.Add($ow)
                    }
                    $rRes = [XeneonHud.TswOrmRouter]::RouteWaypoints($wpList)
                    Send-Json $res $rRes
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/orm/align" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                try {
                    $polyRaw = if ($null -ne $body -and $null -ne $body.ormPolyline) { @($body.ormPolyline) } else { @() }
                    if ($polyRaw.Count -lt 2) { throw "Fehlende ORM-Polylinie" }
                    $ormPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                    foreach ($p in $polyRaw) {
                        $nd = New-Object XeneonHud.OrmTrackNode
                        if ($p -is [System.Array] -or $p -is [System.Collections.IList]) {
                            $nd.km = [double]$p[0]; $nd.lat = [double]$p[1]; $nd.lon = [double]$p[2]
                        } else {
                            $nd.km = [double]$p.km; $nd.lat = [double]$p.lat; $nd.lon = [double]$p.lon
                        }
                        $ormPoly.Add($nd)
                    }

                    $ormEnts = New-Object 'System.Collections.Generic.List[XeneonHud.OrmEntry]'
                    if ($null -ne $body.ormEntries) {
                        foreach ($e in @($body.ormEntries)) {
                            $oe = New-Object XeneonHud.OrmEntry
                            $oe.km = if ($null -ne $e.km) { [double]$e.km } else { 0.0 }
                            $oe.lat = if ($null -ne $e.lat) { [double]$e.lat } else { 0.0 }
                            $oe.lon = if ($null -ne $e.lon) { [double]$e.lon } else { 0.0 }
                            $oe.ormLat = if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { $oe.lat }
                            $oe.ormLon = if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { $oe.lon }
                            $oe.vmax = if ($null -ne $e.vmax) { [double]$e.vmax } else { 0.0 }
                            $oe.kind = if ($e.kind) { [string]$e.kind } else { "" }
                            $oe.tag = if ($e.tag) { [string]$e.tag } else { "" }
                            $oe.label = if ($e.label) { [string]$e.label } else { "" }
                            $oe.detail = if ($e.detail) { [string]$e.detail } else { "" }
                            $oe.dir = if ($e.dir) { [string]$e.dir } else { "" }
                            $oe.refCode = if ($e.ref) { [string]$e.ref } elseif ($e.refCode) { [string]$e.refCode } else { "" }
                            $oe.ds100 = if ($e.ds100) { [string]$e.ds100 } else { "" }
                            $oe.lengthM = if ($null -ne $e.lengthM) { [double]$e.lengthM } else { 0.0 }
                            $oe.isHp = [bool]$e.isHp
                            $ormEnts.Add($oe)
                        }
                    }

                    $tswPoly = New-Object 'System.Collections.Generic.List[XeneonHud.OrmTrackNode]'
                    if ($null -ne $body.gpsPoints -and @($body.gpsPoints).Count -ge 2) {
                        foreach ($gp in @($body.gpsPoints)) {
                            $tn = New-Object XeneonHud.OrmTrackNode
                            if ($gp -is [System.Array] -or $gp -is [System.Collections.IList]) {
                                $tn.km = [double]$gp[0]; $tn.lat = [double]$gp[1]; $tn.lon = [double]$gp[2]
                            } else {
                                $tn.km = [double]$gp.km; $tn.lat = [double]$gp.lat; $tn.lon = [double]$gp.lon
                            }
                            $tswPoly.Add($tn)
                        }
                    } else {
                        $srcStore = $null
                        $fFile = if (-not [string]::IsNullOrWhiteSpace([string]$body.file)) { [System.IO.Path]::GetFileName([string]$body.file) } else { "" }
                        if ($fFile) {
                            $fp = Join-Path $script:PendingGpsTracksDir $fFile
                            if (Test-Path -LiteralPath $fp) { $srcStore = [XeneonHud.TswGeoMapper]::LoadStore($fp) }
                        }
                        if ($null -eq $srcStore -or -not $srcStore.trackVariants -or $srcStore.trackVariants.Count -eq 0) {
                            $qDlc = if (-not [string]::IsNullOrWhiteSpace([string]$body.dlcId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.dlcId) } else { "default" }
                            $qSeg = if (-not [string]::IsNullOrWhiteSpace([string]$body.segmentId)) { [XeneonHud.TswGeoMapper]::SanitizeRouteId([string]$body.segmentId) } else { "" }
                            if ($qSeg) {
                                $fpOld = [XeneonHud.TswGeoMapper]::ResolveExistingScopedTrackFilePath($script:GpsTracksDir, $qDlc, $qSeg)
                                if ($fpOld -and (Test-Path -LiteralPath $fpOld)) { $srcStore = [XeneonHud.TswGeoMapper]::LoadStore($fpOld) }
                            }
                        }
                        if ($null -ne $srcStore) {
                            if ($srcStore.trackVariants -and $srcStore.trackVariants.Count -gt 0) {
                                foreach ($tv in $srcStore.trackVariants) {
                                    if ($null -eq $tv.nodes) { continue }
                                    foreach ($nd in $tv.nodes) {
                                        $tn = New-Object XeneonHud.OrmTrackNode
                                        $tn.km = [double]$nd.km; $tn.lat = [double]$nd.lat; $tn.lon = [double]$nd.lon
                                        $tswPoly.Add($tn)
                                    }
                                }
                            } elseif ($srcStore.mergedTrack) {
                                foreach ($nd in $srcStore.mergedTrack) {
                                    $tn = New-Object XeneonHud.OrmTrackNode
                                    $tn.km = [double]$nd.km; $tn.lat = [double]$nd.lat; $tn.lon = [double]$nd.lon
                                    $tswPoly.Add($tn)
                                }
                            }
                        }
                    }

                    $opts = New-Object XeneonHud.OrmAlignOptions
                    if ($null -ne $body.PSObject.Properties['allowRotation']) { $opts.allowRotation = [bool]$body.allowRotation }
                    if ($null -ne $body.PSObject.Properties['allowScale']) { $opts.allowScale = [bool]$body.allowScale }
                    if ($null -ne $body.PSObject.Properties['elasticSnap']) { $opts.elasticSnap = [bool]$body.elasticSnap }
                    if ($null -ne $body.PSObject.Properties['elasticMaxM']) { $opts.elasticMaxM = [double]$body.elasticMaxM }
                    if ($null -ne $body.PSObject.Properties['manualNorthM']) { $opts.manualNorthM = [double]$body.manualNorthM }
                    if ($null -ne $body.PSObject.Properties['manualEastM']) { $opts.manualEastM = [double]$body.manualEastM }

                    $aRes = [XeneonHud.TswOrmRouter]::AlignOrmToTswGps($ormPoly, $ormEnts, $tswPoly, $opts)
                    Send-Json $res $aRes
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }

            if ($path -eq "/api/tsw/orm/save" -and $req.Method -eq "POST") {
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
                    $entsIn   = if ($null -ne $body.alignedEntries) { @($body.alignedEntries) } else { @() }
                    $polyIn   = if ($null -ne $body.alignedPolyline) { @($body.alignedPolyline) } else { @() }

                    if ($saveMode -eq "new-segment") {
                        $segOutEnts = New-Object System.Collections.Generic.List[object]
                        foreach ($e in $entsIn) {
                            $segOutEnts.Add([ordered]@{
                                km      = [math]::Round([double]$e.km, 3)
                                lat     = [math]::Round([double]$e.lat, 6)
                                lon     = [math]::Round([double]$e.lon, 6)
                                ormLat  = [math]::Round($(if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { [double]$e.lat }), 6)
                                ormLon  = [math]::Round($(if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { [double]$e.lon }), 6)
                                vmax    = [math]::Round([double]$e.vmax, 0)
                                kind    = [string]$e.kind
                                label   = [string]$e.label
                                detail  = [string]$e.detail
                                tag     = [string]$e.tag
                                dir     = [string]$e.dir
                                ref     = [string]$e.ref
                                ds100   = [string]$e.ds100
                                lengthM = [math]::Round([double]$e.lengthM, 0)
                                isHp    = [bool]$e.isHp
                                grad    = 0
                            })
                        }
                        $segFileObj = [ordered]@{
                            segmentId   = $segId
                            dlcId       = $dlcId
                            fromNode    = $fromNode
                            toNode      = $toNode
                            lengthKm    = $lenKm
                            source      = "orm-aligned"
                            entries     = $segOutEnts.ToArray()
                            vzgSegments = if ($null -ne $body.vzgSegments) { @($body.vzgSegments) } else { @() }
                            protZones   = @()
                        }
                        $segPath = Join-Path $script:SegmentsDir ($segId + ".json")
                        $segJson = $segFileObj | ConvertTo-Json -Depth 6
                        [System.IO.File]::WriteAllText($segPath, $segJson, (New-Object System.Text.UTF8Encoding($false)))
                    }

                    # Also save aligned track & signal/station anchors into scoped calibration store
                    $gpsPath = [XeneonHud.TswGeoMapper]::GetScopedTrackFilePath($script:GpsTracksDir, $dlcId, $segId)
                    $anchorList = New-Object 'System.Collections.Generic.List[XeneonHud.SignalAnchor]'
                    foreach ($e in $entsIn) {
                        $ek = [string]$e.kind
                        if ($ek -ne "station" -and [string]$e.tag -notmatch '^(Esig|Asig|Zsig|Bk|Sbk|Ls)$') { continue }
                        $oLat = if ($null -ne $e.ormLat -and [math]::Abs([double]$e.ormLat) -gt 1.0) { [double]$e.ormLat } else { [double]$e.lat }
                        $oLon = if ($null -ne $e.ormLon -and [math]::Abs([double]$e.ormLon) -gt 1.0) { [double]$e.ormLon } else { [double]$e.lon }
                        $tLat = [double]$e.lat
                        $tLon = [double]$e.lon
                        if ([math]::Abs($tLat) -le 1.0 -or [math]::Abs($tLon) -le 1.0) { continue }
                        $anc = New-Object XeneonHud.SignalAnchor
                        $anc.kind = if ($ek -eq "station") { "station" } else { "signal" }
                        $anc.tag = [string]$e.tag
                        $anc.label = [string]$e.label
                        $anc.refCode = [string]$e.ref
                        $anc.dir = [string]$e.dir
                        $anc.km = [math]::Round([double]$e.km, 3)
                        $anc.id = [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, "orm:{0}:{1}:{2:0.00}", $anc.kind, $(if ($anc.dir) { $anc.dir } else { "all" }), $anc.km)
                        $anc.ormLat = $oLat; $anc.ormLon = $oLon
                        $anc.tswLat = $tLat; $anc.tswLon = $tLon
                        $anc.shiftM = [math]::Round([XeneonHud.TswGeoMapper]::HaversineM($oLat, $oLon, $tLat, $tLon), 1)
                        $anc.confidence = if ($anc.kind -eq "station") { 0.85 } else { 0.95 }
                        $anc.samples = 1
                        $anc.source = "orm-aligned"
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
                            $gp.dir = "asc"; $gp.spd = 80.0
                            $geoPts.Add($gp)
                        }
                        $sessId = "orm-" + [DateTime]::UtcNow.ToString("yyyyMMdd-HHmmss", [System.Globalization.CultureInfo]::InvariantCulture)
                        $null = [XeneonHud.TswGeoMapper]::AppendSessionPoints($gpsPath, "seg:" + $segId, "$fromNode -> $toNode", $dlcId, $segId, $sessId, "asc", "ORM-Fit", "", $geoPts)
                    }

                    $script:SegObjCache = $null
                    $script:RoutesVersion++
                    Send-Json $res ([ordered]@{
                        ok            = $true
                        saveMode      = $saveMode
                        dlcId         = $dlcId
                        segmentId     = $segId
                        savedEntries  = $entsIn.Count
                        anchorCount   = $anchorList.Count
                        routesVersion = $script:RoutesVersion
                    })
                } catch {
                    Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
                }
                return $true
            }
    return $false
}