# TSW Companion Backend Module 70: FIS Announcements, Pack Scanner & Audio API

$script:FisAudioExts = @(".mp3", ".wav", ".m4a", ".wma", ".flac", ".ogg")
$script:FisBuiltInGongs = @("db-3tone", "sbahn", "oebb", "sbb", "none")

function Normalize-FisKeyCore([string]$s, [bool]$stripParens) {
    if ([string]::IsNullOrWhiteSpace($s)) { return "" }
    $k = $s.Trim().ToLowerInvariant()
    $k = $k.Replace("ä", "ae").Replace("ö", "oe").Replace("ü", "ue").Replace("ß", "ss")

    $normD = $k.Normalize([System.Text.NormalizationForm]::FormD)
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $normD.ToCharArray()) {
        $cat = [System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch)
        if ($cat -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
            [void]$sb.Append($ch)
        }
    }
    $k = $sb.ToString().Normalize([System.Text.NormalizationForm]::FormC)

    if ($stripParens) {
        $k = [regex]::Replace($k, '\([^)]*\)', ' ')
    }
    $k = [regex]::Replace($k, 'hauptbahnhof', 'hbf')
    $k = [regex]::Replace($k, '(?<![a-z0-9])bahnhof(?![a-z0-9])', 'bf')
    $k = [regex]::Replace($k, '[^a-z0-9]+', '')
    return $k
}

function Normalize-FisKey([string]$s) {
    return (Normalize-FisKeyCore $s $true)
}

function Normalize-FisKeyKeepParens([string]$s) {
    return (Normalize-FisKeyCore $s $false)
}

function Get-FisPhraseKeyFromStem([string]$stem) {
    $norm = Normalize-FisKey $stem
    if ([string]::IsNullOrWhiteSpace($norm)) { return "" }

    $exactMap = @{
        "gong"                        = "gong"
        "chime"                       = "gong"
        "ding"                        = "gong"
        "dingdong"                    = "gong"
        "signalton"                   = "gong"
        "ansagegong"                  = "gong"
        "gongdefault"                 = "gong"
        "gongstandard"                = "gong"
        "naechsterhalt"               = "naechster_halt"
        "nextstop"                    = "naechster_halt"
        "nextstation"                 = "naechster_halt"
        "naechstestation"             = "naechster_halt"
        "naechster"                   = "naechster_halt"
        "ausstieglinks"               = "ausstieg_links"
        "exitonleft"                  = "ausstieg_links"
        "exitontheleft"               = "ausstieg_links"
        "exitleft"                    = "ausstieg_links"
        "doorleft"                    = "ausstieg_links"
        "doorsleft"                   = "ausstieg_links"
        "tuerenlinks"                 = "ausstieg_links"
        "ausstieginfahrtrichtunglinks" = "ausstieg_links"
        "ausstiegrechts"              = "ausstieg_rechts"
        "exitonright"                 = "ausstieg_rechts"
        "exitontheright"              = "ausstieg_rechts"
        "exitright"                   = "ausstieg_rechts"
        "doorright"                   = "ausstieg_rechts"
        "doorsright"                  = "ausstieg_rechts"
        "tuerenrechts"                = "ausstieg_rechts"
        "ausstieginfahrtrichtungrechts"= "ausstieg_rechts"
        "endhalt"                     = "endhalt"
        "endstation"                  = "endhalt"
        "terminates"                  = "endhalt"
        "terminus"                    = "endhalt"
        "finalstop"                   = "endhalt"
        "zugendet"                    = "endhalt"
        "zugendethier"                = "endhalt"
        "fahrtendet"                  = "endhalt"
        "dienstendet"                 = "endhalt"
        "ausstiegalletueren"          = "endhalt"
        "thisisthefinalstop"          = "endhalt"
        "laststop"                    = "endhalt"
        "begruessung"                 = "begruessung"
        "begrussung"                  = "begruessung"
        "willkommen"                  = "begruessung"
        "welcome"                     = "begruessung"
        "greeting"                    = "begruessung"
        "herzlichwillkommen"          = "begruessung"
        "verspaetung"                 = "verspaetung"
        "delay"                       = "verspaetung"
        "delayed"                     = "verspaetung"
        "verzoegerung"                = "verspaetung"
        "betriebsstoerung"            = "verspaetung"
        "signalhalt"                  = "signalhalt"
        "signal"                      = "signalhalt"
        "signalstop"                  = "signalhalt"
        "kurzerhalt"                  = "signalhalt"
        "rotesignal"                  = "signalhalt"
        "betriebshalt"                = "signalhalt"
        "streckenhalt"                = "signalhalt"
        "haltaufsignal"               = "signalhalt"
        "zurueckbleiben"              = "zurueckbleiben"
        "depart"                      = "zurueckbleiben"
        "standclear"                  = "zurueckbleiben"
        "doorsclosing"                = "zurueckbleiben"
        "tuerenschliessen"            = "zurueckbleiben"
        "abfahrt"                     = "zurueckbleiben"
        "bittezurueckbleiben"         = "zurueckbleiben"
        "einsteigenbitte"             = "zurueckbleiben"
    }
    if ($exactMap.ContainsKey($norm)) { return $exactMap[$norm] }
    if ($norm.StartsWith("gong") -or $norm.StartsWith("chime")) { return "gong" }
    return ""
}

function Get-FisGongVariantKey([string]$stem) {
    $low = if ([string]::IsNullOrWhiteSpace($stem)) { "" } else { $stem.Trim().ToLowerInvariant() }
    $low = $low -replace '^gong[_-]*', ''
    $low = $low -replace '^chime[_-]*', ''
    if ([string]::IsNullOrWhiteSpace($low)) { return "default" }
    return $low
}

function ConvertTo-FisStringList($val) {
    $out = New-Object 'System.Collections.Generic.List[string]'
    if ($null -eq $val) { return ,($out.ToArray()) }
    if ($val -is [string]) {
        if (-not [string]::IsNullOrWhiteSpace($val)) { $out.Add($val.Trim()) }
        return ,($out.ToArray())
    }
    if ($val -is [System.Collections.IEnumerable]) {
        foreach ($item in $val) {
            if ($null -ne $item) {
                $s = [string]$item
                if (-not [string]::IsNullOrWhiteSpace($s)) { $out.Add($s.Trim()) }
            }
        }
    }
    return ,($out.ToArray())
}

