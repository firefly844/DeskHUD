// TSW Companion Frontend Module: Vehicle Database & Train Vmax Resolution
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
  async function loadTrainVmaxLib(force) {
    if (state.game.tsw.trainVmaxLoaded && !force) return;
    state.game.tsw.trainVmaxLoaded = true;
    try {
      const res = await fetch("/api/tsw/train-vmax", { cache: "no-store" });
      if (res.ok) {
        const raw = await res.json();
        if (raw && typeof raw === "object") {
          const overrides = [];
          if (raw.overrides && typeof raw.overrides === "object") {
            for (const [k, v] of Object.entries(raw.overrides)) {
              if (!k || k.startsWith("_")) continue;
              const num = Number(v);
              if (Number.isFinite(num) && num >= 20 && num <= 400) {
                overrides.push({
                  key: k.trim(),
                  low: k.trim().toLowerCase(),
                  norm: k.toUpperCase().replace(/[^A-Z0-9]+/g, ""),
                  vmax: Math.round(num),
                });
              }
            }
          }
          const compileList = (arr) => {
            if (!Array.isArray(arr)) return [];
            const out = [];
            for (const item of arr) {
              if (!item || !item.match) continue;
              const num = Number(item.vmax);
              if (!Number.isFinite(num) || num < 20 || num > 400) continue;
              try {
                out.push({
                  id: String(item.id || ""),
                  name: String(item.name || item.id || item.match),
                  rx: new RegExp(item.match, "i"),
                  vmax: Math.round(num),
                  eraTacho: Boolean(item.eraTacho),
                  eraDialMax: Number(item.eraDialMax || 0),
                });
              } catch (e) {}
            }
            return out;
          };
          state.game.tsw.trainVmaxLib = {
            overrides,
            freightRules: compileList(raw.freightRules),
            trains: compileList(raw.trains),
          };
        }
      }
    } catch (e) {}
  }

  // Comprehensive DB / OEBB / SBB vehicle specs (per single car/vehicle in CurrentFormation)
  const TSW_VEHICLE_DB = [
    // EMUs / DMUs / High-Speed Sets (per car in CurrentFormation!)
    { name: "BR 430",     kind: "emu",     rx: /(?:BR|DB|ET)[_\-\s]*(430|431)(?![0-9])|(?<![0-9])430[_\-](?:A|B|C|M|E|DT)/i, mass: 30, len: 17.1, vmax: 140, brake: { "R+Mg": 60, R: 54, P: 42, PG: 42, G: 34 } },
    { name: "BR 423/422", kind: "emu",     rx: /(?:BR|DB|ET)[_\-\s]*(422|423|424|433)(?![0-9])/i, mass: 26.5, len: 16.85, vmax: 140, brake: { "R+Mg": 52, R: 48, P: 38, PG: 38, G: 30 } },
    { name: "BR 420",     kind: "emu",     rx: /(?:BR|DB|ET)[_\-\s]*(420|421)(?![0-9])/i, mass: 46, len: 22.5, vmax: 120, brake: { "R+Mg": 76, R: 70, P: 54, PG: 54, G: 44 } },
    { name: "BR 425/426", kind: "emu",     rx: /(?:BR|DB|ET)[_\-\s]*(425|426|435)(?![0-9])/i, mass: 29, len: 16.9, vmax: 160, brake: { "R+Mg": 56, R: 48, P: 38, PG: 38, G: 30 } },
    { name: "BR 442",     kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(442|1442|443)(?![0-9])|talent[_\-\s]*2/i, mass: 33, len: 18.0, vmax: 160, brake: { "R+Mg": 64, R: 56, P: 44, PG: 44, G: 36 } },
    { name: "BR 462/463", kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(462|463)(?![0-9])|desiro[_\-\s]*hc|mireo/i, mass: 48, len: 25.5, vmax: 160, brake: { "R+Mg": 92, R: 82, P: 64, PG: 64, G: 50 } },
    { name: "BR 474/481", kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(474|481)(?![0-9])/i, mass: 28, len: 18.0, vmax: 100, brake: { "R+Mg": 46, R: 44, P: 36, PG: 36, G: 28 } },
    { name: "ICE 3",      kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(403|406|407|408)(?![0-9])|ice[_\-\s]*3/i, mass: 51, len: 25.0, vmax: 320, brake: { "R+Mg": 106, R: 94, P: 72, PG: 72, G: 56 } },
    { name: "ICE 4",      kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(412|812)(?![0-9])|ice[_\-\s]*4/i, mass: 56, len: 28.8, vmax: 265, brake: { "R+Mg": 112, R: 98, P: 76, PG: 76, G: 60 } },
    { name: "ICE-T",      kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(411|415)(?![0-9])|ice[_\-\s]*t(?![0-9a-z])/i, mass: 52, len: 26.4, vmax: 230, brake: { "R+Mg": 104, R: 90, P: 70, PG: 70, G: 56 } },
    { name: "ICE 1 TK",   kind: "loco",    rx: /(?:BR|DB)[_\-\s]*401(?![0-9])|ice[_\-\s]*1[_\-\s]*(?:tk|power|loco)/i, mass: 80, len: 20.6, vmax: 280, brake: { "R+Mg": 148, R: 136, P: 104, PG: 104, G: 84 } },
    { name: "ICE 1 Wg",   kind: "pass",    rx: /(?:BR|DB)[_\-\s]*(801|802|803|804)(?![0-9])|ice[_\-\s]*1/i, mass: 52, len: 26.4, vmax: 280, brake: { "R+Mg": 106, R: 88, P: 68, PG: 68, G: 54 } },
    { name: "BR 612",     kind: "emu",     rx: /(?:BR|DB)[_\-\s]*612(?![0-9])/i, mass: 58, len: 25.9, vmax: 160, brake: { "R+Mg": 110, R: 94, P: 74, PG: 74, G: 58 } },
    { name: "BR 628/642", kind: "emu",     rx: /(?:BR|DB)[_\-\s]*(628|928|642|648)(?![0-9])/i, mass: 36, len: 22.5, vmax: 120, brake: { "R+Mg": 64, R: 58, P: 46, PG: 46, G: 36 } },
    { name: "ÖBB 4024",   kind: "emu",     rx: /(?:OEBB|OBB)[_\-\s]*4024(?![0-9])|(?<![0-9])4024(?![0-9])/i, mass: 30, len: 17.5, vmax: 140, brake: { "R+Mg": 58, R: 52, P: 40, PG: 40, G: 32 } },
    { name: "FLIRT 523",  kind: "emu",     rx: /rabe[_\-\s]*523|(?<![0-9])523(?![0-9])|flirt/i, mass: 31, len: 18.5, vmax: 160, brake: { "R+Mg": 60, R: 54, P: 42, PG: 42, G: 34 } },

    // Locomotives
    { name: "BR 182 Taurus", kind: "loco", rx: /(?:BR|DB|OEBB|OBB)[_\-\s]*(182|1116|1216)(?![0-9])|taurus/i, mass: 86, len: 19.3, vmax: 230, brake: { "R+Mg": 150, R: 142, P: 112, PG: 112, G: 92 } },
    { name: "BR 193 Vectron", kind: "loco", rx: /(?:BR|DB|OEBB|OBB|MRCE|RP)[_\-\s]*193(?![0-9])|vectron/i, mass: 87, len: 19.0, vmax: 200, brake: { "R+Mg": 146, R: 140, P: 110, PG: 110, G: 92 } },
    { name: "BR 101/120", kind: "loco",    rx: /(?:BR|DB)[_\-\s]*(101|120)(?![0-9])/i, mass: 84, len: 19.1, vmax: 220, brake: { "R+Mg": 152, R: 145, P: 110, PG: 110, G: 90 } },
    { name: "BR 146",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*146(?![0-9])/i, mass: 84, len: 18.9, vmax: 160, brake: { "R+Mg": 142, R: 136, P: 106, PG: 106, G: 88 } },
    { name: "BR 145",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*145(?![0-9])/i, mass: 80, len: 18.9, vmax: 140, brake: { "R+Mg": 134, R: 128, P: 90, PG: 90, G: 76 } },
    { name: "BR 185/187", kind: "loco",    rx: /(?:BR|DB)[_\-\s]*(185|187|189)(?![0-9])/i, mass: 84, len: 18.9, vmax: 140, brake: { "R+Mg": 140, R: 134, P: 105, PG: 105, G: 88 } },
    { name: "BR 111/112", kind: "loco",    rx: /(?:BR|DB)[_\-\s]*(111|112|114)(?![0-9])/i, mass: 83, len: 16.8, vmax: 160, brake: { "R+Mg": 124, R: 124, P: 96, PG: 96, G: 80 } },
    { name: "BR 110/115", kind: "loco",    rx: /(?:BR|DB)[_\-\s]*(110|115)(?![0-9])/i, mass: 86, len: 16.5, vmax: 140, brake: { "R+Mg": 120, R: 120, P: 94, PG: 94, G: 78 } },
    { name: "BR 143",     kind: "loco",    rx: /(?:BR|DB|DR)[_\-\s]*143(?![0-9])/i, mass: 83, len: 16.6, vmax: 120, brake: { "R+Mg": 114, R: 114, P: 88, PG: 88, G: 72 } },
    { name: "BR 140/139", kind: "loco",    rx: /(?:BR|DB)[_\-\s]*(139|140)(?![0-9])/i, mass: 83, len: 16.5, vmax: 110, brake: { "R+Mg": 108, R: 108, P: 86, PG: 86, G: 72 } },
    { name: "BR 151",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*151(?![0-9])/i, mass: 118, len: 19.5, vmax: 120, brake: { "R+Mg": 142, R: 142, P: 116, PG: 116, G: 96 } },
    { name: "BR 155",     kind: "loco",    rx: /(?:BR|DB|DR)[_\-\s]*155(?![0-9])/i, mass: 123, len: 19.6, vmax: 100, brake: { "R+Mg": 146, R: 146, P: 118, PG: 118, G: 98 } },
    { name: "BR 194/E94", kind: "loco",    rx: /(?:BR|DB|DR)[_\-\s]*(194|E94)(?![0-9])|(?:OEBB|OBB)[_\-\s]*1020(?![0-9])|(?<![A-Z0-9])E94(?![0-9])/i, mass: 119, len: 18.6, vmax: 90, brake: { "R+Mg": 110, R: 110, P: 96, PG: 96, G: 82 } },
    { name: "BR 103",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*103(?![0-9])/i, mass: 114, len: 19.5, vmax: 200, brake: { "R+Mg": 186, R: 176, P: 136, PG: 136, G: 110 } },
    { name: "BR 141",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*141(?![0-9])/i, mass: 67, len: 15.7, vmax: 120, brake: { "R+Mg": 92, R: 92, P: 74, PG: 74, G: 60 } },
    { name: "BR 150",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*150(?![0-9])/i, mass: 128, len: 19.5, vmax: 100, brake: { "R+Mg": 138, R: 138, P: 116, PG: 116, G: 96 } },
    { name: "BR 181",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*181(?![0-9])/i, mass: 84, len: 17.9, vmax: 160, brake: { "R+Mg": 134, R: 130, P: 102, PG: 102, G: 84 } },
    { name: "BR 186",     kind: "loco",    rx: /(?:BR|DB|CBR|NS|SNCB|TRAXX)[_\-\s]*186(?![0-9])/i, mass: 85, len: 18.9, vmax: 140, brake: { "R+Mg": 140, R: 134, P: 105, PG: 105, G: 88 } },
    { name: "ÖBB 1042/1144", kind: "loco", rx: /(?:OEBB|OBB)[_\-\s]*(1042|1142|1044|1144)(?![0-9])/i, mass: 84, len: 16.1, vmax: 160, brake: { "R+Mg": 136, R: 132, P: 104, PG: 104, G: 86 } },
    { name: "SBB Re 420/460", kind: "loco", rx: /(?:SBB|RE)[_\-\s]*(420|460)(?![0-9])/i, mass: 84, len: 18.5, vmax: 200, brake: { "R+Mg": 144, R: 136, P: 106, PG: 106, G: 86 } },
    { name: "BR 218",     kind: "loco",    rx: /(?:BR|DB)[_\-\s]*218(?![0-9])/i, mass: 80, len: 16.4, vmax: 140, brake: { "R+Mg": 112, R: 112, P: 84, PG: 84, G: 68 } },
    { name: "BR 232",     kind: "loco",    rx: /(?:BR|DB|DR)[_\-\s]*232(?![0-9])/i, mass: 123, len: 20.8, vmax: 120, brake: { "R+Mg": 144, R: 144, P: 116, PG: 116, G: 96 } },
    { name: "BR 204/294", kind: "loco",    rx: /(?:BR|DB|DR)[_\-\s]*(204|294)(?![0-9])/i, mass: 65, len: 14.3, vmax: 100, brake: { "R+Mg": 78, R: 78, P: 68, PG: 68, G: 56 } },
    { name: "BR 363 V60", kind: "loco",    rx: /(?:BR|DB)[_\-\s]*(363|365)(?![0-9])|(?<![A-Z0-9])V60(?![0-9])/i, mass: 49, len: 10.5, vmax: 60, brake: { "R+Mg": 52, R: 52, P: 48, PG: 48, G: 40 } },
    { name: "Vossloh G6", kind: "loco",    rx: /vossloh[_\-\s]*g6|(?<![A-Z0-9])G6[_\-\s]/i, mass: 66, len: 10.8, vmax: 80, brake: { "R+Mg": 76, R: 76, P: 68, PG: 68, G: 56 } },

    // Passenger Coaches
    { name: "Dosto",      kind: "pass",    rx: /dosto|dabpza|dbpza|dbpbzfa|dabpbzfa|dabuzfa|dbuza/i, mass: 56, len: 26.8, vmax: 160, brake: { "R+Mg": 102, R: 82, P: 64, PG: 64, G: 50 } },
    { name: "IC-Wagen",   kind: "pass",    rx: /avmz|bpmz|bvmz|bimz|bimdzf|arkimbz|bpmbdzf|bpmmbdzf|bvmsz|apmz|ic[_\-](?:coach|car|cab)|eurofima|bmz|amz/i, mass: 48, len: 26.4, vmax: 200, brake: { "R+Mg": 92, R: 68, P: 54, PG: 54, G: 44 } },
    { name: "n-Wagen",    kind: "pass",    rx: /bnrdzf|bndzf|abn|bnrz|nwagen|n_wagen|silberling|mintling|wittenberger|karlsruher|bybdzf|aby|byu/i, mass: 36, len: 26.4, vmax: 140, brake: { "R+Mg": 56, R: 52, P: 40, PG: 40, G: 32 } },
    { name: "m-Wagen",    kind: "pass",    rx: /bm23[0-9]|am20[0-9]|abm22[0-9]|bdms27[0-9]|m_wagen|mwagen/i, mass: 42, len: 26.4, vmax: 160, brake: { "R+Mg": 82, R: 66, P: 50, PG: 50, G: 40 } },
    { name: "Umbauwagen", kind: "pass",    rx: /b3yg|b4yg|ab3yg|bd3yg|by3g|umbauwagen/i, mass: 28, len: 19.5, vmax: 100, brake: { "R+Mg": 40, R: 38, P: 32, PG: 32, G: 26 } },

    // Freight Wagons (with empty + loaded weights! 2-axle wagons BEFORE 4-axle wagons)
    { name: "Ucs 908",      kind: "freight", axles: 2, rx: /ucs[_\-\s]*90[89]|(?<![a-z])ucs[_\-\s]*\d/i, massEmpty: 11.2, massLoaded: 40, len: 8.6, vmax: 100, brakeEmpty: { P: 15, PG: 15, G: 13 }, brakeLoaded: { P: 30, PG: 30, G: 25 } },
    { name: "Kbs 442",      kind: "freight", axles: 2, rx: /kbs|klms|(?<![a-z])kls(?![a-z])/i, massEmpty: 12.8, massLoaded: 40, len: 13.9, vmax: 100, brakeEmpty: { P: 16, PG: 16, G: 14 }, brakeLoaded: { P: 31, PG: 31, G: 26 } },
    { name: "Gs/Gbs/Hbis",  kind: "freight", axles: 2, rx: /(?:^|[^a-z])(?:gbs|gms|gs|glms|hbis|hbillns|hbikks|tbis)(?:[_\-\s]*\d|(?![a-z]))/i, massEmpty: 11.5, massLoaded: 38, len: 10.6, vmax: 100, brakeEmpty: { P: 15, PG: 15, G: 13 }, brakeLoaded: { P: 29, PG: 29, G: 24 } },
    { name: "Fcs/Tdgs/Es",  kind: "freight", axles: 2, rx: /(?:^|[^a-z])(?:fcs|fc|tdgs|tds|omm|om|es|rmms)(?:[_\-\s]*\d|(?![a-z]))/i, massEmpty: 12.5, massLoaded: 40, len: 10.0, vmax: 100, brakeEmpty: { P: 16, PG: 16, G: 13 }, brakeLoaded: { P: 30, PG: 30, G: 25 } },
    { name: "Zcs/Zs",       kind: "freight", axles: 2, rx: /(?:^|[^a-z])(?:zcs|zces|zs)(?:[_\-\s]*\d|(?![a-z]))/i, massEmpty: 13.5, massLoaded: 40, len: 10.2, vmax: 100, brakeEmpty: { P: 16, PG: 16, G: 14 }, brakeLoaded: { P: 30, PG: 30, G: 25 } },

    { name: "Shimmns",    kind: "freight", rx: /shimmns|sahimms|shimms/i, massEmpty: 23, massLoaded: 80, len: 12.0, vmax: 100, brakeEmpty: { P: 27, PG: 27, G: 22 }, brakeLoaded: { P: 54, PG: 54, G: 46 } },
    { name: "Habbiins",   kind: "freight", rx: /habbiins|habbins|hbbillns|habis/i, massEmpty: 26, massLoaded: 76, len: 21.7, vmax: 100, brakeEmpty: { P: 30, PG: 30, G: 25 }, brakeLoaded: { P: 56, PG: 56, G: 46 } },
    { name: "Zacns",      kind: "freight", rx: /zacns|zans|zags|zas|tank/i, massEmpty: 24, massLoaded: 84, len: 16.5, vmax: 100, brakeEmpty: { P: 28, PG: 28, G: 23 }, brakeLoaded: { P: 58, PG: 58, G: 48 } },
    { name: "Falns",      kind: "freight", rx: /falns|fals|facns|tadgs|tads|hopper/i, massEmpty: 25, massLoaded: 85, len: 12.5, vmax: 100, brakeEmpty: { P: 28, PG: 28, G: 23 }, brakeLoaded: { P: 56, PG: 56, G: 46 } },
    { name: "Sggrss/Sdggmrss", kind: "freight", rx: /sggrss|sggmrss|sdggmrss|sdggmrs/i, articulatedParts: 2, massEmpty: 14, massLoaded: 41, len: 13.4, vmax: 100, brakeEmpty: { P: 16, PG: 16, G: 13 }, brakeLoaded: { P: 33, PG: 33, G: 26 } },
    { name: "Sgnss/Sgns", kind: "freight", rx: /sgnss|sgns|lgns|sgs|rgs|container|intermodal|wellcar/i, massEmpty: 20, massLoaded: 68, len: 19.6, vmax: 100, brakeEmpty: { P: 24, PG: 24, G: 20 }, brakeLoaded: { P: 54, PG: 54, G: 44 } },
    { name: "Roos/Res",   kind: "freight", rx: /roos|snps|rils|res(?![a-z])|flat|timber|stake/i, massEmpty: 24, massLoaded: 76, len: 19.9, vmax: 100, brakeEmpty: { P: 28, PG: 28, G: 23 }, brakeLoaded: { P: 54, PG: 54, G: 44 } },
    { name: "Eanos",      kind: "freight", rx: /eanos|eaos|eanox/i, massEmpty: 23, massLoaded: 80, len: 15.7, vmax: 100, brakeEmpty: { P: 27, PG: 27, G: 22 }, brakeLoaded: { P: 54, PG: 54, G: 45 } },
    { name: "Laaers",     kind: "freight", rx: /laaers|laaeers|laeks|hccrrs|autotransport|carcarrier/i, articulatedParts: 2, massEmpty: 14, massLoaded: 25, len: 15.5, vmax: 100, brakeEmpty: { P: 15, PG: 15, G: 13 }, brakeLoaded: { P: 25, PG: 25, G: 21 } },
    { name: "Hiirrs/Laails", kind: "freight", rx: /hiirrs|laails/i, articulatedParts: 2, massEmpty: 13, massLoaded: 36, len: 14.2, vmax: 100, brakeEmpty: { P: 15, PG: 15, G: 12 }, brakeLoaded: { P: 28, PG: 28, G: 23 } },
    { name: "Uacns",      kind: "freight", rx: /uacns|uacs|silo/i, massEmpty: 23, massLoaded: 82, len: 15.5, vmax: 100, brakeEmpty: { P: 27, PG: 27, G: 22 }, brakeLoaded: { P: 56, PG: 56, G: 46 } },
  ];

  function matchVehicleSpec(clsName, detail, idx) {
    const raw = String(clsName || "").trim();
    if (!raw) return null;
    for (const v of TSW_VEHICLE_DB) {
      if (v.rx.test(raw)) return v;
    }
    const low = raw.toLowerCase();
    const isFreightDetail = Boolean(detail && (detail.hasCargoApi || Number(detail.cargoMassT || 0) > 0.05 || (idx > 0 && Number(detail.axleCount || 0) === 2)));
    if (isFreightDetail || /freight|cargo|wagon|gueter|goods|hopper|tank|flat|coil|container/.test(low)) {
      const axles = detail ? Number(detail.axleCount || 0) : 0;
      const lenM = detail ? Number(detail.lengthM || 0) : 0;
      if (detail && (axles === 2 || (axles === 0 && lenM > 0 && lenM <= 14.5))) {
        return { name: "Güterwagen (2-achs.)", kind: "freight", axles: 2, massEmpty: 12.0, massLoaded: 40, len: lenM > 2 ? lenM : 11.0, vmax: 100, brakeEmpty: { P: 16, PG: 16, G: 13 }, brakeLoaded: { P: 30, PG: 30, G: 25 } };
      }
      return { name: "Güterwagen", kind: "freight", axles: 4, massEmpty: 23.0, massLoaded: 80, len: (detail && lenM > 2) ? lenM : 16.5, vmax: 100, brakeEmpty: { P: 27, PG: 27, G: 22 }, brakeLoaded: { P: 54, PG: 54, G: 45 } };
    }
    if (/coach|wagen|car|cabcar|steuerwagen|passenger/.test(low)) {
      return { name: "Reisezugwg", kind: "pass", mass: 46, len: 26.4, vmax: 160, brake: { "R+Mg": 76, R: 68, P: 52, PG: 52, G: 42 } };
    }
    return { name: extractLocoOverrideKey(raw) || "Fahrzeug", kind: "loco", mass: 78, len: 18.5, vmax: 160, brake: { "R+Mg": 124, R: 118, P: 94, PG: 94, G: 78 } };
  }

  function analyzeFormationVehicles(tsw, freightLoad, forcedBmode) {
    if (!tsw) return null;
    const rawList = Array.isArray(tsw.formationVehicles) ? tsw.formationVehicles.filter(Boolean) : [];
    const details = Array.isArray(tsw.formationVehicleDetails) ? tsw.formationVehicleDetails : [];
    const fallbackLoco = (!rawList.length && tsw.locoName && !/^ModelChildActorComponent/i.test(tsw.locoName))
      ? [tsw.locoName]
      : [];
    const list = rawList.length ? rawList : fallbackLoco;
    if (!list.length) return null;

    const loadMode = freightLoad || "auto"; // auto | loaded | half | empty
    const loadFrac = loadMode === "empty" ? 0 : (loadMode === "half" ? 0.5 : 1);
    const specs = list.map((c, idx) => ({ cls: c, detail: details[idx] || null, spec: matchVehicleSpec(c, details[idx] || null, idx) }));

    const computeFreightItem = (it, bmKey) => {
      const sp = it.spec;
      const emptyM = Number(sp.massEmpty || 12);
      const fullM = Math.max(emptyM + 5, Number(sp.massLoaded || 40));
      const bEmpty = (sp.brakeEmpty && sp.brakeEmpty[bmKey]) || 16;
      const bLoaded = (sp.brakeLoaded && sp.brakeLoaded[bmKey]) || 32;
      if (loadMode === "auto" && it.detail && it.detail.hasCargoApi) {
        const cargoT = Math.max(0, Number(it.detail.cargoMassT || 0));
        const mass = emptyM + cargoT;
        const hasLoadPct = it.detail.cargoLoad !== null && it.detail.cargoLoad !== undefined && it.detail.cargoLoad !== "";
        const cargoLoadNum = hasLoadPct ? Number(it.detail.cargoLoad) : -1;
        const loadFracItem = it.detail.isCargoEmpty
          ? 0
          : (Number.isFinite(cargoLoadNum) && cargoLoadNum >= 0
              ? Math.min(1, cargoLoadNum)
              : Math.min(1, cargoT / Math.max(10, fullM - emptyM)));
        const brake = bEmpty + loadFracItem * (bLoaded - bEmpty);
        return { mass, brake, usedLiveCargo: true };
      }
      const mass = emptyM + loadFrac * (fullM - emptyM);
      const brake = bEmpty + loadFrac * (bLoaded - bEmpty);
      return { mass, brake, usedLiveCargo: false };
    };

    let locoCount = 0;
    let emuCount = 0;
    let passCount = 0;
    let freightCount = 0;
    let effectiveVehicleCount = 0;
    let minVmax = 999;
    let minFreightVmax = 999;
    const countsByName = new Map();

    for (const item of specs) {
      const sp = item.spec;
      if (!sp) continue;
      const unitWeight = 1 / (sp.articulatedParts || 1);
      effectiveVehicleCount += unitWeight;
      countsByName.set(sp.name, (countsByName.get(sp.name) || 0) + unitWeight);
      if (sp.kind === "loco") locoCount++;
      else if (sp.kind === "emu") emuCount++;
      else if (sp.kind === "pass") passCount++;
      else if (sp.kind === "freight") {
        freightCount += unitWeight;
        if (sp.vmax > 0 && sp.vmax < minFreightVmax) minFreightVmax = sp.vmax;
      }
      if (sp.vmax > 0 && sp.vmax < minVmax) minVmax = sp.vmax;
    }

    // Pick authentic default brake mode if not forced (DB Ril 915.01: Wagenzugmasse > 1200 t -> G, else P / PG)
    let bmode = forcedBmode || "";
    if (!bmode) {
      if (freightCount > 0) {
        const estWagonMass = specs.reduce((s, it) => s + (it.spec && it.spec.kind === "freight"
          ? computeFreightItem(it, "PG").mass
          : 0), 0);
        bmode = (estWagonMass > 1200) ? "G" : "PG";
      } else if (emuCount > 0 || (passCount > 0 && minVmax >= 160)) {
        bmode = "R+Mg";
      } else {
        bmode = "R";
      }
    }

    let estMassT = 0;
    let estBrakeT = 0;
    let estLenM = 0;
    let usedLiveCargo = false;
    for (const item of specs) {
      const sp = item.spec;
      if (!sp) continue;
      estLenM += (item.detail && Number(item.detail.lengthM || 0) > 2) ? Number(item.detail.lengthM) : (sp.len || 18);
      if (sp.kind === "freight") {
        const bmKey = (bmode === "G") ? "G" : "PG";
        const cf = computeFreightItem(item, bmKey);
        estMassT += cf.mass;
        estBrakeT += cf.brake;
        if (cf.usedLiveCargo) usedLiveCargo = true;
      } else {
        estMassT += sp.mass || 50;
        const bTable = sp.brake || {};
        estBrakeT += bTable[bmode] || bTable.R || bTable.P || Math.round((sp.mass || 50) * 1.15);
      }
    }

    const liveLenM = Number(tsw.formationLengthM || 0);
    const liveMassT = Number(tsw.formationMassT || 0);
    const usedLiveLen = liveLenM >= 10;
    const usedLiveMass = liveMassT >= 20;
    const totalLenM = usedLiveLen ? liveLenM : estLenM;
    let totalMassT = usedLiveMass ? liveMassT : estMassT;
    let totalBrakeT = estBrakeT;
    if (usedLiveMass && estMassT > 10) {
      // Scale brake weight proportionally within realistic Lastwechsel bounds if TSW gave live mass
      const ratio = Math.max(0.55, Math.min(1.45, totalMassT / estMassT));
      totalBrakeT = estBrakeT * ratio;
    }

    let effVmax = (minVmax < 999) ? minVmax : 160;
    if (Number(tsw.formationMaxSpeedKmh || 0) >= 20) {
      effVmax = Math.min(effVmax, Math.round(Number(tsw.formationMaxSpeedKmh)));
    }
    if (bmode === "G" && effVmax > 90) effVmax = 90;

    const parts = [];
    countsByName.forEach((cnt, nm) => {
      const dispCnt = Math.round(cnt * 10) / 10;
      parts.push(`${dispCnt}× ${nm}`);
    });
    const effDispCount = Math.round(effectiveVehicleCount * 10) / 10;
    const summaryText = `TSW Live (${effDispCount} Fzg${usedLiveLen ? " · Länge TSW" : ""}${usedLiveMass ? " · Masse TSW" : ""}${usedLiveCargo ? " · Ladung TSW" : ""}): ${parts.join(" + ")}`;

    return {
      vehicleCount: effDispCount,
      hasFormationList: rawList.length > 0,
      locoCount,
      emuCount,
      passCount,
      freightCount,
      bmode,
      mass: Math.round(totalMassT),
      brakeMass: Math.round(totalBrakeT),
      length: Math.round(totalLenM),
      vmax: Math.round(effVmax),
      freightWagonVmax: minFreightVmax < 999 ? minFreightVmax : 0,
      usedLiveLen,
      usedLiveMass,
      usedLiveCargo,
      summaryText,
    };
  }

  function extractLocoOverrideKey(locoName) {
    const raw = String(locoName || "").trim();
    if (!raw || /^ModelChildActorComponent/i.test(raw)) return "";
    const first = raw.split("|")[0].trim();
    let m = first.match(/(?:BR|ET|VT)[_\-\s]*(\d{3,4})(?![0-9])/i);
    if (m) return `BR${m[1]}`;
    m = first.match(/(?:OEBB|OBB)[_\-\s]*(\d{4})(?![0-9])/i);
    if (m) return `OEBB${m[1]}`;
    m = first.match(/RABE[_\-\s]*(\d{3})(?![0-9])/i);
    if (m) return `RABE${m[1]}`;
    m = first.match(/ICE[_\-\s]*([1-4T])(?![0-9A-Z])/i);
    if (m) return `ICE${m[1].toUpperCase()}`;
    m = first.match(/(?:DB|DR)[_\-\s]*(\d{3})(?![0-9])/i);
    if (m) return `BR${m[1]}`;
    if (/VOSSLOH[_\-\s]*G6/i.test(first)) return "VOSSLOHG6";
    return first.replace(/_C$/i, "").replace(/_\d+$/, "").trim();
  }

  function matchOverrideEntry(ov, rawStr, lowStr, normStr) {
    if (!rawStr) return false;
    if (lowStr.includes(ov.low) || (ov.norm.length >= 3 && normStr.includes(ov.norm))) return true;
    const brM = ov.norm.match(/^BR(\d{3,4})$/);
    if (brM) {
      const rx = new RegExp(`(?:BR|DB|ET|DR|VT)[_\\-\\s]*${brM[1]}(?![0-9])`, "i");
      if (rx.test(rawStr)) return true;
    }
    return false;
  }

  function resolveTrainVmax(tsw) {
    const empty = { vmax: 0, source: "none", fromOverride: false, fromSession: false, fromFreight: false, matchedOverrideKey: "", eraTacho: false, eraDialMax: 0 };
    if (!tsw) return empty;
    const tswCfg = state.game.tsw;
    const lib = tswCfg.trainVmaxLib;
    const loco = String(tsw.locoName || "").trim();
    const svc = String(tsw.serviceName || "").trim();
    const locoLow = loco.toLowerCase();
    const svcLow = svc.toLowerCase();
    const normLoco = loco.toUpperCase().replace(/[^A-Z0-9]+/g, "");
    const normSvc = svc.toUpperCase().replace(/[^A-Z0-9]+/g, "");
    const haystack = `${loco} ${svc}`.trim();
    const tswVmax = Number(tsw.trainMaxSpeedKmh || 0);

    // Match train class hardware metadata (e.g. ERA CSG vs. classic MFA needle) independently of Vmax/overrides!
    let matchedTrainClass = null;
    if (lib && haystack) {
      for (const tr of lib.trains) {
        if ((loco && tr.rx.test(loco)) || tr.rx.test(haystack)) {
          matchedTrainClass = tr;
          break;
        }
      }
    }
    const eraTacho = Boolean(matchedTrainClass && matchedTrainClass.eraTacho);
    const eraDialMax = matchedTrainClass ? Number(matchedTrainClass.eraDialMax || 0) : 0;

    // Auto-reset temporary "Nur für diese Fahrt" cap when switching train or service!
    const runKey = `${extractLocoOverrideKey(loco) || loco}|${svc}`;
    if (tswCfg.sessionVmaxKmh > 0 && tswCfg.sessionVmaxKey && runKey !== "|" && tswCfg.sessionVmaxKey !== runKey) {
      tswCfg.sessionVmaxKmh = 0;
      tswCfg.sessionVmaxKey = "";
    }

    // 0. Active temporary session cap ("Nur für diese Fahrt", e.g. freight wagons limited to 90/100/120 on a 230 Taurus)
    if (tswCfg.sessionVmaxKmh >= 20) {
      return {
        vmax: Math.round(tswCfg.sessionVmaxKmh),
        source: "fahrt",
        fromOverride: true,
        fromSession: true,
        fromFreight: false,
        matchedOverrideKey: "",
        eraTacho,
        eraDialMax,
      };
    }

    let vmax = 0;
    let source = "none";
    let fromOverride = false;
    let fromFreight = false;
    let matchedOverrideKey = "";

    if (lib) {
      // 1. Service-specific manual override (e.g. "DGS 43120": 120) always wins directly
      for (const ov of lib.overrides) {
        if (matchOverrideEntry(ov, svc, svcLow, normSvc)) {
          return { vmax: ov.vmax, source: `override:${ov.key}`, fromOverride: true, fromSession: false, fromFreight: false, matchedOverrideKey: ov.key, eraTacho, eraDialMax };
        }
      }
      // 2. Locomotive-level manual override (e.g. "BR430": 140) overrides TSW & built-in trains
      for (const ov of lib.overrides) {
        if (matchOverrideEntry(ov, loco, locoLow, normLoco)) {
          vmax = ov.vmax;
          source = `override:${ov.key}`;
          fromOverride = true;
          matchedOverrideKey = ov.key;
          break;
        }
      }
      // 3. Built-in train-vmax.json library (only if no explicit loco override matched)
      if (vmax <= 0 && matchedTrainClass) {
        vmax = matchedTrainClass.vmax;
        source = `lib:${matchedTrainClass.name}`;
      }
      // 4. Freight service rules (caps e.g. Taurus 230 / Vectron 200 on DGS/EZ/FZ/GM/KT freight services!)
      if (svc) {
        for (const fr of lib.freightRules) {
          if (fr.rx.test(svc)) {
            if (vmax <= 0 || fr.vmax < vmax) {
              vmax = fr.vmax;
              source = `freight:${fr.name}`;
              fromFreight = true;
            }
            break;
          }
        }
      }
      // 4b. Formation freight wagon detection (works even in Free Roam without service number!)
      if (!fromFreight && Array.isArray(tsw.formationVehicles) && tsw.formationVehicles.length >= 2) {
        const fInfo = analyzeFormationVehicles(tsw, tswCfg.zdeFreightLoad || "auto");
        if (fInfo && fInfo.freightCount > 0 && fInfo.freightWagonVmax > 0) {
          if (vmax <= 0 || fInfo.freightWagonVmax < vmax) {
            vmax = fInfo.freightWagonVmax;
            source = `freight:Waggons (${fInfo.freightCount})`;
            fromFreight = true;
          }
        }
      }
    }

    // 5. Combine with TSW formation/loco Vmax (unless an explicit user override matched, which always wins!)
    if (!fromOverride && tswVmax >= 30) {
      if (vmax <= 0 || tswVmax < vmax) {
        vmax = Math.round(tswVmax);
        source = "tsw";
      }
    }

    return { vmax, source, fromOverride, fromSession: false, fromFreight, matchedOverrideKey, eraTacho, eraDialMax };
  }

  function renderZdeVmaxBar(rawTsw) {
    const tswCfg = state.game.tsw;
    const tsw = rawTsw || (state.data && state.data.games && state.data.games.tsw) || null;
    const locoEl = $("zde-vmax-loco");
    const badgeEl = $("zde-vmax-badge");
    const valEl = $("zde-vmax-val");
    const saveBtn = $("btn-zde-vmax-save-br");
    const autoBtn = $("btn-zde-vmax-auto");
    if (!locoEl || !badgeEl || !valEl) return;

    const locoKey = extractLocoOverrideKey(tsw && tsw.locoName);
    const svc = String((tsw && tsw.serviceName) || "").trim();
    const svcDisp = (svc && svc.toLowerCase() !== "none") ? svc : "";
    const info = resolveTrainVmax(tsw);
    const hasNote = Boolean(tswCfg.vmaxStatusNote && Date.now() < (tswCfg.vmaxStatusUntil || 0));

    locoEl.textContent = locoKey
      ? `Lok: ${locoKey}${svcDisp ? ` · ${svcDisp}` : ""}`
      : (svcDisp ? `Zug: ${svcDisp}` : "Lok: nicht erkannt");

    valEl.textContent = info.vmax > 0 ? `${info.vmax} km/h` : "Auto";

    badgeEl.className = "zde-vmax-badge";
    if (hasNote) {
      badgeEl.textContent = tswCfg.vmaxStatusNote;
      badgeEl.classList.add("is-saved");
    } else if (info.fromSession) {
      badgeEl.textContent = `Nur Fahrt · ${info.vmax}`;
      badgeEl.classList.add("is-session");
    } else if (info.fromOverride && info.matchedOverrideKey) {
      badgeEl.textContent = `BR gespeichert · ${info.vmax}`;
      badgeEl.classList.add("is-saved");
    } else if (info.fromFreight) {
      badgeEl.textContent = `Güterzug · ${info.vmax}`;
      badgeEl.classList.add("is-freight");
    } else if (info.vmax > 0) {
      badgeEl.textContent = `Auto · ${info.vmax}`;
    } else {
      badgeEl.textContent = "Auto (PZB)";
    }

    document.querySelectorAll("#zde-vmax-quick .zde-vchip").forEach((btn) => {
      const v = Number(btn.dataset.tvmax || 0);
      const isMatch = info.vmax > 0 && v === info.vmax;
      btn.classList.toggle("active", Boolean(isMatch && (info.fromSession || info.fromFreight)));
      btn.classList.toggle("is-saved-active", Boolean(isMatch && !info.fromSession && info.fromOverride));
    });

    if (saveBtn) {
      saveBtn.textContent = locoKey ? `Für ${locoKey} speichern` : "Für BR speichern";
      saveBtn.disabled = !(locoKey && info.vmax >= 20);
    }
    if (autoBtn) {
      autoBtn.classList.remove("is-danger");
      if (tswCfg.sessionVmaxKmh > 0) {
        autoBtn.textContent = "Fahrt-Cap aus";
        autoBtn.disabled = false;
      } else if (info.matchedOverrideKey) {
        autoBtn.textContent = `${info.matchedOverrideKey} löschen`;
        autoBtn.classList.add("is-danger");
        autoBtn.disabled = false;
      } else {
        autoBtn.textContent = "Auto";
        autoBtn.disabled = true;
      }
    }
  }

  Object.assign(T.fn, {
    loadTrainVmaxLib,
    matchVehicleSpec,
    analyzeFormationVehicles,
    extractLocoOverrideKey,
    matchOverrideEntry,
    resolveTrainVmax,
    renderZdeVmaxBar,
  });

})();