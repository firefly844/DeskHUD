// TSW Companion Frontend Module: Routes Catalog, GPS Projection, VzG Mapper & Service Matching
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
  async function loadTswRoutes(force) {
    fn.loadTrainVmaxLib(force);
    const tswCfg = state.game.tsw;
    if (tswCfg.routesLoaded && !force) return;
    if (tswCfg._routesFetchPromise && !force) return tswCfg._routesFetchPromise;
    tswCfg.routesLoaded = true;
    const p = (async () => {
      try {
        const res = await fetch("/api/tsw/routes", { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.routes)) {
            const nextVer = Number(json.routesVersion || 0);
            const sameVer = nextVer > 0 && tswCfg._catalogRoutesVersion === nextVer;
            const existingFull = new Map();
            if (sameVer && Array.isArray(tswCfg.routes)) {
              for (const er of tswCfg.routes) {
                if (er && er.id && !er.isStub) existingFull.set(er.id, er);
              }
            } else {
              tswCfg._hydratedDlcs = {};
            }
            tswCfg.routes = json.routes.map((r) => (r && existingFull.has(r.id) ? existingFull.get(r.id) : r));
            if (nextVer > 0) tswCfg._catalogRoutesVersion = nextVer;
          }
        }
      } catch (e) {}
      finally {
        tswCfg._routesFetchPromise = null;
      }
    })();
    tswCfg._routesFetchPromise = p;
    return p;
  }

  async function hydrateRouteById(routeId) {
    const tswCfg = state.game.tsw;
    if (!routeId) return null;
    const cur = (tswCfg.routes || []).find((r) => r && r.id === routeId);
    if (cur && !cur.isStub) return cur;
    if (tswCfg._hydrateCooldown && Number(tswCfg._hydrateCooldown[`id:${routeId}`] || 0) > Date.now()) {
      return null;
    }
    if (tswCfg._hydratingRoutes && tswCfg._hydratingRoutes[routeId]) {
      return tswCfg._hydratingRoutes[routeId];
    }
    if (!tswCfg._hydratingRoutes) tswCfg._hydratingRoutes = {};
    if (!tswCfg._hydrateCooldown) tswCfg._hydrateCooldown = {};
    const p = (async () => {
      try {
        const res = await fetch(`/api/tsw/routes?routeId=${encodeURIComponent(routeId)}`, { cache: "no-store" });
        if (!res.ok) {
          tswCfg._hydrateCooldown[`id:${routeId}`] = Date.now() + 15000;
          return null;
        }
        const json = await res.json();
        if (json && json.ok && json.route) {
          const full = json.route;
          const list = Array.isArray(tswCfg.routes) ? tswCfg.routes : (tswCfg.routes = []);
          const idx = list.findIndex((r) => r && r.id === full.id);
          if (idx >= 0) list[idx] = full;
          else list.push(full);
          fn.renderRoutePickerModal();
          fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          return full;
        }
        tswCfg._hydrateCooldown[`id:${routeId}`] = Date.now() + 15000;
      } catch (_) {
        tswCfg._hydrateCooldown[`id:${routeId}`] = Date.now() + 15000;
      } finally {
        if (tswCfg._hydratingRoutes) delete tswCfg._hydratingRoutes[routeId];
      }
      return null;
    })();
    tswCfg._hydratingRoutes[routeId] = p;
    return p;
  }

  async function hydrateDlcRoutes(dlcKey) {
    const tswCfg = state.game.tsw;
    if (!dlcKey) return [];
    const ver = Number(tswCfg._catalogRoutesVersion || tswCfg._loadedRoutesVersion || 0);
    if (tswCfg._hydratedDlcs && tswCfg._hydratedDlcs[dlcKey] === ver && ver > 0) {
      return (tswCfg.routes || []).filter((r) => r && !r.isStub && ((r.folder || "") === dlcKey || (r.dlcId || "") === dlcKey));
    }
    if (tswCfg._hydrateCooldown && Number(tswCfg._hydrateCooldown[`dlc:${dlcKey}`] || 0) > Date.now()) {
      return [];
    }
    if (tswCfg._hydratingDlcs && tswCfg._hydratingDlcs[dlcKey]) {
      return tswCfg._hydratingDlcs[dlcKey];
    }
    if (!tswCfg._hydratingDlcs) tswCfg._hydratingDlcs = {};
    if (!tswCfg._hydratedDlcs) tswCfg._hydratedDlcs = {};
    if (!tswCfg._hydrateCooldown) tswCfg._hydrateCooldown = {};
    const p = (async () => {
      try {
        const res = await fetch(`/api/tsw/routes?dlc=${encodeURIComponent(dlcKey)}`, { cache: "no-store" });
        if (!res.ok) {
          tswCfg._hydrateCooldown[`dlc:${dlcKey}`] = Date.now() + 15000;
          return [];
        }
        const json = await res.json();
        if (json && json.ok && Array.isArray(json.routes)) {
          const list = Array.isArray(tswCfg.routes) ? tswCfg.routes : (tswCfg.routes = []);
          const idxById = new Map();
          for (let i = 0; i < list.length; i++) {
            if (list[i] && list[i].id) idxById.set(list[i].id, i);
          }
          for (const full of json.routes) {
            if (!full || !full.id) continue;
            const exIdx = idxById.get(full.id);
            if (exIdx != null) list[exIdx] = full;
            else list.push(full);
          }
          tswCfg._hydratedDlcs[dlcKey] = Number(json.routesVersion || ver || 1);
          fn.renderRoutePickerModal();
          fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          return json.routes;
        }
        tswCfg._hydrateCooldown[`dlc:${dlcKey}`] = Date.now() + 15000;
      } catch (_) {
        tswCfg._hydrateCooldown[`dlc:${dlcKey}`] = Date.now() + 15000;
      } finally {
        if (tswCfg._hydratingDlcs) delete tswCfg._hydratingDlcs[dlcKey];
      }
      return [];
    })();
    tswCfg._hydratingDlcs[dlcKey] = p;
    return p;
  }

  // GPS Geometry Helpers for Automatic Route Detection, KM Projection & Direction
  function haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    const toRad = Math.PI / 180;
    const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
    const x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad)
      - Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  function angleDiffDeg(a, b) {
    const d = Math.abs(((a - b) % 360 + 540) % 360 - 180);
    return d;
  }

  function getRouteGeoCache(route) {
    const eLen = Array.isArray(route.entries) ? route.entries.length : 0;
    const pLen = Array.isArray(route.trackPoly) ? route.trackPoly.length : 0;
    const vLen = Array.isArray(route.trackPolys) ? route.trackPolys.length : 0;
    const dLen = Array.isArray(route.discoveredPolys) ? route.discoveredPolys.length : 0;
    const sig = `${eLen}|${pLen}|${vLen}|${dLen}`;
    if (route._geoCache && route._geoCacheSig === sig) return route._geoCache;

    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    const extendLatLon = (la, lo) => {
      if (typeof la !== "number" || typeof lo !== "number") return;
      if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) return;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    };
    const entryPts = [];
    if (Array.isArray(route.entries)) {
      for (const e of route.entries) {
        if (typeof e.lat === "number" && typeof e.lon === "number") {
          entryPts.push(e);
          extendLatLon(e.lat, e.lon);
        }
      }
    }
    const extendPoly = (pts) => {
      if (!Array.isArray(pts)) return;
      for (const pt of pts) extendLatLon(pt[0], pt[1]);
    };
    extendPoly(route.trackPoly);
    if (Array.isArray(route.trackPolys)) route.trackPolys.forEach(extendPoly);
    if (Array.isArray(route.discoveredPolys)) route.discoveredPolys.forEach(extendPoly);

    route._geoCacheSig = sig;
    route._geoCache = { minLat, maxLat, minLon, maxLon, entryPts };
    return route._geoCache;
  }

  function projectPointOnRoute(route, lat, lon, hintKm) {
    if (!route) return null;
    const gc = getRouteGeoCache(route);
    if (gc.minLat <= gc.maxLat
      && (lat < gc.minLat - 0.06 || lat > gc.maxLat + 0.06 || lon < gc.minLon - 0.10 || lon > gc.maxLon + 0.10)) {
      return null;
    }
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const mPerDegLat = 111132;
    const mPerDegLon = 111320 * cosLat;
    const hasHint = typeof hintKm === "number" && Number.isFinite(hintKm);

    const scanPoly = (pts, fromDensePoly) => {
      if (!Array.isArray(pts) || pts.length < 2) return null;
      let best = null;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const aLat = fromDensePoly ? a[0] : a.lat;
        const aLon = fromDensePoly ? a[1] : a.lon;
        const aKm = Number(fromDensePoly ? (a[2] ?? 0) : (a.km || 0));
        const bLat = fromDensePoly ? b[0] : b.lat;
        const bLon = fromDensePoly ? b[1] : b.lon;
        const bKm = Number(fromDensePoly ? (b[2] ?? 0) : (b.km || 0));
        const ax = (aLon - lon) * mPerDegLon;
        const ay = (aLat - lat) * mPerDegLat;
        const bx = (bLon - lon) * mPerDegLon;
        const by = (bLat - lat) * mPerDegLat;
        const dx = bx - ax;
        const dy = by - ay;
        const lenSq = dx * dx + dy * dy;
        // Guard against bad/phantom cross-country segments (> 65 km between consecutive points)
        if (lenSq > 65000 * 65000) continue;
        let t = 0;
        if (lenSq > 1) {
          t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
        }
        const px = ax + t * dx;
        const py = ay + t * dy;
        const distM = Math.hypot(px, py);
        const projKm = aKm + t * (bKm - aKm);
        // Continuity weighting: prevents jumping across a 180° serpentine/hairpin valley onto another track shelf!
        let scoreM = distM;
        if (hasHint) {
          const kmGap = Math.abs(projKm - hintKm);
          if (kmGap > 2.2) {
            scoreM += Math.min(3200, (kmGap - 2.2) * 550);
          }
        }
        if (!best || scoreM < best.scoreM) {
          best = {
            distM,
            scoreM,
            projKm,
            aLat,
            aLon,
            bLat,
            bLon,
            atStart: i === 0 && t <= 0.04,
            atEnd: i === pts.length - 2 && t >= 0.96,
            chordLenM: Math.sqrt(lenSq),
            fromDensePoly,
          };
        }
      }
      if (best) {
        best.segBearing = bearingDeg(best.aLat, best.aLon, best.bLat, best.bLon);
      }
      return best;
    };

    const entryPts = gc.entryPts;
    let denseBest = Array.isArray(route.trackPoly) && route.trackPoly.length >= 2
      ? scanPoly(route.trackPoly, true)
      : null;
    if (Array.isArray(route.trackPolys)) {
      for (const vp of route.trackPolys) {
        const vRes = scanPoly(vp, true);
        if (vRes && (!denseBest || vRes.scoreM < denseBest.scoreM)) denseBest = vRes;
      }
    }
    if (Array.isArray(route.discoveredPolys)) {
      for (const dp of route.discoveredPolys) {
        const dRes = scanPoly(dp, true);
        if (dRes && (!denseBest || dRes.scoreM < denseBest.scoreM)) denseBest = dRes;
      }
    }
    const entryBest = entryPts.length >= 2 ? scanPoly(entryPts, false) : null;
    if (denseBest && entryBest) {
      return denseBest.scoreM <= entryBest.scoreM + 40 ? denseBest : entryBest;
    }
    return denseBest || entryBest;
  }

  function routeSourceTier(route) {
    if (!route) return 9;
    if (route.source === "orm-ebula" || route.source === "orm-segment-stitch") return 1; // Tier 1: OpenRailwayMap + TSW route data
    return 2;
  }

  function routeNameMatchBonus(route, rawRouteName) {
    const rName = String(rawRouteName || "").trim();
    if (!rName || !route) return 0;
    const norm = (s) => String(s || "").toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
    const compact = (s) => norm(s)
      .replace(/[^a-z0-9]/g, "")
      .replace(/^(?:tsw|bahnstrecke|schnellfahrstrecke|hauptstrecke|nahverkehr|sfs)+/g, "");
    const cRaw = compact(rName);
    const cId = compact(route.id || "");
    const cKey = compact(route.serviceKey || "");
    if (cRaw.length >= 6 && ((cId && (cRaw === cId || cId.includes(cRaw) || cRaw.includes(cId)))
      || (cKey && (cRaw === cKey || cKey.includes(cRaw) || cRaw.includes(cKey))))) {
      return 260;
    }
    const stopWords = new Set([
      "bahn", "strecke", "bahnstrecke", "schnellfahrstrecke", "hauptstrecke", "nahverkehr",
      "line", "route", "rail", "railway", "train", "world", "addon", "remastered",
      "nord", "sued", "ost", "west", "main", "stadt", "hbf", "station", "network", "commuter"
    ]);
    const words = norm(rName).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !stopWords.has(w));
    if (words.length === 0) return 0;
    const hay = norm(`${route.id || ""} ${route.name || ""} ${route.route || ""} ${route.group || ""}`);
    const hits = words.filter((w) => hay.includes(w)).length;
    if (hits >= Math.min(2, words.length)) return 120;
    if (hits === 1 && words.length === 1) return 55;
    return 0;
  }

  function updateHubGpsTrail(lat, lon, svcKey) {
    const tswCfg = state.game.tsw;
    if (!Array.isArray(tswCfg.hubTrail)) tswCfg.hubTrail = [];
    const sk = String(svcKey || "");
    if (tswCfg.hubTrailSvcKey !== sk && sk !== "") {
      tswCfg.hubTrail = [];
      tswCfg.hubTrailSvcKey = sk;
    }
    const trail = tswCfg.hubTrail;
    if (trail.length > 0) {
      const last = trail[trail.length - 1];
      const jumpM = haversineM(last.lat, last.lon, lat, lon);
      if (jumpM >= 3000) {
        trail.length = 0;
      } else if (jumpM >= 20) {
        trail.push({ lat, lon, ts: Date.now() });
        if (trail.length > 24) trail.shift();
      }
    }
    if (trail.length === 0) {
      trail.push({ lat, lon, ts: Date.now() });
    }
    const first = trail[0];
    const spanM = haversineM(first.lat, first.lon, lat, lon);
    const prevRecent = trail.length >= 2 ? trail[Math.max(0, trail.length - 3)] : first;
    const recentMoveM = haversineM(prevRecent.lat, prevRecent.lon, lat, lon);
    const trailBearing = (spanM >= 30)
      ? bearingDeg(recentMoveM >= 25 ? prevRecent.lat : first.lat, recentMoveM >= 25 ? prevRecent.lon : first.lon, lat, lon)
      : null;
    return { trail, spanM, trailBearing };
  }

  function routeExitBearingAt(route, projKm, atStart, atEnd, fallbackBearing) {
    if (!route || !Array.isArray(route.entries)) return null;
    const pts = route.entries.filter((e) => typeof e.lat === "number" && typeof e.lon === "number" && typeof e.km === "number");
    if (pts.length < 2) return null;
    const sampleLookahead = (dirSign) => {
      let basePt = pts[0];
      let bestGap = Infinity;
      for (const p of pts) {
        const g = Math.abs(Number(p.km) - projKm);
        if (g < bestGap) { bestGap = g; basePt = p; }
      }
      for (const p of pts) {
        const dk = (Number(p.km) - projKm) * dirSign;
        if (dk >= 0.12 && dk <= 0.65) {
          return bearingDeg(basePt.lat, basePt.lon, p.lat, p.lon);
        }
      }
      return null;
    };
    const bFwd = sampleLookahead(1);
    const bRev = sampleLookahead(-1);
    if (atStart && bFwd != null) return bFwd;
    if (atEnd && bRev != null) return bRev;
    if (bFwd != null && bRev != null && fallbackBearing != null) {
      return angleDiffDeg(fallbackBearing, bFwd) <= angleDiffDeg(fallbackBearing, bRev) ? bFwd : bRev;
    }
    return bFwd != null ? bFwd : bRev;
  }

  function updateGpsTrackBearing(lat, lon) {
    const tswCfg = state.game.tsw;
    if (tswCfg.trackAnchorLat == null || tswCfg.trackAnchorLon == null) {
      tswCfg.trackAnchorLat = lat;
      tswCfg.trackAnchorLon = lon;
      return tswCfg.trackBearing;
    }
    const movedM = haversineM(tswCfg.trackAnchorLat, tswCfg.trackAnchorLon, lat, lon);
    if (movedM >= 5000) {
      // Teleported to a new map/session -> reset anchor & bearing cleanly
      tswCfg.trackAnchorLat = lat;
      tswCfg.trackAnchorLon = lon;
      tswCfg.trackBearing = null;
      return null;
    }
    if (movedM >= 35) {
      tswCfg.trackBearing = bearingDeg(tswCfg.trackAnchorLat, tswCfg.trackAnchorLon, lat, lon);
      tswCfg.trackAnchorLat = lat;
      tswCfg.trackAnchorLon = lon;
    }
    return tswCfg.trackBearing;
  }

  function matchRouteByGpsOrName(routes, tsw) {
    if (!Array.isArray(routes) || routes.length === 0 || !tsw) return null;
    const lat = Number(tsw.lat || 0);
    const lon = Number(tsw.lon || 0);
    const hasGps = Math.abs(lat) > 1 && Math.abs(lon) > 1;
    const hasHeading = typeof tsw.heading === "number" && tsw.heading !== 0;

    const clearHubAmbiguity = () => {
      state.game.tsw.ambiguousHub = { active: false, candidates: [], movedM: 0, hubLabel: "", sig: "" };
    };

    if (hasGps) {
      // Prefer real GPS movement vector (35m+ displacement) over raw loco heading when moving
      const trackBearing = updateGpsTrackBearing(lat, lon);
      const trailState = updateHubGpsTrail(lat, lon, tsw.serviceName || tsw.routeName || "");
      const effectiveBearing = trailState.trailBearing != null
        ? trailState.trailBearing
        : (trackBearing != null ? trackBearing : (hasHeading ? tsw.heading : null));

      const candidates = [];
      const curRouteId = state.game.tsw._lastDirRouteId || "";
      const curHintKm = state.game.tsw.lastProjKm;
      for (const r of routes) {
        if (!r || r.isStub) continue;
        const hint = (curRouteId && r.id === curRouteId && typeof curHintKm === "number") ? curHintKm : null;
        const proj = projectPointOnRoute(r, lat, lon, hint);
        if (proj && proj.distM <= 4500) {
          candidates.push({
            route: r,
            tier: routeSourceTier(r),
            distM: proj.distM,
            projKm: proj.projKm,
            segBearing: proj.segBearing,
            atStart: proj.atStart,
            atEnd: proj.atEnd,
            fromDensePoly: Boolean(proj.fromDensePoly),
            via: "gps",
          });
        }
      }
      if (candidates.length > 0) {
        // Upcoming live TSW stations (> 150 m ahead, INCLUDING Destination!) from DriverAid.TrackData are ground truth at shared hubs
        // (e.g. Mainz Hbf: Linke Rheinstrecke -> Ingelheim vs Frankfurt S-Bahn -> Mainz Nord/Wiesbaden!).
        const liveAheadKeys = [];
        const addAheadKey = (rawLabel) => {
          const k = foldUmlautsAscii(normDbStationKey(rawLabel));
          if (k.length >= 3 && !liveAheadKeys.includes(k)) liveAheadKeys.push(k);
        };
        for (const ev of (Array.isArray(tsw.events) ? tsw.events : [])) {
          if (ev.kind !== "station" || Number(ev.distanceM || 0) <= 150) continue;
          addAheadKey(ev.label);
        }
        if (tsw.nextStation) addAheadKey(tsw.nextStation);
        if (tsw.finalDestination) addAheadKey(tsw.finalDestination);
        if (tsw.destination) addAheadKey(tsw.destination);
        // Extract explicit terminus from serviceName/locoName ("... nach X", "... to X", or "Origin – Dest")
        const rawSvcTitle = String(tsw.serviceName || tsw.locoName || "");
        const destFromTitleMatch = rawSvcTitle.match(/\b(?:nach|to)\s+([^(\[]+)$/i);
        if (destFromTitleMatch && destFromTitleMatch[1]) {
          addAheadKey(destFromTitleMatch[1]);
        } else {
          const dashDestMatch = rawSvcTitle.match(/[–—-]\s*([A-ZÄÖÜ][^(\[\d–—-]{3,})$/);
          if (dashDestMatch && dashDestMatch[1]) addAheadKey(dashDestMatch[1]);
        }
        // Optional PIS/markers destination hint (e.g. "nach Ingolstadt", without treating internal routing markers as passenger stops)
        for (const mSample of ([]).concat(tsw.markersSample || [], tsw.pisNodes || [])) {
          const mStr = typeof mSample === "string" ? mSample : (mSample && (mSample.label || mSample.name || mSample.value) || "");
          const mDest = String(mStr).match(/\b(?:nach|to)\s+([A-ZÄÖÜ][^(\[,;]{3,})/i);
          if (mDest && mDest[1]) addAheadKey(mDest[1]);
        }

        const isRouteBranchEntry = (e) => e.kind === "station"
          || (e.kind === "marker" && /^(bft|gbf|bbf|abzw|hafen)$/i.test(String(e.tag || "").trim()));
        const getMatchedLiveKeys = (route) => {
          const matchedSet = new Set();
          if (liveAheadKeys.length === 0 || !route || !Array.isArray(route.entries)) return matchedSet;
          for (const lk of liveAheadKeys) {
            const matched = route.entries.some((e) =>
              isRouteBranchEntry(e) && matchDbStationKeys(foldUmlautsAscii(normDbStationKey(e.label)), lk)
            );
            if (matched) matchedSet.add(lk);
          }
          return matchedSet;
        };

        // At shared hubs (2+ nearby routes), also preload each candidate's local service cache & reward the route whose timetable actually contains live TSW serviceName!
        const liveSvcRaw = String(tsw.serviceName || "").trim();
        const checkLiveSvcHit = (route) => {
          if (!route || liveSvcRaw.length < 3 || !/\d/.test(liveSvcRaw)) return false;
          const ck = route.serviceKey || route.group || route.id;
          const svcs = ck ? state.game.tsw.servicesCache[ck] : null;
          if (!svcs) {
            if (candidates.length > 1) ensureTswServices(route);
            return false;
          }
          return svcs.some((s) =>
            matchesServiceCode(s.id, liveSvcRaw) || matchesServiceCode(s.name, liveSvcRaw)
          );
        };

        for (const c of candidates) {
          c.matchedLiveKeys = getMatchedLiveKeys(c.route);
          c.liveHits = c.matchedLiveKeys.size;
          c.uniqueLiveHits = 0;
          c.svcHit = checkLiveSvcHit(c.route);
        }

        // Safe relative tiering: keep full 4.5 km corridor for curved tracks,
        // prefer Tier 1 (in-game TSW geo) over Tier 2 (geo) ONLY when Tier 1 is on the same corridor (<= bestGeoDist + 400 m).
        // Always retain routes that match upcoming live TSW stations within 2.5 km (critical at Kopfbahnhöfen like Frankfurt Hbf!).
        // Tier 3 (static route fallback) is only used if no Tier 1 or Tier 2 route is within 3.5 km.
        const geoCands = candidates.filter((c) => (c.tier === 1 || c.tier === 2) && c.distM <= 3500);
        let pool = candidates;
        if (geoCands.length > 0) {
          let bestGeoDist = Infinity;
          for (const c of geoCands) {
            if (c.distM < bestGeoDist) bestGeoDist = c.distM;
          }
          const nearGeo = geoCands.filter((c) => c.distM <= bestGeoDist + 400 || ((c.liveHits > 0 || c.svcHit) && c.distM <= 2500));
          const nearT1 = nearGeo.filter((c) => c.tier === 1);
          // If TSW routeName or live upcoming stations favor a Tier 2 route at a shared hub, keep both tiers in the tie-breaker pool
          const nameFavorsT2 = nearGeo.some((c) => c.tier === 2 && (routeNameMatchBonus(c.route, tsw.routeName) > 0 || c.liveHits > 0 || c.svcHit));
          pool = (nearT1.length > 0 && !nameFavorsT2) ? nearT1 : nearGeo;
        }

        let minDist = Infinity;
        for (const c of pool) {
          if (c.distM < minDist) minDist = c.distM;
        }
        const wantGnt = typeof fn.isTiltingGntMode === "function" && fn.isTiltingGntMode(tsw, state.game && state.game.tsw);
        const isGntR = (r) => Boolean(r && (r.isGntRoute || /-gnt$/i.test(String(r.id || "")) || /^(gnt|eps)$/i.test(String(r.br || ""))));
        let near = pool.filter((c) => c.distM <= minDist + 450 || ((c.liveHits > 0 || c.svcHit) && c.distM <= 2500));
        if (!wantGnt && near.some((c) => !isGntR(c.route))) {
          near = near.filter((c) => !isGntR(c.route));
        } else if (wantGnt && near.some((c) => isGntR(c.route))) {
          const gntIds = new Set(near.filter((c) => isGntR(c.route)).map((c) => String(c.route.id || "").replace(/-gnt$/i, "")));
          near = near.filter((c) => isGntR(c.route) || !gntIds.has(String(c.route.id || "")));
        }

        // Ahead-route branch disambiguation via DriverAid.TrackData.markers:
        // Reward markers/stations ahead on the set path that UNIQUELY belong to one branch (e.g. Asperg/Tamm -> S-Bahn,
        // Flughafen Fernbf -> ICE, Mainz-Kastel -> S9, Meißen -> S1, Großenhain -> RB31, Aschaffenburg Hafen -> Hafenbahn)
        // even in FreeRoam without any service number!
        let maxUniqueHits = 0;
        if (near.length > 1 && liveAheadKeys.length > 0) {
          for (const c of near) {
            let uniq = 0;
            for (const lk of c.matchedLiveKeys) {
              const otherMatches = near.some((o) => o !== c && o.matchedLiveKeys && o.matchedLiveKeys.has(lk));
              if (!otherMatches) uniq++;
            }
            c.uniqueLiveHits = uniq;
            if (uniq > maxUniqueHits) maxUniqueHits = uniq;
          }
        }

        const lockedRouteId = state.game.tsw.detectedRouteId || "";
        const anyWantGntMatch = near.some((c) => isGntR(c.route) === wantGnt);
        const anySvcHit = near.some((c) => c.svcHit);
        const anyLiveHit = near.some((c) => (c.liveHits || 0) > 0);
        const svcTypeLow = String(tsw.serviceName || "").trim().toLowerCase();
        const isSbahnSvc = /^(?:s\s*-?\s*\d+|s-?bahn\b)/i.test(svcTypeLow);
        const isNonSbahnSvc = /^(?:ice|ic|ec|ece|nj|re|rb|ire|mex|flx|tgv|dgs|fz|ez|kt|gm|ga|csq)\b/i.test(svcTypeLow)
          || /^(?:ice|ic|re|rb)-\d/i.test(svcTypeLow);
        const hasBothSbahnAndMain = near.some((c) => /sbahn|s-bahn/i.test(`${c.route.id || ""} ${c.route.name || ""}`))
          && near.some((c) => !/sbahn|s-bahn/i.test(`${c.route.id || ""} ${c.route.name || ""}`));

        for (const c of near) {
          c.nameBonus = routeNameMatchBonus(c.route, tsw.routeName);
        }
        const strongNameCands = near.filter((c) => c.nameBonus >= 120);
        const hasApiProof = (near.length <= 1) || anySvcHit || maxUniqueHits > 0
          || (strongNameCands.length >= 1 && strongNameCands.length < near.length);

        // At shared hubs without conclusive API metadata, evaluate departure trail alignment & progress
        const spanM = trailState.spanM || 0;
        const recentTrail = trailState.trail.slice(-8);
        if (near.length >= 2) {
          for (const c of near) {
            let sumD = 0;
            let cntD = 0;
            for (const tp of recentTrail) {
              const p = projectPointOnRoute(c.route, tp.lat, tp.lon, c.projKm);
              if (p) { sumD += p.distM; cntD++; }
            }
            c.avgTrailDistM = cntD > 0 ? (sumD / cntD) : c.distM;
            const p0 = recentTrail.length >= 2 ? projectPointOnRoute(c.route, trailState.trail[0].lat, trailState.trail[0].lon, null) : null;
            const deltaProjM = p0 ? (Math.abs(c.projKm - p0.projKm) * 1000) : 0;
            c.progressRatio = spanM >= 75 ? (deltaProjM / spanM) : 0;
            const exitBrg = routeExitBearingAt(c.route, c.projKm, c.atStart, c.atEnd, effectiveBearing);
            c.exitBearDiff = (effectiveBearing != null && exitBrg != null)
              ? angleDiffDeg(effectiveBearing, exitBrg)
              : null;
          }
        }

        const allowStickyLock = !(!hasApiProof && near.length >= 2);
        const hasHighPrecMatch = near.some((o) => o.fromDensePoly && o.distM <= 4.5);
        const scoreCand = (c) => {
          // Only grant route-lock stickiness when resolved or no stronger live station/branch/trail proof exists!
          const lockAllowed = allowStickyLock && lockedRouteId && c.route.id === lockedRouteId && c.distM <= 3500
            && (!anyWantGntMatch || isGntR(c.route) === wantGnt)
            && (!anySvcHit || c.svcHit)
            && (!anyLiveHit || (c.liveHits || 0) > 0)
            && (maxUniqueHits === 0 || (c.uniqueLiveHits || 0) >= maxUniqueHits);
          const isSbahnRoute = /sbahn|s-bahn/i.test(`${c.route.id || ""} ${c.route.name || ""}`)
            && !/-ice$/i.test(String(c.route.id || ""));
          let svcKindBonus = 0;
          if (hasBothSbahnAndMain) {
            if (isSbahnSvc) svcKindBonus = isSbahnRoute ? 65 : -35;
            else if (isNonSbahnSvc) svcKindBonus = isSbahnRoute ? -35 : 65;
          }
          // Exact multi-line branch tie-breakers inside shared DLC folders (Frankfurt S1/S8/S9/ICE, Dresden S1/RB31, Vorarlberg S3, Hafenbahn)
          const cidLow = String(c.route.id || "").toLowerCase();
          if (cidLow.startsWith("tsw-frankfurtsbahn")) {
            if (/^s\s*-?\s*1(?![0-9])/.test(svcTypeLow)) svcKindBonus += (cidLow === "tsw-frankfurtsbahn-s1" ? 110 : -45);
            else if (/^s\s*-?\s*8(?![0-9])/.test(svcTypeLow)) svcKindBonus += (cidLow === "tsw-frankfurtsbahn" ? 110 : -45);
            else if (/^s\s*-?\s*9(?![0-9])/.test(svcTypeLow)) svcKindBonus += (cidLow === "tsw-frankfurtsbahn-s9" ? 110 : -45);
            else if (isNonSbahnSvc) svcKindBonus += (cidLow === "tsw-frankfurtsbahn-ice" ? 110 : -45);
          } else if (cidLow === "tsw-dresden-grossenhain" && /\brb\s*-?\s*31\b|großenhain|grossenhain|röderau|roderau/i.test(svcTypeLow)) {
            svcKindBonus += 110;
          } else if (cidLow === "tsw-vorarlberg-lustenau" && /\bs\s*-?\s*3\b|lustenau|margrethen/i.test(svcTypeLow)) {
            svcKindBonus += 110;
          } else if (cidLow === "tsw-mainspessartbahn-hafen" && /hafen|port|bayernhafen/i.test(svcTypeLow)) {
            svcKindBonus += 110;
          } else if (cidLow === "tsw-hamburglubeck-rothenburgsort" && /rothenburgsort|hgbf|wandsbek\s*gbf|dgs|fz|ez|kt|gm|ga|csq/i.test(svcTypeLow)) {
            svcKindBonus += 110;
          } else if (cidLow === "tsw-mannheimkaiserslautern-umfahrung" && /^(?:ice|tgv|ic|ec|dgs|fz|ez|kt|gm|ga|csq)\b/i.test(svcTypeLow)) {
            svcKindBonus += 75;
          }
          let s = (c.tier === 1 ? 14 : 0)
            + Math.min(12, (c.route.entries?.length || 0) / 12)
            + ((c.route.serviceCount || 0) > 0 ? 8 : 0)
            + (c.nameBonus || 0)
            + (c.svcHit ? 180 : 0)
            + Math.min(3, c.liveHits || 0) * 75
            + Math.min(2, c.uniqueLiveHits || 0) * 155
            + svcKindBonus
            + (wantGnt && isGntR(c.route) ? 260 : 0)
            + (lockAllowed ? 45 : 0);

          if (near.length >= 2 && !hasApiProof && spanM >= 85) {
            // Departure trail & branch-exit disambiguation (~150-300m out of shared hub!)
            s -= c.distM * 0.45 + (c.avgTrailDistM || 0) * 0.35;
            if ((c.progressRatio || 0) >= 0.65 && c.distM <= 75) s += 95;
            else if (spanM >= 130 && ((c.progressRatio || 0) < 0.25 || c.distM > 120)) s -= 90;
            if (c.exitBearDiff != null) {
              if (c.exitBearDiff <= 30) s += 55;
              else if (c.exitBearDiff <= 50) s += 20;
              else if (c.exitBearDiff >= 65) s -= 55;
            }
          } else if (effectiveBearing != null && c.segBearing != null) {
            const fwdDiff = angleDiffDeg(effectiveBearing, c.segBearing);
            const revDiff = angleDiffDeg(effectiveBearing, (c.segBearing + 180) % 360);
            if (c.atStart) {
              if (fwdDiff <= 55) s += 40;
              else if (fwdDiff >= 125) s -= 35;
            } else if (c.atEnd) {
              if (revDiff <= 55) s += 40;
              else if (revDiff >= 125) s -= 35;
            } else {
              const axisDiff = Math.min(fwdDiff, revDiff);
              if (axisDiff <= 30) s += 30;
              else if (axisDiff <= 50) s += 14;
              else if (axisDiff > 68) s -= 20;
            }
          }
          if (c.fromDensePoly) {
            // Sharp 11 cm GPS rail-corridor lock when calibrated track geometry is available
            if (c.distM <= 3.5) s += 140;
            else if (c.distM <= 8.0) s += 60;
            else if (c.distM > 15.0 && hasHighPrecMatch) s -= 120;
          } else if (hasHighPrecMatch && c.distM > 18.0) {
            s -= 65;
          }
          s -= c.distM / 120;
          c._score = s;
          return s;
        };

        near.sort((a, b) => scoreCand(b) - scoreCand(a));
        let top = near[0];
        // Anti-flicker hysteresis when locked onto a branch without clear API or 11cm separation proof
        if (!hasApiProof && lockedRouteId && top.route.id !== lockedRouteId) {
          const lockedCand = near.find((c) => c.route.id === lockedRouteId);
          if (lockedCand && (!anyWantGntMatch || isGntR(lockedCand.route) === wantGnt) && lockedCand.distM <= 60 && (top._score - lockedCand._score) < 35) {
            top = lockedCand;
          }
        }
        const sec = near.find((c) => c !== top) || null;
        const resolvedByTrail = !hasApiProof && sec != null && (
          (spanM >= 130 && ((top.distM <= 85 && (sec.distM >= top.distM + 45 || ((top.progressRatio || 0) >= 0.60 && (sec.progressRatio || 0) <= 0.30))) || ((top._score - sec._score) >= 85)))
          || (spanM >= 250 && (top._score - sec._score) >= 55)
        );
        const stillAmbiguous = (near.length >= 2) && !hasApiProof && !resolvedByTrail && (sec != null && sec.distM <= 350);
        if (stillAmbiguous) {
          let hubLabel = "Knotenpunkt";
          if (top.route && Array.isArray(top.route.entries)) {
            let bestStD = 1800;
            for (const e of top.route.entries) {
              if (e.kind !== "station" || typeof e.lat !== "number") continue;
              const d = haversineM(lat, lon, e.lat, e.lon);
              if (d < bestStD) { bestStD = d; hubLabel = e.label || hubLabel; }
            }
          }
          const topList = near.filter((c) => c.distM <= 450).slice(0, 5);
          state.game.tsw.ambiguousHub = {
            active: topList.length >= 2,
            candidates: topList.map((c) => ({ id: c.route.id, name: c.route.name || c.route.route || c.route.id, distM: Math.round(c.distM) })),
            movedM: Math.round(spanM),
            hubLabel,
            sig: `${hubLabel}|${topList.map((c) => c.route.id).join(",")}`,
          };
        } else {
          clearHubAmbiguity();
        }
        return top;
      }
    }
    clearHubAmbiguity();

    // Fallback: match by TSW PlayerInfo routeName only if GPS wasn't exposed & keywords match
    if (!hasGps && tsw.routeName) {
      const wantGnt = typeof fn.isTiltingGntMode === "function" && fn.isTiltingGntMode(tsw, state.game && state.game.tsw);
      const isGntR = (r) => Boolean(r && (r.isGntRoute || /-gnt$/i.test(String(r.id || "")) || /^(gnt|eps)$/i.test(String(r.br || ""))));
      const ordered = routes.slice().sort((a, b) => {
        const gA = isGntR(a) === wantGnt ? 0 : 1;
        const gB = isGntR(b) === wantGnt ? 0 : 1;
        if (gA !== gB) return gA - gB;
        return routeSourceTier(a) - routeSourceTier(b);
      });
      for (const r of ordered) {
        if (!wantGnt && isGntR(r) && ordered.some((o) => !isGntR(o) && routeNameMatchBonus(o, tsw.routeName) > 0)) continue;
        if (routeNameMatchBonus(r, tsw.routeName) > 0) {
          return { route: r, distM: -1, projKm: null, segBearing: null, via: "name" };
        }
      }
    }
    return null;
  }

  async function ensureTswServices(route) {
    if (!route) return null;
    const cacheKey = route.serviceKey || route.group || route.id;
    if (!cacheKey) return null;
    const tswCfg = state.game.tsw;
    if (tswCfg.servicesCache[cacheKey]) return tswCfg.servicesCache[cacheKey];
    if (tswCfg.servicesRequested[cacheKey]) return null;
    tswCfg.servicesRequested[cacheKey] = true;
    try {
      const q = new URLSearchParams({
        key: route.serviceKey || "",
        group: route.group || "",
      });
      const res = await fetch(`/api/tsw/services?${q.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const svcs = (json && Array.isArray(json.services)) ? json.services : [];
        tswCfg.servicesCache[cacheKey] = svcs;
        return svcs;
      }
    } catch (e) {}
    return null;
  }

  function hhmmToMin(str) {
    if (!str || typeof str !== "string" || str.length < 4) return null;
    const m = str.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function normStationShort(s) {
    return String(s || "")
      .replace(/([a-zäöüß])([A-ZÄÖÜ])/g, "$1 $2")
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/\(.*?\)/g, " ")
      .replace(/\b(bahnsteig|bf|hp|pbf|gbf|pl|bstg|gl|gleis|platform|track|siding|loop|bay)\b\s*[0-9a-z\-/]*/g, " ")
      .replace(/\s+\d+[a-z]?\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function foldUmlautsAscii(s) {
    return String(s || "")
      .replace(/ae/g, "a")
      .replace(/oe/g, "o")
      .replace(/ue/g, "u");
  }

  // Strict whole-train-number matching: prevents "ICE 15" from matching "ICE 1553"
  // or "S60-7903" from matching "S60-7905" via line prefix "60",
  // while still matching multi-part services like "LGAG-48122_1" <-> "LGAG-48122" or "ICE_1553_1" <-> "ICE 1553"!
  function matchesServiceCode(candRaw, liveRaw) {
    const cStr = String(candRaw || "").toLowerCase().trim();
    const lStr = String(liveRaw || "").toLowerCase().trim();
    if (!cStr || !lStr) return false;
    const cNorm = cStr.replace(/[^a-z0-9]+/g, "");
    const lNorm = lStr.replace(/[^a-z0-9]+/g, "");
    if (!cNorm || !lNorm) return false;
    if (cNorm === lNorm) return true;

    // UK 4-char headcode (e.g. "2H08", "2H08_1"): never match "1H08" or "2S08"
    const ukRe = /^([0-9][a-z][0-9]{2})(?:[_-](\d+))?$/;
    const lUk = lStr.match(ukRe);
    const cUk = cStr.match(ukRe);
    if (lUk || cUk) {
      if (!lUk || !cUk) return false;
      if (lUk[1] !== cUk[1]) return false;
      if (lUk[2] && cUk[2] && lUk[2] !== cUk[2]) return false;
      return true;
    }

    const lNums = lStr.match(/\d+/g) || [];
    const cNums = cStr.match(/\d+/g) || [];
    if (lNums.length > 0 && cNums.length > 0) {
      const lMaxLen = Math.max(...lNums.map((x) => x.length));
      const cMaxLen = Math.max(...cNums.map((x) => x.length));
      // Single-digit-only IDs like "S1_2" vs "S1_3" or "S 1" must match strictly via cNorm === lNorm
      if (lMaxLen < 2) return false;
      // Reject explicit conflicting multi-part suffixes when both specify one (e.g. MT508EQ-2 vs MT508EQ-1)
      const partRe = /(?:[_-]|\bpart\s*)(\d+)$/;
      const lPart = lNums.length >= 2 ? lStr.match(partRe) : null;
      const cPart = cNums.length >= 2 ? cStr.match(partRe) : null;
      if (lPart && cPart && lPart[1] !== cPart[1]) return false;

      // Pick primary train number: longest numeric token (not a 2-digit line prefix like "60" in "S60-7903" or "50" in "RE50-16501")
      let lMain;
      if (lMaxLen === 2 && lNums.length >= 2 && /^[a-z]{1,3}\s*\d{2}[-_\s/]+\d{2}\b/.test(lStr)) {
        lMain = lNums[1];
      } else {
        lMain = lNums.find((x) => x.length === lMaxLen);
      }
      if (cMaxLen !== lMaxLen) return false;
      if (!cNums.includes(lMain)) return false;

      const lPref = (lStr.match(/^[a-z]+/) || [""])[0];
      const cPref = (cStr.match(/^[a-z]+/) || [""])[0];
      if (lPref && cPref && lPref !== cPref && !cStr.includes(lPref) && !lStr.includes(cPref)) return false;
      return true;
    }
    return false;
  }

  function getServiceFingerprint(svc) {
    if (!svc) return "";
    const stops = Array.isArray(svc.stops) ? svc.stops : [];
    const s0 = stops[0] ? (stops[0].dep || stops[0].arr || "") : "";
    const sN = stops.length > 0 ? (stops[stops.length - 1].arr || stops[stops.length - 1].dep || "") : "";
    return `${svc.id || ""}|${svc.name || ""}|${svc.startTime || ""}|${stops.length}|${s0}|${sN}`;
  }

  function matchActiveTswService(services, simTimeStr, rows, liveServiceName) {
    if (!Array.isArray(services) || services.length === 0) return null;
    const simMin = hhmmToMin(simTimeStr);

    const nearStations = (rows || [])
      .filter((r) => r.kind === "station" && r.distM >= -1500 && r.distM <= 15000)
      .slice(0, 5)
      .map((r) => foldUmlautsAscii(normStationShort(r.label)))
      .filter((n) => n.length >= 3);

    const aheadStations = (rows || [])
      .filter((r) => r.kind === "station" && r.distM > 150)
      .map((r) => foldUmlautsAscii(normStationShort(r.label)))
      .filter((n) => n.length >= 3);

    // 1) Score ALL candidates matching live TSW currentServiceName (handles multi-part trains like LGAG-48122 vs LGAG-48122_1!)
    // If TSW explicitly tells us the player's numbered train service and it isn't in the timetable JSON,
    // NEVER substitute a completely different train (like ICE 15 for ICE 1553 or S8-36808 for ICE 1555) purely by clock time!
    const liveSvcRaw0 = String(liveServiceName || "").trim();
    const liveSvcRaw = /^(none|null|n\/a|undefined|-|--)$/i.test(liveSvcRaw0) ? "" : liveSvcRaw0;
    const svcNorm = liveSvcRaw.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (svcNorm.length >= 3) {
      const cands = services.filter((s) => {
        if (!Array.isArray(s.stops) || s.stops.length < 1) return false;
        return matchesServiceCode(s.name, liveSvcRaw)
          || matchesServiceCode(s.id, liveSvcRaw)
          || matchesServiceCode(s.title, liveSvcRaw);
      });
      if (cands.length > 0) {
        let bestCand = null;
        let bestCandIdx = 0;
        let bestCandScore = -Infinity;
        for (const s of cands) {
          const n = String(s.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
          const sid = String(s.id || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
          let score = 0;
          if (sid === svcNorm || n === svcNorm) score += 120;
          else if ((sid && (sid.startsWith(svcNorm) || svcNorm.startsWith(sid))) || (n && (n.startsWith(svcNorm) || svcNorm.startsWith(n)))) score += 40;
          else score += 15;

          let bestIdx = 0;
          let bestTimeDiff = 9999;
          if (simMin != null) {
            for (let i = 0; i < s.stops.length; i++) {
              const tm = hhmmToMin(s.stops[i].dep || s.stops[i].arr);
              if (tm == null) continue;
              let d = Math.abs(simMin - tm);
              if (d > 720) d = 1440 - d;
              if (d < bestTimeDiff) { bestTimeDiff = d; bestIdx = i; }
            }
            if (bestTimeDiff < 9999) {
              score += Math.max(-140, 90 - bestTimeDiff * 3);
            }
            // Penalize a Part-1 service that has ALREADY ended at its final terminus before simMin
            // (but never penalize the sole matching service when standing late at its origin!)
            const lastMin = hhmmToMin(s.stops[s.stops.length - 1].arr || s.stops[s.stops.length - 1].dep);
            const firstSt = foldUmlautsAscii(normStationShort(s.stops[0].station || s.stops[0].name));
            const lastSt = foldUmlautsAscii(normStationShort(s.stops[s.stops.length - 1].station || s.stops[s.stops.length - 1].name));
            const nearOrigin = firstSt.length >= 3 && nearStations.some((ns) => firstSt.includes(ns) || ns.includes(firstSt));
            const nearTerm = lastSt.length >= 3 && nearStations.some((ns) => lastSt.includes(ns) || ns.includes(lastSt));
            if (bestIdx === s.stops.length - 1 && lastMin != null) {
              let pastMin = simMin - lastMin;
              if (pastMin < -720) pastMin += 1440;
              const graceMin = s.stops.length === 1 ? 15 : 2;
              if (cands.length > 1 && pastMin > graceMin && !(nearOrigin && !nearTerm)) score -= 60;
            } else if (bestIdx < s.stops.length - 1) {
              score += 30;
            }
          }

          // Bonus if candidate's current stop matches nearby station or next stop lies ahead
          const curSt = foldUmlautsAscii(normStationShort(s.stops[bestIdx].station || s.stops[bestIdx].name));
          if (curSt.length >= 3 && nearStations.some((ns) => curSt.includes(ns) || ns.includes(curSt))) {
            score += 25;
          }
          if (bestIdx + 1 < s.stops.length && aheadStations.length > 0) {
            const nxtSt = foldUmlautsAscii(normStationShort(s.stops[bestIdx + 1].station || s.stops[bestIdx + 1].name));
            if (nxtSt.length >= 3 && aheadStations.some((a) => a.includes(nxtSt) || nxtSt.includes(a))) {
              score += 25;
            }
          }

          if (score > bestCandScore) {
            bestCandScore = score;
            bestCand = s;
            bestCandIdx = bestIdx;
          }
        }
        if (bestCand) return { service: bestCand, stopIdx: bestCandIdx };
      }
      if (/\d/.test(svcNorm)) return null;
    }

    if (simMin == null) return null;
    if (nearStations.length === 0) return null;

    let bestSvc = null;
    let bestScore = -999;
    let bestStopIdx = -1;

    for (const svc of services) {
      if (!Array.isArray(svc.stops) || svc.stops.length < 2) continue;
      for (let i = 0; i < svc.stops.length; i++) {
        const st = svc.stops[i];
        const stNorm = foldUmlautsAscii(normStationShort(st.station || st.name));
        if (!stNorm) continue;
        const matched = nearStations.some((ns) => stNorm.includes(ns) || ns.includes(stNorm));
        if (!matched) continue;
        const tMin = hhmmToMin(st.dep || st.arr);
        if (tMin == null) continue;
        let diff = Math.abs(simMin - tMin);
        if (diff > 720) diff = 1440 - diff;
        if (diff > 18) continue;

        // Strongly prefer services whose next stop actually lies ahead on the route!
        let dirBonus = 0;
        if (i + 1 < svc.stops.length && aheadStations.length > 0) {
          const nextNorm = foldUmlautsAscii(normStationShort(svc.stops[i + 1].station || svc.stops[i + 1].name));
          if (nextNorm.length >= 3 && aheadStations.some((a) => a.includes(nextNorm) || nextNorm.includes(a))) {
            dirBonus = 15;
          } else {
            dirBonus = -12;
          }
        }
        const score = (20 - diff) + dirBonus;
        if (score > bestScore) {
          bestScore = score;
          bestSvc = svc;
          bestStopIdx = i;
        }
      }
    }
    return bestSvc ? { service: bestSvc, stopIdx: bestStopIdx } : null;
  }


  const vzgKmMapperCache = new Map();

  function normDbStationKey(s) {
    if (!s) return "";
    return String(s)
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b(bahnsteig|platform|bstg|gl\.?|gleis|pbf|gbf|hp|bft|bf)\b/g, " ")
      .replace(/^k[\s\-]+/, "koeln ")
      .replace(/^ac[\s\-]+/, "aachen ")
      .replace(/^(ffm|f)[\s\-]+/, "frankfurt ")
      .replace(/^(hh|hmb)[\s\-]+/, "hamburg ")
      .replace(/^m[\s\-]+/, "muenchen ")
      .replace(/^n[\s\-]+/, "nuernberg ")
      .replace(/^dd[\s\-]+/, "dresden ")
      .replace(/^l[\s\-]+/, "leipzig ")
      .replace(/^d[\s\-]+/, "duesseldorf ")
      .replace(/^s[\s\-]+/, "stuttgart ")
      .replace(/^wr\.?[\s\-]+/, "wiener ")
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/\b\d+[a-z]?\b/g, " ")
      .replace(/[^a-z]+/g, " ")
      .trim();
  }

  function matchDbStationKeys(rn, pn) {
    if (!rn || !pn || rn.length < 3 || pn.length < 3) return false;
    if (rn === pn) return true;
    const rHbf = /\bhbf\b/.test(rn);
    const pHbf = /\bhbf\b/.test(pn);
    const rNoHbf = rn.replace(/\bhbf\b/g, "").trim();
    const pNoHbf = pn.replace(/\bhbf\b/g, "").trim();
    if (rNoHbf.length >= 4 && rNoHbf === pNoHbf) return true;
    if (rn.length >= 5 && pn.length >= 5 && (rn.includes(pn) || pn.includes(rn))) {
      if (rHbf !== pHbf && (rNoHbf.split(" ").length === 1 || pNoHbf.split(" ").length === 1)) {
        return rNoHbf === pNoHbf;
      }
      return true;
    }
    return false;
  }

  // Maps monotonic route km to authentic DB/ÖBB/SBB Hektometertafel km using built-in OpenRailwayMap vzgSegments!
  // Supports multi-VzG routes with Kilometersprünge (e.g. Linke Rheinstrecke: VzG 3510 30.6->0.0 | VzG 2630 152.2->91.3).
  function buildRouteVzgMapper(selectedRoute) {
    if (!selectedRoute || !Array.isArray(selectedRoute.vzgSegments) || selectedRoute.vzgSegments.length === 0) {
      return null;
    }
    const cacheKey = `orm-vzg|${selectedRoute.id || ""}`;
    if (vzgKmMapperCache.has(cacheKey)) return vzgKmMapperCache.get(cacheKey);

    const rawSegs = selectedRoute.vzgSegments
      .filter((s) => Array.isArray(s.anchors) && s.anchors.length >= 2)
      .map((s) => {
        const anchors = s.anchors
          .map((a) => ({ t: Number(a.t), v: Number(a.v) }))
          .filter((a) => Number.isFinite(a.t) && Number.isFinite(a.v))
          .sort((a, b) => a.t - b.t);
        if (anchors.length < 2) return null;
        const lastN = anchors.length - 1;
        const sign = Number(s.sign || 1) < 0 ? -1 : 1;
        const clampSlope = (raw) => {
          const mag = Math.max(0.75, Math.min(1.35, Math.abs(raw)));
          return mag * sign;
        };
        const firstSlope = clampSlope((anchors[1].v - anchors[0].v) / Math.max(0.05, anchors[1].t - anchors[0].t));
        const lastSlope = clampSlope((anchors[lastN].v - anchors[lastN - 1].v) / Math.max(0.05, anchors[lastN].t - anchors[lastN - 1].t));
        const span = anchors[lastN].t - anchors[0].t;
        return { tMin: anchors[0].t, tMax: anchors[lastN].t, span, sign, keep: Boolean(s.keep), anchors, firstSlope, lastSlope };
      })
      .filter(Boolean)
      .sort((a, b) => a.tMin - b.tMin);

    // Filter out tiny <8km crossing-branch stubs near major Hbfs when a primary >=15km VzG segment exists
    // (always keep segments explicitly marked with keep:true, e.g. Innsbruck Hbf->Westbf Arlbergbahn 1.8 km!)
    const hasMajorSeg = rawSegs.some((s) => s.span >= 15);
    const segs = hasMajorSeg
      ? rawSegs.filter((s) => s.keep || (s.span >= 8 && s.anchors.length >= 4))
      : rawSegs;

    if (segs.length === 0) {
      vzgKmMapperCache.set(cacheKey, null);
      return null;
    }

    const toVzg = (tswKm) => {
      const x = Number(tswKm || 0);
      let seg = segs[0];
      let bestDist = Infinity;
      for (const s of segs) {
        if (x >= s.tMin && x <= s.tMax) { seg = s; bestDist = 0; break; }
        const d = x < s.tMin ? (s.tMin - x) : (x - s.tMax);
        if (d < bestDist) { bestDist = d; seg = s; }
      }
      const a = seg.anchors;
      const lastN = a.length - 1;
      let v;
      if (x <= a[0].t) {
        v = a[0].v + (x - a[0].t) * seg.firstSlope;
      } else if (x >= a[lastN].t) {
        v = a[lastN].v + (x - a[lastN].t) * seg.lastSlope;
      } else {
        v = a[0].v;
        for (let i = 0; i < lastN; i++) {
          if (x >= a[i].t && x <= a[i + 1].t) {
            const span = Math.max(0.001, a[i + 1].t - a[i].t);
            const frac = (x - a[i].t) / span;
            v = a[i].v + frac * (a[i + 1].v - a[i].v);
            break;
          }
        }
      }
      return Math.abs(v);
    };

    const toTsw = (vzgKm) => {
      const y = Number(vzgKm || 0);
      for (const seg of segs) {
        const a = seg.anchors;
        for (let i = 0; i < a.length - 1; i++) {
          const minY = Math.min(a[i].v, a[i + 1].v);
          const maxY = Math.max(a[i].v, a[i + 1].v);
          if (y >= minY && y <= maxY && Math.abs(a[i + 1].v - a[i].v) > 0.05) {
            const frac = (y - a[i].v) / (a[i + 1].v - a[i].v);
            return a[i].t + frac * (a[i + 1].t - a[i].t);
          }
        }
      }
      const s0 = segs[0];
      return s0.anchors[0].t + (y - s0.anchors[0].v) / s0.firstSlope;
    };

    const mapper = { toVzg, toTsw, sign: segs[0].sign, segs };
    vzgKmMapperCache.set(cacheKey, mapper);
    return mapper;
  }

  Object.assign(T.fn, {
    loadTswRoutes,
    hydrateRouteById,
    hydrateDlcRoutes,
    haversineM,
    bearingDeg,
    angleDiffDeg,
    getRouteGeoCache,
    projectPointOnRoute,
    routeSourceTier,
    routeNameMatchBonus,
    updateHubGpsTrail,
    routeExitBearingAt,
    updateGpsTrackBearing,
    matchRouteByGpsOrName,
    ensureTswServices,
    hhmmToMin,
    normStationShort,
    foldUmlautsAscii,
    matchesServiceCode,
    getServiceFingerprint,
    matchActiveTswService,
    normDbStationKey,
    matchDbStationKeys,
    buildRouteVzgMapper,
  });

})();