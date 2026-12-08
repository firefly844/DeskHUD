# DeskHUD App Backend: Kalender & Agenda (iCal .ics Feeds + Lokale Termine)
$script:CalendarAppDir = ""
$script:LocalEventsPath = ""
$script:IcsCachePath = ""
$script:IcsService = $null
$script:LocalEvents = New-Object System.Collections.Generic.List[object]
$script:LocalEventsVersion = 1
$script:CalendarEventsVersion = 1
$script:LastSeenIcsVersion = -1
$script:LastMergedLocalVersion = -1
$script:LastMergedIcsVersion = -1
$script:CachedIcsEvents = @()
$script:CachedFeedsStatus = @()
$script:CachedMergedEvents = @()
$script:LocalEventsJsonCache = "[]"

function Update-LocalEventsJsonCache {
    if ($null -eq $script:LocalEvents -or $script:LocalEvents.Count -eq 0) {
        $script:LocalEventsJsonCache = "[]"
        return
    }
    $arr = @($script:LocalEvents.ToArray())
    $json = ConvertTo-Json -InputObject $arr -Depth 6 -Compress
    if ([string]::IsNullOrWhiteSpace($json)) { $json = "[]" }
    $script:LocalEventsJsonCache = $json
}

function Sync-CalendarEventsVersion {
    if ($null -eq $script:IcsService) { return }
    $icsVer = $script:IcsService.GetEventsVersion()
    if ($script:LastSeenIcsVersion -ne -1 -and $icsVer -ne $script:LastSeenIcsVersion) {
        $script:CalendarEventsVersion++
    }
    $script:LastSeenIcsVersion = $icsVer
}

function ConvertTo-CalendarFeedList($rawFeeds) {
    $list = New-Object System.Collections.Generic.List[object]
    if ($null -eq $rawFeeds) { return ,($list.ToArray()) }

    $items = if ($rawFeeds -is [System.Collections.IEnumerable] -and -not ($rawFeeds -is [string]) -and -not ($rawFeeds -is [System.Collections.IDictionary])) {
        $rawFeeds
    } else {
        @($rawFeeds)
    }

    $idx = 0
    foreach ($f in $items) {
        if ($null -eq $f) { continue }
        $idx++
        $url = if ($null -ne $f.url) { ([string]$f.url).Trim() } else { "" }
        $id = if ($null -ne $f.id -and -not [string]::IsNullOrWhiteSpace([string]$f.id)) { ([string]$f.id).Trim() } else { "feed-$idx" }
        $name = if ($null -ne $f.name -and -not [string]::IsNullOrWhiteSpace([string]$f.name)) { ([string]$f.name).Trim() } else { $id }
        $color = if ($null -ne $f.color -and -not [string]::IsNullOrWhiteSpace([string]$f.color)) { ([string]$f.color).Trim() } else { "#38bdf8" }
        $enabled = if ($null -ne $f.enabled) { [bool]$f.enabled } else { $true }

        $list.Add([ordered]@{
            id      = $id
            name    = $name
            url     = $url
            color   = $color
            enabled = $enabled
        })
    }
    return ,($list.ToArray())
}

