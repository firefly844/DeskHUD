(() => {
  "use strict";

  const STORAGE_KEY = "deskhud_lang";
  const dicts = { de: {}, en: {} };
  const changeListeners = new Set();

  function normalizePref(pref) {
    const p = String(pref || "auto").trim().toLowerCase();
    if (p === "de" || p === "en" || p === "auto") return p;
    return "auto";
  }

  function resolveLang(pref) {
    const p = normalizePref(pref);
    if (p === "de") return "de";
    if (p === "en") return "en";
    const nav = (typeof navigator !== "undefined" && (navigator.language || navigator.userLanguage)) || "en";
    return /^de\b/i.test(nav) ? "de" : "en";
  }

  let currentPref = "auto";
  try {
    currentPref = normalizePref(localStorage.getItem(STORAGE_KEY) || "auto");
  } catch (e) {
    currentPref = "auto";
  }
  let currentLang = resolveLang(currentPref);

  function isPlainObject(v) {
    return Boolean(v && typeof v === "object" && !Array.isArray(v));
  }

  function deepMerge(target, source) {
    if (!isPlainObject(source)) return target;
    for (const k of Object.keys(source)) {
      const val = source[k];
      if (isPlainObject(val)) {
        if (!isPlainObject(target[k])) target[k] = {};
        deepMerge(target[k], val);
      } else if (val !== undefined && val !== null) {
        target[k] = String(val);
      }
    }
    return target;
  }

  function lookup(map, key) {
    if (!map || !key) return undefined;
    if (Object.prototype.hasOwnProperty.call(map, key) && typeof map[key] === "string") {
      return map[key];
    }
    if (key.indexOf(".") !== -1) {
      const parts = key.split(".");
      let cur = map;
      for (let i = 0; i < parts.length; i++) {
        if (!cur || typeof cur !== "object" || !Object.prototype.hasOwnProperty.call(cur, parts[i])) {
          cur = undefined;
          break;
        }
        cur = cur[parts[i]];
      }
      if (typeof cur === "string") return cur;
    }
    return undefined;
  }

  function register(dict) {
    if (!dict || typeof dict !== "object") return;
    if (isPlainObject(dict.de)) deepMerge(dicts.de, dict.de);
    if (isPlainObject(dict.en)) deepMerge(dicts.en, dict.en);
  }

  function getPref() {
    return currentPref;
  }

  function getLang() {
    return currentLang;
  }

  function t(key, vars, fallback) {
    let raw = lookup(dicts[currentLang], key);
    if (raw === undefined && currentLang !== "de") {
      raw = lookup(dicts.de, key);
    }
    if (raw === undefined) {
      raw = fallback !== undefined && fallback !== null ? String(fallback) : String(key);
    }
    if (vars && typeof vars === "object") {
      raw = raw.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (match, name) => {
        if (Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null) {
          return String(vars[name]);
        }
        return match;
      });
    }
    return raw;
  }

  function pick(deText, enText) {
    return currentLang === "en" ? enText : deText;
  }

  function applyAttr(root, selector, attr, handler) {
    if (typeof Element !== "undefined" && root instanceof Element && root.hasAttribute(attr)) {
      const k = root.getAttribute(attr);
      if (k) handler(root, k);
    }
    const nodes = root.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const k = el.getAttribute(attr);
      if (k) handler(el, k);
    }
  }

  function apply(root = document) {
    const scope = root || document;
    if (typeof scope.querySelectorAll !== "function") return;

    applyAttr(scope, "[data-i18n]", "data-i18n", (el, k) => {
      el.textContent = t(k);
    });
    applyAttr(scope, "[data-i18n-html]", "data-i18n-html", (el, k) => {
      el.innerHTML = t(k);
    });
    applyAttr(scope, "[data-i18n-title]", "data-i18n-title", (el, k) => {
      el.setAttribute("title", t(k));
    });
    applyAttr(scope, "[data-i18n-placeholder]", "data-i18n-placeholder", (el, k) => {
      el.setAttribute("placeholder", t(k));
    });
    applyAttr(scope, "[data-i18n-aria]", "data-i18n-aria", (el, k) => {
      el.setAttribute("aria-label", t(k));
    });

    if (scope === document) {
      const docTitleEl = document.querySelector("[data-i18n-doc-title]");
      if (docTitleEl) {
        const k = docTitleEl.getAttribute("data-i18n-doc-title");
        if (k) document.title = t(k);
      }
    }
  }

  function onChange(fn) {
    if (typeof fn !== "function") return () => {};
    changeListeners.add(fn);
    return () => {
      changeListeners.delete(fn);
    };
  }

  function setLang(pref, opts) {
    currentPref = normalizePref(pref);
    currentLang = resolveLang(currentPref);
    try {
      localStorage.setItem(STORAGE_KEY, currentPref);
    } catch (e) {}
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = currentLang;
    }
    if (!(opts && opts.apply === false)) {
      apply(document);
    }
    if (!(opts && opts.silent)) {
      changeListeners.forEach((fn) => {
        try { fn(currentLang, currentPref); } catch (e) {}
      });
    }
    return currentLang;
  }

  register({
    de: {
      "core.docTitle": "Modular Desk HUD",
      "core.status.live": "LIVE",
      "core.status.demo": "DEMO",
      "core.status.offline": "OFFLINE",
      "core.status.restarting": "NEUSTART\u2026",
      "core.status.stopped": "BEENDET",
      "core.btn.demo": "Demo",
      "core.btn.demoTitle": "Demo-Vorschau umschalten",
      "core.btn.swapTitle": "Layout spiegeln (Links \u2194 Rechts)",
      "core.btn.restartServerTitle": "HUD-Server neu starten",
      "core.btn.fullscreenEnter": "Vollbild umschalten",
      "core.btn.fullscreenExit": "Vollbild beenden",
      "core.btn.settingsTitle": "HUD-Einstellungen",
      "core.settings.aria": "HUD-Einstellungen",
      "core.settings.title": "DeskHUD-Einstellungen",
      "core.settings.closeAria": "Einstellungen schlie\u00dfen",
      "core.tabs.general": "Allgemein",
      "core.tabs.apps": "Apps",
      "core.tabs.modules": "Bausteine",
      "core.tabs.system": "System",
      "core.settings.clockLang": "Sprache & Uhrzeit",
      "core.settings.appsEmpty": "Aktuell sind keine App-Einstellungen aktiv. Aktiviere oder installiere Bausteine im Tab \u201eBausteine\u201c.",
      "core.settings.openModulesBtn": "Zu den Bausteinen",
      "core.settings.serverControl": "Server & Fenster",
      "core.settings.serverHint": "\u00d6ffnet die Einstellungen im Desktop-Browser oder startet bzw. beendet den lokalen HUD-Server sauber.",
      "core.catalog.repoConfig": "GitHub-Repository & Branch konfigurieren",
      "core.apps.label": "Installierte Apps (Bausteine)",
      "core.apps.hint": "Einzelne Bausteine ein-/ausschalten \u2014 nach dem Speichern wird das HUD automatisch neu geladen.",
      "core.apps.noneHtml": "Keine Apps im Ordner <code>apps/</code> gefunden.",
      "core.empty.title": "DeskHUD Core ist bereit",
      "core.empty.desc": "Aktuell sind keine App-Bausteine installiert oder aktiviert. \u00d6ffne den GitHub App-Store in den Einstellungen, um Bausteine wie TSW Companion, Media & YouTube, Discord Voice oder Kalender per 1-Klick zu laden.",
      "core.empty.openStoreBtn": "App-Bausteine installieren (\u2699)",
      "core.apps.slotStage": "B\u00dcHNE",
      "core.apps.slotMain": "HAUPT",
      "core.apps.on": "AN",
      "core.apps.off": "AUS",
      "core.catalog.label": "GitHub App-Bausteine (Store & Updates)",
      "core.catalog.repoPlaceholder": "GitHub Repo (z. B. user/xeneon-edge-hud)",
      "core.catalog.branchPlaceholder": "main",
      "core.catalog.refreshBtn": "Pr\u00fcfen",
      "core.catalog.checking": "Pr\u00fcfe Katalog\u2026",
      "core.catalog.statusGitHub": "GitHub \u00b7 {repo} ({branch})",
      "core.catalog.statusLocal": "Lokaler Katalog (kein GitHub-Repo gesetzt)",
      "core.catalog.statusError": "GitHub nicht erreichbar ({err}) \u2014 zeige lokalen Katalog",
      "core.catalog.installBtn": "Installieren",
      "core.catalog.installing": "Lade\u2026",
      "core.catalog.updateBtn": "Update",
      "core.catalog.updating": "Aktualisiere\u2026",
      "core.catalog.reinstallBtn": "Neu laden",
      "core.catalog.installedBadge": "v{ver}",
      "core.catalog.updateBadge": "v{inst} \u2192 v{ver}",
      "core.catalog.uninstallBtn": "Entfernen",
      "core.catalog.uninstallConfirm": "Sicher?",
      "core.catalog.uninstalling": "Entferne\u2026",
      "core.catalog.actionError": "Fehler: {err}",
      "core.catalog.needRepo": "Bitte oben zuerst dein GitHub-Repo (z. B. user/xeneon-edge-hud) eintragen.",
      "core.catalog.empty": "Keine App-Bausteine im Katalog gefunden.",
      "core.catalog.hintHtml": "L\u00e4dt einzelne Bausteine (<code>apps/&lt;id&gt;/</code>) direkt aus GitHub. Lokale Daten (Kalender-Termine, TSW-GPS/PAKs &amp; Settings) bleiben bei Updates erhalten.",
      "core.theme.label": "Akzentfarbe & Layout",
      "core.theme.accentCyan": "Cyan",
      "core.theme.accentBlurple": "Discord Blurple",
      "core.theme.accentEmerald": "Smaragd",
      "core.theme.accentAmber": "Corsair Gold",
      "core.theme.accentRose": "Neon-Rose",
      "core.theme.accentCustom": "Eigene Farbe (HEX)",
      "core.theme.accentCustomAria": "Eigene Akzentfarbe w\u00e4hlen",
      "core.theme.accentHexAria": "Akzentfarbe als HEX-Code",
      "core.layout.label": "Fensteranteile",
      "core.layout.resetBtn": "Zur\u00fccksetzen",
      "core.layout.presetEqual": "Ausgeglichen",
      "core.layout.presetFocusLeft": "Fokus Links",
      "core.layout.presetFocusRight": "Fokus Rechts",
      "core.layout.stageRailLabel": "Seitenleiste (B\u00fchne)",
      "core.layout.noMainApps": "Keine Hauptfenster aktiv.",
      "core.layout.hint": "Ziehe die Trennlinien zwischen den Fenstern oder nutze die Regler. Doppelklick auf eine Trennlinie setzt zur\u00fcck.",
      "core.theme.clock24h": "24-Stunden-Uhr",
      "core.theme.swapSides": "Layout spiegeln (Links \u2194 Rechts)",
      "core.theme.demoMode": "Demo-Vorschaumodus",
      "core.lang.label": "Sprache / Language",
      "core.lang.auto": "Auto (System / Browser)",
      "core.lang.de": "Deutsch",
      "core.lang.en": "English",
      "core.dateLocale.label": "Datums-Sprache (Uhr)",
      "core.dateLocale.auto": "System / Browser",
      "core.lan.label": "Netzwerk & Tablet-Zugriff (LAN)",
      "core.lan.allow": "LAN- / Tablet-Zugriff erlauben (0.0.0.0)",
      "core.lan.loadingShort": "Status wird geladen\u2026",
      "core.lan.loading": "Netzwerk-Status wird geladen\u2026",
      "core.lan.active": "Aktiv \u00b7 {host}:{port}",
      "core.lan.activeNoIp": "Aktiv \u00b7 {host}:{port} \u2014 keine LAN-IP gefunden",
      "core.lan.localOnly": "Nur lokal ({host}:{port})",
      "core.lan.copy": "Kopieren",
      "core.lan.copied": "Kopiert!",
      "core.lan.copyError": "Fehler",
      "core.lan.disabledHtml": "LAN-Zugriff ist deaktiviert (nur Loopback <code>127.0.0.1</code>). Aktiviere den Schalter oben und speichere, um Tablet-URLs freizugeben.",
      "core.lan.noIpDetected": "Keine aktive LAN-/WLAN-IPv4-Adresse erkannt.",
      "core.lan.qrScan": "Mit Tablet oder Handy scannen: {url}",
      "core.lan.qrError": "QR-Code konnte nicht erzeugt werden",
      "core.lan.noLanUrl": "Keine LAN-URL verf\u00fcgbar",
      "core.lan.qrOnlyWhenLan": "QR-Code nur bei aktivem LAN-Zugriff",
      "core.lan.noReachableAddr": "Keine erreichbare Netzwerk-Adresse gefunden.",
      "core.lan.loopbackHint": "Loopback-Modus aktiv \u2014 aktiviere LAN-Zugriff und speichere.",
      "core.lan.unavailable": "Netzwerk-Status nicht verf\u00fcgbar",
      "core.lan.endpointErrorHtml": "Endpunkt <code>/api/system/network</code> antwortet nicht.",
      "core.lan.noQr": "Kein QR-Code verf\u00fcgbar",
      "core.lan.hintHtml": "Bindet den Server auf <code>0.0.0.0</code>, damit Tablets &amp; Smartphones im selben WLAN das HUD als PWA \u00f6ffnen k\u00f6nnen. Beim Speichern einer \u00c4nderung startet der HUD-Server automatisch neu.",
      "core.footer.stopServer": "Server beenden",
      "core.footer.stopServerTitle": "Beendet den HUD-Server sauber",
      "core.footer.stopConfirm": "Wirklich beenden?",
      "core.footer.stopping": "Wird beendet\u2026",
      "core.footer.stopped": "Server beendet",
      "core.footer.restartServer": "Server neu starten",
      "core.footer.restartServerTitle": "Beendet den HUD-Server und startet ihn sauber neu",
      "core.footer.restarting": "Neustart l\u00e4uft\u2026",
      "core.footer.openBrowser": "Im Browser \u00f6ffnen",
      "core.footer.openBrowserTitle": "HUD-Einstellungen im Desktop-Browser \u00f6ffnen (f\u00fcr Tastatureingabe)",
      "core.footer.cancel": "Abbrechen",
      "core.footer.saveSettings": "Einstellungen speichern",
      "core.audio.mute": "STUMM",
      "core.paste.ok": "OK",
      "core.paste.empty": "Leer"
    },
    en: {
      "core.docTitle": "Modular Desk HUD",
      "core.status.live": "LIVE",
      "core.status.demo": "DEMO",
      "core.status.offline": "OFFLINE",
      "core.status.restarting": "RESTARTING\u2026",
      "core.status.stopped": "STOPPED",
      "core.btn.demo": "Demo",
      "core.btn.demoTitle": "Toggle Demo Preview",
      "core.btn.swapTitle": "Swap Layout (Left \u2194 Right)",
      "core.btn.restartServerTitle": "Restart HUD Server",
      "core.btn.fullscreenEnter": "Toggle Fullscreen",
      "core.btn.fullscreenExit": "Exit Fullscreen",
      "core.btn.settingsTitle": "HUD Settings",
      "core.settings.aria": "HUD Settings",
      "core.settings.title": "DeskHUD Settings",
      "core.settings.closeAria": "Close Settings",
      "core.tabs.general": "General",
      "core.tabs.apps": "Apps",
      "core.tabs.modules": "Modules",
      "core.tabs.system": "System",
      "core.settings.clockLang": "Language & Clock",
      "core.settings.appsEmpty": "No app settings are currently active. Enable or install modules in the Modules tab.",
      "core.settings.openModulesBtn": "Open Modules",
      "core.settings.serverControl": "Server & Window",
      "core.settings.serverHint": "Opens settings in your desktop browser or cleanly restarts / stops the local HUD server.",
      "core.catalog.repoConfig": "Configure GitHub repository & branch",
      "core.apps.label": "Installed Apps (Modules)",
      "core.apps.hint": "Enable or disable individual modules \u2014 the HUD reloads automatically after saving.",
      "core.apps.noneHtml": "No apps found in <code>apps/</code> folder.",
      "core.empty.title": "DeskHUD Core is Ready",
      "core.empty.desc": "No app modules are currently installed or enabled. Open the GitHub App Store in Settings to install modules such as TSW Companion, Media & YouTube, Discord Voice, or Calendar with one click.",
      "core.empty.openStoreBtn": "Install App Modules (\u2699)",
      "core.apps.slotStage": "STAGE",
      "core.apps.slotMain": "MAIN",
      "core.apps.on": "ON",
      "core.apps.off": "OFF",
      "core.catalog.label": "GitHub App Modules (Store & Updates)",
      "core.catalog.repoPlaceholder": "GitHub repo (e.g. user/xeneon-edge-hud)",
      "core.catalog.branchPlaceholder": "main",
      "core.catalog.refreshBtn": "Check",
      "core.catalog.checking": "Checking catalog\u2026",
      "core.catalog.statusGitHub": "GitHub \u00b7 {repo} ({branch})",
      "core.catalog.statusLocal": "Local catalog (no GitHub repo set)",
      "core.catalog.statusError": "GitHub unreachable ({err}) \u2014 showing local catalog",
      "core.catalog.installBtn": "Install",
      "core.catalog.installing": "Installing\u2026",
      "core.catalog.updateBtn": "Update",
      "core.catalog.updating": "Updating\u2026",
      "core.catalog.reinstallBtn": "Reinstall",
      "core.catalog.installedBadge": "v{ver}",
      "core.catalog.updateBadge": "v{inst} \u2192 v{ver}",
      "core.catalog.uninstallBtn": "Remove",
      "core.catalog.uninstallConfirm": "Confirm?",
      "core.catalog.uninstalling": "Removing\u2026",
      "core.catalog.actionError": "Error: {err}",
      "core.catalog.needRepo": "Enter your GitHub repository (e.g. user/xeneon-edge-hud) above first.",
      "core.catalog.empty": "No app modules found in catalog.",
      "core.catalog.hintHtml": "Downloads individual modules (<code>apps/&lt;id&gt;/</code>) straight from GitHub. Local user data (calendar events, TSW GPS/PAKs &amp; settings) is preserved on update.",
      "core.theme.label": "Accent Theme & Layout",
      "core.theme.accentCyan": "Cyan",
      "core.theme.accentBlurple": "Discord Blurple",
      "core.theme.accentEmerald": "Emerald",
      "core.theme.accentAmber": "Corsair Gold",
      "core.theme.accentRose": "Neon Rose",
      "core.theme.accentCustom": "Custom Color (HEX)",
      "core.theme.accentCustomAria": "Pick custom accent color",
      "core.theme.accentHexAria": "Custom accent HEX code",
      "core.layout.label": "Window Proportions",
      "core.layout.resetBtn": "Reset",
      "core.layout.presetEqual": "Equal",
      "core.layout.presetFocusLeft": "Focus Left",
      "core.layout.presetFocusRight": "Focus Right",
      "core.layout.stageRailLabel": "Side Rail Width (Stage)",
      "core.layout.noMainApps": "No main panels active.",
      "core.layout.hint": "Drag the splitters between panels or use the sliders above. Double-click any splitter to reset.",
      "core.theme.clock24h": "24-Hour Clock",
      "core.theme.swapSides": "Swap Layout (Left \u2194 Right)",
      "core.theme.demoMode": "Demo Preview Mode",
      "core.lang.label": "Language / Sprache",
      "core.lang.auto": "Auto (System / Browser)",
      "core.lang.de": "Deutsch",
      "core.lang.en": "English",
      "core.dateLocale.label": "Date Locale (Clock)",
      "core.dateLocale.auto": "System / Browser",
      "core.lan.label": "Network & Tablet Access (LAN)",
      "core.lan.allow": "Allow LAN / Tablet Access (0.0.0.0)",
      "core.lan.loadingShort": "Loading status\u2026",
      "core.lan.loading": "Loading network status\u2026",
      "core.lan.active": "Active \u00b7 {host}:{port}",
      "core.lan.activeNoIp": "Active \u00b7 {host}:{port} \u2014 no LAN IP found",
      "core.lan.localOnly": "Local only ({host}:{port})",
      "core.lan.copy": "Copy",
      "core.lan.copied": "Copied!",
      "core.lan.copyError": "Error",
      "core.lan.disabledHtml": "LAN access is disabled (loopback <code>127.0.0.1</code> only). Enable the toggle above and save to expose tablet URLs.",
      "core.lan.noIpDetected": "No active LAN/Wi-Fi IPv4 address detected.",
      "core.lan.qrScan": "Scan with tablet or phone: {url}",
      "core.lan.qrError": "Could not generate QR code",
      "core.lan.noLanUrl": "No LAN URL available",
      "core.lan.qrOnlyWhenLan": "QR code only available when LAN access is active",
      "core.lan.noReachableAddr": "No reachable network address found.",
      "core.lan.loopbackHint": "Loopback mode active \u2014 enable LAN access and save.",
      "core.lan.unavailable": "Network status unavailable",
      "core.lan.endpointErrorHtml": "Endpoint <code>/api/system/network</code> is not responding.",
      "core.lan.noQr": "No QR code available",
      "core.lan.hintHtml": "Binds the server to <code>0.0.0.0</code> so tablets &amp; phones on the same Wi-Fi can open the HUD as a PWA. Saving a change automatically restarts the HUD server.",
      "core.footer.stopServer": "Stop Server",
      "core.footer.stopServerTitle": "Cleanly shuts down the HUD server",
      "core.footer.stopConfirm": "Really stop?",
      "core.footer.stopping": "Stopping\u2026",
      "core.footer.stopped": "Server stopped",
      "core.footer.restartServer": "Restart Server",
      "core.footer.restartServerTitle": "Stops and cleanly restarts the HUD server",
      "core.footer.restarting": "Restarting\u2026",
      "core.footer.openBrowser": "Open in Browser",
      "core.footer.openBrowserTitle": "Open HUD Settings in your desktop browser to use keyboard",
      "core.footer.cancel": "Cancel",
      "core.footer.saveSettings": "Save Settings",
      "core.audio.mute": "MUTE",
      "core.paste.ok": "OK",
      "core.paste.empty": "Empty"
    }
  });

  window.DeskHudI18n = {
    register,
    resolveLang,
    getPref,
    getLang,
    setLang,
    t,
    pick,
    apply,
    onChange,
  };

  setLang(getPref(), { silent: true, apply: false });
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => apply(document));
    } else {
      apply(document);
    }
  }
})();
