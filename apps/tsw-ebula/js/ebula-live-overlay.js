// TSW Companion Frontend Module: Service Schedule & Live TSW TrackData Overlay
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state } = H;

  function overlayMatchedService({
    tsw,
    tswCfg,
    activeRoute,
    effectiveKm,
    activeDir,
    gpsMatched,
    isDemoMode,
    isOnFoot,
    effectiveInCab,
    explicitNoService,
    rawSvcName,
    realSvcName,
    built,
  }) {
    // Overlay real in-game TSW service schedule: adapt eBuLa strictly to the actual train's stops, times & terminus!
    // Never guess random AI timetable services when walking on foot OR when TSW explicitly reports serviceName="None"!
    let sourceLabel = built.sourceLabel;
    let hasAuthenticVmax = Boolean(built.hasAuthenticVmax);
    let vzgMapper = built.vzgMapper || null;
    let displayKm = built.displayKm != null ? built.displayKm : effectiveKm;
    let rows = built.rows;

    let matchedSvcInfo = null;
    tswCfg._routeEndDistM = null;
    const canMatchService = Boolean(!isDemoMode && activeRoute && !isOnFoot && !explicitNoService && (realSvcName.length >= 3 || (effectiveInCab && rawSvcName === "")));
    if (!canMatchService) {
      tswCfg._lockedService = null;
    }
    if (canMatchService) {
      fn.ensureTswServices(activeRoute);
      const cacheKey = activeRoute.serviceKey || activeRoute.group || activeRoute.id;
      const svcs = cacheKey ? tswCfg.servicesCache[cacheKey] : null;
      if (svcs && svcs.length > 0 && (tsw.simTime || realSvcName)) {
        const liveSvcNorm = realSvcName.toLowerCase().replace(/[^a-z0-9]+/g, "");
        const objCount = Number(tsw.objectiveCount || 0);
        const objCur = (typeof tsw.objectiveCurrent === "number" ? tsw.objectiveCurrent : -1);
        let lock = tswCfg._lockedService;
        let lockedSvc = null;
        if (lock) {
          let lockValid = lock.routeId === activeRoute.id
            && lock.cacheKey === cacheKey
            && lock.liveSvcNorm === liveSvcNorm;
          if (lockValid && objCount > 0 && lock.objCount > 0 && objCount !== lock.objCount) lockValid = false;
          if (lockValid && objCur === 0 && lock.maxObjCur > 0) lockValid = false;
          if (lockValid) {
            lockedSvc = svcs.find((s) => fn.getServiceFingerprint(s) === lock.fp) || null;
            if (!lockedSvc) lockValid = false;
          }
          const lockSimMin = fn.hhmmToMin(tsw.simTime);
          if (lockValid && lockedSvc && lock.lastFinalDistM != null && Math.abs(lock.lastFinalDistM) <= 600 && lock.maxObjCur > 0 && lockSimMin != null) {
            const lStops = Array.isArray(lockedSvc.stops) ? lockedSvc.stops : [];
            const lastStop = lStops.length > 0 ? lStops[lStops.length - 1] : null;
            const lastMin = lastStop ? fn.hhmmToMin(lastStop.arr || lastStop.dep) : null;
            if (lastMin != null) {
              let pastEnd = lockSimMin - lastMin;
              if (pastEnd < -720) pastEnd += 1440;
              if (pastEnd > 1) {
                const probe = fn.matchActiveTswService(svcs, tsw.simTime, rows, realSvcName);
                if (probe && probe.service && fn.getServiceFingerprint(probe.service) !== lock.fp) {
                  lockValid = false;
                }
              }
            }
          }
          if (lockValid && lockedSvc) {
            if (objCur > lock.maxObjCur) lock.maxObjCur = objCur;
            if (lock.objCount === 0 && objCount > 0) lock.objCount = objCount;
            matchedSvcInfo = { service: lockedSvc, stopIdx: 0 };
          } else {
            tswCfg._lockedService = null;
          }
        }
        if (!matchedSvcInfo) {
          matchedSvcInfo = fn.matchActiveTswService(svcs, tsw.simTime, rows, realSvcName);
          if (matchedSvcInfo && matchedSvcInfo.service) {
            tswCfg._lockedService = {
              fp: fn.getServiceFingerprint(matchedSvcInfo.service),
              routeId: activeRoute.id,
              cacheKey,
              liveSvcNorm,
              objCount,
              maxObjCur: Math.max(0, objCur),
              lastFinalDistM: null,
            };
          } else {
            tswCfg._lockedService = null;
          }
        }
        if (matchedSvcInfo && matchedSvcInfo.service) {
          const svc = matchedSvcInfo.service;
          const lastStopObj = svc.stops[svc.stops.length - 1];
          const destName = (lastStopObj ? (lastStopObj.station || lastStopObj.name || "") : "")
            .replace(/\s+(?:Platform|Bahnsteig|Bstg|Pl|Gl\.?|Track|Siding)\b.*$/i, "")
            .trim();

          const scoreStopName = (rNorm, sNorm) => {
            if (!rNorm || !sNorm || rNorm.length < 3 || sNorm.length < 3) return 0;
            const rFold = fn.foldUmlautsAscii(rNorm);
            const sFold = fn.foldUmlautsAscii(sNorm);
            if (rNorm === sNorm || rFold === sFold) return 100;
            const rNoHbf = rFold.replace(/\bhbf\b/g, "").replace(/\s+/g, " ").trim();
            const sNoHbf = sFold.replace(/\bhbf\b/g, "").replace(/\s+/g, " ").trim();
            if (rNoHbf.length >= 4 && rNoHbf === sNoHbf) return 92;
            // Prefix-only match (never match "Spital am Semmering" or "Steinhaus am Semmering" to "Semmering"!)
            if (rFold.startsWith(sFold + " ") || sFold.startsWith(rFold + " ")) {
              const longer = rFold.length > sFold.length ? rFold : sFold;
              const shorter = rFold.length > sFold.length ? sFold : rFold;
              const tail = longer.slice(shorter.length + 1).trim();
              if (/^(nord|sued|sud|ost|west|mitte|flughafen|messe|bad|stadt|dorf|werk|tief)\b/.test(tail)) return 0;
              return 75;
            }
            return 0;
          };

          // If standing still (e.g. Kopfbahnhof / Dresden Hbf) and the matched service's destination clearly lies in the opposite km direction, auto-align direction!
          if (!tswCfg.manualDirection && destName && Array.isArray(activeRoute.entries)) {
            const destNorm = fn.normStationShort(destName);
            let destEntry = null;
            let bestDestScore = 0;
            if (destNorm.length >= 3) {
              for (const e of activeRoute.entries) {
                if (e.kind !== "station" || typeof e.km !== "number") continue;
                const sc = scoreStopName(fn.normStationShort(e.label), destNorm);
                if (sc > bestDestScore) { bestDestScore = sc; destEntry = e; }
              }
            }
            if (destEntry && Math.abs(destEntry.km - effectiveKm) > 1.2) {
              const neededDir = destEntry.km > effectiveKm ? "asc" : "desc";
              if (neededDir !== activeDir) {
                tswCfg.direction = neededDir;
                built = fn.buildUnifiedEbulaRows(tsw, activeRoute, effectiveKm, neededDir, gpsMatched);
                sourceLabel = built.sourceLabel;
                hasAuthenticVmax = Boolean(built.hasAuthenticVmax);
                vzgMapper = built.vzgMapper || null;
                displayKm = built.displayKm != null ? built.displayKm : effectiveKm;
                rows = built.rows;
              }
            }
          }

          if (svc.name) {
            $("ebula-train-id").textContent = destName ? `${svc.name} → ${destName}` : svc.name;
          }

          let finalStopDistM = null;
          let maxStopDistM = -Infinity;

          const fmtWholeMinHhmm = (rawMin) => {
            if (rawMin == null || !Number.isFinite(rawMin)) return "";
            const wholeMin = ((Math.round(rawMin) % 1440) + 1440) % 1440;
            const hh = String(Math.floor(wholeMin / 60)).padStart(2, "0");
            const mm = String(wholeMin % 60).padStart(2, "0");
            return `${hh}:${mm}`;
          };

          // Attach real An/Ab times, platform & door side with strict 1-to-1 stop matching (no false substring Halte!)
          const stationRows = rows.filter((r) => r.kind === "station");
          for (const r of stationRows) {
            if (r.isTunnelExt) continue;
            r.isScheduledStop = false;
            r.isFinalStop = false;
            r.isPassingStation = true;
            r.tag = r.isHp ? "Hp" : "Bf";
            r.time = "";
            r.detail = H.t("tsw.row.passThrough");
          }
          const assignedRows = new Set();
          let firstMatchedTimeMin = null;
          let finalMatchedTimeMin = null;
          for (let stIdx = 0; stIdx < svc.stops.length; stIdx++) {
            const st = svc.stops[stIdx];
            const sNorm = fn.normStationShort(st.station || st.name);
            if (sNorm.length < 3) continue;
            let bestRow = null;
            let bestScore = 0;
            for (const r of stationRows) {
              if (r.isTunnelExt || assignedRows.has(r)) continue;
              const sc = scoreStopName(fn.normStationShort(r.label), sNorm);
              if (sc > bestScore) {
                bestScore = sc;
                bestRow = r;
              }
            }
            if (bestRow) {
              assignedRows.add(bestRow);
              const isFinal = stIdx === svc.stops.length - 1;
              bestRow.isScheduledStop = true;
              bestRow.isPassingStation = false;
              bestRow.isFinalStop = isFinal;
              bestRow.tag = isFinal ? "END" : "HALT";
              bestRow.time = (st.arr && st.dep && st.arr !== st.dep)
                ? `${st.arr}/${st.dep}`
                : (st.dep || st.arr || bestRow.time);
              bestRow.door = st.door || "";
              const doorTag = st.door === "left" ? H.t("tsw.row.doorL") : (st.door === "right" ? H.t("tsw.row.doorR") : "");
              const platMatch = String(st.name || "").match(/\b(?:Platform|Bahnsteig|Bstg|Pl\.?|Gl\.?|Gleis|Track|Siding)\s+([A-Za-z0-9\-/]+)/i);
              const platTag = platMatch ? `${H.t("tsw.row.platformShort")} ${platMatch[1]}` : "";
              const extras = [isFinal ? H.t("tsw.row.terminus") : "", platTag, doorTag].filter(Boolean).join(" · ");
              bestRow.detail = extras || (stIdx === 0 ? H.t("tsw.row.departure") : H.t("tsw.row.scheduledStop"));
              if (stIdx === 0) firstMatchedTimeMin = fn.hhmmToMin(st.dep || st.arr);
              if (isFinal) {
                finalStopDistM = bestRow.distM;
                finalMatchedTimeMin = fn.hhmmToMin(st.arr || st.dep);
              }
              if (bestRow.distM > maxStopDistM) maxStopDistM = bestRow.distM;
            }
          }

          const tunExtRows = stationRows.filter((r) => r.isTunnelExt);
          if (tunExtRows.length > 0) {
            for (const r of tunExtRows) {
              const off = Number(r.tunnelOffsetMin || 0);
              r.isScheduledStop = true;
              r.isPassingStation = false;
              r.isFinalStop = false;
              r.tag = "HALT";
              if (off > 0 && finalMatchedTimeMin != null) {
                r.time = fmtWholeMinHhmm(finalMatchedTimeMin + off);
              } else if (off < 0 && firstMatchedTimeMin != null) {
                r.time = fmtWholeMinHhmm(firstMatchedTimeMin + off);
              }
              const platTxt = r._origPlatform || "";
              const noteTxt = off > 0 ? H.t("tsw.row.continuation") : H.t("tsw.row.preRun");
              r.detail = [platTxt, noteTxt].filter(Boolean).join(" · ");
            }
          }

          if (finalStopDistM != null) {
            tswCfg._routeEndDistM = finalStopDistM;
            if (tswCfg._lockedService) tswCfg._lockedService.lastFinalDistM = finalStopDistM;
          }

          // Compute realistic live schedule delta by interpolating between last passed stop & next scheduled stop
          const simMin = fn.hhmmToMin(tsw.simTime);
          const delayEl = $("ebula-delay-pill");
          if (delayEl && simMin != null) {
            const schedRows = rows.filter((r) => r.isScheduledStop && !r.isTunnelExt && r.time);
            let prevSched = null;
            let nextSched = null;
            for (const sr of schedRows) {
              if (sr.distM <= 120) prevSched = sr;
              else if (!nextSched) nextSched = sr;
            }
            const parseFirstMin = (t) => fn.hhmmToMin(String(t || "").split("/")[0]);
            const parseLastMin = (t) => {
              const parts = String(t || "").split("/");
              return fn.hhmmToMin(parts[parts.length - 1]);
            };
            let expectedMin = null;
            if (prevSched && nextSched && Math.abs(prevSched.distM) < 60000 && nextSched.distM > 0) {
              const tDep = parseLastMin(prevSched.time);
              const tArr = parseFirstMin(nextSched.time);
              const totalSpan = nextSched.distM - prevSched.distM;
              if (tDep != null && tArr != null && totalSpan > 100) {
                const frac = Math.max(0, Math.min(1, (0 - prevSched.distM) / totalSpan));
                let spanMin = tArr - tDep;
                if (spanMin < -720) spanMin += 1440;
                expectedMin = tDep + frac * spanMin;
              }
            } else if (prevSched && Math.abs(prevSched.distM) <= 1500) {
              expectedMin = parseLastMin(prevSched.time);
            } else if (nextSched && nextSched.distM <= 1500) {
              expectedMin = parseFirstMin(nextSched.time);
            }
            if (expectedMin != null) {
              let deltaMin = simMin - expectedMin;
              if (deltaMin > 720) deltaMin -= 1440;
              if (deltaMin < -720) deltaMin += 1440;
              const sign = deltaMin >= 0 ? "+" : "−";
              delayEl.textContent = `${sign}${fn.fmtDeNum(Math.abs(deltaMin), 1)} min`;
              delayEl.classList.toggle("late", deltaMin >= 2);
              delayEl.classList.toggle("on-time", deltaMin < 2);
            } else {
              delayEl.textContent = "+0,0 min";
              delayEl.classList.remove("late");
              delayEl.classList.add("on-time");
            }
          }
        }
      }
    }

    return {
      matchedSvcInfo,
      built: {
        sourceLabel,
        hasAuthenticVmax,
        vzgMapper,
        displayKm,
        rows,
      },
    };
  }

  function overlayLiveTrackData({
    rows,
    tsw,
    tswCfg,
    activeRoute,
    effectiveKm,
    activeDir,
    dirSign,
    vzgMapper,
    curLimit,
    isDemoMode,
    isPrebakedPak,
    matchedSvcInfo,
    useMph,
  }) {
    // Overlay live TSW TrackData only on legacy non-PAK routes; prebaked PAK routes already carry exact UE4 stations, signals & Vmax.
    let activeLiveReachM = 0;
    if (!isDemoMode) {
      const liveEvs = Array.isArray(tsw.events) ? tsw.events : [];
      if (isPrebakedPak) {
        if (!matchedSvcInfo) {
          const liveStations = liveEvs.filter((ev) =>
            ev.kind === "station"
            && ev.distanceM >= -60
            && ev.schedTime
            && !/^destination$/i.test(String(ev.detail || "").trim())
          );
          for (const ls of liveStations) {
            const lsNorm = fn.foldUmlautsAscii(fn.normStationShort(ls.label));
            const lsNoHbf = lsNorm.replace(/\bhbf\b/g, "").replace(/\s+/g, " ").trim();
            if (lsNoHbf.length < 3) continue;
            let matchRow = null;
            let bestGap = 4501;
            for (const r of rows) {
              if (r.kind !== "station" || r.time) continue;
              if (r.passed && ls.distanceM > 250) continue;
              const distDelta = Math.abs(r.distM - ls.distanceM);
              if (distDelta > 4500) continue;
              const rNorm = fn.foldUmlautsAscii(fn.normStationShort(r.label));
              const rNoHbf = rNorm.replace(/\bhbf\b/g, "").replace(/\s+/g, " ").trim();
              if ((rNorm === lsNorm || rNoHbf === lsNoHbf) && distDelta < bestGap) {
                bestGap = distDelta;
                matchRow = r;
              }
            }
            if (matchRow && !matchRow.time) {
              matchRow.time = ls.schedTime;
            }
          }
        }
        const MAX_RELIABLE_TSW_SPEED_DIST_M = 5500;
        for (const ev of liveEvs) {
          if (ev.kind !== "speed" || !(ev.speedKmh > 0) || ev.distanceM < 0 || ev.distanceM > MAX_RELIABLE_TSW_SPEED_DIST_M) continue;
          const isLaSp = /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${ev.label || ""} ${ev.detail || ""}`);
          if (!isLaSp) continue;
          const spKmh = Math.round(Number(ev.speedKmh || 0));
          const spDist = Math.round(Number(ev.distanceM || 0));
          const spTswKm = Math.round((effectiveKm + (dirSign * spDist) / 1000) * 10) / 10;
          rows.push({
            km: vzgMapper ? vzgMapper.toVzg(spTswKm) : spTswKm,
            vmax: spKmh,
            kind: "speed",
            label: `La · ${fn.convertSpeed(spKmh, useMph)} ${useMph ? "mph" : "km/h"}`,
            detail: ev.detail || H.t("tsw.row.laDetail"),
            grad: 0,
            time: "",
            tag: "Lf 1",
            isLa: true,
            isLiveSpeed: true,
            distM: spDist,
            passed: false,
          });
        }
      } else {
        const liveStations = liveEvs.filter((ev) =>
          ev.kind === "station"
          && ev.distanceM >= -60
          && !/^destination$/i.test(String(ev.detail || "").trim())
        );
        let lastMatchedGeoDistM = -Infinity;
        const unmatchedLiveDists = [];

        for (const ls of liveStations) {
          const lsNorm = fn.foldUmlautsAscii(fn.normStationShort(ls.label));
          const lsNoHbf = lsNorm.replace(/\bhbf\b/g, "").replace(/\s+/g, " ").trim();
          // 1) First try strict name match against ANY station row within +-4500m (handles Düren 1 <-> Düren Hbf!)
          let matchRow = null;
          if (lsNoHbf.length >= 3) {
            let bestGap = 4501;
            for (const r of rows) {
              if (r.kind !== "station") continue;
              if (r.passed && ls.distanceM > 250) continue;
              const distDelta = Math.abs(r.distM - ls.distanceM);
              if (distDelta > 4500) continue;
              const rNorm = fn.foldUmlautsAscii(fn.normStationShort(r.label));
              const rNoHbf = rNorm.replace(/\bhbf\b/g, "").replace(/\s+/g, " ").trim();
              let prefixOk = false;
              if (lsNoHbf.length >= 4 && rNoHbf.length >= 4 && (rNoHbf.startsWith(lsNoHbf + " ") || lsNoHbf.startsWith(rNoHbf + " "))) {
                const longer = rNoHbf.length > lsNoHbf.length ? rNoHbf : lsNoHbf;
                const shorter = rNoHbf.length > lsNoHbf.length ? lsNoHbf : rNoHbf;
                const tail = longer.slice(shorter.length + 1).trim();
                // Never let a suburban/freight station (e.g. "Heilbronn Sülmertor", "Hanau West", "Frankfurt Süd") hijack an Hbf!
                const rowIsHbf = /\bhbf\b/.test(rNorm);
                const liveIsHbf = /\bhbf\b/.test(lsNorm);
                const hbfHijack = rowIsHbf && !liveIsHbf && lsNoHbf.length > rNoHbf.length;
                if (!hbfHijack && !/^(nord|sued|sud|ost|west|mitte|flughafen|messe|bad|stadt|dorf|werk|tief|hafen|gbf|pbf|abstell|rangier|kanal|suelmertor|karlstor|boeckingen|klingenberg)\b/.test(tail)) {
                  prefixOk = true;
                }
              }
              const exactOrPrefix = (rNorm === lsNorm)
                || (lsNoHbf.length >= 4 && rNoHbf === lsNoHbf)
                || prefixOk;
              if (exactOrPrefix && distDelta < bestGap) {
                bestGap = distDelta;
                matchRow = r;
              }
            }
          }
          // 2) Fallback: closest station row within 350m (NEVER match non-station markers like LZB-Ende or Bksig!)
          if (!matchRow) {
            let bestGap = 350;
            for (const r of rows) {
              if (r.kind !== "station") continue;
              if (r.passed && ls.distanceM > 150) continue;
              const distDelta = Math.abs(r.distM - ls.distanceM);
              if (distDelta < bestGap) {
                bestGap = distDelta;
                matchRow = r;
              }
            }
          }
          if (matchRow) {
            matchRow.kind = "station";
            matchRow.isLiveStop = !matchRow.isPassingStation;
            // DriverAid.TrackData lists ALL platforms along the path (including pass-through platforms for ICE/IC!).
            // Only mark as "HALT" if we actually have a scheduled stop/time; otherwise keep neutral Bf/Hp!
            if (!matchRow.isScheduledStop && !matchRow.isPassingStation) {
              if (ls.schedTime) matchRow.tag = "HALT";
              else if (!matchRow.tag || /^halt$/i.test(matchRow.tag)) matchRow.tag = matchRow.isHp ? "Hp" : "Bf";
            }
            if (ls.distanceM >= -220) {
              const dRounded = Math.round(ls.distanceM);
              if (Number(ls.platformLengthM || 0) > 0) {
                matchRow.platformLenM = Math.round(Number(ls.platformLengthM));
              }
              if (matchRow._liveSnappedDistM != null && Math.abs(dRounded - matchRow._liveSnappedDistM) >= 35 && Math.abs(dRounded - matchRow._liveSnappedDistM) <= 650) {
                // TSW sent both platform ENTRY (stations[]) and platform EXIT (markers[]) for the same platform -> use exact platform CENTER!
                const pMin = Math.min(matchRow._liveSnappedDistM, dRounded);
                const pMax = Math.max(matchRow._liveSnappedDistM, dRounded);
                matchRow.distM = Math.round((pMin + pMax) / 2);
                matchRow._livePlatStartM = pMin;
                matchRow._livePlatEndM = pMax;
                if (!matchRow.platformLenM) matchRow.platformLenM = pMax - pMin;
              } else {
                matchRow.distM = dRounded;
                matchRow._liveSnappedDistM = dRounded;
              }
              matchRow.isLiveSnapped = true;
              matchRow.passed = matchRow.distM < -200;
            }
            if (ls.schedTime) {
              // Prefer TSW's live Objective schedule time if static timetable has none OR is >40 min off (e.g. TSW 6 vs old DRA fallback timetable!)
              const curTMin = fn.hhmmToMin(String(matchRow.time || "").split("/")[0]);
              const liveTMin = fn.hhmmToMin(ls.schedTime);
              let tGap = (curTMin != null && liveTMin != null) ? Math.abs(curTMin - liveTMin) : 999;
              if (tGap > 720) tGap = 1440 - tGap;
              if (!matchRow.time || tGap > 40) matchRow.time = ls.schedTime;
            }
            if (ls.detail && !matchRow.isPassingStation && (!matchRow.detail || /Bf\s*\/\s*Halt|RE\s*10|PZB|S-Bahn parallel/i.test(matchRow.detail))) matchRow.detail = ls.detail;
            if (ls.distanceM > lastMatchedGeoDistM) lastMatchedGeoDistM = ls.distanceM;
          } else if (ls.label && ls.label !== "Halt") {
            if (ls.distanceM > 150) unmatchedLiveDists.push(ls.distanceM);
            const lsDist = Math.round(ls.distanceM);
            const isPassOnly = Boolean(matchedSvcInfo);
            const lsTswKm = effectiveKm + (dirSign * lsDist) / 1000;
            const cleanLiveLbl = String(ls.label)
              .replace(/\s+\b(?:Bahnsteig|Platform|Bstg|Gleis|Track|Pl)\b(?:\s+[0-9A-Za-z\-/]+)?/gi, "")
              .replace(/\s+\d+[A-Za-z]?$/, "")
              .trim() || ls.label;
            rows.push({
              km: vzgMapper ? vzgMapper.toVzg(lsTswKm) : lsTswKm,
              vmax: 0,
              kind: "station",
              label: cleanLiveLbl,
              detail: isPassOnly ? H.t("tsw.row.passThrough") : (ls.detail || H.t("tsw.row.tswStation")),
              grad: 0,
              time: ls.schedTime || "",
              tag: (!isPassOnly && ls.schedTime) ? "HALT" : "Bf",
              distM: lsDist,
              passed: lsDist < -60,
              isLiveStop: !isPassOnly,
              isPassingStation: isPassOnly,
            });
          }
        }

        // Only hide diverging static geo stations if live TSW stops continue BEYOND the last matched geo station onto a different branch
        const branchDists = unmatchedLiveDists.filter((d) => d > lastMatchedGeoDistM + 300);
        if (branchDists.length > 0 && !matchedSvcInfo) {
          const divergedAtDistM = Math.min(...branchDists);
          rows = rows.filter((r) => r.isLiveStop || r.kind === "speed" || r.distM < divergedAtDistM - 200);
        }

        // Live TSW speed limit changes from DriverAid.Data / TrackData
        // Cap at <= 5500 m: beyond ~6 km TSW hits its unloaded streaming tile boundary and emits a moving phantom limit (often 160 km/h at 7-8 km)!
        const MAX_RELIABLE_TSW_SPEED_DIST_M = 5500;
        const formLenM = Number(tsw.formationLengthM || 0);
        const zdeLenM = Number(tswCfg.zde && (tswCfg.zde.length || tswCfg.zde.lengthM) || 0);
        const minUpwardSpanM = Math.max(100, Math.min(800, formLenM >= 20 ? formLenM : (zdeLenM >= 20 ? zdeLenM : 140)));

        const rawLiveSpeeds = liveEvs
          .filter((ev) => ev.kind === "speed" && ev.speedKmh > 0 && ev.distanceM >= 0 && ev.distanceM <= MAX_RELIABLE_TSW_SPEED_DIST_M)
          .slice()
          .sort((a, b) => a.distanceM - b.distanceM);
        const scalarNextSpd = Number(tsw.nextSpeedLimitKmh || 0);
        const scalarNextDist = Number(tsw.nextSpeedLimitDistM ?? -1);
        if (scalarNextSpd > 0 && scalarNextDist >= 0 && scalarNextDist <= MAX_RELIABLE_TSW_SPEED_DIST_M) {
          const alreadyInLive = rawLiveSpeeds.some((s) =>
            Math.abs(s.distanceM - scalarNextDist) < 15
            || (Math.abs(s.distanceM - scalarNextDist) < 120 && Math.abs(Math.round(s.speedKmh || 0) - Math.round(scalarNextSpd)) <= 2)
          );
          if (!alreadyInLive) {
            rawLiveSpeeds.push({
              kind: "speed",
              speedKmh: scalarNextSpd,
              distanceM: scalarNextDist,
              label: `Vmax ${fn.convertSpeed(scalarNextSpd, useMph)} ${useMph ? "mph" : "km/h"}`,
              detail: "TSW Live-Vmax",
            });
            rawLiveSpeeds.sort((a, b) => a.distanceM - b.distanceM);
          }
        }

        // Collapse consecutive identical live speeds AND suppress short upward spikes < train length
        let liveSpeeds = fn.filterUpwardSpeedSpikesList(rawLiveSpeeds, Number(tsw.speedLimitKmh || 0), minUpwardSpanM);

        // Stabilize liveSpeeds across brief 1-2 tick TSW tile-streaming hiccups (prevents list flickering!)
        const nowSpdMs = performance.now();
        if (liveSpeeds.length > 0) {
          tswCfg._heldLiveSpeeds = { items: liveSpeeds.map((s) => Object.assign({}, s)), at: nowSpdMs, spdMs: Math.max(0, Number(tsw.speedKmh || 0) / 3.6) };
        } else if (tswCfg._heldLiveSpeeds && (nowSpdMs - tswCfg._heldLiveSpeeds.at) < 2500) {
          const dtS = (nowSpdMs - tswCfg._heldLiveSpeeds.at) / 1000;
          const travelM = tswCfg._heldLiveSpeeds.spdMs * dtS;
          liveSpeeds = tswCfg._heldLiveSpeeds.items
            .map((s) => Object.assign({}, s, { distanceM: Math.max(0, Number(s.distanceM || 0) - travelM) }))
            .filter((s) => s.distanceM >= 15);
        }

        // Replace static/calibrated speed rows ONLY within the actual live TSW speed horizon (never wipe upcoming calibrated Lf 7 at 2-5 km ahead when TSW only reports one near limit!)
        const hasLiveVmax = Boolean(tsw.apiConnected && tsw.inCab && Number(tsw.speedLimitKmh || 0) > 0);
        const staticNoZs3Spds = rows.filter((r) => r.kind === "speed" && r.noZs3);
        const staticZs3Spds = rows.filter((r) => (Boolean(r.isZs3) || /^zs\s*3$/i.test(String(r.tag || "").trim())) && Number(r.vmax || 0) > 0);
        if (hasLiveVmax || liveSpeeds.length > 0) {
          const furthestLiveSpdM = liveSpeeds.length > 0
            ? Math.max(...liveSpeeds.map((s) => Number(s.distanceM || 0)))
            : 0;
          activeLiveReachM = liveSpeeds.length > 0
            ? Math.min(MAX_RELIABLE_TSW_SPEED_DIST_M, Math.max(700, furthestLiveSpdM + 320))
            : 700;
          rows = rows.filter((r) => {
            if (r.kind !== "speed") return true;
            const isExplicitZs3Row = Boolean(r.isZs3) || /^zs\s*3$/i.test(String(r.tag || "").trim());
            if (isExplicitZs3Row && !liveSpeeds.some((sp) => Math.abs(Number(sp.distanceM || 0) - r.distM) <= 160 && Math.abs(Math.round(Number(sp.speedKmh || 0)) - Math.round(r.vmax || 0)) <= 2)) {
              return true;
            }
            if (r.distM >= -60 && r.distM <= activeLiveReachM) return false;
            if (liveSpeeds.some((sp) => Math.abs(Number(sp.distanceM || 0) - r.distM) <= 320)) return false;
            return true;
          });
        }

        for (const sp of liveSpeeds) {
          const spKmh = Math.round(Number(sp.speedKmh || 0));
          const spDist = Math.round(Number(sp.distanceM || 0));
          const isLaSp = /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${sp.label || ""} ${sp.detail || ""}`);
          const matchZs3 = staticZs3Spds.find((sz) =>
            (Math.abs(sz.distM - spDist) <= 160 && Math.abs(Math.round(sz.vmax || 0) - spKmh) <= 2)
            || (sz.kind === "speed" && Math.abs(sz.distM - spDist) <= 90)
          );
          if (matchZs3 && matchZs3.kind !== "speed") continue;
          const matchNoZs3 = staticNoZs3Spds.some((sn) => Math.abs(sn.distM - spDist) <= 120 && Math.round(sn.vmax || 0) === spKmh);
          const spTswKm = effectiveKm + (dirSign * spDist) / 1000;
          rows.push({
            km: vzgMapper ? vzgMapper.toVzg(spTswKm) : spTswKm,
            vmax: spKmh,
            kind: "speed",
            label: matchZs3
              ? (matchZs3.label || `Vmax ${fn.convertSpeed(spKmh, useMph)} ${useMph ? "mph" : "km/h"}`)
              : (isLaSp ? `La · ${fn.convertSpeed(spKmh, useMph)} ${useMph ? "mph" : "km/h"}` : `Vmax ${fn.convertSpeed(spKmh, useMph)} ${useMph ? "mph" : "km/h"}`),
            detail: matchZs3
              ? (matchZs3.detail || "Zs 3 · TSW Live")
              : (sp.detail || (isLaSp ? H.t("tsw.row.laDetail") : "TSW Live-Vmax")),
            grad: 0,
            time: "",
            tag: matchZs3 ? "Zs 3" : (isLaSp ? "Lf 1" : "Lf 7"),
            isLa: matchZs3 ? false : isLaSp,
            isZs3: Boolean(matchZs3),
            noZs3: Boolean(!matchZs3 && matchNoZs3),
            isLiveSpeed: true,
            distM: spDist,
            passed: false,
          });
        }

        // Post-merge check: suppress any short upward speed spike across combined TSW Live-Vmax + static PAK TrackRule rows
        {
          const upcomingSpdRows = rows
            .filter((r) => r.kind === "speed" && r.distM > 0)
            .slice()
            .sort((a, b) => a.distM - b.distM);
          if (upcomingSpdRows.length >= 2) {
            let baseKmh = hasLiveVmax ? Math.round(Number(tsw.speedLimitKmh || 0)) : 0;
            if (baseKmh <= 0) {
              const behindSpd = rows.filter((r) => r.kind === "speed" && r.distM <= 0).sort((a, b) => b.distM - a.distM)[0];
              if (behindSpd && behindSpd.vmax > 0) baseKmh = Math.round(behindSpd.vmax);
            }
            if (baseKmh > 0) {
              const keptSet = new Set(fn.filterUpwardSpeedSpikesList(
                upcomingSpdRows.map((r) => Object.assign({}, r, { distanceM: r.distM, speedKmh: r.vmax })),
                baseKmh,
                minUpwardSpanM
              ).map((x) => x.km + ":" + x.distM));
              const dropRows = new Set(upcomingSpdRows.filter((r) => !keptSet.has(r.km + ":" + r.distM)));
              if (dropRows.size > 0) {
                rows = rows.filter((r) => !dropRows.has(r));
              }
            }
          }
        }
        // Snap route signals to centimeter-exact live TSW signal positions AND classify unmapped live signals contextually (Esig/Asig/Zsig/Bksig — strictly NO signal aspects!)
        const isLiveSigRow = (r) => r.kind === "marker" && (
          /^(esig|asig|zsig|ls|bk|sbk|vsig|evsig|avsig|bkvsig)$/i.test(String(r.tag || "").trim())
          || /^(esig|asig|zsig|ls|bksig|bk|sbk)\b/i.test(String(r.label || "").trim())
        );
        const rawSigDists = Array.isArray(tsw.signalDistsM)
          ? tsw.signalDistsM.map(Number).filter((d) => Number.isFinite(d) && d >= 5 && d <= 8500)
          : [];
        let liveSigDists = rawSigDists;
        const nowSigMs = performance.now();
        if (liveSigDists.length > 0) {
          tswCfg._heldLiveSigs = { items: liveSigDists.slice(), at: nowSigMs, spdMs: Math.max(0, Number(tsw.speedKmh || 0) / 3.6) };
        } else if (tswCfg._heldLiveSigs && (nowSigMs - tswCfg._heldLiveSigs.at) < 2500) {
          const dtS = (nowSigMs - tswCfg._heldLiveSigs.at) / 1000;
          const travelM = tswCfg._heldLiveSigs.spdMs * dtS;
          liveSigDists = tswCfg._heldLiveSigs.items.map((d) => Math.round(d - travelM)).filter((d) => d >= 10);
        }
        if (liveSigDists.length > 0) {
          const snappedSigs = new Set();
          // Include both passenger Bf stations AND operating Bbf (Betriebsbahnhof / Kreuzungsbahnhof like Bbf Martinswand, Bbf Mottgers) for authentic Esig/Asig!
          const stCandidates = rows.filter((r) => typeof r.distM === "number" && (
            r.kind === "station"
            || (r.kind === "marker" && /^bbf$/i.test(String(r.tag || "").trim()))
          ));
          const isFastLine = curLimit >= 160 || (activeRoute && Number(activeRoute.vmax || 0) >= 200);
          const getBfReach = (st) => {
            const shortName = String(st.label || "")
              .replace(/^Bbf\s+/i, "")
              .replace(/\s+\b(?:Bahnsteig|Platform|Bstg|Gleis|Track|Pl)\b(?:\s+[0-9A-Za-z\-/]+)?/gi, "")
              .replace(/\s*\([^)]*\)\s*/g, " ")
              .replace(/\s+[–\-]\s*$/, "")
              .replace(/\s+/g, " ")
              .trim();
            const isMajor = /\b(hbf|hauptbahnhof|flughafen|tief)\b/i.test(shortName);
            const hasZsig = (typeof st.hasZsig === "boolean") ? st.hasZsig : isMajor;
            const hasLongLoop = Boolean(Number(st.sidingLenM || 0) >= 600);
            const platHalfM = Number(st.platformLenM || 0) > 0 ? Math.round(Number(st.platformLenM) / 2) : 140;
            const entryBfBound = activeDir === "desc" ? Number(st.bfPosM || 0) : Number(st.bfNegM || 0);
            const exitBfBound = activeDir === "desc" ? Number(st.bfNegM || 0) : Number(st.bfPosM || 0);
            const fallbackPreM = isMajor ? 1450 : (hasLongLoop ? 1500 : (isFastLine ? 1350 : 1050));
            const preReachM = entryBfBound > 0 ? Math.min(2400, Math.max(450, entryBfBound + 150)) : fallbackPreM;
            const basePostM = Math.max(380, platHalfM + 240);
            const postReachM = isMajor || hasZsig
              ? Math.min(1150, Math.max(650, exitBfBound > 0 ? Math.min(exitBfBound, 1150) : 900))
              : (hasLongLoop ? Math.min(900, Math.max(basePostM, Math.round(Number(st.sidingLenM) / 2) + 180)) : Math.min(520, basePostM));
            return { shortName, isMajor, hasZsig, preReachM, postReachM };
          };
          // 1) Optimal 1-to-1 snapping of static ORM signals to live TSW signals by SHORTEST GAP FIRST (<= 260m)!
          //    Prevents a mid-platform Ls signal (19m, gap 124m) from stealing the platform-head Zsig (159m, gap 16m)!
          const snappedLiveMap = new Map(); // sd -> matched static row
          const snapPairs = [];
          for (const sd of liveSigDists) {
            for (const r of rows) {
              if (!isLiveSigRow(r) || r.passed) continue;
              const gap = Math.abs(r.distM - sd);
              if (gap > 260) continue;
              const rTagLow = String(r.tag || "").toLowerCase();
              if (rTagLow === "asig" && stCandidates.some((st) => st.distM > sd + 180 && Math.abs(st.distM - r.distM) <= 450)) continue;
              if (rTagLow === "esig" && stCandidates.some((st) => st.distM < sd - 30 && Math.abs(st.distM - r.distM) <= 350)) continue;
              snapPairs.push({ sd, r, gap });
            }
          }
          snapPairs.sort((a, b) => a.gap - b.gap);
          for (const pair of snapPairs) {
            if (snappedLiveMap.has(pair.sd) || snappedSigs.has(pair.r)) continue;
            pair.r.distM = Math.round(pair.sd);
            pair.r._isSnappedLive = true;
            snappedSigs.add(pair.r);
            snappedLiveMap.set(pair.sd, pair.r);
          }

          for (const sd of liveSigDists) {
            if (snappedLiveMap.has(sd)) continue;

            // 2) No static signal nearby -> topology-aware DB classification across adjacent Bahnhöfe (prevBf exit vs nextBf entry)
            const bfCands = stCandidates
              .filter((st) => {
                const isBbf = st.kind === "marker" && /^bbf$/i.test(String(st.tag || "").trim());
                if (isBbf) return true;
                return !Boolean(st.isHp || (st.detail && /\bHp\b/i.test(st.detail) && !/\bBf\b/i.test(st.detail)));
              })
              .slice()
              .sort((a, b) => a.distM - b.distM);

            let prevSt = null;
            let nextSt = null;
            for (const st of bfCands) {
              if (sd - st.distM >= -175) prevSt = st;
              else if (!nextSt) nextSt = st;
            }
            const prevInfo = prevSt ? getBfReach(prevSt) : null;
            const nextInfo = nextSt ? getBfReach(nextSt) : null;
            const fitsPrev = Boolean(prevSt && prevInfo && (sd - prevSt.distM) <= prevInfo.postReachM);
            const fitsNext = Boolean(nextSt && nextInfo && (nextSt.distM - sd) <= nextInfo.preReachM);

            let bestSt = null;
            if (fitsPrev && fitsNext) {
              // Overlap between two close Bahnhöfe (e.g. Innsbruck Hbf/Westbf or dense S-Bahn):
              // If prevSt already has a closer exit signal at its platform, OR sd is >320m past prevSt and closer to nextSt -> assign to nextSt (Esig)!
              const prevHasCloserExit = liveSigDists.some((o) => o < sd - 40 && o >= prevSt.distM - 90);
              if (prevHasCloserExit || ((sd - prevSt.distM) > 320 && (nextSt.distM - sd) < (sd - prevSt.distM))) {
                bestSt = nextSt;
              } else {
                bestSt = prevSt;
              }
            } else if (fitsPrev) {
              bestSt = prevSt;
            } else if (fitsNext) {
              bestSt = nextSt;
            } else if (prevSt && nextSt) {
              bestSt = Math.abs(sd - prevSt.distM) <= Math.abs(sd - nextSt.distM) ? prevSt : nextSt;
            } else {
              bestSt = prevSt || nextSt;
            }
            const bestSignedDelta = bestSt ? (sd - bestSt.distM) : 0;
            const bfReach = bestSt ? getBfReach(bestSt) : null;
            const shortBf = bfReach ? bfReach.shortName : "";
            const isMajorHub = bfReach ? bfReach.isMajor : false;
            const stationHasZsig = bfReach ? bfReach.hasZsig : false;
            const preReachM = bfReach ? bfReach.preReachM : (isFastLine ? 1350 : 1050);
            const postReachM = bfReach ? bfReach.postReachM : 520;
            let sigTag = isFastLine ? "Sbk" : "Bk";
            let sigLabel = isFastLine ? "Sbk" : "Bksig";
            let sigDetail = H.t("tsw.sig.blockLive");
            if (bestSt && shortBf) {
              // Real railway topology (DB Ril 301 / ÖBB V2):
              // - Esig ALWAYS stands outside the entry switch throat (>= 180m before platform center; closer only if a separate post-station exit signal exists!).
              // - Asig stands at the platform exit end — which can sit slightly before st.distM (-175..0m) when a parallel siding (e.g. Klais) or uncentered platform-end marker pushes st.distM back!
              const hasPostSigAhead = liveSigDists.some((o) => o > sd + 40 && o > bestSt.distM + 20 && o <= bestSt.distM + postReachM);
              const esigMaxDelta = stationHasZsig ? -180 : (hasPostSigAhead ? -50 : -180);
              const postZoneStart = stationHasZsig ? 95 : (hasPostSigAhead ? -49 : -179);
              const hasCloserPreSig = bestSignedDelta <= esigMaxDelta && liveSigDists.some((o) => o > sd + 40 && o <= bestSt.distM + esigMaxDelta);
              const hasFurtherPreSigInZone = bestSignedDelta <= esigMaxDelta && liveSigDists.some((o) => o < sd - 40 && o >= bestSt.distM - preReachM);
              const hasCloserPostSig = bestSignedDelta >= postZoneStart && liveSigDists.some((o) => o < sd - 40 && o >= bestSt.distM + postZoneStart);
              const hasFurtherPostSigInZone = liveSigDists.some((o) => o > sd + 40 && o <= bestSt.distM + postReachM);
              const hasPlatformHeadSigAhead = stationHasZsig && bestSignedDelta < -10 && bestSignedDelta > -220
                && liveSigDists.some((o) => o > sd + 35 && o >= bestSt.distM - 40 && o <= bestSt.distM + 90);
              const midPlatformLs = (Math.abs(bestSignedDelta) <= 160 && sd <= 120)
                && liveSigDists.some((o) => o > sd + 25 && o <= bestSt.distM + postReachM);
              if (hasPlatformHeadSigAhead || midPlatformLs) {
                sigTag = "Ls";
                sigLabel = `Ls ${shortBf}`;
                sigDetail = H.t("tsw.sig.shuntLive");
              } else if (bestSignedDelta >= -preReachM && bestSignedDelta <= esigMaxDelta) {
                if (stationHasZsig || isMajorHub) {
                  // On hubs with yard throat signals: OUTERMOST signal before the throat is Esig, inner throat signals are Zsig!
                  if (!hasFurtherPreSigInZone) {
                    sigTag = "Esig";
                    sigLabel = `Esig ${shortBf}`;
                    sigDetail = H.t("tsw.sig.homeLive");
                  } else {
                    sigTag = "Zsig";
                    sigLabel = `Zsig ${shortBf}`;
                    sigDetail = H.t("tsw.sig.intermLive");
                  }
                } else if (!hasCloserPreSig) {
                  sigTag = "Esig";
                  sigLabel = `Esig ${shortBf}`;
                  sigDetail = H.t("tsw.sig.homeLive");
                }
              } else if (stationHasZsig && bestSignedDelta > -180 && bestSignedDelta < 95) {
                // On hubs with Zsig: a platform-end signal with NO further exit signal ahead inside postReachM IS the Asig, not a Zsig!
                if (!hasFurtherPostSigInZone && bestSignedDelta >= -95) {
                  sigTag = "Asig";
                  sigLabel = `Asig ${shortBf}`;
                  sigDetail = H.t("tsw.sig.starterLive");
                } else {
                  sigTag = "Zsig";
                  sigLabel = `Zsig ${shortBf}`;
                  sigDetail = H.t("tsw.sig.intermLive");
                }
              } else if (!hasCloserPostSig && bestSignedDelta >= postZoneStart && bestSignedDelta <= postReachM) {
                sigTag = "Asig";
                sigLabel = `Asig ${shortBf}`;
                sigDetail = H.t("tsw.sig.starterLive");
              }
            }
            const sigTswKm = effectiveKm + (dirSign * sd) / 1000;
            // Sticky per-signal classification lock (±140m on same route+dir) so a signal near a boundary NEVER flips Esig <-> Zsig or Asig <-> Sbk!
            const lockKey = `${activeRoute ? activeRoute.id : ""}|${activeDir}`;
            if (!tswCfg._sigLabelLock || tswCfg._sigLabelLock.key !== lockKey) {
              tswCfg._sigLabelLock = { key: lockKey, items: [] };
            }
            const lockItems = tswCfg._sigLabelLock.items;
            let locked = null;
            let bestLockGap = 0.22;
            for (const it of lockItems) {
              const g = Math.abs(it.km - sigTswKm);
              if (g <= bestLockGap) { bestLockGap = g; locked = it; }
            }
            const isGenericSig = (t) => t === "Sbk" || t === "Bk";
            const stNowSnapped = Boolean(bestSt && bestSt.isLiveSnapped);
            if (locked) {
              // Re-evaluate immediately if the station just snapped to live TrackData OR if a stale Esig/Asig lock contradicts platform geometry!
              const justSnappedSt = stNowSnapped && !locked.wasLiveSnapped;
              const staleAsigBeforeSt = locked.tag === "Asig" && bestSt && bestSignedDelta < -190;
              const staleEsigAfterSt = locked.tag === "Esig" && bestSt && bestSignedDelta > -150;
              const staleFarFromSt = !isGenericSig(locked.tag) && (!bestSt || bestSignedDelta < -(preReachM + 240) || bestSignedDelta > (postReachM + 240));
              const upgradeGeneric = isGenericSig(locked.tag) && !isGenericSig(sigTag);
              if (justSnappedSt || staleAsigBeforeSt || staleEsigAfterSt || staleFarFromSt || upgradeGeneric) {
                locked.tag = sigTag;
                locked.label = sigLabel;
                locked.detail = sigDetail;
                if (stNowSnapped) locked.wasLiveSnapped = true;
              } else {
                sigTag = locked.tag;
                sigLabel = locked.label;
                sigDetail = locked.detail;
              }
              locked.km = locked.km * 0.8 + sigTswKm * 0.2;
              locked.ts = nowSigMs;
            } else if (stNowSnapped || sd <= 1200) {
              lockItems.push({ km: sigTswKm, tag: sigTag, label: sigLabel, detail: sigDetail, wasLiveSnapped: stNowSnapped, ts: nowSigMs });
              if (lockItems.length > 40) lockItems.splice(0, lockItems.length - 40);
            }
            rows.push({
              km: vzgMapper ? vzgMapper.toVzg(sigTswKm) : sigTswKm,
              vmax: 0,
              kind: "marker",
              label: sigLabel,
              detail: sigDetail,
              grad: 0,
              time: "",
              tag: sigTag,
              isLiveSignal: true,
              distM: Math.round(sd),
              passed: false,
            });
          }
          // Era & track safety: inside TSW's live signal sight horizon, prune unsnapped static ORM signals
          // so opposite-track or newer-year ORM signals NEVER appear as phantoms in front of the cab!
          const liveSigHorizonM = Math.max(0, Math.max(...liveSigDists) - 150);
          if (liveSigHorizonM >= 200) {
            for (let k = rows.length - 1; k >= 0; k--) {
              const r = rows[k];
              if (isLiveSigRow(r) && !r.isLiveSignal && !snappedSigs.has(r) && !r.passed && r.distM >= 25 && r.distM <= liveSigHorizonM) {
                rows.splice(k, 1);
              }
            }
          }

          // Authentic DB Ril 301/408 Bahnhof Signal Sequence Enforcement (works on EVERY route & eliminates boundary flicker!):
          // Valid sequence for any Bahnhof <Bf>: Esig <Bf> -> [Ls <Bf>] -> [Zsig <Bf> ...] -> single outer Asig <Bf> -> Bksig/Sbk.
          // 1) NEVER allow an Esig <Bf> AFTER <Bf> or AFTER any Zsig/Asig of the same <Bf> -> demote to Bksig/Sbk!
          // 2) If multiple exit signals exist for <Bf>, ONLY the outermost (furthest) one is Asig <Bf>;
          //    every signal strictly between <Bf> and that outer Asig <Bf> (including duplicate Asig or Bksig) MUST be Zsig <Bf>!
          const cleanBfKey = (lbl) => fn.foldUmlautsAscii(fn.normStationShort(
            String(lbl || "").replace(/^(?:Esig|Zsig|Asig|Ls|Bbf)\s+/i, "")
          ));
          const bfMap = new Map();
          for (const st of stCandidates) {
            const k = cleanBfKey(st.label);
            if (k.length < 3) continue;
            const shortName = String(st.label || "")
              .replace(/^Bbf\s+/i, "")
              .replace(/\s+\b(?:Bahnsteig|Platform|Bstg|Gleis|Track|Pl)\b(?:\s+[0-9A-Za-z\-/]+)?/gi, "")
              .replace(/\s*\([^)]*\)\s*/g, " ")
              .replace(/\s+[–\-]\s*$/, "")
              .replace(/\s+/g, " ")
              .trim();
            const cur = bfMap.get(k);
            if (!cur || st.distM < cur.minStDistM) {
              bfMap.set(k, {
                key: k,
                shortName: shortName || (cur ? cur.shortName : ""),
                minStDistM: st.distM,
                firstExitOrZsigM: Infinity,
                outerAsigM: -Infinity,
              });
            }
          }
          for (const r of rows) {
            if (!isLiveSigRow(r) || r.passed) continue;
            const tLow = String(r.tag || "").toLowerCase();
            if (tLow === "ls") continue;
            if (tLow !== "zsig" && tLow !== "asig") continue;
            const k = cleanBfKey(r.label);
            if (!k) continue;
            let info = bfMap.get(k);
            if (!info) {
              const sn = String(r.label || "").replace(/^(?:Esig|Zsig|Asig|Ls)\s+/i, "").trim();
              info = { key: k, shortName: sn, minStDistM: -Infinity, firstExitOrZsigM: Infinity, outerAsigM: -Infinity, outerExitM: -Infinity };
              bfMap.set(k, info);
            }
            if (r.distM < info.firstExitOrZsigM) info.firstExitOrZsigM = r.distM;
            if (r.distM > (info.outerExitM ?? -Infinity)) info.outerExitM = r.distM;
            if (tLow === "asig" && r.distM > info.outerAsigM) info.outerAsigM = r.distM;
          }
          const bkTag = isFastLine ? "Sbk" : "Bk";
          const bkLbl = isFastLine ? "Sbk" : "Bksig";
          const syncSigLock = (distMVal, newTag, newLbl, newDet) => {
            if (!tswCfg._sigLabelLock || !Array.isArray(tswCfg._sigLabelLock.items)) return;
            const tKm = effectiveKm + (dirSign * distMVal) / 1000;
            for (const it of tswCfg._sigLabelLock.items) {
              if (Math.abs(it.km - tKm) <= 0.22) {
                it.tag = newTag;
                it.label = newLbl;
                it.detail = newDet;
              }
            }
          };
          for (const r of rows) {
            if (!isLiveSigRow(r) || r.passed) continue;
            // Layer A priority: never let Layer C overwrite an already-mapped ORM signal!
            if (r._fromOrm) continue;
            const tLow = String(r.tag || "").toLowerCase();
            if (tLow === "ls") continue;
            // Rule 1: An Esig <Bf> appearing at/after <Bf> or after Zsig/Asig of <Bf>:
            //   - If <Bf> has NO Asig yet and the signal sits right at the platform exit ([-150m, +550m]) -> promote to Asig <Bf>!
            //   - Otherwise demote to Bksig/Sbk!
            if (tLow === "esig") {
              const k = cleanBfKey(r.label);
              const info = k ? bfMap.get(k) : null;
              if (info && (r.distM > info.minStDistM - 150 || r.distM > info.firstExitOrZsigM + 20)) {
                if (info.outerAsigM === -Infinity && info.shortName && r.distM >= info.minStDistM - 150 && r.distM <= info.minStDistM + 550) {
                  r.tag = "Asig";
                  r.label = `Asig ${info.shortName}`;
                  r.detail = H.t("tsw.sig.starterLive");
                  info.outerAsigM = r.distM;
                  if (r.distM > (info.outerExitM ?? -Infinity)) info.outerExitM = r.distM;
                } else {
                  r.tag = bkTag;
                  r.label = bkLbl;
                  r.detail = H.t("tsw.sig.blockLoc");
                }
                syncSigLock(r.distM, r.tag, r.label, r.detail);
                continue;
              }
            }
            // Rule 2: Enforce strictly that Asig is the LAST exit signal of <Bf> — NEVER Zsig after Asig!
            if (tLow === "zsig") {
              const k = cleanBfKey(r.label);
              const info = k ? bfMap.get(k) : null;
              if (info && info.shortName && info.outerAsigM !== -Infinity && r.distM > info.outerAsigM + 10) {
                r.tag = "Asig";
                r.label = `Asig ${info.shortName}`;
                r.detail = H.t("tsw.sig.starterLive");
                info.outerAsigM = r.distM;
                info.outerExitM = Math.max(info.outerExitM ?? -Infinity, r.distM);
                syncSigLock(r.distM, r.tag, r.label, r.detail);
                continue;
              }
            }
            if (tLow === "asig" || tLow === "bk" || tLow === "sbk") {
              for (const info of bfMap.values()) {
                const effOuter = Math.max(info.outerAsigM, info.outerExitM ?? -Infinity);
                if (effOuter === -Infinity || !info.shortName) continue;
                const zoneStart = Number.isFinite(info.minStDistM) ? (info.minStDistM - 60) : (info.firstExitOrZsigM - 60);
                if (r.distM >= zoneStart && r.distM < effOuter - 30) {
                  const sameOrGeneric = (tLow === "bk" || tLow === "sbk") || cleanBfKey(r.label) === info.key;
                  if (sameOrGeneric) {
                    r.tag = "Zsig";
                    r.label = `Zsig ${info.shortName}`;
                    r.detail = H.t("tsw.sig.intermLoc");
                    syncSigLock(r.distM, r.tag, r.label, r.detail);
                    break;
                  }
                }
              }
            }
          }
          // Rule 3: Ensure a Bahnhof row never appears AFTER its own platform-end Asig (e.g. when a parallel siding like Klais pushes TSW's station marker slightly past the Asig)
          for (const st of stCandidates) {
            const sk = cleanBfKey(st.label);
            const info = sk ? bfMap.get(sk) : null;
            if (!info || info.outerAsigM === -Infinity) continue;
            if (info.outerAsigM >= 25 && st.distM > info.outerAsigM - 10 && (st.distM - info.outerAsigM) <= 190) {
              const pShift = st.platformLenM > 0 ? Math.min(110, Math.max(25, Math.round(st.platformLenM * 0.45))) : 45;
              st.distM = Math.max(0, Math.round(info.outerAsigM - pShift));
            }
          }
        }
      }

      const isDirCalib = Boolean(activeRoute && (
        activeRoute.calibrated
        || (Array.isArray(activeRoute.calibratedDirs) && activeRoute.calibratedDirs.includes(activeDir))
      ));
      const clusterRadiusM = isDirCalib ? 30 : 55;
      const rowClusterRank = (r) => {
        if (r.kind === "speed") return 1;
        const t = String(r.tag || "").toLowerCase();
        if (t === "esig") return 2;
        if (r.kind === "station") return 3;
        if (t === "zsig" || t === "asig" || t === "ls") return 4;
        if (t === "lzb" || t === "gnt" || t === "etcs") return 5;
        return 6;
      };
      const stabilizeCoLocatedRows = (arr) => {
        arr.sort((a, b) => a.distM - b.distM);
        let i = 0;
        while (i < arr.length) {
          let j = i + 1;
          while (j < arr.length && (arr[j].distM - arr[i].distM) <= clusterRadiusM && arr[j].passed === arr[i].passed) {
            j++;
          }
          if (j - i > 1) {
            const cluster = arr.slice(i, j);
            // High-resolution semantic order within <=30m (calibrated) / <=55m (uncalibrated) clusters prevents jitter without swallowing close signals!
            cluster.sort((a, b) => {
              const ra = rowClusterRank(a);
              const rb = rowClusterRank(b);
              if (ra !== rb) return ra - rb;
              if (a.distM !== b.distM) return a.distM - b.distM;
              return String(a.label || "").localeCompare(String(b.label || ""));
            });
            for (let k = 0; k < cluster.length; k++) arr[i + k] = cluster[k];
          }
          i = j;
        }
      };
      stabilizeCoLocatedRows(rows);
      // Silently record live drive calibration points only when DEBUG mode is enabled and not on a PAK-generated route
      if (state.config.ebulaDebugMode === true && activeRoute && !fn.isPakGeneratedRoute(activeRoute)) {
        fn.recordCalibrationSample(tsw, activeRoute, effectiveKm, activeDir, rows);
        if (!isDemoMode) {
          fn.autoCommitCalibration(tsw, activeRoute, effectiveKm, activeDir, false);
          fn.flushPersistentGpsTrack(tsw, activeRoute, effectiveKm, activeDir, false);
          if (state.config.ebulaAutoDiscovery === true) {
            fn.tryFreeroamStitchNextSegment(tsw, activeRoute, effectiveKm, activeDir);
            fn.trackAutoDiscovery(tsw, activeRoute, effectiveKm, rows);
          }
        }
      } else if (activeRoute && fn.isPakGeneratedRoute(activeRoute)) {
        const prevRec = tswCfg._driveRec;
        if (prevRec && prevRec.active && !fn.isPakGeneratedRoute(prevRec.route)) {
          fn.finalizeActiveDriveRecording(tsw);
        }
      }
    }

    return { rows, activeLiveReachM };
  }

  Object.assign(T.fn, {
    overlayMatchedService,
    overlayLiveTrackData,
  });
})();
