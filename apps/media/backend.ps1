# Xeneon Edge HUD App Backend: Media & YouTube (SMTC + YouTubeDetector)
$script:MediaAppDir = ""
$script:SmtcAvailable = $false
$script:SmtcManager = $null
$script:SmtcError = ""

function Initialize-App_media([string]$appDir) {
    $script:MediaAppDir = $appDir
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes

    # WinRT SMTC types (must load AFTER System.Runtime.WindowsRuntime!)
    try {
        $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
        $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
        $null = [Windows.Storage.Streams.IRandomAccessStreamReference,Windows.Storage.Streams,ContentType=WindowsRuntime]
        $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
        $null = [Windows.Storage.Streams.IInputStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
        $null = [Windows.Storage.Streams.IContentTypeProvider,Windows.Storage.Streams,ContentType=WindowsRuntime]
        $script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
        })[0]
        $script:OpenReadMethod = [Windows.Storage.Streams.IRandomAccessStreamReference].GetMethod('OpenReadAsync')
        $script:ContentTypeProp = [Windows.Storage.Streams.IContentTypeProvider].GetProperty('ContentType')
        $script:AsStreamForReadMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [type[]]@([Windows.Storage.Streams.IInputStream]))
        $script:DisposeMethod = [System.IDisposable].GetMethod('Dispose')
        $script:SmtcAvailable = $true
        $script:SmtcError = ""
    } catch {
        $script:SmtcAvailable = $false
        $script:SmtcError = $_.Exception.Message
    }

    $ytCsPath = Join-Path $appDir "YouTubeDetector.cs"
    if ((Test-Path $ytCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.YouTubeDetector').Type) {
        $ytCs = Get-Content -Path $ytCsPath -Raw
        Add-Type -TypeDefinition $ytCs -Language CSharp -ReferencedAssemblies @("UIAutomationClient", "UIAutomationTypes", "WindowsBase")
    }
    if (-not $script:Config.Contains("autoYouTubeVideo")) { $script:Config["autoYouTubeVideo"] = $false }
    if (-not $script:Config.Contains("showAudioBars"))    { $script:Config["showAudioBars"] = $true }
}
function Invoke-WinRtAwait($WinRtTask, $ResultType) {
    $asTask = $script:AsTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    return $netTask.GetAwaiter().GetResult()
}

function Ensure-SmtcManager {
    if (-not $script:SmtcAvailable) { return $null }
    if ($null -ne $script:SmtcManager) { return $script:SmtcManager }
    try {
        $script:SmtcManager = Invoke-WinRtAwait ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
        $script:SmtcError = ""
        return $script:SmtcManager
    } catch {
        $script:SmtcError = $_.Exception.Message
        return $null
    }
}

$script:SelectedSessionId = ""
$script:ArtCache = @{}        # key -> @{ bytes = byte[]; contentType = "image/jpeg" }
$script:LastArtKey = ""
$script:ArtSha256 = [System.Security.Cryptography.SHA256]::Create()