function ConvertTo-NormalizedLocalEvent($raw, [string]$fallbackId = "") {
    if ($null -eq $raw) { return $null }

    $title = if ($null -ne $raw.title) { ([string]$raw.title).Trim() } else { "" }
    if ([string]::IsNullOrWhiteSpace($title)) { return $null }

    $dateRaw = if ($null -ne $raw.date) { ([string]$raw.date).Trim() } else { "" }
    $dateParsed = [DateTime]::MinValue
    if (-not [DateTime]::TryParseExact($dateRaw, "yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None, [ref]$dateParsed)) {
        return $null
    }
    $dateStr = $dateParsed.ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)

    $allDay = if ($null -ne $raw.allDay) { [bool]$raw.allDay } else { $false }

    $endDateStr = $dateStr
    $endDateRaw = if ($null -ne $raw.endDate) { ([string]$raw.endDate).Trim() } else { "" }
    if (-not [string]::IsNullOrWhiteSpace($endDateRaw)) {
        $endDateParsed = [DateTime]::MinValue
        if ([DateTime]::TryParseExact($endDateRaw, "yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None, [ref]$endDateParsed)) {
            if ($endDateParsed.Date -ge $dateParsed.Date) {
                $endDateStr = $endDateParsed.ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)
            }
        }
    }

    $startTimeStr = "00:00"
    $endTimeStr = "23:59"
    $startDt = $dateParsed.Date
    $endDt = $dateParsed.Date.AddDays(1)

    if ($allDay) {
        $endDateParsed2 = [DateTime]::ParseExact($endDateStr, "yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)
        $endDt = $endDateParsed2.Date.AddDays(1)
    } else {
        $stRaw = if ($null -ne $raw.startTime) { ([string]$raw.startTime).Trim() } else { "" }
        if ([string]::IsNullOrWhiteSpace($stRaw)) { $stRaw = "09:00" }
        $stSpan = [TimeSpan]::Zero
        if (-not [TimeSpan]::TryParseExact($stRaw, "hh\:mm", [System.Globalization.CultureInfo]::InvariantCulture, [ref]$stSpan)) {
            if (-not [TimeSpan]::TryParseExact($stRaw, "h\:mm", [System.Globalization.CultureInfo]::InvariantCulture, [ref]$stSpan)) {
                return $null
            }
        }
        $startTimeStr = ("{0:00}:{1:00}" -f $stSpan.Hours, $stSpan.Minutes)

        $etRaw = if ($null -ne $raw.endTime) { ([string]$raw.endTime).Trim() } else { "" }
        if ([string]::IsNullOrWhiteSpace($etRaw)) { $etRaw = $startTimeStr }
        $etSpan = [TimeSpan]::Zero
        if (-not [TimeSpan]::TryParseExact($etRaw, "hh\:mm", [System.Globalization.CultureInfo]::InvariantCulture, [ref]$etSpan)) {
            if (-not [TimeSpan]::TryParseExact($etRaw, "h\:mm", [System.Globalization.CultureInfo]::InvariantCulture, [ref]$etSpan)) {
                return $null
            }
        }
        $endTimeStr = ("{0:00}:{1:00}" -f $etSpan.Hours, $etSpan.Minutes)

        $startDt = $dateParsed.Date.Add($stSpan)
        $endDateParsed3 = [DateTime]::ParseExact($endDateStr, "yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)
        $endDt = $endDateParsed3.Date.Add($etSpan)
        if ($endDt -lt $startDt) {
            $endDt = $endDt.AddDays(1)
            $endDateStr = $endDt.ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)
        }
    }

    $id = if ($null -ne $raw.id -and -not [string]::IsNullOrWhiteSpace([string]$raw.id)) {
        ([string]$raw.id).Trim()
    } elseif (-not [string]::IsNullOrWhiteSpace($fallbackId)) {
        $fallbackId
    } else {
        "loc-" + [Guid]::NewGuid().ToString("N").Substring(0, 12)
    }

    $color = if ($null -ne $raw.color -and -not [string]::IsNullOrWhiteSpace([string]$raw.color)) { ([string]$raw.color).Trim() } else { "#38bdf8" }
    $location = if ($null -ne $raw.location) { ([string]$raw.location).Trim() } else { "" }
    $notes = if ($null -ne $raw.notes) { [string]$raw.notes } else { "" }
    $done = if ($null -ne $raw.done) { [bool]$raw.done } else { $false }

    $startOff = New-Object DateTimeOffset([DateTime]::SpecifyKind($startDt, [System.DateTimeKind]::Local))
    $endOff = New-Object DateTimeOffset([DateTime]::SpecifyKind($endDt, [System.DateTimeKind]::Local))

    return [ordered]@{
        id        = $id
        uid       = $id
        feedId    = ""
        feedName  = ""
        source    = "local"
        title     = $title
        date      = $dateStr
        endDate   = $endDateStr
        startTime = $startTimeStr
        endTime   = $endTimeStr
        startIso  = $startOff.ToString("yyyy-MM-ddTHH:mm:sszzz", [System.Globalization.CultureInfo]::InvariantCulture)
        endIso    = $endOff.ToString("yyyy-MM-ddTHH:mm:sszzz", [System.Globalization.CultureInfo]::InvariantCulture)
        allDay    = $allDay
        color     = $color
        location  = $location
        notes     = $notes
        done      = $done
    }
}

function Load-LocalCalendarEvents {
    $script:LocalEvents.Clear()
    if ([string]::IsNullOrWhiteSpace($script:LocalEventsPath) -or -not (Test-Path $script:LocalEventsPath)) {
        return
    }
    try {
        $rawText = [System.IO.File]::ReadAllText($script:LocalEventsPath, [System.Text.Encoding]::UTF8)
        if ([string]::IsNullOrWhiteSpace($rawText)) { return }
        $parsed = $rawText | ConvertFrom-Json
        if ($null -eq $parsed) { return }
        $items = if ($parsed -is [System.Array]) { $parsed } else { @($parsed) }
        foreach ($item in $items) {
            $norm = ConvertTo-NormalizedLocalEvent $item
            if ($null -ne $norm) {
                $script:LocalEvents.Add($norm)
            }
        }
    } catch {
        Write-Warning "Kalender: Konnte local-events.json nicht laden: $($_.Exception.Message)"
    }
    Update-LocalEventsJsonCache
}

function Save-LocalCalendarEvents {
    $arr = @($script:LocalEvents.ToArray())
    $compactJson = if ($arr.Count -eq 0) { "[]" } else { ConvertTo-Json -InputObject $arr -Depth 6 -Compress }
    if ([string]::IsNullOrWhiteSpace($compactJson)) { $compactJson = "[]" }
    $script:LocalEventsJsonCache = $compactJson

    if ([string]::IsNullOrWhiteSpace($script:LocalEventsPath)) { return }
    try {
        $json = ConvertTo-Json -InputObject $arr -Depth 6
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($script:LocalEventsPath, $json, $utf8NoBom)
    } catch {
        Write-Warning "Kalender: Konnte local-events.json nicht speichern: $($_.Exception.Message)"
    }
}

function Sync-CalendarIcsService([bool]$triggerSync = $false) {
    if ($null -eq $script:IcsService) { return }
    $refreshMin = [int]$script:Config.calendarRefreshMin
    if ($refreshMin -lt 5) { $refreshMin = 5 }
    if ($refreshMin -gt 120) { $refreshMin = 120 }
    $script:IcsService.Configure($script:IcsCachePath, $refreshMin)

    $feedsArr = ConvertTo-CalendarFeedList $script:Config.calendarFeeds
    $feedsJson = ConvertTo-Json -InputObject $feedsArr -Depth 5 -Compress
    $script:IcsService.SetFeedsJson($feedsJson, $triggerSync)
}

function Get-MergedCalendarData {
    $icsVer = 0
    $syncing = $false
    if ($null -ne $script:IcsService) {
        $icsVer = $script:IcsService.GetEventsVersion()
        $syncing = $script:IcsService.IsSyncing()
    }

    if ($icsVer -ne $script:LastMergedIcsVersion) {
        if ($null -ne $script:IcsService) {
            $snapJson = $script:IcsService.GetSnapshotJson()
            $snapObj = $snapJson | ConvertFrom-Json
            $icsList = New-Object System.Collections.Generic.List[object]
            if ($null -ne $snapObj -and $null -ne $snapObj.events) {
                foreach ($ev in $snapObj.events) {
                    $icsList.Add([ordered]@{
                        id        = [string]$ev.id
                        uid       = [string]$ev.uid
                        feedId    = [string]$ev.feedId
                        feedName  = [string]$ev.feedName
                        source    = "ics"
                        title     = [string]$ev.title
                        date      = [string]$ev.date
                        endDate   = [string]$ev.endDate
                        startTime = [string]$ev.startTime
                        endTime   = [string]$ev.endTime
                        startIso  = [string]$ev.startIso
                        endIso    = [string]$ev.endIso
                        allDay    = [bool]$ev.allDay
                        color     = [string]$ev.color
                        location  = [string]$ev.location
                        notes     = [string]$ev.notes
                        done      = [bool]$ev.done
                    })
                }
            }
            $script:CachedIcsEvents = @($icsList.ToArray())

            $statusList = New-Object System.Collections.Generic.List[object]
            if ($null -ne $snapObj -and $null -ne $snapObj.feedsStatus) {
                foreach ($fs in $snapObj.feedsStatus) {
                    $statusList.Add([ordered]@{
                        id       = [string]$fs.id
                        name     = [string]$fs.name
                        count    = [int]$fs.count
                        lastSync = [string]$fs.lastSync
                        error    = [string]$fs.error
                    })
                }
            }
            $script:CachedFeedsStatus = @($statusList.ToArray())
        }

        if ($script:LastSeenIcsVersion -ne -1 -and $icsVer -ne $script:LastSeenIcsVersion) {
            $script:CalendarEventsVersion++
        }
        $script:LastSeenIcsVersion = $icsVer
    }

    if ($icsVer -ne $script:LastMergedIcsVersion -or $script:LocalEventsVersion -ne $script:LastMergedLocalVersion) {
        $combined = New-Object System.Collections.Generic.List[object]
        foreach ($le in $script:LocalEvents) { $combined.Add($le) }
        foreach ($ie in $script:CachedIcsEvents) { $combined.Add($ie) }

        if ($combined.Count -gt 1) {
            $sorted = $combined | Sort-Object -Property `
                @{ Expression = { $_.date }; Ascending = $true }, `
                @{ Expression = { if ($_.allDay) { 0 } else { 1 } }; Ascending = $true }, `
                @{ Expression = { $_.startTime }; Ascending = $true }, `
                @{ Expression = { $_.title }; Ascending = $true }
            $outList = New-Object System.Collections.Generic.List[object]
            foreach ($sItem in $sorted) { $outList.Add($sItem) }
            $script:CachedMergedEvents = @($outList.ToArray())
        } else {
            $script:CachedMergedEvents = @($combined.ToArray())
        }

        $script:LastMergedIcsVersion = $icsVer
        $script:LastMergedLocalVersion = $script:LocalEventsVersion
    }

    return [ordered]@{
        eventsVersion = $script:CalendarEventsVersion
        events        = @($script:CachedMergedEvents)
        feedsStatus   = @($script:CachedFeedsStatus)
        syncing       = $syncing
    }
}

function Initialize-App_calendar([string]$appDir) {
    $script:CalendarAppDir = $appDir
    $script:LocalEventsPath = Join-Path $appDir "local-events.json"
    $script:IcsCachePath = Join-Path $appDir "ics-cache.json"

    Add-Type -AssemblyName System.Web.Extensions
    $csPath = Join-Path $appDir "IcsCalendarService.cs"
    if ((Test-Path $csPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.IcsCalendarService').Type) {
        $csCode = [System.IO.File]::ReadAllText($csPath, [System.Text.Encoding]::UTF8)
        Add-Type -TypeDefinition $csCode -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }

    if (-not $script:Config.Contains("calendarFeeds"))      { $script:Config["calendarFeeds"]      = @() }
    if (-not $script:Config.Contains("calendarWeekStart"))  { $script:Config["calendarWeekStart"]  = "mon" }
    if (-not $script:Config.Contains("calendarRefreshMin")) { $script:Config["calendarRefreshMin"] = 15 }

    $script:Config["calendarFeeds"] = ConvertTo-CalendarFeedList $script:Config["calendarFeeds"]
    $ws = ([string]$script:Config["calendarWeekStart"]).Trim().ToLowerInvariant()
    if (@("mon", "sun") -notcontains $ws) { $ws = "mon" }
    $script:Config["calendarWeekStart"] = $ws

    $rm = 15
    try { $rm = [int]$script:Config["calendarRefreshMin"] } catch { $rm = 15 }
    if ($rm -lt 5) { $rm = 5 }
    if ($rm -gt 120) { $rm = 120 }
    $script:Config["calendarRefreshMin"] = $rm

    Load-LocalCalendarEvents
    $script:LocalEventsVersion = 1
    $script:CalendarEventsVersion = 1
    $script:LastSeenIcsVersion = -1
    $script:LastMergedLocalVersion = -1
    $script:LastMergedIcsVersion = -1

    $script:IcsService = New-Object XeneonHud.IcsCalendarService
    Sync-CalendarIcsService $true
}

function Shutdown-App_calendar {
    if ($null -ne $script:IcsService) {
        try { $script:IcsService.Stop() } catch {}
        try { $script:IcsService.Dispose() } catch {}
        $script:IcsService = $null
    }
}

function Get-AppState_calendar($stateBag) {
    Sync-CalendarEventsVersion
    if ($null -ne $script:IcsService) {
        $stateBag["calendar"] = $script:IcsService.GetStateSummary(
            $script:LocalEventsJsonCache,
            [long]$script:LocalEventsVersion,
            [long]$script:CalendarEventsVersion
        )
        return
    }

    $stateBag["calendar"] = [ordered]@{
        eventsVersion = $script:CalendarEventsVersion
        todayCount    = 0
        upcomingCount = 0
        syncing       = $false
        nextEvent     = $null
        feedsStatus   = @()
    }
}

function Get-AppPublicConfig_calendar($pubCfg) {
    $pubCfg["calendarFeeds"]      = ConvertTo-CalendarFeedList $script:Config.calendarFeeds
    $pubCfg["calendarWeekStart"]  = [string]$script:Config.calendarWeekStart
    $pubCfg["calendarRefreshMin"] = [int]$script:Config.calendarRefreshMin
}

function Apply-AppConfig_calendar($body) {
    if ($null -eq $body) { return }
    $feedsChanged = $false
    $refreshChanged = $false

    if ($null -ne $body.PSObject.Properties["calendarWeekStart"]) {
        $ws = ([string]$body.calendarWeekStart).Trim().ToLowerInvariant()
        if (@("mon", "sun") -contains $ws) {
            $script:Config["calendarWeekStart"] = $ws
        } else {
            $script:Config["calendarWeekStart"] = "mon"
        }
    }

    if ($null -ne $body.PSObject.Properties["calendarRefreshMin"]) {
        $rm = 15
        try { $rm = [int]$body.calendarRefreshMin } catch { $rm = 15 }
        if ($rm -lt 5) { $rm = 5 }
        if ($rm -gt 120) { $rm = 120 }
        if ($rm -ne [int]$script:Config["calendarRefreshMin"]) {
            $refreshChanged = $true
        }
        $script:Config["calendarRefreshMin"] = $rm
    }

    if ($null -ne $body.PSObject.Properties["calendarFeeds"]) {
        $oldFeeds = ConvertTo-CalendarFeedList $script:Config.calendarFeeds
        $oldJson = ConvertTo-Json -InputObject $oldFeeds -Depth 5 -Compress
        $newFeeds = ConvertTo-CalendarFeedList $body.calendarFeeds
        $newJson = ConvertTo-Json -InputObject $newFeeds -Depth 5 -Compress
        $script:Config["calendarFeeds"] = $newFeeds
        if ($oldJson -ne $newJson) {
            $feedsChanged = $true
        }
    }

    if ($feedsChanged -or $refreshChanged) {
        Sync-CalendarIcsService $feedsChanged
    }
}

function Handle-AppRequest_calendar($req, $res, [string]$path) {
    if ($path -eq "/api/calendar/events" -and $req.Method -eq "GET") {
        Sync-CalendarEventsVersion
        if ($null -ne $script:IcsService) {
            $json = $script:IcsService.BuildEventsResponseJson(
                $script:LocalEventsJsonCache,
                [long]$script:LocalEventsVersion,
                [long]$script:CalendarEventsVersion
            )
            $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
            Send-Response $res 200 $bytes "application/json; charset=utf-8" "no-store"
            return $true
        }

        $data = Get-MergedCalendarData
        Send-Json $res ([ordered]@{
            ok            = $true
            eventsVersion = $data.eventsVersion
            events        = @($data.events)
            feedsStatus   = @($data.feedsStatus)
            syncing       = $data.syncing
        })
        return $true
    }

    if ($path -eq "/api/calendar/events" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        if ($null -eq $body) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Ungueltiger JSON-Body" }) 400
            return $true
        }

        $reqId = if ($null -ne $body.PSObject.Properties["id"] -and $null -ne $body.id) { ([string]$body.id).Trim() } else { "" }
        $existingIdx = -1
        if (-not [string]::IsNullOrWhiteSpace($reqId)) {
            for ($i = 0; $i -lt $script:LocalEvents.Count; $i++) {
                if ($script:LocalEvents[$i].id -eq $reqId) {
                    $existingIdx = $i
                    break
                }
            }
        }

        $norm = ConvertTo-NormalizedLocalEvent $body $reqId
        if ($null -eq $norm) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Titel und gueltiges Datum (yyyy-MM-dd) sowie gueltige Uhrzeit (HH:mm) erforderlich" }) 400
            return $true
        }

        if ($existingIdx -ge 0) {
            if ($null -eq $body.PSObject.Properties["done"]) {
                $norm["done"] = [bool]$script:LocalEvents[$existingIdx].done
            }
            $script:LocalEvents[$existingIdx] = $norm
        } else {
            $script:LocalEvents.Add($norm)
        }

        Save-LocalCalendarEvents
        $script:LocalEventsVersion++
        $script:CalendarEventsVersion++

        Send-Json $res ([ordered]@{
            ok            = $true
            event         = $norm
            eventsVersion = $script:CalendarEventsVersion
        })
        return $true
    }

    if ($path -eq "/api/calendar/events/delete" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        $reqId = if ($null -ne $body -and $null -ne $body.id) { ([string]$body.id).Trim() } else { "" }
        if ([string]::IsNullOrWhiteSpace($reqId)) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Parameter 'id' erforderlich" }) 400
            return $true
        }

        $removed = $false
        for ($i = $script:LocalEvents.Count - 1; $i -ge 0; $i--) {
            if ($script:LocalEvents[$i].id -eq $reqId) {
                $script:LocalEvents.RemoveAt($i)
                $removed = $true
                break
            }
        }

        if (-not $removed) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Termin nicht gefunden" }) 404
            return $true
        }

        Save-LocalCalendarEvents
        $script:LocalEventsVersion++
        $script:CalendarEventsVersion++

        Send-Json $res ([ordered]@{
            ok            = $true
            eventsVersion = $script:CalendarEventsVersion
        })
        return $true
    }

    if ($path -eq "/api/calendar/events/toggle-done" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        $reqId = if ($null -ne $body -and $null -ne $body.id) { ([string]$body.id).Trim() } else { "" }
        if ([string]::IsNullOrWhiteSpace($reqId)) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Parameter 'id' erforderlich" }) 400
            return $true
        }

        $targetIdx = -1
        for ($i = 0; $i -lt $script:LocalEvents.Count; $i++) {
            if ($script:LocalEvents[$i].id -eq $reqId) {
                $targetIdx = $i
                break
            }
        }

        if ($targetIdx -lt 0) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Termin nicht gefunden" }) 404
            return $true
        }

        $ev = $script:LocalEvents[$targetIdx]
        if ($null -ne $body.PSObject.Properties["done"] -and $null -ne $body.done) {
            $ev["done"] = [bool]$body.done
        } else {
            $ev["done"] = -not [bool]$ev["done"]
        }

        Save-LocalCalendarEvents
        $script:LocalEventsVersion++
        $script:CalendarEventsVersion++

        Send-Json $res ([ordered]@{
            ok            = $true
            event         = $ev
            eventsVersion = $script:CalendarEventsVersion
        })
        return $true
    }

    if ($path -eq "/api/calendar/refresh" -and $req.Method -eq "POST") {
        if ($null -ne $script:IcsService) {
            $script:IcsService.TriggerRefresh()
        }
        Send-Json $res ([ordered]@{
            ok      = $true
            syncing = $true
        })
        return $true
    }

    return $false
}
