// TSW Companion Frontend Module: Zugdaten-Rechner (ZDE) & Vmax Overrides
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
    // Expert Lok Zugdaten-Rechner (DB PZB 90 / LZB80E ZDE)
    const ZDE_LOCOS = {
      br101: { name: "BR 101", mass: 84, len: 19.1, vmax: 220, brake: { "R+Mg": 152, R: 145, P: 110, PG: 110, G: 90 } },
      br193: { name: "BR 193 Vectron", mass: 87, len: 19.0, vmax: 200, brake: { "R+Mg": 146, R: 140, P: 110, PG: 110, G: 92 } },
      br146: { name: "BR 146 / 185", mass: 84, len: 18.9, vmax: 160, brake: { "R+Mg": 142, R: 136, P: 106, PG: 106, G: 88 } },
      br111: { name: "BR 111 / 110", mass: 83, len: 16.8, vmax: 160, brake: { "R+Mg": 124, R: 124, P: 96, PG: 96, G: 80 } },
      br218: { name: "BR 218", mass: 80, len: 16.4, vmax: 140, brake: { "R+Mg": 112, R: 112, P: 84, PG: 84, G: 68 } },
    };
    const ZDE_CARS = {
      ic: { name: "IC-Wagen", mass: 48, len: 26.4, vmax: 200, brake: { "R+Mg": 92, R: 68, P: 54, PG: 54, G: 44 } },
      dosto: { name: "Dosto", mass: 56, len: 26.8, vmax: 160, brake: { "R+Mg": 102, R: 82, P: 64, PG: 64, G: 50 } },
      nwagen: { name: "n-Wagen", mass: 36, len: 26.4, vmax: 140, brake: { "R+Mg": 56, R: 52, P: 40, PG: 40, G: 32 } },
      g_empty: { name: "Güterw. leer", mass: 22, len: 15.0, vmax: 120, brake: { "R+Mg": 28, R: 28, P: 26, PG: 26, G: 22 } },
      g_loaded: { name: "Güterw. beladen", mass: 72, len: 15.0, vmax: 100, brake: { "R+Mg": 54, R: 54, P: 50, PG: 50, G: 42 } },
    };
    const ZDE_PRESETS = {
      ic7: { loco: "br101", car: "ic", cars: 7, bmode: "R+Mg" },
      ic9: { loco: "br101", car: "ic", cars: 9, bmode: "R+Mg" },
      ic11: { loco: "br101", car: "ic", cars: 11, bmode: "R+Mg" },
      dosto5: { loco: "br146", car: "dosto", cars: 5, bmode: "R" },
      freightP: { loco: "br193", car: "g_loaded", cars: 20, bmode: "PG" },
      freightG: { loco: "br146", car: "g_loaded", cars: 24, bmode: "G" },
      lz101: { loco: "br101", car: "ic", cars: 0, bmode: "R" },
    };

    const zde = (() => {
      const def = { bmode: "R+Mg", mass: 420, brakeMass: 796, length: 204, vmax: 200, loco: "br101", car: "ic", cars: 7 };
      try {
        const saved = JSON.parse(localStorage.getItem("xeneon_zde_v1") || "null");
        if (saved && typeof saved === "object") return Object.assign(def, saved);
      } catch (e) {}
      return def;
    })();

    function saveZde() {
      try {
        localStorage.setItem("xeneon_zde_v1", JSON.stringify({
          bmode: zde.bmode, mass: zde.mass, brakeMass: zde.brakeMass, length: zde.length, vmax: zde.vmax,
          loco: zde.loco, car: zde.car, cars: zde.cars,
        }));
      } catch (e) {}
    }

    function syncAutoZdeFromTsw(rawTsw, force, keepBmode) {
      const tswCfg = state.game.tsw;
      const tsw = rawTsw || (state.data && state.data.games && state.data.games.tsw) || null;
      if (!tsw || !tsw.apiConnected) return false;
      const vehs = Array.isArray(tsw.formationVehicles) ? tsw.formationVehicles : [];
      const sig = `${vehs.join(",")}|${Math.round(Number(tsw.formationLengthM || 0))}|${Math.round(Number(tsw.formationMassT || 0))}|${Math.round(Number(tsw.formationCargoMassT || 0) * 10) / 10}|${Math.round(Number(tsw.formationMaxSpeedKmh || 0))}|${tsw.locoName || ""}`;
      if (!force && (!vehs.length && !tsw.locoName)) return false;
      if (!force && sig === tswCfg.zdeLastFormSig) return false;

      const info = fn.analyzeFormationVehicles(tsw, tswCfg.zdeFreightLoad || "auto", keepBmode ? zde.bmode : "");
      if (!info) return false;

      tswCfg.zdeLastFormSig = sig;
      tswCfg.zdeAutoSynced = true;
      tswCfg.zdeAutoSummary = info.summaryText;
      zde.bmode = info.bmode;
      zde.mass = info.mass;
      zde.brakeMass = info.brakeMass;
      zde.length = info.length;
      const tv = fn.resolveTrainVmax(tsw);
      zde.vmax = (tv.vmax >= 40) ? Math.min(tv.vmax, info.vmax) : info.vmax;
      if (zde.bmode === "G" && zde.vmax > 90) zde.vmax = 90;
      renderZdeCalculator();
      return true;
    }
    state.game.tsw._syncAutoZde = syncAutoZdeFromTsw;

    function applyConsistToZde(keepBmode = true) {
      state.game.tsw.zdeAutoSynced = false;
      state.game.tsw.zdeAutoSummary = "";
      const loco = ZDE_LOCOS[zde.loco] || ZDE_LOCOS.br101;
      const car = ZDE_CARS[zde.car] || ZDE_CARS.ic;
      const n = Math.max(0, Math.min(60, Math.round(Number(zde.cars) || 0)));
      zde.cars = n;
      const bm = keepBmode ? zde.bmode : "R+Mg";
      const locoBr = loco.brake[bm] || loco.brake.R;
      const carBr = car.brake[bm] || car.brake.P;
      zde.mass = Math.round(loco.mass + n * car.mass);
      zde.brakeMass = Math.round(locoBr + n * carBr);
      zde.length = Math.round(loco.len + n * car.len);
      zde.vmax = n > 0 ? Math.min(loco.vmax, car.vmax) : Math.min(160, loco.vmax);
      if (zde.bmode === "G" && zde.vmax > 90) zde.vmax = 90;
    }

    function applyZdePreset(key) {
      const p = ZDE_PRESETS[key];
      if (!p) return;
      zde.loco = p.loco;
      zde.car = p.car;
      zde.cars = p.cars;
      zde.bmode = p.bmode;
      applyConsistToZde(true);
      if (p.vmax) zde.vmax = p.vmax;
      renderZdeCalculator();
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    }

    function renderZdeCalculator() {
      state.game.tsw._zdeBmode = zde.bmode;
      const braMap = {
        "R+Mg": { code: 9, sub: H.t("tsw.zde.bra9") },
        R: { code: 8, sub: H.t("tsw.zde.bra8") },
        P: { code: 6, sub: H.t("tsw.zde.bra6") },
        PG: { code: 4, sub: H.t("tsw.zde.bra4") },
        G: { code: 2, sub: H.t("tsw.zde.bra2") },
      };
      const braInfo = braMap[zde.bmode] || braMap["R+Mg"];
      const safeMass = Math.max(10, Number(zde.mass) || 100);
      const safeBrake = Math.max(5, Number(zde.brakeMass) || 50);
      const safeLen = Math.max(10, Number(zde.length) || 20);
      const safeVmax = Math.max(40, Math.min(300, Number(zde.vmax) || 100));

      const brhRaw = Math.floor((safeBrake / safeMass) * 100);
      const brhZde = Math.min(250, Math.floor(brhRaw / 10) * 10);
      const zlRounded = Math.ceil(safeLen / 10) * 10;
      const zlLzbCode = String(Math.round(zlRounded / 10)).padStart(3, "0");
      const vmzStep = Math.floor(safeVmax / 10) * 10;

      let zugart = "O";
      let zugartLm = "85";
      let zugartDesc = H.t("tsw.zde.upperDesc");
      let zugartCls = "is-o";
      if (zde.bmode === "G" || brhRaw <= 65) {
        zugart = "U";
        zugartLm = "55";
        zugartDesc = zde.bmode === "G" ? H.t("tsw.zde.gAlwaysU") : "BRH ≤ 65";
        zugartCls = "is-u";
      } else if (brhRaw <= 110) {
        zugart = "M";
        zugartLm = "70";
        zugartDesc = "BRH 66–110";
        zugartCls = "is-m";
      }

      if ($("zde-out-bra")) $("zde-out-bra").textContent = String(braInfo.code);
      if ($("zde-out-bra-sub")) $("zde-out-bra-sub").textContent = braInfo.sub;
      if ($("zde-out-brh")) $("zde-out-brh").textContent = String(brhZde);
      if ($("zde-out-brh-sub")) $("zde-out-brh-sub").textContent = `${brhRaw}% · ${safeBrake}/${safeMass} t`;
      if ($("zde-out-zl")) $("zde-out-zl").textContent = `${zlRounded}`;
      if ($("zde-out-zl-sub")) $("zde-out-zl-sub").textContent = `${safeLen} m (${zlLzbCode})`;
      if ($("zde-out-vmz")) $("zde-out-vmz").textContent = String(vmzStep);
      if ($("zde-out-vmz-sub")) $("zde-out-vmz-sub").textContent = `km/h`;
      const zPill = $("zde-out-zugart");
      if (zPill) {
        zPill.textContent = `${zugart} · ${zugartLm}`;
        zPill.className = `zde-zugart-pill ${zugartCls}`;
      }
      if ($("zde-out-hint")) $("zde-out-hint").textContent = zugartDesc;
      if ($("menu-val-zde")) $("menu-val-zde").textContent = `BRA ${braInfo.code} · BRH ${brhZde} · ZL ${zlRounded} · ${zugart}`;

      if ($("zde-inp-mass")) $("zde-inp-mass").value = String(safeMass);
      if ($("zde-inp-brake")) $("zde-inp-brake").value = String(safeBrake);
      if ($("zde-inp-length")) $("zde-inp-length").value = String(safeLen);
      if ($("zde-inp-vmax")) $("zde-inp-vmax").value = String(safeVmax);
      if ($("zde-car-count")) $("zde-car-count").textContent = `${zde.cars} ${H.t("tsw.zde.carsUnit")}`;

      const isLive = Boolean(state.game.tsw.zdeAutoSynced);
      document.querySelectorAll(".zde-mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.bmode === zde.bmode));
      document.querySelectorAll("#zde-loco-chips .zde-chip").forEach((b) => b.classList.toggle("active", !isLive && b.dataset.loco === zde.loco));
      document.querySelectorAll("#zde-car-chips .zde-chip").forEach((b) => b.classList.toggle("active", !isLive && b.dataset.car === zde.car));

      const loco = ZDE_LOCOS[zde.loco] || ZDE_LOCOS.br101;
      const car = ZDE_CARS[zde.car] || ZDE_CARS.ic;
      const carNameMap = {
        ic: H.t("tsw.zde.car.ic"),
        dosto: H.t("tsw.zde.car.dosto"),
        nwagen: H.t("tsw.zde.car.nwagen"),
        g_empty: H.t("tsw.zde.carFull.gEmpty"),
        g_loaded: H.t("tsw.zde.carFull.gLoaded"),
      };
      const dispCarName = carNameMap[zde.car] || car.name;
      const cSum = $("zde-consist-summary");
      const tswCfg = state.game.tsw;
      if (cSum) {
        if (tswCfg.zdeAutoSynced && tswCfg.zdeAutoSummary) {
          const sumTxt = (typeof H.getLang === "function" && H.getLang() === "en")
            ? String(tswCfg.zdeAutoSummary)
                .replace(/Güterwagen/g, "Freight")
                .replace(/Reisezugwg/g, "Coach")
                .replace(/IC-Wagen/g, "IC Coach")
                .replace(/n-Wagen/g, "n-Coach")
            : tswCfg.zdeAutoSummary;
          cSum.textContent = `${sumTxt} = ${safeMass} t · ${safeLen} m`;
        } else {
          const cLen = fn.fmtDeNum(loco.len + zde.cars * car.len, 1);
          cSum.textContent = zde.cars > 0
            ? `1× ${loco.name} (${loco.mass} t) + ${zde.cars}× ${dispCarName} (${zde.cars * car.mass} t) = ${loco.mass + zde.cars * car.mass} t · ${cLen} m`
            : `1× ${loco.name} (${H.t("tsw.zde.lightEngine")}) = ${loco.mass} t · ${fn.fmtDeNum(loco.len, 1)} m`;
        }
      }
      const syncBtn = $("btn-zde-sync-tsw");
      if (syncBtn) {
        syncBtn.classList.toggle("is-live", Boolean(tswCfg.zdeAutoSynced));
        syncBtn.textContent = tswCfg.zdeAutoSynced ? H.t("tsw.zde.syncActive") : H.t("tsw.zde.syncLoad");
      }
      const loadBtn = $("btn-zde-freight-load");
      if (loadBtn) {
        const lblMap = {
          auto: H.t("tsw.zde.freightAuto"),
          loaded: H.t("tsw.zde.freightLoaded"),
          half: H.t("tsw.zde.freightHalf"),
          empty: H.t("tsw.zde.freightEmpty"),
        };
        loadBtn.textContent = lblMap[tswCfg.zdeFreightLoad || "auto"] || H.t("tsw.zde.freightAuto");
      }
      saveZde();
      renderZdeVmaxBar();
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

      const locoKey = fn.extractLocoOverrideKey(tsw && tsw.locoName);
      const svc = String((tsw && tsw.serviceName) || "").trim();
      const svcDisp = (svc && svc.toLowerCase() !== "none") ? svc : "";
      const info = fn.resolveTrainVmax(tsw);
      const hasNote = Boolean(tswCfg.vmaxStatusNote && Date.now() < (tswCfg.vmaxStatusUntil || 0));

      locoEl.textContent = locoKey
        ? `${H.t("tsw.zde.locoPrefix")}: ${locoKey}${svcDisp ? ` · ${svcDisp}` : ""}`
        : (svcDisp ? `${H.t("tsw.zde.trainPrefix")}: ${svcDisp}` : H.t("tsw.zde.locoUnknown"));

      valEl.textContent = info.vmax > 0 ? `${info.vmax} km/h` : H.t("tsw.common.auto");

      badgeEl.className = "zde-vmax-badge";
      if (hasNote) {
        badgeEl.textContent = tswCfg.vmaxStatusNote;
        badgeEl.classList.add("is-saved");
      } else if (info.fromSession) {
        badgeEl.textContent = H.t("tsw.zde.onlyRun", { vmax: info.vmax });
        badgeEl.classList.add("is-session");
      } else if (info.fromOverride && info.matchedOverrideKey) {
        badgeEl.textContent = H.t("tsw.zde.brSaved", { vmax: info.vmax });
        badgeEl.classList.add("is-saved");
      } else if (info.fromFreight) {
        badgeEl.textContent = H.t("tsw.zde.freightVmax", { vmax: info.vmax });
        badgeEl.classList.add("is-freight");
      } else if (info.vmax > 0) {
        badgeEl.textContent = `${H.t("tsw.common.auto")} · ${info.vmax}`;
      } else {
        badgeEl.textContent = `${H.t("tsw.common.auto")} (PZB)`;
      }

      document.querySelectorAll("#zde-vmax-quick .zde-vchip").forEach((btn) => {
        const v = Number(btn.dataset.tvmax || 0);
        const isMatch = info.vmax > 0 && v === info.vmax;
        btn.classList.toggle("active", Boolean(isMatch && (info.fromSession || info.fromFreight)));
        btn.classList.toggle("is-saved-active", Boolean(isMatch && !info.fromSession && info.fromOverride));
      });

      if (saveBtn) {
        saveBtn.textContent = locoKey ? H.t("tsw.zde.saveForLoco", { loco: locoKey }) : H.t("tsw.zde.saveBr");
        saveBtn.disabled = !(locoKey && info.vmax >= 20);
      }
      if (autoBtn) {
        autoBtn.classList.remove("is-danger");
        if (tswCfg.sessionVmaxKmh > 0) {
          autoBtn.textContent = H.t("tsw.zde.runCapOff");
          autoBtn.disabled = false;
        } else if (info.matchedOverrideKey) {
          autoBtn.textContent = H.t("tsw.zde.deleteKey", { key: info.matchedOverrideKey });
          autoBtn.classList.add("is-danger");
          autoBtn.disabled = false;
        } else {
          autoBtn.textContent = H.t("tsw.common.auto");
          autoBtn.disabled = true;
        }
      }
    }

    // Tacho-Vmax controls: temporary per-run freight/consist cap OR permanent BR override in train-vmax.json
    const setSessionTachoVmax = (val) => {
      const tswCfg = state.game.tsw;
      const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
      const clamped = Math.max(40, Math.min(320, Math.round(val / 10) * 10));
      const loco = String((tsw && tsw.locoName) || "").trim();
      const svc = String((tsw && tsw.serviceName) || "").trim();
      tswCfg.sessionVmaxKmh = clamped;
      tswCfg.sessionVmaxKey = `${fn.extractLocoOverrideKey(loco) || loco}|${svc}`;
      tswCfg.vmaxStatusNote = "";
      fn.renderZdeVmaxBar(tsw);
      fn.renderTswEbula(tsw);
    };

    function wireZdeEvents() {
    document.querySelectorAll("#zde-presets .zde-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyZdePreset(btn.dataset.preset));
    });
    document.querySelectorAll("#zde-vmax-quick .zde-vchip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = Number(btn.dataset.tvmax || 0);
        if (v >= 40) setSessionTachoVmax(v);
      });
    });

    if ($("btn-zde-vmax-dec")) {
      $("btn-zde-vmax-dec").addEventListener("click", () => {
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        const cur = fn.resolveTrainVmax(tsw).vmax || 110;
        setSessionTachoVmax(cur - 10);
      });
    }

    if ($("btn-zde-vmax-inc")) {
      $("btn-zde-vmax-inc").addEventListener("click", () => {
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        const cur = fn.resolveTrainVmax(tsw).vmax || 90;
        setSessionTachoVmax(cur + 10);
      });
    }

    if ($("btn-zde-vmax-save-br")) {
      $("btn-zde-vmax-save-br").addEventListener("click", async () => {
        const tswCfg = state.game.tsw;
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        const locoKey = fn.extractLocoOverrideKey(tsw && tsw.locoName);
        const info = fn.resolveTrainVmax(tsw);
        if (!locoKey || info.vmax < 20) return;
        const res = await apiPost("/api/tsw/train-vmax", { action: "set", key: locoKey, vmax: info.vmax });
        if (res && res.ok) {
          tswCfg.sessionVmaxKmh = 0;
          tswCfg.sessionVmaxKey = "";
          tswCfg.vmaxStatusNote = `${locoKey} = ${info.vmax} ${H.t("tsw.zde.savedWord")}`;
          tswCfg.vmaxStatusUntil = Date.now() + 3500;
          await fn.loadTrainVmaxLib(true);
          renderZdeVmaxBar(tsw);
          fn.renderTswEbula(tsw);
        }
      });
    }

    if ($("btn-zde-vmax-auto")) {
      $("btn-zde-vmax-auto").addEventListener("click", async () => {
        const tswCfg = state.game.tsw;
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        if (tswCfg.sessionVmaxKmh > 0) {
          tswCfg.sessionVmaxKmh = 0;
          tswCfg.sessionVmaxKey = "";
          tswCfg.vmaxStatusNote = H.t("tsw.zde.runVmaxOff");
          tswCfg.vmaxStatusUntil = Date.now() + 2500;
          renderZdeVmaxBar(tsw);
          fn.renderTswEbula(tsw);
          return;
        }
        const info = fn.resolveTrainVmax(tsw);
        if (info.matchedOverrideKey) {
          const delKey = info.matchedOverrideKey;
          const res = await apiPost("/api/tsw/train-vmax", { action: "delete", key: delKey });
          if (res && res.ok) {
            tswCfg.vmaxStatusNote = `${delKey} ${H.t("tsw.zde.deletedWord")}`;
            tswCfg.vmaxStatusUntil = Date.now() + 3000;
            await fn.loadTrainVmaxLib(true);
            renderZdeVmaxBar(tsw);
            fn.renderTswEbula(tsw);
          }
        }
      });
    }

    if ($("btn-zde-sync-tsw")) {
      $("btn-zde-sync-tsw").addEventListener("click", () => {
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        if (!syncAutoZdeFromTsw(tsw, true, false)) {
          state.game.tsw.zdeAutoSynced = false;
          renderZdeCalculator();
        }
        fn.renderTswEbula(tsw);
      });
    }

    if ($("btn-zde-freight-load")) {
      $("btn-zde-freight-load").addEventListener("click", () => {
        const order = ["auto", "loaded", "half", "empty"];
        const cur = state.game.tsw.zdeFreightLoad || "auto";
        state.game.tsw.zdeFreightLoad = order[(order.indexOf(cur) + 1) % order.length];
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        if (state.game.tsw.zdeAutoSynced) {
          syncAutoZdeFromTsw(tsw, true, false);
        } else {
          renderZdeCalculator();
        }
        fn.renderTswEbula(tsw);
      });
    }

    document.querySelectorAll(".zde-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        zde.bmode = btn.dataset.bmode || "R+Mg";
        const tsw = (state.data && state.data.games && state.data.games.tsw) || null;
        if (state.game.tsw.zdeAutoSynced && syncAutoZdeFromTsw(tsw, true, true)) {
          fn.renderTswEbula(tsw);
        } else {
          applyConsistToZde(true);
          renderZdeCalculator();
          fn.renderTswEbula(tsw);
        }
      });
    });

    document.querySelectorAll("#zde-loco-chips .zde-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        zde.loco = btn.dataset.loco || "br101";
        applyConsistToZde(true);
        renderZdeCalculator();
      });
    });

    document.querySelectorAll("#zde-car-chips .zde-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        zde.car = btn.dataset.car || "ic";
        if (zde.car === "g_loaded" || zde.car === "g_empty") {
          if (zde.bmode === "R+Mg" || zde.bmode === "R") zde.bmode = "PG";
        } else if (zde.car === "ic") {
          zde.bmode = "R+Mg";
        } else if (zde.car === "dosto" || zde.car === "nwagen") {
          zde.bmode = "R";
        }
        applyConsistToZde(true);
        renderZdeCalculator();
      });
    });

    document.querySelectorAll("[data-zde-cars]").forEach((btn) => {
      btn.addEventListener("click", () => {
        zde.cars = Math.max(0, Math.min(60, zde.cars + Number(btn.dataset.zdeCars || 0)));
        applyConsistToZde(true);
        renderZdeCalculator();
      });
    });

    document.querySelectorAll("[data-zde-field]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fld = btn.dataset.zdeField;
        const delta = Number(btn.dataset.delta || 0);
        if (fld === "mass") zde.mass = Math.max(20, Math.min(6000, Number(zde.mass || 0) + delta));
        else if (fld === "brakeMass") zde.brakeMass = Math.max(10, Math.min(9000, Number(zde.brakeMass || 0) + delta));
        else if (fld === "length") zde.length = Math.max(15, Math.min(1500, Number(zde.length || 0) + delta));
        else if (fld === "vmax") zde.vmax = Math.max(40, Math.min(300, Number(zde.vmax || 0) + delta));
        renderZdeCalculator();
      });
    });

    [
      ["zde-inp-mass", "mass", 20, 6000],
      ["zde-inp-brake", "brakeMass", 10, 9000],
      ["zde-inp-length", "length", 15, 1500],
      ["zde-inp-vmax", "vmax", 40, 300],
    ].forEach(([id, fld, mn, mx]) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", () => {
        const v = Number(el.value);
        if (Number.isFinite(v) && v >= mn && v <= mx) {
          zde[fld] = Math.round(v);
          renderZdeCalculator();
        }
      });
    });

    renderZdeCalculator();
    }
  Object.assign(T.fn, {
    saveZde,
    syncAutoZdeFromTsw,
    applyConsistToZde,
    applyZdePreset,
    renderZdeCalculator,
    renderZdeVmaxBar,
    setSessionTachoVmax,
    wireZdeEvents,
  });
  T.state.zde = zde;
  state.game.tsw.zde = zde;
})();