function Get-FriendlyAppName([string]$aumid) {
    if ([string]::IsNullOrWhiteSpace($aumid)) { return @{ name = "Media"; process = "" } }
    $low = $aumid.ToLowerInvariant()
    if ($low -like "*spotify*") { return @{ name = "Spotify"; process = "Spotify" } }
    if ($low -like "*chrome*") { return @{ name = "Chrome"; process = "chrome" } }
    if ($low -like "*msedge*" -or $low -like "*edge*") { return @{ name = "Edge"; process = "msedge" } }
    if ($low -like "*firefox*" -or $low -eq "308046b0af4a39cb" -or $low -eq "e7cf176e110c211b") { return @{ name = "Firefox"; process = "firefox" } }
    if ($low -like "*brave*") { return @{ name = "Brave"; process = "brave" } }
    if ($low -like "*opera*") { return @{ name = "Opera"; process = "opera" } }
    if ($low -like "*vivaldi*") { return @{ name = "Vivaldi"; process = "vivaldi" } }
    if ($low -like "*zen*") { return @{ name = "Zen"; process = "zen" } }
    if ($low -like "*waterfox*") { return @{ name = "Waterfox"; process = "waterfox" } }
    if ($low -like "*librewolf*") { return @{ name = "LibreWolf"; process = "librewolf" } }
    if ($low -like "*floorp*") { return @{ name = "Floorp"; process = "floorp" } }
    if ($low -like "*arc*") { return @{ name = "Arc"; process = "arc" } }
    if ($low -like "*chromium*") { return @{ name = "Chromium"; process = "chromium" } }
    if ($low -like "*applemusic*" -or $low -like "*apple*") { return @{ name = "Apple Music"; process = "AppleMusic" } }
    if ($low -like "*tidal*") { return @{ name = "TIDAL"; process = "TIDAL" } }
    if ($low -like "*vlc*") { return @{ name = "VLC"; process = "vlc" } }
    if ($low -like "*foobar*") { return @{ name = "foobar2000"; process = "foobar2000" } }
    if ($low -like "*youtubemusic*" -or $low -like "*ytmdesktop*") { return @{ name = "YouTube Music"; process = "YouTube Music" } }
    if ($low -like "*musicbee*") { return @{ name = "MusicBee"; process = "MusicBee" } }
    if ($low -like "*zune*" -or $low -like "*mediaplayer*") { return @{ name = "Media Player"; process = "Microsoft.Media.Player" } }

    $clean = ($aumid -split '!' | Select-Object -First 1)
    $clean = [System.IO.Path]::GetFileNameWithoutExtension($clean)
    return @{ name = $clean; process = $clean }
}

function Read-ThumbnailBytes($thumbRef) {
    if ($null -eq $thumbRef) { return $null }
    $stream = $null
    $netStream = $null
    $ms = $null
    try {
        $openOp = $script:OpenReadMethod.Invoke($thumbRef, $null)
        $stream = Invoke-WinRtAwait $openOp ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) { return $null }

        $ct = ""
        try { $ct = [string]$script:ContentTypeProp.GetValue($stream) } catch {}

        $netStream = $script:AsStreamForReadMethod.Invoke($null, @($stream))
        $ms = New-Object System.IO.MemoryStream
        $netStream.CopyTo($ms)
        $bytes = $ms.ToArray()
        if ($null -eq $bytes -or $bytes.Length -eq 0) { return $null }

        if ([string]::IsNullOrWhiteSpace($ct)) {
            if ($bytes.Length -ge 4 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47) {
                $ct = "image/png"
            } elseif ($bytes.Length -ge 4 -and $bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49 -and $bytes[2] -eq 0x46 -and $bytes[3] -eq 0x46) {
                $ct = "image/webp"
            } else {
                $ct = "image/jpeg"
            }
        }
        return @{ bytes = $bytes; contentType = $ct }
    } catch {
        return $null
    } finally {
        if ($null -ne $ms) { try { $ms.Dispose() } catch {} }
        if ($null -ne $netStream) { try { $netStream.Dispose() } catch {} }
        if ($null -ne $stream) { try { $script:DisposeMethod.Invoke($stream, $null) } catch {} }
    }
}

