// TSW Companion Frontend Module: Country Detection & SVG Trackside Signals
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
  function detectRouteCountry(route, tsw) {
    if (route && route.country) {
      const c = String(route.country).trim().toUpperCase();
      if (/^(DE|CH|AT|NL|UK|US|FR)$/.test(c)) return c;
    }
    const idAndName = `${route?.id || ""} ${route?.name || ""} ${tsw?.routeName || ""}`.toLowerCase();
    const lat = Number(tsw?.lat || 0);
    const lon = Number(tsw?.lon || 0);
    const hasGps = Number.isFinite(lat) && Number.isFinite(lon) && (Math.abs(lat) > 1 || Math.abs(lon) > 1);

    // Border routes: switch authentically at the real national border via live GPS!
    if (/salzburg.*rosenheim|rosenheim.*salzburg/.test(idAndName)) {
      if (hasGps) return lon > 13.068 ? "AT" : "DE";
      return "DE";
    }
    if (/mittenwald/.test(idAndName)) {
      if (hasGps) return lat < 47.4073 ? "AT" : "DE";
      return "AT";
    }
    if (/vorarlberg|lustenau/.test(idAndName)) {
      if (hasGps) {
        if (lon < 9.655 && lat > 47.40) return "CH";
        return lat < 47.532 ? "AT" : "DE";
      }
      return "AT";
    }

    // Explicit route ID / name matching
    if (/(luzern|sursee|arosa|bernina|rhb|zentralschweiz|schweiz|\bsbb\b|chur|gotthard)/.test(idAndName)) return "CH";
    if (/(semmering|wiener\s*neustadt|mürzzuschlag|muerzzuschlag|innsbruck|bregenz|bludenz|feldkirch|öbb|oebb|austria)/.test(idAndName)) return "AT";
    if (/(zwolle|groningen|spoorlijn|prorail|nederland|amsterdam|rotterdam|utrecht)/.test(idAndName)) return "NL";
    if (/(euston|milton\s*keynes|wcml|ecml|pborodonny|peterborough|doncaster|london|faversham|southeastern|riviera|plymouth|exeter|paignton|bakerloo|birmingham|crewe|brighton|eastbourne|glasgow|cathcart|goblin|paddington|reading|westsomerset|west\s*somerset|cardiff|preston|carlisle|spiritofsteam)/.test(idAndName)) return "UK";
    if (/(antelope|san\s*bernardino|sanbernardino|boston|worcester|providence|stoughton|mbta|amtrak|metrolink|harlem|new\s*york|newyork|trenton|sherman\s*hill|shermanhill|cajon|lirr|los\s*angeles)/.test(idAndName)) return "US";
    if (/(marseille|avignon|sncf|\blgv\b|\btgv\b)/.test(idAndName)) return "FR";

    // Live GPS fallback for unmapped / new routes
    if (hasGps) {
      if (lon < -50) return "US";
      if (lat >= 49.8 && lat <= 60.9 && lon >= -8.6 && lon <= 1.9) return "UK";
      if (lat >= 50.75 && lat <= 53.6 && lon >= 3.3 && lon <= 7.22) return "NL";
      if (lat >= 45.8 && lat <= 47.75 && lon >= 5.95 && lon <= 10.49) return "CH";
      if (lat >= 46.37 && lat <= 49.02 && lon >= 9.53 && lon <= 17.16 && (lat < 47.42 || lon > 13.0)) return "AT";
      if (lat >= 42.3 && lat <= 51.1 && lon >= -5.2 && lon <= 6.0) return "FR";
    }
    return "DE";
  }

  function detectRowCountry(route, rowTswKm, fallbackCountry) {
    if (!route) return fallbackCountry;
    const idAndName = `${route.id || ""} ${route.name || ""}`.toLowerCase();
    const rk = Number(rowTswKm);
    if (!Number.isFinite(rk)) return fallbackCountry;
    if (/mittenwald/.test(idAndName)) {
      return rk < 29.5 ? "AT" : "DE";
    }
    if (/salzburg.*rosenheim|rosenheim.*salzburg/.test(idAndName)) {
      return rk >= 77.7 ? "AT" : "DE";
    }
    if (/vorarlberg/.test(idAndName) && !/lustenau/.test(idAndName)) {
      return rk < 59.5 ? "AT" : "DE";
    }
    if (/lustenau/.test(idAndName)) {
      return rk >= 12.2 ? "CH" : "AT";
    }
    return fallbackCountry;
  }

  function getCountrySignMeta(country) {
    switch (country) {
      case "CH":
        return { colHead: "V / Sig", boardName: "SBB Geschwindigkeitstafel", sigName: "Geschw.-Anz. (CH)", laStart: "SBB Langsamfahrstelle Anfang", laEnd: "SBB Langsamfahrstelle Ende", laStartTag: "A", laEndTag: "E" };
      case "AT":
        return { colHead: "V / G-Anz", boardName: "ÖBB Geschwindigkeitstafel", sigName: "Geschw.-Anz. (ÖBB)", laStart: "ÖBB Langsamfahrstelle Anfang", laEnd: "ÖBB Langsamfahrstelle Ende", laStartTag: "A", laEndTag: "E" };
      case "NL":
        return { colHead: "Bord", boardName: "NL Snelheidsbord", sigName: "Cijferbak (NL)", laStart: "NL Tijdelijke snelheidsbeperking (A)", laEnd: "NL Einde snelheidsbeperking (E)", laStartTag: "A", laEndTag: "E" };
      case "UK":
        return { colHead: "PSR", boardName: "UK PSR · Permissible Speed", sigName: "Speed Ind. (UK)", laStart: "UK TSR Warning / Commencement", laEnd: "UK TSR Termination (T)", laStartTag: "W", laEndTag: "T" };
      case "US":
        return { colHead: "SPD", boardName: "US Speed Board", sigName: "Signal Speed (US)", laStart: "US Temporary Speed Restriction", laEnd: "US Resume Speed", laStartTag: "Y", laEndTag: "G" };
      case "FR":
        return { colHead: "TIV", boardName: "SNCF TIV", sigName: "TIV Signal (FR)", laStart: "SNCF LTV Début", laEnd: "SNCF LTV Fin", laStartTag: "Z", laEndTag: "R" };
      default:
        return { colHead: "Lf / Zs", boardName: "Lf 7 · Geschwindigkeitstafel", sigName: "Zs 3", laStart: "Lf 2 · A-Tafel (Anfang La)", laEnd: "Lf 3 · E-Tafel (Ende La)", laStartTag: "A", laEndTag: "E" };
    }
  }

  const SUP_DIGITS = ["\u2070", "\u00B9", "\u00B2", "\u00B3", "\u2074", "\u2075", "\u2076", "\u2077", "\u2078", "\u2079"];

  function formatKzTen(val) {
    const vR = Math.round(Number(val || 0));
    if (vR <= 0) return { text: "--", html: "--", svgTxt: "--", wide: false, isSup: false, isSup5: false, tens: 0 };
    const ones = vR % 10;
    const tens = Math.floor(vR / 10);
    if (ones > 0) {
      const leadTxt = tens > 0 ? String(tens) : "0";
      const supSz = tens >= 10 ? "5.8" : "6.8";
      return {
        text: `${leadTxt}${SUP_DIGITS[ones]}`,
        html: `${leadTxt}<sup class="lf7-sup5">${ones}</sup>`,
        svgTxt: `${leadTxt}<tspan dy="-3.2" font-size="${supSz}">${ones}</tspan>`,
        wide: tens >= 10,
        isSup: true,
        isSup5: ones === 5,
        tens,
      };
    }
    const text = String(tens);
    return {
      text,
      html: escapeHtml(text),
      svgTxt: escapeHtml(text),
      wide: text.length >= 3,
      isSup: false,
      isSup5: false,
      tens,
    };
  }

  function renderCountrySpeedSign(country, vmaxKmh, prevVmaxKmh, useMph) {
    const vR = Math.round(Number(vmaxKmh || 0));
    const mph = vR > 0 ? fn.convertSpeed(vR, true) : 0;
    const dispVal = useMph ? mph : vR;
    const unitTxt = useMph ? `${mph} mph / ${vR} km/h` : `${vR} km/h`;

    if (country === "CH") {
      const lbl = dispVal > 0 ? String(dispVal) : "V";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-ch-vmax${cls3}" title="SBB Geschwindigkeitstafel (${escapeHtml(unitTxt)})">${escapeHtml(lbl)}</span></span>`;
    }
    if (country === "AT") {
      const kz = formatKzTen(dispVal);
      const wideCls = kz.wide ? " lf7-wide" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-at-vmax${wideCls}" title="ÖBB Geschwindigkeitstafel (Kz ${escapeHtml(kz.text)} = ${escapeHtml(unitTxt)})">${kz.html}</span></span>`;
    }
    if (country === "NL") {
      // Bijlage 4 Regeling spoorverkeer: Sein 314 (wit vierkant = plaatselijke snelheid / verlaging) & Sein 316 (groen rand/cijfer = verhoging)
      const kz = formatKzTen(dispVal);
      const isDrop = Number(prevVmaxKmh || 0) > 0 && vR > 0 && vR < Number(prevVmaxKmh);
      const wideCls = kz.wide ? " lf7-wide" : "";
      if (isDrop) {
        return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-nl-drop-sq${wideCls}" title="NL Sein 314 · Snelheidsbord (${escapeHtml(kz.text)} = ${escapeHtml(unitTxt)})">${kz.html}</span></span>`;
      }
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-nl-raise${wideCls}" title="NL Sein 316 · Snelheidsverhoging (${escapeHtml(kz.text)} = ${escapeHtml(unitTxt)})">${kz.html}</span></span>`;
    }
    if (country === "UK") {
      const lbl = mph > 0 ? String(mph) : "--";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-uk-psr${cls3}" title="UK PSR · Permissible Speed (${escapeHtml(lbl)} mph / ${vR} km/h)">${escapeHtml(lbl)}</span></span>`;
    }
    if (country === "US") {
      const lbl = mph > 0 ? String(mph) : "--";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-us-spd${cls3}" title="US Speed Board (${escapeHtml(lbl)} mph / ${vR} km/h)">${escapeHtml(lbl)}</span></span>`;
    }
    if (country === "FR") {
      const lbl = dispVal > 0 ? String(dispVal) : "TIV";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-fr-tiv${cls3}" title="SNCF TIV (${escapeHtml(unitTxt)})">${escapeHtml(lbl)}</span></span>`;
    }

    // Default: DE (DB Ril 301 Lf 7)
    let lf7Kz = "Lf";
    let lf7Html = "Lf";
    let lf7ExtraCls = "";
    if (dispVal > 0) {
      const kz = formatKzTen(dispVal);
      lf7Kz = kz.text;
      lf7Html = kz.html;
      if (kz.wide) lf7ExtraCls = " lf7-wide";
    }
    return `<span class="row-spd-sign-cell"><span class="row-tag tag-lf7${lf7ExtraCls}" title="Lf 7 · Geschwindigkeitstafel (${escapeHtml(lf7Kz)} = ${escapeHtml(unitTxt)})">${lf7Html}</span></span>`;
  }

  function renderCountrySignalSpeedSign(country, vmaxKmh, useMph) {
    const vR = Math.round(Number(vmaxKmh || 0));
    const mph = vR > 0 ? fn.convertSpeed(vR, true) : 0;
    const dispVal = useMph ? mph : vR;
    const unitTxt = useMph ? `${mph} mph / ${vR} km/h` : `${vR} km/h`;

    if (country === "CH") {
      const kz = formatKzTen(dispVal);
      const wideCls = kz.wide ? " lf7-wide" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-ch-zs${wideCls}" title="SBB Geschwindigkeitsanzeiger (Kz ${escapeHtml(kz.text)} = ${escapeHtml(unitTxt)})">${kz.html}</span></span>`;
    }
    if (country === "AT") {
      const kz = formatKzTen(dispVal);
      const wideCls = kz.wide ? " lf7-wide" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-at-zs${wideCls}" title="ÖBB Geschwindigkeitsanzeiger (Kz ${escapeHtml(kz.text)} = ${escapeHtml(unitTxt)})">${kz.html}</span></span>`;
    }
    if (country === "NL") {
      const kz = formatKzTen(dispVal);
      const wideCls = kz.wide ? " lf7-wide" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-nl-cijfer${wideCls}" title="NL Cijferbak (${escapeHtml(kz.text)} = ${escapeHtml(unitTxt)})">${kz.html}</span></span>`;
    }
    if (country === "UK") {
      const lbl = mph > 0 ? String(mph) : "--";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-uk-ind${cls3}" title="UK Speed Indicator (${escapeHtml(lbl)} mph / ${vR} km/h)">${escapeHtml(lbl)}</span></span>`;
    }
    if (country === "US") {
      const lbl = mph > 0 ? String(mph) : "--";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-us-cab${cls3}" title="US Signal Speed (${escapeHtml(lbl)} mph / ${vR} km/h)">${escapeHtml(lbl)}</span></span>`;
    }
    if (country === "FR") {
      const lbl = dispVal > 0 ? String(dispVal) : "--";
      const cls3 = lbl.length >= 3 ? " sig-3d" : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-sig-fr-tivd${cls3}" title="SNCF TIV-D (${escapeHtml(unitTxt)})">${escapeHtml(lbl)}</span></span>`;
    }

    // Default: DE (DB Ril 301 Zs 3 triangular speed indicator)
    const kz = formatKzTen(dispVal);
    const zs3Kz = kz.text;
    const zs3SvgTxt = kz.svgTxt;
    const zs3FontSz = kz.isSup ? (kz.tens >= 10 ? "8.4" : "10.2") : (zs3Kz.length >= 3 ? "8.2" : (zs3Kz.length === 2 ? "9.5" : "11.5"));
    return `<span class="row-spd-sign-cell"><span class="row-tag tag-zs3" title="Zs 3 · Geschwindigkeitsanzeiger (Kz ${escapeHtml(zs3Kz)} = ${escapeHtml(unitTxt)})"><svg class="zs3-tri-svg" viewBox="0 0 30 26" aria-hidden="true"><polygon points="15,1.6 28.4,24.4 1.6,24.4" fill="#05070b" stroke="#f8fafc" stroke-width="1.9" stroke-linejoin="round"/><text x="15" y="21.2" text-anchor="middle" fill="#ffffff" font-size="${zs3FontSz}" font-weight="900" font-family="Segoe UI, Arial, sans-serif">${zs3SvgTxt}</text></svg></span></span>`;
  }

  function renderElSignSvg(tagStr, labelStr, detailStr) {
    const combined = `${tagStr || ""} ${labelStr || ""} ${detailStr || ""}`;
    let code = "El 1";
    let title = "El 1 · Ausschaltsignal (Hauptschalter AUS)";
    if (/\b(StT\s*E|El\s*StE)\b/i.test(combined) || (/streckentrennung/i.test(combined) && /\bende\b/i.test(combined))) {
      code = "StT E";
      title = "ÖBB Streckentrennung · Ende";
    } else if (/\b(StT\s*A|El\s*StA)\b/i.test(combined) || /streckentrennung/i.test(combined)) {
      code = "StT A";
      title = "ÖBB Streckentrennung · Anfang (nicht mit Stromabnehmer anhalten)";
    } else if (/\bEl\s*1v\b/i.test(combined) || /ankündig/i.test(combined)) {
      code = "El 1v";
      title = "El 1v · Ausschaltankündigung";
    } else if (/\bEl\s*2\b/i.test(combined) || /einschalt|hauptschalter\s*ein|ende\s+schutzstrecke/i.test(combined)) {
      code = "El 2";
      title = "El 2 · Einschaltsignal (Hauptschalter EIN)";
    } else if (/\bEl\s*4\b/i.test(combined) || /bügel\s*ab/i.test(combined)) {
      code = "El 4";
      title = "El 4 · Bügel ab";
    } else if (/\bEl\s*5\b/i.test(combined) || /bügel\s*an/i.test(combined)) {
      code = "El 5";
      title = "El 5 · Bügel an";
    } else if (/\bEl\s*6\b/i.test(combined)) {
      code = "El 6";
      title = "El 6 · Halt für Fahrzeuge mit gehobenem Stromabnehmer";
    }

    if (code === "StT A" || code === "StT E") {
      // Official ÖBB Signalvorschrift V2 "Streckentrennung" (Anfang / Ende):
      // Portrait blue rounded sign with white & black double border, bent parallel white contact-wire bars, and diagonal white slash for Ende!
      const slashSvg = code === "StT E"
        ? `<polygon points="8,81 8,89 15,89 56,15 56,7 49,7" fill="#ffffff"/>`
        : "";
      return `<span class="row-spd-sign-cell"><span class="row-tag tag-el-sign is-rect" title="${escapeHtml(title)}"><svg class="el-sign-svg is-rect" viewBox="0 0 64 96" aria-hidden="true"><rect x="2" y="2" width="60" height="92" rx="6" fill="#ffffff" stroke="#0f172a" stroke-width="2.6"/><rect x="7" y="7" width="50" height="82" rx="3.2" fill="#0070f3" stroke="#0f172a" stroke-width="2"/><path d="M13,15 L23,25 V83" fill="none" stroke="#ffffff" stroke-width="8.5" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M41,13 V71 L51,81" fill="none" stroke="#ffffff" stroke-width="8.5" stroke-linecap="butt" stroke-linejoin="miter"/>${slashSvg}</svg></span></span>`;
    }

    let innerSvg = "";
    if (code === "El 1") {
      // Official DB Ril 301 / ÖBB V2 El 1 (Ausschaltsignal): two vertical white bars above an unbroken horizontal white bar
      innerSvg = `<rect x="34" y="35.5" width="7.5" height="14.5" fill="#ffffff"/><rect x="58.5" y="35.5" width="7.5" height="14.5" fill="#ffffff"/><rect x="34" y="55.5" width="32" height="7.5" fill="#ffffff"/>`;
    } else if (code === "El 1v") {
      // Official El 1v (Ausschaltankündigung): two vertical white bars side-by-side
      innerSvg = `<rect x="34" y="42" width="7.5" height="16" fill="#ffffff"/><rect x="58.5" y="42" width="7.5" height="16" fill="#ffffff"/>`;
    } else if (code === "El 2") {
      // Official DB Ril 301 / ÖBB V2 El 2 (Einschaltsignal): closed white U centered inside the blue diamond
      innerSvg = `<rect x="34" y="35.5" width="7.5" height="27.5" fill="#ffffff"/><rect x="58.5" y="35.5" width="7.5" height="27.5" fill="#ffffff"/><rect x="34" y="55.5" width="32" height="7.5" fill="#ffffff"/>`;
    } else if (code === "El 4") {
      // Official El 4 (Bügel ab): horizontal white bar across the blue diamond
      innerSvg = `<polygon points="19.5,45 80.5,45 85.5,50 80.5,55 19.5,55 14.5,50" fill="#ffffff"/>`;
    } else if (code === "El 5") {
      // Official El 5 (Bügel an): vertical white bar across the blue diamond
      innerSvg = `<polygon points="45,19.5 50,14.5 55,19.5 55,80.5 50,85.5 45,80.5" fill="#ffffff"/>`;
    } else {
      // Official El 6: white diamond frame with centered white diamond
      innerSvg = `<polygon points="50,23 77,50 50,77 23,50" fill="#ffffff"/><polygon points="50,32 68,50 50,68 32,50" fill="#0044b5"/><polygon points="50,41 59,50 50,59 41,50" fill="#ffffff"/>`;
    }

    return `<span class="row-spd-sign-cell"><span class="row-tag tag-el-sign" title="${escapeHtml(title)}"><svg class="el-sign-svg" viewBox="0 0 100 100" aria-hidden="true"><polygon points="50,1.5 98.5,50 50,98.5 1.5,50" fill="#ffffff" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="miter"/><polygon points="50,9 91,50 50,91 9,50" fill="#0f172a"/><polygon points="50,14.5 85.5,50 50,85.5 14.5,50" fill="#0044b5"/>${innerSvg}</svg></span></span>`;
  }

  function renderBuSignSvg(labelStr, detailStr) {
    const title = [labelStr || "Bahnübergang", detailStr || ""].filter(Boolean).join(" · ");
    // Authentic StVO Zeichen 201 / ÖBB / SBB / NL Andreaskreuz (white X with red outer tips and dark hairline)
    return `<span class="row-spd-sign-cell"><span class="row-tag tag-bu-sign" title="${escapeHtml(title)}"><svg class="bu-sign-svg" viewBox="0 0 100 100" aria-hidden="true">`
      + `<g stroke="#0f172a" stroke-width="2.6" stroke-linejoin="miter">`
      + `<polygon points="10,20 20,10 90,80 80,90" fill="#ffffff"/>`
      + `<polygon points="80,10 90,20 20,90 10,80" fill="#ffffff"/>`
      + `</g>`
      + `<polygon points="10,20 20,10 34,24 24,34" fill="#dc2626"/>`
      + `<polygon points="66,76 76,66 90,80 80,90" fill="#dc2626"/>`
      + `<polygon points="80,10 90,20 76,34 66,24" fill="#dc2626"/>`
      + `<polygon points="24,66 34,76 20,90 10,80" fill="#dc2626"/>`
      + `<polygon points="34,44 44,34 66,56 56,66" fill="#ffffff"/>`
      + `<polygon points="56,34 66,44 44,66 34,56" fill="#ffffff"/>`
      + `</svg></span></span>`;
  }

  Object.assign(T.fn, {
    detectRouteCountry,
    detectRowCountry,
    getCountrySignMeta,
    formatKzTen,
    renderCountrySpeedSign,
    renderCountrySignalSpeedSign,
    renderElSignSvg,
    renderBuSignSvg,
  });

})();