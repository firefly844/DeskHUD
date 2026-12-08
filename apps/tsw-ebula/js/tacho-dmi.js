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

  function drawDistDisplay(curDistM, f) {
    const distTextEl = $("etcs-target-dist");
    const segG = $("etcs-dist-segments");
    const capLine = $("etcs-dist-cap");
    if (!f || !f.inCabSignaling || !f.hasDistTarget || curDistM == null || curDistM < 0) return;

    if (distTextEl) {
      const distStr = formatTargetDistStr(curDistM, f.activeSys === "LZB");
      renderSevenSegDisplay(distTextEl, distStr, 4, Object.assign({}, DIST_SEG_OPTS, { litColor: "#dfdf00" }));
    }
    const barTopY = distToBarY(curDistM, f.isLzbBar);
    const segLitCol = f.isDay ? "#ca8a04" : "#dfdf00";
    const segOffCol = f.isDay ? "#dbe4ee" : "#0b1f37";
    const segRects = segG ? segG.children : [];
    for (let i = 0; i < segRects.length; i++) {
      const rect = segRects[i];
      const segTop = Number(rect.getAttribute("y") || 0);
      const segMid = segTop + Number(rect.getAttribute("height") || 0) * 0.5;
      rect.setAttribute("fill", segMid >= barTopY ? segLitCol : segOffCol);
    }
    if (capLine) {
      capLine.classList.remove("hidden");
      capLine.setAttribute("y1", barTopY.toFixed(1));
      capLine.setAttribute("y2", barTopY.toFixed(1));
      capLine.setAttribute("stroke", f.sup === "INT" ? "#dc2626" : (f.isDay ? "#0f172a" : "#ffffff"));
    }
  }

  function drawCsgRing(curSpdDeg, curVzDeg, curLimDeg, curPzbDeg, curAfbDeg, curAfbPreDeg, f) {
    const csgBaseEl = $("etcs-csg-base");
    const csgSpdEl = $("etcs-csg-speed");
    const csgTgtEl = $("etcs-csg-target");
    const csgOverEl = $("etcs-csg-over");
    const hooksEl = $("etcs-csg-hooks");
    if (!csgBaseEl || !csgSpdEl || !csgTgtEl || !csgOverEl || !hooksEl || !f) return;

    const {
      startDeg, dispSpd, dispLim, dispTgt, inCabSignaling, hasLowerTarget,
      brakingCurveActive, isLzbOrEtcs, mainBarCol, baseBarCol, scaleMax, pzbRestrictKmh,
      useEraTacho = true,
    } = f;
    const hooks = [];

    // Derive warning colors directly from the gliding Vmax hook position (curSpdDeg vs curLimDeg)!
    // Convert angular overshoot past the Vmax hook back to km/h (scale-accurate on 120 / 140 / 180 / 240 / 300 / 400 dials)
    const degPerKmh = (useEraTacho && scaleMax === 400)
      ? (curLimDeg <= (ETCS_START_DEG + 0.60 * ETCS_SWEEP_DEG) ? (0.60 * ETCS_SWEEP_DEG / 200) : (0.40 * ETCS_SWEEP_DEG / 200))
      : ((useEraTacho && scaleMax === 300)
        ? (curLimDeg <= (ETCS_START_DEG + 0.75 * ETCS_SWEEP_DEG) ? (0.75 * ETCS_SWEEP_DEG / 200) : (0.25 * ETCS_SWEEP_DEG / 100))
        : (ETCS_SWEEP_DEG / (scaleMax || 180)));
    const visOverKmh = (dispLim > 0 && curSpdDeg > curLimDeg) ? ((curSpdDeg - curLimDeg) / degPerKmh) : 0;
    const pzbCurveActive = pzbRestrictKmh > 0 && curPzbDeg != null;
    const pzbMarginKmh = (pzbRestrictKmh > 0 && curLimDeg > 0) ? ((curLimDeg - curSpdDeg) / degPerKmh) : 99;
    // Authentic DB PZB 90 braking curve has NO +5 km/h grace margin: crossing the descending curve triggers immediate Zwangsbremsung!
    // Warn orange (OVS) within 3.5 km/h of the curve (like DB PZB Schnarre) and red (INT) immediately on crossing (+0.3 km/h) or pzbEmergency!
    const visSup = f.pzbEmergency
      ? "INT"
      : (pzbRestrictKmh > 0 && !inCabSignaling
          ? (visOverKmh > 0.3 ? "INT" : (pzbMarginKmh <= 3.5 ? "OVS" : (brakingCurveActive ? "TSM" : "PZB")))
          : (visOverKmh > 5.0 ? "INT" : (visOverKmh > 1.5 ? "OVS" : (brakingCurveActive ? "TSM" : (inCabSignaling ? "CSM" : "PZB")))));
    const csgTargetColor = visSup === "INT" ? "#bf0002" : (visSup === "OVS" ? "#ea7c00" : "#dfdf00");
    const isZeroTarget = hasLowerTarget && dispTgt === 0;
    const vzBelowSpd = hasLowerTarget && curSpdDeg > curVzDeg + 0.5;
    const vzCol = (isZeroTarget || visSup === "OVS" || visSup === "INT")
      ? "#ef4444"
      : (vzBelowSpd ? (f.isDay ? "#0f172a" : "#f1f5f9") : (f.isDay ? "#64748b" : "#94a3b8"));

    if (inCabSignaling) {
      if (pzbCurveActive) {
        // Active PZB braking curve under GNT: replace muted Vmax band with pale-red band from V-aktuell -> red PZB curve hook!
        csgBaseEl.setAttribute("d", curPzbDeg > curSpdDeg + 0.4 ? etcsArcPath(ETCS_CSG_R, curSpdDeg, curPzbDeg) : "");
        csgBaseEl.setAttribute("stroke", "rgba(239, 68, 68, 0.32)");
      } else {
        csgBaseEl.setAttribute("d", dispLim > 0 ? etcsArcPath(ETCS_CSG_R, startDeg, curLimDeg) : "");
        csgBaseEl.setAttribute("stroke", baseBarCol);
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
          csgOverEl.setAttribute("d", (!pzbCurveActive && brakingCurveActive && curLimDeg > curSpdDeg + 0.4) ? etcsArcPath(ETCS_CSG_R, curSpdDeg, curLimDeg) : "");
          csgOverEl.setAttribute("stroke", "rgba(223, 223, 0, 0.25)");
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

      // Smoothly gliding Vmax / V-Soll ERA hook in the EXACT same muted color as the Vmax arc (suppressed when replaced by PZB red curve!)
      if (!pzbCurveActive && dispLim > 0 && hasLowerTarget && Math.abs(curLimDeg - curVzDeg) > 0.6) {
        hooks.push(etcsCsgHookPolygon(curLimDeg, baseBarCol, 3.6));
        if (brakingCurveActive && curSpdDeg <= curLimDeg + 0.4 && curLimDeg > curSpdDeg + 0.4) {
          hooks.push(etcsCsgHookPolygon(curLimDeg, "rgba(223, 223, 0, 0.25)", 3.6));
        }
      }

      // Smoothly gliding V-Ziel ERA hook + narrow outer bar from V-aktuell -> V-Ziel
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
      // Pure PZB mode:
      // - At 160 ceiling (no active 1000Hz/500Hz restriction): hide Vmax arc and show crisp Red ERA hook at 160!
      // - During active PZB monitoring (85/70/55/45/25): pale-red band from V-aktuell -> Red PZB curve hook + PZB V-Ziel!
      const pzbAt160 = !(pzbRestrictKmh > 0);
      const pzbHasTarget = !pzbAt160 && hasLowerTarget;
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

    // Always use the ERA CSG pointer/hook style on all tachos — NEVER replace it with a classic needle!
    const needleLayer = $("classic-needle-layer");
    if (needleLayer) {
      if (!needleLayer.classList.contains("hidden")) needleLayer.classList.add("hidden");
      if (needleLayer.firstChild) needleLayer.innerHTML = "";
    }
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
    const key = `${str}|${litCol}|${offCol}`;
    if (el._segKey === key) return;
    el._segKey = key;

    const { cx, y, cellW, cellH, gap, padX, padY, thick, bevel, rx } = opts;
    const totalW = numDigits * cellW + (numDigits - 1) * gap;
    const startX = cx - totalW * 0.5;
    const parts = [];
    for (let i = 0; i < numDigits; i++) {
      const cellX = startX + i * (cellW + gap);
      parts.push(`<rect x="${cellX.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW}" height="${cellH}" rx="${rx || 2}" fill="#020b16" stroke="#16304f" stroke-width="0.8" />`);
      const mask = SEVEN_SEG_MAP[str[i]] || SEVEN_SEG_MAP[" "];
      const polys = sevenSegDigitPolys(cellX + padX, y + padY, cellW - padX * 2, cellH - padY * 2, thick, bevel);
      for (let s = 0; s < 7; s++) {
        parts.push(`<polygon points="${polys[s]}" fill="${mask[s] ? litCol : offCol}" />`);
      }
    }
    el.innerHTML = parts.join("");
  }

  function renderEtcsDmi(tsw, spdKmh, curLimitKmh, targetKmh, targetDistM, useMph) {
    // Determine active train protection system (PZB vs GNT vs LZB vs ETCS):
    // When the locomotive exposes a live LZB cab computer (tsw.lzbHasLiveState, e.g. BR 411, ICE 3, BR 101),
    // switch PZB <-> LZB <-> GNT 100% from the real cab computer instead of guessing from timetable Vmax!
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
        if (tsw.lzbActive || curLimitKmh > 165 || spdKmh > 162) activeSys = "LZB";
        else if (tsw.gntActive || tsw.neitecActive) activeSys = "GNT";
        else activeSys = "PZB";
      }
    }
    const inCabSignaling = activeSys === "LZB" || activeSys === "ETCS" || activeSys === "GNT";

    // Prefer real in-cab LZB computer V-Soll, V-Ziel (including 0 km/h for Hp0!), and Zielentfernung when active!
    let effLimitKmh = curLimitKmh;
    let effTargetKmh = targetKmh;
    let effTargetDistM = targetDistM;
    let lzbLiveTarget = false;
    let pzbRestrictKmh = 0;
    const pzbProgMode = Number(tsw.pzbProgramMode || 3);
    // Authentic DB/ÖBB PZB 90 Zugart Vmax WITHOUT +5 km/h tolerance: O (85) = 160, M (70) = 120, U (55) = 100 km/h
    // Cap PZB ceiling by train-vmax.json / locomotive / freight Vmax whenever lower (e.g. BR 430 = 140, BR 143 = 120, Freight = 100)!
    const rawPzbCeilingKmh = pzbProgMode === 1 ? 100 : (pzbProgMode === 2 ? 120 : 160);
    const trainVmaxInfo = fn.resolveTrainVmax(tsw);
    const trainVmaxKmh = trainVmaxInfo.vmax;
    const pzbCeilingKmh = (trainVmaxKmh >= 30 && trainVmaxKmh < rawPzbCeilingKmh)
      ? Math.round(trainVmaxKmh)
      : rawPzbCeilingKmh;
    const hasPzbStateEp = Boolean(tsw.boundEndpoints && tsw.boundEndpoints.pzb);
    const pzbKnownOff = Boolean(!tsw.isDemo && hasPzbStateEp && !tsw.pzbActive);
    const isPzbReverse = Boolean(!tsw.isDemo && !pzbKnownOff && Number(tsw.reverser || 0) < 0 && (activeSys === "PZB" || activeSys === "GNT"));
    const pzbHasActiveCurve = !pzbKnownOff && !isPzbReverse && Boolean(tsw.pzb1000Hz || tsw.pzb500Hz || tsw.pzbRestricted);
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
      // Pure PZB monitors min(Zugart Vmax, Train Vmax) without +5 tolerance, or active 1000Hz/500Hz/Wechselblinken curve!
      // When PZB is genuinely switched OFF in the cab (pzbKnownOff), suppress ALL PZB curves/hooks/alarms (TSW PZB_Service_V3 still reports Startprogramm 45 in background when off!).
      // When reverser is in Reverse (R), PZB 90 enters reverse supervision with hook at 40 km/h!
      if (pzbKnownOff) {
        pzbRestrictKmh = 0;
        effLimitKmh = 0;
      } else if (isPzbReverse) {
        pzbRestrictKmh = 0;
        effLimitKmh = 40;
      } else {
        const pzbMon = Number(tsw.pzbMonitoringSpeedKmh || 0);
        if (pzbMon > 0 && (pzbMon < rawPzbCeilingKmh - 2 || pzbHasActiveCurve)) {
          pzbRestrictKmh = Math.min(pzbCeilingKmh, pzbMon);
          effLimitKmh = pzbRestrictKmh;
        } else {
          effLimitKmh = pzbCeilingKmh;
        }
      }
    }

    const pzbTargetKmh = (pzbRestrictKmh > 0 && Number(tsw.pzbTargetSpeedKmh ?? -1) > 0)
      ? Math.round(Number(tsw.pzbTargetSpeedKmh))
      : -1;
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

    // Dedicated ERA / DB MFD Speedometer Scales — strictly locomotive-class driven (NEVER Vmax-guessed!):
    // - Pointer style is ALWAYS the ERA CSG outer ring + L-hooks across all tachos;
    //   useEraTacho only selects dual-slope ERA scale ticks (300/400) vs. linear scale ticks (120/140/180/240/300).
    const useEraTacho = (activeSys === "ETCS") || Boolean(trainVmaxInfo.eraTacho);
    const peakNeed = Math.max(dispSpd, dispLim, dispAfb > 0 ? dispAfb : 0, hasAfbPre ? dispAfbPre : 0, (inCabSignaling && dispTgt > 0) ? dispTgt : 0);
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
      } else if (activeSys === "PZB" && (pzbProgMode === 1 || pzbCeilingKmh <= 105) && peakNeed <= 115) {
        scaleMax = 120;
      } else if (activeSys === "PZB" && (pzbProgMode === 2 || pzbCeilingKmh <= 125) && peakNeed <= 135) {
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
      } else if (activeSys === "PZB" && (pzbProgMode === 1 || pzbCeilingKmh <= 105) && peakNeed <= 115) {
        scaleMax = 120;
      } else if (activeSys === "PZB" && (pzbProgMode === 2 || pzbCeilingKmh <= 125) && peakNeed <= 135) {
        scaleMax = 140;
      } else {
        scaleMax = 180;
      }
    }
    ensureEtcsScale(scaleMax, useEraTacho);
    const isLzbBar = activeSys === "LZB" || activeSys === "PZB";
    ensureDistBarScale(isLzbBar);

    // Keep Area A distance bar always visible (dimmed & empty under pure PZB, no "PZB" cover!)
    const areaAContent = $("etcs-area-a-content");
    if (areaAContent) {
      areaAContent.classList.remove("hidden");
      areaAContent.setAttribute("opacity", inCabSignaling ? "1" : "0.42");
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
    const pzbDesc = pzbInfLbl ? `PZB ${pzbInfLbl}` : "PZB";
    const zugartName = pzbProgMode === 1 ? "U" : (pzbProgMode === 2 ? "M" : "O");
    let advice = inCabSignaling
      ? (lzbEnde
          ? H.t("tsw.dmi.lzbEndAck")
          : (pzbRestrictKmh > 0
              ? (pzbTargetKmh > 0
                  ? `GNT + ${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(pzbRestrictKmh, useMph)} → ${fn.convertSpeed(pzbTargetKmh, useMph)} ${unitShort}`
                  : `GNT + ${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(pzbRestrictKmh, useMph)} ${unitShort}`)
              : `${activeSys} · ${H.t("tsw.dmi.clearRun")}${dispLim > 0 ? ` (${dispLim} ${unitShort})` : ""}`))
      : (pzbKnownOff
          ? H.t("tsw.dmi.pzbOff")
          : (isPzbReverse
              ? `${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(40, useMph)} ${unitShort} · ${H.t("tsw.dmi.reverseRun")}`
              : (tsw.pzbBefehl40
                  ? `Befehl 40 · ${H.t("tsw.dmi.vSup")} ${fn.convertSpeed(40, useMph)} ${unitShort}`
                  : (pzbRestrictKmh > 0
                      ? (pzbTargetKmh > 0 && Math.abs(dispLim - dispTgt) >= 3
                          ? `${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${dispLim} → ${dispTgt} ${unitShort}`
                          : `${pzbDesc} · ${H.t("tsw.dmi.vSup")} ${dispTgt > 0 ? dispTgt : dispLim} ${unitShort}`)
                      : `PZB · ${H.t("tsw.dmi.trainCat")} ${zugartName} (${H.t("tsw.dmi.vSup")} ${dispLim} ${unitShort})`)))) ;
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
    } else if (tsw.pzbEmergency || (pzbRestrictKmh > 0 && overLimit > 0.3) || overLimit > 5.0) {
      sup = "INT";
      advice = pzbRestrictKmh > 0
        ? H.t("tsw.dmi.pzbEbCurve", { v: Math.round(pzbRestrictKmh), unit: unitShort })
        : `${H.t("tsw.dmi.vmaxExceeded")} (+${Math.round(overLimit)} km/h)`;
    } else if ((pzbRestrictKmh > 0 && spdKmh >= pzbRestrictKmh - 3.5) || overLimit > 1.5) {
      sup = "OVS";
      advice = pzbRestrictKmh > 0
        ? H.t("tsw.dmi.pzbNearCurve", { v: Math.round(pzbRestrictKmh), unit: unitShort })
        : `${H.t("tsw.dmi.vmaxExceeded")} (+${Math.round(overLimit)} km/h)`;
    } else if (brakingCurveActive && pzbRestrictKmh > 0) {
      sup = "TSM";
    }

    // 1. Center Digital Speed (No Needle!) & AFB Bug
    $("ebula-speed-val").textContent = String(dispSpd);
    const spdCard = $("ebula-speed-card");
    spdCard.classList.toggle("etcs-ovs", sup === "OVS");
    spdCard.classList.toggle("etcs-int", sup === "INT");

    const afbReadout = $("etcs-afb-readout");
    if (afbReadout) {
      if (tsw.afbActive && dispAfb >= 0) {
        afbReadout.classList.remove("hidden");
        afbReadout.textContent = `AFB ${dispAfb}`;
      } else {
        afbReadout.classList.add("hidden");
      }
    }

    // 2. Smoothly Animated Two-Tone Outer Speed / V-Ziel Ring (CSG at r=115) or Classic MFA Needle
    const startDeg = ETCS_START_DEG;
    const limDeg = dispLim > 0 ? etcsSpeedToAngle(dispLim, scaleMax, useEraTacho) : startDeg;
    const tgtDeg = hasLowerTarget ? etcsSpeedToAngle(Math.max(0, dispTgt), scaleMax, useEraTacho) : limDeg;
    const spdDeg = etcsSpeedToAngle(exactSpd, scaleMax, useEraTacho);
    const targetVzDeg = hasLowerTarget ? tgtDeg : limDeg;

    const isDay = state.config.ebulaNightMode === false;
    const mainBarCol = isLzbOrEtcs ? (isDay ? "#0284c7" : "#38bdf8") : (isDay ? "#0f172a" : "#f1f5f9");
    const baseBarCol = isLzbOrEtcs ? (isDay ? "#bae6fd" : "#1e3f66") : (isDay ? "#cbd5e1" : "#33475e");
    const isZeroTarget = hasLowerTarget && dispTgt === 0;
    const vzCol = (isZeroTarget || sup === "OVS" || sup === "INT" || overLimit > 1.5) ? "#ef4444" : (isDay ? "#64748b" : "#94a3b8");

    const targetPzbDeg = pzbRestrictKmh > 0 ? etcsSpeedToAngle(fn.convertSpeed(pzbRestrictKmh, useMph), scaleMax, useEraTacho) : null;
    const targetAfbDeg = (tsw.afbActive && dispAfb >= 0) ? etcsSpeedToAngle(dispAfb, scaleMax, useEraTacho) : null;
    const targetAfbPreDeg = hasAfbPre ? etcsSpeedToAngle(dispAfbPre, scaleMax, useEraTacho) : null;
    const scaleChanged = csgAnim.scaleMax !== scaleMax;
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
    csgAnim.scaleMax = scaleMax;
    csgAnim.inCab = inCabSignaling;
    csgAnim.frame = {
      startDeg, targetLimDeg: limDeg, targetSpdDeg: spdDeg, targetVzDeg, targetPzbDeg, targetAfbDeg, targetAfbPreDeg,
      afbActive: Boolean(tsw.afbActive && dispAfb >= 0),
      hasAfbPre,
      exactSpd, dispSpd, dispLim, dispTgt, isDay,
      inCabSignaling, hasLowerTarget, hasDistTarget, brakingCurveActive, isLzbOrEtcs, isLzbBar, activeSys, sup,
      targetDistM: (hasDistTarget && effTargetDistM >= 0) ? effTargetDistM : null,
      spdMs: Math.max(0, spdKmh / 3.6),
      distUpdatedAt: performance.now(),
      mainBarCol, baseBarCol, scaleMax, pzbRestrictKmh, pzbEmergency: Boolean(tsw.pzbEmergency),
      useEraTacho,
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
        if (distTextEl) {
          const sightStr = formatTargetDistStr(liveLzbSight, activeSys === "LZB");
          renderSevenSegDisplay(distTextEl, sightStr, 4, Object.assign({}, DIST_SEG_OPTS, { litColor: "#dfdf00" }));
        }
        // Keep yellow target-distance bar FULL up to the current Sichtweite (like real DB LZB/MFD!)
        const sightBarTopY = distToBarY(liveLzbSight, isLzbBar);
        const sightLitCol = isDay ? "#ca8a04" : "#dfdf00";
        const sightOffCol = isDay ? "#dbe4ee" : "#0b1f37";
        for (let i = 0; i < segRects.length; i++) {
          const rect = segRects[i];
          const segTop = Number(rect.getAttribute("y") || 0);
          const segMid = segTop + Number(rect.getAttribute("height") || 0) * 0.5;
          rect.setAttribute("fill", segMid >= sightBarTopY ? sightLitCol : sightOffCol);
        }
        if (capLine) {
          capLine.classList.remove("hidden");
          capLine.setAttribute("y1", sightBarTopY.toFixed(1));
          capLine.setAttribute("y2", sightBarTopY.toFixed(1));
          capLine.setAttribute("stroke", isDay ? "#0f172a" : "#ffffff");
        }
      }
    } else {
      // Clear Area A bar cleanly under pure PZB (empty unlit segments, dimmed 7-segment dashes)
      const distLblEl = $("etcs-area-a-lbl");
      if (distLblEl) distLblEl.textContent = "LZB (m)";
      if (distTextEl) {
        renderSevenSegDisplay(distTextEl, "----", 4, Object.assign({}, DIST_SEG_OPTS, { litColor: "#284262", offColor: "#0a192c" }));
      }
      const segG = $("etcs-dist-segments");
      if (segG) {
        const emptySegCol = isDay ? "#dbe4ee" : "#0b1f37";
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

    const modeBtn = $("btn-mfd-sup-mode");
    if (modeBtn) {
      if (activeSys === "PZB" && pzbKnownOff) {
        modeBtn.textContent = mfdPref === "auto" ? H.t("tsw.dmi.pzbOffBtn") : H.t("tsw.dmi.pzbOffParen");
      } else if (isPzbReverse) {
        modeBtn.textContent = "PZB (R)";
      } else {
        modeBtn.textContent = mfdPref === "auto" ? `${activeSys} (Auto)` : activeSys;
      }
    }

    // Authentic MFD Text Message Bar (Taurus / BR 101 / ETCS style)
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
      } else if (isPzbReverse || tsw.pzbBefehl40 || pzbRestrictKmh > 0 || lzbEnde || sup === "TSM") {
        msgBar.classList.add("msg-warn");
      } else if (inCabSignaling) {
        msgBar.classList.add("msg-info");
      }
      if (msgLbl) {
        msgLbl.textContent = inCabSignaling ? `${activeSys} · ${H.t("tsw.mfd.msgWord")}` : H.t("tsw.mfd.msgLbl");
      }
    }

    // Authentic DB PZB / LZB / GNT / ETCS / Sifa Leuchtmelder Strip (only active lamps rendered!)
    const lmStrip = $("ebula-lm-strip");
    if (lmStrip) {
      const lamps = [];
      const addLm = (text, colorCls, blinkCls = "") => {
        lamps.push(`<span class="lm-lamp lm-${colorCls}${blinkCls ? " " + blinkCls : ""}">${text}</span>`);
      };

      if (activeSys === "LZB") {
        addLm("B", "blue");
        addLm("Ü", "blue");
        if (lzbOs >= 2 || overLimit > 1.5 || sup === "OVS" || sup === "INT") addLm("G", "red", "lm-blink");
        else if (lzbGActive) addLm("G", "red");
        if (lzbEnde) addLm("Ende", "yellow", Number(tsw.lzbEndeState || 0) === 1 ? "lm-sm lm-blink" : "lm-sm");
        if (sup === "INT") addLm("S", "red", "lm-blink");
      } else if (activeSys === "ETCS") {
        addLm("ETCS", "blue", "lm-sm");
        if (sup === "OVS" || sup === "INT") addLm("G", "red", "lm-blink");
        else if (brakingCurveActive) addLm("G", "yellow");
        if (sup === "INT") addLm("S", "red", "lm-blink");
      } else {
        // PZB or GNT (PZB runs underneath GNT!)
        if (!pzbKnownOff) {
          if (isPzbReverse) {
            // Authentic DB / ÖBB PZB 90 Reverse Mode (like Siemens Taurus / BR 101 MFD):
            // Blue Zugart lamps (85/70/55) OFF; blue B + blinking yellow 1000 Hz + blue PZB!
            addLm("B", "blue");
            addLm("1000<br>Hz", "yellow", "lm-sm lm-blink");
            addLm("PZB", "blue", "lm-sm");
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
            if (tsw.pzbBefehl40) addLm("Bef<br>40", "white", "lm-sm");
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
      const autoSifaOn = Boolean(state.config.ebulaAutoSifa || tsw.autoSifaEnabled);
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

  Object.assign(T.fn, {
    etcsSpeedToAngle,
    etcsPolar,
    etcsArcPath,
    etcsCsgHookPolygon,
    ensureEtcsScale,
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