function Get-MediaSnapshot {
    $mgr = Ensure-SmtcManager
    if ($null -eq $mgr) {
        return [ordered]@{
            available   = $false
            error       = $script:SmtcError
            hasSession  = $false
            sessions    = @()
            active      = $null
        }
    }

    $rawSessions = @()
    try {
        $rawSessions = @($mgr.GetSessions())
    } catch {
        return [ordered]@{
            available   = $true
            error       = $_.Exception.Message
            hasSession  = $false
            sessions    = @()
            active      = $null
        }
    }

    if ($rawSessions.Count -eq 0) {
        return [ordered]@{
            available   = $true
            error       = ""
            hasSession  = $false
            sessions    = @()
            active      = $null
        }
    }

    $currentSession = $null
    try { $currentSession = $mgr.GetCurrentSession() } catch {}
    $currentAumid = if ($null -ne $currentSession) { $currentSession.SourceAppUserModelId } else { "" }

    $sessionList = @()
    $activeObj = $null

    foreach ($s in $rawSessions) {
        try {
            $aumid = $s.SourceAppUserModelId
            $appInfo = Get-FriendlyAppName $aumid
            $pb = $s.GetPlaybackInfo()
            $status = $pb.PlaybackStatus.ToString()
            $playbackRate = 1.0
            try {
                if ($null -ne $pb.PlaybackRate) {
                    $prVal = [double]$pb.PlaybackRate
                    if ($prVal -gt 0.1 -and $prVal -le 4.0) {
                        $playbackRate = [math]::Round($prVal, 2)
                    }
                }
            } catch {
                $playbackRate = 1.0
            }
            $props = Invoke-WinRtAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $tl = $s.GetTimelineProperties()

            $title = if ($null -ne $props) { [string]$props.Title } else { "" }
            $artist = if ($null -ne $props) { [string]$props.Artist } else { "" }
            $album = if ($null -ne $props) { [string]$props.AlbumTitle } else { "" }

            $artKey = ""
            if ($null -ne $props -and $null -ne $props.Thumbnail) {
                $rawKey = "$aumid|$title|$artist|$album"
                # Reused SHA256 instance
                $hashBytes = $script:ArtSha256.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($rawKey))
                $artKey = ([System.BitConverter]::ToString($hashBytes) -replace '-', '').Substring(0, 16).ToLowerInvariant()
                if (-not $script:ArtCache.ContainsKey($artKey)) {
                    $img = Read-ThumbnailBytes $props.Thumbnail
                    if ($null -ne $img) {
                        if ($script:ArtCache.Count -gt 24) { $script:ArtCache.Clear() }
                        $script:ArtCache[$artKey] = $img
                    } else {
                        $artKey = ""
                    }
                }
            }

            $posSec = [math]::Max(0, [math]::Round($tl.Position.TotalSeconds, 2))
            $endSec = [math]::Max(0, [math]::Round($tl.EndTime.TotalSeconds, 2))
            $startSec = [math]::Max(0, [math]::Round($tl.StartTime.TotalSeconds, 2))
            $lastUpdatedMs = 0
            try {
                if ($tl.LastUpdatedTime.Year -gt 2000) {
                    $lastUpdatedMs = [long]$tl.LastUpdatedTime.ToUnixTimeMilliseconds()
                }
            } catch {}

            $ytMatch = [XeneonHud.YouTubeDetector]::Resolve($aumid, $appInfo.process, $title, $artist, $album)

            $item = [ordered]@{
                id            = $aumid
                appName       = if ($ytMatch.IsYouTube) { "YouTube" } else { $appInfo.name }
                processName   = $appInfo.process
                status        = $status
                playbackRate  = $playbackRate
                isPlaying     = ($status -eq "Playing")
                title         = $title
                artist        = $artist
                album         = $album
                artUrl        = if ($artKey) { "/api/art?key=$artKey" } else { "" }
                isYouTube     = [bool]$ytMatch.IsYouTube
                youtubeId     = [string]$ytMatch.VideoId
                youtubeSource = [string]$ytMatch.Source
                positionSec   = $posSec
                startSec      = $startSec
                durationSec   = $endSec
                lastUpdatedMs = $lastUpdatedMs
                canSeek       = ($endSec -gt 0)
            }
            $sessionList += $item

            if ($script:SelectedSessionId -and $aumid -eq $script:SelectedSessionId) {
                $activeObj = $item
            }
        } catch {
            # Skip transient session error
        }
    }

    if ($null -eq $activeObj -and $sessionList.Count -gt 0) {
        # Prefer currently playing session, then Windows current session, then first
        $activeObj = $sessionList | Where-Object { $_.isPlaying } | Select-Object -First 1
        if ($null -eq $activeObj -and $currentAumid) {
            $activeObj = $sessionList | Where-Object { $_.id -eq $currentAumid } | Select-Object -First 1
        }
        if ($null -eq $activeObj) {
            $activeObj = $sessionList[0]
        }
    }

    return [ordered]@{
        available  = $true
        error      = ""
        hasSession = ($null -ne $activeObj)
        sessions   = @($sessionList)
        active     = $activeObj
    }
}

