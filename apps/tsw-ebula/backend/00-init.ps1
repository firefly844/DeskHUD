# TSW Companion Backend Module 00: Init, State, Config & C# Bridges
$script:TswAppDir = ""
$script:TswBridge = $null
$script:GpsTracksDir = ""
$script:PendingGpsTracksDir = ""
$script:PendingCalibCache = $null
$script:SegmentsDir = ""
$script:PakRoutesDir = ""
$script:AnnouncementsDir = ""
$script:FisPlayer = $null
$script:FisDisableBuiltInGongs = $false
$script:RoutesVersion = 1
$script:RouteCatalogCache = $null
$script:RouteCatalogCacheVersion = -1
$script:RouteIndexByIdCache = $null
$script:RoutesByDlcIndexCache = $null
$script:StitchedRouteByIdCache = $null
$script:StitchedRouteByIdCacheVersion = -1
$script:NetworkMetaByDlcCache = $null
$script:NetworkMetaByDlcCacheVersion = -1
$script:NetworkSegmentsRespCache = $null
$script:NetworkSegmentsRespCacheVersion = -1
$script:SegObjCache = $null
$script:LastHudLiveCtx = [ordered]@{ routeId = ""; segmentId = ""; dlcId = ""; effectiveKm = 0.0; displayKm = 0.0; direction = "asc"; serviceName = ""; updatedMs = [long]0 }
$script:LastGpsDrainSeq = [long]0
$script:LastAutoExportCabSig = ""
$script:LastAutoExportAtMs = 0
$script:PakAutoBuildJobs = [System.Collections.Hashtable]::Synchronized(@{})
$script:PakAutoBuildBySig = [System.Collections.Hashtable]::Synchronized(@{})
$script:PakAutoBuildHandles = @{}
$script:PakBatchJob = $null
$script:PakBatchHandle = $null

