# Xeneon Edge HUD App Backend: Discord Voice & RPC
$script:DiscordAppDir = ""
$script:DiscordRpc = $null

function Initialize-App_discord([string]$appDir) {
    $script:DiscordAppDir = $appDir
    Add-Type -AssemblyName System.Web.Extensions
    $discordCsPath = Join-Path $appDir "DiscordIpcBridge.cs"
    if ((Test-Path $discordCsPath) -and -not ([System.Management.Automation.PSTypeName]'XeneonHud.DiscordIpcClient').Type) {
        $discordCs = Get-Content -Path $discordCsPath -Raw
        Add-Type -TypeDefinition $discordCs -Language CSharp -ReferencedAssemblies @("System.Web.Extensions")
    }
    if (-not $script:Config.Contains("discordMode"))  { $script:Config["discordMode"]  = "auto" }
    if (-not $script:Config.Contains("streamkitUrl")) { $script:Config["streamkitUrl"] = "" }
    if (-not $script:Config.Contains("clientId"))     { $script:Config["clientId"]     = "" }
    if (-not $script:Config.Contains("clientSecret")) { $script:Config["clientSecret"] = "" }

    $script:DiscordRpc = New-Object XeneonHud.DiscordIpcClient($TokenPath)
    if (-not [string]::IsNullOrWhiteSpace($script:Config.clientId)) {
        $script:DiscordRpc.Configure($script:Config.clientId, $script:Config.clientSecret, "", $true)
    }
}

function Get-DiscordSnapshot {
    $running = $false
    $windowTitle = ""
    $processName = ""
    try {
        $procs = Get-Process | Where-Object { $_.ProcessName -match '^(Discord|DiscordPTB|DiscordCanary|Vesktop)$' }
        if ($procs) {
            $running = $true
            $withTitle = $procs | Where-Object { -not [string]::IsNullOrWhiteSpace($_.MainWindowTitle) } | Select-Object -First 1
            if ($withTitle) {
                $windowTitle = $withTitle.MainWindowTitle
                $processName = $withTitle.ProcessName
            } else {
                $processName = ($procs | Select-Object -First 1).ProcessName
            }
        }
    } catch {}

    $rpc = $script:DiscordRpc.GetSnapshot()
    $participants = @()
    if ($null -ne $rpc.participants) {
        foreach ($p in $rpc.participants) {
            $participants += [ordered]@{
                id        = $p.id
                username  = $p.username
                nick      = $p.nick
                avatarUrl = $p.avatarUrl
                mute      = $p.mute
                deaf      = $p.deaf
                selfMute  = $p.selfMute
                selfDeaf  = $p.selfDeaf
                speaking  = $p.speaking
            }
        }
    }

    return [ordered]@{
        running       = $running
        processName   = $processName
        windowTitle   = $windowTitle
        rpc           = [ordered]@{
            enabled       = $rpc.enabled
            connected     = $rpc.connected
            authenticated = $rpc.authenticated
            status        = $rpc.status
            error         = $rpc.error
            selfId        = $rpc.selfId
            selfName      = $rpc.selfName
            selfAvatar    = $rpc.selfAvatar
            mute          = $rpc.mute
            deaf          = $rpc.deaf
            channelId     = $rpc.channelId
            channelName   = $rpc.channelName
            guildId       = $rpc.guildId
            guildName     = $rpc.guildName
            participants  = @($participants)
        }
    }
}

function Get-AppState_discord($stateBag) {
    $stateBag["discord"] = Get-DiscordSnapshot
}

function Apply-AppConfig_discord($body) {
    $rpcChanged = $false
    if ($null -ne $body.PSObject.Properties["discordMode"])  { $script:Config.discordMode  = [string]$body.discordMode }
    if ($null -ne $body.PSObject.Properties["streamkitUrl"]) { $script:Config.streamkitUrl = ([string]$body.streamkitUrl).Trim() }
    if ($null -ne $body.PSObject.Properties["clientId"]) {
        $newCid = ([string]$body.clientId).Trim()
        if ($newCid -ne $script:Config.clientId) { $rpcChanged = $true }
        $script:Config.clientId = $newCid
    }
    if ($null -ne $body.PSObject.Properties["clientSecret"]) {
        $newSec = ([string]$body.clientSecret).Trim()
        if ($newSec -ne "" -and $newSec -ne $script:Config.clientSecret) {
            $script:Config.clientSecret = $newSec
            $rpcChanged = $true
        }
    }
    if ($null -ne $script:DiscordRpc) {
        $snapNow = $script:DiscordRpc.GetSnapshot()
        if ($rpcChanged -or (-not $snapNow.authenticated -and -not [string]::IsNullOrWhiteSpace($script:Config.clientId) -and -not [string]::IsNullOrWhiteSpace($script:Config.clientSecret))) {
            $script:DiscordRpc.Configure($script:Config.clientId, $script:Config.clientSecret, "", $true)
        }
    }
}

