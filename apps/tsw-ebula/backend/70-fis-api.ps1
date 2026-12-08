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
    }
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

    if ($path -eq "/api/tsw/fis/open-folder" -and $req.Method -eq "POST") {
        $ok = $false
        $errMsg = ""
        try {
            if (-not [string]::IsNullOrWhiteSpace($script:AnnouncementsDir)) {
                if (-not (Test-Path -LiteralPath $script:AnnouncementsDir -PathType Container)) {
                    $null = New-Item -ItemType Directory -Path $script:AnnouncementsDir -Force
                }
                Start-Process "explorer.exe" -ArgumentList @($script:AnnouncementsDir)
                $ok = $true
            } else {
                $errMsg = "AnnouncementsDir nicht initialisiert."
            }
        } catch {
            $errMsg = $_.Exception.Message
        }
        Send-Json $res ([ordered]@{ ok = $ok; path = $script:AnnouncementsDir; error = $errMsg })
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

        $type = if ($null -ne $body.PSObject.Properties["type"] -and -not [string]::IsNullOrWhiteSpace([string]$body.type)) { ([string]$body.type).Trim().ToLowerInvariant() } else { "station" }
        $reqPackId = if ($null -ne $body.PSObject.Properties["packId"] -and -not [string]::IsNullOrWhiteSpace([string]$body.packId)) { ([string]$body.packId).Trim() } else { [string]$script:Config.fisPackId }
        $dlcId = if ($null -ne $body.PSObject.Properties["dlcId"]) { [string]$body.dlcId } else { "" }
        $routeId = if ($null -ne $body.PSObject.Properties["routeId"]) { [string]$body.routeId } else { "" }
        $reqGong = if ($null -ne $body.PSObject.Properties["gong"] -and -not [string]::IsNullOrWhiteSpace([string]$body.gong)) { ([string]$body.gong).Trim() } else { [string]$script:Config.fisGong }
        $dspMode = if ($null -ne $body.PSObject.Properties["dspMode"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dspMode)) { ([string]$body.dspMode).Trim().ToLowerInvariant() } elseif ($null -ne $body.PSObject.Properties["dsp"] -and -not [string]::IsNullOrWhiteSpace([string]$body.dsp)) { ([string]$body.dsp).Trim().ToLowerInvariant() } else { [string]$script:Config.fisDspMode }
        $volume = [int]$script:Config.fisVolume
        if ($null -ne $body.PSObject.Properties["volume"] -and $null -ne $body.volume) {
            try { $volume = [math]::Max(0, [math]::Min(100, [int][math]::Round([double]$body.volume))) } catch {}
        }

        $packs = @(Get-FisPacksCatalog)
        $pack = Resolve-FisPack $packs $reqPackId $dlcId $routeId
        $defaultPack = Get-FisDefaultPack $packs

        if ($type -eq "station") {
            $stationName = if ($null -ne $body.PSObject.Properties["stationName"]) { ([string]$body.stationName).Trim() } else { "" }
            if ([string]::IsNullOrWhiteSpace($stationName)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender Stationsname." })
                return $true
            }
            $seq = Build-FisStationSequence $pack $defaultPack $body $reqGong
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

        if ($type -eq "special") {
            $specialKey = if ($null -ne $body.PSObject.Properties["specialKey"]) { ([string]$body.specialKey).Trim() } else { "" }
            if ([string]::IsNullOrWhiteSpace($specialKey)) {
                Send-Json $res ([ordered]@{ ok = $false; error = "Fehlender specialKey." })
                return $true
            }
            $seq = New-Object 'System.Collections.Generic.List[XeneonHud.FisClipSpec]'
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
                $spPath = Resolve-FisPhrasePath $pack $defaultPack $specialKey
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
            try {
                $script:FisPlayer.PlaySequence($seq, $specialKey, $dspMode, $volume, $true)
                Send-Json $res ([ordered]@{
                    ok        = $true
                    label     = $specialKey
                    packId    = if ($null -ne $pack) { $pack.id } else { "" }
                    clipCount = $seq.Count
                    status    = (Get-FisStatusDto)
                })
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
