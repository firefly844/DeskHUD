(() => {
  "use strict";

  const E = window.TswEditor;
  const fn = E.fn;
  const ed = E.state;
  const $ = fn.$;

  const TILE_SIZE = 256;
  const MIN_ZOOM = 7;
  const MAX_ZOOM = 19.5;
  const OLD_TRACK_COLORS = ["#3b82f6", "#0284c7", "#60a5fa", "#38bdf8", "#818cf8"];
  const NEW_TRACK_COLORS = ["#22c55e", "#10b981", "#84cc16", "#34d399", "#4ade80"];

  function lat2y(lat) {
    const clamped = Math.max(-85.05112878, Math.min(85.05112878, Number(lat) || 0));
    const rad = clamped * Math.PI / 180;
    return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
  }

  function y2lat(y) {
    const n = Math.PI - 2 * Math.PI * y;
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function lon2x(lon) {
    return ((Number(lon) || 0) + 180) / 360;
  }

  function x2lon(x) {
    return x * 360 - 180;
  }

  function haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtKm(km) {
    const n = Number(km);
    if (!Number.isFinite(n)) return "--";
    return fn.fmtKm ? fn.fmtKm(n) : n.toFixed(3).replace(".", ",");
  }

  function dirLabel(dir) {
    if (fn.dirLabel) return fn.dirLabel(dir);
    const d = String(dir || "").toLowerCase();
    if (d === "asc") return "Hin";
    if (d === "desc") return "Rück";
    return "Beide";
  }

  function pointToSegDistSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.0001) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const nx = x1 + t * dx;
    const ny = y1 + t * dy;
    return (px - nx) * (px - nx) + (py - ny) * (py - ny);
  }

  function nearestPolylineDistM(lat, lon, polylines) {
    if (!Array.isArray(polylines) || polylines.length === 0) return null;
    let best = Infinity;
    for (const poly of polylines) {
      if (!Array.isArray(poly)) continue;
      for (const pt of poly) {
        if (!Array.isArray(pt) || pt.length < 3) continue;
        const pLat = Number(pt[1]);
        const pLon = Number(pt[2]);
        if (Math.abs(pLat) <= 1 || Math.abs(pLon) <= 1) continue;
        const d = haversineM(lat, lon, pLat, pLon);
        if (d < best) best = d;
      }
    }
    return Number.isFinite(best) ? Math.round(best * 10) / 10 : null;
  }

  class TswCompareMap {
    constructor(hostEl, callbacks = {}) {
      this.host = hostEl;
      this.callbacks = callbacks;
      this.data = null;
      this.live = null;
      this.centerLat = 48.85;
      this.centerLon = 9.20;
      this.zoom = 12;
      this.width = 600;
      this.height = 400;
      this.dpr = window.devicePixelRatio || 1;
      this.followTrain = false;
      this.selectedItem = null;
      this.highlightKey = null;
      this.hitMarkers = [];
      this.hitTracks = [];
      this.tiles = new Map();
      this.dragState = null;
      this.pinchDist = 0;
      this.rafPending = false;
      this.destroyed = false;
      this.cutMode = false;
      this.cutPoint = null;
      this.onCutPick = null;
      this.ormPickMode = false;
      this.onOrmClick = null;
      this.onOrmRightClick = null;
      this.ormOverlay = null;
      this.pakPickMode = false;
      this.onPakClick = null;
      this.onPakRightClick = null;
      this.pakRouteOverlay = null;
      this.pakData = null;
      this.pakRibbonBounds = [];
      this.pakSub = { tracks: true, signals: true, speeds: true, markers: true };

      this.layers = {
        orm: true,
        pak: true,
        old: true,
        new: true,
        shifts: true,
        pruned: true,
        manual: true,
        labels: true,
        osmTiles: false,
        ormTiles: false,
      };

      this._buildDom();
      this._bindEvents();
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.host);
      this.resize();
      this.scheduleRender();
    }

    _buildDom() {
      this.host.innerHTML = "";
      this.wrap = document.createElement("div");
      this.wrap.className = "ed-map-wrap";

      this.canvas = document.createElement("canvas");
      this.canvas.className = "ed-map-canvas";
      this.wrap.appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");

      // Top-left floating layer pills
      this.layerBar = document.createElement("div");
      this.layerBar.className = "ed-map-toolbar";
      const layerSpecs = [
        ["orm", "ed.map.layerOrm", "orm"],
        ["pak", "ed.map.layerPak", "pak"],
        ["old", "ed.map.layerOld", "old"],
        ["new", "ed.map.layerNew", "new"],
        ["shifts", "ed.map.layerShifts", "shift"],
        ["pruned", "ed.map.layerPruned", "pruned"],
        ["manual", "ed.map.layerManual", "manual"],
        ["labels", "ed.map.layerLabels", ""],
        ["osmTiles", "ed.map.layerOsmTiles", "tile"],
        ["ormTiles", "ed.map.layerOrmTiles", "tile"],
      ];
      this._layerSpecs = layerSpecs;
      this.layerBtns = {};
      for (const [key, lblKey, cls] of layerSpecs) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `ed-map-pill ${cls ? "p-" + cls : ""} ${this.layers[key] ? "active" : ""}`.trim();
        b.textContent = fn.t(lblKey);
        b.addEventListener("click", () => {
          this.layers[key] = !this.layers[key];
          b.classList.toggle("active", this.layers[key]);
          this.scheduleRender();
        });
        this.layerBtns[key] = b;
        this.layerBar.appendChild(b);
      }
      this.wrap.appendChild(this.layerBar);

      // Top-right navigation bar
      this.navBar = document.createElement("div");
      this.navBar.className = "ed-map-nav";
      const makeNavBtn = (lbl, title, onClick) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ed-map-nav-btn";
        b.textContent = lbl;
        b.title = title;
        b.addEventListener("click", onClick);
        return b;
      };
      this.zoomInBtn = makeNavBtn("+", fn.t("ed.map.zoomIn"), () => this.zoomBy(1));
      this.zoomOutBtn = makeNavBtn("−", fn.t("ed.map.zoomOut"), () => this.zoomBy(-1));
      this.fitBtn = makeNavBtn(fn.t("ed.map.fit"), fn.t("ed.map.fitTitle"), () => this.fitBounds());
      this.followBtn = makeNavBtn(fn.t("ed.map.trainBtn"), fn.t("ed.map.trainTitle"), () => {
        this.followTrain = !this.followTrain;
        this.followBtn.classList.toggle("active", this.followTrain);
        if (this.followTrain && this.live && Math.abs(Number(this.live.lat || 0)) > 1) {
          this.centerLat = Number(this.live.lat);
          this.centerLon = Number(this.live.lon);
          if (this.zoom < 14) this.zoom = 15;
          this.scheduleRender();
        }
      });
      this.navBar.appendChild(this.zoomInBtn);
      this.navBar.appendChild(this.zoomOutBtn);
      this.navBar.appendChild(this.fitBtn);
      this.navBar.appendChild(this.followBtn);
      this.wrap.appendChild(this.navBar);

      // Bottom-left scale & coords
      this.scaleBox = document.createElement("div");
      this.scaleBox.className = "ed-map-scale";
      this.scaleBarLine = document.createElement("div");
      this.scaleBarLine.className = "ed-map-scale-line";
      this.scaleText = document.createElement("span");
      this.scaleCoord = document.createElement("span");
      this.scaleCoord.className = "ed-map-coord";
      this.scaleBox.appendChild(this.scaleBarLine);
      this.scaleBox.appendChild(this.scaleText);
      this.scaleBox.appendChild(this.scaleCoord);
      this.wrap.appendChild(this.scaleBox);

      // Bottom-left / right compact legend
      this.legend = document.createElement("div");
      this.legend.className = "ed-map-legend";
      this._renderLegend();
      this.wrap.appendChild(this.legend);

      // Click inspector card
      this.inspector = document.createElement("div");
      this.inspector.className = "ed-map-inspector hidden";
      this.wrap.appendChild(this.inspector);

      // Cut mode banner
      this.cutBanner = document.createElement("div");
      this.cutBanner.className = "ed-map-cut-banner hidden";
      this.cutBanner.textContent = fn.t("ed.map.cutBanner");
      this.wrap.appendChild(this.cutBanner);

      // ORM route pick banner
      this.ormBanner = document.createElement("div");
      this.ormBanner.className = "ed-map-orm-banner hidden";
      this.ormBanner.textContent = fn.t("ed.map.ormBanner");
      this.wrap.appendChild(this.ormBanner);

      // PAK route pick banner
      this.pakBanner = document.createElement("div");
      this.pakBanner.className = "ed-map-pak-banner hidden";
      this.pakBanner.textContent = fn.t("ed.map.pakBanner");
      this.wrap.appendChild(this.pakBanner);

      this.host.appendChild(this.wrap);
    }

    _renderLegend() {
      if (!this.legend) return;
      this.legend.innerHTML = [
        `<span class="lg-item"><i style="background:#64748b"></i>${escapeHtml(fn.t("ed.map.lgOrm"))}</span>`,
        `<span class="lg-item"><i style="background:#14b8a6"></i>${escapeHtml(fn.t("ed.map.lgPak"))}</span>`,
        `<span class="lg-item"><i style="background:#f43f5e"></i>${escapeHtml(fn.t("ed.map.lgPakSig"))}</span>`,
        `<span class="lg-item"><i style="background:#3b82f6"></i>${escapeHtml(fn.t("ed.map.lgOld"))}</span>`,
        `<span class="lg-item"><i style="background:#22c55e"></i>${escapeHtml(fn.t("ed.map.lgNew"))}</span>`,
        `<span class="lg-item"><i style="background:#f59e0b"></i>${escapeHtml(fn.t("ed.map.lgShift"))}</span>`,
        `<span class="lg-item"><i style="background:#ef4444"></i>${escapeHtml(fn.t("ed.map.lgGhost"))}</span>`,
        `<span class="lg-item"><i style="background:#c084fc"></i>${escapeHtml(fn.t("ed.map.lgManual"))}</span>`,
      ].join("");
    }

    refreshI18n() {
      if (Array.isArray(this._layerSpecs) && this.layerBtns) {
        for (const [key, lblKey] of this._layerSpecs) {
          if (this.layerBtns[key]) this.layerBtns[key].textContent = fn.t(lblKey);
        }
      }
      if (this.zoomInBtn) this.zoomInBtn.title = fn.t("ed.map.zoomIn");
      if (this.zoomOutBtn) this.zoomOutBtn.title = fn.t("ed.map.zoomOut");
      if (this.fitBtn) {
        this.fitBtn.textContent = fn.t("ed.map.fit");
        this.fitBtn.title = fn.t("ed.map.fitTitle");
      }
      if (this.followBtn) {
        this.followBtn.textContent = fn.t("ed.map.trainBtn");
        this.followBtn.title = fn.t("ed.map.trainTitle");
      }
      this._renderLegend();
      if (this.cutBanner) this.cutBanner.textContent = fn.t("ed.map.cutBanner");
      if (this.ormBanner) this.ormBanner.textContent = fn.t("ed.map.ormBanner");
      if (this.pakBanner) this.pakBanner.textContent = fn.t("ed.map.pakBanner");
      this._renderInspector();
      this.scheduleRender();
    }

    _bindEvents() {
      const c = this.canvas;
      c.addEventListener("wheel", (ev) => {
        ev.preventDefault();
        const rect = c.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const delta = ev.deltaY < 0 ? 0.65 : -0.65;
        this.zoomAt(sx, sy, delta);
      }, { passive: false });

      c.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0 && ev.pointerType === "mouse") return;
        c.setPointerCapture(ev.pointerId);
        this.dragState = {
          pointerId: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          lastX: ev.clientX,
          lastY: ev.clientY,
          moved: false,
        };
      });

      c.addEventListener("pointermove", (ev) => {
        if (!this.dragState || this.dragState.pointerId !== ev.pointerId) return;
        const dx = ev.clientX - this.dragState.lastX;
        const dy = ev.clientY - this.dragState.lastY;
        if (Math.hypot(ev.clientX - this.dragState.startX, ev.clientY - this.dragState.startY) > 4) {
          this.dragState.moved = true;
          if (this.followTrain) {
            this.followTrain = false;
            this.followBtn.classList.remove("active");
          }
        }
        this.dragState.lastX = ev.clientX;
        this.dragState.lastY = ev.clientY;
        if (this.dragState.moved) {
          const ws = TILE_SIZE * Math.pow(2, this.zoom);
          const cx = lon2x(this.centerLon) - dx / ws;
          const cy = lat2y(this.centerLat) - dy / ws;
          this.centerLon = Math.max(-180, Math.min(180, x2lon(cx)));
          this.centerLat = Math.max(-85, Math.min(85, y2lat(Math.max(0.01, Math.min(0.99, cy)))));
          this.scheduleRender();
        }
      });

      const endDrag = (ev) => {
        if (!this.dragState || this.dragState.pointerId !== ev.pointerId) return;
        const wasMoved = this.dragState.moved;
        this.dragState = null;
        if (!wasMoved) {
          const rect = c.getBoundingClientRect();
          this._handleClick(ev.clientX - rect.left, ev.clientY - rect.top);
        }
      };
      c.addEventListener("pointerup", endDrag);
      c.addEventListener("pointercancel", endDrag);
      c.addEventListener("contextmenu", (ev) => {
        if (this.ormPickMode) {
          ev.preventDefault();
          if (typeof this.onOrmRightClick === "function") this.onOrmRightClick();
        } else if (this.pakPickMode) {
          ev.preventDefault();
          if (typeof this.onPakRightClick === "function") this.onPakRightClick();
        }
      });
    }

    resize() {
      if (this.destroyed || !this.host) return;
      const r = this.host.getBoundingClientRect();
      this.width = Math.max(200, Math.round(r.width));
      this.height = Math.max(200, Math.round(r.height));
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.scheduleRender();
    }

    destroy() {
      this.destroyed = true;
      if (this._resizeObserver) this._resizeObserver.disconnect();
      this.tiles.clear();
    }

    project(lat, lon) {
      const ws = TILE_SIZE * Math.pow(2, this.zoom);
      const x = (lon2x(lon) - lon2x(this.centerLon)) * ws + this.width / 2;
      const y = (lat2y(lat) - lat2y(this.centerLat)) * ws + this.height / 2;
      return [x, y];
    }

    unproject(sx, sy) {
      const ws = TILE_SIZE * Math.pow(2, this.zoom);
      const x = lon2x(this.centerLon) + (sx - this.width / 2) / ws;
      const y = lat2y(this.centerLat) + (sy - this.height / 2) / ws;
      return [y2lat(Math.max(0.01, Math.min(0.99, y))), Math.max(-180, Math.min(180, x2lon(x)))];
    }

    zoomAt(sx, sy, delta) {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom + delta));
      if (Math.abs(nextZoom - this.zoom) < 0.001) return;
      const [anchorLat, anchorLon] = this.unproject(sx, sy);
      this.zoom = nextZoom;
      const ws = TILE_SIZE * Math.pow(2, this.zoom);
      const cx = lon2x(anchorLon) - (sx - this.width / 2) / ws;
      const cy = lat2y(anchorLat) - (sy - this.height / 2) / ws;
      this.centerLon = Math.max(-180, Math.min(180, x2lon(cx)));
      this.centerLat = Math.max(-85, Math.min(85, y2lat(Math.max(0.01, Math.min(0.99, cy)))));
      this.scheduleRender();
    }

    zoomBy(delta) {
      this.zoomAt(this.width / 2, this.height / 2, delta);
    }

    focusPoint(lat, lon, minZoom = 15.5) {
      const la = Number(lat);
      const lo = Number(lon);
      if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) <= 1 || Math.abs(lo) <= 1) return;
      this.centerLat = la;
      this.centerLon = lo;
      if (this.zoom < minZoom) this.zoom = minZoom;
      this.scheduleRender();
    }

    highlightItem(item) {
      this.selectedItem = item || null;
      this._renderInspector();
      this.scheduleRender();
    }

    setData(compareData, opts = {}) {
      this.data = compareData || null;
      if (opts.clearSelection !== false) {
        this.selectedItem = null;
        this._renderInspector();
      }
      if (opts.clearCut !== false && !this.cutMode) {
        this.cutPoint = null;
      }
      if (opts.autoFit !== false) {
        this.fitBounds();
      } else {
        this.scheduleRender();
      }
    }

    _getPrimaryNewVariant() {
      const vars = (this.data && this.data.new && Array.isArray(this.data.new.trackVariants))
        ? this.data.new.trackVariants
        : [];
      let best = null;
      for (const tv of vars) {
        if (!tv || !Array.isArray(tv.nodes) || tv.nodes.length < 2) continue;
        if (!best || tv.nodes.length > best.nodes.length) best = tv;
      }
      return best;
    }

    _buildCutInfo(tv, idx) {
      if (!tv || !Array.isArray(tv.nodes) || tv.nodes.length < 2) return null;
      const clampIdx = Math.max(1, Math.min(tv.nodes.length - 2, idx));
      const pt = tv.nodes[clampIdx];
      const cutKm = Number(pt[0]);
      const cutLat = Number(pt[1]);
      const cutLon = Number(pt[2]);
      const ptsA = tv.nodes.slice(0, clampIdx + 1);
      const ptsB = tv.nodes.slice(clampIdx);
      const frac = clampIdx / (tv.nodes.length - 1);

      const nData = (this.data && this.data.new) || {};
      const firstKm = Number(tv.nodes[0][0]);
      const lastKm = Number(tv.nodes[tv.nodes.length - 1][0]);
      const trackIsDesc = firstKm > lastKm;
      const goesA = (km, lat, lon) => {
        if (Math.abs(Number(lat || 0)) > 1 && ptsA.length > 0 && ptsB.length > 0) {
          let dA = Infinity, dB = Infinity;
          for (let i = 0; i < ptsA.length; i++) {
            const d = haversineM(lat, lon, ptsA[i][1], ptsA[i][2]);
            if (d < dA) dA = d;
          }
          for (let i = 0; i < ptsB.length; i++) {
            const d = haversineM(lat, lon, ptsB[i][1], ptsB[i][2]);
            if (d < dB) dB = d;
          }
          return dA <= dB;
        }
        return trackIsDesc ? (Number(km) >= cutKm - 0.001) : (Number(km) <= cutKm + 0.001);
      };

      let anchorsA = 0, anchorsB = 0;
      for (const a of (nData.signalAnchors || [])) {
        if (goesA(a.km, a.tswLat, a.tswLon)) anchorsA++; else anchorsB++;
      }
      let tswA = 0, tswB = 0;
      for (const t of (nData.tswOnlyEntries || [])) {
        if (goesA(t.km, t.lat, t.lon)) tswA++; else tswB++;
      }
      let prunedA = 0, prunedB = 0;
      for (const p of (nData.prunedEntries || [])) {
        if (goesA(p.km, p.ormLat, p.ormLon)) prunedA++; else prunedB++;
      }

      // Find nearest station label for UX display
      let nearestLabel = "";
      let nearestDist = 400;
      const scanStations = (list, latF, lonF) => {
        for (const it of (list || [])) {
          if (it.kind !== "station") continue;
          const d = haversineM(cutLat, cutLon, Number(it[latF] || 0), Number(it[lonF] || 0));
          if (d < nearestDist) { nearestDist = d; nearestLabel = `${it.label || it.tag} (~${Math.round(d)} m)`; }
        }
      };
      if (this.data && this.data.orm) scanStations(this.data.orm.entries, "lat", "lon");
      scanStations(nData.signalAnchors, "tswLat", "tswLon");

      const midA = ptsA[Math.floor(ptsA.length / 2)] || pt;
      const midB = ptsB[Math.floor(ptsB.length / 2)] || pt;

      return {
        variantId: tv.variantId,
        idx: clampIdx,
        totalNodes: tv.nodes.length,
        fraction: frac,
        lat: cutLat,
        lon: cutLon,
        km: cutKm,
        ptsA,
        ptsB,
        midALat: Number(midA[1]),
        midALon: Number(midA[2]),
        midBLat: Number(midB[1]),
        midBLon: Number(midB[2]),
        pointsA: ptsA.length,
        pointsB: ptsB.length,
        anchorsA,
        anchorsB,
        tswA,
        tswB,
        prunedA,
        prunedB,
        nearestStation: nearestLabel,
      };
    }

    pickCutAtLatLon(lat, lon) {
      const tv = this._getPrimaryNewVariant();
      if (!tv) return null;
      let bestIdx = 1;
      let bestD = Infinity;
      for (let i = 1; i < tv.nodes.length - 1; i++) {
        const d = haversineM(lat, lon, tv.nodes[i][1], tv.nodes[i][2]);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
      const info = this._buildCutInfo(tv, bestIdx);
      this.cutPoint = info;
      this.scheduleRender();
      return info;
    }

    pickCutAtFraction(frac) {
      const tv = this._getPrimaryNewVariant();
      if (!tv) return null;
      const f = Math.max(0.02, Math.min(0.98, Number(frac) || 0.5));
      const idx = Math.round(f * (tv.nodes.length - 1));
      const info = this._buildCutInfo(tv, idx);
      this.cutPoint = info;
      this.scheduleRender();
      return info;
    }

    setCutMode(enabled, onCutPick = null) {
      this.cutMode = Boolean(enabled);
      this.onCutPick = onCutPick;
      if (this.cutBanner) this.cutBanner.classList.toggle("hidden", !this.cutMode);
      if (this.canvas) this.canvas.style.cursor = (this.cutMode || this.ormPickMode || this.pakPickMode) ? "crosshair" : "";
      if (!this.cutMode) {
        this.cutPoint = null;
      } else if (!this.cutPoint) {
        const info = this.pickCutAtFraction(0.5);
        if (info && typeof this.onCutPick === "function") this.onCutPick(info);
      }
      this.scheduleRender();
    }

    setOrmPickMode(enabled, onClick = null, onRightClick = null) {
      this.ormPickMode = Boolean(enabled);
      this.onOrmClick = onClick;
      this.onOrmRightClick = onRightClick;
      if (this.ormBanner) this.ormBanner.classList.toggle("hidden", !this.ormPickMode);
      if (this.canvas) this.canvas.style.cursor = (this.cutMode || this.ormPickMode || this.pakPickMode) ? "crosshair" : "";
      if (this.ormPickMode) {
        if (!this.layers.osmTiles) {
          this.layers.osmTiles = true;
          if (this.layerBtns && this.layerBtns.osmTiles) this.layerBtns.osmTiles.classList.add("active");
        }
        if (!this.layers.ormTiles) {
          this.layers.ormTiles = true;
          if (this.layerBtns && this.layerBtns.ormTiles) this.layerBtns.ormTiles.classList.add("active");
        }
      }
      this.scheduleRender();
    }

    setOrmOverlay(overlay) {
      this.ormOverlay = overlay || null;
      this.scheduleRender();
    }

    setPakPickMode(enabled, onClick = null, onRightClick = null) {
      this.pakPickMode = Boolean(enabled);
      this.onPakClick = onClick;
      this.onPakRightClick = onRightClick;
      if (this.pakBanner) this.pakBanner.classList.toggle("hidden", !this.pakPickMode);
      if (this.canvas) this.canvas.style.cursor = (this.cutMode || this.ormPickMode || this.pakPickMode) ? "crosshair" : "";
      this.scheduleRender();
    }

    setPakRouteOverlay(overlay) {
      this.pakRouteOverlay = overlay || null;
      this.scheduleRender();
    }

    setPakData(pakData, fitView = false) {
      this.pakData = pakData || null;
      const bounds = [];
      const ribbons = (this.pakData && Array.isArray(this.pakData.ribbons)) ? this.pakData.ribbons : [];
      for (let i = 0; i < ribbons.length; i++) {
        const r = ribbons[i];
        const pts = r && Array.isArray(r.pts) ? r.pts : null;
        if (!pts || pts.length === 0) { bounds.push(null); continue; }
        let minLa = 90, maxLa = -90, minLo = 180, maxLo = -180;
        for (let k = 0; k < pts.length; k++) {
          const la = Number(pts[k][0]), lo = Number(pts[k][1]);
          if (la < minLa) minLa = la;
          if (la > maxLa) maxLa = la;
          if (lo < minLo) minLo = lo;
          if (lo > maxLo) maxLo = lo;
        }
        bounds.push([minLa, maxLa, minLo, maxLo]);
      }
      this.pakRibbonBounds = bounds;
      if (this.pakData && fitView) {
        this.fitToPakBounds();
      } else {
        this.scheduleRender();
      }
    }

    setPakSubLayers(subObj) {
      if (subObj && typeof subObj === "object") {
        this.pakSub = Object.assign({}, this.pakSub, subObj);
      }
      this.scheduleRender();
    }

    fitToPakBounds() {
      const p = this.pakData;
      if (!p || !(Number(p.maxLat) > Number(p.minLat)) || !(Number(p.maxLon) > Number(p.minLon))) {
        this.scheduleRender();
        return;
      }
      const minLat = Number(p.minLat), maxLat = Number(p.maxLat);
      const minLon = Number(p.minLon), maxLon = Number(p.maxLon);
      this.centerLat = (minLat + maxLat) / 2;
      this.centerLon = (minLon + maxLon) / 2;
      const dx = Math.max(1e-5, lon2x(maxLon) - lon2x(minLon));
      const dy = Math.max(1e-5, lat2y(minLat) - lat2y(maxLat));
      const padW = Math.max(120, this.width - 110);
      const padH = Math.max(120, this.height - 110);
      const z = Math.min(Math.log2(padW / (TILE_SIZE * dx)), Math.log2(padH / (TILE_SIZE * dy)));
      this.zoom = Number.isFinite(z) ? Math.max(MIN_ZOOM, Math.min(16.5, z)) : 12;
      this.scheduleRender();
    }

    setLiveTrain(liveData) {
      this.live = liveData || null;
      if (this.followTrain && this.live && this.live.inCab && Math.abs(Number(this.live.lat || 0)) > 1) {
        this.centerLat = Number(this.live.lat);
        this.centerLon = Number(this.live.lon);
      }
      this.scheduleRender();
    }

    fitBounds() {
      const pts = [];
      const pushCoord = (la, lo) => {
        const lat = Number(la);
        const lon = Number(lo);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) > 1 && Math.abs(lon) > 1) {
          pts.push([lat, lon]);
        }
      };

      const d = this.data;
      if (d) {
        const collectStore = (st) => {
          if (!st) return;
          for (const tv of (st.trackVariants || [])) {
            for (const n of (tv.nodes || [])) pushCoord(n[1], n[2]);
          }
          for (const a of (st.signalAnchors || [])) {
            pushCoord(a.tswLat, a.tswLon);
            pushCoord(a.ormLat, a.ormLon);
          }
          for (const t of (st.tswOnlyEntries || [])) pushCoord(t.lat, t.lon);
          for (const p of (st.prunedEntries || [])) pushCoord(p.ormLat, p.ormLon);
          for (const ds of (st.discoveredSegments || [])) {
            for (const tp of (ds.trackPoints || [])) pushCoord(tp[1], tp[2]);
          }
        };
        if (d.orm) {
          for (const poly of (d.orm.polylines || [])) {
            for (const n of (poly || [])) pushCoord(n[1], n[2]);
          }
          for (const e of (d.orm.entries || [])) pushCoord(e.lat, e.lon);
        }
        collectStore(d.old);
        collectStore(d.new);
      }

      if (pts.length === 0 && this.live && Math.abs(Number(this.live.lat || 0)) > 1) {
        pushCoord(this.live.lat, this.live.lon);
      }
      if (pts.length === 0 && this.pakData && Number(this.pakData.maxLat) > Number(this.pakData.minLat)) {
        this.fitToPakBounds();
        return;
      }
      if (pts.length === 0) {
        this.scheduleRender();
        return;
      }

      let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
      for (const [la, lo] of pts) {
        if (la < minLat) minLat = la;
        if (la > maxLat) maxLat = la;
        if (lo < minLon) minLon = lo;
        if (lo > maxLon) maxLon = lo;
      }
      this.centerLat = (minLat + maxLat) / 2;
      this.centerLon = (minLon + maxLon) / 2;

      const dx = Math.max(1e-5, lon2x(maxLon) - lon2x(minLon));
      const dy = Math.max(1e-5, lat2y(minLat) - lat2y(maxLat));
      const padW = Math.max(120, this.width - 110);
      const padH = Math.max(120, this.height - 110);
      const zx = Math.log2(padW / (TILE_SIZE * dx));
      const zy = Math.log2(padH / (TILE_SIZE * dy));
      const z = Math.min(zx, zy);
      this.zoom = Number.isFinite(z) ? Math.max(MIN_ZOOM, Math.min(16.5, z)) : 13;
      this.scheduleRender();
    }

    scheduleRender() {
      if (this.rafPending || this.destroyed) return;
      this.rafPending = true;
      requestAnimationFrame(() => {
        this.rafPending = false;
        if (!this.destroyed) this._render();
      });
    }

    _getTile(provider, z, x, y) {
      const n = Math.pow(2, z);
      const wx = ((x % n) + n) % n;
      if (y < 0 || y >= n) return null;
      const key = `${provider}:${z}:${wx}:${y}`;
      const cur = this.tiles.get(key);
      if (cur === "loading" || cur === "error") return null;
      if (cur && cur.complete && cur.naturalWidth > 0) return cur;

      if (this.tiles.size > 260) {
        const firstKey = this.tiles.keys().next().value;
        if (firstKey) this.tiles.delete(firstKey);
      }
      this.tiles.set(key, "loading");
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.tiles.set(key, img);
        this.scheduleRender();
      };
      img.onerror = () => {
        this.tiles.set(key, "error");
      };
      const sub = ["a", "b", "c"][(wx + y) % 3];
      if (provider === "osm") {
        img.src = `https://${sub}.tile.openstreetmap.org/${z}/${wx}/${y}.png`;
      } else {
        img.src = `https://${sub}.tiles.openrailwaymap.org/standard/${z}/${wx}/${y}.png`;
      }
      return null;
    }

    _drawTiles(ctx, provider, filterStr) {
      const z = Math.max(MIN_ZOOM, Math.min(18, Math.round(this.zoom)));
      const n = Math.pow(2, z);
      const ws = TILE_SIZE * Math.pow(2, this.zoom);
      const tileScreenPx = ws / n;
      const leftW = lon2x(this.centerLon) - (this.width / 2) / ws;
      const topW = lat2y(this.centerLat) - (this.height / 2) / ws;
      const rightW = leftW + this.width / ws;
      const botW = topW + this.height / ws;

      const x0 = Math.floor(leftW * n);
      const x1 = Math.floor(rightW * n);
      const y0 = Math.max(0, Math.floor(topW * n));
      const y1 = Math.min(n - 1, Math.floor(botW * n));

      ctx.save();
      if (filterStr) ctx.filter = filterStr;
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const img = this._getTile(provider, z, tx, ty);
          if (!img) continue;
          const sx = (tx / n - leftW) * ws;
          const sy = (ty / n - topW) * ws;
          ctx.drawImage(img, sx, sy, tileScreenPx + 0.6, tileScreenPx + 0.6);
        }
      }
      ctx.restore();
    }

    _drawGrid(ctx) {
      const mpp = 156543.03392 * Math.cos(this.centerLat * Math.PI / 180) / Math.pow(2, this.zoom);
      let stepM = 100;
      const candidates = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];
      for (const c of candidates) {
        if (c / mpp >= 75) { stepM = c; break; }
      }
      const stepPx = stepM / mpp;
      if (stepPx < 30 || stepPx > 500) return;

      const [latTop, lonLeft] = this.unproject(0, 0);
      const mPerDegLat = 111320;
      const mPerDegLon = 111320 * Math.cos(this.centerLat * Math.PI / 180);
      const dLat = stepM / mPerDegLat;
      const dLon = stepM / mPerDegLon;

      const startLat = Math.ceil(latTop / dLat) * dLat;
      const startLon = Math.floor(lonLeft / dLon) * dLon;

      ctx.save();
      ctx.strokeStyle = this.layers.osmTiles ? "rgba(148, 163, 184, 0.08)" : "rgba(56, 189, 248, 0.09)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 40; i++) {
        const la = startLat - i * dLat;
        const [, sy] = this.project(la, this.centerLon);
        if (sy > this.height) break;
        if (sy >= 0) {
          ctx.beginPath();
          ctx.moveTo(0, sy);
          ctx.lineTo(this.width, sy);
          ctx.stroke();
        }
      }
      for (let i = 0; i < 40; i++) {
        const lo = startLon + i * dLon;
        const [sx] = this.project(this.centerLat, lo);
        if (sx > this.width) break;
        if (sx >= 0) {
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, this.height);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawPolyline(ctx, pts, color, lineWidth, dashed, alpha = 1) {
      if (!Array.isArray(pts) || pts.length < 2) return null;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.globalAlpha = alpha;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (dashed) ctx.setLineDash(dashed);
      ctx.beginPath();
      const screenPts = [];
      let started = false;
      for (const p of pts) {
        const la = Number(p[1]);
        const lo = Number(p[2]);
        if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
        const [sx, sy] = this.project(la, lo);
        screenPts.push([sx, sy]);
        if (!started) {
          ctx.moveTo(sx, sy);
          started = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      }
      if (started) ctx.stroke();
      ctx.restore();
      return screenPts;
    }

    _renderPakLayer(ctx) {
      const p = this.pakData;
      if (!p || !this.layers.pak) return;

      const [swLat, swLon] = this.unproject(-60, this.height + 60);
      const [neLat, neLon] = this.unproject(this.width + 60, -60);
      const vMinLat = Math.min(swLat, neLat);
      const vMaxLat = Math.max(swLat, neLat);
      const vMinLon = Math.min(swLon, neLon);
      const vMaxLon = Math.max(swLon, neLon);
      const ribbonById = p._ribbonById || (() => {
        const m = new Map();
        for (const r of (p.ribbons || [])) m.set(r.id, r);
        p._ribbonById = m;
        return m;
      })();

      // 1) All PAK NetworkRibbons in one batched path (viewport-culled)
      if (this.pakSub.tracks && Array.isArray(p.ribbons) && p.ribbons.length > 0) {
        const ws = TILE_SIZE * Math.pow(2, this.zoom);
        const cxW = lon2x(this.centerLon);
        const cyW = lat2y(this.centerLat);
        const halfW = this.width / 2;
        const halfH = this.height / 2;
        const canHitTrack = this.zoom >= 14.0;
        let hitAdded = 0;

        ctx.save();
        ctx.strokeStyle = "#14b8a6";
        ctx.lineWidth = this.zoom >= 14.5 ? 2.5 : (this.zoom >= 12 ? 1.8 : 1.3);
        ctx.globalAlpha = 0.85;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();

        for (let i = 0; i < p.ribbons.length; i++) {
          const b = this.pakRibbonBounds[i];
          if (!b || b[1] < vMinLat || b[0] > vMaxLat || b[3] < vMinLon || b[2] > vMaxLon) continue;
          const r = p.ribbons[i];
          const pts = r.pts;
          if (!pts || pts.length < 2) continue;
          const sPts = canHitTrack && hitAdded < 600 ? [] : null;
          for (let k = 0; k < pts.length; k++) {
            const sx = (lon2x(pts[k][1]) - cxW) * ws + halfW;
            const sy = (lat2y(pts[k][0]) - cyW) * ws + halfH;
            if (k === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
            if (sPts) sPts.push([sx, sy]);
          }
          if (sPts && sPts.length >= 2) {
            hitAdded++;
            this.hitTracks.push({
              screenPts: sPts, priority: 1.5, source: "pak", category: "pak-ribbon",
              itemKey: r.guid || String(r.id), label: fn.t("ed.map.pakTrackLbl", { id: r.id }), tag: fn.t("ed.map.tagTrack"),
              dir: "both", km: "--", lat: pts[0][0], lon: pts[0][1], raw: r,
            });
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      // 2) Tunnels & Platforms (skip internal destination routing waypoints)
      if (this.pakSub.markers && Array.isArray(p.markers)) {
        const seenStationLbls = new Set();
        for (const m of p.markers) {
          if (m.type === "destination") continue;
          const la = Number(m.lat), lo = Number(m.lon);
          if (la < vMinLat || la > vMaxLat || lo < vMinLon || lo > vMaxLon) continue;
          if (m.type === "tunnel") {
            const [sx1, sy1] = this.project(m.sLat || la, m.sLon || lo);
            const [sx2, sy2] = this.project(m.eLat || la, m.eLon || lo);
            ctx.save();
            ctx.strokeStyle = "#a78bfa";
            ctx.lineWidth = this.zoom >= 13.5 ? 5.0 : 3.5;
            ctx.globalAlpha = 0.85;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(sx1, sy1);
            ctx.lineTo(sx2, sy2);
            ctx.stroke();
            ctx.restore();
            const [mx, my] = this.project(la, lo);
            if (this.zoom >= 13.2) {
              this._drawLabel(ctx, mx, my, `Tun: ${m.name}`, "#ddd6fe", "rgba(46, 16, 101, 0.85)");
            }
            this.hitMarkers.push({
              sx: mx, sy: my, priority: 2.3, source: "pak", category: "pak-marker",
              itemKey: `${m.rid}:${m.name}`, lat: la, lon: lo, km: "--", tag: "Tun",
              label: m.name, dir: "both", raw: m, rib: ribbonById.get(m.rid) || null,
            });
          } else {
            const [sx, sy] = this.project(la, lo);
            ctx.save();
            ctx.fillStyle = "#2dd4bf";
            ctx.strokeStyle = "#042f2e";
            ctx.lineWidth = 1.2;
            ctx.fillRect(sx - 4.5, sy - 4.5, 9, 9);
            ctx.strokeRect(sx - 4.5, sy - 4.5, 9, 9);
            ctx.restore();
            if (this.zoom >= 14.2) {
              this._drawLabel(ctx, sx, sy, m.name, "#99f6e4", "rgba(4, 47, 46, 0.86)");
            } else {
              const stPrefix = String(m.name || "").replace(/\s+(Platform|Bahnsteig|Bstg|Pl|Track|Gleis)\b.*$/i, "").trim();
              if (stPrefix && !seenStationLbls.has(stPrefix)) {
                seenStationLbls.add(stPrefix);
                this._drawLabel(ctx, sx, sy, stPrefix, "#5eead4", "rgba(4, 47, 46, 0.88)");
              }
            }
            this.hitMarkers.push({
              sx, sy, priority: 2.6, source: "pak", category: "pak-marker",
              itemKey: `${m.rid}:${m.name}`, lat: la, lon: lo, km: "--", tag: fn.t("ed.map.tagPlatf"),
              label: m.name, dir: "both", raw: m, rib: ribbonById.get(m.rid) || null,
            });
          }
        }
      }

      // 3) In-Game Signals (zoom >= 11.8)
      if (this.pakSub.signals && this.zoom >= 11.8 && Array.isArray(p.signals)) {
        const showHdg = this.zoom >= 13.8;
        const showLbl = this.zoom >= 14.5;
        const rad = this.zoom >= 14.5 ? 4.5 : 3.2;
        for (const s of p.signals) {
          const la = Number(s.lat), lo = Number(s.lon);
          if (la < vMinLat || la > vMaxLat || lo < vMinLon || lo > vMaxLon) continue;
          const [sx, sy] = this.project(la, lo);
          ctx.save();
          if (showHdg && Number.isFinite(Number(s.hdg))) {
            const hRad = (Number(s.hdg) * Math.PI) / 180;
            const hx = sx + Math.sin(hRad) * 10;
            const hy = sy - Math.cos(hRad) * 10;
            ctx.strokeStyle = "#fda4af";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }
          ctx.fillStyle = "#f43f5e";
          ctx.strokeStyle = s.zs3 ? "#facc15" : "#ffe4e6";
          ctx.lineWidth = s.zs3 ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          const dispLbl = s.disp || s.id || "Sig";
          if (showLbl) {
            this._drawLabel(ctx, sx, sy, dispLbl, "#fecdd3", "rgba(76, 5, 25, 0.86)");
          }
          this.hitMarkers.push({
            sx, sy, priority: 3.2, source: "pak", category: "pak-signal",
            itemKey: s.id || dispLbl, lat: la, lon: lo, km: "--", tag: s.zs3 ? "Sig+Zs3" : "Sig",
            label: dispLbl, dir: s.dir === "rev" ? "desc" : "asc", raw: s, rib: ribbonById.get(s.rid) || null,
          });
        }
      }

      // 4) In-Game Speed Limits (zoom >= 12.2)
      if (this.pakSub.speeds && this.zoom >= 12.2 && Array.isArray(p.speeds)) {
        const showLbl = this.zoom >= 14.2;
        for (const sp of p.speeds) {
          const la = Number(sp.lat), lo = Number(sp.lon);
          if (la < vMinLat || la > vMaxLat || lo < vMinLon || lo > vMaxLon) continue;
          const [sx, sy] = this.project(la, lo);
          ctx.save();
          ctx.fillStyle = "#facc15";
          ctx.strokeStyle = "#422006";
          ctx.lineWidth = 1.2;
          ctx.fillRect(sx - 3.5, sy - 3.5, 7, 7);
          ctx.strokeRect(sx - 3.5, sy - 3.5, 7, 7);
          ctx.restore();
          if (showLbl) {
            this._drawLabel(ctx, sx, sy, `${sp.kmh}`, "#fef08a", "rgba(66, 32, 6, 0.88)");
          }
          this.hitMarkers.push({
            sx, sy, priority: 3.0, source: "pak", category: "pak-speed",
            itemKey: `${sp.rid}:${sp.kmh}:${sp.dir}`, lat: la, lon: lo, km: "--", tag: "Vmax",
            label: `Vmax ${sp.kmh} km/h`, dir: sp.dir === "rev" ? "desc" : "asc", vmax: sp.kmh, raw: sp, rib: ribbonById.get(sp.rid) || null,
          });
        }
      }
    }

    _drawLabel(ctx, sx, sy, text, color, bg = "rgba(7, 13, 24, 0.82)") {
      if (!this.layers.labels || !text) return;
      if (sx < -40 || sy < -20 || sx > this.width + 40 || sy > this.height + 20) return;
      ctx.save();
      ctx.font = "600 10.5px 'Segoe UI', system-ui, sans-serif";
      const tw = ctx.measureText(text).width;
      const bx = sx + 7;
      const by = sy - 8;
      ctx.fillStyle = bg;
      ctx.fillRect(bx - 3, by - 9, tw + 6, 13);
      ctx.fillStyle = color;
      ctx.fillText(text, bx, by + 1);
      ctx.restore();
    }

    _render() {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Background
      ctx.fillStyle = "#070d18";
      ctx.fillRect(0, 0, this.width, this.height);

      if (this.layers.osmTiles) {
        this._drawTiles(ctx, "osm", "brightness(0.45) contrast(1.15) saturate(0.65)");
      }
      if (this.layers.ormTiles) {
        this._drawTiles(ctx, "orm", "brightness(0.95) contrast(1.1)");
      }
      this._drawGrid(ctx);

      this.hitMarkers = [];
      this.hitTracks = [];
      const d = this.data;
      if (d) {
        // 1) ORM layer
        if (this.layers.orm && d.orm) {
          for (const poly of (d.orm.polylines || [])) {
            this._drawPolyline(ctx, poly, "#64748b", 2.0, [6, 5], 0.78);
          }
          for (const e of (d.orm.entries || [])) {
            const la = Number(e.lat), lo = Number(e.lon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            const isStation = e.kind === "station";
            const r = isStation ? 4.5 : (this.zoom >= 13.5 ? 3 : 2);
            ctx.save();
            ctx.fillStyle = isStation ? "#94a3b8" : "#64748b";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 1;
            if (isStation) {
              ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
              ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
            } else {
              ctx.beginPath();
              ctx.arc(sx, sy, r, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
            if (isStation || this.zoom >= 15.2) {
              this._drawLabel(ctx, sx, sy, e.label || e.tag, "#94a3b8");
            }
            this.hitMarkers.push({
              sx, sy, priority: 1, source: "orm", category: "orm",
              lat: la, lon: lo, km: e.km, tag: e.tag || e.kind, label: e.label || e.tag || fn.t("ed.map.ormPoint"),
              dir: e.dir, vmax: e.vmax, segmentId: e.segmentId || "", itemKey: "", raw: e,
            });
          }
        }
      }

      // 1b) In-Game PAK layer (renders over ORM and beneath Old/New calibration tracks)
      this._renderPakLayer(ctx);

      if (d) {
        // 2) Old finalized layer
        if (this.layers.old && d.old) {
          const oldVars = d.old.trackVariants || [];
          oldVars.forEach((tv, idx) => {
            const col = OLD_TRACK_COLORS[idx % OLD_TRACK_COLORS.length];
            const isSel = this.selectedItem && this.selectedItem.source === "old" && this.selectedItem.category === "variant" && this.selectedItem.itemKey === tv.variantId;
            const sPts = this._drawPolyline(ctx, tv.nodes, isSel ? "#93c5fd" : col, isSel ? 4.5 : 2.6, null, 0.9);
            if (sPts && sPts.length >= 2) {
              this.hitTracks.push({
                screenPts: sPts, priority: 2, source: "old", category: "variant",
                itemKey: tv.variantId, label: `${fn.t("ed.map.oldTrack")} ${tv.variantId}`, tag: fn.t("ed.map.tagTrack"),
                dir: tv.direction, km: `${fmtKm(tv.minKm)}–${fmtKm(tv.maxKm)}`,
                variantId: tv.variantId, samples: tv.samples, segmentId: tv.segmentId || "",
                lat: tv.nodes[0][1], lon: tv.nodes[0][2], raw: tv,
              });
            }
          });

          for (const a of (d.old.signalAnchors || [])) {
            const la = Number(a.tswLat), lo = Number(a.tswLon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            ctx.save();
            ctx.fillStyle = a.kind === "station" ? "#38bdf8" : "#3b82f6";
            ctx.strokeStyle = "#e0f2fe";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(sx, sy, a.kind === "station" ? 5 : 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            if (a.kind === "station" || this.zoom >= 14.5) {
              this._drawLabel(ctx, sx, sy, `${a.tag || ""} ${a.label || ""}`.trim(), "#93c5fd");
            }
            this.hitMarkers.push({
              sx, sy, priority: 2, source: "old", category: "anchor", itemKey: a.id,
              lat: la, lon: lo, ormLat: a.ormLat, ormLon: a.ormLon, shiftM: a.shiftM,
              km: a.km, tag: a.tag || a.kind, label: a.label || a.id, dir: a.dir,
              variantId: a.variantId, samples: a.samples, segmentId: a.segmentId || "", raw: a,
            });
          }

          for (const t of (d.old.tswOnlyEntries || [])) {
            const la = Number(t.lat), lo = Number(t.lon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            ctx.save();
            ctx.fillStyle = t.kind === "speed" ? "#60a5fa" : "#2563eb";
            ctx.strokeStyle = "#dbeafe";
            ctx.lineWidth = 1;
            ctx.translate(sx, sy);
            ctx.rotate(Math.PI / 4);
            ctx.fillRect(-3.5, -3.5, 7, 7);
            ctx.strokeRect(-3.5, -3.5, 7, 7);
            ctx.restore();
            if (this.zoom >= 14.8) {
              this._drawLabel(ctx, sx, sy, t.label || t.tag, "#93c5fd");
            }
            this.hitMarkers.push({
              sx, sy, priority: 2, source: "old", category: "tswOnly", itemKey: t.id,
              lat: la, lon: lo, km: t.km, tag: t.tag || t.kind, label: t.label || t.id,
              dir: t.dir, vmax: t.vmax, variantId: t.variantId, segmentId: t.segmentId || "", raw: t,
            });
          }
        }

        // Manual edits (violet)
        if (this.layers.manual && d.old && Array.isArray(d.old.manualEdits)) {
          for (const m of d.old.manualEdits) {
            const la = Number(m.lat), lo = Number(m.lon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            ctx.save();
            ctx.fillStyle = "#c084fc";
            ctx.strokeStyle = "#faf5ff";
            ctx.lineWidth = 1.2;
            ctx.fillRect(sx - 4, sy - 4, 8, 8);
            ctx.strokeRect(sx - 4, sy - 4, 8, 8);
            ctx.restore();
            this._drawLabel(ctx, sx, sy, `M: ${m.label || m.tag || m.op}`, "#e9d5ff");
            this.hitMarkers.push({
              sx, sy, priority: 3, source: "manual", category: "manual", itemKey: m.editId,
              lat: la, lon: lo, km: m.km, tag: m.tag || m.op, label: m.label || m.editId,
              dir: m.dir, vmax: m.vmax, segmentId: m.segmentId || "", raw: m,
            });
          }
        }

        // 3) New / Pending layer
        if (this.layers.new && d.new) {
          for (const ds of (d.new.discoveredSegments || [])) {
            this._drawPolyline(ctx, ds.trackPoints, "#a855f7", 3.2, [8, 4], 0.92);
          }

          const newVars = d.new.trackVariants || [];
          newVars.forEach((tv, idx) => {
            const col = NEW_TRACK_COLORS[idx % NEW_TRACK_COLORS.length];
            const isSel = this.selectedItem && this.selectedItem.source === "new" && this.selectedItem.category === "variant" && this.selectedItem.itemKey === tv.variantId;
            const sPts = this._drawPolyline(ctx, tv.nodes, isSel ? "#bef264" : col, isSel ? 5.2 : 3.4, null, 0.95);
            if (sPts && sPts.length >= 2) {
              this.hitTracks.push({
                screenPts: sPts, priority: 4, source: "new", category: "variant",
                itemKey: tv.variantId, label: `${fn.t("ed.map.newTrack")} ${tv.variantId}`, tag: fn.t("ed.map.tagTrack"),
                dir: tv.direction, km: `${fmtKm(tv.minKm)}–${fmtKm(tv.maxKm)}`,
                variantId: tv.variantId, samples: tv.samples, segmentId: tv.segmentId || "",
                lat: tv.nodes[0][1], lon: tv.nodes[0][2], raw: tv,
              });
            }
          });

          for (const a of (d.new.signalAnchors || [])) {
            const la = Number(a.tswLat), lo = Number(a.tswLon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);

            if (this.layers.shifts && Math.abs(Number(a.ormLat || 0)) > 1 && Math.abs(Number(a.ormLon || 0)) > 1) {
              const [ox, oy] = this.project(a.ormLat, a.ormLon);
              ctx.save();
              ctx.strokeStyle = "#f59e0b";
              ctx.lineWidth = 1.6;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(ox, oy);
              ctx.lineTo(sx, sy);
              ctx.stroke();
              ctx.restore();
              if (this.zoom >= 14.5 && Number(a.shiftM || 0) >= 2) {
                this._drawLabel(ctx, (ox + sx) / 2, (oy + sy) / 2, `${Math.round(a.shiftM)} m`, "#fcd34d", "rgba(120, 53, 15, 0.85)");
              }
            }

            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            ctx.save();
            ctx.fillStyle = a.kind === "station" ? "#4ade80" : "#22c55e";
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(sx, sy, a.kind === "station" ? 6 : 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            if (a.kind === "station" || this.zoom >= 13.8) {
              this._drawLabel(ctx, sx, sy, `${a.tag || ""} ${a.label || ""}`.trim(), "#bbf7d0");
            }
            this.hitMarkers.push({
              sx, sy, priority: 4, source: "new", category: "anchor", itemKey: a.id,
              lat: la, lon: lo, ormLat: a.ormLat, ormLon: a.ormLon, shiftM: a.shiftM,
              km: a.km, tag: a.tag || a.kind, label: a.label || a.id, dir: a.dir,
              variantId: a.variantId, samples: a.samples, segmentId: a.segmentId || "", raw: a,
            });
          }

          for (const t of (d.new.tswOnlyEntries || [])) {
            const la = Number(t.lat), lo = Number(t.lon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            const isSpd = t.kind === "speed";
            ctx.save();
            ctx.fillStyle = isSpd ? "#f59e0b" : "#06b6d4";
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.4;
            if (isSpd) {
              ctx.fillRect(sx - 4.5, sy - 4.5, 9, 9);
              ctx.strokeRect(sx - 4.5, sy - 4.5, 9, 9);
            } else {
              ctx.translate(sx, sy);
              ctx.rotate(Math.PI / 4);
              ctx.fillRect(-4.5, -4.5, 9, 9);
              ctx.strokeRect(-4.5, -4.5, 9, 9);
            }
            ctx.restore();
            if (this.zoom >= 14.0) {
              this._drawLabel(ctx, sx, sy, t.label || t.tag, isSpd ? "#fde68a" : "#a5f3fc");
            }
            this.hitMarkers.push({
              sx, sy, priority: 4, source: "new", category: "tswOnly", itemKey: t.id,
              lat: la, lon: lo, km: t.km, tag: t.tag || t.kind, label: t.label || t.id,
              dir: t.dir, vmax: t.vmax, variantId: t.variantId, segmentId: t.segmentId || "", raw: t,
            });
          }
        }

        // Pruned entries (from new, or old if only inspecting old)
        const prunedSource = (this.layers.pruned && d.new && Array.isArray(d.new.prunedEntries) && d.new.prunedEntries.length > 0)
          ? { src: "new", list: d.new.prunedEntries }
          : (this.layers.pruned && this.layers.old && d.old && Array.isArray(d.old.prunedEntries) ? { src: "old", list: d.old.prunedEntries } : null);
        if (prunedSource) {
          for (const p of prunedSource.list) {
            if (!p.hiddenInTsw) continue;
            const la = Number(p.ormLat), lo = Number(p.ormLon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            ctx.save();
            ctx.strokeStyle = "#ef4444";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(sx - 4.5, sy - 4.5);
            ctx.lineTo(sx + 4.5, sy + 4.5);
            ctx.moveTo(sx + 4.5, sy - 4.5);
            ctx.lineTo(sx - 4.5, sy + 4.5);
            ctx.stroke();
            ctx.restore();
            if (this.zoom >= 14.5) {
              this._drawLabel(ctx, sx, sy, `✕ ${p.tag || p.kind}`, "#fca5a5");
            }
            this.hitMarkers.push({
              sx, sy, priority: prunedSource.src === "new" ? 4 : 2, source: prunedSource.src, category: "pruned",
              itemKey: p.entryKey, lat: la, lon: lo, km: p.km, tag: p.tag || p.kind,
              label: fn.t("ed.map.ghostHidden", { tag: p.tag || p.kind }), dir: p.dir, segmentId: p.segmentId || "", raw: p,
            });
          }
        }
      }

      // Cut preview overlay (Part A green, Part B orange, scissor marker)
      if (this.cutMode && this.cutPoint) {
        const cp = this.cutPoint;
        this._drawPolyline(ctx, cp.ptsA, "#22c55e", 5.2, null, 0.96);
        this._drawPolyline(ctx, cp.ptsB, "#f59e0b", 5.2, null, 0.96);
        const [cx, cy] = this.project(cp.lat, cp.lon);
        ctx.save();
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        const prevLabels = this.layers.labels;
        this.layers.labels = true;
        this._drawLabel(ctx, cx + 6, cy - 6, fn.t("ed.map.cutAt", { km: fmtKm(cp.km) }), "#fef08a", "rgba(120, 53, 15, 0.95)");
        this.layers.labels = prevLabels;
      }

      // ORM Route & Aligned preview overlay
      if (this.ormOverlay) {
        const ov = this.ormOverlay;
        if (Array.isArray(ov.rawPolyline) && ov.rawPolyline.length >= 2) {
          this._drawPolyline(ctx, ov.rawPolyline, "#a855f7", 2.8, [7, 4], 0.88);
        }
        if (Array.isArray(ov.alignedPolyline) && ov.alignedPolyline.length >= 2) {
          this._drawPolyline(ctx, ov.alignedPolyline, "#22d3ee", 4.6, null, 0.96);
        }
        if (Array.isArray(ov.alignedEntries)) {
          for (const e of ov.alignedEntries) {
            const la = Number(e.lat), lo = Number(e.lon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (this.layers.shifts && Math.abs(Number(e.ormLat || 0)) > 1 && Math.abs(Number(e.ormLon || 0)) > 1) {
              const [ox, oy] = this.project(e.ormLat, e.ormLon);
              ctx.save();
              ctx.strokeStyle = "#c084fc";
              ctx.lineWidth = 1.2;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.moveTo(ox, oy);
              ctx.lineTo(sx, sy);
              ctx.stroke();
              ctx.restore();
            }
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            const isSt = e.kind === "station";
            const isSpd = e.kind === "speed";
            ctx.save();
            ctx.fillStyle = isSt ? "#22d3ee" : (isSpd ? "#facc15" : "#a5f3fc");
            ctx.strokeStyle = "#083344";
            ctx.lineWidth = 1.4;
            if (isSt) {
              ctx.fillRect(sx - 5.5, sy - 5.5, 11, 11);
              ctx.strokeRect(sx - 5.5, sy - 5.5, 11, 11);
            } else {
              ctx.beginPath();
              ctx.arc(sx, sy, isSpd ? 4 : 3.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.restore();
            if (isSt || this.zoom >= 14.0) {
              this._drawLabel(ctx, sx, sy, e.label || e.tag, "#cffafe", "rgba(8, 51, 68, 0.88)");
            }
          }
        }
        if (Array.isArray(ov.waypoints)) {
          ov.waypoints.forEach((wp, idx) => {
            const [wx, wy] = this.project(wp.lat, wp.lon);
            ctx.save();
            ctx.fillStyle = idx === 0 ? "#22c55e" : (idx === ov.waypoints.length - 1 ? "#ef4444" : "#22d3ee");
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(wx, wy, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#ffffff";
            ctx.font = "800 11px 'Segoe UI', system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(idx + 1), wx, wy + 0.5);
            ctx.restore();
          });
        }
      }

      // PAK Routed Path & Enriched Entries preview overlay
      if (this.pakRouteOverlay) {
        const pv = this.pakRouteOverlay;
        if (Array.isArray(pv.polyline) && pv.polyline.length >= 2) {
          this._drawPolyline(ctx, pv.polyline, "#34d399", 5.0, null, 0.96);
        }
        if (Array.isArray(pv.entries)) {
          for (const e of pv.entries) {
            const la = Number(e.lat), lo = Number(e.lon);
            if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
            const [sx, sy] = this.project(la, lo);
            if (sx < -20 || sy < -20 || sx > this.width + 20 || sy > this.height + 20) continue;
            const isSt = e.kind === "station";
            const isSched = isSt && Boolean(e.isScheduledStop);
            const isFinal = isSt && Boolean(e.isFinalStop);
            const isSpd = e.kind === "speed";
            const isOrm = e.source === "orm-enriched";
            ctx.save();
            if (isSched) {
              ctx.fillStyle = isFinal ? "#ef4444" : "#f59e0b";
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 2;
              ctx.fillRect(sx - 7, sy - 7, 14, 14);
              ctx.strokeRect(sx - 7, sy - 7, 14, 14);
            } else {
              ctx.fillStyle = isSt ? "#14b8a6" : (isSpd ? "#facc15" : (isOrm ? "#38bdf8" : "#fb7185"));
              ctx.strokeStyle = "#064e3b";
              ctx.lineWidth = 1.5;
              if (isSt) {
                ctx.fillRect(sx - 5, sy - 5, 10, 10);
                ctx.strokeRect(sx - 5, sy - 5, 10, 10);
              } else {
                ctx.beginPath();
                ctx.arc(sx, sy, isSpd || isOrm ? 4.5 : 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              }
            }
            ctx.restore();
            if (isSched || (isSt && this.zoom >= 12.2) || this.zoom >= 13.8) {
              let tagTxt = e.label || e.tag;
              if (isSched) {
                const ds = e.ds100 ? ` [${e.ds100}]` : "";
                const tm = e.time ? ` ${e.time}` : "";
                const pl = e.platform ? ` ${e.platform}` : "";
                tagTxt = `${e.label}${ds}${tm}${pl}`;
                this._drawLabel(ctx, sx, sy, tagTxt, isFinal ? "#fecaca" : "#fef08a", isFinal ? "rgba(127, 29, 29, 0.94)" : "rgba(120, 53, 15, 0.94)");
              } else if (isSt) {
                const ds = e.ds100 ? ` [${e.ds100}]` : "";
                const passNote = e.isPassingStation ? ` (${fn.t("ed.common.passing")})` : "";
                this._drawLabel(ctx, sx, sy, `${e.label}${ds}${passNote}`, "#6ee7b7", "rgba(6, 78, 59, 0.9)");
              } else {
                this._drawLabel(ctx, sx, sy, tagTxt, "#ecfdf5", "rgba(6, 78, 59, 0.9)");
              }
            }
          }
        }
        if (Array.isArray(pv.waypoints)) {
          pv.waypoints.forEach((wp, idx) => {
            const [wx, wy] = this.project(wp.lat, wp.lon);
            ctx.save();
            ctx.fillStyle = idx === 0 ? "#10b981" : (idx === pv.waypoints.length - 1 ? "#f43f5e" : "#2dd4bf");
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(wx, wy, 9.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#ffffff";
            ctx.font = "800 11px 'Segoe UI', system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(idx + 1), wx, wy + 0.5);
            ctx.restore();
          });
        }
      }

      // Highlight selected item
      if (this.selectedItem && Math.abs(Number(this.selectedItem.lat || 0)) > 1) {
        const [sx, sy] = this.project(this.selectedItem.lat, this.selectedItem.lon);
        ctx.save();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Live train marker
      if (this.live && this.live.apiConnected && Math.abs(Number(this.live.lat || 0)) > 1 && Math.abs(Number(this.live.lon || 0)) > 1) {
        const [tx, ty] = this.project(this.live.lat, this.live.lon);
        const hdgRad = (Number(this.live.heading || 0)) * Math.PI / 180;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(hdgRad);
        ctx.fillStyle = "#38bdf8";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(7, 8);
        ctx.lineTo(0, 4);
        ctx.lineTo(-7, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this._drawLabel(ctx, tx + 4, ty - 6, `${fn.t("ed.map.trainLabel")} ${Math.round(Number(this.live.speedKmh || 0))} km/h`, "#e0f2fe", "rgba(2, 132, 199, 0.9)");
      }

      ctx.restore();
      this._updateScaleBar();
    }

    _updateScaleBar() {
      const mpp = 156543.03392 * Math.cos(this.centerLat * Math.PI / 180) / Math.pow(2, this.zoom);
      const niceSteps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
      let chosen = 100;
      for (const m of niceSteps) {
        if (m / mpp >= 55 && m / mpp <= 160) { chosen = m; break; }
        if (m / mpp > 160) { chosen = m; break; }
      }
      const px = Math.max(40, Math.min(180, Math.round(chosen / mpp)));
      this.scaleBarLine.style.width = `${px}px`;
      this.scaleText.textContent = chosen >= 1000 ? `${(chosen / 1000).toFixed(0)} km` : `${chosen} m`;
      this.scaleCoord.textContent = `${this.centerLat.toFixed(4)}, ${this.centerLon.toFixed(4)} · z${this.zoom.toFixed(1)}`;
    }

    _handleClick(sx, sy) {
      if (this.pakPickMode) {
        const [lat, lon] = this.unproject(sx, sy);
        if (typeof this.onPakClick === "function") {
          this.onPakClick(lat, lon);
        }
        return;
      }
      if (this.ormPickMode) {
        const [lat, lon] = this.unproject(sx, sy);
        if (typeof this.onOrmClick === "function") {
          this.onOrmClick(lat, lon);
        }
        return;
      }
      if (this.cutMode) {
        const [lat, lon] = this.unproject(sx, sy);
        const info = this.pickCutAtLatLon(lat, lon);
        if (info && typeof this.onCutPick === "function") {
          this.onCutPick(info);
        }
        return;
      }
      let best = null;
      let bestScore = Infinity;
      for (const m of this.hitMarkers) {
        const d = Math.hypot(m.sx - sx, m.sy - sy);
        if (d <= 13) {
          const score = d - m.priority * 1.5;
          if (score < bestScore) {
            bestScore = score;
            best = m;
          }
        }
      }
      if (!best) {
        let bestTrackDistSq = 9 * 9;
        let bestPrio = -1;
        for (const t of this.hitTracks) {
          const pts = t.screenPts;
          for (let i = 0; i < pts.length - 1; i++) {
            const dSq = pointToSegDistSq(sx, sy, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            if (dSq < bestTrackDistSq || (dSq < 64 && t.priority > bestPrio)) {
              bestTrackDistSq = dSq;
              bestPrio = t.priority;
              best = t;
            }
          }
        }
      }
      this.selectedItem = best;
      this._renderInspector();
      this.scheduleRender();
      if (best && typeof this.callbacks.onSelectEntry === "function") {
        this.callbacks.onSelectEntry(best);
      }
    }

    _renderInspector() {
      const box = this.inspector;
      if (!box) return;
      const it = this.selectedItem;
      if (!it) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
      }

      const d = this.data;
      const ormPolys = d && d.orm ? d.orm.polylines : null;
      const oldPolys = d && d.old ? (d.old.trackVariants || []).map((v) => v.nodes) : null;
      const distOrmM = it.shiftM != null ? it.shiftM : nearestPolylineDistM(it.lat, it.lon, ormPolys);
      const distOldM = (it.source === "new") ? nearestPolylineDistM(it.lat, it.lon, oldPolys) : null;

      const srcBadgeMap = {
        orm: [fn.t("ed.map.srcOrm"), "src-orm"],
        pak: [fn.t("ed.map.srcPak"), "src-pak"],
        old: [fn.t("ed.map.srcOld"), "src-old"],
        new: [fn.t("ed.map.srcNew"), "src-new"],
        manual: [fn.t("ed.map.srcManual"), "src-manual"],
      };
      const [srcLabel, srcCls] = srcBadgeMap[it.source] || [it.source, ""];

      const lines = [];
      if (it.category === "variant") {
        lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspRange"))}</strong> km ${escapeHtml(it.km)} · <strong>${escapeHtml(fn.t("ed.map.inspDir"))}</strong> ${escapeHtml(dirLabel(it.dir))}</div>`);
        lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspSamples"))}</strong> ${escapeHtml(it.samples || 0)} · <strong>${escapeHtml(fn.t("ed.map.inspVariant"))}</strong> ${escapeHtml(it.variantId)}</div>`);
      } else if (it.source === "pak") {
        const raw = it.raw || {};
        const rib = it.category === "pak-ribbon" ? raw : (it.rib || null);
        if (it.category === "pak-signal") {
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspSignalId"))}</strong> ${escapeHtml(raw.id || "--")} · <strong>${escapeHtml(fn.t("ed.map.inspDisp"))}</strong> ${escapeHtml(raw.disp || "--")}</div>`);
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspDir"))}</strong> ${escapeHtml(raw.dir === "rev" ? fn.t("ed.map.inspRev") : fn.t("ed.map.inspFwd"))} · <strong>${escapeHtml(fn.t("ed.map.inspHeading"))}</strong> ${Math.round(Number(raw.hdg || 0))}° · <strong>Zs 3:</strong> ${escapeHtml(raw.zs3 ? fn.t("ed.map.inspYes") : fn.t("ed.map.inspNo"))}</div>`);
          if (raw.cls) lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspType"))}</strong> ${escapeHtml(raw.cls)}</div>`);
        } else if (it.category === "pak-speed") {
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspVmax"))}</strong> ${raw.kmh || 0} km/h${raw.secKmh ? ` · <strong>${escapeHtml(fn.t("ed.map.inspSecVmax"))}</strong> ${raw.secKmh} km/h` : ""}</div>`);
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspDir"))}</strong> ${escapeHtml(raw.dir === "rev" ? fn.t("ed.map.inspRev") : fn.t("ed.map.inspFwd"))} · <strong>${escapeHtml(fn.t("ed.map.inspRibbon"))}</strong> #${raw.rid}</div>`);
        } else if (it.category === "pak-marker") {
          const mkLbl = raw.type === "tunnel" ? fn.t("ed.map.inspTunnel") : (raw.type === "destination" ? fn.t("ed.map.inspWaypoint") : fn.t("ed.map.inspPlatform"));
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspType"))}</strong> ${escapeHtml(mkLbl)} · <strong>${escapeHtml(fn.t("ed.map.inspLength"))}</strong> ${Math.round(Number(raw.lenM || 0))} m</div>`);
        } else if (it.category === "pak-ribbon") {
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspLength"))}</strong> ${Math.round(Number(raw.lenM || 0))} m · <strong>${escapeHtml(fn.t("ed.map.inspGuid"))}</strong> ${escapeHtml(raw.guid || "")}</div>`);
        }
        if (rib) {
          lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspGrad"))}</strong> ${Number(rib.grad || 0).toFixed(1)} ‰ · <strong>${escapeHtml(fn.t("ed.map.inspElev"))}</strong> ${Number(rib.elevM || 0).toFixed(1)} m</div>`);
        }
        if (distOrmM != null) lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspShiftOrm"))}</strong> ${distOrmM} m</div>`);
      } else {
        lines.push(`<div><strong>km:</strong> ${escapeHtml(typeof it.km === "number" ? fmtKm(it.km) : it.km)} · <strong>${escapeHtml(fn.t("ed.map.inspDirShort"))}</strong> ${escapeHtml(dirLabel(it.dir))}</div>`);
        if (it.vmax && Number(it.vmax) > 0) lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspVmax"))}</strong> ${Math.round(Number(it.vmax))} km/h</div>`);
        if (it.variantId) lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspVariantFull"))}</strong> ${escapeHtml(it.variantId)}</div>`);
        if (distOrmM != null) lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspShiftOrm"))}</strong> ${distOrmM} m</div>`);
        if (distOldM != null) lines.push(`<div><strong>${escapeHtml(fn.t("ed.map.inspDistOld"))}</strong> ${distOldM} m</div>`);
      }
      if (it.segmentId) lines.push(`<div class="insp-sub">${escapeHtml(fn.t("ed.map.inspSegment", { segmentId: it.segmentId }))}</div>`);

      const canRemovePending = it.source === "new" && it.itemKey && typeof this.callbacks.onRemovePendingItem === "function";
      box.innerHTML = `
        <div class="insp-head">
          <span class="insp-src ${srcCls}">${escapeHtml(srcLabel)}</span>
          <span class="insp-tag">${escapeHtml(it.tag || "")}</span>
          <button type="button" class="insp-close" title="${escapeHtml(fn.t("ed.map.inspClose"))}">✕</button>
        </div>
        <div class="insp-title">${escapeHtml(it.label || it.itemKey || fn.t("ed.map.inspEntry"))}</div>
        <div class="insp-body">${lines.join("")}</div>
        <div class="insp-actions">
          <button type="button" class="ed-btn sm" data-act="center">${escapeHtml(fn.t("ed.map.inspCenter"))}</button>
          ${canRemovePending ? `<button type="button" class="ed-btn sm danger" data-act="remove">${escapeHtml(fn.t("ed.map.inspRemove"))}</button>` : ""}
        </div>
      `;
      box.classList.remove("hidden");

      box.querySelector(".insp-close").addEventListener("click", () => {
        this.selectedItem = null;
        this._renderInspector();
        this.scheduleRender();
      });
      box.querySelector('[data-act="center"]').addEventListener("click", () => {
        this.focusPoint(it.lat, it.lon, 16);
      });
      const rmBtn = box.querySelector('[data-act="remove"]');
      if (rmBtn) {
        rmBtn.addEventListener("click", () => {
          this.callbacks.onRemovePendingItem(it.category, it.itemKey);
        });
      }
    }
  }

  window.TswCompareMap = TswCompareMap;
  fn.TswCompareMap = TswCompareMap;

  function ensureCalibMap() {
    if (ed.calibMap || typeof window.TswCompareMap !== "function") return;
    const host = $("ed-calib-map-host");
    if (!host) return;
    ed.calibMap = new window.TswCompareMap(host, {
      onRemovePendingItem: (cat, itemKey) => fn.removePendingDiffItem(cat, itemKey),
    });
    if (ed.live) ed.calibMap.setLiveTrain(ed.live);
    ed.calibMap.setPakSubLayers(ed.pakSub);
    if (ed.pakData) ed.calibMap.setPakData(ed.pakData, false);
    if (ed.pakRouteMode) {
      ed.calibMap.setPakPickMode(true, fn.onPakMapClick, fn.onPakMapRightClick);
      ed.calibMap.setPakRouteOverlay(fn.getPakOverlayObj());
    }
  }

  function ensureInlineMap() {
    if (ed.inlineMap || typeof window.TswCompareMap !== "function") return;
    const host = $("ed-inline-map-pane");
    if (!host) return;
    ed.inlineMap = new window.TswCompareMap(host, {
      onRemovePendingItem: (cat, itemKey) => fn.removePendingDiffItem(cat, itemKey),
    });
    if (ed.live) ed.inlineMap.setLiveTrain(ed.live);
    ed.inlineMap.setPakSubLayers(ed.pakSub);
    if (ed.pakData) ed.inlineMap.setPakData(ed.pakData, false);
    if (ed.pakRouteMode) {
      ed.inlineMap.setPakPickMode(true, fn.onPakMapClick, fn.onPakMapRightClick);
      ed.inlineMap.setPakRouteOverlay(fn.getPakOverlayObj());
    }
  }

  function setInlineMapOpen(open) {
    ed.inlineMapOpen = Boolean(open);
    const mainEl = $("ed-main");
    const formPane = document.querySelector(".ed-form-pane");
    const mapPane = $("ed-inline-map-pane");
    const btn = $("btn-ed-map-toggle");
    if (btn) btn.classList.toggle("active", ed.inlineMapOpen);
    if (mainEl) mainEl.classList.toggle("map-open", ed.inlineMapOpen);
    if (formPane) formPane.classList.toggle("hidden", ed.inlineMapOpen);
    if (mapPane) mapPane.classList.toggle("hidden", !ed.inlineMapOpen);
    if (ed.inlineMapOpen) {
      ensureInlineMap();
      if (ed.inlineMap) ed.inlineMap.resize();
      refreshInlineMap();
    }
  }

  async function refreshInlineMap() {
    if (!ed.inlineMapOpen || !ed.inlineMap) return;
    try {
      let url = "";
      if (ed.editorMode === "segments" && ed.segmentId) {
        url = `/api/tsw/editor/compare?segmentId=${encodeURIComponent(ed.segmentId)}&dlcId=${encodeURIComponent(ed.dlcId || "default")}`;
      } else if (ed.editorMode === "routes" && ed.routeId) {
        url = `/api/tsw/editor/compare?routeId=${encodeURIComponent(ed.routeId)}`;
      }
      if (!url) return;
      const resp = await fn.apiGet(url);
      if (resp && resp.ok) {
        ed.compareData = resp;
        ed.inlineMap.setData(resp, { autoFit: true });
      }
    } catch (_) {}
  }

  fn.ensureCalibMap = ensureCalibMap;
  fn.ensureInlineMap = ensureInlineMap;
  fn.setInlineMapOpen = setInlineMapOpen;
  fn.refreshInlineMap = refreshInlineMap;
})();