function Invoke-MediaAction([string]$action, $positionSec, [string]$sessionId) {
    if ($action -eq "select") {
        $script:SelectedSessionId = [string]$sessionId
        return $true
    }

    $mgr = Ensure-SmtcManager
    $target = $null
    if ($null -ne $mgr) {
        try {
            $all = @($mgr.GetSessions())
            if ($script:SelectedSessionId) {
                $target = $all | Where-Object { $_.SourceAppUserModelId -eq $script:SelectedSessionId } | Select-Object -First 1
            }
            if ($null -eq $target) {
                $target = $all | Where-Object { $_.GetPlaybackInfo().PlaybackStatus.ToString() -eq "Playing" } | Select-Object -First 1
            }
            if ($null -eq $target) {
                $target = $mgr.GetCurrentSession()
            }
            if ($null -eq $target -and $all.Count -gt 0) {
                $target = $all[0]
            }
        } catch {}
    }

    if ($null -ne $target) {
        try {
            switch ($action) {
                "playpause" {
                    $null = Invoke-WinRtAwait ($target.TryTogglePlayPauseAsync()) ([bool])
                    return $true
                }
                "next" {
                    $null = Invoke-WinRtAwait ($target.TrySkipNextAsync()) ([bool])
                    return $true
                }
                "prev" {
                    $null = Invoke-WinRtAwait ($target.TrySkipPreviousAsync()) ([bool])
                    return $true
                }
                "seek" {
                    if ($null -ne $positionSec) {
                        $ticks = [long]([double]$positionSec * 10000000)
                        $null = Invoke-WinRtAwait ($target.TryChangePlaybackPositionAsync($ticks)) ([bool])
                        return $true
                    }
                }
            }
        } catch {}
    }

    # Hardware media key fallback
    if ($action -in @("playpause", "next", "prev", "stop")) {
        [XeneonHud.AudioBridge]::SendMediaKey($action)
        return $true
    }
    return $false
}


function Get-AppState_media($stateBag) {
    $m = Get-MediaSnapshot
    $stateBag["media"] = $m
}

function Apply-AppConfig_media($body) {
    if ($null -ne $body.PSObject.Properties["showAudioBars"])    { $script:Config.showAudioBars    = [bool]$body.showAudioBars }
    if ($null -ne $body.PSObject.Properties["autoYouTubeVideo"]) { $script:Config.autoYouTubeVideo = [bool]$body.autoYouTubeVideo }
}

function Get-AppPublicConfig_media($pubCfg) {
    $pubCfg["showAudioBars"]    = [bool]$script:Config.showAudioBars
    $pubCfg["autoYouTubeVideo"] = [bool]$script:Config.autoYouTubeVideo
}

function Handle-AppRequest_media($req, $res, [string]$path) {
    if ($path -eq "/api/art" -and $req.Method -eq "GET") {
        $key = if ($req.Query.ContainsKey("key")) { $req.Query["key"] } else { "" }
        if ($key -and $script:ArtCache.ContainsKey($key)) {
            $art = $script:ArtCache[$key]
            Send-Response $res 200 $art.bytes $art.contentType "public, max-age=3600"
        } else {
            Send-Response $res 404 ([byte[]]@()) "text/plain"
        }
        return $true
    }
    if ($path -eq "/api/media/action" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        $ok = Invoke-MediaAction ([string]$body.action) $body.positionSec ([string]$body.sessionId)
        Send-Json $res ([ordered]@{ ok = $ok })
        return $true
    }
    return $false
}

function Shutdown-App_media { }