function Initialize-App_tsw_ebula([string]$appDir) {
    $script:TswAppDir = $appDir
    $appRoutes = Join-Path $appDir "routes"
    if (Test-Path $appRoutes) { $script:RoutesDir = $appRoutes }
    else { $script:RoutesDir = Join-Path $RootDir "routes" }
    $script:GpsTracksDir = Join-Path $appDir "gps-tracks"
    if (-not (Test-Path -LiteralPath $script:GpsTracksDir)) {
        $null = New-Item -ItemType Directory -Path $script:GpsTracksDir -Force
    }
    $script:PendingGpsTracksDir = Join-Path $script:GpsTracksDir "pending"
    if (-not (Test-Path -LiteralPath $script:PendingGpsTracksDir)) {
        $null = New-Item -ItemType Directory -Path $script:PendingGpsTracksDir -Force
    }
    $script:PendingCalibCache = $null
    $script:RouteCatalogCache = $null
    $script:RouteCatalogCacheVersion = -1
    $script:RouteIndexByIdCache = $null
    $script:RoutesByDlcIndexCache = $null
    $script:StitchedRouteByIdCache = $null
    $script:StitchedRouteByIdCacheVersion = -1
    $script:NetworkMetaByDlcCache = $null
    $script:NetworkMetaByDlcCacheVersion = -1
    $script:NetworkSegmentsRespCache = $null
    $script:NetworkSegmentsRespCacheVersion = -1
    $script:SegmentsDir = Join-Path $appDir "segments"
    if (-not (Test-Path -LiteralPath $script:SegmentsDir)) {
        $null = New-Item -ItemType Directory -Path $script:SegmentsDir -Force
    }
    $script:PakRoutesDir = Join-Path $appDir "pak-routes"
    if (-not (Test-Path -LiteralPath $script:PakRoutesDir)) {
        $null = New-Item -ItemType Directory -Path $script:PakRoutesDir -Force
    }
    $script:AnnouncementsDir = Join-Path $appDir "announcements"
    if (-not (Test-Path -LiteralPath $script:AnnouncementsDir)) {
        $null = New-Item -ItemType Directory -Path $script:AnnouncementsDir -Force
    }
    $defAnnDir = Join-Path $script:AnnouncementsDir "_default"
    if (-not (Test-Path -LiteralPath $defAnnDir)) {
        $null = New-Item -ItemType Directory -Path $defAnnDir -Force
    }
    $ttsCacheDir = Join-Path (Join-Path $script:AnnouncementsDir "_tts") "cache"
    if (-not (Test-Path -LiteralPath $ttsCacheDir)) {
        $null = New-Item -ItemType Directory -Path $ttsCacheDir -Force
    }
    $ttsPiperDir = Join-Path (Join-Path $script:AnnouncementsDir "_tts") "piper"
    if (-not (Test-Path -LiteralPath $ttsPiperDir)) {
        $null = New-Item -ItemType Directory -Path $ttsPiperDir -Force
    }

    Add-Type -AssemblyName System.Web.Extensions
    $tswCsPath = Join-Path $appDir "TswBridge.cs"
    $pakCsPath = Join-Path $appDir "TswPakExtractor.cs"
    $pakRouteCsPath = Join-Path $appDir "TswPakRouteExtractor.cs"
    $geoCsPath = Join-Path $appDir "TswGeoMapper.cs"
    $ormCsPath = Join-Path $appDir "TswOrmRouter.cs"
    if ((Test-Path $tswCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.TswBridge').Type) {
        $tswCs = Get-Content -Path $tswCsPath -Raw -Encoding UTF8
        Add-Type -TypeDefinition $tswCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    if ((Test-Path $pakCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.TswPakExtractor').Type) {
        $pakCs = Get-Content -Path $pakCsPath -Raw -Encoding UTF8
        Add-Type -TypeDefinition $pakCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    if ((Test-Path $pakRouteCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.TswPakRouteExtractor').Type) {
        $pakRouteCs = Get-Content -Path $pakRouteCsPath -Raw -Encoding UTF8
        Add-Type -TypeDefinition $pakRouteCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    if ((Test-Path $geoCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.TswGeoMapper').Type) {
        $geoCs = Get-Content -Path $geoCsPath -Raw -Encoding UTF8
        Add-Type -TypeDefinition $geoCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    if ((Test-Path $ormCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.TswOrmRouter').Type) {
        $ormCs = Get-Content -Path $ormCsPath -Raw -Encoding UTF8
        Add-Type -TypeDefinition $ormCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    $fisCsPath = Join-Path $appDir "TswFisAudioPlayer.cs"
    if ((Test-Path $fisCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.TswFisAudioPlayer').Type) {
        $fisCs = Get-Content -Path $fisCsPath -Raw -Encoding UTF8
        Add-Type -TypeDefinition $fisCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    if (([System.Management.Automation.PSTypeName]'XeneonHud.TswFisAudioPlayer').Type) {
        if ($null -ne $script:FisPlayer) {
            try { $script:FisPlayer.Stop() } catch {}
            try { $script:FisPlayer.Dispose() } catch {}
        }
        $script:FisPlayer = New-Object XeneonHud.TswFisAudioPlayer
    }

    if (-not $script:Config.Contains("gameMode"))       { $script:Config["gameMode"]       = "auto" }
    if (-not $script:Config.Contains("tswHost"))        { $script:Config["tswHost"]        = "127.0.0.1" }
    if (-not $script:Config.Contains("tswPort"))        { $script:Config["tswPort"]        = 31270 }
    if (-not $script:Config.Contains("tswApiKey"))      { $script:Config["tswApiKey"]      = "" }
    if (-not $script:Config.Contains("ebulaNightMode")) { $script:Config["ebulaNightMode"] = $true }
    if (-not $script:Config.Contains("ebulaUseMph"))    { $script:Config["ebulaUseMph"]    = $false }
    if (-not $script:Config.Contains("ebulaUseMiles"))  { $script:Config["ebulaUseMiles"]  = $false }
    if (-not $script:Config.Contains("ebulaShowTacho")) { $script:Config["ebulaShowTacho"] = $true }
    if (-not $script:Config.Contains("ebulaSwapTacho"))       { $script:Config["ebulaSwapTacho"]       = $false }
    if (-not $script:Config.Contains("ebulaRetroMode"))       { $script:Config["ebulaRetroMode"]       = $false }
    if (-not $script:Config.Contains("ebulaAlarmsEnabled"))   { $script:Config["ebulaAlarmsEnabled"]   = $false }
    if (-not $script:Config.Contains("ebulaAlarmVolume"))     { $script:Config["ebulaAlarmVolume"]     = 70 }
    if (-not $script:Config.Contains("ebulaAlarmOverspeed"))  { $script:Config["ebulaAlarmOverspeed"]  = $true }
    if (-not $script:Config.Contains("ebulaAlarmSignal"))     { $script:Config["ebulaAlarmSignal"]     = $true }
    if (-not $script:Config.Contains("ebulaAlarmDoors"))      { $script:Config["ebulaAlarmDoors"]      = $true }
    if (-not $script:Config.Contains("ebulaAlarmProtection")) { $script:Config["ebulaAlarmProtection"] = $true }
    if (-not $script:Config.Contains("ebulaAlarmSpeedDrop"))  { $script:Config["ebulaAlarmSpeedDrop"]  = $true }
    if (-not $script:Config.Contains("ebulaRouteId"))   { $script:Config["ebulaRouteId"]   = "" }
    if (-not $script:Config.Contains("ebulaAutoSifa"))  { $script:Config["ebulaAutoSifa"]  = $false }
    if (-not $script:Config.Contains("ebulaAutoPak"))   { $script:Config["ebulaAutoPak"]   = $true }
    if (-not $script:Config.Contains("ebulaDebugMode")) { $script:Config["ebulaDebugMode"] = $false }
    if (-not $script:Config.Contains("tswPakDir"))      { $script:Config["tswPakDir"]      = "" }
    $defFisAutoTrigger = $true
    $defFisGong = "auto"
    $script:FisDisableBuiltInGongs = $false
    $fisDefaultsPath = Join-Path $appDir "fis-defaults.json"
    if (Test-Path -LiteralPath $fisDefaultsPath) {
        try {
            $fisDefs = [System.IO.File]::ReadAllText($fisDefaultsPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
            if ($null -ne $fisDefs) {
                if ($null -ne $fisDefs.PSObject.Properties["fisAutoTrigger"])      { $defFisAutoTrigger = [bool]$fisDefs.fisAutoTrigger }
                if ($null -ne $fisDefs.PSObject.Properties["fisGong"])             { $defFisGong = [string]$fisDefs.fisGong }
                if ($null -ne $fisDefs.PSObject.Properties["disableBuiltInGongs"]) { $script:FisDisableBuiltInGongs = [bool]$fisDefs.disableBuiltInGongs }
            }
        } catch {}
    }

    if (-not $script:Config.Contains("fisEnabled"))           { $script:Config["fisEnabled"]           = $true }
    if (-not $script:Config.Contains("fisAutoTrigger"))       { $script:Config["fisAutoTrigger"]       = $defFisAutoTrigger }
    if (-not $script:Config.Contains("fisPackId"))            { $script:Config["fisPackId"]            = "auto" }
    if (-not $script:Config.Contains("fisGong"))              { $script:Config["fisGong"]              = $defFisGong }
    if ($script:FisDisableBuiltInGongs) {
        $curGong = [string]$script:Config["fisGong"]
        if ($curGong -ieq "db-3tone" -or $curGong -ieq "sbahn" -or $curGong -ieq "oebb" -or $curGong -ieq "sbb") {
            $script:Config["fisGong"] = "none"
        }
    }
    if (-not $script:Config.Contains("fisDspMode"))           { $script:Config["fisDspMode"]           = "pa" }
    if (-not $script:Config.Contains("fisVolume"))            { $script:Config["fisVolume"]            = 85 }
    if (-not $script:Config.Contains("fisTriggerDistM"))      { $script:Config["fisTriggerDistM"]      = 850 }
    if (-not $script:Config.Contains("fisSbahnTriggerDistM")) { $script:Config["fisSbahnTriggerDistM"] = 450 }
    if (-not $script:Config.Contains("fisAutoWelcome"))       { $script:Config["fisAutoWelcome"]       = $false }
    if (-not $script:Config.Contains("fisTtsMode"))           { $script:Config["fisTtsMode"]           = "fallback" }
    if (-not $script:Config.Contains("fisTtsVoice"))          { $script:Config["fisTtsVoice"]          = "auto" }
    if (-not $script:Config.Contains("fisTtsRate"))           { $script:Config["fisTtsRate"]           = 0 }
    if (-not $script:Config.Contains("fisTtsLang"))           { $script:Config["fisTtsLang"]           = "auto" }
    if (-not $script:Config.Contains("fisPiperDir"))          { $script:Config["fisPiperDir"]          = "" }

    $script:TswBridge = New-Object XeneonHud.TswBridge
    $script:TswBridge.Configure([string]$script:Config.tswHost, [int]$script:Config.tswPort, [string]$script:Config.tswApiKey, ($script:Config.gameMode -ne "off"))
    $script:TswBridge.SetAutoSifa([bool]$script:Config.ebulaAutoSifa)
}

function Get-TswSnapshot {
    $s = $script:TswBridge.GetSnapshot()
    $evList = @()
    if ($null -ne $s.events) {
        foreach ($ev in $s.events) {
            $evList += [ordered]@{
                kind             = $ev.kind
                distanceM        = $ev.distanceM
                km               = $ev.km
                label            = $ev.label
                detail           = $ev.detail
                speedKmh         = $ev.speedKmh
                aspect           = $ev.aspect
                gradientPermille = $ev.gradientPermille
                schedTime        = $ev.schedTime
            }
        }
    }
    $vehDetails = New-Object 'System.Collections.Generic.List[object]'
    if ($null -ne $s.formationVehicleDetails) {
        foreach ($vd in $s.formationVehicleDetails) {
            if ($null -eq $vd) { continue }
            $vehDetails.Add([ordered]@{
                vehicleClass = $vd.vehicleClass
                lengthM      = $vd.lengthM
                axleCount    = $vd.axleCount
                cargoMassT   = $vd.cargoMassT
                hasCargoApi  = $vd.hasCargoApi
                isCargoEmpty = $vd.isCargoEmpty
                cargoLoad    = $vd.cargoLoad
            })
        }
    }
    return [ordered]@{
        enabled             = $s.enabled
        gameRunning         = $s.gameRunning
        gameProcess         = $s.gameProcess
        apiConnected        = $s.apiConnected
        inCab               = $s.inCab
        freecamActive       = $s.freecamActive
        status              = $s.status
        error               = $s.error
        apiKeySource        = $s.apiKeySource
        gameVersion         = $s.gameVersion
        speedKmh            = $s.speedKmh
        speedLimitKmh       = $s.speedLimitKmh
        trainMaxSpeedKmh    = $s.trainMaxSpeedKmh
        nextSpeedLimitKmh   = $s.nextSpeedLimitKmh
        nextSpeedLimitDistM = $s.nextSpeedLimitDistM
        gradientPermille    = $s.gradientPermille
        powerPct            = $s.powerPct
        brakePct            = $s.brakePct
        tractiveEffortPct   = $s.tractiveEffortPct
        reverser            = $s.reverser
        brakePipeBar        = $s.brakePipeBar
        isSlipping          = $s.isSlipping
        pzbActive           = $s.pzbActive
        pzbMonitoringSpeedKmh = $s.pzbMonitoringSpeedKmh
        pzbProgramMode      = $s.pzbProgramMode
        pzbTargetSpeedKmh   = $s.pzbTargetSpeedKmh
        pzbInfluenceLabel   = $s.pzbInfluenceLabel
        pzb1000Hz           = $s.pzb1000Hz
        pzb500Hz            = $s.pzb500Hz
        pzbRestricted       = $s.pzbRestricted
        pzbBefehl40         = $s.pzbBefehl40
        pzbEmergency        = $s.pzbEmergency
        pzbVariant          = $s.pzbVariant
        indusiActive        = $s.indusiActive
        indusiBlueLight     = $s.indusiBlueLight
        indusiYellowLight   = $s.indusiYellowLight
        indusiYellowFlashing = $s.indusiYellowFlashing
        indusiVigilanceTimer = $s.indusiVigilanceTimer
        indusi1000SpeedKmh  = $s.indusi1000SpeedKmh
        indusi500SpeedKmh   = $s.indusi500SpeedKmh
        lzbActive           = $s.lzbActive
        lzbHasLiveState     = $s.lzbHasLiveState
        lzbShowDistBar      = $s.lzbShowDistBar
        lzbTargetActive     = $s.lzbTargetActive
        lzbMaxSpeedKmh      = $s.lzbMaxSpeedKmh
        lzbTargetSpeedKmh   = $s.lzbTargetSpeedKmh
        lzbTargetDistM      = $s.lzbTargetDistM
        lzbOverspeedState   = $s.lzbOverspeedState
        lzbHasOverspeedEp   = $s.lzbHasOverspeedEp
        lzbEndeState        = $s.lzbEndeState
        etcsActive          = $s.etcsActive
        sifaActive          = $s.sifaActive
        autoSifaEnabled     = $s.autoSifaEnabled
        autoSifaPressCount  = $s.autoSifaPressCount
        autoSifaStatus      = $s.autoSifaStatus
        afbActive           = $s.afbActive
        gntEnabled          = $s.gntEnabled
        gntActive           = $s.gntActive
        gntOnBrakeCurve     = $s.gntOnBrakeCurve
        gntPermittedSpeedKmh = $s.gntPermittedSpeedKmh
        neitecActive        = $s.neitecActive
        afbTargetKmh        = $s.afbTargetKmh
        afbPreselectKmh     = $s.afbPreselectKmh
        doorsOpen           = $s.doorsOpen
        simTime             = $s.simTime
        simTimeIso          = $s.simTimeIso
        lat                 = $s.lat
        lon                 = $s.lon
        heading             = $s.heading
        odometerKm          = $s.odometerKm
        gpsHz               = $s.gpsHz
        gpsTickMs           = $s.gpsTickMs
        gpsSeq              = $s.gpsSeq
        gpsBufferedCount    = $s.gpsBufferedCount
        locoName            = $s.locoName
        routeName           = $s.routeName
        serviceName         = $s.serviceName
        objectiveCount      = $s.objectiveCount
        objectiveCurrent    = $s.objectiveCurrent
        objectiveCompleted  = $s.objectiveCompleted
        formationLengthM        = $s.formationLengthM
        formationMassT          = $s.formationMassT
        formationMaxSpeedKmh    = $s.formationMaxSpeedKmh
        formationCargoMassT     = $s.formationCargoMassT
        formationVehicles       = @($s.formationVehicles)
        formationVehicleDetails = $vehDetails.ToArray()
        formationEndpoints      = @($s.formationEndpoints)
        nextSignalAspect    = $s.nextSignalAspect
        nextSignalLabel     = $s.nextSignalLabel
        nextSignalDistM     = $s.nextSignalDistM
        events              = @($evList)
        signalDistsM        = @($s.signalDistsM)
        discoveredNodes     = @($s.discoveredNodes)
        trackDataKeys       = @($s.trackDataKeys)
        boundEndpoints      = $s.boundEndpoints
        pisNodes            = @($s.pisNodes)
        driverAidSample     = $s.driverAidSample
        stationsSample      = $s.stationsSample
        markersSample       = $s.markersSample
        lastUpdateMs        = $s.lastUpdateMs
        routesVersion       = $script:RoutesVersion
        pendingCalib        = (Get-PendingCalibSummary)
    }
}

function Get-AppState_tsw_ebula($stateBag) {
    $tsw = Get-TswSnapshot
                # Lightweight one-shot auto API export whenever the player enters a new train cab / service (zero overhead while driving!)
                if ($tsw.apiConnected -and $tsw.inCab -and $null -ne $tsw.discoveredNodes -and @($tsw.discoveredNodes).Count -gt 0) {
                    $cabSig = "$($tsw.locoName)|$($tsw.serviceName)|$(@($tsw.discoveredNodes).Count)"
                    $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    if ($cabSig -ne $script:LastAutoExportCabSig -and ($nowMs - [long]$script:LastAutoExportAtMs) -gt 5000) {
                        $script:LastAutoExportCabSig = $cabSig
                        $script:LastAutoExportAtMs = $nowMs
                        try {
                            $rawAuto = [ordered]@{}
                            $apiKey = [string]$script:Config.tswApiKey
                            if ([string]::IsNullOrWhiteSpace($apiKey) -and -not [string]::IsNullOrWhiteSpace($tsw.apiKeySource) -and (Test-Path $tsw.apiKeySource)) {
                                $apiKey = (Get-Content -LiteralPath $tsw.apiKeySource -Raw -Encoding UTF8).Trim()
                            }
                            $tswHost = if ([string]::IsNullOrWhiteSpace($script:Config.tswHost)) { "127.0.0.1" } else { [string]$script:Config.tswHost }
                            $tswPort = if ($script:Config.tswPort -gt 0) { [int]$script:Config.tswPort } else { 31270 }
                            $hdrs = @{}
                            if (-not [string]::IsNullOrWhiteSpace($apiKey)) { $hdrs["DTGCommKey"] = $apiKey }
                            try {
                                $rCda = Invoke-WebRequest -Uri "http://${tswHost}:${tswPort}/list/CurrentDrivableActor" -Headers $hdrs -UseBasicParsing -TimeoutSec 1
                                $txtCda = [System.Text.Encoding]::UTF8.GetString($rCda.RawContentStream.ToArray())
                                $cdaObj = ($txtCda | ConvertFrom-Json)
                                $rawAuto["/list/CurrentDrivableActor"] = $cdaObj
                                if ($null -ne $cdaObj -and $null -ne $cdaObj.Nodes) {
                                    $svcLists = [ordered]@{}
                                    foreach ($cn in @($cdaObj.Nodes)) {
                                        $cnName = if ($cn.Name) { [string]$cn.Name } else { [string]$cn }
                                        if ($cnName -match '^(PZB|LZB|ETCS|GNT|TimeTimeSifa|Sifa|DD_Service|AFB|NeiTec|GST|Vigilance|Alerter|Indusi|V1_Indusi|I60|PZ80)|Indusi|V1_Indusi|I60|PZ80' -and $cnName -notmatch 'Switch|Schalter|Selector|Button|Btn|Fuse|Light|Lamp|Stoer|Ack|Release|Befehl|Isolation|Cutout|Valve|Speed_') {
                                            try {
                                                $rSub = Invoke-WebRequest -Uri ("http://${tswHost}:${tswPort}/list/CurrentDrivableActor/" + $cnName) -Headers $hdrs -UseBasicParsing -TimeoutSec 1
                                                $txtSub = [System.Text.Encoding]::UTF8.GetString($rSub.RawContentStream.ToArray())
                                                $svcLists[$cnName] = ($txtSub | ConvertFrom-Json)
                                            } catch {}
                                        }
                                    }
                                    $rawAuto["ProtectionServices"] = $svcLists
                                }
                            } catch {}
                            $autoExp = [ordered]@{
                                exportedAt   = [DateTime]::Now.ToString("o")
                                autoExport   = $true
                                cabKey       = $cabSig
                                snapshot     = $tsw
                                rawEndpoints = $rawAuto
                            }
                            $autoJson = $autoExp | ConvertTo-Json -Depth 10
                            [System.IO.File]::WriteAllText((Join-Path $RootDir "tsw-api-export.json"), $autoJson, (New-Object System.Text.UTF8Encoding($false)))
                        } catch {}
                    }
                }
    if ($null -ne $script:FisPlayer) {
        try {
            $fst = $script:FisPlayer.GetStatus()
            if ($null -ne $fst) {
                $tsw["fis"] = [ordered]@{
                    isPlaying    = [bool]$fst.isPlaying
                    currentLabel = if ($null -ne $fst.currentLabel) { [string]$fst.currentLabel } else { "" }
                    queueLength  = [int]$fst.queueLength
                    lastError    = if ($null -ne $fst.lastError) { [string]$fst.lastError } else { "" }
                }
            }
        } catch {}
    }
                $activeGame = if ($tsw.gameRunning -or $tsw.apiConnected) { "tsw" } else { "" }
    if (-not $stateBag.Contains("games") -or $null -eq $stateBag["games"]) {
        $stateBag["games"] = [ordered]@{ active = "" }
    }
    $stateBag["games"]["tsw"] = $tsw
    if ($activeGame) { $stateBag["games"]["active"] = $activeGame }
}

function Apply-AppConfig_tsw_ebula($body) {
    $tswChanged = $false
    if ($null -ne $body.PSObject.Properties["gameMode"])       { $script:Config.gameMode       = [string]$body.gameMode; $tswChanged = $true }
    if ($null -ne $body.PSObject.Properties["tswHost"])        { $script:Config.tswHost        = ([string]$body.tswHost).Trim(); $tswChanged = $true }
    if ($null -ne $body.PSObject.Properties["tswPort"])        { $script:Config.tswPort        = [int]$body.tswPort; $tswChanged = $true }
    if ($null -ne $body.PSObject.Properties["tswApiKey"]) {
        $newKey = ([string]$body.tswApiKey).Trim()
        if ($newKey -ne $script:Config.tswApiKey) { $script:Config.tswApiKey = $newKey; $tswChanged = $true }
    }
    if ($null -ne $body.PSObject.Properties["ebulaNightMode"]) { $script:Config.ebulaNightMode = [bool]$body.ebulaNightMode }
    if ($null -ne $body.PSObject.Properties["ebulaUseMph"])    { $script:Config.ebulaUseMph    = [bool]$body.ebulaUseMph }
    if ($null -ne $body.PSObject.Properties["ebulaUseMiles"])  { $script:Config.ebulaUseMiles  = [bool]$body.ebulaUseMiles }
    if ($null -ne $body.PSObject.Properties["ebulaShowTacho"]) { $script:Config.ebulaShowTacho = [bool]$body.ebulaShowTacho }
    if ($null -ne $body.PSObject.Properties["ebulaSwapTacho"]) { $script:Config.ebulaSwapTacho = [bool]$body.ebulaSwapTacho }
    if ($null -ne $body.PSObject.Properties["ebulaRetroMode"]) { $script:Config.ebulaRetroMode = [bool]$body.ebulaRetroMode }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmsEnabled"])   { $script:Config.ebulaAlarmsEnabled   = [bool]$body.ebulaAlarmsEnabled }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmVolume"])     { $script:Config.ebulaAlarmVolume     = [Math]::Max(0, [Math]::Min(100, [int]$body.ebulaAlarmVolume)) }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmOverspeed"])  { $script:Config.ebulaAlarmOverspeed  = [bool]$body.ebulaAlarmOverspeed }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmSignal"])     { $script:Config.ebulaAlarmSignal     = [bool]$body.ebulaAlarmSignal }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmDoors"])      { $script:Config.ebulaAlarmDoors      = [bool]$body.ebulaAlarmDoors }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmProtection"]) { $script:Config.ebulaAlarmProtection = [bool]$body.ebulaAlarmProtection }
    if ($null -ne $body.PSObject.Properties["ebulaAlarmSpeedDrop"])  { $script:Config.ebulaAlarmSpeedDrop  = [bool]$body.ebulaAlarmSpeedDrop }
    if ($null -ne $body.PSObject.Properties["ebulaRouteId"])   { $script:Config.ebulaRouteId   = [string]$body.ebulaRouteId }
    if ($null -ne $body.PSObject.Properties["ebulaAutoSifa"]) {
        $script:Config.ebulaAutoSifa = [bool]$body.ebulaAutoSifa
        if ($null -ne $script:TswBridge) { $script:TswBridge.SetAutoSifa($script:Config.ebulaAutoSifa) }
    }
    if ($null -ne $body.PSObject.Properties["ebulaAutoPak"])   { $script:Config.ebulaAutoPak   = [bool]$body.ebulaAutoPak }
    if ($null -ne $body.PSObject.Properties["ebulaDebugMode"]) { $script:Config.ebulaDebugMode = [bool]$body.ebulaDebugMode }
    if ($null -ne $body.PSObject.Properties["tswPakDir"]) {
        $newPakDir = ([string]$body.tswPakDir).Trim().Trim('"')
        if ($newPakDir -ne [string]$script:Config.tswPakDir) {
            $script:Config.tswPakDir = $newPakDir
            if ($null -ne $script:PakAutoBuildBySig) { $script:PakAutoBuildBySig.Clear() }
        }
    }
    if ($null -ne $body.PSObject.Properties["fisEnabled"])           { $script:Config.fisEnabled           = [bool]$body.fisEnabled }
    if ($null -ne $body.PSObject.Properties["fisAutoTrigger"])       { $script:Config.fisAutoTrigger       = [bool]$body.fisAutoTrigger }
    if ($null -ne $body.PSObject.Properties["fisPackId"]) {
        $fp = ([string]$body.fisPackId).Trim()
        $script:Config.fisPackId = if ([string]::IsNullOrWhiteSpace($fp)) { "auto" } else { $fp }
    }
    if ($null -ne $body.PSObject.Properties["fisGong"]) {
        $fg = ([string]$body.fisGong).Trim()
        $script:Config.fisGong = if ([string]::IsNullOrWhiteSpace($fg)) { "auto" } else { $fg }
    }
    if ($null -ne $body.PSObject.Properties["fisDspMode"]) {
        $fd = ([string]$body.fisDspMode).Trim().ToLowerInvariant()
        $script:Config.fisDspMode = if ([string]::IsNullOrWhiteSpace($fd)) { "pa" } else { $fd }
    }
    if ($null -ne $body.PSObject.Properties["fisVolume"]) {
        try {
            $fv = [int][math]::Round([double]$body.fisVolume)
            $script:Config.fisVolume = [math]::Max(0, [math]::Min(100, $fv))
        } catch {}
    }
    if ($null -ne $body.PSObject.Properties["fisTriggerDistM"]) {
        try {
            $ftd = [int][math]::Round([double]$body.fisTriggerDistM)
            $script:Config.fisTriggerDistM = [math]::Max(150, [math]::Min(3000, $ftd))
        } catch {}
    }
    if ($null -ne $body.PSObject.Properties["fisSbahnTriggerDistM"]) {
        try {
            $fstd = [int][math]::Round([double]$body.fisSbahnTriggerDistM)
            $script:Config.fisSbahnTriggerDistM = [math]::Max(150, [math]::Min(2000, $fstd))
        } catch {}
    }
    if ($null -ne $body.PSObject.Properties["fisAutoWelcome"])       { $script:Config.fisAutoWelcome       = [bool]$body.fisAutoWelcome }
    if ($null -ne $body.PSObject.Properties["fisTtsMode"]) {
        $ftm = ([string]$body.fisTtsMode).Trim().ToLowerInvariant()
        if ($ftm -eq "disabled" -or $ftm -eq "none") { $ftm = "off" }
        elseif ($ftm -eq "tts") { $ftm = "tts-only" }
        if ($ftm -ne "fallback" -and $ftm -ne "tts-only" -and $ftm -ne "off") { $ftm = "fallback" }
        $script:Config.fisTtsMode = $ftm
    }
    if ($null -ne $body.PSObject.Properties["fisTtsVoice"]) {
        $ftv = ([string]$body.fisTtsVoice).Trim()
        $script:Config.fisTtsVoice = if ([string]::IsNullOrWhiteSpace($ftv)) { "auto" } else { $ftv }
    }
    if ($null -ne $body.PSObject.Properties["fisTtsRate"]) {
        try {
            $ftr = [int][math]::Round([double]$body.fisTtsRate)
            $script:Config.fisTtsRate = [math]::Max(-3, [math]::Min(3, $ftr))
        } catch {}
    }
    if ($null -ne $body.PSObject.Properties["fisTtsLang"]) {
        $ftl = ([string]$body.fisTtsLang).Trim().ToLowerInvariant()
        if ($ftl -like "de*") { $ftl = "de" }
        elseif ($ftl -like "en*") { $ftl = "en" }
        else { $ftl = "auto" }
        $script:Config.fisTtsLang = $ftl
    }
    if ($null -ne $body.PSObject.Properties["fisPiperDir"]) {
        $fpd = ([string]$body.fisPiperDir).Trim().Trim('"')
        $script:Config.fisPiperDir = $fpd
    }
    if ($tswChanged -and $null -ne $script:TswBridge) {
        $script:TswBridge.Configure([string]$script:Config.tswHost, [int]$script:Config.tswPort, [string]$script:Config.tswApiKey, ($script:Config.gameMode -ne "off"))
    }
}

function Get-ConfiguredTswPakDir {
    if ($null -ne $script:Config -and $script:Config.Contains("tswPakDir")) {
        $v = [string]$script:Config["tswPakDir"]
        if (-not [string]::IsNullOrWhiteSpace($v)) { return $v.Trim().Trim('"') }
    }
    return ""
}

function Get-AppPublicConfig_tsw_ebula($pubCfg) {
    $pubCfg["gameMode"]       = [string]$script:Config.gameMode
    $pubCfg["tswHost"]        = [string]$script:Config.tswHost
    $pubCfg["tswPort"]        = [int]$script:Config.tswPort
    $pubCfg["hasTswApiKey"]   = (-not [string]::IsNullOrWhiteSpace($script:Config.tswApiKey))
    $pubCfg["ebulaNightMode"] = [bool]$script:Config.ebulaNightMode
    $pubCfg["ebulaUseMph"]    = [bool]$script:Config.ebulaUseMph
    $pubCfg["ebulaUseMiles"]  = [bool]$script:Config.ebulaUseMiles
    $pubCfg["ebulaShowTacho"] = [bool]$script:Config.ebulaShowTacho
    $pubCfg["ebulaSwapTacho"]       = [bool]$script:Config.ebulaSwapTacho
    $pubCfg["ebulaRetroMode"]       = [bool]$script:Config.ebulaRetroMode
    $pubCfg["ebulaAlarmsEnabled"]   = [bool]$script:Config.ebulaAlarmsEnabled
    $pubCfg["ebulaAlarmVolume"]     = [int]$script:Config.ebulaAlarmVolume
    $pubCfg["ebulaAlarmOverspeed"]  = [bool]$script:Config.ebulaAlarmOverspeed
    $pubCfg["ebulaAlarmSignal"]     = [bool]$script:Config.ebulaAlarmSignal
    $pubCfg["ebulaAlarmDoors"]      = [bool]$script:Config.ebulaAlarmDoors
    $pubCfg["ebulaAlarmProtection"] = [bool]$script:Config.ebulaAlarmProtection
    $pubCfg["ebulaAlarmSpeedDrop"]  = [bool]$script:Config.ebulaAlarmSpeedDrop
    $pubCfg["ebulaRouteId"]   = [string]$script:Config.ebulaRouteId
    $pubCfg["ebulaAutoSifa"]  = [bool]$script:Config.ebulaAutoSifa
    $pubCfg["ebulaAutoPak"]   = [bool]$script:Config.ebulaAutoPak
    $pubCfg["ebulaDebugMode"] = [bool]$script:Config.ebulaDebugMode
    $pubCfg["tswPakDir"]      = [string]$script:Config.tswPakDir
    $pubCfg["fisEnabled"]           = [bool]$script:Config.fisEnabled
    $pubCfg["fisAutoTrigger"]       = [bool]$script:Config.fisAutoTrigger
    $pubCfg["fisPackId"]            = [string]$script:Config.fisPackId
    $pubCfg["fisGong"]              = [string]$script:Config.fisGong
    $pubCfg["fisDspMode"]           = [string]$script:Config.fisDspMode
    $pubCfg["fisVolume"]            = [int]$script:Config.fisVolume
    $pubCfg["fisTriggerDistM"]      = [int]$script:Config.fisTriggerDistM
    $pubCfg["fisSbahnTriggerDistM"] = [int]$script:Config.fisSbahnTriggerDistM
    $pubCfg["fisAutoWelcome"]       = [bool]$script:Config.fisAutoWelcome
    $pubCfg["fisTtsMode"]           = [string]$script:Config.fisTtsMode
    $pubCfg["fisTtsVoice"]          = [string]$script:Config.fisTtsVoice
    $pubCfg["fisTtsRate"]           = [int]$script:Config.fisTtsRate
    $pubCfg["fisTtsLang"]           = [string]$script:Config.fisTtsLang
    $pubCfg["fisPiperDir"]          = [string]$script:Config.fisPiperDir
}

function Shutdown-App_tsw_ebula {
    if ($null -ne $script:TswBridge) { try { $script:TswBridge.Stop() } catch {} }
    if ($null -ne $script:FisPlayer) {
        try { $script:FisPlayer.Stop() } catch {}
        try { $script:FisPlayer.Dispose() } catch {}
        $script:FisPlayer = $null
    }
}