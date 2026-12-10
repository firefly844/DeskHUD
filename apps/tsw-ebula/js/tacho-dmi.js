// TSW Companion Frontend Module: ERA-CSG Speedometer, Distance Bar & MFD DMI
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
  // Needle-Free ETCS / ICE 3neo MFD Speedometer with Two-Tone Outer Ring & Outer V-Ziel
  const ETCS_CX = 240;
  const ETCS_CY = 152;
  const ETCS_CSG_R = 115;
  const ETCS_START_DEG = -144; // 0 km/h (7:12 o'clock)
  const ETCS_SWEEP_DEG = 288;  // 288° ERA standard sweep
  let lastEtcsScaleMax = 0;
  let lastEtcsScaleKey = "";

  // Opt-in Retro Deuta Analog Speedometer geometry (252 deg sweep: -126 deg to +126 deg)
  const RETRO_CX = 200;
  const RETRO_CY = 152;
  const RETRO_START_DEG = -126;
  const RETRO_SWEEP_DEG = 252;
  let lastRetroScaleKey = "";

  function retroPolar(degFromTop, r) {
    const rad = ((degFromTop - 90) * Math.PI) / 180;
    return { x: RETRO_CX + r * Math.cos(rad), y: RETRO_CY + r * Math.sin(rad) };
  }

  function retroSpeedToAngle(val, scaleMax) {
    const v = Math.max(0, Math.min(scaleMax, val || 0));
    return RETRO_START_DEG + (v / (scaleMax || 180)) * RETRO_SWEEP_DEG;
  }

  function ensureRetroScale(scaleMax, useMph) {
    const sKey = `${scaleMax}|${useMph ? "mph" : "kmh"}`;
    if (lastRetroScaleKey === sKey) return;
    lastRetroScaleKey = sKey;

    const g = $("retro-scale-ticks");
    if (!g) return;

    const parts = [];
    // Authentic Deuta short double baseline ticks just below 0
    for (let i = 1; i <= 2; i++) {
      const bDeg = RETRO_START_DEG - i * 2.6;
      const pOut = retroPolar(bDeg, 122);
      const pIn = retroPolar(bDeg, 114.5);
      parts.push(
        `<line x1="${pOut.x.toFixed(1)}" y1="${pOut.y.toFixed(1)}" x2="${pIn.x.toFixed(1)}" y2="${pIn.y.toFixed(1)}" class="retro-tick retro-tick-fine" stroke-width="1.3" stroke-linecap="round" stroke-opacity="0.72" />`
      );
    }

    const step = 5;
    const isUltraFine = scaleMax >= 350;
    const numCls = scaleMax === 220
      ? "retro-tick-num is-dense"
      : (scaleMax === 200 ? "retro-tick-num is-compact" : "retro-tick-num");
    for (let v = 0; v <= scaleMax; v += step) {
      const isMajor = (scaleMax === 250 || scaleMax === 300 || scaleMax === 350) ? (v % 50 === 0) : (v % 20 === 0);
      const isMid = !isMajor && (v % 10 === 0);
      const deg = retroSpeedToAngle(v, scaleMax);
      const outerR = 122;
      const innerR = isMajor ? 103 : (isMid ? 108 : 113);
      const pOut = retroPolar(deg, outerR);
      const pIn = retroPolar(deg, innerR);
      const sw = isUltraFine
        ? (isMajor ? 2.5 : (isMid ? 1.5 : 0.95))
        : (isMajor ? 2.8 : (isMid ? 1.8 : 1.1));
      const tickCls = isMajor ? "retro-tick retro-tick-major" : (isMid ? "retro-tick retro-tick-mid" : "retro-tick retro-tick-fine");
      const opAttr = (!isMajor && !isMid) ? ` stroke-opacity="0.78"` : "";
      parts.push(
        `<line x1="${pOut.x.toFixed(1)}" y1="${pOut.y.toFixed(1)}" x2="${pIn.x.toFixed(1)}" y2="${pIn.y.toFixed(1)}" class="${tickCls}" stroke-width="${sw}" stroke-linecap="round"${opAttr} />`
      );
      if (isMajor) {
        const pLbl = retroPolar(deg, 88);
        parts.push(
          `<text x="${pLbl.x.toFixed(1)}" y="${(pLbl.y + 5.5).toFixed(1)}" text-anchor="middle" class="${numCls}">${v}</text>`
        );
      }
    }
    g.innerHTML = parts.join("");
  }

  function etcsSpeedToAngle(val, scaleMax, isEraDial = true) {
    const v = Math.max(0, Math.min(scaleMax, val || 0));
    let frac;
    if (isEraDial && scaleMax === 400) {
      // Authentic ERA_ERTMS_015560 0-400 dual-slope dial (ICE 1 LDV / ICE 3 / ICE 4 / TGV): 0..200 = 60%, 200..400 = 40%
      frac = v <= 200 ? (v / 200) * 0.60 : 0.60 + ((v - 200) / 200) * 0.40;
    } else if (isEraDial && scaleMax === 300) {
      // Authentic ERA High-Speed 0-300 dual-slope dial: 0..200 = 75%, 200..300 = 25%
      frac = v <= 200 ? (v / 200) * 0.75 : 0.75 + ((v - 200) / 100) * 0.25;
    } else {
      frac = v / scaleMax;
    }
    return ETCS_START_DEG + frac * ETCS_SWEEP_DEG;
  }

  function etcsPolar(degFromTop, r) {
    const rad = ((degFromTop - 90) * Math.PI) / 180;
    return { x: ETCS_CX + r * Math.cos(rad), y: ETCS_CY + r * Math.sin(rad) };
  }

  function etcsArcPath(r, startDeg, endDeg) {
    const sweep = endDeg - startDeg;
    if (sweep <= 0.4) return "";
    const p1 = etcsPolar(startDeg, r);
    const p2 = etcsPolar(endDeg, r);
    const largeArc = sweep > 180 ? 1 : 0;
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  // Authentic ERA ETCS / LZB Circular Speed Gauge (CSG) inward-pointing L-hook at the end of the speed bar:
  // Straight radial leading edge at exact angle `deg` down to a sharp inner pointer tip, with chunky shoulder on the trailing side.
  function etcsCsgHookPolygon(deg, fillCol, widthDeg = 4.0) {
    const rOuter = ETCS_CSG_R + 6.5;   // 121.5 (flush with outer edge of stroke-width=13 CSG ring)
    const rShoulder = ETCS_CSG_R - 14; // 101.0 (chunky inward shoulder past inner ring edge 108.5)
    const rNotch = ETCS_CSG_R - 16.5;  // 98.5  (step into sharp pointer tip)
    const rTip = ETCS_CSG_R - 21.5;    // 93.5  (crisp inner pointer tip pointing to scale)
    const p1 = etcsPolar(deg, rOuter);
    const p2 = etcsPolar(deg, rTip);
    const p3 = etcsPolar(deg - widthDeg * 0.32, rTip + 1.2);
    const p4 = etcsPolar(deg - widthDeg * 0.32, rNotch);
    const p5 = etcsPolar(deg - widthDeg, rShoulder);
    const p6 = etcsPolar(deg - widthDeg, rOuter);
    const pts = [p1, p2, p3, p4, p5, p6].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    return `<polygon points="${pts}" fill="${fillCol}" />`;
  }

  function ensureEtcsScale(scaleMax, isEraDial = true) {
    const sKey = `${scaleMax}|${isEraDial ? "era" : "mfa"}`;
    if (lastEtcsScaleKey === sKey) return;
    lastEtcsScaleKey = sKey;
    lastEtcsScaleMax = scaleMax;

    const bg = $("etcs-csg-bg");
    if (bg) {
      bg.setAttribute("d", etcsArcPath(ETCS_CSG_R, ETCS_START_DEG, ETCS_START_DEG + ETCS_SWEEP_DEG));
      bg.style.display = "";
    }

    const g = $("etcs-scale-ticks");
    if (!g) return;

    const parts = [];
    let majorVals;
    if (scaleMax === 400) {
      majorVals = new Set([0, 50, 100, 150, 200, 250, 300, 350, 400]);
    } else if (scaleMax === 300) {
      majorVals = isEraDial
        ? new Set([0, 40, 80, 120, 160, 200, 250, 300])
        : new Set([0, 50, 100, 150, 200, 250, 300]);
    } else if (scaleMax === 240) {
      majorVals = new Set([0, 40, 80, 120, 160, 200, 240]);
    } else if (scaleMax === 250) {
      majorVals = new Set([0, 50, 100, 150, 200, 250]);
    } else if (scaleMax === 100) {
      majorVals = new Set([0, 20, 40, 60, 80, 100]);
    } else if (scaleMax === 120) {
      majorVals = new Set([0, 20, 40, 60, 80, 100, 120]);
    } else if (scaleMax === 140) {
      majorVals = new Set([0, 20, 40, 60, 80, 100, 120, 140]);
    } else {
      majorVals = new Set([0, 20, 40, 60, 80, 100, 120, 140, 160, 180]);
    }

    const tickStep = scaleMax === 100 ? 5 : 10;
    for (let v = 0; v <= scaleMax; v += tickStep) {
      const isMajor = majorVals.has(v);
      const isMid = !isMajor && (
        (scaleMax === 300 && isEraDial && v % 20 === 0)
        || (scaleMax === 400 && isEraDial && v % 50 !== 0 && v <= 200 && v % 20 === 0)
        || ((scaleMax === 240 || (!isEraDial && scaleMax === 300)) && v % 20 === 0)
        || (scaleMax === 100 && v % 10 === 0)
      );
      const deg = etcsSpeedToAngle(v, scaleMax, isEraDial);
      const outerR = 104;
      const innerR = isMajor ? 89 : (isMid ? 92.5 : 96.5);
      const pOut = etcsPolar(deg, outerR);
      const pIn = etcsPolar(deg, innerR);
      parts.push(
        `<line x1="${pOut.x.toFixed(1)}" y1="${pOut.y.toFixed(1)}" x2="${pIn.x.toFixed(1)}" y2="${pIn.y.toFixed(1)}" stroke="#ffffff" stroke-width="${isMajor ? 2.2 : (isMid ? 1.6 : 1.2)}" />`
      );
      if (isMajor) {
        const pLbl = etcsPolar(deg, 74);
        parts.push(
          `<text x="${pLbl.x.toFixed(1)}" y="${(pLbl.y + 4.5).toFixed(1)}" text-anchor="middle" class="etcs-tick-num">${v}</text>`
        );
      }
    }
    g.innerHTML = parts.join("");
  }

  let lastDistBarMode = "";
  const DIST_BAR_TOP_Y = 70;
  const DIST_BAR_BOT_Y = 282;
  const DIST_BAR_SEGS = 20;

  function distToBarY(distM, isLzb4000) {
    const span = DIST_BAR_BOT_Y - DIST_BAR_TOP_Y; // 212 px
    if (isLzb4000) {
      // Authentic DB LZB 4000m dual-linear scale: 0..1000m = bottom 50%, 1000..4000m = top 50%
      const d = Math.max(0, Math.min(4000, distM));
      const frac = d <= 1000 ? (d / 1000) * 0.5 : 0.5 + ((d - 1000) / 3000) * 0.5;
      return DIST_BAR_BOT_Y - frac * span;
    }
    // Authentic ERA ETCS / GNT 1000m logarithmic scale: 0..100m = bottom 26%, 100..1000m = log10 top 74%
    const d = Math.max(0, Math.min(1000, distM));
    const frac = d <= 100 ? (d / 100) * 0.26 : 0.26 + Math.log10(d / 100) * 0.74;
    return DIST_BAR_BOT_Y - frac * span;
  }

  function ensureDistBarScale(isLzb4000) {
    const mode = isLzb4000 ? "lzb4000" : "etcs1000";
    if (lastDistBarMode === mode) return;
    lastDistBarMode = mode;

    const tickG = $("etcs-dist-ticks");
    if (tickG) {
      const ticks = isLzb4000
        ? [
            { m: 4000, lbl: "4000", major: true },
            { m: 3500, lbl: "", major: false },
            { m: 3000, lbl: "3000", major: true },
            { m: 2500, lbl: "", major: false },
            { m: 2000, lbl: "2000", major: true },
            { m: 1500, lbl: "", major: false },
            { m: 1000, lbl: "1000", major: true },
            { m: 800, lbl: "800", major: false },
            { m: 600, lbl: "600", major: false },
            { m: 400, lbl: "400", major: false },
            { m: 200, lbl: "200", major: false },
            { m: 0, lbl: "0", major: true },
          ]
        : [
            { m: 1000, lbl: "1000", major: true },
            { m: 800, lbl: "800", major: false },
            { m: 600, lbl: "600", major: false },
            { m: 400, lbl: "400", major: false },
            { m: 200, lbl: "200", major: false },
            { m: 100, lbl: "100", major: true },
            { m: 0, lbl: "0", major: true },
          ];

      tickG.innerHTML = ticks.map((t) => {
        const y = distToBarY(t.m, isLzb4000);
        const x1 = t.major ? 44 : 46;
        const sw = t.m === 0 ? 1.6 : (t.major ? 1.3 : 0.9);
        const col = t.m === 0 ? "#9eb5d0" : (t.major ? "#7390b0" : "#4d6785");
        const txt = t.lbl ? `<text x="41" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="etcs-dist-num">${t.lbl}</text>` : "";
        return `${txt}<line x1="${x1}" y1="${y.toFixed(1)}" x2="48" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="${sw}" />`;
      }).join("");
    }

    const segG = $("etcs-dist-segments");
    if (segG && !segG.children.length) {
      const totalH = DIST_BAR_BOT_Y - DIST_BAR_TOP_Y;
      const gap = 2.0;
      const segH = (totalH - gap * (DIST_BAR_SEGS - 1)) / DIST_BAR_SEGS;
      const parts = [];
      for (let i = 0; i < DIST_BAR_SEGS; i++) {
        // i = 0 is bottom (0m), i = DIST_BAR_SEGS-1 is top (4000m / 1000m)
        const y = DIST_BAR_BOT_Y - (i + 1) * segH - i * gap;
        parts.push(`<rect class="etcs-seg" x="50" y="${y.toFixed(1)}" width="16" height="${segH.toFixed(1)}" rx="1.4" fill="#0b1f37" />`);
      }
      segG.innerHTML = parts.join("");
    }
  }

  const csgAnim = {
    vzDeg: null,
    limDeg: null,
    spdDeg: null,
    pzbDeg: null,
    afbDeg: null,
    afbPreDeg: null,
    distM: null,
    lzbLastLimKmh: null,
    lzbDropTs: 0,
    scaleMax: 0,
    inCab: false,
    isRetro: false,
    rafId: 0,
    lastTs: 0,
    frame: null,
  };

  const DIST_SEG_OPTS = { cx: 42, y: 31, cellW: 14, cellH: 21, gap: 2.2, padX: 2.1, padY: 2.2, thick: 2.0, bevel: 0.42, rx: 1.8 };

  function formatTargetDistStr(distM, isLzb) {
    const d = Math.min(9900, Math.max(0, Number(distM) || 0));
    if (d >= 1000) return String(Math.floor(d / 100) * 100);
    if (isLzb && d >= 400) return String(Math.floor(d / 50) * 50);
    return String(Math.floor(d / 10) * 10);
  }

  function distBarPalette(isRetro, sup, isDay) {
    if (isRetro) {
      return {
        segOpts: {
          litColor: sup === "INT" ? "#ff3b3b" : "#f02c2c",
          offColor: "#281313",
          bgColor: "#14100f",
          borderColor: "#2d2521",
          skewX: -6,
        },
        segLitCol: sup === "INT" ? "#ef4444" : "#e5b31a",
        segOffCol: "#1c1814",
        capCol: sup === "INT" ? "#dc2626" : "#ede6d6",
      };
    }
    return {
      segOpts: { litColor: "#dfdf00" },
      segLitCol: isDay ? "#ca8a04" : "#dfdf00",
      segOffCol: isDay ? "#dbe4ee" : "#0b1f37",
      capCol: sup === "INT" ? "#dc2626" : (isDay ? "#0f172a" : "#ffffff"),
    };
  }

  function drawDistDisplay(curDistM, f) {
    const distTextEl = $("etcs-target-dist");
    const segG = $("etcs-dist-segments");
    const capLine = $("etcs-dist-cap");
    if (!f || !f.inCabSignaling || !f.hasDistTarget || curDistM == null || curDistM < 0) return;

    const pal = distBarPalette(f.isRetro, f.sup, f.isDay);
    if (distTextEl) {
      const distStr = formatTargetDistStr(curDistM, f.activeSys === "LZB");
      renderSevenSegDisplay(distTextEl, distStr, 4, Object.assign({}, DIST_SEG_OPTS, pal.segOpts));
    }
    const barTopY = distToBarY(curDistM, f.isLzbBar);
    const segRects = segG ? segG.children : [];
    for (let i = 0; i < segRects.length; i++) {
      const rect = segRects[i];
      const segTop = Number(rect.getAttribute("y") || 0);
      const segMid = segTop + Number(rect.getAttribute("height") || 0) * 0.5;
      rect.setAttribute("fill", segMid >= barTopY ? pal.segLitCol : pal.segOffCol);
    }
    if (capLine) {
      capLine.classList.remove("hidden");
      capLine.setAttribute("y1", barTopY.toFixed(1));
      capLine.setAttribute("y2", barTopY.toFixed(1));
      capLine.setAttribute("stroke", pal.capCol);
    }
  }

  function drawCsgRing(curSpdDeg, curVzDeg, curLimDeg, curPzbDeg, curAfbDeg, curAfbPreDeg, f) {
    if (!f) return;

    // Always keep classic-needle-layer hidden & empty (Project Invariant)
    const needleLayer = $("classic-needle-layer");
    if (needleLayer) {
      if (!needleLayer.classList.contains("hidden")) needleLayer.classList.add("hidden");
      if (needleLayer.firstChild) needleLayer.innerHTML = "";
    }

    const {
      startDeg, dispSpd, dispLim, dispTgt, inCabSignaling, hasLowerTarget,
      brakingCurveActive, isLzbOrEtcs, mainBarCol, baseBarCol, scaleMax, pzbRestrictKmh,
      useEraTacho = true,
    } = f;

    // Derive warning colors directly from the gliding Vmax hook / needle position (curSpdDeg vs curLimDeg)!
    const degPerKmh = f.isRetro
      ? (RETRO_SWEEP_DEG / (scaleMax || 180))
      : ((useEraTacho && scaleMax === 400)
        ? (curLimDeg <= (ETCS_START_DEG + 0.60 * ETCS_SWEEP_DEG) ? (0.60 * ETCS_SWEEP_DEG / 200) : (0.40 * ETCS_SWEEP_DEG / 200))
        : ((useEraTacho && scaleMax === 300)
          ? (curLimDeg <= (ETCS_START_DEG + 0.75 * ETCS_SWEEP_DEG) ? (0.75 * ETCS_SWEEP_DEG / 200) : (0.25 * ETCS_SWEEP_DEG / 100))
          : (ETCS_SWEEP_DEG / (scaleMax || 180))));
    const visOverKmh = (dispLim > 0 && curSpdDeg > curLimDeg) ? ((curSpdDeg - curLimDeg) / degPerKmh) : 0;
    const pzbCurveActive = pzbRestrictKmh > 0 && curPzbDeg != null;
    const pzbMarginKmh = (pzbRestrictKmh > 0 && curLimDeg > 0) ? ((curLimDeg - curSpdDeg) / degPerKmh) : 99;
    const visSup = f.pzbEmergency
      ? "INT"
      : (pzbRestrictKmh > 0 && !inCabSignaling
          ? (visOverKmh > 0.3 ? "INT" : (pzbMarginKmh <= 3.5 ? "OVS" : (brakingCurveActive ? "TSM" : "PZB")))
          : (visOverKmh > 5.0 ? "INT" : (visOverKmh > 1.5 ? "OVS" : (brakingCurveActive ? "TSM" : (inCabSignaling ? "CSM" : "PZB")))));

    if (f.isRetro) {
      const retroNeedle = $("retro-needle-group");
      if (retroNeedle) {
        retroNeedle.setAttribute("transform", `rotate(${curSpdDeg.toFixed(2)} ${RETRO_CX} ${RETRO_CY})`);
      }
      const mfaTip = $("retro-needle-mfa-tip");
      if (mfaTip) {
        mfaTip.classList.toggle("hidden", !(inCabSignaling || f.afbActive));
      }
      const auxBugs = $("retro-aux-bugs");
      if (auxBugs) {
        const auxParts = [];
        const vSollBugDeg = (f.afbActive && curAfbDeg != null)
          ? ((isLzbOrEtcs && dispLim > 0) ? Math.min(curAfbDeg, curLimDeg) : curAfbDeg)
          : ((inCabSignaling && dispLim > 0) ? curLimDeg : null);
        if (vSollBugDeg != null) {
          auxParts.push(
            `<g transform="rotate(${vSollBugDeg.toFixed(2)} ${RETRO_CX} ${RETRO_CY})">` +
            `<polygon points="${RETRO_CX - 3.2},17.0 ${RETRO_CX + 3.2},17.0 ${RETRO_CX + 1.9},24.5 ${RETRO_CX - 1.9},24.5" fill="#ff6a1a" stroke="#7c2d12" stroke-width="0.6" stroke-linejoin="round" />` +
            `<polygon points="${RETRO_CX - 1.9},24.5 ${RETRO_CX + 1.9},24.5 ${RETRO_CX + 0.6},32.5 ${RETRO_CX - 0.6},32.5" fill="#f4f1e8" stroke="#44403c" stroke-width="0.4" stroke-linejoin="round" />` +
            `</g>`
          );
        }
        const auxHtml = auxParts.join("");
        if (auxBugs._lastHtml !== auxHtml) {
          auxBugs._lastHtml = auxHtml;
          auxBugs.innerHTML = auxHtml;
        }
      }
      const spdCardRetro = $("ebula-speed-card");
      if (spdCardRetro) {
        spdCardRetro.classList.toggle("etcs-ovs", visSup === "OVS");
        spdCardRetro.classList.toggle("etcs-int", visSup === "INT");
      }
      return;
    }

    const csgBaseEl = $("etcs-csg-base");
    const csgSpdEl = $("etcs-csg-speed");
    const csgTgtEl = $("etcs-csg-target");
    const csgOverEl = $("etcs-csg-over");
    const hooksEl = $("etcs-csg-hooks");
    if (!csgBaseEl || !csgSpdEl || !csgTgtEl || !csgOverEl || !hooksEl) return;

    const hooks = [];
    const csgTargetColor = visSup === "INT" ? "#bf0002" : (visSup === "OVS" ? "#ea7c00" : "#dfdf00");
    const isZeroTarget = hasLowerTarget && dispTgt === 0;
    const vzBelowSpd = hasLowerTarget && curSpdDeg > curVzDeg + 0.5;
    const vzCol = (isZeroTarget || visSup === "OVS" || visSup === "INT")
      ? "#ef4444"
      : (isLzbOrEtcs
          ? mainBarCol
          : (vzBelowSpd ? (f.isDay ? "#0f172a" : "#f1f5f9") : (f.isDay ? "#64748b" : "#94a3b8")));

    if (inCabSignaling) {
      if (pzbCurveActive) {
        // Active PZB braking curve under GNT: replace muted Vmax band with pale-red band from V-aktuell -> red PZB curve hook!
        csgBaseEl.setAttribute("d", curPzbDeg > curSpdDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, curSpdDeg, curPzbDeg) : "");
        csgBaseEl.setAttribute("stroke", "rgba(239, 68, 68, 0.32)");
      } else {
        csgBaseEl.setAttribute("d", "");
      }

      // Under GNT: excess above lowered V-Ziel turns Yellow immediately; under LZB/ETCS: stays Blue until braking curve starts!
      const highlightExcess = hasLowerTarget && curSpdDeg > curVzDeg + 0.5 && (brakingCurveActive || !isLzbOrEtcs);
      if (highlightExcess || (brakingCurveActive && curLimDeg > curVzDeg + 0.5)) {
        if (curSpdDeg <= curLimDeg + 0.4) {
          const baseEndDeg = Math.min(curSpdDeg, curVzDeg);
          csgSpdEl.setAttribute("d", baseEndDeg > startDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, startDeg, baseEndDeg) : "");
          csgSpdEl.setAttribute("stroke", mainBarCol);
          csgTgtEl.setAttribute("d", curSpdDeg > curVzDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, curVzDeg, curSpdDeg) : "");
          csgTgtEl.setAttribute("stroke", csgTargetColor);
          csgOverEl.setAttribute("d", "");
        } else {
          csgSpdEl.setAttribute("d", curVzDeg > startDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, startDeg, curVzDeg) : "");
          csgSpdEl.setAttribute("stroke", mainBarCol);
          csgTgtEl.setAttribute("d", curLimDeg > curVzDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, curVzDeg, curLimDeg) : "");
          csgTgtEl.setAttribute("stroke", "#dfdf00");
          csgOverEl.setAttribute("d", curSpdDeg > curLimDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, curLimDeg, curSpdDeg) : "");
          csgOverEl.setAttribute("stroke", visSup === "INT" ? "#bf0002" : "#ea7c00");
        }
      } else {
        const capDeg = dispLim > 0 ? Math.min(curSpdDeg, curLimDeg) : curSpdDeg;
        csgSpdEl.setAttribute("d", capDeg > startDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, startDeg, capDeg) : "");
        csgSpdEl.setAttribute("stroke", mainBarCol);
        csgTgtEl.setAttribute("d", "");
        if (dispLim > 0 && curSpdDeg > curLimDeg + 0.5) {
          csgOverEl.setAttribute("d", etcsArcPath(ETCS_CSG_R, curLimDeg, curSpdDeg));
          csgOverEl.setAttribute("stroke", visSup === "INT" ? "#bf0002" : "#ea7c00");
        } else {
          csgOverEl.setAttribute("d", "");
        }
      }

      // Smoothly gliding Vmax / V-Soll thin outer strip + ERA hook (keeping muted LZB blue or yellow on braking curve)
      const limThinCol = (!pzbCurveActive && brakingCurveActive && curSpdDeg <= curLimDeg + 0.4)
        ? (f.isDay ? "#ca8a04" : "#dfdf00")
        : (isLzbOrEtcs ? (f.isDay ? "rgba(2, 132, 199, 0.45)" : "rgba(56, 189, 248, 0.45)") : (f.isDay ? "#94a3b8" : "#64748b"));
      if (!pzbCurveActive && dispLim > 0 && hasLowerTarget && Math.abs(curLimDeg - curVzDeg) > 0.6) {
        if (curLimDeg > curSpdDeg + 0.5) {
          const limStartDeg = Math.max(curSpdDeg, curVzDeg);
          const limThinPath = limStartDeg < curLimDeg - 0.5 ? etcsArcPath(ETCS_CSG_R + 4.25, limStartDeg, curLimDeg) : "";
          if (limThinPath) {
            hooks.push(`<path d="${limThinPath}" fill="none" stroke="${limThinCol}" stroke-width="4.5" stroke-linecap="butt" />`);
          }
        }
        hooks.push(etcsCsgHookPolygon(curLimDeg, limThinCol, 3.6));
      }

      // Smoothly gliding V-Ziel ERA hook + narrow outer strip from V-aktuell -> V-Ziel (retains LZB blue or red on 0 / OVS / INT)
      if (hasLowerTarget || dispLim > 0) {
        if (curVzDeg > curSpdDeg + 0.5) {
          const narrowPath = etcsArcPath(ETCS_CSG_R + 4.25, curSpdDeg, curVzDeg);
          if (narrowPath) {
            hooks.push(`<path d="${narrowPath}" fill="none" stroke="${vzCol}" stroke-width="4.5" stroke-linecap="butt" />`);
          }
        }
        hooks.push(etcsCsgHookPolygon(curVzDeg, vzCol, 3.6));
      }

      // Live Red PZB braking-curve ERA hook under GNT (glides visibly down 160 -> 85 / 45 / 25 with pale-red zone to V-aktuell!)
      if (pzbCurveActive) {
        hooks.push(etcsCsgHookPolygon(curPzbDeg, "#ef4444", 3.6));
      }

      // Smoothly gliding V-aktuell ERA hook (warning colors driven directly by crossing the Vmax hook!)
      if ((f.exactSpd ?? dispSpd) > 0.05) {
        const spdHookCol = (visSup === "INT")
          ? "#ef4444"
          : (visSup === "OVS")
            ? "#ea7c00"
            : (highlightExcess ? "#dfdf00" : mainBarCol);
        hooks.push(etcsCsgHookPolygon(curSpdDeg, spdHookCol, 4.0));
      }
    } else {
      // Pure PZB / Indusi mode:
      // - No active restriction: hide pale-red band and show crisp Red ERA hook at active ceiling (or target hook if vigilance timer is active)!
      // - During active PZB/Indusi monitoring: pale-red band from V-aktuell -> Red curve hook + V-Ziel!
      const pzbAt160 = !(pzbRestrictKmh > 0);
      const pzbHasTarget = hasLowerTarget;
      const pzbExcess = pzbHasTarget && curSpdDeg > curVzDeg + 0.5;
      csgBaseEl.setAttribute("d", (!pzbAt160 && curLimDeg > curSpdDeg + 0.4) ? etcsArcPath(ETCS_CSG_R, curSpdDeg, curLimDeg) : "");
      csgBaseEl.setAttribute("stroke", "rgba(239, 68, 68, 0.32)");
      const pzbMainCol = f.isDay ? "#0f172a" : "#f1f5f9";
      if (pzbExcess) {
        const capDeg = dispLim > 0 ? Math.min(curSpdDeg, curLimDeg) : curSpdDeg;
        const baseEndDeg = Math.min(capDeg, curVzDeg);
        csgSpdEl.setAttribute("d", baseEndDeg > startDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, startDeg, baseEndDeg) : "");
        csgSpdEl.setAttribute("stroke", pzbMainCol);
        csgTgtEl.setAttribute("d", capDeg > curVzDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, curVzDeg, capDeg) : "");
        csgTgtEl.setAttribute("stroke", csgTargetColor);
      } else {
        const capDeg = dispLim > 0 ? Math.min(curSpdDeg, curLimDeg) : curSpdDeg;
        csgSpdEl.setAttribute("d", capDeg > startDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, startDeg, capDeg) : "");
        csgSpdEl.setAttribute("stroke", pzbMainCol);
        csgTgtEl.setAttribute("d", "");
      }
      if (dispLim > 0 && curSpdDeg > curLimDeg + 0.5) {
        csgOverEl.setAttribute("d", etcsArcPath(ETCS_CSG_R, curLimDeg, curSpdDeg));
        csgOverEl.setAttribute("stroke", visSup === "INT" ? "#bf0002" : "#ea7c00");
      } else {
        csgOverEl.setAttribute("d", "");
      }
      if (dispLim > 0) {
        hooks.push(etcsCsgHookPolygon(curLimDeg, "#ef4444", 3.6));
      }
      if (pzbHasTarget) {
        if (curVzDeg > curSpdDeg + 0.5) {
          const narrowPath = etcsArcPath(ETCS_CSG_R + 4.25, curSpdDeg, curVzDeg);
          if (narrowPath) {
            hooks.push(`<path d="${narrowPath}" fill="none" stroke="${vzCol}" stroke-width="4.5" stroke-linecap="butt" />`);
          }
        }
        hooks.push(etcsCsgHookPolygon(curVzDeg, vzCol, 3.6));
      }
      if ((f.exactSpd ?? dispSpd) > 0.05) {
        const pzbSpdCol = (visSup === "INT")
          ? "#ef4444"
          : (visSup === "OVS")
            ? "#ea7c00"
            : (pzbExcess ? "#dfdf00" : pzbMainCol);
        hooks.push(etcsCsgHookPolygon(curSpdDeg, pzbSpdCol, 4.0));
      }
    }

    // Keep classic-needle-layer hidden & empty on ERA-CSG (already cleared at top, keep safe here)
    const nextHooksHtml = hooks.join("");
    if (hooksEl._lastHtml !== nextHooksHtml) {
      hooksEl._lastHtml = nextHooksHtml;
      hooksEl.innerHTML = nextHooksHtml;
    }

    // Smoothly glide the outer AFB triangle (solid cyan) and AFB-Vorwahl triangle (hollow cyan, e.g. BR 193 Vectron / LZB cap) at 60 FPS!
    const afbPreBug = $("etcs-afb-pre-bug");
    if (afbPreBug) {
      if (f.afbActive && f.hasAfbPre && curAfbPreDeg != null) {
        afbPreBug.classList.remove("hidden");
        afbPreBug.setAttribute("transform", `rotate(${curAfbPreDeg.toFixed(1)} ${ETCS_CX} ${ETCS_CY})`);
      } else {
        afbPreBug.classList.add("hidden");
      }
    }
    const afbBug = $("etcs-afb-bug");
    if (afbBug) {
      if (f.afbActive && curAfbDeg != null) {
        const coupledAfbDeg = (isLzbOrEtcs && dispLim > 0) ? Math.min(curAfbDeg, curLimDeg) : curAfbDeg;
        afbBug.classList.remove("hidden");
        afbBug.setAttribute("transform", `rotate(${coupledAfbDeg.toFixed(1)} ${ETCS_CX} ${ETCS_CY})`);
      } else {
        afbBug.classList.add("hidden");
      }
    }

    // Keep speed card & bottom V-Ziel warning highlight synced to the exact Vmax hook crossing!
    const spdCard = $("ebula-speed-card");
    if (spdCard) {
      spdCard.classList.toggle("etcs-ovs", visSup === "OVS");
      spdCard.classList.toggle("etcs-int", visSup === "INT");
    }
    const bottomVzielEl = $("etcs-bottom-vziel");
    if (bottomVzielEl && !bottomVzielEl.classList.contains("hidden")) {
      bottomVzielEl.classList.toggle("is-ovs", visSup === "OVS");
      bottomVzielEl.classList.toggle("is-int", visSup === "INT");
    }
  }

  function stepCsgAnim(ts) {
    csgAnim.rafId = 0;
    const f = csgAnim.frame;
    if (!f) return;
    const dt = csgAnim.lastTs ? Math.min(0.05, Math.max(0.008, (ts - csgAnim.lastTs) / 1000)) : 0.016;
    csgAnim.lastTs = ts;

    const vzDiff = f.targetVzDeg - csgAnim.vzDeg;
    const limDiff = f.targetLimDeg - csgAnim.limDeg;
    const spdDiff = f.targetSpdDeg - csgAnim.spdDeg;
    const pzbDiff = (f.targetPzbDeg != null && csgAnim.pzbDeg != null) ? (f.targetPzbDeg - csgAnim.pzbDeg) : 0;
    const afbDiff = (f.targetAfbDeg != null && csgAnim.afbDeg != null) ? (f.targetAfbDeg - csgAnim.afbDeg) : 0;
    const afbPreDiff = (f.targetAfbPreDeg != null && csgAnim.afbPreDeg != null) ? (f.targetAfbPreDeg - csgAnim.afbPreDeg) : 0;
    const vzAlpha = 1 - Math.exp(-8.0 * dt);
    const spdAlpha = 1 - Math.exp(-14.0 * dt);

    csgAnim.vzDeg = Math.abs(vzDiff) <= 0.12 ? f.targetVzDeg : csgAnim.vzDeg + vzDiff * vzAlpha;
    csgAnim.limDeg = Math.abs(limDiff) <= 0.12 ? f.targetLimDeg : csgAnim.limDeg + limDiff * vzAlpha;
    csgAnim.spdDeg = Math.abs(spdDiff) <= 0.04 ? f.targetSpdDeg : csgAnim.spdDeg + spdDiff * spdAlpha;
    if (f.targetPzbDeg != null) {
      csgAnim.pzbDeg = (csgAnim.pzbDeg == null || Math.abs(pzbDiff) <= 0.12) ? f.targetPzbDeg : csgAnim.pzbDeg + pzbDiff * spdAlpha;
    } else {
      csgAnim.pzbDeg = null;
    }
    if (f.targetAfbDeg != null) {
      csgAnim.afbDeg = (csgAnim.afbDeg == null || Math.abs(afbDiff) <= 0.12) ? f.targetAfbDeg : csgAnim.afbDeg + afbDiff * vzAlpha;
    } else {
      csgAnim.afbDeg = null;
    }
    if (f.targetAfbPreDeg != null) {
      csgAnim.afbPreDeg = (csgAnim.afbPreDeg == null || Math.abs(afbPreDiff) <= 0.12) ? f.targetAfbPreDeg : csgAnim.afbPreDeg + afbPreDiff * spdAlpha;
    } else {
      csgAnim.afbPreDeg = null;
    }

    // 60 FPS smooth dead-reckoning countdown for Target Distance (eliminates 450ms jumps & skipped digits!)
    let distActive = false;
    if (f.inCabSignaling && f.hasDistTarget && f.targetDistM != null && f.targetDistM >= 0) {
      const ageSec = Math.min(1.5, Math.max(0, (ts - f.distUpdatedAt) / 1000));
      const predictedDist = Math.max(0, f.targetDistM - f.spdMs * ageSec);
      if (csgAnim.distM == null || Math.abs(predictedDist - csgAnim.distM) > 180 || predictedDist > csgAnim.distM + 35) {
        csgAnim.distM = predictedDist;
      } else {
        const stepped = Math.max(0, csgAnim.distM - f.spdMs * dt);
        const corrAlpha = 1 - Math.exp(-6.0 * dt);
        const blended = stepped + (predictedDist - stepped) * corrAlpha;
        // Monotonic countdown while moving toward the same target (never jitter upwards)
        csgAnim.distM = f.spdMs > 0.3 ? Math.min(csgAnim.distM, Math.max(0, blended)) : Math.max(0, blended);
      }
      drawDistDisplay(csgAnim.distM, f);
      distActive = (f.spdMs > 0.25 && csgAnim.distM > 0.5) || Math.abs(predictedDist - csgAnim.distM) > 0.5;
    } else {
      csgAnim.distM = null;
    }

    drawCsgRing(csgAnim.spdDeg, csgAnim.vzDeg, csgAnim.limDeg, csgAnim.pzbDeg, csgAnim.afbDeg, csgAnim.afbPreDeg, f);

    const pzbMoving = f.targetPzbDeg != null && csgAnim.pzbDeg != null && Math.abs(f.targetPzbDeg - csgAnim.pzbDeg) > 0.12;
    const afbMoving = f.targetAfbDeg != null && csgAnim.afbDeg != null && Math.abs(f.targetAfbDeg - csgAnim.afbDeg) > 0.12;
    const afbPreMoving = f.targetAfbPreDeg != null && csgAnim.afbPreDeg != null && Math.abs(f.targetAfbPreDeg - csgAnim.afbPreDeg) > 0.12;
    if (Math.abs(f.targetVzDeg - csgAnim.vzDeg) > 0.12 || Math.abs(f.targetLimDeg - csgAnim.limDeg) > 0.12 || Math.abs(f.targetSpdDeg - csgAnim.spdDeg) > 0.04 || pzbMoving || afbMoving || afbPreMoving || distActive) {
      csgAnim.rafId = requestAnimationFrame(stepCsgAnim);
    } else {
      csgAnim.lastTs = 0;
    }
  }

  const SEVEN_SEG_MAP = {
    "0": [1, 1, 1, 1, 1, 1, 0],
    "1": [0, 1, 1, 0, 0, 0, 0],
    "2": [1, 1, 0, 1, 1, 0, 1],
    "3": [1, 1, 1, 1, 0, 0, 1],
    "4": [0, 1, 1, 0, 0, 1, 1],
    "5": [1, 0, 1, 1, 0, 1, 1],
    "6": [1, 0, 1, 1, 1, 1, 1],
    "7": [1, 1, 1, 0, 0, 0, 0],
    "8": [1, 1, 1, 1, 1, 1, 1],
    "9": [1, 1, 1, 1, 0, 1, 1],
    "-": [0, 0, 0, 0, 0, 0, 1],
    " ": [0, 0, 0, 0, 0, 0, 0],
  };

  function sevenSegDigitPolys(x, y, w, h, t, bevel) {
    const t2 = t * 0.5;
    const h2 = h * 0.5;
    const g = bevel;
    const p = (pts) => pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
    return [
      p([[x + t2 + g, y + t2], [x + t + g, y], [x + w - t - g, y], [x + w - t2 - g, y + t2], [x + w - t - g, y + t], [x + t + g, y + t]]),
      p([[x + w - t2, y + t2 + g], [x + w, y + t + g], [x + w, y + h2 - t2 - g], [x + w - t2, y + h2 - g], [x + w - t, y + h2 - t2 - g], [x + w - t, y + t + g]]),
      p([[x + w - t2, y + h2 + g], [x + w, y + h2 + t2 + g], [x + w, y + h - t - g], [x + w - t2, y + h - t2 - g], [x + w - t, y + h - t - g], [x + w - t, y + h2 + t2 + g]]),
      p([[x + t2 + g, y + h - t2], [x + t + g, y + h - t], [x + w - t - g, y + h - t], [x + w - t2 - g, y + h - t2], [x + w - t - g, y + h], [x + t + g, y + h]]),
      p([[x + t2, y + h2 + g], [x + t, y + h2 + t2 + g], [x + t, y + h - t - g], [x + t2, y + h - t2 - g], [x, y + h - t - g], [x, y + h2 + t2 + g]]),
      p([[x + t2, y + t2 + g], [x + t, y + t + g], [x + t, y + h2 - t2 - g], [x + t2, y + h2 - g], [x, y + h2 - t2 - g], [x, y + t + g]]),
      p([[x + t2 + g, y + h2], [x + t + g, y + h2 - t2], [x + w - t - g, y + h2 - t2], [x + w - t2 - g, y + h2], [x + w - t - g, y + h2 + t2], [x + t + g, y + h2 + t2]]),
    ];
  }

  function renderSevenSegDisplay(el, rawText, numDigits, opts) {
    if (!el) return;
    const str = String(rawText).slice(-numDigits).padStart(numDigits, " ");
    const litCol = opts.litColor || "#dfdf00";
    const offCol = opts.offColor || "#102238";
    const bgCol = opts.bgColor || "#020b16";
    const bdCol = opts.borderColor || "#16304f";
    const skewX = Number(opts.skewX || 0);
    const key = `${str}|${litCol}|${offCol}|${bgCol}|${bdCol}|${skewX}`;
    if (el._segKey === key) return;
    el._segKey = key;

    const { cx, y, cellW, cellH, gap, padX, padY, thick, bevel, rx } = opts;
    const totalW = numDigits * cellW + (numDigits - 1) * gap;
    const startX = cx - totalW * 0.5;
    const parts = [];
    for (let i = 0; i < numDigits; i++) {
      const cellX = startX + i * (cellW + gap);
      parts.push(`<rect x="${cellX.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW}" height="${cellH}" rx="${rx || 2}" fill="${bgCol}" stroke="${bdCol}" stroke-width="0.8" />`);
      const mask = SEVEN_SEG_MAP[str[i]] || SEVEN_SEG_MAP[" "];
      const polys = sevenSegDigitPolys(cellX + padX, y + padY, cellW - padX * 2, cellH - padY * 2, thick, bevel);
      if (skewX) {
        const dCx = (cellX + cellW * 0.5).toFixed(1);
        const dCy = (y + cellH * 0.5).toFixed(1);
        parts.push(`<g transform="translate(${dCx} ${dCy}) skewX(${skewX}) translate(-${dCx} -${dCy})">`);
      }
      for (let s = 0; s < 7; s++) {
        parts.push(`<polygon points="${polys[s]}" fill="${mask[s] ? litCol : offCol}" />`);
      }
      if (skewX) parts.push("</g>");
    }
    el.innerHTML = parts.join("");
  }

  function renderEtcsDmi(tsw, spdKmh, curLimitKmh, targetKmh, targetDistM, useMph) {
    // Determine active train protection system (PZB / Indusi I60 / I60R vs GNT vs LZB vs ETCS):
    // When the locomotive exposes a live LZB cab computer (tsw.lzbHasLiveState, e.g. BR 411, ICE 3, BR 101),
    // switch PZB <-> LZB <-> GNT 100% from the real cab computer instead of guessing from timetable Vmax!
    const pzbVariant = String(tsw.pzbVariant || "").trim().toUpperCase();
    const isIndusiI60 = (pzbVariant === "I60") || (!pzbVariant && Boolean(tsw.indusiActive));
    const isIndusiI60R = (pzbVariant === "I60R");
    const isIndusi = isIndusiI60 || isIndusiI60R;

    const mfdPref = state.game.tsw.mfdSupMode || "auto";
    let activeSys = "PZB";
    if (mfdPref === "etcs") activeSys = "ETCS";
    else if (mfdPref === "lzb") activeSys = "LZB";
    else if (mfdPref === "gnt") activeSys = "GNT";
    else if (mfdPref === "pzb") activeSys = "PZB";
    else {
      if (tsw.etcsActive) activeSys = "ETCS";
      else if (tsw.lzbHasLiveState) {
        if (tsw.lzbActive) activeSys = "LZB";
        else if (tsw.gntActive || (tsw.gntEnabled && tsw.neitecActive)) activeSys = "GNT";
        else activeSys = "PZB";
      } else {
        if (tsw.lzbActive || (!isIndusiI60 && (curLimitKmh > 165 || spdKmh > 162))) activeSys = "LZB";
        else if (tsw.gntActive || tsw.neitecActive) activeSys = "GNT";
        else activeSys = "PZB";
      }
    }
    const sysDisplay = activeSys === "PZB"
      ? (isIndusiI60 ? "INDUSI I60" : (isIndusiI60R ? "INDUSI I60R" : "PZB"))
      : activeSys;
    const sysShort = isIndusiI60 ? "I60" : (isIndusiI60R ? "I60R" : "PZB");
    const inCabSignaling = activeSys === "LZB" || activeSys === "ETCS" || activeSys === "GNT";

    // Prefer real in-cab LZB computer V-Soll, V-Ziel (including 0 km/h for Hp0!), and Zielentfernung when active!
    let effLimitKmh = curLimitKmh;
    let effTargetKmh = targetKmh;
    let effTargetDistM = targetDistM;
    let lzbLiveTarget = false;
    let pzbRestrictKmh = 0;
    const pzbProgMode = Number(tsw.pzbProgramMode || 3);
    const rawIndusi1000 = Number(tsw.indusi1000SpeedKmh || 0);
    const rawIndusi500 = Number(tsw.indusi500SpeedKmh || 0);
    const indusi1000Kmh = rawIndusi1000 > 0
      ? Math.round(rawIndusi1000)
      : (isIndusiI60 ? (pzbProgMode === 1 ? 60 : (pzbProgMode === 2 ? 75 : 95)) : (pzbProgMode === 1 ? 55 : (pzbProgMode === 2 ? 70 : 85)));
    const indusi500Kmh = rawIndusi500 > 0
      ? Math.round(rawIndusi500)
      : (isIndusiI60 ? (pzbProgMode === 1 ? 40 : (pzbProgMode === 2 ? 50 : 65)) : (pzbProgMode === 1 ? 25 : (pzbProgMode === 2 ? 35 : 45)));

    // Authentic DB/ÖBB PZB 90 / I60R Zugart Vmax WITHOUT +5 km/h tolerance: O (85) = 160, M (70) = 120, U (55) = 100 km/h
    // Cap ceiling by train-vmax.json / locomotive / freight Vmax whenever lower (e.g. BR 430 = 140, BR 143 = 120, Freight = 100)!
    const rawPzbCeilingKmh = pzbProgMode === 1 ? 100 : (pzbProgMode === 2 ? 120 : 160);
    const trainVmaxInfo = fn.resolveTrainVmax(tsw);
    const trainVmaxKmh = trainVmaxInfo.vmax;
    const pzbCeilingKmh = (trainVmaxKmh >= 30 && trainVmaxKmh < rawPzbCeilingKmh)
      ? Math.round(trainVmaxKmh)
      : rawPzbCeilingKmh;

    const hasPzbStateEp = Boolean(tsw.boundEndpoints && (tsw.boundEndpoints.pzb || tsw.boundEndpoints.indusi || tsw.boundEndpoints.pzbEnabled));
    const isIndusiVig = Boolean(tsw.indusiYellowFlashing || tsw.indusiVigilanceTimer);
    const isIndusi1000 = Boolean(tsw.indusiYellowLight || tsw.pzb1000Hz || isIndusiVig);
    const isIndusi500 = Boolean(tsw.pzb500Hz);
    const anyIndusiLamp = Boolean(
      tsw.indusiBlueLight || isIndusi1000 || isIndusiVig || isIndusi500 || tsw.pzbBefehl40 || tsw.pzbEmergency
    );
    const pzbOrIndusiActive = Boolean(tsw.pzbActive || tsw.indusiActive || anyIndusiLamp);
    const pzbKnownOff = Boolean(!tsw.isDemo && (hasPzbStateEp || isIndusi) && !pzbOrIndusiActive);
    const isPzbReverse = Boolean(!tsw.isDemo && !pzbKnownOff && Number(tsw.reverser || 0) < 0 && (activeSys === "PZB" || activeSys === "GNT"));
    const pzbHasActiveCurve = !pzbKnownOff && !isPzbReverse && (
      isIndusi1000 || isIndusi500 || Boolean(tsw.pzbBefehl40) || (!isIndusiI60 && Boolean(tsw.pzbRestricted))
    );
    let i60ForcedTargetKmh = -1;
    if (activeSys === "LZB" && tsw.lzbHasLiveState && tsw.lzbActive) {
      if (Number(tsw.lzbMaxSpeedKmh || 0) > 0) effLimitKmh = Number(tsw.lzbMaxSpeedKmh);
      // Also cap LZB V-Soll when train-vmax.json explicitly overrides or detects a freight train (e.g. Taurus DGS = 100 instead of 230!)
      if (trainVmaxKmh >= 30 && (trainVmaxInfo.fromOverride || trainVmaxInfo.fromFreight) && effLimitKmh > trainVmaxKmh) {
        effLimitKmh = Math.round(trainVmaxKmh);
      }
      const rawLzbDist = Number(tsw.lzbTargetDistM ?? -1);
      const rawLzbSpd = Number(tsw.lzbTargetSpeedKmh ?? -1);
      const derivedLzbTarget = rawLzbDist > 5 && rawLzbDist <= 9850 && rawLzbSpd >= 0 && effLimitKmh > 0 && rawLzbSpd < effLimitKmh - 1.5;
      if ((tsw.lzbTargetActive || tsw.lzbShowDistBar || derivedLzbTarget) && rawLzbDist >= 0 && rawLzbSpd >= 0) {
        effTargetKmh = rawLzbSpd;
        effTargetDistM = rawLzbDist;
        lzbLiveTarget = true;
      }
    } else if (activeSys === "GNT") {
      if (tsw.gntActive && Number(tsw.gntPermittedSpeedKmh || 0) > 0) {
        effLimitKmh = Math.max(effLimitKmh, Number(tsw.gntPermittedSpeedKmh));
      }
      // GNT runs on top of PZB -> any active PZB 1000Hz/500Hz/Wechselblinken restriction (85/70/55/45/35/25) also applies under GNT!
      const pzbMon = pzbKnownOff ? 0 : Number(tsw.pzbMonitoringSpeedKmh || 0);
      if (!pzbKnownOff && pzbMon > 0 && (pzbMon < rawPzbCeilingKmh - 2 || pzbHasActiveCurve)) {
        pzbRestrictKmh = Math.min(pzbCeilingKmh, pzbMon);
        effLimitKmh = effLimitKmh > 0 ? Math.min(effLimitKmh, pzbRestrictKmh) : pzbRestrictKmh;
      }
    } else if (activeSys === "PZB") {
      // Pure PZB / Indusi supervision:
      // - When genuinely switched OFF in cab (pzbKnownOff), suppress ALL curves/hooks/alarms.
      // - When reverser is in Reverse (R), enforce 40 km/h supervision.
      if (pzbKnownOff) {
        pzbRestrictKmh = 0;
        effLimitKmh = 0;
      } else if (isPzbReverse) {
        pzbRestrictKmh = 0;
        effLimitKmh = 40;
      } else if (isIndusiI60) {
        const pzbMon = Number(tsw.pzbMonitoringSpeedKmh || 0);
        if (tsw.pzbBefehl40) {
          pzbRestrictKmh = 40;
          effLimitKmh = 40;
          i60ForcedTargetKmh = 40;
        } else if (isIndusi500) {
          pzbRestrictKmh = (pzbMon > 0 && pzbMon < indusi500Kmh) ? Math.round(pzbMon) : indusi500Kmh;
          effLimitKmh = pzbRestrictKmh;
          i60ForcedTargetKmh = indusi500Kmh;
        } else if (isIndusi1000) {
          i60ForcedTargetKmh = indusi1000Kmh;
          if (isIndusiVig) {
            // Vigilance / 20-34s countdown running: keep red ceiling hook at pzbCeilingKmh while V-Ziel guides down to 95/75/60
            pzbRestrictKmh = 0;
            effLimitKmh = pzbCeilingKmh;
          } else if (pzbMon > 0 && pzbMon < rawPzbCeilingKmh - 2) {
            pzbRestrictKmh = Math.min(pzbCeilingKmh, Math.round(pzbMon));
            effLimitKmh = pzbRestrictKmh;
          } else {
            pzbRestrictKmh = Math.min(pzbCeilingKmh, indusi1000Kmh);
            effLimitKmh = pzbRestrictKmh;
          }
        } else {
          pzbRestrictKmh = 0;
          effLimitKmh = pzbCeilingKmh;
        }
      } else {
        const pzbMon = Number(tsw.pzbMonitoringSpeedKmh || 0);
        if (tsw.pzbBefehl40) {
          pzbRestrictKmh = 40;
          effLimitKmh = 40;
          i60ForcedTargetKmh = 40;
        } else if (pzbMon > 0 && (pzbMon < rawPzbCeilingKmh - 2 || pzbHasActiveCurve)) {
          pzbRestrictKmh = Math.min(pzbCeilingKmh, pzbMon);
          effLimitKmh = pzbRestrictKmh;
        } else if (isIndusiI60R && isIndusi500) {
          pzbRestrictKmh = indusi500Kmh;
          effLimitKmh = pzbRestrictKmh;
          i60ForcedTargetKmh = indusi500Kmh;
        } else if (isIndusiI60R && isIndusi1000) {
          i60ForcedTargetKmh = indusi1000Kmh;
          if (isIndusiVig) {
            pzbRestrictKmh = 0;
            effLimitKmh = pzbCeilingKmh;
          } else {
            pzbRestrictKmh = indusi1000Kmh;
            effLimitKmh = pzbRestrictKmh;
          }
        } else {
          effLimitKmh = pzbCeilingKmh;
        }
      }
    }

    const rawBridgePzbTarget = Number(tsw.pzbTargetSpeedKmh ?? -1);
    const pzbTargetKmh = i60ForcedTargetKmh > 0
      ? i60ForcedTargetKmh
      : ((pzbRestrictKmh > 0 && rawBridgePzbTarget > 0) ? Math.round(rawBridgePzbTarget) : -1);
    const pzbInfLbl = String(tsw.pzbInfluenceLabel || "").trim();

    // Speed-adapted realistic LZB/ETCS/GNT preview distance (when using route/DriverAid targets)
    const previewDistM = spdKmh <= 160
      ? Math.round(800 + Math.max(0, spdKmh - 60) * 12)
      : Math.round(2000 + 7900 * Math.pow(Math.min(1, (spdKmh - 160) / 140), 1.35));

    // Distance-based target (LZB / ETCS / GNT track speed drop)
    const hasDistTarget = inCabSignaling
      && effTargetDistM >= 0
      && (lzbLiveTarget || effTargetDistM <= previewDistM)
      && effLimitKmh > 0
      && effTargetKmh >= 0
      && effTargetKmh < effLimitKmh;

    // Also use active PZB 90 braking-curve target (85/70/55/45/35/25) as V-Ziel under BOTH pure PZB and GNT!
    let pzbTargetActive = false;
    if (pzbTargetKmh > 0 && (activeSys === "PZB" || activeSys === "GNT")) {
      if (!hasDistTarget || pzbTargetKmh < effTargetKmh) {
        effTargetKmh = pzbTargetKmh;
        pzbTargetActive = true;
      }
    }
    const hasLowerTarget = hasDistTarget || pzbTargetActive;

    const exactSpd = spdKmh > 0 ? (useMph ? spdKmh * 0.621371 : spdKmh) : 0;
    const dispSpd = fn.convertSpeed(spdKmh, useMph);
    const dispLim = effLimitKmh > 0 ? fn.convertSpeed(effLimitKmh, useMph) : 0;
    const dispTgt = effTargetKmh >= 0 ? fn.convertSpeed(effTargetKmh, useMph) : -1;

    const isLzbOrEtcs = activeSys === "LZB" || activeSys === "ETCS";
    const afbLeverKmh = tsw.afbActive ? Math.max(0, Number(tsw.afbTargetKmh || 0)) : -1;
    // Under LZB/ETCS, LZB automatically regulates AFB down along its braking curve (V-Soll)!
    const afbSpdKmh = afbLeverKmh >= 0
      ? ((isLzbOrEtcs && effLimitKmh > 0) ? Math.min(afbLeverKmh, effLimitKmh) : afbLeverKmh)
      : -1;
    // Separate AFB-Vorwahl (e.g. BR 193 Vectron AFB_Speed_F lever, or lever > LZB-capped AFB)
    const rawPreKmh = Number(tsw.afbPreselectKmh ?? -1);
    let afbPreKmh = -1;
    if (tsw.afbActive) {
      if (rawPreKmh >= 0) afbPreKmh = rawPreKmh;
      else if (afbLeverKmh >= 0 && afbSpdKmh >= 0 && afbLeverKmh - afbSpdKmh >= 2) afbPreKmh = afbLeverKmh;
    }
    const dispAfb = afbSpdKmh >= 0 ? fn.convertSpeed(afbSpdKmh, useMph) : -1;
    const dispAfbPre = afbPreKmh >= 0 ? fn.convertSpeed(afbPreKmh, useMph) : -1;
    const hasAfbPre = Boolean(tsw.afbActive && dispAfb >= 0 && dispAfbPre >= 0 && Math.abs(dispAfbPre - dispAfb) >= 2);

    const isRetro = Boolean(state.config.ebulaRetroMode);
    const spdCard = $("ebula-speed-card");
    if (spdCard) spdCard.classList.toggle("is-retro", isRetro);
    const retroLayer = $("retro-deuta-layer");
    if (retroLayer) {
      retroLayer.classList.toggle("hidden", !isRetro);
      retroLayer.setAttribute("transform", isRetro ? "translate(40 0)" : "");
    }
    const areaAEl = $("etcs-area-a");
    if (areaAEl) areaAEl.classList.remove("hidden");
    const areaBEl = document.querySelector("#etcs-dmi-svg .etcs-area-b");
    if (areaBEl) areaBEl.classList.toggle("hidden", isRetro);

    // Dedicated ERA / DB MFD Speedometer Scales — strictly locomotive-class driven (NEVER Vmax-guessed!):
    // - Pointer style is ALWAYS the ERA CSG outer ring + L-hooks across all tachos;
    //   useEraTacho only selects dual-slope ERA scale ticks (300/400) vs. linear scale ticks (120/140/180/240/300).
    const useEraTacho = (activeSys === "ETCS") || Boolean(trainVmaxInfo.eraTacho);
    const peakNeed = Math.max(dispSpd, dispLim, dispAfb > 0 ? dispAfb : 0, hasAfbPre ? dispAfbPre : 0, (inCabSignaling && dispTgt > 0) ? dispTgt : 0);
    const dispTrainVmax = (trainVmaxKmh >= 30) ? fn.convertSpeed(trainVmaxKmh, useMph) : 0;
    const retroPeak = Math.max(peakNeed, dispTrainVmax);
    const retroScaleMax = useMph
      ? (retroPeak > 184 ? 220 : (retroPeak > 152 ? 200 : (retroPeak > 112 ? 160 : 120)))
      : (retroPeak > 295 ? 350 : (retroPeak > 245 ? 300 : (retroPeak > 178 ? 250 : 180)));
    let scaleMax;
    if (useMph) {
      if (lastEtcsScaleMax === 250 ? (peakNeed > 160) : (peakNeed > 168)) {
        scaleMax = 250;
      } else if (lastEtcsScaleMax === 180 ? (peakNeed > 120) : (peakNeed > 125)) {
        scaleMax = 180;
      } else if (lastEtcsScaleMax === 140 ? (peakNeed > 80) : (peakNeed > 85)) {
        scaleMax = 140;
      } else {
        scaleMax = 100;
      }
    } else if (useEraTacho) {
      const classDial = Number(trainVmaxInfo.eraDialMax || 0);
      if (classDial === 400 || (classDial <= 0 && peakNeed > 285)) {
        scaleMax = 400;
      } else if (classDial === 300 || peakNeed > 180) {
        scaleMax = peakNeed > 290 ? 400 : 300;
      } else if (classDial === 180) {
        scaleMax = peakNeed > 175 ? 300 : 180;
      } else if (activeSys === "PZB" && (pzbProgMode === 1 || (effLimitKmh > 0 ? effLimitKmh <= 105 : pzbCeilingKmh <= 105)) && peakNeed <= 115) {
        scaleMax = 120;
      } else if (activeSys === "PZB" && (pzbProgMode === 2 || (effLimitKmh > 0 ? effLimitKmh <= 125 : pzbCeilingKmh <= 125)) && peakNeed <= 135) {
        scaleMax = 140;
      } else {
        scaleMax = 180;
      }
    } else {
      // Classic DB MFA / Analog Needle Scales (linear 120 / 140 / 180 / 240 / 300)
      if (peakNeed > 235) {
        scaleMax = 300;
      } else if (peakNeed > 178) {
        scaleMax = 240;
      } else if (activeSys === "PZB" && (pzbProgMode === 1 || (effLimitKmh > 0 ? effLimitKmh <= 105 : pzbCeilingKmh <= 105)) && peakNeed <= 115) {
        scaleMax = 120;
      } else if (activeSys === "PZB" && (pzbProgMode === 2 || (effLimitKmh > 0 ? effLimitKmh <= 125 : pzbCeilingKmh <= 125)) && peakNeed <= 135) {
        scaleMax = 140;
      } else {
        scaleMax = 180;
      }
    }
    const activeScaleMax = isRetro ? retroScaleMax : scaleMax;
    if (isRetro) {
      ensureRetroScale(retroScaleMax, useMph);
    } else {
      ensureEtcsScale(scaleMax, useEraTacho);
    }
    const isLzbBar = activeSys === "LZB" || activeSys === "PZB";
    ensureDistBarScale(isLzbBar);

    // Keep Area A distance bar always visible (dimmed & empty under pure PZB, no "PZB" cover!)
    const areaAContent = $("etcs-area-a-content");
    if (areaAContent) {
      areaAContent.classList.remove("hidden");
      areaAContent.setAttribute("opacity", inCabSignaling ? "1" : (isRetro ? "0.82" : "0.42"));
    }

    // Track real live LZB braking-curve descent (LZB_GetMaxPermissibleSpeed gliding down -> regulates AFB down too!)
    const nowPerf = performance.now();
    if (activeSys === "LZB" && tsw.lzbHasLiveState && hasDistTarget && effLimitKmh > 0) {
      if (csgAnim.lzbLastLimKmh != null && effLimitKmh < csgAnim.lzbLastLimKmh - 0.5 && effLimitKmh > effTargetKmh) {
        csgAnim.lzbDropTs = nowPerf;
      } else if (csgAnim.lzbLastLimKmh != null && effLimitKmh > csgAnim.lzbLastLimKmh + 1.5) {
        csgAnim.lzbDropTs = 0;
      }
      csgAnim.lzbLastLimKmh = effLimitKmh;
    } else {
      csgAnim.lzbLastLimKmh = effLimitKmh > 0 ? effLimitKmh : null;
      csgAnim.lzbDropTs = 0;
    }
    const lzbLiveDescent = csgAnim.lzbDropTs > 0 && (nowPerf - csgAnim.lzbDropTs) < 6500 && hasDistTarget && effLimitKmh > effTargetKmh;

    let decel = 0;
    if (hasDistTarget && spdKmh > effTargetKmh + 2 && effTargetDistM > 0) {
      const vNow = spdKmh / 3.6;
      const vTgt = effTargetKmh / 3.6;
      decel = (vNow * vNow - vTgt * vTgt) / (2 * Math.max(15, effTargetDistM - 40));
    }

    const overLimit = (effLimitKmh > 0) ? (spdKmh - effLimitKmh) : 0;
    const lzbOs = (activeSys === "LZB" && tsw.lzbHasLiveState) ? Number(tsw.lzbOverspeedState || 0) : 0;
    const lzbEnde = (activeSys === "LZB" && tsw.lzbHasLiveState) && Number(tsw.lzbEndeState || 0) > 0;
    const hasLzbGEndpoint = Boolean(tsw.lzbHasOverspeedEp || (tsw.boundEndpoints && tsw.boundEndpoints.lzbOverspeed));
    // Strict LZB "G"-Melder & braking curve sync: when live LZB exposes the G/BrakeDemand lamp, show G/Bremskurve ONLY when G is actually lit!
    const lzbGActive = (activeSys === "LZB" && tsw.lzbHasLiveState)
      ? (hasLzbGEndpoint ? (lzbOs >= 1) : (lzbOs >= 1 || lzbLiveDescent))
      : false;
    const brakingCurveActive = (activeSys === "LZB" && tsw.lzbHasLiveState)
      ? lzbGActive
      : ((hasDistTarget && (decel >= 0.25 || lzbOs >= 1 || (activeSys === "GNT" && Boolean(tsw.gntOnBrakeCurve))))
          || (pzbTargetActive && spdKmh > pzbTargetKmh + 1));
    let sup = inCabSignaling ? "CSM" : "PZB";
    const unitShort = useMph ? "mph" : "km/h";
    const rawCleanInfLbl = pzbInfLbl.replace(/\s*\((?:I60R?|PZB)\)\s*$/i, "").trim();
    const effInfLbl = isIndusiVig
      ? H.t("tsw.dmi.indusi1000Watch")
      : (rawCleanInfLbl || (isIndusi1000 ? "1000 Hz" : (isIndusi500 ? "500 Hz" : "")));
    const pzbDesc = effInfLbl ? `${sysShort} ${effInfLbl}` : sysShort;
    const zugartName = pzbProgMode === 1 ? "U" : (pzbProgMode === 2 ? "M" : "O");
    const idleSupKmh = effLimitKmh > 0 ? effLimitKmh : pzbCeilingKmh;
    const dispIdleSup = fn.convertSpeed(idleSupKmh, useMph);
    let advice = inCabSignaling
      ? (lzbEnde
          ? H.t("tsw.dmi.lzbEndAck")
          : (pzbRestrictKmh > 0
              ? (pzbTargetKmh > 0
                  ? `GNT + ${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(pzbRestrictKmh, useMph)} → ${fn.convertSpeed(pzbTargetKmh, useMph)} ${unitShort}`
                  : `GNT + ${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(pzbRestrictKmh, useMph)} ${unitShort}`)
              : `${activeSys} · ${H.t("tsw.dmi.clearRun")}${dispLim > 0 ? ` (${dispLim} ${unitShort})` : ""}`))
      : (pzbKnownOff
          ? (isIndusi ? H.t("tsw.dmi.indusiOff", { sys: sysShort }) : H.t("tsw.dmi.pzbOff"))
          : (isPzbReverse
              ? `${sysShort} · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(40, useMph)} ${unitShort} · ${H.t("tsw.dmi.reverseRun")}`
              : (tsw.pzbBefehl40
                  ? `${isIndusi ? `${sysShort} · ` : ""}${H.t("tsw.dmi.befehl40")} · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(40, useMph)} ${unitShort}`
                  : (isIndusi && isIndusiVig && pzbTargetKmh > 0
                      ? `${sysShort} · ${H.t("tsw.dmi.indusi1000Watch")} → ${dispTgt} ${unitShort}`
                      : (pzbRestrictKmh > 0 || (isIndusi && isIndusi1000 && pzbTargetKmh > 0)
                          ? (pzbRestrictKmh > 0 && pzbTargetKmh > 0 && Math.abs(dispLim - dispTgt) >= 3
                              ? `${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${dispLim} → ${dispTgt} ${unitShort}`
                              : `${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${dispTgt > 0 ? dispTgt : dispLim} ${unitShort}`)
                          : (isIndusiI60
                              ? `${sysShort} · ${H.t("tsw.dmi.trainCat")} ${zugartName} (${H.t("tsw.dmi.vSup")} ${dispIdleSup} ${unitShort} · 1000 Hz: ${fn.convertSpeed(indusi1000Kmh, useMph)})`
                              : `${sysShort} · ${H.t("tsw.dmi.trainCat")} ${zugartName} (${H.t("tsw.dmi.vSup")} ${dispIdleSup} ${unitShort})`))))));
    let csgTargetColor = "#dfdf00";

    if (inCabSignaling) {
      if (overLimit > 5.0) {
        sup = "INT";
        csgTargetColor = "#bf0002";
        advice = `${H.t("tsw.dmi.ebIntervention")} (+${Math.round(overLimit)} km/h)`;
      } else if (overLimit > 1.5) {
        sup = "OVS";
        csgTargetColor = "#ea7c00";
        advice = `${H.t("tsw.dmi.vmaxExceeded")} (+${Math.round(overLimit)} km/h)`;
      } else if (lzbEnde) {
        sup = "TSM";
        csgTargetColor = "#dfdf00";
        advice = H.t("tsw.dmi.lzbEndHandover");
      } else if (pzbTargetActive) {
        sup = "TSM";
        csgTargetColor = "#dfdf00";
        advice = `GNT + ${pzbDesc} · ${H.t("tsw.dmi.curveToTarget", { cur: fn.convertSpeed(pzbRestrictKmh, useMph), tgt: fn.convertSpeed(pzbTargetKmh, useMph), unit: unitShort })}`;
      } else if (brakingCurveActive) {
        sup = "TSM";
        csgTargetColor = "#dfdf00";
        advice = H.t("tsw.dmi.brakingCurveTo", { tgt: dispTgt, dist: fn.fmtDist(effTargetDistM) });
      } else if (hasDistTarget) {
        advice = H.t("tsw.dmi.nextTargetIn", { tgt: dispTgt, dist: fn.fmtDist(effTargetDistM) });
      }
    } else if (tsw.pzbEmergency || (pzbRestrictKmh > 0 && overLimit > 0.3) || (effLimitKmh > 0 && overLimit > 5.0)) {
      sup = "INT";
      if (pzbRestrictKmh > 0) {
        const dispCurveV = fn.convertSpeed(pzbRestrictKmh, useMph);
        advice = isIndusi
          ? H.t("tsw.dmi.indusiEbCurve", { sys: sysShort, v: dispCurveV, unit: unitShort })
          : H.t("tsw.dmi.pzbEbCurve", { v: dispCurveV, unit: unitShort });
      } else if (tsw.pzbEmergency && !(effLimitKmh > 0 && overLimit > 0.3)) {
        advice = isIndusi
          ? H.t("tsw.dmi.indusiEmergency", { sys: sysShort })
          : H.t("tsw.dmi.pzbEmergency");
      } else {
        advice = `${H.t("tsw.dmi.vmaxExceeded")} (+${Math.round(overLimit)} km/h)`;
      }
    } else if ((pzbRestrictKmh > 0 && spdKmh >= pzbRestrictKmh - 3.5) || (effLimitKmh > 0 && overLimit > 1.5)) {
      sup = "OVS";
      if (pzbRestrictKmh > 0) {
        const dispCurveV = fn.convertSpeed(pzbRestrictKmh, useMph);
        advice = isIndusi
          ? H.t("tsw.dmi.indusiNearCurve", { sys: sysShort, v: dispCurveV, unit: unitShort })
          : H.t("tsw.dmi.pzbNearCurve", { v: dispCurveV, unit: unitShort });
      } else {
        advice = `${H.t("tsw.dmi.vmaxExceeded")} (+${Math.round(overLimit)} km/h)`;
      }
    } else if (brakingCurveActive && (pzbRestrictKmh > 0 || pzbTargetActive)) {
      sup = "TSM";
    }

    // 1. Center Digital Speed (No Needle!) & AFB Bug (or Retro Deuta Readout)
    $("ebula-speed-val").textContent = String(dispSpd);
    const clampRetroLvl = (v) => {
      const n = Math.round(Number(v ?? 2));
      return Number.isFinite(n) ? Math.max(0, Math.min(5, n)) : 2;
    };
    const retroLightLvl = clampRetroLvl(state.game.tsw.retroLightLevel);
    const retroLmLvl = clampRetroLvl(state.game.tsw.retroLmLevel);
    const RETRO_DIAL_LIT = [0, 0.22, 0.44, 0.65, 0.84, 1.0];
    const RETRO_LM_BRIGHT = [0.55, 0.75, 0.92, 1.08, 1.24, 1.38];
    if (spdCard) {
      spdCard.classList.toggle("etcs-ovs", sup === "OVS");
      spdCard.classList.toggle("etcs-int", sup === "INT");
      spdCard.classList.remove("retro-lit-0", "retro-lit-1", "retro-lit-2", "retro-lm-0", "retro-lm-1", "retro-lm-2");
      if (isRetro) {
        spdCard.style.setProperty("--retro-dial-lit", String(RETRO_DIAL_LIT[retroLightLvl]));
        spdCard.style.setProperty("--retro-lm-bright", String(RETRO_LM_BRIGHT[retroLmLvl]));
        spdCard.classList.toggle("retro-dial-off", retroLightLvl === 0);
        spdCard.classList.toggle("retro-dial-bright", retroLightLvl >= 4);
      } else {
        spdCard.style.removeProperty("--retro-dial-lit");
        spdCard.style.removeProperty("--retro-lm-bright");
        spdCard.classList.remove("retro-dial-off", "retro-dial-bright");
      }
    }
    const ebulaShellEl = $("module-tsw-ebula");
    if (ebulaShellEl) {
      ebulaShellEl.classList.toggle("ebula-retro", isRetro);
      if (isRetro) {
        ebulaShellEl.style.setProperty("--retro-dial-lit", String(RETRO_DIAL_LIT[retroLightLvl]));
      } else {
        ebulaShellEl.style.removeProperty("--retro-dial-lit");
      }
    }
    const syncKipp = (wrapId, upId, dnId, lvl, upKey, dnKey) => {
      const wrap = $(wrapId);
      if (wrap) wrap.dataset.level = String(lvl);
      const upBtn = $(upId);
      const dnBtn = $(dnId);
      if (upBtn) {
        upBtn.title = H.t(upKey, { level: lvl });
        upBtn.removeAttribute("aria-disabled");
      }
      if (dnBtn) {
        dnBtn.title = H.t(dnKey, { level: lvl });
        dnBtn.removeAttribute("aria-disabled");
      }
    };
    syncKipp("sw-retro-light", "btn-retro-light-up", "btn-retro-light-dn", retroLightLvl, "tsw.dmi.retroDialUp", "tsw.dmi.retroDialDn");
    syncKipp("sw-retro-lm", "btn-retro-lm-up", "btn-retro-lm-dn", retroLmLvl, "tsw.dmi.retroLmUp", "tsw.dmi.retroLmDn");

    const showRetroMfa = isRetro && (inCabSignaling || Boolean(tsw.afbActive && dispAfb >= 0));
    const showRetroVziel = isRetro && inCabSignaling;
    const retroBrandEl = $("retro-brand-classic");
    if (retroBrandEl) retroBrandEl.classList.toggle("hidden", showRetroMfa);
    const retroMfaLabelsEl = $("retro-mfa-labels");
    if (retroMfaLabelsEl) retroMfaLabelsEl.classList.toggle("hidden", !showRetroMfa);
    const retroUnitEl = $("retro-unit-text");
    if (retroUnitEl) {
      retroUnitEl.textContent = useMph ? "mph" : "km/h";
      retroUnitEl.classList.toggle("hidden", showRetroVziel);
    }
    const retroVzielEl = $("retro-vziel-group");
    if (retroVzielEl) {
      retroVzielEl.classList.toggle("hidden", !showRetroVziel);
      if (showRetroVziel) {
        const retroVzielUnitEl = $("retro-vziel-unit");
        if (retroVzielUnitEl) retroVzielUnitEl.textContent = useMph ? "mph" : "km/h";
        const retroVzielValEl = $("retro-vziel-val");
        if (retroVzielValEl) {
          const showTargetDigits = (hasLowerTarget || hasDistTarget || (activeSys === "LZB" && (tsw.lzbTargetActive || dispTgt === 0))) && dispTgt >= 0;
          const vzStr = showTargetDigits ? (dispTgt === 0 ? "000" : String(dispTgt)) : "   ";
          renderSevenSegDisplay(retroVzielValEl, vzStr, 3, {
            cx: 200, y: 217, cellW: 16, cellH: 24, gap: 3, padX: 2.3, padY: 2.4, thick: 2.2, bevel: 0.45, rx: 1.8,
            litColor: sup === "INT" ? "#ff3b3b" : "#f22929",
            offColor: "#281313",
            bgColor: "#14100f",
            borderColor: "#2c2420",
            skewX: -6,
          });
        }
      }
    }
    const retroSubEl = $("retro-sub-readout");
    if (retroSubEl) {
      retroSubEl.textContent = "";
      retroSubEl.classList.add("hidden");
    }

    const afbReadout = $("etcs-afb-readout");
    if (afbReadout) {
      if (tsw.afbActive && dispAfb >= 0) {
        afbReadout.classList.remove("hidden");
        afbReadout.textContent = `AFB ${dispAfb}`;
      } else {
        afbReadout.classList.add("hidden");
      }
    }

    // 2. Smoothly Animated Two-Tone Outer Speed / V-Ziel Ring (CSG at r=115) or Retro Deuta Analog Needle
    const toAngle = isRetro
      ? (v) => retroSpeedToAngle(v, retroScaleMax)
      : (v) => etcsSpeedToAngle(v, scaleMax, useEraTacho);
    const startDeg = isRetro ? RETRO_START_DEG : ETCS_START_DEG;
    const limDeg = dispLim > 0 ? toAngle(dispLim) : startDeg;
    const tgtDeg = hasLowerTarget ? toAngle(Math.max(0, dispTgt)) : limDeg;
    const spdDeg = toAngle(exactSpd);
    const targetVzDeg = hasLowerTarget ? tgtDeg : limDeg;

    const isDay = state.config.ebulaNightMode === false;
    const mainBarCol = isLzbOrEtcs ? (isDay ? "#0284c7" : "#38bdf8") : (isDay ? "#0f172a" : "#f1f5f9");
    const baseBarCol = isLzbOrEtcs ? (isDay ? "#bae6fd" : "#1e3f66") : (isDay ? "#cbd5e1" : "#33475e");
    const isZeroTarget = hasLowerTarget && dispTgt === 0;
    const vzCol = (isZeroTarget || sup === "OVS" || sup === "INT" || overLimit > 1.5) ? "#ef4444" : (isDay ? "#64748b" : "#94a3b8");

    const targetPzbDeg = pzbRestrictKmh > 0 ? toAngle(fn.convertSpeed(pzbRestrictKmh, useMph)) : null;
    const targetAfbDeg = (tsw.afbActive && dispAfb >= 0) ? toAngle(dispAfb) : null;
    const targetAfbPreDeg = hasAfbPre ? toAngle(dispAfbPre) : null;
    const scaleChanged = csgAnim.scaleMax !== activeScaleMax || csgAnim.isRetro !== isRetro;
    if (scaleChanged || csgAnim.spdDeg == null) csgAnim.spdDeg = spdDeg;
    if (scaleChanged || csgAnim.limDeg == null) csgAnim.limDeg = limDeg;
    if (scaleChanged || csgAnim.vzDeg == null || (!csgAnim.inCab && inCabSignaling)) csgAnim.vzDeg = targetVzDeg;
    if (targetPzbDeg == null) csgAnim.pzbDeg = null;
    else if (scaleChanged || csgAnim.pzbDeg == null) csgAnim.pzbDeg = targetPzbDeg;
    if (targetAfbDeg == null) csgAnim.afbDeg = null;
    else if (scaleChanged || csgAnim.afbDeg == null) csgAnim.afbDeg = targetAfbDeg;
    if (targetAfbPreDeg == null) csgAnim.afbPreDeg = null;
    else if (scaleChanged || csgAnim.afbPreDeg == null) csgAnim.afbPreDeg = targetAfbPreDeg;
    if (hasDistTarget && effTargetDistM >= 0) {
      if (csgAnim.distM == null || Math.abs(effTargetDistM - csgAnim.distM) > 180 || effTargetDistM > csgAnim.distM + 35) {
        csgAnim.distM = effTargetDistM;
      }
    } else {
      csgAnim.distM = null;
    }
    csgAnim.scaleMax = activeScaleMax;
    csgAnim.inCab = inCabSignaling;
    csgAnim.isRetro = isRetro;
    csgAnim.frame = {
      startDeg, targetLimDeg: limDeg, targetSpdDeg: spdDeg, targetVzDeg, targetPzbDeg, targetAfbDeg, targetAfbPreDeg,
      afbActive: Boolean(tsw.afbActive && dispAfb >= 0),
      hasAfbPre,
      exactSpd, dispSpd, dispLim, dispTgt, isDay,
      inCabSignaling, hasLowerTarget, hasDistTarget, brakingCurveActive, isLzbOrEtcs, isLzbBar, activeSys, sup,
      targetDistM: (hasDistTarget && effTargetDistM >= 0) ? effTargetDistM : null,
      spdMs: Math.max(0, spdKmh / 3.6),
      distUpdatedAt: performance.now(),
      mainBarCol, baseBarCol, scaleMax: activeScaleMax, pzbRestrictKmh, pzbEmergency: Boolean(tsw.pzbEmergency),
      useEraTacho, isRetro,
    };
    drawCsgRing(csgAnim.spdDeg, csgAnim.vzDeg, csgAnim.limDeg, csgAnim.pzbDeg, csgAnim.afbDeg, csgAnim.afbPreDeg, csgAnim.frame);
    const pzbNeedsAnim = targetPzbDeg != null && csgAnim.pzbDeg != null && Math.abs(targetPzbDeg - csgAnim.pzbDeg) > 0.12;
    const afbNeedsAnim = targetAfbDeg != null && csgAnim.afbDeg != null && Math.abs(targetAfbDeg - csgAnim.afbDeg) > 0.12;
    const afbPreNeedsAnim = targetAfbPreDeg != null && csgAnim.afbPreDeg != null && Math.abs(targetAfbPreDeg - csgAnim.afbPreDeg) > 0.12;
    const distNeedsAnim = inCabSignaling && hasDistTarget && csgAnim.distM != null && spdKmh > 0.5 && csgAnim.distM > 0.5;
    if (!csgAnim.rafId && (Math.abs(targetVzDeg - csgAnim.vzDeg) > 0.12 || Math.abs(limDeg - csgAnim.limDeg) > 0.12 || Math.abs(spdDeg - csgAnim.spdDeg) > 0.04 || pzbNeedsAnim || afbNeedsAnim || afbPreNeedsAnim || distNeedsAnim)) {
      csgAnim.lastTs = 0;
      csgAnim.rafId = requestAnimationFrame(stepCsgAnim);
    }

    // 3. Area A: Authentic Segmented LZB (4000m) / ETCS-GNT (1000m) Target Distance Bar + 4-Digit 7-Segment LED Display
    const distTextEl = $("etcs-target-dist");
    if (inCabSignaling) {
      const distLblEl = $("etcs-area-a-lbl");
      if (distLblEl) distLblEl.textContent = isLzbBar ? "LZB (m)" : `${activeSys} (m)`;
      const segG = $("etcs-dist-segments");
      const capLine = $("etcs-dist-cap");
      const segRects = segG ? segG.children : [];

      if (hasDistTarget && effTargetDistM >= 0) {
        drawDistDisplay(csgAnim.distM != null ? csgAnim.distM : effTargetDistM, csgAnim.frame);
      } else {
        const liveLzbSight = (activeSys === "LZB" && tsw.lzbHasLiveState && Number(tsw.lzbTargetDistM ?? -1) > 0)
          ? Number(tsw.lzbTargetDistM)
          : (activeSys === "LZB" ? 9900 : previewDistM);
        const sightPal = distBarPalette(isRetro, sup, isDay);
        if (distTextEl) {
          const sightStr = formatTargetDistStr(liveLzbSight, activeSys === "LZB");
          renderSevenSegDisplay(distTextEl, sightStr, 4, Object.assign({}, DIST_SEG_OPTS, sightPal.segOpts));
        }
        // Keep target-distance bar FULL up to the current Sichtweite (like real DB LZB/MFA!)
        const sightBarTopY = distToBarY(liveLzbSight, isLzbBar);
        for (let i = 0; i < segRects.length; i++) {
          const rect = segRects[i];
          const segTop = Number(rect.getAttribute("y") || 0);
          const segMid = segTop + Number(rect.getAttribute("height") || 0) * 0.5;
          rect.setAttribute("fill", segMid >= sightBarTopY ? sightPal.segLitCol : sightPal.segOffCol);
        }
        if (capLine) {
          capLine.classList.remove("hidden");
          capLine.setAttribute("y1", sightBarTopY.toFixed(1));
          capLine.setAttribute("y2", sightBarTopY.toFixed(1));
          capLine.setAttribute("stroke", isRetro ? "#f1ece0" : (isDay ? "#0f172a" : "#ffffff"));
        }
      }
    } else {
      // Clear Area A bar cleanly under pure PZB (empty unlit segments, dimmed 7-segment wells)
      const distLblEl = $("etcs-area-a-lbl");
      if (distLblEl) distLblEl.textContent = "LZB (m)";
      if (distTextEl) {
        if (isRetro) {
          renderSevenSegDisplay(distTextEl, "    ", 4, Object.assign({}, DIST_SEG_OPTS, {
            litColor: "#281313",
            offColor: "#241212",
            bgColor: "#14100f",
            borderColor: "#2c2420",
            skewX: -6,
          }));
        } else {
          renderSevenSegDisplay(distTextEl, "----", 4, Object.assign({}, DIST_SEG_OPTS, { litColor: "#284262", offColor: "#0a192c" }));
        }
      }
      const segG = $("etcs-dist-segments");
      if (segG) {
        const emptySegCol = isRetro ? "#1c1814" : (isDay ? "#dbe4ee" : "#0b1f37");
        for (let i = 0; i < segG.children.length; i++) {
          segG.children[i].setAttribute("fill", emptySegCol);
        }
      }
      const capLine = $("etcs-dist-cap");
      if (capLine) capLine.classList.add("hidden");
    }

    // 4. Bottom Dial LZB-style 3-Digit 7-Segment V-Ziel / PZB-Überwachung Display
    const bottomVzielEl = $("etcs-bottom-vziel");
    const bottomVzielLblEl = $("etcs-bottom-vziel-lbl");
    const bottomVzielValEl = $("etcs-bottom-vziel-val");
    if (bottomVzielEl && bottomVzielValEl) {
      if (((inCabSignaling && hasLowerTarget) || pzbTargetActive) && dispTgt >= 0) {
        if (bottomVzielLblEl) {
          bottomVzielLblEl.textContent = pzbTargetActive ? H.t("tsw.dmi.supervisionLbl") : H.t("tsw.dmi.vTargetLbl");
        }
        bottomVzielEl.classList.remove("hidden");
        bottomVzielEl.classList.toggle("is-ovs", sup === "OVS");
        bottomVzielEl.classList.toggle("is-int", sup === "INT");
        const vzSegCol = sup === "INT" ? "#ef4444" : (sup === "OVS" ? "#ea7c00" : "#dfdf00");
        const vzText = dispTgt === 0 ? "000" : String(dispTgt);
        renderSevenSegDisplay(bottomVzielValEl, vzText, 3, {
          cx: 240, y: 230, cellW: 20, cellH: 29, gap: 4, padX: 3.0, padY: 3.0, thick: 2.7, bevel: 0.55, rx: 2.4,
          litColor: vzSegCol,
          offColor: "#102238",
        });
      } else {
        bottomVzielEl.classList.add("hidden");
        bottomVzielEl.classList.remove("is-ovs", "is-int");
      }
    }
    $("etcs-unit-text").textContent = useMph ? "mph" : "km/h";

    const brakeBox = $("ebula-brake-box");
    brakeBox.classList.remove("brake-warn", "brake-overspeed", "brake-urgent");
    if (sup === "INT") brakeBox.classList.add("brake-urgent");
    else if (sup === "OVS") brakeBox.classList.add("brake-overspeed");
    else if (sup === "TSM") brakeBox.classList.add("brake-warn");

    const sysBadge = $("ebula-sys-badge");
    if (sysBadge) {
      sysBadge.textContent = sysDisplay;
    }

    const modeBtn = $("btn-mfd-sup-mode");
    if (modeBtn) {
      modeBtn.classList.toggle("is-indusi", isIndusi && activeSys === "PZB");
      if (activeSys === "PZB" && pzbKnownOff) {
        modeBtn.textContent = isIndusi
          ? (mfdPref === "auto" ? H.t("tsw.dmi.indusiOffBtn", { sys: sysDisplay }) : H.t("tsw.dmi.indusiOffParen", { sys: sysDisplay }))
          : (mfdPref === "auto" ? H.t("tsw.dmi.pzbOffBtn") : H.t("tsw.dmi.pzbOffParen"));
      } else if (isPzbReverse) {
        modeBtn.textContent = `${sysDisplay} (R)`;
      } else {
        modeBtn.textContent = mfdPref === "auto" ? `${sysDisplay} (Auto)` : sysDisplay;
      }
    }

    // Authentic MFD Text Message Bar (Taurus / BR 101 / ETCS / Indusi style)
    const msgBar = $("ebula-mfd-msg-bar");
    const msgTxt = $("ebula-mfd-msg-text");
    const msgLbl = $("ebula-mfd-msg-lbl");
    if (msgBar && msgTxt) {
      if (msgTxt.textContent !== advice) msgTxt.textContent = advice;
      msgBar.classList.remove("msg-off", "msg-info", "msg-warn", "msg-ovs", "msg-int");
      if (sup === "INT" || tsw.pzbEmergency) {
        msgBar.classList.add("msg-int");
      } else if (sup === "OVS") {
        msgBar.classList.add("msg-ovs");
      } else if (pzbKnownOff && activeSys === "PZB") {
        msgBar.classList.add("msg-off");
      } else if (isPzbReverse || tsw.pzbBefehl40 || pzbRestrictKmh > 0 || (isIndusi && isIndusi1000) || lzbEnde || sup === "TSM") {
        msgBar.classList.add("msg-warn");
      } else if (inCabSignaling) {
        msgBar.classList.add("msg-info");
      }
      if (msgLbl) {
        msgLbl.textContent = (inCabSignaling || (isIndusi && activeSys === "PZB"))
          ? `${sysDisplay} · ${H.t("tsw.mfd.msgWord")}`
          : H.t("tsw.mfd.msgLbl");
      }
    }

    // Authentic DB Indusi I60 / I60R / PZB 90 / LZB / GNT / ETCS / Sifa Leuchtmelder Strip
    const lmStrip = $("ebula-lm-strip");
    if (lmStrip) {
      const autoSifaOn = Boolean(state.config.ebulaAutoSifa || tsw.autoSifaEnabled);
      if (isRetro) {
        const retroCells = [];
        const sifaLabel = autoSifaOn ? "Sifa<span class='lm-retro-asifa'>A</span>" : "Sifa";
        const sifaCell = {
          id: "sifa",
          label: sifaLabel,
          tone: "amber",
          lit: Boolean(tsw.sifaActive),
          subLit: autoSifaOn && !tsw.sifaActive,
        };
        const doorsCell = {
          id: "doors",
          label: H.t("tsw.dmi.retroDoorsOpen"),
          tone: "amber",
          lit: Boolean(tsw.doorsOpen),
        };
        const slipCell = {
          id: "slip",
          label: H.t("tsw.dmi.retroSlip"),
          tone: "amber",
          lit: Boolean(tsw.isSlipping),
        };
        const ebrakeCell = {
          id: "ebrake",
          label: H.t("tsw.dmi.retroEbrake"),
          tone: "green",
          lit: Number(tsw.tractiveEffortPct || 0) < -5,
        };
        const emergLit = !pzbKnownOff && (Boolean(tsw.pzbEmergency) || sup === "INT");

        if (activeSys === "LZB") {
          retroCells.push(
            { id: "lzb-b", label: "B", tone: "mint", big: true, lit: true },
            { id: "lzb-u", label: "Ü", tone: "mint", big: true, lit: true },
            {
              id: "lzb-g",
              label: "G",
              tone: "red",
              big: true,
              lit: lzbOs >= 2 || overLimit > 1.5 || sup === "OVS" || sup === "INT" || lzbGActive,
              blink: (lzbOs >= 2 || overLimit > 1.5 || sup === "OVS" || sup === "INT") ? "lm-blink" : "",
            },
            { id: "lzb-s", label: "S", tone: "red", big: true, lit: emergLit, blink: emergLit ? "lm-blink" : "" },
            doorsCell,
            { id: "lzb-1000", label: "1000<br>Hz", tone: "amber", lit: !pzbKnownOff && (isIndusi1000 || isIndusiVig) },
            {
              id: "lzb-ende",
              label: H.t("tsw.dmi.lmEnde"),
              tone: "amber",
              lit: lzbEnde,
              blink: (lzbEnde && Number(tsw.lzbEndeState || 0) === 1) ? "lm-blink" : "",
            },
            { id: "lzb-500", label: "500<br>Hz", tone: "red", lit: !pzbKnownOff && Boolean(tsw.pzb500Hz) },
            slipCell,
            sifaCell
          );
        } else if (activeSys === "ETCS") {
          const gAlert = sup === "OVS" || sup === "INT";
          retroCells.push(
            { id: "etcs-m", label: "ETCS", tone: "mint", lit: true },
            { id: "etcs-u", label: "Ü", tone: "mint", big: true, lit: true },
            { id: "etcs-g", label: "G", tone: gAlert ? "red" : "amber", big: true, lit: gAlert || brakingCurveActive, blink: gAlert ? "lm-blink" : "" },
            { id: "etcs-s", label: "S", tone: "red", big: true, lit: emergLit, blink: emergLit ? "lm-blink" : "" },
            doorsCell,
            { id: "etcs-1000", label: "1000<br>Hz", tone: "amber", lit: !pzbKnownOff && (isIndusi1000 || isIndusiVig) },
            { id: "etcs-ende", label: H.t("tsw.dmi.lmEnde"), tone: "amber", lit: false },
            { id: "etcs-500", label: "500<br>Hz", tone: "red", lit: !pzbKnownOff && Boolean(tsw.pzb500Hz) },
            slipCell,
            sifaCell
          );
        } else if (activeSys === "GNT") {
          const gAlert = sup === "OVS" || sup === "INT";
          retroCells.push(
            { id: "gnt-m", label: "GNT", tone: "mint", lit: true },
            { id: "gnt-u", label: "Ü", tone: "mint", big: true, lit: Boolean(tsw.gntActive) },
            { id: "gnt-g", label: "G", tone: gAlert ? "red" : "amber", big: true, lit: gAlert || Boolean(tsw.gntOnBrakeCurve) || brakingCurveActive, blink: gAlert ? "lm-blink" : "" },
            { id: "gnt-s", label: "S", tone: "red", big: true, lit: emergLit, blink: emergLit ? "lm-blink" : "" },
            doorsCell,
            { id: "gnt-1000", label: "1000<br>Hz", tone: "amber", lit: !pzbKnownOff && (isIndusi1000 || isIndusiVig) },
            { id: "gnt-gst", label: "GST", tone: "green", lit: Boolean(tsw.neitecActive) },
            { id: "gnt-500", label: "500<br>Hz", tone: "red", lit: !pzbKnownOff && Boolean(tsw.pzb500Hz) },
            slipCell,
            sifaCell
          );
        } else if (isIndusiI60) {
          const i60BlueLbl = (rawIndusi1000 === 60 || rawIndusi1000 === 75 || rawIndusi1000 === 95)
            ? String(Math.round(rawIndusi1000))
            : (pzbProgMode === 1 ? "60" : (pzbProgMode === 2 ? "75" : "95"));
          const blueActive = !pzbKnownOff && !isPzbReverse && Boolean(tsw.indusiBlueLight);
          retroCells.push(
            { id: "i60-bef", label: H.t("tsw.dmi.lmBef"), tone: "white", lit: !pzbKnownOff && Boolean(tsw.pzbBefehl40) },
            ebrakeCell,
            slipCell,
            { id: "i60-s", label: "S", tone: "red", big: true, lit: emergLit, blink: emergLit ? "lm-blink" : "" },
            doorsCell,
            {
              id: "i60-1000",
              label: H.t("tsw.dmi.retro1000Check"),
              tone: "amber",
              lit: !pzbKnownOff && (isIndusi1000 || isIndusiVig || isPzbReverse),
              blink: (!pzbKnownOff && (isIndusiVig || isPzbReverse)) ? "lm-blink" : "",
            },
            { id: "i60-95", label: "95", tone: "mint", big: true, lit: blueActive && i60BlueLbl === "95" },
            { id: "i60-75", label: "75", tone: "mint", big: true, lit: blueActive && i60BlueLbl === "75" },
            { id: "i60-60", label: "60", tone: "mint", big: true, lit: blueActive && i60BlueLbl === "60" },
            sifaCell
          );
        } else {
          // PZB 90 / Indusi I60R
          const is1000 = isIndusiI60R ? (isIndusi1000 || isIndusiVig) : Boolean(tsw.pzb1000Hz);
          const is500 = Boolean(tsw.pzb500Hz);
          const isRestr = Boolean(tsw.pzbRestricted);
          const hasExplicitBlue = typeof tsw.indusiBlueLight === "boolean";
          const blueBaseOn = !pzbKnownOff && !isPzbReverse && (isIndusiI60R
            ? (hasExplicitBlue ? Boolean(tsw.indusiBlueLight) : Boolean(tsw.pzbActive || tsw.indusiActive || pzbRestrictKmh > 0 || activeSys === "PZB"))
            : Boolean(tsw.pzbActive || pzbRestrictKmh > 0 || activeSys === "PZB"));
          const activeZugart = pzbProgMode === 1 ? "55" : (pzbProgMode === 2 ? "70" : "85");
          const steadyBlueBlink = (isIndusiI60R ? (is1000 && !isIndusiVig) : is1000) ? "lm-blink" : "";
          retroCells.push(
            { id: "pzb-bef", label: H.t("tsw.dmi.lmBef40"), tone: "white", lit: !pzbKnownOff && Boolean(tsw.pzbBefehl40) },
            { id: "pzb-500", label: "500<br>Hz", tone: "red", lit: !pzbKnownOff && !isPzbReverse && is500 },
            slipCell,
            { id: "pzb-s", label: "S", tone: "red", big: true, lit: emergLit, blink: emergLit ? "lm-blink" : "" },
            doorsCell,
            {
              id: "pzb-1000",
              label: "1000<br>Hz",
              tone: "amber",
              lit: !pzbKnownOff && (is1000 || isPzbReverse),
              blink: (!pzbKnownOff && (isIndusiVig || isPzbReverse)) ? "lm-blink" : "",
            },
            {
              id: "pzb-85",
              label: "85",
              tone: "mint",
              big: true,
              lit: !pzbKnownOff && !isPzbReverse && (isRestr || (blueBaseOn && activeZugart === "85")),
              blink: !pzbKnownOff && !isPzbReverse ? (isRestr ? "lm-blink" : (blueBaseOn && activeZugart === "85" ? steadyBlueBlink : "")) : "",
            },
            {
              id: "pzb-70",
              label: "70",
              tone: "mint",
              big: true,
              lit: !pzbKnownOff && !isPzbReverse && (isRestr || (blueBaseOn && activeZugart === "70")),
              blink: !pzbKnownOff && !isPzbReverse ? (isRestr ? "lm-blink-alt" : (blueBaseOn && activeZugart === "70" ? steadyBlueBlink : "")) : "",
            },
            {
              id: "pzb-55",
              label: "55",
              tone: "mint",
              big: true,
              lit: !pzbKnownOff && !isPzbReverse && !isRestr && blueBaseOn && activeZugart === "55",
              blink: (!pzbKnownOff && !isPzbReverse && !isRestr && blueBaseOn && activeZugart === "55") ? steadyBlueBlink : "",
            },
            sifaCell
          );
        }

        const layoutKey = retroCells.map((c) => c.id).join("|");
        if (lmStrip.dataset.retroLayout !== layoutKey) {
          lmStrip.dataset.retroLayout = layoutKey;
          lmStrip._lastHtml = "";
          lmStrip.innerHTML = retroCells.map((c) => (
            `<span class="lm-retro-cell${c.big ? " is-big" : ""}" data-id="${c.id}" data-tone="${c.tone}">${c.label}</span>`
          )).join("");
        }
        const children = lmStrip.children;
        for (let i = 0; i < retroCells.length; i++) {
          const c = retroCells[i];
          const cellEl = children[i];
          if (!cellEl) continue;
          if (cellEl.dataset.tone !== c.tone) cellEl.dataset.tone = c.tone;
          cellEl.classList.toggle("is-big", Boolean(c.big));
          cellEl.classList.toggle("is-lit", Boolean(c.lit));
          cellEl.classList.toggle("is-sub-lit", Boolean(c.subLit));
          cellEl.classList.toggle("lm-blink", c.blink === "lm-blink");
          cellEl.classList.toggle("lm-blink-alt", c.blink === "lm-blink-alt");
          if (cellEl._lastLabel !== c.label) {
            cellEl._lastLabel = c.label;
            cellEl.innerHTML = c.label;
          }
        }
      } else {
        lmStrip.removeAttribute("data-retro-layout");
        const lamps = [];
        const addLm = (text, colorCls, blinkCls = "") => {
          lamps.push(`<span class="lm-lamp lm-${colorCls}${blinkCls ? " " + blinkCls : ""}">${text}</span>`);
        };

        if (activeSys === "LZB") {
          addLm("B", "blue");
          addLm("Ü", "blue");
          if (lzbOs >= 2 || overLimit > 1.5 || sup === "OVS" || sup === "INT") addLm("G", "red", "lm-blink");
          else if (lzbGActive) addLm("G", "red");
          if (lzbEnde) addLm(H.t("tsw.dmi.lmEnde"), "yellow", Number(tsw.lzbEndeState || 0) === 1 ? "lm-sm lm-blink" : "lm-sm");
          if (sup === "INT") addLm("S", "red", "lm-blink");
        } else if (activeSys === "ETCS") {
          addLm("ETCS", "blue", "lm-sm");
          if (sup === "OVS" || sup === "INT") addLm("G", "red", "lm-blink");
          else if (brakingCurveActive) addLm("G", "yellow");
          if (sup === "INT") addLm("S", "red", "lm-blink");
        } else {
          // Indusi I60 / I60R / PZB 90 (or GNT with underlying train protection)
          if (!pzbKnownOff) {
            if (isPzbReverse) {
              if (isIndusiI60) {
                addLm("B", "blue");
                addLm("1000<br>Hz", "yellow", "lm-sm lm-blink");
                addLm("I60", "blue", "lm-sm");
                if (tsw.pzbEmergency || sup === "INT") addLm("S", "red", "lm-blink");
              } else {
                // Authentic DB / ÖBB PZB 90 / I60R Reverse Mode:
                addLm("B", "blue");
                addLm("1000<br>Hz", "yellow", "lm-sm lm-blink");
                addLm(isIndusiI60R ? "I60R" : "PZB", "blue", "lm-sm");
                if (tsw.pzbEmergency || sup === "INT") addLm("S", "red", "lm-blink");
              }
            } else if (isIndusiI60) {
              // 1:1 faithful Indusi I60 cab lamps:
              // - Blue 95/75/60 ONLY when indusiBlueLight is lit (never a stale 85 or dark lamp!)
              // - Yellow 1000 Hz (blinking on indusiYellowFlashing / indusiVigilanceTimer)
              // - White Bef (Befehl)
              // - Red blinking S (emergency)
              // - NO fake 85/70 Wechselblinken and NO fake 500 Hz lamp on pure I60!
              const i60BlueLbl = (rawIndusi1000 === 60 || rawIndusi1000 === 75 || rawIndusi1000 === 95)
                ? String(Math.round(rawIndusi1000))
                : (pzbProgMode === 1 ? "60" : (pzbProgMode === 2 ? "75" : "95"));
              if (Boolean(tsw.indusiBlueLight)) {
                addLm(i60BlueLbl, "blue");
              }
              if (isIndusi1000 || isIndusiVig) {
                addLm("1000<br>Hz", "yellow", isIndusiVig ? "lm-sm lm-blink" : "lm-sm");
              }
              if (tsw.pzbBefehl40) addLm(H.t("tsw.dmi.lmBef"), "white", "lm-sm");
              if (tsw.pzbEmergency || sup === "INT") addLm("S", "red", "lm-blink");
            } else if (isIndusiI60R) {
              // Indusi I60R: 85/70/55 (or 95/75/60 when indusi1000SpeedKmh reports I60 speeds),
              // 1000 Hz (flashing on vigilance timer/flash), 500 Hz, Bef 40, S
              const i60rBlueLbl = (rawIndusi1000 === 95 || rawIndusi1000 === 75 || rawIndusi1000 === 60 || rawIndusi1000 === 85 || rawIndusi1000 === 70 || rawIndusi1000 === 55)
                ? String(Math.round(rawIndusi1000))
                : (pzbProgMode === 1 ? "55" : (pzbProgMode === 2 ? "70" : "85"));
              const hasExplicitBlue = typeof tsw.indusiBlueLight === "boolean";
              const showI60rBlue = hasExplicitBlue
                ? Boolean(tsw.indusiBlueLight)
                : Boolean(tsw.pzbActive || tsw.indusiActive || pzbRestrictKmh > 0 || activeSys === "PZB");
              if (Boolean(tsw.pzbRestricted)) {
                addLm("85", "blue", "lm-blink");
                addLm("70", "blue", "lm-blink-alt");
              } else if (showI60rBlue) {
                addLm(i60rBlueLbl, "blue", (isIndusi1000 && !isIndusiVig) ? "lm-blink" : "");
              }
              if (isIndusi1000 || isIndusiVig) {
                addLm("1000<br>Hz", "yellow", isIndusiVig ? "lm-sm lm-blink" : "lm-sm");
              }
              if (isIndusi500) addLm("500<br>Hz", "red", "lm-sm");
              if (tsw.pzbBefehl40) addLm(H.t("tsw.dmi.lmBef40"), "white", "lm-sm");
              if (tsw.pzbEmergency || sup === "INT") addLm("S", "red", "lm-blink");
            } else {
              const pMode = Number(tsw.pzbProgramMode || 3);
              const zugartLbl = pMode === 1 ? "55" : (pMode === 2 ? "70" : "85");
              const is1000 = Boolean(tsw.pzb1000Hz);
              const is500 = Boolean(tsw.pzb500Hz);
              const isRestr = Boolean(tsw.pzbRestricted);

              if (isRestr) {
                // Authentic 1 Hz Wechselblinken (85 <-> 70)
                addLm("85", "blue", "lm-blink");
                addLm("70", "blue", "lm-blink-alt");
              } else if (tsw.pzbActive || pzbRestrictKmh > 0 || activeSys === "PZB") {
                addLm(zugartLbl, "blue", is1000 ? "lm-blink" : "");
              }
              if (is1000) addLm("1000<br>Hz", "yellow", "lm-sm");
              if (is500) addLm("500<br>Hz", "red", "lm-sm");
              if (tsw.pzbBefehl40) addLm(H.t("tsw.dmi.lmBef40"), "white", "lm-sm");
              if (tsw.pzbEmergency || sup === "INT") addLm("S", "red", "lm-blink");
            }
          }

          if (activeSys === "GNT") {
            addLm("GNT", "blue", "lm-sm");
            if (tsw.gntActive) addLm("Ü", "blue");
            if (sup === "OVS" || sup === "INT") addLm("G", "red", "lm-blink");
            else if (tsw.gntOnBrakeCurve || brakingCurveActive) addLm("G", "yellow");
            if (tsw.neitecActive) addLm("GST", "green", "lm-sm");
          }
        }

        // Far-right dedicated Sifa / Auto-Sifa square slot:
        // Active yellow Sifa always occupies this exact right-edge slot WITHOUT showing A-Sifa alongside it!
        if (tsw.sifaActive) {
          addLm("Sifa", "yellow", "lm-sm lm-right");
        } else if (autoSifaOn) {
          addLm("A-Sifa", "cyan", "lm-xs lm-right");
        }

        const lmHtml = lamps.join("");
        if (lmStrip._lastHtml !== lmHtml) {
          lmStrip._lastHtml = lmHtml;
          lmStrip.innerHTML = lmHtml;
        }
      }
    }
  }

  Object.assign(T.fn, {
    etcsSpeedToAngle,
    etcsPolar,
    etcsArcPath,
    etcsCsgHookPolygon,
    ensureEtcsScale,
    retroPolar,
    retroSpeedToAngle,
    ensureRetroScale,
    distToBarY,
    ensureDistBarScale,
    formatTargetDistStr,
    drawDistDisplay,
    drawCsgRing,
    stepCsgAnim,
    sevenSegDigitPolys,
    renderSevenSegDisplay,
    renderEtcsDmi,
  });

})();