function Get-AppPublicConfig_discord($pubCfg) {
    $pubCfg["discordMode"]     = $script:Config.discordMode
    $pubCfg["streamkitUrl"]    = $script:Config.streamkitUrl
    $pubCfg["clientId"]        = $script:Config.clientId
    $pubCfg["hasClientSecret"] = (-not [string]::IsNullOrWhiteSpace($script:Config.clientSecret))
}

function Handle-AppRequest_discord($req, $res, [string]$path) {
            if ($path -eq "/api/discord/action" -and $req.Method -eq "POST") {
                $body = Read-JsonBody $req
                $act = [string]$body.action
                $ok = $false
                switch ($act) {
                    "mute" {
                        $snap = $script:DiscordRpc.GetSnapshot()
                        if ($snap.authenticated) {
                            $targetMute = if ($null -ne $body.value) { [bool]$body.value } else { -not $snap.mute }
                            $ok = $script:DiscordRpc.SetVoiceSettings($targetMute, $null)
                        } else {
                            $mic = [XeneonHud.AudioBridge]::GetMicAudio()
                            $targetMute = if ($null -ne $body.value) { [bool]$body.value } else { -not $mic.Muted }
                            $ok = [XeneonHud.AudioBridge]::SetMicAudio($null, $targetMute)
                        }
                    }
                    "deafen" {
                        $snap = $script:DiscordRpc.GetSnapshot()
                        if ($snap.authenticated) {
                            $targetDeaf = if ($null -ne $body.value) { [bool]$body.value } else { -not $snap.deaf }
                            $ok = $script:DiscordRpc.SetVoiceSettings($null, $targetDeaf)
                        } else {
                            # Fallback: mute Discord app output + hardware mic together
                            $apps = [XeneonHud.AudioBridge]::GetAppSessions()
                            $dApp = $apps | Where-Object { $_.ProcessName -match '^(Discord|DiscordPTB|DiscordCanary|Vesktop)$' } | Select-Object -First 1
                            $targetDeaf = if ($null -ne $body.value) { [bool]$body.value } elseif ($null -ne $dApp) { -not $dApp.Muted } else { $true }
                            if ($null -ne $dApp) {
                                $null = [XeneonHud.AudioBridge]::SetAppAudio($dApp.ProcessName, $null, $targetDeaf)
                            }
                            $ok = [XeneonHud.AudioBridge]::SetMicAudio($null, $targetDeaf)
                        }
                    }
                    "leave" {
                        $ok = $script:DiscordRpc.LeaveVoiceChannel()
                    }
                    "focus" {
                        $ok = [XeneonHud.AudioBridge]::FocusProcessWindow(@("Discord", "DiscordPTB", "DiscordCanary", "Vesktop"))
                    }
                    "focus-media" {
                        $proc = [string]$body.processName
                        if ($proc) {
                            $ok = [XeneonHud.AudioBridge]::FocusProcessWindow(@($proc))
                        }
                    }
                    "reconnect" {
                        $script:DiscordRpc.Configure($script:Config.clientId, $script:Config.clientSecret, "", $true)
                        $ok = $true
                    }
                    "clear-token" {
                        if (Test-Path $TokenPath) { Remove-Item $TokenPath -Force -ErrorAction SilentlyContinue }
                        $script:DiscordRpc.Stop()
                        $ok = $true
                    }
                }
                Send-Json $res ([ordered]@{ ok = $ok })
                return $true
            }
    return $false
}

function Shutdown-App_discord {
    if ($null -ne $script:DiscordRpc) { try { $script:DiscordRpc.Stop() } catch {} }
}