function Resolve-FisPackFile([string]$packDir, [string]$fileRef) {
    if ([string]::IsNullOrWhiteSpace($packDir) -or [string]::IsNullOrWhiteSpace($fileRef)) { return "" }
    $packRootFull = [System.IO.Path]::GetFullPath($packDir).TrimEnd('\') + '\'
    $cleanRef = ($fileRef.Trim() -replace '/', '\').TrimStart('\')
    $candidates = @(
        (Join-Path $packDir $cleanRef),
        (Join-Path (Join-Path $packDir "stations") $cleanRef),
        (Join-Path (Join-Path $packDir "phrases") $cleanRef)
    )
    foreach ($cand in $candidates) {
        try {
            $full = [System.IO.Path]::GetFullPath($cand)
            if ($full.StartsWith($packRootFull, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
                return $full
            }
        } catch {}
    }
    return ""
}

function Read-FisPackJson([string]$packJsonPath) {
    if (-not (Test-Path -LiteralPath $packJsonPath -PathType Leaf)) { return $null }
    try {
        $raw = [System.IO.File]::ReadAllText($packJsonPath, [System.Text.Encoding]::UTF8)
        if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
        $jss = New-Object System.Web.Script.Serialization.JavaScriptSerializer
        $jss.MaxJsonLength = 16 * 1024 * 1024
        return $jss.DeserializeObject($raw)
    } catch {
        return $null
    }
}

function Get-FisPacksCatalog {
    $packs = New-Object 'System.Collections.Generic.List[object]'
    if ([string]::IsNullOrWhiteSpace($script:AnnouncementsDir) -or -not (Test-Path -LiteralPath $script:AnnouncementsDir -PathType Container)) {
        return ,($packs.ToArray())
    }

    $dirs = Get-ChildItem -LiteralPath $script:AnnouncementsDir -Directory -ErrorAction SilentlyContinue | Sort-Object @{ Expression = { if ($_.Name -eq "_default") { 0 } else { 1 } } }, Name
    foreach ($dir in $dirs) {
        if ($dir.Name -ieq "_tts") { continue }
        $packDir = $dir.FullName
        $meta = Read-FisPackJson (Join-Path $packDir "pack.json")

        $packId = $dir.Name
        $packName = $dir.Name
        $packDesc = ""
        $defaultGong = ""
        $dlcIds = @()
        $routeIds = @()
        $trueTermini = @()
        $notTermini = @()
        $stationMapOut = [ordered]@{}
        $phrasesOverride = [ordered]@{}

        if ($null -ne $meta) {
            if ($meta.ContainsKey("id") -and -not [string]::IsNullOrWhiteSpace([string]$meta["id"])) { $packId = ([string]$meta["id"]).Trim() }
            if ($meta.ContainsKey("name") -and -not [string]::IsNullOrWhiteSpace([string]$meta["name"])) { $packName = ([string]$meta["name"]).Trim() }
            if ($meta.ContainsKey("description") -and $null -ne $meta["description"]) { $packDesc = [string]$meta["description"] }
            if ($meta.ContainsKey("defaultGong") -and $null -ne $meta["defaultGong"]) { $defaultGong = ([string]$meta["defaultGong"]).Trim() }
            if ($meta.ContainsKey("dlcIds"))      { $dlcIds      = ConvertTo-FisStringList $meta["dlcIds"] }
            if ($meta.ContainsKey("routeIds"))    { $routeIds    = ConvertTo-FisStringList $meta["routeIds"] }
            if ($meta.ContainsKey("trueTermini")) { $trueTermini = ConvertTo-FisStringList $meta["trueTermini"] }
            if ($meta.ContainsKey("notTermini"))  { $notTermini  = ConvertTo-FisStringList $meta["notTermini"] }

            if ($meta.ContainsKey("stationMap") -and $meta["stationMap"] -is [System.Collections.IDictionary]) {
                foreach ($sk in $meta["stationMap"].Keys) {
                    $sv = $meta["stationMap"][$sk]
                    if ($sv -is [string]) {
                        $stationMapOut[[string]$sk] = [ordered]@{ file = [string]$sv; mode = "modular" }
                    } elseif ($sv -is [System.Collections.IDictionary]) {
                        $fVal = if ($sv.Contains("file") -and $null -ne $sv["file"]) { [string]$sv["file"] } else { "" }
                        $mVal = if ($sv.Contains("mode") -and $null -ne $sv["mode"]) { ([string]$sv["mode"]).Trim().ToLowerInvariant() } else { "modular" }
                        if ($mVal -ne "full" -and $mVal -ne "modular") { $mVal = "modular" }
                        $stationMapOut[[string]$sk] = [ordered]@{ file = $fVal; mode = $mVal }
                    }
                }
            }
            if ($meta.ContainsKey("phrases") -and $meta["phrases"] -is [System.Collections.IDictionary]) {
                foreach ($pk in $meta["phrases"].Keys) {
                    $pv = [string]$meta["phrases"][$pk]
                    if (-not [string]::IsNullOrWhiteSpace($pv)) {
                        $phrasesOverride[[string]$pk] = $pv.Trim()
                    }
                }
            }
        }

        $phrasesMap = [ordered]@{}
        $gongsMap = [ordered]@{}
        $specialPhrases = New-Object 'System.Collections.Generic.List[object]'
        $specialSeen = New-Object 'System.Collections.Generic.HashSet[string]'([System.StringComparer]::OrdinalIgnoreCase)
        $stationsList = New-Object 'System.Collections.Generic.List[object]'
        $stationSeen = New-Object 'System.Collections.Generic.HashSet[string]'([System.StringComparer]::OrdinalIgnoreCase)

        $scanDirs = @(
            @{ Path = (Join-Path $packDir "phrases");  Prefix = "phrases/";  Kind = "phrases" },
            @{ Path = (Join-Path $packDir "stations"); Prefix = "stations/"; Kind = "stations" },
            @{ Path = $packDir;                        Prefix = "";          Kind = "root" }
        )

        foreach ($sd in $scanDirs) {
            if (-not (Test-Path -LiteralPath $sd.Path -PathType Container)) { continue }
            $files = Get-ChildItem -LiteralPath $sd.Path -File -ErrorAction SilentlyContinue | Sort-Object Name
            foreach ($f in $files) {
                $ext = $f.Extension.ToLowerInvariant()
                if ($script:FisAudioExts -notcontains $ext) { continue }

                $baseName = [System.IO.Path]::GetFileNameWithoutExtension($f.Name)
                $relPath = $sd.Prefix + $f.Name

                if ($sd.Kind -eq "phrases") {
                    $stdKey = Get-FisPhraseKeyFromStem $baseName
                    if ($stdKey -eq "gong") {
                        $gVar = Get-FisGongVariantKey $baseName
                        if (-not $gongsMap.Contains($gVar)) { $gongsMap[$gVar] = $relPath }
                        $gNorm = Normalize-FisKey $baseName
                        if ($gNorm -and -not $gongsMap.Contains($gNorm)) { $gongsMap[$gNorm] = $relPath }
                        if (-not $phrasesMap.Contains("gong")) { $phrasesMap["gong"] = $relPath }
                    } elseif (-not [string]::IsNullOrWhiteSpace($stdKey)) {
                        if (-not $phrasesMap.Contains($stdKey)) { $phrasesMap[$stdKey] = $relPath }
                    }
                    $spKey = if ($stdKey -and $stdKey -ne "gong") { $stdKey } else { Normalize-FisKey $baseName }
                    if ($spKey -and $specialSeen.Add($spKey + "|" + $relPath)) {
                        $specialPhrases.Add([ordered]@{
                            key        = $spKey
                            label      = $baseName
                            relPath    = $relPath
                            isStandard = (-not [string]::IsNullOrWhiteSpace($stdKey))
                        })
                    }
                } elseif ($sd.Kind -eq "stations") {
                    $isFull = ($baseName -match '([_-]full)$')
                    $stemClean = if ($isFull) { [regex]::Replace($baseName, '([_-]full)$', '', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase) } else { $baseName }
                    $sKey = Normalize-FisKey $stemClean
                    $sExactKey = Normalize-FisKeyKeepParens $stemClean
                    if (-not [string]::IsNullOrWhiteSpace($sKey) -and $stationSeen.Add($relPath)) {
                        $stationsList.Add([ordered]@{
                            key      = $sKey
                            exactKey = $sExactKey
                            name     = $stemClean
                            file     = $f.Name
                            relPath  = $relPath
                            isFull   = $isFull
                        })
                    }
                } else {
                    # Pack root: standard phrase/gong aliases go to phrases, others to stations
                    $stdKey = Get-FisPhraseKeyFromStem $baseName
                    if ($stdKey -eq "gong") {
                        $gVar = Get-FisGongVariantKey $baseName
                        if (-not $gongsMap.Contains($gVar)) { $gongsMap[$gVar] = $relPath }
                        $gNorm = Normalize-FisKey $baseName
                        if ($gNorm -and -not $gongsMap.Contains($gNorm)) { $gongsMap[$gNorm] = $relPath }
                        if (-not $phrasesMap.Contains("gong")) { $phrasesMap["gong"] = $relPath }
                    } elseif (-not [string]::IsNullOrWhiteSpace($stdKey)) {
                        if (-not $phrasesMap.Contains($stdKey)) { $phrasesMap[$stdKey] = $relPath }
                        if ($specialSeen.Add($stdKey + "|" + $relPath)) {
                            $specialPhrases.Add([ordered]@{
                                key        = $stdKey
                                label      = $baseName
                                relPath    = $relPath
                                isStandard = $true
                            })
                        }
                    } else {
                        $isFull = ($baseName -match '([_-]full)$')
                        $stemClean = if ($isFull) { [regex]::Replace($baseName, '([_-]full)$', '', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase) } else { $baseName }
                        $sKey = Normalize-FisKey $stemClean
                        $sExactKey = Normalize-FisKeyKeepParens $stemClean
                        if (-not [string]::IsNullOrWhiteSpace($sKey) -and $stationSeen.Add($relPath)) {
                            $stationsList.Add([ordered]@{
                                key      = $sKey
                                exactKey = $sExactKey
                                name     = $stemClean
                                file     = $f.Name
                                relPath  = $relPath
                                isFull   = $isFull
                            })
                        }
                    }
                }
            }
        }

        # Apply explicit phrases overrides from pack.json
        foreach ($pk in $phrasesOverride.Keys) {
            $resolvedOv = Resolve-FisPackFile $packDir $phrasesOverride[$pk]
            if (-not [string]::IsNullOrWhiteSpace($resolvedOv)) {
                $phrasesMap[$pk] = $phrasesOverride[$pk]
                if ($pk -eq "gong") {
                    if (-not $gongsMap.Contains("default")) { $gongsMap["default"] = $phrasesOverride[$pk] }
                } elseif ($specialSeen.Add($pk + "|" + $phrasesOverride[$pk])) {
                    $specialPhrases.Add([ordered]@{
                        key        = $pk
                        label      = $pk
                        relPath    = $phrasesOverride[$pk]
                        isStandard = $true
                    })
                }
            }
        }

        $packs.Add([ordered]@{
            id             = $packId
            folderName     = $dir.Name
            name           = $packName
            description    = $packDesc
            dlcIds         = @($dlcIds)
            routeIds       = @($routeIds)
            defaultGong    = $defaultGong
            phrases        = $phrasesMap
            gongs          = $gongsMap
            specialPhrases = $specialPhrases.ToArray()
            stations       = $stationsList.ToArray()
            stationMap     = $stationMapOut
            trueTermini    = @($trueTermini)
            notTermini     = @($notTermini)
            stationCount   = $stationsList.Count
            phraseCount    = $phrasesMap.Count
        })
    }

    return ,($packs.ToArray())
}

function Get-FisDefaultPack($packs) {
    if ($null -eq $packs) { return $null }
    foreach ($p in $packs) {
        if ($null -ne $p -and ($p.id -eq "_default" -or $p.folderName -eq "_default")) { return $p }
    }
    return $null
}

function Resolve-FisPack($packs, [string]$reqPackId, [string]$dlcId, [string]$routeId) {
    if ($null -eq $packs -or $packs.Count -eq 0) { return $null }
    $defPack = Get-FisDefaultPack $packs

    $rp = if ([string]::IsNullOrWhiteSpace($reqPackId)) { "auto" } else { $reqPackId.Trim() }
    if ($rp -ne "auto") {
        foreach ($p in $packs) {
            if ($p.id -ieq $rp -or $p.folderName -ieq $rp) { return $p }
        }
    }

    $rid = if ([string]::IsNullOrWhiteSpace($routeId)) { "" } else { $routeId.Trim() }
    if (-not [string]::IsNullOrWhiteSpace($rid)) {
        $ridNorm = Normalize-FisKey $rid
        foreach ($p in $packs) {
            if ($p.id -eq "_default") { continue }
            foreach ($pr in @($p.routeIds)) {
                if ([string]$pr -ieq $rid -or (Normalize-FisKey ([string]$pr)) -eq $ridNorm) { return $p }
            }
            if ($p.id -ieq $rid -or $p.folderName -ieq $rid) { return $p }
        }
    }

    $did = if ([string]::IsNullOrWhiteSpace($dlcId)) { "" } else { $dlcId.Trim() }
    if (-not [string]::IsNullOrWhiteSpace($did)) {
        foreach ($p in $packs) {
            if ($p.id -eq "_default") { continue }
            foreach ($pd in @($p.dlcIds)) {
                if ([string]$pd -ieq $did) { return $p }
            }
            if ($p.id -ieq $did -or $p.folderName -ieq $did) { return $p }
        }
    }

    if ($null -ne $defPack) { return $defPack }
    return $packs[0]
}

function Resolve-FisPhrasePath($pack, $defaultPack, [string]$phraseKey) {
    if ([string]::IsNullOrWhiteSpace($phraseKey)) { return "" }
    $mappedKey = Get-FisPhraseKeyFromStem $phraseKey
    $lookupKey = if (-not [string]::IsNullOrWhiteSpace($mappedKey)) { $mappedKey } else { $phraseKey.Trim().ToLowerInvariant() }
    $candidates = @($pack, $defaultPack)
    foreach ($candPack in $candidates) {
        if ($null -eq $candPack) { continue }
        $packDir = Join-Path $script:AnnouncementsDir $candPack.folderName
        foreach ($tryKey in @($phraseKey, $lookupKey)) {
            if (-not [string]::IsNullOrWhiteSpace($tryKey) -and $candPack.phrases.Contains($tryKey)) {
                $full = Resolve-FisPackFile $packDir ([string]$candPack.phrases[$tryKey])
                if (-not [string]::IsNullOrWhiteSpace($full)) { return $full }
            }
        }
        $normReq = Normalize-FisKey $phraseKey
        $normMap = Normalize-FisKey $lookupKey
        foreach ($sp in @($candPack.specialPhrases)) {
            if ($null -eq $sp) { continue }
            $spNormKey = Normalize-FisKey ([string]$sp.key)
            $spNormLbl = Normalize-FisKey ([string]$sp.label)
            if ($sp.key -ieq $phraseKey -or $sp.key -ieq $lookupKey -or $spNormKey -eq $normReq -or $spNormKey -eq $normMap -or $spNormLbl -eq $normReq -or $spNormLbl -eq $normMap) {
                $full = Resolve-FisPackFile $packDir ([string]$sp.relPath)
                if (-not [string]::IsNullOrWhiteSpace($full)) { return $full }
            }
        }
    }
    return ""
}

function New-FisFileSpec([string]$filePath) {
    $c = New-Object XeneonHud.FisClipSpec
    $c.Kind = "file"
    $c.Path = $filePath
    $c.GongPreset = ""
    $c.PauseMs = 0
    return $c
}

function New-FisGongSpec([string]$preset) {
    $c = New-Object XeneonHud.FisClipSpec
    $c.Kind = "gong"
    $c.Path = ""
    $c.GongPreset = $preset
    $c.PauseMs = 0
    return $c
}

function New-FisPauseSpec([int]$ms) {
    $c = New-Object XeneonHud.FisClipSpec
    $c.Kind = "pause"
    $c.Path = ""
    $c.GongPreset = ""
    $c.PauseMs = $ms
    return $c
}

function Resolve-FisGongSpec($pack, $defaultPack, [string]$reqGong, [string]$routeId = "") {
    $g = if ([string]::IsNullOrWhiteSpace($reqGong)) { "auto" } else { $reqGong.Trim().ToLowerInvariant() }
    if ($g -eq "none" -or $g -eq "off") { return $null }

    if ($g -eq "auto" -and $null -ne $pack -and -not [string]::IsNullOrWhiteSpace($pack.defaultGong)) {
        $g = $pack.defaultGong.Trim().ToLowerInvariant()
        if ($g -eq "none" -or $g -eq "off") { return $null }
    }

    # Check custom gong files in pack first, then _default
    $searchPacks = @($pack, $defaultPack)
    if ($g -ne "auto") {
        $gVariants = @($g, ($g -replace '-', ''), ("gong_" + $g), ("gong" + ($g -replace '[^a-z0-9]+', '')))
        foreach ($candPack in $searchPacks) {
            if ($null -eq $candPack -or $null -eq $candPack.gongs) { continue }
            $packDir = Join-Path $script:AnnouncementsDir $candPack.folderName
            foreach ($gv in $gVariants) {
                if ($candPack.gongs.Contains($gv)) {
                    $full = Resolve-FisPackFile $packDir ([string]$candPack.gongs[$gv])
                    if (-not [string]::IsNullOrWhiteSpace($full)) { return (New-FisFileSpec $full) }
                }
            }
        }
        if ($script:FisBuiltInGongs -contains $g) {
            if ($script:FisDisableBuiltInGongs) { return $null }
            return (New-FisGongSpec $g)
        }
    } else {
        foreach ($candPack in $searchPacks) {
            if ($null -eq $candPack) { continue }
            $packDir = Join-Path $script:AnnouncementsDir $candPack.folderName
            if ($candPack.phrases.Contains("gong")) {
                $full = Resolve-FisPackFile $packDir ([string]$candPack.phrases["gong"])
                if (-not [string]::IsNullOrWhiteSpace($full)) { return (New-FisFileSpec $full) }
            }
            if ($candPack.gongs.Contains("default")) {
                $full = Resolve-FisPackFile $packDir ([string]$candPack.gongs["default"])
                if (-not [string]::IsNullOrWhiteSpace($full)) { return (New-FisFileSpec $full) }
            }
        }
        if ($script:FisDisableBuiltInGongs) { return $null }
        if ($routeId -match '(?i)sbahn|s-bahn') {
            return (New-FisGongSpec "sbahn")
        }
        return (New-FisGongSpec "db-3tone")
    }

    # Named gong fallback to built-in db-3tone
    if ($script:FisDisableBuiltInGongs) { return $null }
    return (New-FisGongSpec "db-3tone")
}

function Resolve-FisStationEntry($pack, $defaultPack, [string]$stationName) {
    $normKey = Normalize-FisKey $stationName
    $exactKey = Normalize-FisKeyKeepParens $stationName
    $trimmedName = if ([string]::IsNullOrWhiteSpace($stationName)) { "" } else { $stationName.Trim() }

    foreach ($candPack in @($pack, $defaultPack)) {
        if ($null -eq $candPack) { continue }
        $packDir = Join-Path $script:AnnouncementsDir $candPack.folderName

        # 1. Explicit stationMap in pack.json
        if ($null -ne $candPack.stationMap) {
            $matchedEntry = $null
            if ($candPack.stationMap.Contains($trimmedName)) {
                $matchedEntry = $candPack.stationMap[$trimmedName]
            } else {
                foreach ($mk in $candPack.stationMap.Keys) {
                    $mkExact = Normalize-FisKeyKeepParens ([string]$mk)
                    $mkNorm = Normalize-FisKey ([string]$mk)
                    if (($exactKey -and $mkExact -eq $exactKey) -or ($normKey -and $mkNorm -eq $normKey)) {
                        $matchedEntry = $candPack.stationMap[$mk]
                        break
                    }
                }
            }
            if ($null -ne $matchedEntry -and -not [string]::IsNullOrWhiteSpace([string]$matchedEntry.file)) {
                $full = Resolve-FisPackFile $packDir ([string]$matchedEntry.file)
                if (-not [string]::IsNullOrWhiteSpace($full)) {
                    return [ordered]@{
                        path   = $full
                        isFull = ([string]$matchedEntry.mode -eq "full")
                        packId = $candPack.id
                    }
                }
            }
        }

        # 2. Scanned station files (exact parens match first, then normalized base key)
        if ($exactKey) {
            foreach ($st in @($candPack.stations)) {
                if ($st.exactKey -eq $exactKey) {
                    $full = Resolve-FisPackFile $packDir ([string]$st.relPath)
                    if (-not [string]::IsNullOrWhiteSpace($full)) {
                        return [ordered]@{ path = $full; isFull = [bool]$st.isFull; packId = $candPack.id }
                    }
                }
            }
        }
        if ($normKey) {
            foreach ($st in @($candPack.stations)) {
                if ($st.key -eq $normKey) {
                    $full = Resolve-FisPackFile $packDir ([string]$st.relPath)
                    if (-not [string]::IsNullOrWhiteSpace($full)) {
                        return [ordered]@{ path = $full; isFull = [bool]$st.isFull; packId = $candPack.id }
                    }
                }
            }
        }
    }
    return $null
}

function Build-FisStationSequence($pack, $defaultPack, $body, [string]$reqGong) {
    $stationName = if ($null -ne $body -and $null -ne $body.PSObject.Properties["stationName"]) { [string]$body.stationName } else { "" }
    $resolvedStation = Resolve-FisStationEntry $pack $defaultPack $stationName
    if ($null -eq $resolvedStation -or [string]::IsNullOrWhiteSpace($resolvedStation.path)) {
        return $null
    }

    $seq = New-Object 'System.Collections.Generic.List[XeneonHud.FisClipSpec]'
    $routeId = if ($null -ne $body -and $null -ne $body.PSObject.Properties["routeId"]) { [string]$body.routeId } else { "" }
    $gongSpec = Resolve-FisGongSpec $pack $defaultPack $reqGong $routeId
    if ($null -ne $gongSpec) {
        $seq.Add($gongSpec)
        $seq.Add((New-FisPauseSpec 160))
    }

    if ([bool]$resolvedStation.isFull) {
        $seq.Add((New-FisFileSpec $resolvedStation.path))
        return ,$seq
    }

    # Modular sequence
    $nextPath = Resolve-FisPhrasePath $pack $defaultPack "naechster_halt"
    if (-not [string]::IsNullOrWhiteSpace($nextPath)) {
        $seq.Add((New-FisFileSpec $nextPath))
        $seq.Add((New-FisPauseSpec 70))
    }

    $seq.Add((New-FisFileSpec $resolvedStation.path))

    $doorRaw = if ($null -ne $body -and $null -ne $body.PSObject.Properties["door"] -and $null -ne $body.door) { ([string]$body.door).Trim().ToLowerInvariant() } else { "" }
    $doorPhraseKey = ""
    if ($doorRaw -eq "l" -or $doorRaw -eq "left" -or $doorRaw -eq "links") {
        $doorPhraseKey = "ausstieg_links"
    } elseif ($doorRaw -eq "r" -or $doorRaw -eq "right" -or $doorRaw -eq "rechts") {
        $doorPhraseKey = "ausstieg_rechts"
    }
    if (-not [string]::IsNullOrWhiteSpace($doorPhraseKey)) {
        $doorPath = Resolve-FisPhrasePath $pack $defaultPack $doorPhraseKey
        if (-not [string]::IsNullOrWhiteSpace($doorPath)) {
            $seq.Add((New-FisPauseSpec 110))
            $seq.Add((New-FisFileSpec $doorPath))
        }
    }

    # Strict True Terminus guard: ONLY append endhalt when isTrueTerminus is explicitly $true
    if ($null -ne $body -and $null -ne $body.PSObject.Properties["isTrueTerminus"] -and ([bool]$body.isTrueTerminus -eq $true)) {
        $endPath = Resolve-FisPhrasePath $pack $defaultPack "endhalt"
        if (-not [string]::IsNullOrWhiteSpace($endPath)) {
            $seq.Add((New-FisPauseSpec 130))
            $seq.Add((New-FisFileSpec $endPath))
        }
    }

    return ,$seq
}

function Get-FisStatusDto {
    if ($null -eq $script:FisPlayer) {
        return [ordered]@{
            available           = $false
            isPlaying           = $false
            currentLabel        = ""
            queueLength         = 0
            lastError           = ""
            lastPlayedMs        = [long]0
            disableBuiltInGongs = [bool]$script:FisDisableBuiltInGongs
        }
    }
    try {
        $st = $script:FisPlayer.GetStatus()
        if ($null -ne $st) {
            return [ordered]@{
                available           = $true
                isPlaying           = [bool]$st.isPlaying
                currentLabel        = if ($null -ne $st.currentLabel) { [string]$st.currentLabel } else { "" }
                queueLength         = [int]$st.queueLength
                lastError           = if ($null -ne $st.lastError) { [string]$st.lastError } else { "" }
                lastPlayedMs        = [long]$st.lastPlayedMs
                disableBuiltInGongs = [bool]$script:FisDisableBuiltInGongs
            }
        }
    } catch {}
    return [ordered]@{
        available           = $true
        isPlaying           = $false
        currentLabel        = ""
        queueLength         = 0
        lastError           = ""
        lastPlayedMs        = [long]0
        disableBuiltInGongs = [bool]$script:FisDisableBuiltInGongs
    }
}

function Get-FisTtsConfigSlice {
    return [ordered]@{
        fisTtsMode  = [string]$script:Config.fisTtsMode
        fisTtsVoice = [string]$script:Config.fisTtsVoice
        fisTtsRate  = [int]$script:Config.fisTtsRate
        fisTtsLang  = [string]$script:Config.fisTtsLang
        fisPiperDir = [string]$script:Config.fisPiperDir
    }
}

function Get-FisPublicConfigSlice {
    return [ordered]@{
        fisEnabled           = [bool]$script:Config.fisEnabled
        fisAutoTrigger       = [bool]$script:Config.fisAutoTrigger
        fisPackId            = [string]$script:Config.fisPackId
        fisGong              = [string]$script:Config.fisGong
        fisDspMode           = [string]$script:Config.fisDspMode
        fisVolume            = [int]$script:Config.fisVolume
        fisTriggerDistM      = [int]$script:Config.fisTriggerDistM
        fisSbahnTriggerDistM = [int]$script:Config.fisSbahnTriggerDistM
        fisAutoWelcome       = [bool]$script:Config.fisAutoWelcome
        fisTtsMode           = [string]$script:Config.fisTtsMode
        fisTtsVoice          = [string]$script:Config.fisTtsVoice
        fisTtsRate           = [int]$script:Config.fisTtsRate
        fisTtsLang           = [string]$script:Config.fisTtsLang
        fisPiperDir          = [string]$script:Config.fisPiperDir
    }
}

function Resolve-FisPiperDir {
    $cfgDir = ""
    if ($null -ne $script:Config -and $script:Config.Contains("fisPiperDir")) {
        $cfgDir = ([string]$script:Config["fisPiperDir"]).Trim().Trim('"')
    }
    if (-not [string]::IsNullOrWhiteSpace($cfgDir)) {
        try { return [System.IO.Path]::GetFullPath($cfgDir) } catch { return $cfgDir }
    }
    if (-not [string]::IsNullOrWhiteSpace($script:AnnouncementsDir)) {
        return (Join-Path (Join-Path $script:AnnouncementsDir "_tts") "piper")
    }
    return ""
}

function Resolve-FisPiperExe([string]$piperDir) {
    if ([string]::IsNullOrWhiteSpace($piperDir)) { return "" }
    $direct = Join-Path $piperDir "piper.exe"
    if (Test-Path -LiteralPath $direct -PathType Leaf) { return $direct }
    $nested = Join-Path (Join-Path $piperDir "piper") "piper.exe"
    if (Test-Path -LiteralPath $nested -PathType Leaf) { return $nested }
    if (Test-Path -LiteralPath $piperDir -PathType Container) {
        try {
            $hit = Get-ChildItem -LiteralPath $piperDir -Filter "piper.exe" -File -Recurse -ErrorAction SilentlyContinue |
                Sort-Object { $_.FullName.Length } |
                Select-Object -First 1
            if ($null -ne $hit -and -not [string]::IsNullOrWhiteSpace($hit.FullName)) {
                return $hit.FullName
            }
        } catch {}
    }
    return ""
}

function Resolve-FisPiperModelPath([string]$modelStem, [string]$piperDir, [string]$exeDir) {
    if ([string]::IsNullOrWhiteSpace($modelStem)) { return "" }
    $fileName = $modelStem + ".onnx"
    foreach ($candDir in @($piperDir, $exeDir)) {
        if ([string]::IsNullOrWhiteSpace($candDir)) { continue }
        $candModel = Join-Path $candDir $fileName
        if (Test-Path -LiteralPath $candModel -PathType Leaf) {
            return $candModel
        }
    }
    foreach ($searchRoot in @($piperDir, $exeDir)) {
        if ([string]::IsNullOrWhiteSpace($searchRoot) -or -not (Test-Path -LiteralPath $searchRoot -PathType Container)) { continue }
        try {
            $hit = Get-ChildItem -LiteralPath $searchRoot -Filter "*.onnx" -File -Recurse -ErrorAction SilentlyContinue |
                Where-Object { [System.IO.Path]::GetFileNameWithoutExtension($_.Name).Equals($modelStem, [System.StringComparison]::OrdinalIgnoreCase) } |
                Sort-Object { $_.FullName.Length } |
                Select-Object -First 1
            if ($null -ne $hit -and -not [string]::IsNullOrWhiteSpace($hit.FullName)) {
                return $hit.FullName
            }
        } catch {}
    }
    return ""
}

function Resolve-FisPiperConfigJson([string]$modelPath, [string]$piperDir) {
    if ([string]::IsNullOrWhiteSpace($modelPath)) { return "" }
    $exact = $modelPath + ".json"
    if (Test-Path -LiteralPath $exact -PathType Leaf) { return $exact }

    $modelDir = [System.IO.Path]::GetDirectoryName($modelPath)
    $modelFile = [System.IO.Path]::GetFileName($modelPath)
    $modelStem = [System.IO.Path]::GetFileNameWithoutExtension($modelPath)
    $suffixA = $modelFile + ".json"
    $suffixB = $modelStem + ".json"

    $dirs = New-Object 'System.Collections.Generic.List[string]'
    if (-not [string]::IsNullOrWhiteSpace($modelDir)) { $dirs.Add($modelDir) }
    if (-not [string]::IsNullOrWhiteSpace($piperDir) -and -not $piperDir.Equals($modelDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        $dirs.Add($piperDir)
    }

    foreach ($d in $dirs) {
        if (-not (Test-Path -LiteralPath $d -PathType Container)) { continue }
        try {
            $jsons = Get-ChildItem -LiteralPath $d -Filter "*.json" -File -Recurse -ErrorAction SilentlyContinue | Sort-Object { $_.FullName.Length }
            foreach ($jf in @($jsons)) {
                if ($null -eq $jf) { continue }
                if ($jf.Name.EndsWith($suffixA, [System.StringComparison]::OrdinalIgnoreCase) -or
                    $jf.Name.EndsWith($suffixB, [System.StringComparison]::OrdinalIgnoreCase)) {
                    return $jf.FullName
                }
            }
            foreach ($jf in @($jsons)) {
                if ($null -eq $jf) { continue }
                if ($jf.Name.IndexOf($modelStem, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
                    return $jf.FullName
                }
            }
        } catch {}
    }
    return ""
}

function Get-FisTtsCacheDir {
    if (-not [string]::IsNullOrWhiteSpace($script:AnnouncementsDir)) {
        return (Join-Path (Join-Path $script:AnnouncementsDir "_tts") "cache")
    }
    return (Join-Path ([System.IO.Path]::GetTempPath()) "deskhud-fis-tts-cache")
}

function Ensure-FisOneCoreTypes {
    try {
        Add-Type -AssemblyName System.Runtime.WindowsRuntime -ErrorAction Stop
        $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
        $null = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
        return $true
    } catch {
        return $false
    }
}

function Get-FisPiperLangFromStem([string]$stem) {
    if ([string]::IsNullOrWhiteSpace($stem)) { return "" }
    if ($stem -match '^([a-zA-Z]{2})[_-]([a-zA-Z]{2})(?:[_-]|$)') {
        return ($matches[1].ToLowerInvariant() + "-" + $matches[2].ToUpperInvariant())
    }
    if ($stem -match '^([a-zA-Z]{2})(?:[_-]|$)') {
        return $matches[1].ToLowerInvariant()
    }
    return ""
}

function Get-FisTtsVoicesInfo {
    $voices = New-Object 'System.Collections.Generic.List[object]'

    # 1. OneCore (WinRT)
    if (Ensure-FisOneCoreTypes) {
        try {
            $allOc = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
            if ($null -ne $allOc) {
                foreach ($v in $allOc) {
                    if ($null -eq $v) { continue }
                    $dName = [string]$v.DisplayName
                    if ([string]::IsNullOrWhiteSpace($dName)) { continue }
                    $voices.Add([ordered]@{
                        id     = "onecore:" + $dName
                        name   = $dName
                        engine = "onecore"
                        lang   = if ($null -ne $v.Language) { [string]$v.Language } else { "" }
                        gender = if ($null -ne $v.Gender) { [string]$v.Gender } else { "" }
                    })
                }
            }
        } catch {}
    }

    # 2. SAPI5 (incl. NaturalVoiceSAPIAdapter / CereProc / IVONA)
    $sapi = $null
    try {
        Add-Type -AssemblyName System.Speech -ErrorAction Stop
        $sapi = New-Object System.Speech.Synthesis.SpeechSynthesizer
        $installed = $sapi.GetInstalledVoices()
        if ($null -ne $installed) {
            foreach ($iv in $installed) {
                if ($null -eq $iv -or -not $iv.Enabled -or $null -eq $iv.VoiceInfo) { continue }
                $vi = $iv.VoiceInfo
                $vName = [string]$vi.Name
                if ([string]::IsNullOrWhiteSpace($vName)) { continue }
                $vLang = if ($null -ne $vi.Culture) { [string]$vi.Culture.Name } else { "" }
                $voices.Add([ordered]@{
                    id     = "sapi:" + $vName
                    name   = $vName
                    engine = "sapi"
                    lang   = $vLang
                    gender = if ($null -ne $vi.Gender) { [string]$vi.Gender } else { "" }
                })
            }
        }
    } catch {
        # Some systems throw NullReferenceException in GetInstalledVoices() for broken registry tokens
    } finally {
        if ($null -ne $sapi) { try { $sapi.Dispose() } catch {} }
    }

    # 3. Piper TTS (local .onnx models)
    $piperDir = Resolve-FisPiperDir
    $piperExe = Resolve-FisPiperExe $piperDir
    $piperDetected = (-not [string]::IsNullOrWhiteSpace($piperExe))
    if ($piperDetected -and -not [string]::IsNullOrWhiteSpace($piperDir)) {
        $modelSearchDirs = New-Object 'System.Collections.Generic.List[string]'
        $modelSearchDirs.Add($piperDir)
        $exeDir = [System.IO.Path]::GetDirectoryName($piperExe)
        if (-not [string]::IsNullOrWhiteSpace($exeDir) -and
            -not $exeDir.Equals($piperDir, [System.StringComparison]::OrdinalIgnoreCase) -and
            -not $exeDir.StartsWith(($piperDir.TrimEnd('\') + '\'), [System.StringComparison]::OrdinalIgnoreCase)) {
            $modelSearchDirs.Add($exeDir)
        }
        $seenPiper = New-Object 'System.Collections.Generic.HashSet[string]'([System.StringComparer]::OrdinalIgnoreCase)
        foreach ($mdir in $modelSearchDirs) {
            if (-not (Test-Path -LiteralPath $mdir -PathType Container)) { continue }
            $onnxFiles = Get-ChildItem -LiteralPath $mdir -Filter "*.onnx" -File -Recurse -ErrorAction SilentlyContinue | Sort-Object Name
            foreach ($of in @($onnxFiles)) {
                if ($null -eq $of) { continue }
                $stem = [System.IO.Path]::GetFileNameWithoutExtension($of.Name)
                if ([string]::IsNullOrWhiteSpace($stem) -or -not $seenPiper.Add($stem)) { continue }
                $pLang = Get-FisPiperLangFromStem $stem
                $voices.Add([ordered]@{
                    id     = "piper:" + $stem
                    name   = $stem
                    engine = "piper"
                    lang   = $pLang
                    gender = ""
                })
            }
        }
    }

    return [ordered]@{
        voices        = $voices.ToArray()
        piperDetected = $piperDetected
        piperDir      = $piperDir
    }
}

function Get-FisTtsVoices {
    $info = Get-FisTtsVoicesInfo
    return ,($info.voices)
}

function Resolve-FisTtsVoice($voices, [string]$reqVoiceId, [string]$targetLang) {
    if ($null -eq $voices -or @($voices).Count -eq 0) { return $null }
    $wantId = if ([string]::IsNullOrWhiteSpace($reqVoiceId)) { "auto" } else { $reqVoiceId.Trim() }
    if ($wantId -ne "auto") {
        foreach ($v in @($voices)) {
            if ($null -eq $v) { continue }
            if ($v.id -ieq $wantId -or $v.name -ieq $wantId) { return $v }
        }
    }

    $tl = if ([string]::IsNullOrWhiteSpace($targetLang)) { "de" } else { $targetLang.Trim().ToLowerInvariant() }
    if ($tl.Length -gt 2) { $tl = $tl.Substring(0, 2) }

    $best = $null
    $bestScore = [int]::MaxValue
    foreach ($v in @($voices)) {
        if ($null -eq $v) { continue }
        $vLang = ([string]$v.lang).Trim().ToLowerInvariant()
        $langRank = if ($vLang -like ($tl + "*")) { 0 } else { 100 }
        $engRank = switch ([string]$v.engine) {
            "piper"   { 0 }
            "onecore" { 10 }
            "sapi"    { 20 }
            default   { 30 }
        }
        $genRank = if (([string]$v.gender) -ieq "Female") { 0 } else { 1 }
        $score = $langRank + $engRank + $genRank
        if ($score -lt $bestScore) {
            $bestScore = $score
            $best = $v
        }
    }
    return $best
}

function Resolve-FisTtsLanguage([string]$reqLang, [string]$reqVoiceId, $ctx, $voices) {
    $l = if ([string]::IsNullOrWhiteSpace($reqLang)) { "auto" } else { $reqLang.Trim().ToLowerInvariant() }
    if ($l -like "de*") { return "de" }
    if ($l -like "en*") { return "en" }

    $cluesList = New-Object 'System.Collections.Generic.List[string]'
    if ($null -ne $ctx) {
        foreach ($prop in @("text", "stationName", "serviceName", "destination", "routeName", "routeId", "dlcId")) {
            $val = $null
            if ($ctx -is [System.Collections.IDictionary]) {
                if ($ctx.Contains($prop)) { $val = $ctx[$prop] }
            } elseif ($null -ne $ctx.PSObject -and $null -ne $ctx.PSObject.Properties[$prop]) {
                $val = $ctx.PSObject.Properties[$prop].Value
            }
            if ($null -ne $val -and -not [string]::IsNullOrWhiteSpace([string]$val)) {
                $cluesList.Add([string]$val)
            }
        }
    }
    $clues = [string]::Join(" ", $cluesList.ToArray())

    if (-not [string]::IsNullOrWhiteSpace($clues)) {
        if ($clues -cmatch '[äöüßÄÖÜ]' -or
            $clues -match '(?i)\b(Hbf|Hauptbahnhof|Bahnhof|Bf|S-Bahn|Nächster|Naechster|Ausstieg|Zurückbleiben|Zurueckbleiben|Verspätung|Verspaetung|Gleis|ICE|IC|EC|RE|RB|IRE|MEX|DB|ÖBB|OEBB|SBB)\b' -or
            $clues -match '(?i)(Kassel|Wurzburg|Wuerzburg|Munich|Munchen|Muenchen|Frankfurt|Fulda|Dresden|Riesa|Koln|Koeln|Cologne|Aachen|Hamburg|Lubeck|Luebeck|Bremen|Oldenburg|Aschaffenburg|Maintal|Vorarlberg|Salzburg|Rosenheim|Niddertal|RapidTransit|KWG|SKW|DRA|RRO|HRR|RSN|MSB|HMA|BRO|HBK|NID|Stuttgart|Berlin|Leipzig|Hannover|Nürnberg|Nuernberg|Mannheim|Karlsruhe|Basel|Wien|Zürich|Zuerich)') {
            return "de"
        }
        if ($clues -match '(?i)(London|Brighton|Paddington|Reading|Southeastern|EastCoast|WestCoast|ScotRail|Cajon|SandPatch|Harlem|Boston|Trenton|GWE|SEHS|BML|ECML|NTP|TVL|BCC|MML|WCML|LIRR|Acela|Amtrak|NJTransit)' -or
            $clues -match '(?i)\b(Parkway|Junction|Street|Road|Square|Airport|Cross|Bridge|Central|Terminates|Disembark|Platform|Next stop)\b') {
            return "en"
        }
    }

    $wantId = if ([string]::IsNullOrWhiteSpace($reqVoiceId)) { "auto" } else { $reqVoiceId.Trim() }
    if ($wantId -ne "auto" -and $null -ne $voices) {
        foreach ($v in @($voices)) {
            if ($null -ne $v -and ($v.id -ieq $wantId -or $v.name -ieq $wantId)) {
                $vl = ([string]$v.lang).Trim().ToLowerInvariant()
                if ($vl -like "en*") { return "en" }
                if ($vl -like "de*") { return "de" }
            }
        }
    }

    try {
        $uiLang = [System.Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName.ToLowerInvariant()
        if ($uiLang -eq "en") { return "en" }
    } catch {}
    return "de"
}

function Expand-FisTtsStationName([string]$name, [string]$lang) {
    if ([string]::IsNullOrWhiteSpace($name)) { return "" }
    $s = $name.Trim()
    # Replace parentheticals cleanly so TTS speaks them naturally without awkward pauses
    $s = [regex]::Replace($s, '\s*\(([^)]+)\)\s*', ' $1 ')
    $s = $s.Replace('/', ', ')

    if ($lang -eq "en") {
        $s = [regex]::Replace($s, '\bStn\.?(?=\s|$)', 'Station')
        $s = [regex]::Replace($s, '\bJct\.?(?=\s|$)', 'Junction')
        $s = [regex]::Replace($s, '\bPkwy\.?(?=\s|$)', 'Parkway')
        $s = [regex]::Replace($s, '\bIntl\.?(?=\s|$)', 'International')
        $s = [regex]::Replace($s, '\bSt\.\s+', 'Saint ')
    } else {
        $s = [regex]::Replace($s, '\bHbf\.?(?=\s|$)', 'Hauptbahnhof')
        $s = [regex]::Replace($s, '\bGbf\.?(?=\s|$)', 'Güterbahnhof')
        $s = [regex]::Replace($s, '\bRbf\.?(?=\s|$)', 'Rangierbahnhof')
        $s = [regex]::Replace($s, '\bPbf\.?(?=\s|$)', 'Personenbahnhof')
        $s = [regex]::Replace($s, '\bBf\.?(?=\s|$)', 'Bahnhof')
        $s = [regex]::Replace($s, '(?<=[a-zäöüßA-ZÄÖÜ])str\.(?=\s|$)', 'straße')
        $s = [regex]::Replace($s, '\bStr\.(?=\s|$)', 'Straße')
        $s = [regex]::Replace($s, '\bPl\.(?=\s|$)', 'Platz')
        $s = [regex]::Replace($s, '\bSt\.\s+', 'Sankt ')
    }
    $s = [regex]::Replace($s, '\s{2,}', ' ').Trim()
    return $s
}

function Build-FisTtsAnnouncementText([string]$kind, [string]$lang, $ctx) {
    $l = if ($lang -eq "en") { "en" } else { "de" }
    $k = if ([string]::IsNullOrWhiteSpace($kind)) { "station" } else { $kind.Trim().ToLowerInvariant() }

    $getProp = {
        param($obj, [string]$pName)
        if ($null -eq $obj) { return "" }
        if ($obj -is [System.Collections.IDictionary]) {
            if ($obj.Contains($pName) -and $null -ne $obj[$pName]) { return [string]$obj[$pName] }
            return ""
        }
        if ($null -ne $obj.PSObject -and $null -ne $obj.PSObject.Properties[$pName] -and $null -ne $obj.PSObject.Properties[$pName].Value) {
            return [string]$obj.PSObject.Properties[$pName].Value
        }
        return ""
    }

    $stationName = (& $getProp $ctx "stationName").Trim()
    $doorRaw = (& $getProp $ctx "door").Trim().ToLowerInvariant()
    $serviceName = (& $getProp $ctx "serviceName").Trim()
    $destination = (& $getProp $ctx "destination").Trim()
    $delayText = (& $getProp $ctx "delayText").Trim()

    $isTrueTerminus = $false
    if ($null -ne $ctx) {
        if ($ctx -is [System.Collections.IDictionary]) {
            if ($ctx.Contains("isTrueTerminus") -and ([bool]$ctx["isTrueTerminus"] -eq $true)) { $isTrueTerminus = $true }
        } elseif ($null -ne $ctx.PSObject -and $null -ne $ctx.PSObject.Properties["isTrueTerminus"] -and ([bool]$ctx.isTrueTerminus -eq $true)) {
            $isTrueTerminus = $true
        }
    }

    if ($k -eq "test") {
        if ($l -eq "en") {
            return "The next stop is London Paddington. Please exit to the left."
        }
        return "Nächster Halt: Frankfurt am Main Hauptbahnhof. Ausstieg in Fahrtrichtung links."
    }

    if ($k -eq "welcome" -or $k -eq "begruessung" -or $k -eq "begrussung" -or $k -eq "willkommen") {
        $destSpoken = Expand-FisTtsStationName $destination $l
        if ($l -eq "en") {
            if (-not [string]::IsNullOrWhiteSpace($serviceName) -and -not [string]::IsNullOrWhiteSpace($destSpoken)) {
                return "Ladies and gentlemen, welcome aboard $serviceName bound for $destSpoken. We wish you a pleasant journey."
            }
            if (-not [string]::IsNullOrWhiteSpace($destSpoken)) {
                return "Ladies and gentlemen, welcome aboard this service to $destSpoken. We wish you a pleasant journey."
            }
            return "Ladies and gentlemen, welcome aboard. We wish you a pleasant journey."
        }
        if (-not [string]::IsNullOrWhiteSpace($serviceName) -and -not [string]::IsNullOrWhiteSpace($destSpoken)) {
            return "Meine Damen und Herren, herzlich willkommen an Bord von $serviceName auf der Fahrt nach $destSpoken. Wir wünschen Ihnen eine angenehme Reise."
        }
        if (-not [string]::IsNullOrWhiteSpace($destSpoken)) {
            return "Meine Damen und Herren, herzlich willkommen an Bord auf der Fahrt nach $destSpoken. Wir wünschen Ihnen eine angenehme Reise."
        }
        return "Meine Damen und Herren, herzlich willkommen an Bord. Wir wünschen Ihnen eine angenehme Reise."
    }

    if ($k -eq "delay" -or $k -eq "verspaetung" -or $k -eq "verzoegerung") {
        $mins = ""
        if ($delayText -match '(\d+)') { $mins = $matches[1] }
        if ($l -eq "en") {
            if (-not [string]::IsNullOrWhiteSpace($mins)) {
                return "Ladies and gentlemen, due to operational delays, this service is currently running approximately $mins minutes late. We apologize for the inconvenience."
            }
            return "Ladies and gentlemen, we apologize for the current delay to your journey. Thank you for your patience."
        }
        if (-not [string]::IsNullOrWhiteSpace($mins)) {
            return "Verehrte Fahrgäste, aufgrund einer Verzögerung im Betriebsablauf beträgt unsere aktuelle Verspätung circa $mins Minuten. Wir bitten um Entschuldigung."
        }
        return "Verehrte Fahrgäste, aufgrund einer Verzögerung im Betriebsablauf kommt es leider zu einer Verspätung. Wir bitten um Ihr Verständnis."
    }

    if ($k -eq "signal" -or $k -eq "signalhalt") {
        if ($l -eq "en") {
            return "Ladies and gentlemen, we are currently held at a red signal. We will resume our journey shortly. Please remain on board."
        }
        return "Verehrte Fahrgäste, wegen eines haltzeigenden Signals müssen wir hier kurz warten. Wir setzen unsere Fahrt in Kürze fort. Bitte bleiben Sie im Zug."
    }

    if ($k -eq "depart" -or $k -eq "zurueckbleiben") {
        if ($l -eq "en") {
            return "Stand clear, doors are closing. Please step back from the platform edge."
        }
        return "Einsteigen bitte, Türen schließen selbsttätig. Zurückbleiben bitte!"
    }

    # Default: station announcement
    $stationSpoken = (Expand-FisTtsStationName $stationName $l).TrimEnd('.')
    $doorSide = ""
    if ($doorRaw -eq "l" -or $doorRaw -eq "left" -or $doorRaw -eq "links") { $doorSide = "left" }
    elseif ($doorRaw -eq "r" -or $doorRaw -eq "right" -or $doorRaw -eq "rechts") { $doorSide = "right" }

    $sb = New-Object System.Text.StringBuilder
    if ($l -eq "en") {
        [void]$sb.Append("The next stop is $stationSpoken.")
        if ($doorSide -eq "left") {
            [void]$sb.Append(" Please exit to the left.")
        } elseif ($doorSide -eq "right") {
            [void]$sb.Append(" Please exit to the right.")
        }
        if ($isTrueTerminus -eq $true) {
            [void]$sb.Append(" This train terminates here. All passengers please disembark.")
        }
    } else {
        [void]$sb.Append("Nächster Halt: $stationSpoken.")
        if ($doorSide -eq "left") {
            [void]$sb.Append(" Ausstieg in Fahrtrichtung links.")
        } elseif ($doorSide -eq "right") {
            [void]$sb.Append(" Ausstieg in Fahrtrichtung rechts.")
        }
        if ($isTrueTerminus -eq $true) {
            [void]$sb.Append(" Dieser Zug endet dort. Wir bitten alle Fahrgäste auszusteigen.")
        }
    }
    return $sb.ToString()
}

function Test-FisWavFileValid([string]$path) {
    if ([string]::IsNullOrWhiteSpace($path) -or -not (Test-Path -LiteralPath $path -PathType Leaf)) { return $false }
    try {
        $fi = Get-Item -LiteralPath $path -ErrorAction Stop
        if ($fi.Length -le 44) { return $false }
        $fs = [System.IO.File]::OpenRead($path)
        try {
            $hdr = New-Object byte[] 12
            $read = $fs.Read($hdr, 0, 12)
            if ($read -lt 12) { return $false }
            $riff = [System.Text.Encoding]::ASCII.GetString($hdr, 0, 4)
            $wave = [System.Text.Encoding]::ASCII.GetString($hdr, 8, 4)
            return ($riff -eq "RIFF" -and $wave -eq "WAVE")
        } finally {
            $fs.Dispose()
        }
    } catch {
        return $false
    }
}

function Prune-FisTtsCache([string]$cacheDir, [int]$maxFiles = 200) {
    if ([string]::IsNullOrWhiteSpace($cacheDir) -or -not (Test-Path -LiteralPath $cacheDir -PathType Container)) { return }
    try {
        $files = @(Get-ChildItem -LiteralPath $cacheDir -Filter "*.wav" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc)
        if ($files.Count -gt $maxFiles) {
            $removeCount = $files.Count - $maxFiles
            for ($i = 0; $i -lt $removeCount; $i++) {
                try { Remove-Item -LiteralPath $files[$i].FullName -Force -ErrorAction SilentlyContinue } catch {}
            }
        }
    } catch {}
}

function Invoke-FisOneCoreToWav([string]$text, [string]$voiceName, [int]$rate, [string]$outPath) {
    if (-not (Ensure-FisOneCoreTypes)) {
        throw "Windows OneCore WinRT SpeechSynthesizer ist nicht verfügbar."
    }

    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq "AsTask" -and
        $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    }) | Select-Object -First 1

    if ($null -eq $asTaskGeneric) {
        throw "WinRT AsTask<IAsyncOperation<T>> Helper nicht gefunden."
    }

    $synth = $null
    $winrtStream = $null
    $netStream = $null
    $fileStream = $null
    try {
        $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
        $allVoices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
        $matched = $null
        foreach ($v in $allVoices) {
            if ($null -ne $v -and ($v.DisplayName -ieq $voiceName -or $v.Id -ieq $voiceName)) {
                $matched = $v
                break
            }
        }
        if ($null -ne $matched) {
            $synth.Voice = $matched
        }

        $ocRate = [math]::Max(0.5, [math]::Min(2.0, [math]::Round(1.0 + ($rate * 0.08), 2)))
        try { $synth.Options.SpeakingRate = $ocRate } catch {}

        $op = $synth.SynthesizeTextToStreamAsync($text)
        $netTask = $asTaskGeneric.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($op))
        $netTask.Wait()
        $winrtStream = $netTask.Result
        if ($null -eq $winrtStream) {
            throw "OneCore lieferte keinen Audio-Stream."
        }

        $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($winrtStream)
        $fileStream = New-Object System.IO.FileStream($outPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        $netStream.CopyTo($fileStream)
        $fileStream.Flush()
    } finally {
        if ($null -ne $fileStream) { try { $fileStream.Dispose() } catch {} }
        if ($null -ne $netStream) { try { $netStream.Dispose() } catch {} }
        if ($null -ne $winrtStream) { try { $winrtStream.Dispose() } catch {} }
        if ($null -ne $synth) { try { $synth.Dispose() } catch {} }
    }
}

function Invoke-FisSapiToWav([string]$text, [string]$voiceName, [int]$rate, [string]$outPath) {
    Add-Type -AssemblyName System.Speech -ErrorAction Stop
    $sapi = $null
    try {
        $sapi = New-Object System.Speech.Synthesis.SpeechSynthesizer
        if (-not [string]::IsNullOrWhiteSpace($voiceName)) {
            $sapi.SelectVoice($voiceName)
        }
        $sapi.Rate = [math]::Max(-10, [math]::Min(10, [int][math]::Round($rate * 1.5)))
        $sapi.SetOutputToWaveFile($outPath)
        $sapi.Speak($text)
        $sapi.SetOutputToNull()
    } finally {
        if ($null -ne $sapi) {
            try { $sapi.SetOutputToNull() } catch {}
            try { $sapi.Dispose() } catch {}
        }
    }
}

function Invoke-FisPiperToWav([string]$text, [string]$modelStem, [int]$rate, [string]$outPath) {
    $piperDir = Resolve-FisPiperDir
    $piperExe = Resolve-FisPiperExe $piperDir
    if ([string]::IsNullOrWhiteSpace($piperExe)) {
        throw "piper.exe wurde in '$piperDir' nicht gefunden."
    }

    $exeDir = [System.IO.Path]::GetDirectoryName($piperExe)
    $modelPath = Resolve-FisPiperModelPath $modelStem $piperDir $exeDir
    if ([string]::IsNullOrWhiteSpace($modelPath)) {
        throw "Piper-Modell '$modelStem.onnx' nicht gefunden."
    }
    $configPath = Resolve-FisPiperConfigJson $modelPath $piperDir

    $lenScale = [math]::Max(0.65, [math]::Min(1.45, [math]::Round(1.0 - ($rate * 0.08), 2)))
    $lenScaleStr = $lenScale.ToString([System.Globalization.CultureInfo]::InvariantCulture)

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $piperExe
    $argStr = "--model `"$modelPath`" --output_file `"$outPath`" --length_scale $lenScaleStr"
    if (-not [string]::IsNullOrWhiteSpace($configPath)) {
        $argStr = "--model `"$modelPath`" --config `"$configPath`" --output_file `"$outPath`" --length_scale $lenScaleStr"
    }
    $psi.Arguments = $argStr
    $psi.WorkingDirectory = $exeDir
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    try {
        $null = $proc.Start()
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        $sw = New-Object System.IO.StreamWriter($proc.StandardInput.BaseStream, $utf8NoBom)
        try {
            $sw.WriteLine($text)
            $sw.Flush()
        } finally {
            $sw.Dispose()
        }

        $stdOut = $proc.StandardOutput.ReadToEnd()
        $stdErr = $proc.StandardError.ReadToEnd()
        if (-not $proc.WaitForExit(30000)) {
            try { $proc.Kill() } catch {}
            throw "Piper-Synthese Timeout (>30s)."
        }
        if ($proc.ExitCode -ne 0) {
            $errMsg = if (-not [string]::IsNullOrWhiteSpace($stdErr)) { $stdErr.Trim() } else { "ExitCode $($proc.ExitCode)" }
            throw "Piper-Fehler: $errMsg"
        }
    } finally {
        $proc.Dispose()
    }
}

function Invoke-FisTtsSynthesize([string]$text, [string]$reqVoiceId, [int]$rate, [string]$lang) {
    if ([string]::IsNullOrWhiteSpace($text)) {
        throw "TTS-Text darf nicht leer sein."
    }

    $clampedRate = [math]::Max(-3, [math]::Min(3, $rate))
    $vInfo = Get-FisTtsVoicesInfo
    $voice = Resolve-FisTtsVoice $vInfo.voices $reqVoiceId $lang
    if ($null -eq $voice) {
        throw "Keine TTS-Stimme gefunden (OneCore, SAPI5 oder Piper)."
    }

    $cacheDir = Get-FisTtsCacheDir
    if (-not (Test-Path -LiteralPath $cacheDir -PathType Container)) {
        $null = New-Item -ItemType Directory -Path $cacheDir -Force
    }

    $keyRaw = "v1|" + [string]$voice.engine + "|" + [string]$voice.id + "|" + $clampedRate + "|" + $lang + "|" + $text.Trim()
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $hashBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($keyRaw))
        $hashHex = ([System.BitConverter]::ToString($hashBytes)).Replace("-", "").ToLowerInvariant().Substring(0, 32)
    } finally {
        $sha.Dispose()
    }

    $cacheFile = Join-Path $cacheDir ("tts-" + $hashHex + ".wav")
    if (Test-FisWavFileValid $cacheFile) {
        return [ordered]@{
            ok        = $true
            cacheFile = $cacheFile
            cached    = $true
            voiceId   = [string]$voice.id
            engine    = [string]$voice.engine
            lang      = $lang
        }
    }

    $tmpFile = $cacheFile + ".tmp." + ([System.Guid]::NewGuid().ToString("N").Substring(0, 8)) + ".wav"
    try {
        switch ([string]$voice.engine) {
            "onecore" { Invoke-FisOneCoreToWav $text ([string]$voice.name) $clampedRate $tmpFile }
            "sapi"    { Invoke-FisSapiToWav $text ([string]$voice.name) $clampedRate $tmpFile }
            "piper"   { Invoke-FisPiperToWav $text ([string]$voice.name) $clampedRate $tmpFile }
            default   { throw "Unbekannte TTS-Engine '$($voice.engine)'." }
        }

        if (-not (Test-FisWavFileValid $tmpFile)) {
            throw "TTS-Engine '$($voice.engine)' erzeugte keine gültige WAV-Datei."
        }

        if (Test-Path -LiteralPath $cacheFile) {
            Remove-Item -LiteralPath $cacheFile -Force -ErrorAction SilentlyContinue
        }
        Move-Item -LiteralPath $tmpFile -Destination $cacheFile -Force
        Prune-FisTtsCache $cacheDir 200
    } finally {
        if (Test-Path -LiteralPath $tmpFile) {
            Remove-Item -LiteralPath $tmpFile -Force -ErrorAction SilentlyContinue
        }
    }

    return [ordered]@{
        ok        = $true
        cacheFile = $cacheFile
        cached    = $false
        voiceId   = [string]$voice.id
        engine    = [string]$voice.engine
        lang      = $lang
    }
}

function Build-FisTtsClipSequence($pack, $defaultPack, [string]$reqGong, [string]$routeId, [string]$wavPath) {
    $seq = New-Object 'System.Collections.Generic.List[XeneonHud.FisClipSpec]'
    $gongSpec = Resolve-FisGongSpec $pack $defaultPack $reqGong $routeId
    if ($null -ne $gongSpec) {
        $seq.Add($gongSpec)
        $seq.Add((New-FisPauseSpec 180))
    }
    $seq.Add((New-FisFileSpec $wavPath))
    return ,$seq
}

function Handle-TswFisRequest($req, $res, [string]$path) {
    if (($path -eq "/api/tsw/fis/packs" -and $req.Method -eq "GET") -or ($path -eq "/api/tsw/fis/scan" -and $req.Method -eq "POST")) {
        $packs = @(Get-FisPacksCatalog)
        $gongs = if ($script:FisDisableBuiltInGongs) { @("none") } else { $script:FisBuiltInGongs }
        if (-not $script:FisDisableBuiltInGongs -and ([System.Management.Automation.PSTypeName]'XeneonHud.TswFisAudioPlayer').Type) {
            try { $gongs = @([XeneonHud.TswFisAudioPlayer]::GetBuiltInGongs()) } catch {}
        }
        Send-Json $res ([ordered]@{
            ok                  = $true
            announcementsDir    = $script:AnnouncementsDir
            builtInGongs        = @($gongs)
            disableBuiltInGongs = [bool]$script:FisDisableBuiltInGongs
            packs               = @($packs)
            status              = (Get-FisStatusDto)
            config              = (Get-FisPublicConfigSlice)
        })
        return $true
    }

    if ($path -eq "/api/tsw/fis/stop" -and $req.Method -eq "POST") {
        if ($null -ne $script:FisPlayer) {
            try { $script:FisPlayer.Stop() } catch {}
        }
        Send-Json $res ([ordered]@{ ok = $true; status = (Get-FisStatusDto) })
        return $true
    }

    if ($path -eq "/api/tsw/fis/voices" -and $req.Method -eq "GET") {
        $vInfo = Get-FisTtsVoicesInfo
        Send-Json $res ([ordered]@{
            ok            = $true
            voices        = @($vInfo.voices)
            piperDetected = [bool]$vInfo.piperDetected
            piperDir      = [string]$vInfo.piperDir
            config        = (Get-FisTtsConfigSlice)
        })
        return $true
    }

    if ($path -eq "/api/tsw/fis/tts-test" -and $req.Method -eq "POST") {
        if ($null -eq $script:FisPlayer) {
            Send-Json $res ([ordered]@{ ok = $false; error = "FIS-Audioplayer ist nicht initialisiert (TswFisAudioPlayer.cs fehlt)." })
            return $true
        }

        $body = Read-JsonBody $req
        $reqVoice = if ($null -ne $body -and $null -ne $body.PSObject.Properties["voice"] -and -not [string]::IsNullOrWhiteSpace([string]$body.voice)) { ([string]$body.voice).Trim() } elseif ($null -ne $body -and $null -ne $body.PSObject.Properties["voiceId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.voiceId)) { ([string]$body.voiceId).Trim() } else { [string]$script:Config.fisTtsVoice }
        $reqRate = [int]$script:Config.fisTtsRate
        if ($null -ne $body -and $null -ne $body.PSObject.Properties["rate"] -and $null -ne $body.rate) {
            try { $reqRate = [math]::Max(-3, [math]::Min(3, [int][math]::Round([double]$body.rate))) } catch {}
        }
        $reqLang = if ($null -ne $body -and $null -ne $body.PSObject.Properties["lang"] -and -not [string]::IsNullOrWhiteSpace([string]$body.lang)) { ([string]$body.lang).Trim() } else { [string]$script:Config.fisTtsLang }
        $reqGong = if ($null -ne $body -and $null -ne $body.PSObject.Properties["gong"] -and -not [string]::IsNullOrWhiteSpace([string]$body.gong)) { ([string]$body.gong).Trim() } else { [string]$script:Config.fisGong }
        $dspMode = if ($null -ne $body -and $null -ne $body.PSObject.Properties["dspMode"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dspMode)) { ([string]$body.dspMode).Trim().ToLowerInvariant() } elseif ($null -ne $body -and $null -ne $body.PSObject.Properties["dsp"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dsp)) { ([string]$body.dsp).Trim().ToLowerInvariant() } else { [string]$script:Config.fisDspMode }
        $volume = [int]$script:Config.fisVolume
        if ($null -ne $body -and $null -ne $body.PSObject.Properties["volume"] -and $null -ne $body.volume) {
            try { $volume = [math]::Max(0, [math]::Min(100, [int][math]::Round([double]$body.volume))) } catch {}
        }
        $customText = if ($null -ne $body -and $null -ne $body.PSObject.Properties["text"] -and -not [string]::IsNullOrWhiteSpace([string]$body.text)) { ([string]$body.text).Trim() } else { "" }

        try {
            $vInfo = Get-FisTtsVoicesInfo
            $effLang = Resolve-FisTtsLanguage $reqLang $reqVoice $body $vInfo.voices
            $ttsText = if (-not [string]::IsNullOrWhiteSpace($customText)) { $customText } else { Build-FisTtsAnnouncementText "test" $effLang $body }
            $ttsRes = Invoke-FisTtsSynthesize $ttsText $reqVoice $reqRate $effLang

            $packs = @(Get-FisPacksCatalog)
            $pack = Resolve-FisPack $packs ([string]$script:Config.fisPackId) "" ""
            $defaultPack = Get-FisDefaultPack $packs
            $seq = Build-FisTtsClipSequence $pack $defaultPack $reqGong "" ([string]$ttsRes.cacheFile)
            $script:FisPlayer.PlaySequence($seq, "tts-test", $dspMode, $volume, $true)

            Send-Json $res ([ordered]@{
                ok        = $true
                label     = "tts-test"
                voiceId   = [string]$ttsRes.voiceId
                engine    = [string]$ttsRes.engine
                lang      = [string]$ttsRes.lang
                cacheFile = [string]$ttsRes.cacheFile
                cached    = [bool]$ttsRes.cached
                text      = $ttsText
                status    = (Get-FisStatusDto)
            })
        } catch {
            Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
        }
        return $true
    }

    if ($path -eq "/api/tsw/fis/open-folder" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        $target = if ($null -ne $body -and $null -ne $body.PSObject.Properties["target"] -and $null -ne $body.target) { ([string]$body.target).Trim().ToLowerInvariant() } else { "" }
        $openPath = $script:AnnouncementsDir
        if ($target -eq "piper") {
            $openPath = Resolve-FisPiperDir
        }

        $ok = $false
        $errMsg = ""
        try {
            if (-not [string]::IsNullOrWhiteSpace($openPath)) {
                if (-not (Test-Path -LiteralPath $openPath -PathType Container)) {
                    $null = New-Item -ItemType Directory -Path $openPath -Force
                }
                Start-Process "explorer.exe" -ArgumentList @($openPath)
                $ok = $true
            } else {
                $errMsg = "Zielordner nicht initialisiert."
            }
        } catch {
            $errMsg = $_.Exception.Message
        }
        Send-Json $res ([ordered]@{ ok = $ok; path = $openPath; target = $target; error = $errMsg })
        return $true
    }

    if ($path -eq "/api/tsw/fis/config" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        if ($null -ne $body) {
            Apply-AppConfig_tsw_ebula $body
            Save-Config
        }
        Send-Json $res ([ordered]@{ ok = $true; config = (Get-FisPublicConfigSlice) })
        return $true
    }

    if ($path -eq "/api/tsw/fis/map-station" -and $req.Method -eq "POST") {
        $body = Read-JsonBody $req
        $stationName = if ($null -ne $body -and $null -ne $body.PSObject.Properties["stationName"]) { ([string]$body.stationName).Trim() } else { "" }
        if ([string]::IsNullOrWhiteSpace($stationName)) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender Stationsname." })
            return $true
        }

        $packs = @(Get-FisPacksCatalog)
        $reqPackId = if ($null -ne $body.PSObject.Properties["packId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.packId)) { ([string]$body.packId).Trim() } else { "_default" }
        if ($reqPackId -eq "auto") { $reqPackId = "_default" }

        $targetPack = $null
        foreach ($p in $packs) {
            if ($p.id -ieq $reqPackId -or $p.folderName -ieq $reqPackId) { $targetPack = $p; break }
        }
        if ($null -eq $targetPack) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Ansagepaket '$reqPackId' nicht gefunden." })
            return $true
        }

        $packDir = Join-Path $script:AnnouncementsDir $targetPack.folderName
        $packJsonPath = Join-Path $packDir "pack.json"
        $doc = Read-FisPackJson $packJsonPath
        if ($null -eq $doc) {
            $doc = [ordered]@{
                id          = $targetPack.id
                name        = $targetPack.name
                description = $targetPack.description
                dlcIds      = @($targetPack.dlcIds)
                routeIds    = @($targetPack.routeIds)
                defaultGong = $targetPack.defaultGong
                stationMap  = [ordered]@{}
                phrases     = [ordered]@{}
                trueTermini = @()
                notTermini  = @()
            }
        }

        # Ensure mutable dictionary for stationMap
        $newStationMap = [ordered]@{}
        if ($doc.Contains("stationMap") -and $doc["stationMap"] -is [System.Collections.IDictionary]) {
            foreach ($mk in $doc["stationMap"].Keys) {
                if ((Normalize-FisKey ([string]$mk)) -ne (Normalize-FisKey $stationName)) {
                    $newStationMap[[string]$mk] = $doc["stationMap"][$mk]
                }
            }
        }

        $fileVal = if ($null -ne $body.PSObject.Properties["file"] -and $null -ne $body.file) { ([string]$body.file).Trim() } else { "" }
        $modeVal = if ($null -ne $body.PSObject.Properties["mode"] -and -not [string]::IsNullOrWhiteSpace([string]$body.mode)) { ([string]$body.mode).Trim().ToLowerInvariant() } else { "modular" }
        if ($modeVal -ne "full" -and $modeVal -ne "modular") { $modeVal = "modular" }

        if (-not [string]::IsNullOrWhiteSpace($fileVal)) {
            $newStationMap[$stationName] = [ordered]@{
                file = $fileVal
                mode = $modeVal
            }
        }
        $doc["stationMap"] = $newStationMap

        # Optional terminusMode: "true" | "false" | "auto"
        if ($null -ne $body.PSObject.Properties["terminusMode"] -and $null -ne $body.terminusMode) {
            $tMode = ([string]$body.terminusMode).Trim().ToLowerInvariant()
            $normTarget = Normalize-FisKey $stationName

            $trueList = New-Object 'System.Collections.Generic.List[string]'
            if ($doc.Contains("trueTermini")) {
                foreach ($t in (ConvertTo-FisStringList $doc["trueTermini"])) {
                    if ((Normalize-FisKey $t) -ne $normTarget) { $trueList.Add($t) }
                }
            }
            $notList = New-Object 'System.Collections.Generic.List[string]'
            if ($doc.Contains("notTermini")) {
                foreach ($t in (ConvertTo-FisStringList $doc["notTermini"])) {
                    if ((Normalize-FisKey $t) -ne $normTarget) { $notList.Add($t) }
                }
            }

            if ($tMode -eq "true") {
                $trueList.Add($stationName)
            } elseif ($tMode -eq "false") {
                $notList.Add($stationName)
            }
            $doc["trueTermini"] = $trueList.ToArray()
            $doc["notTermini"] = $notList.ToArray()
        }

        try {
            $jsonOut = $doc | ConvertTo-Json -Depth 8
            [System.IO.File]::WriteAllText($packJsonPath, $jsonOut, [System.Text.UTF8Encoding]::new($false))
            $updatedPacks = @(Get-FisPacksCatalog)
            Send-Json $res ([ordered]@{
                ok          = $true
                packId      = $targetPack.id
                stationName = $stationName
                packs       = @($updatedPacks)
            })
        } catch {
            Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
        }
        return $true
    }

    if ($path -eq "/api/tsw/fis/play" -and $req.Method -eq "POST") {
        if ($null -eq $script:FisPlayer) {
            Send-Json $res ([ordered]@{ ok = $false; error = "FIS-Audioplayer ist nicht initialisiert (TswFisAudioPlayer.cs fehlt)." })
            return $true
        }

        $body = Read-JsonBody $req
        if ($null -eq $body) {
            Send-Json $res ([ordered]@{ ok = $false; error = "Ungültiger JSON-Body." })
            return $true
        }

        $type = if ($null -ne $body.PSObject.Properties["type"] -and -not [string]::IsNullOrWhiteSpace([string]$body.type)) { ([string]$body.type).Trim().ToLowerInvariant() } elseif ($null -ne $body.PSObject.Properties["mode"] -and -not [string]::IsNullOrWhiteSpace([string]$body.mode)) { ([string]$body.mode).Trim().ToLowerInvariant() } else { "station" }
        $reqPackId = if ($null -ne $body.PSObject.Properties["packId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.packId)) { ([string]$body.packId).Trim() } else { [string]$script:Config.fisPackId }
        $dlcId = if ($null -ne $body.PSObject.Properties["dlcId"]) { [string]$body.dlcId } else { "" }
        $routeId = if ($null -ne $body.PSObject.Properties["routeId"]) { [string]$body.routeId } else { "" }
        $reqGong = if ($null -ne $body.PSObject.Properties["gong"] -and -not [string]::IsNullOrWhiteSpace([string]$body.gong)) { ([string]$body.gong).Trim() } else { [string]$script:Config.fisGong }
        $dspMode = if ($null -ne $body.PSObject.Properties["dspMode"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dspMode)) { ([string]$body.dspMode).Trim().ToLowerInvariant() } elseif ($null -ne $body.PSObject.Properties["dsp"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dsp)) { ([string]$body.dsp).Trim().ToLowerInvariant() } else { [string]$script:Config.fisDspMode }
        $volume = [int]$script:Config.fisVolume
        if ($null -ne $body.PSObject.Properties["volume"] -and $null -ne $body.volume) {
            try { $volume = [math]::Max(0, [math]::Min(100, [int][math]::Round([double]$body.volume))) } catch {}
        }

        $ttsMode = if ($null -ne $body.PSObject.Properties["ttsMode"] -and -not [string]::IsNullOrWhiteSpace([string]$body.ttsMode)) { ([string]$body.ttsMode).Trim().ToLowerInvariant() } else { [string]$script:Config.fisTtsMode }
        if ($ttsMode -eq "disabled" -or $ttsMode -eq "none") { $ttsMode = "off" }
        elseif ($ttsMode -eq "tts") { $ttsMode = "tts-only" }
        if ($ttsMode -ne "fallback" -and $ttsMode -ne "tts-only" -and $ttsMode -ne "off") { $ttsMode = "fallback" }

        $ttsVoice = if ($null -ne $body.PSObject.Properties["voice"] -and -not [string]::IsNullOrWhiteSpace([string]$body.voice)) { ([string]$body.voice).Trim() } elseif ($null -ne $body.PSObject.Properties["voiceId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.voiceId)) { ([string]$body.voiceId).Trim() } else { [string]$script:Config.fisTtsVoice }
        $ttsRate = [int]$script:Config.fisTtsRate
        if ($null -ne $body.PSObject.Properties["rate"] -and $null -ne $body.rate) {
            try { $ttsRate = [math]::Max(-3, [math]::Min(3, [int][math]::Round([double]$body.rate))) } catch {}
        }
        $ttsLang = if ($null -ne $body.PSObject.Properties["lang"] -and -not [string]::IsNullOrWhiteSpace([string]$body.lang)) { ([string]$body.lang).Trim() } else { [string]$script:Config.fisTtsLang }

        $packs = @(Get-FisPacksCatalog)
        $pack = Resolve-FisPack $packs $reqPackId $dlcId $routeId
        $defaultPack = Get-FisDefaultPack $packs

        if ($type -eq "tts") {
            $rawText = if ($null -ne $body.PSObject.Properties["text"] -and $null -ne $body.text) { ([string]$body.text).Trim() } else { "" }
            if ([string]::IsNullOrWhiteSpace($rawText)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender TTS-Text." })
                return $true
            }
            $label = if ($null -ne $body.PSObject.Properties["label"] -and -not [string]::IsNullOrWhiteSpace([string]$body.label)) { ([string]$body.label).Trim() } else { "tts" }
            try {
                $vInfo = Get-FisTtsVoicesInfo
                $effLang = Resolve-FisTtsLanguage $ttsLang $ttsVoice $body $vInfo.voices
                $ttsRes = Invoke-FisTtsSynthesize $rawText $ttsVoice $ttsRate $effLang
                $seq = Build-FisTtsClipSequence $pack $defaultPack $reqGong $routeId ([string]$ttsRes.cacheFile)
                $script:FisPlayer.PlaySequence($seq, $label, $dspMode, $volume, $true)
                Send-Json $res ([ordered]@{
                    ok        = $true
                    label     = $label
                    packId    = if ($null -ne $pack) { $pack.id } else { "" }
                    clipCount = $seq.Count
                    tts       = $true
                    voiceId   = [string]$ttsRes.voiceId
                    engine    = [string]$ttsRes.engine
                    lang      = [string]$ttsRes.lang
                    cacheFile = [string]$ttsRes.cacheFile
                    text      = $rawText
                    status    = (Get-FisStatusDto)
                })
            } catch {
                Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
            }
            return $true
        }

        if ($type -eq "station") {
            $stationName = if ($null -ne $body.PSObject.Properties["stationName"]) { ([string]$body.stationName).Trim() } else { "" }
            if ([string]::IsNullOrWhiteSpace($stationName)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender Stationsname." })
                return $true
            }
            $seq = $null
            if ($ttsMode -ne "tts-only") {
                $seq = Build-FisStationSequence $pack $defaultPack $body $reqGong
            }
            $usedTts = $false
            $ttsMeta = $null
            $ttsText = ""
            if (($null -eq $seq -or $seq.Count -eq 0) -and $ttsMode -ne "off") {
                try {
                    $vInfo = Get-FisTtsVoicesInfo
                    $effLang = Resolve-FisTtsLanguage $ttsLang $ttsVoice $body $vInfo.voices
                    $ttsText = Build-FisTtsAnnouncementText "station" $effLang $body
                    $ttsMeta = Invoke-FisTtsSynthesize $ttsText $ttsVoice $ttsRate $effLang
                    $seq = Build-FisTtsClipSequence $pack $defaultPack $reqGong $routeId ([string]$ttsMeta.cacheFile)
                    $usedTts = $true
                } catch {
                    Send-Json $res ([ordered]@{
                        ok     = $false
                        error  = "TTS-Station-Ansage fehlgeschlagen: $($_.Exception.Message)"
                        packId = if ($null -ne $pack) { $pack.id } else { "" }
                    })
                    return $true
                }
            }
            if ($null -eq $seq -or $seq.Count -eq 0) {
                Send-Json $res ([ordered]@{
                    ok     = $false
                    error  = "Keine Ansagedatei für Station '$stationName' gefunden."
                    packId = if ($null -ne $pack) { $pack.id } else { "" }
                })
                return $true
            }
            $label = $stationName
            try {
                $script:FisPlayer.PlaySequence($seq, $label, $dspMode, $volume, $true)
                $respObj = [ordered]@{
                    ok        = $true
                    label     = $label
                    packId    = if ($null -ne $pack) { $pack.id } else { "" }
                    clipCount = $seq.Count
                    tts       = $usedTts
                    status    = (Get-FisStatusDto)
                }
                if ($usedTts -and $null -ne $ttsMeta) {
                    $respObj["voiceId"] = [string]$ttsMeta.voiceId
                    $respObj["engine"] = [string]$ttsMeta.engine
                    $respObj["lang"] = [string]$ttsMeta.lang
                    $respObj["cacheFile"] = [string]$ttsMeta.cacheFile
                    $respObj["text"] = $ttsText
                }
                Send-Json $res $respObj
            } catch {
                Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
            }
            return $true
        }

        if ($type -eq "special") {
            $specialKey = if ($null -ne $body.PSObject.Properties["specialKey"]) { ([string]$body.specialKey).Trim() } else { "" }
            if ([string]::IsNullOrWhiteSpace($specialKey)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender specialKey." })
                return $true
            }
            $seq = New-Object 'System.Collections.Generic.List[XeneonHud.FisClipSpec]'
            $usedTts = $false
            $ttsMeta = $null
            $ttsText = ""
            if ((Normalize-FisKey $specialKey) -eq "gong") {
                $gSpec = Resolve-FisGongSpec $pack $defaultPack $reqGong $routeId
                if ($null -eq $gSpec) {
                    if ($script:FisDisableBuiltInGongs) {
                        Send-Json $res ([ordered]@{ ok = $false; error = "Kein eigener Gong im Soundpack hinterlegt." })
                        return $true
                    }
                    $gSpec = New-FisGongSpec "db-3tone"
                }
                $seq.Add($gSpec)
            } else {
                $spPath = ""
                if ($ttsMode -ne "tts-only") {
                    $spPath = Resolve-FisPhrasePath $pack $defaultPack $specialKey
                }
                $ttsSpecialKeys = @("welcome", "delay", "signal", "depart", "begruessung", "begrussung", "willkommen", "verspaetung", "verzoegerung", "signalhalt", "zurueckbleiben")
                $spNorm = $specialKey.Trim().ToLowerInvariant()
                if ([string]::IsNullOrWhiteSpace($spPath) -and $ttsMode -ne "off" -and ($ttsSpecialKeys -contains $spNorm)) {
                    try {
                        $vInfo = Get-FisTtsVoicesInfo
                        $effLang = Resolve-FisTtsLanguage $ttsLang $ttsVoice $body $vInfo.voices
                        $ttsText = Build-FisTtsAnnouncementText $spNorm $effLang $body
                        $ttsMeta = Invoke-FisTtsSynthesize $ttsText $ttsVoice $ttsRate $effLang
                        $seq = Build-FisTtsClipSequence $pack $defaultPack $reqGong $routeId ([string]$ttsMeta.cacheFile)
                        $usedTts = $true
                    } catch {
                        Send-Json $res ([ordered]@{ ok = $false; error = "TTS-Sonderansage fehlgeschlagen: $($_.Exception.Message)" })
                        return $true
                    }
                } else {
                    if ([string]::IsNullOrWhiteSpace($spPath)) {
                        Send-Json $res ([ordered]@{ ok = $false; error = "Sonderansage '$specialKey' nicht gefunden." })
                        return $true
                    }
                    $gSpec = Resolve-FisGongSpec $pack $defaultPack $reqGong $routeId
                    if ($null -ne $gSpec) {
                        $seq.Add($gSpec)
                        $seq.Add((New-FisPauseSpec 160))
                    }
                    $seq.Add((New-FisFileSpec $spPath))
                }
            }
            try {
                $script:FisPlayer.PlaySequence($seq, $specialKey, $dspMode, $volume, $true)
                $respObj = [ordered]@{
                    ok        = $true
                    label     = $specialKey
                    packId    = if ($null -ne $pack) { $pack.id } else { "" }
                    clipCount = $seq.Count
                    tts       = $usedTts
                    status    = (Get-FisStatusDto)
                }
                if ($usedTts -and $null -ne $ttsMeta) {
                    $respObj["voiceId"] = [string]$ttsMeta.voiceId
                    $respObj["engine"] = [string]$ttsMeta.engine
                    $respObj["lang"] = [string]$ttsMeta.lang
                    $respObj["cacheFile"] = [string]$ttsMeta.cacheFile
                    $respObj["text"] = $ttsText
                }
                Send-Json $res $respObj
            } catch {
                Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
            }
            return $true
        }

        if ($type -eq "file") {
            $fileRef = if ($null -ne $body.PSObject.Properties["file"]) { ([string]$body.file).Trim() } else { "" }
            if ([string]::IsNullOrWhiteSpace($fileRef)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender Dateipfad." })
                return $true
            }
            $resolvedFile = ""
            foreach ($candPack in @($pack, $defaultPack)) {
                if ($null -eq $candPack) { continue }
                $resolvedFile = Resolve-FisPackFile (Join-Path $script:AnnouncementsDir $candPack.folderName) $fileRef
                if (-not [string]::IsNullOrWhiteSpace($resolvedFile)) { break }
            }
            if ([string]::IsNullOrWhiteSpace($resolvedFile) -and -not [string]::IsNullOrWhiteSpace($script:AnnouncementsDir)) {
                $resolvedFile = Resolve-FisPackFile $script:AnnouncementsDir $fileRef
            }
            if ([string]::IsNullOrWhiteSpace($resolvedFile)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Audiodatei '$fileRef' nicht gefunden." })
                return $true
            }

            $seq = New-Object 'System.Collections.Generic.List[XeneonHud.FisClipSpec]'
            $hasExplicitGong = ($null -ne $body.PSObject.Properties["gong"] -and -not [string]::IsNullOrWhiteSpace([string]$body.gong))
            if ($hasExplicitGong) {
                $gSpec = Resolve-FisGongSpec $pack $defaultPack $reqGong $routeId
                if ($null -ne $gSpec) {
                    $seq.Add($gSpec)
                    $seq.Add((New-FisPauseSpec 160))
                }
            }
            $seq.Add((New-FisFileSpec $resolvedFile))

            $label = [System.IO.Path]::GetFileNameWithoutExtension($resolvedFile)
            try {
                $script:FisPlayer.PlaySequence($seq, $label, $dspMode, $volume, $true)
                Send-Json $res ([ordered]@{
                    ok        = $true
                    label     = $label
                    packId    = if ($null -ne $pack) { $pack.id } else { "" }
                    clipCount = $seq.Count
                    status    = (Get-FisStatusDto)
                })
            } catch {
                Send-Json $res ([ordered]@{ ok = $false; error = $_.Exception.Message })
            }
            return $true
        }

        Send-Json $res ([ordered]@{ ok = $false; error = "Unbekannter Ansagetyp '$type'." })
        return $true
    }

    Send-Json $res ([ordered]@{ ok = $false; error = "Unbekannter FIS-Endpunkt: $path" }) 404
    return $true
}
