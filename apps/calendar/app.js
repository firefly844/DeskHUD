(() => {
  "use strict";
  const H = window.DeskHud || window.XeneonHud;
  if (!H) return;

  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, on } = H;
  const t = typeof H.t === "function" ? H.t : (k, _v, fb) => (fb !== undefined ? fb : k);
  const getLang = typeof H.getLang === "function" ? H.getLang : () => "de";
  const applyI18n = typeof H.applyI18n === "function" ? H.applyI18n : () => {};
  const registerI18n = typeof H.registerI18n === "function" ? H.registerI18n : () => {};

  const CAL_COLORS = ["#00d2ff", "#10b981", "#f59e0b", "#f43f5e", "#8b5cf6"];
  const MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const AGENDA_PAGE_SIZE = 60;
  const CAL_VIEW_STORAGE_KEY = "deskhud_cal_view_mode";
  const CAL_VIEW_MODES = ["auto", "agenda", "month", "split"];
  const CAL_AUTO_MIN_WIDTH = 520;
  const CAL_AUTO_MIN_HEIGHT = 420;

  registerI18n({
    de: {
      calendar: {
        panelAria: "Kalender",
        title: "Kalender",
        topbar: {
          label: "Kalender",
          labelActive: "Kalender aus",
          toggleTitle: "Kalender-Stage umschalten",
        },
        prevMonth: "Vorheriger Monat",
        nextMonth: "Nächster Monat",
        today: "Heute",
        newEvent: "Neuer Termin",
        refresh: "Kalender aktualisieren",
        viewModeAria: "Ansichtsmodus",
        viewAuto: "Auto",
        viewAgenda: "Agenda",
        viewMonth: "Monat",
        viewSplit: "Kombi",
        viewAutoHint: "Automatisch je nach Panelgröße (Agenda bei schmal/kompakt, Kombi bei breit)",
        viewAgendaHint: "Nur Terminliste & Countdown",
        viewMonthHint: "Monatsübersicht zur Datumsauswahl",
        viewSplitHint: "Monatskalender und Agenda zusammen",
        pickDate: "Monat",
        pickDateHint: "Datum im Monatskalender wählen",
        monthTapHint: "Tag antippen für Agenda",
        miniMonthAria: "Monatsübersicht",
        agendaAria: "Agenda",
        nextUp: "DEMNÄCHST",
        liveNow: "LÄUFT",
        todayLabel: "Heute",
        tomorrowLabel: "Morgen",
        clearSchedule: "FREI",
        noUpcoming: "Keine anstehenden Termine",
        allDay: "Ganztägig",
        countdown: {
          liveLeft: "Läuft · noch {time}",
          liveAllDay: "Läuft · Ganztägig",
          inTime: "in {time}",
          tomorrowAt: "Morgen {time}",
          tomorrowAllDay: "Morgen · Ganztägig",
          futureAt: "{date} · {time}",
          futureAllDay: "{date} · Ganztägig",
          secUnit: "s",
          minUnit: " Min",
          hourUnit: " Std",
          dayUnit: " T",
        },
        months: {
          jan: "Januar", feb: "Februar", mar: "März", apr: "April",
          may: "Mai", jun: "Juni", jul: "Juli", aug: "August",
          sep: "September", oct: "Oktober", nov: "November", dec: "Dezember",
        },
        monthsShort: {
          jan: "Jan", feb: "Feb", mar: "Mär", apr: "Apr",
          may: "Mai", jun: "Jun", jul: "Jul", aug: "Aug",
          sep: "Sep", oct: "Okt", nov: "Nov", dec: "Dez",
        },
        weekdaysShort: {
          sun: "So", mon: "Mo", tue: "Di", wed: "Mi", thu: "Do", fri: "Fr", sat: "Sa",
        },
        filterPrefix: "Filter: {date}",
        showUpcoming: "Heute & demnächst",
        emptyDay: "Keine Termine an diesem Tag",
        emptyUpcoming: "Keine kommenden Termine",
        addForDay: "+ Termin hinzufügen",
        loadMore: "Weitere {count} Termine anzeigen",
        toggleDoneAria: "Als erledigt markieren",
        modal: {
          newTitle: "Neuer Termin",
          editTitle: "Termin bearbeiten",
          close: "Schließen",
          titleLabel: "Titel",
          titlePlaceholder: "Termin-Titel",
          dateLabel: "Datum",
          allDay: "Ganztägig",
          startLabel: "Beginn",
          endLabel: "Ende",
          colorLabel: "Farbe",
          locationLabel: "Ort (optional)",
          locationPlaceholder: "Büro, Discord, Adresse…",
          notesLabel: "Notizen (optional)",
          notesPlaceholder: "Kurze Notiz…",
          delete: "Löschen",
          deleteConfirm: "Wirklich löschen?",
          cancel: "Abbrechen",
          save: "Speichern",
          errTitle: "Bitte einen Titel eingeben.",
          errDate: "Bitte ein gültiges Datum wählen.",
          errTimeRange: "Die Endzeit muss nach der Startzeit liegen.",
          errSave: "Termin konnte nicht gespeichert werden.",
        },
        settings: {
          feedsLabel: "Kalender & iCal-Abos (.ics)",
          addFeed: "+ iCal-Abo hinzufügen",
          feedNamePlaceholder: "Name (z. B. Arbeit, Privat)",
          feedUrlPlaceholder: "https://… oder webcal://… (.ics)",
          paste: "Paste",
          pasteTitle: "Aus Windows-Zwischenablage einfügen",
          enabled: "Aktiv",
          removeTitle: "Abo entfernen",
          statusNone: "Keine iCal-Abos konfiguriert",
          statusOk: "OK ({count})",
          statusError: "Fehler",
          statusSummary: "Sync-Status: {summary}",
          icsHintHtml: "Geheime <code>.ics</code>-Adresse finden: <strong>Google Kalender</strong> &rarr; Einstellungen &rarr; Kalender &rarr; Privatadresse im iCal-Format &middot; <strong>Outlook</strong> &rarr; Einstellungen &rarr; Kalender &rarr; Geteilte Kalender &rarr; Veröffentlichen &middot; <strong>iCloud</strong> &rarr; Kalender teilen &rarr; Öffentlicher Kalender (<code>webcal://</code> wird automatisch unterstützt).",
          weekStartLabel: "Wochenstart",
          weekMon: "Montag",
          weekSun: "Sonntag",
          refreshLabel: "iCal-Sync-Intervall",
          min5: "5 Min",
          min15: "15 Min",
          min30: "30 Min",
          min60: "60 Min",
        },
        demo: {
          ev1Title: "Daily Standup & Sprint Review",
          ev1Loc: "Discord · #team-call",
          ev2Title: "Zahnarzttermin",
          ev2Loc: "Praxis am Ring",
          ev3Title: "Projekt-Release v2.4",
          ev4Title: "1:1 Sync mit Alex",
          ev4Loc: "Microsoft Teams",
          ev5Title: "SimRacing Liga Rennen",
          ev5Loc: "Spa-Francorchamps",
          feedTeam: "Team",
          feedWork: "Arbeit",
        },
      },
    },
    en: {
      calendar: {
        panelAria: "Calendar",
        title: "Calendar",
        topbar: {
          label: "Calendar",
          labelActive: "Hide Calendar",
          toggleTitle: "Toggle Calendar Stage",
        },
        prevMonth: "Previous month",
        nextMonth: "Next month",
        today: "Today",
        newEvent: "New event",
        refresh: "Refresh calendar",
        viewModeAria: "View mode",
        viewAuto: "Auto",
        viewAgenda: "Agenda",
        viewMonth: "Month",
        viewSplit: "Split",
        viewAutoHint: "Automatic by panel size (Agenda when narrow/short, Split when wide)",
        viewAgendaHint: "Agenda list & countdown only",
        viewMonthHint: "Month grid for picking a date",
        viewSplitHint: "Month calendar and agenda side by side",
        pickDate: "Month",
        pickDateHint: "Pick a date in month view",
        monthTapHint: "Tap a day to view its agenda",
        miniMonthAria: "Month overview",
        agendaAria: "Agenda",
        nextUp: "NEXT UP",
        liveNow: "LIVE",
        todayLabel: "Today",
        tomorrowLabel: "Tomorrow",
        clearSchedule: "CLEAR",
        noUpcoming: "No upcoming events",
        allDay: "All day",
        countdown: {
          liveLeft: "Live · {time} left",
          liveAllDay: "Live · All day",
          inTime: "in {time}",
          tomorrowAt: "Tomorrow {time}",
          tomorrowAllDay: "Tomorrow · All day",
          futureAt: "{date} · {time}",
          futureAllDay: "{date} · All day",
          secUnit: "s",
          minUnit: "m",
          hourUnit: "h",
          dayUnit: "d",
        },
        months: {
          jan: "January", feb: "February", mar: "March", apr: "April",
          may: "May", jun: "June", jul: "July", aug: "August",
          sep: "September", oct: "October", nov: "November", dec: "December",
        },
        monthsShort: {
          jan: "Jan", feb: "Feb", mar: "Mar", apr: "Apr",
          may: "May", jun: "Jun", jul: "Jul", aug: "Aug",
          sep: "Sep", oct: "Oct", nov: "Nov", dec: "Dec",
        },
        weekdaysShort: {
          sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat",
        },
        filterPrefix: "Filter: {date}",
        showUpcoming: "Today & Upcoming",
        emptyDay: "No events on this day",
        emptyUpcoming: "No upcoming events",
        addForDay: "+ Add Event",
        loadMore: "Show {count} more events",
        toggleDoneAria: "Mark as done",
        modal: {
          newTitle: "New Event",
          editTitle: "Edit Event",
          close: "Close",
          titleLabel: "Title",
          titlePlaceholder: "Event title",
          dateLabel: "Date",
          allDay: "All day",
          startLabel: "Start",
          endLabel: "End",
          colorLabel: "Color",
          locationLabel: "Location (optional)",
          locationPlaceholder: "Office, Discord, Address…",
          notesLabel: "Notes (optional)",
          notesPlaceholder: "Short note…",
          delete: "Delete",
          deleteConfirm: "Confirm delete?",
          cancel: "Cancel",
          save: "Save",
          errTitle: "Please enter a title.",
          errDate: "Please select a valid date.",
          errTimeRange: "End time must be after start time.",
          errSave: "Could not save event.",
        },
        settings: {
          feedsLabel: "Calendars & iCal Feeds (.ics)",
          addFeed: "+ Add iCal Feed",
          feedNamePlaceholder: "Name (e.g. Work, Personal)",
          feedUrlPlaceholder: "https://… or webcal://… (.ics)",
          paste: "Paste",
          pasteTitle: "Paste from Windows Clipboard",
          enabled: "Enabled",
          removeTitle: "Remove feed",
          statusNone: "No iCal feeds configured",
          statusOk: "OK ({count})",
          statusError: "Error",
          statusSummary: "Sync status: {summary}",
          icsHintHtml: "Finding your secret <code>.ics</code> address: <strong>Google Calendar</strong> &rarr; Settings &rarr; Calendar &rarr; Secret address in iCal format &middot; <strong>Outlook</strong> &rarr; Settings &rarr; Calendar &rarr; Shared calendars &rarr; Publish &middot; <strong>iCloud</strong> &rarr; Share Calendar &rarr; Public Calendar (<code>webcal://</code> is supported automatically).",
          weekStartLabel: "Week start",
          weekMon: "Monday",
          weekSun: "Sunday",
          refreshLabel: "iCal Sync Interval",
          min5: "5m",
          min15: "15m",
          min30: "30m",
          min60: "60m",
        },
        demo: {
          ev1Title: "Daily Standup & Sprint Review",
          ev1Loc: "Discord · #team-call",
          ev2Title: "Dentist Appointment",
          ev2Loc: "Downtown Clinic",
          ev3Title: "Project Release v2.4",
          ev4Title: "1:1 Sync with Alex",
          ev4Loc: "Microsoft Teams",
          ev5Title: "SimRacing League Race",
          ev5Loc: "Spa-Francorchamps",
          feedTeam: "Team",
          feedWork: "Work",
        },
      },
    },
  });

  function loadSavedViewMode() {
    try {
      const saved = window.localStorage ? window.localStorage.getItem(CAL_VIEW_STORAGE_KEY) : "";
      if (CAL_VIEW_MODES.includes(saved)) return saved;
    } catch (e) {}
    return "auto";
  }

  function saveViewMode(mode) {
    try {
      if (window.localStorage && CAL_VIEW_MODES.includes(mode)) {
        window.localStorage.setItem(CAL_VIEW_STORAGE_KEY, mode);
      }
    } catch (e) {}
  }

  const calNs = H.ns("calendar");
  const nowInit = new Date();
  calNs.state = {
    events: [],
    feedsStatus: null,
    syncing: false,
    loadedVersion: null,
    fetchingVersion: null,
    lastFetchErrAt: 0,
    loadingEvents: false,
    pendingReload: false,
    wasDemo: false,
    viewYear: nowInit.getFullYear(),
    viewMonth: nowInit.getMonth(),
    selectedDate: "",
    viewMode: loadSavedViewMode(),
    effectiveView: "split",
    returnViewFromMonth: "",
    panelWidth: 0,
    panelHeight: 0,
    resizeObserver: null,
    keydownBound: false,
    lastFocusedBeforeModal: null,
    editingId: "",
    deleteConfirm: false,
    deleteTimer: 0,
    saving: false,
    serverNextEvent: null,
    demoEvents: null,
    demoLang: "",
    demoDayKey: "",
    lastRenderSig: "",
    lastWeekStart: "",
    lastTodayStr: "",
    lastClock24h: true,
    settingsFeeds: [],
    nextUpEvent: null,
    countdownTimer: 0,
    sortedEvents: [],
    dotsByDate: new Map(),
    eventsByDate: new Map(),
    agendaLimit: AGENDA_PAGE_SIZE,
    nextUpCache: null,
    nextUpBoundaryMs: 0,
    lastBannerSig: "",
    lastDotState: "",
    indexedSourceRef: null,
  };

  const st = calNs.state;

  function pad2(n) {
    return n < 10 ? "0" + n : "" + n;
  }

  function toLocalDateStr(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function addDays(dateStr, deltaDays) {
    const parts = String(dateStr || "").split("-").map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return toLocalDateStr(new Date());
    const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
    return toLocalDateStr(d);
  }

  function parseLocalDateTime(dateStr, timeStr) {
    const dp = String(dateStr || "").split("-").map(Number);
    if (dp.length !== 3 || !dp[0] || !dp[1] || !dp[2]) return NaN;
    let hh = 0;
    let mm = 0;
    if (timeStr && /^\d{1,2}:\d{2}/.test(timeStr)) {
      const tp = timeStr.split(":").map(Number);
      hh = Number.isFinite(tp[0]) ? tp[0] : 0;
      mm = Number.isFinite(tp[1]) ? tp[1] : 0;
    }
    return new Date(dp[0], dp[1] - 1, dp[2], hh, mm, 0, 0).getTime();
  }

  function getEventDateStr(ev) {
    if (ev && typeof ev._dateStr === "string") return ev._dateStr;
    if (ev && ev.date && /^\d{4}-\d{2}-\d{2}/.test(ev.date)) {
      return ev.date.slice(0, 10);
    }
    if (ev && ev.startIso) {
      const ms = Date.parse(ev.startIso);
      if (Number.isFinite(ms)) return toLocalDateStr(new Date(ms));
    }
    return "";
  }

  function getEventStartMs(ev) {
    if (!ev) return NaN;
    if (typeof ev._startMs === "number") return ev._startMs;
    const dStr = getEventDateStr(ev);
    if (ev.allDay) {
      return parseLocalDateTime(dStr, "00:00");
    }
    if (ev.startIso) {
      const parsed = Date.parse(ev.startIso);
      if (Number.isFinite(parsed)) return parsed;
    }
    return parseLocalDateTime(dStr, ev.startTime || "00:00");
  }

  function getEventEndMs(ev) {
    if (!ev) return NaN;
    if (typeof ev._endMs === "number") return ev._endMs;
    const dStr = getEventDateStr(ev);
    if (ev.allDay) {
      const start = parseLocalDateTime(dStr, "00:00");
      return Number.isFinite(start) ? start + 86400000 - 1 : NaN;
    }
    if (ev.endIso) {
      const parsed = Date.parse(ev.endIso);
      if (Number.isFinite(parsed)) return parsed;
    }
    const startMs = getEventStartMs(ev);
    if (ev.endTime && /^\d{1,2}:\d{2}/.test(ev.endTime)) {
      let endMs = parseLocalDateTime(dStr, ev.endTime);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs < startMs) {
        endMs += 86400000;
      }
      return endMs;
    }
    return Number.isFinite(startMs) ? startMs + 30 * 60000 : NaN;
  }

  function formatDisplayTime(hhmm) {
    if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm)) return "";
    const [hRaw, mRaw] = hhmm.split(":").map(Number);
    const use24 = state.config.clock24h !== false;
    if (use24) return `${pad2(hRaw)}:${pad2(mRaw)}`;
    const suffix = hRaw >= 12 ? " PM" : " AM";
    const h12 = hRaw % 12 || 12;
    return `${h12}:${pad2(mRaw)}${suffix}`;
  }

  function getEventTimeText(ev) {
    if (!ev) return "";
    if (ev.allDay) return t("calendar.allDay");
    const s = formatDisplayTime(ev.startTime);
    const e = formatDisplayTime(ev.endTime);
    if (s && e && s !== e) return `${s} – ${e}`;
    return s || "";
  }

  function formatCompactDate(dateStr) {
    const dp = String(dateStr || "").split("-").map(Number);
    if (dp.length !== 3 || !dp[0] || !dp[1] || !dp[2]) return dateStr;
    const d = new Date(dp[0], dp[1] - 1, dp[2]);
    const wd = t(`calendar.weekdaysShort.${WEEKDAY_KEYS[d.getDay()]}`);
    const mo = t(`calendar.monthsShort.${MONTH_KEYS[d.getMonth()]}`);
    const yr = dp[0] !== new Date().getFullYear() ? ` ${dp[0]}` : "";
    if (getLang() === "en") return `${wd}, ${mo} ${dp[2]}${yr}`;
    return `${wd}, ${dp[2]}. ${mo}${yr}`;
  }

  function formatDayHeading(dateStr, todayStr, tomorrowStr) {
    if (dateStr === todayStr) return t("calendar.todayLabel");
    if (dateStr === tomorrowStr) return t("calendar.tomorrowLabel");
    return formatCompactDate(dateStr);
  }

  function formatDurationShort(ms) {
    const secTotal = Math.max(0, Math.ceil(ms / 1000));
    if (secTotal < 60) {
      return `${secTotal}${t("calendar.countdown.secUnit")}`;
    }
    const minTotal = Math.ceil(ms / 60000);
    if (minTotal < 60) {
      return `${minTotal}${t("calendar.countdown.minUnit")}`;
    }
    const hours = Math.floor(minTotal / 60);
    const mins = minTotal % 60;
    if (hours < 24) {
      return mins > 0
        ? `${hours}${t("calendar.countdown.hourUnit")} ${mins}${t("calendar.countdown.minUnit")}`
        : `${hours}${t("calendar.countdown.hourUnit")}`;
    }
    const days = Math.floor(hours / 24);
    const remH = hours % 24;
    return remH > 0
      ? `${days}${t("calendar.countdown.dayUnit")} ${remH}${t("calendar.countdown.hourUnit")}`
      : `${days}${t("calendar.countdown.dayUnit")}`;
  }

  function isStageActive() {
    return typeof H.getActiveStage === "function" && H.getActiveStage() === "calendar";
  }

  function getCalendarPanel() {
    return $("calendar-stage") || document.querySelector(".calendar-panel");
  }

  function syncCalTopbarBtn(isActive = isStageActive()) {
    const btn = $("btn-cal-stage");
    const lbl = $("lbl-cal-stage");
    const stageApps = typeof H.getEnabledApps === "function" ? H.getEnabledApps("stage") : [];
    const isSingleStandalone = typeof H.hasMainApps === "function" && !H.hasMainApps() && stageApps.length <= 1;
    if (btn) {
      btn.classList.toggle("hidden", isSingleStandalone);
      btn.classList.toggle("active", Boolean(isActive));
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    }
    if (lbl) {
      lbl.textContent = isActive ? t("calendar.topbar.labelActive") : t("calendar.topbar.label");
    }
  }

  function updateTopbarDot(info, nowMs) {
    const dot = $("cal-topbar-dot");
    if (!dot) return;
    const isLive = Boolean(info && info.ev && info.mode === "live");
    const isImminent = Boolean(
      info && info.ev && info.mode === "upcoming"
      && Number.isFinite(info.startMs)
      && info.startMs >= nowMs
      && (info.startMs - nowMs) <= 60 * 60000
    );
    const nextState = isLive ? "live" : (isImminent ? "imminent" : "none");
    if (st.lastDotState === nextState) return;
    st.lastDotState = nextState;
    dot.classList.toggle("hidden", nextState === "none");
    dot.classList.toggle("is-live", nextState === "live");
  }

  function resolveEffectiveView(mode, width, height) {
    if (mode === "agenda" || mode === "month" || mode === "split") return mode;
    if (width > 0 && height > 0) {
      return (width >= CAL_AUTO_MIN_WIDTH && height >= CAL_AUTO_MIN_HEIGHT) ? "split" : "agenda";
    }
    return "split";
  }

  function syncLayoutMode(forceRender = false) {
    const panel = getCalendarPanel();
    if (!panel) return;

    if (st.panelWidth <= 0 || st.panelHeight <= 0) {
      const rect = panel.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        st.panelWidth = Math.round(rect.width);
        st.panelHeight = Math.round(rect.height);
      }
    }

    const w = st.panelWidth;
    const h = st.panelHeight;
    const prevEffective = st.effectiveView;
    const prevCompactMonthLabel = panel.classList.contains("is-cal-compact-w");
    const nextEffective = resolveEffectiveView(st.viewMode, w, h);
    st.effectiveView = nextEffective;

    panel.dataset.calViewMode = st.viewMode;
    panel.dataset.calEffectiveView = nextEffective;
    panel.classList.toggle("is-cal-narrow", w > 0 && w < CAL_AUTO_MIN_WIDTH);
    panel.classList.toggle("is-cal-compact-w", w > 0 && w < 360);
    panel.classList.toggle("is-cal-short", h > 0 && h < CAL_AUTO_MIN_HEIGHT);
    panel.classList.toggle("is-cal-tiny-h", h > 0 && h < 340);
    panel.classList.toggle("is-cal-ultra-short", h > 0 && h < 250);
    panel.classList.toggle("is-cal-split-side", nextEffective === "split" && (w <= 0 || w >= 480));
    panel.classList.toggle("is-cal-split-stacked", nextEffective === "split" && w > 0 && w < 480);

    const viewSwitch = $("cal-view-switch");
    if (viewSwitch) {
      viewSwitch.querySelectorAll(".cal-view-btn[data-cal-view]").forEach((btn) => {
        const active = btn.dataset.calView === st.viewMode;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    const nextCompactMonthLabel = panel.classList.contains("is-cal-compact-w");
    if (forceRender || prevEffective !== nextEffective || prevCompactMonthLabel !== nextCompactMonthLabel) {
      renderMiniMonth();
      renderAgenda();
    }
  }

  function setViewMode(mode, opts = {}) {
    const nextMode = CAL_VIEW_MODES.includes(mode) ? mode : "auto";
    if (nextMode === "month" && !opts.preserveReturn) {
      st.returnViewFromMonth = (st.viewMode === "auto" || st.viewMode === "agenda") ? st.viewMode : "";
    } else if (nextMode !== "month" && !opts.preserveReturn) {
      st.returnViewFromMonth = "";
    }
    st.viewMode = nextMode;
    saveViewMode(nextMode);
    syncLayoutMode(true);
  }

  function initPanelResizeObserver() {
    const panel = getCalendarPanel();
    if (!panel) return;
    if (st.resizeObserver) {
      try { st.resizeObserver.disconnect(); } catch (e) {}
      st.resizeObserver = null;
    }

    const updateSize = (w, h) => {
      const rw = Math.round(w);
      const rh = Math.round(h);
      if (rw <= 0 || rh <= 0) return;
      if (rw === st.panelWidth && rh === st.panelHeight) return;
      st.panelWidth = rw;
      st.panelHeight = rh;
      syncLayoutMode(false);
    };

    const rect = panel.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      st.panelWidth = Math.round(rect.width);
      st.panelHeight = Math.round(rect.height);
    }

    if (typeof ResizeObserver === "function") {
      let rafId = 0;
      st.resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        const cr = entry ? entry.contentRect : panel.getBoundingClientRect();
        const rw = Math.round(cr.width);
        const rh = Math.round(cr.height);
        if (rw <= 0 || rh <= 0) return;
        if (rw === st.panelWidth && rh === st.panelHeight) return;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          updateSize(rw, rh);
        });
      });
      st.resizeObserver.observe(panel);
    } else {
      window.addEventListener("resize", () => {
        const r = panel.getBoundingClientRect();
        updateSize(r.width, r.height);
      });
    }
  }

  function mountModalPortal() {
    const panel = getCalendarPanel();
    const panelModal = panel ? panel.querySelector("#cal-modal") : null;
    if (panelModal) {
      document.querySelectorAll('body > #cal-modal[data-cal-portal="1"]').forEach((stale) => {
        if (stale !== panelModal) stale.remove();
      });
      panelModal.dataset.calPortal = "1";
      if (panelModal.parentElement !== document.body) {
        document.body.appendChild(panelModal);
      }
      return;
    }
    const existing = document.querySelector("body > #cal-modal");
    if (existing) existing.dataset.calPortal = "1";
  }

  function buildDemoEvents() {
    const now = new Date();
    const todayStr = toLocalDateStr(now);
    const tomorrowStr = addDays(todayStr, 1);
    const plus2Str = addDays(todayStr, 2);

    const liveStart = new Date(now.getTime() - 22 * 60000);
    const liveEnd = new Date(now.getTime() + 38 * 60000);
    // Keep live event anchored cleanly inside today if near midnight
    const liveSameDay = toLocalDateStr(liveStart) === todayStr && toLocalDateStr(liveEnd) === todayStr;
    const ev1Start = liveSameDay ? `${pad2(liveStart.getHours())}:${pad2(liveStart.getMinutes())}` : "00:05";
    const ev1End = liveSameDay ? `${pad2(liveEnd.getHours())}:${pad2(liveEnd.getMinutes())}` : "23:55";

    const nextStart = new Date(now.getTime() + 75 * 60000);
    const nextEnd = new Date(nextStart.getTime() + 60 * 60000);
    const nextOnToday = toLocalDateStr(nextStart) === todayStr && toLocalDateStr(nextEnd) === todayStr;

    return [
      {
        id: "demo-1",
        title: t("calendar.demo.ev1Title"),
        date: todayStr,
        startTime: ev1Start,
        endTime: ev1End,
        startIso: liveSameDay ? liveStart.toISOString() : "",
        endIso: liveSameDay ? liveEnd.toISOString() : "",
        allDay: false,
        color: "#10b981",
        location: t("calendar.demo.ev1Loc"),
        notes: "",
        source: "ics",
        feedId: "demo-team",
        feedName: t("calendar.demo.feedTeam"),
        done: false,
      },
      {
        id: "demo-2",
        title: t("calendar.demo.ev2Title"),
        date: nextOnToday ? todayStr : tomorrowStr,
        startTime: nextOnToday ? `${pad2(nextStart.getHours())}:${pad2(nextStart.getMinutes())}` : "10:30",
        endTime: nextOnToday ? `${pad2(nextEnd.getHours())}:${pad2(nextEnd.getMinutes())}` : "11:30",
        startIso: nextOnToday ? nextStart.toISOString() : "",
        endIso: nextOnToday ? nextEnd.toISOString() : "",
        allDay: false,
        color: "#00d2ff",
        location: t("calendar.demo.ev2Loc"),
        notes: "",
        source: "local",
        feedId: "",
        feedName: "",
        done: false,
      },
      {
        id: "demo-3",
        title: t("calendar.demo.ev3Title"),
        date: todayStr,
        startTime: "",
        endTime: "",
        allDay: true,
        color: "#f59e0b",
        location: "",
        notes: "",
        source: "local",
        feedId: "",
        feedName: "",
        done: false,
      },
      {
        id: "demo-4",
        title: t("calendar.demo.ev4Title"),
        date: tomorrowStr,
        startTime: "09:30",
        endTime: "10:15",
        allDay: false,
        color: "#8b5cf6",
        location: t("calendar.demo.ev4Loc"),
        notes: "",
        source: "ics",
        feedId: "demo-work",
        feedName: t("calendar.demo.feedWork"),
        done: false,
      },
      {
        id: "demo-5",
        title: t("calendar.demo.ev5Title"),
        date: plus2Str,
        startTime: "19:30",
        endTime: "21:30",
        allDay: false,
        color: "#f43f5e",
        location: t("calendar.demo.ev5Loc"),
        notes: "",
        source: "local",
        feedId: "",
        feedName: "",
        done: false,
      },
    ];
  }

  function ensureDemoEvents() {
    const lang = getLang();
    const dayKey = toLocalDateStr(new Date());
    if (!st.demoEvents || st.demoLang !== lang || st.demoDayKey !== dayKey) {
      // Preserve user's custom demo edits/additions only when language didn't force rebuild
      if (!st.demoEvents || st.demoDayKey !== dayKey) {
        st.demoEvents = buildDemoEvents();
      } else {
        const fresh = buildDemoEvents();
        const byId = new Map(fresh.map((e) => [e.id, e]));
        st.demoEvents = st.demoEvents.map((ev) => {
          const tpl = byId.get(ev.id);
          if (!tpl) return ev;
          return Object.assign({}, ev, {
            title: tpl.title,
            location: tpl.location,
            feedName: tpl.feedName,
          });
        });
      }
      st.demoLang = lang;
      st.demoDayKey = dayKey;
      rebuildEventIndex(st.demoEvents);
    }
    return st.demoEvents;
  }

  function getActiveEvents() {
    return state.config.demoMode ? ensureDemoEvents() : st.events;
  }

  function sortEventsChrono(list) {
    return list.slice().sort((a, b) => {
      const da = getEventDateStr(a);
      const db = getEventDateStr(b);
      if (da !== db) return da < db ? -1 : 1;
      if (Boolean(a.allDay) !== Boolean(b.allDay)) return a.allDay ? -1 : 1;
      const sa = getEventStartMs(a);
      const sb = getEventStartMs(b);
      if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });
  }

  function precomputeEventDates(ev) {
    if (!ev) return;
    delete ev._dateStr;
    delete ev._startMs;
    delete ev._endMs;
    ev._dateStr = getEventDateStr(ev);
    ev._startMs = getEventStartMs(ev);
    ev._endMs = getEventEndMs(ev);
  }

  function rebuildEventIndex(sourceList) {
    const events = Array.isArray(sourceList) ? sourceList : getActiveEvents();
    for (let i = 0; i < events.length; i++) {
      precomputeEventDates(events[i]);
    }
    const sorted = sortEventsChrono(events);
    const dotsByDate = new Map();
    const eventsByDate = new Map();

    for (let i = 0; i < sorted.length; i++) {
      const ev = sorted[i];
      const dStr = ev._dateStr;
      if (!dStr) continue;

      let dArr = dotsByDate.get(dStr);
      if (!dArr) {
        dArr = [];
        dotsByDate.set(dStr, dArr);
      }
      if (dArr.length < 3) {
        dArr.push(ev.color || "#00d2ff");
      }

      let eArr = eventsByDate.get(dStr);
      if (!eArr) {
        eArr = [];
        eventsByDate.set(dStr, eArr);
      }
      eArr.push(ev);
    }

    st.sortedEvents = sorted;
    st.dotsByDate = dotsByDate;
    st.eventsByDate = eventsByDate;
    st.indexedSourceRef = events;
    st.nextUpCache = null;
    st.nextUpBoundaryMs = 0;
    st.lastBannerSig = "";
  }

  function ensureIndexed() {
    const events = getActiveEvents();
    if (st.indexedSourceRef !== events) {
      rebuildEventIndex(events);
    }
  }

  function findNextUpEvent(nowMs) {
    ensureIndexed();
    const events = st.sortedEvents;
    const todayStr = toLocalDateStr(new Date(nowMs));

    const liveTimed = [];
    const upcomingTimed = [];
    const todayAllDay = [];
    const futureAllDay = [];

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.done) continue;
      const dStr = ev._dateStr || "";
      if (!dStr) continue;
      if (ev.allDay) {
        if (dStr === todayStr) todayAllDay.push(ev);
        else if (dStr > todayStr) futureAllDay.push(ev);
        continue;
      }
      const sMs = ev._startMs;
      const eMs = ev._endMs;
      if (!Number.isFinite(sMs)) continue;
      if (sMs <= nowMs && Number.isFinite(eMs) && nowMs < eMs) {
        liveTimed.push({ ev, sMs, eMs });
      } else if (sMs > nowMs) {
        upcomingTimed.push({ ev, sMs, eMs });
      }
    }

    if (liveTimed.length > 0) {
      liveTimed.sort((a, b) => a.eMs - b.eMs);
      return { ev: liveTimed[0].ev, mode: "live", startMs: liveTimed[0].sMs, endMs: liveTimed[0].eMs };
    }
    if (upcomingTimed.length > 0) {
      upcomingTimed.sort((a, b) => a.sMs - b.sMs);
      return { ev: upcomingTimed[0].ev, mode: "upcoming", startMs: upcomingTimed[0].sMs, endMs: upcomingTimed[0].eMs };
    }
    if (todayAllDay.length > 0) {
      return { ev: todayAllDay[0], mode: "liveAllDay", startMs: parseLocalDateTime(todayStr, "00:00"), endMs: parseLocalDateTime(todayStr, "23:59") };
    }
    if (futureAllDay.length > 0) {
      futureAllDay.sort((a, b) => getEventDateStr(a).localeCompare(getEventDateStr(b)));
      const dStr = getEventDateStr(futureAllDay[0]);
      return { ev: futureAllDay[0], mode: "upcoming", startMs: parseLocalDateTime(dStr, "00:00"), endMs: parseLocalDateTime(dStr, "23:59") };
    }
    if (!state.config.demoMode && st.serverNextEvent && st.serverNextEvent.title) {
      const sev = st.serverNextEvent;
      const sMs = getEventStartMs(sev);
      const eMs = getEventEndMs(sev);
      const mode = sev.allDay
        ? (getEventDateStr(sev) === todayStr ? "liveAllDay" : "upcoming")
        : (Number.isFinite(sMs) && Number.isFinite(eMs) && sMs <= nowMs && nowMs < eMs ? "live" : "upcoming");
      return { ev: sev, mode, startMs: sMs, endMs: eMs };
    }
    return null;
  }

  function updateNextUpBanner() {
    const banner = $("cal-next-banner");
    const colorEl = $("cal-next-color");
    const badgeEl = $("cal-next-badge");
    const cdEl = $("cal-next-countdown");
    const titleEl = $("cal-next-title");
    const metaEl = $("cal-next-meta");
    if (!banner || !badgeEl || !cdEl || !titleEl || !metaEl) return;

    ensureIndexed();
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const todayStr = toLocalDateStr(nowDate);
    const tomorrowStr = addDays(todayStr, 1);

    if (!st.nextUpCache || nowMs >= st.nextUpBoundaryMs) {
      const info = findNextUpEvent(nowMs);
      const nextMidnightMs = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1).getTime();
      let boundaryMs = nextMidnightMs;
      if (info) {
        if (info.mode === "live" && Number.isFinite(info.endMs) && info.endMs > nowMs) {
          boundaryMs = Math.min(boundaryMs, info.endMs);
        } else if (info.mode === "upcoming" && Number.isFinite(info.startMs) && info.startMs > nowMs) {
          boundaryMs = Math.min(boundaryMs, info.startMs);
        }
      }
      st.nextUpCache = info;
      st.nextUpBoundaryMs = boundaryMs;
    }

    const info = st.nextUpCache;
    st.nextUpEvent = info ? info.ev : null;
    updateTopbarDot(info, nowMs);

    if (!info || !info.ev) {
      const emptyBadge = t("calendar.clearSchedule");
      const emptyTitle = t("calendar.noUpcoming");
      const emptySig = `empty|${emptyBadge}|${emptyTitle}`;
      if (st.lastBannerSig === emptySig) return;
      st.lastBannerSig = emptySig;

      banner.classList.add("is-empty");
      banner.classList.remove("is-live");
      if (colorEl) colorEl.style.background = "";
      badgeEl.textContent = emptyBadge;
      cdEl.textContent = "";
      titleEl.textContent = emptyTitle;
      metaEl.textContent = "";
      return;
    }

    const { ev, mode, startMs, endMs } = info;
    const isLive = mode === "live" || mode === "liveAllDay";
    const badgeText = isLive ? t("calendar.liveNow") : t("calendar.nextUp");
    const titleText = ev.title || "";
    const evDate = getEventDateStr(ev);
    let cdText = "";
    if (mode === "live") {
      cdText = t("calendar.countdown.liveLeft", { time: formatDurationShort(endMs - nowMs) });
    } else if (mode === "liveAllDay") {
      cdText = t("calendar.countdown.liveAllDay");
    } else if (evDate === todayStr) {
      cdText = t("calendar.countdown.inTime", { time: formatDurationShort(startMs - nowMs) });
    } else if (evDate === tomorrowStr) {
      cdText = ev.allDay
        ? t("calendar.countdown.tomorrowAllDay")
        : t("calendar.countdown.tomorrowAt", { time: formatDisplayTime(ev.startTime) });
    } else {
      const dateLbl = formatCompactDate(evDate);
      cdText = ev.allDay
        ? t("calendar.countdown.futureAllDay", { date: dateLbl })
        : t("calendar.countdown.futureAt", { date: dateLbl, time: formatDisplayTime(ev.startTime) });
    }

    const metaParts = [];
    const timeText = getEventTimeText(ev);
    if (timeText) metaParts.push(timeText);
    if (ev.location) metaParts.push(ev.location);
    if (ev.source === "ics" && ev.feedName) metaParts.push(ev.feedName);
    const metaText = metaParts.join(" · ");
    const colorVal = ev.color || "var(--accent)";

    const sig = `${isLive ? 1 : 0}|${ev.id || ""}|${colorVal}|${badgeText}|${cdText}|${titleText}|${metaText}`;
    if (st.lastBannerSig === sig) return;
    st.lastBannerSig = sig;

    banner.classList.remove("is-empty");
    banner.classList.toggle("is-live", isLive);
    if (colorEl) colorEl.style.background = colorVal;
    badgeEl.textContent = badgeText;
    titleEl.textContent = titleText;
    cdEl.textContent = cdText;
    metaEl.textContent = metaText;
  }

  function renderMiniMonth() {
    const labelEl = $("cal-month-label");
    const wdEl = $("cal-weekdays");
    const gridEl = $("cal-grid");
    if (!labelEl || !wdEl || !gridEl) return;

    ensureIndexed();
    const year = st.viewYear;
    const month = st.viewMonth;
    const weekStart = state.config.calendarWeekStart === "sun" ? "sun" : "mon";
    const startDow = weekStart === "sun" ? 0 : 1;

    const useShortMonth = st.panelWidth > 0 && st.panelWidth < 340;
    const monthKey = useShortMonth ? "monthsShort" : "months";
    labelEl.textContent = `${t(`calendar.${monthKey}.${MONTH_KEYS[month]}`)} ${year}`;

    // Weekdays row
    const wdHtml = [];
    for (let i = 0; i < 7; i++) {
      const dow = (startDow + i) % 7;
      wdHtml.push(`<div class="cal-weekday">${escapeHtml(t(`calendar.weekdaysShort.${WEEKDAY_KEYS[dow]}`))}</div>`);
    }
    wdEl.innerHTML = wdHtml.join("");

    const dotsByDate = st.dotsByDate;

    const firstDay = new Date(year, month, 1);
    const firstDow = firstDay.getDay();
    const leadDays = (firstDow - startDow + 7) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = leadDays + daysInMonth > 35 ? 42 : 35;
    const todayStr = toLocalDateStr(new Date());

    const cellsHtml = [];
    for (let idx = 0; idx < totalCells; idx++) {
      const cellDate = new Date(year, month, 1 - leadDays + idx);
      const cellStr = toLocalDateStr(cellDate);
      const isOutside = cellDate.getMonth() !== month;
      const isToday = cellStr === todayStr;
      const isSelected = Boolean(st.selectedDate && cellStr === st.selectedDate);
      const dots = dotsByDate.get(cellStr) || [];

      const cls = ["cal-day-btn"];
      if (isOutside) cls.push("is-outside");
      if (isToday) cls.push("is-today");
      if (isSelected) cls.push("is-selected");

      const dotsHtml = dots.map((c) => `<span class="cal-dot" style="background:${escapeAttr(c)}"></span>`).join("");
      cellsHtml.push(
        `<button type="button" class="${cls.join(" ")}" data-date="${escapeAttr(cellStr)}" aria-label="${escapeAttr(cellStr)}">` +
          `<span class="cal-day-num">${cellDate.getDate()}</span>` +
          `<span class="cal-day-dots">${dotsHtml}</span>` +
        `</button>`
      );
    }
    gridEl.innerHTML = cellsHtml.join("");

    const todayBtn = $("cal-btn-today");
    if (todayBtn) {
      const nowD = new Date();
      const onDefault = !st.selectedDate && st.viewYear === nowD.getFullYear() && st.viewMonth === nowD.getMonth();
      todayBtn.classList.toggle("is-active", onDefault);
    }
  }

  function renderAgenda() {
    const filterBar = $("cal-filter-bar");
    const filterLabel = $("cal-filter-label");
    const pickBtn = $("cal-btn-pick-date");
    const clearBtn = $("cal-btn-clear-filter");
    const listEl = $("cal-agenda-list");
    if (!listEl) return;

    ensureIndexed();
    const nowMs = Date.now();
    const todayStr = toLocalDateStr(new Date(nowMs));
    const tomorrowStr = addDays(todayStr, 1);
    const effectiveView = st.effectiveView || "split";
    const isAgendaOnly = effectiveView === "agenda";
    const sorted = st.sortedEvents;

    let filtered;
    let remainingCount = 0;
    if (st.selectedDate) {
      filtered = st.eventsByDate.get(st.selectedDate) || [];
      if (filterBar && filterLabel) {
        filterBar.classList.remove("hidden", "is-scope-bar");
        const compactDate = formatCompactDate(st.selectedDate);
        filterLabel.textContent = (st.panelWidth > 0 && st.panelWidth < 340)
          ? compactDate
          : t("calendar.filterPrefix", { date: compactDate });
      }
      if (pickBtn) pickBtn.classList.toggle("hidden", !isAgendaOnly);
      if (clearBtn) clearBtn.classList.remove("hidden");
    } else {
      if (filterBar) {
        if (isAgendaOnly && filterLabel) {
          filterBar.classList.remove("hidden");
          filterBar.classList.add("is-scope-bar");
          filterLabel.textContent = t("calendar.showUpcoming");
          if (pickBtn) pickBtn.classList.remove("hidden");
          if (clearBtn) clearBtn.classList.add("hidden");
        } else {
          filterBar.classList.add("hidden");
          filterBar.classList.remove("is-scope-bar");
          if (pickBtn) pickBtn.classList.add("hidden");
          if (clearBtn) clearBtn.classList.add("hidden");
        }
      }
      const allUpcoming = sorted.filter((ev) => ev._dateStr >= todayStr);
      if (allUpcoming.length > st.agendaLimit) {
        remainingCount = allUpcoming.length - st.agendaLimit;
        filtered = allUpcoming.slice(0, st.agendaLimit);
      } else {
        filtered = allUpcoming;
      }
    }

    if (filtered.length === 0) {
      const emptyMsg = st.selectedDate ? t("calendar.emptyDay") : t("calendar.emptyUpcoming");
      listEl.innerHTML =
        `<div class="cal-agenda-empty">` +
          `<div>${escapeHtml(emptyMsg)}</div>` +
          `<button type="button" class="cal-empty-add-btn" id="cal-btn-empty-add">${escapeHtml(t("calendar.addForDay"))}</button>` +
        `</div>`;
      const emptyAdd = $("cal-btn-empty-add");
      if (emptyAdd) {
        emptyAdd.addEventListener("click", () => openEventModal(null, st.selectedDate || todayStr));
      }
      return;
    }

    const groups = [];
    const groupMap = new Map();
    for (const ev of filtered) {
      const dStr = getEventDateStr(ev);
      let grp = groupMap.get(dStr);
      if (!grp) {
        grp = { date: dStr, items: [] };
        groupMap.set(dStr, grp);
        groups.push(grp);
      }
      grp.items.push(ev);
    }

    const html = groups.map((grp) => {
      const isToday = grp.date === todayStr;
      const headText = formatDayHeading(grp.date, todayStr, tomorrowStr);
      const itemsHtml = grp.items.map((ev) => {
        const sMs = getEventStartMs(ev);
        const eMs = getEventEndMs(ev);
        const isLive = !ev.done && !ev.allDay && Number.isFinite(sMs) && Number.isFinite(eMs) && sMs <= nowMs && nowMs < eMs;
        const isPast = !ev.done && !ev.allDay && Number.isFinite(eMs) && eMs <= nowMs;
        const isLocal = ev.source !== "ics";

        const cls = ["cal-event-item"];
        if (isLocal) cls.push("is-editable");
        if (isLive) cls.push("is-live");
        if (isPast) cls.push("is-past");
        if (ev.done) cls.push("is-done");

        const timeLabel = ev.allDay
          ? t("calendar.allDay")
          : (ev.endTime && ev.endTime !== ev.startTime
            ? `${formatDisplayTime(ev.startTime)}<br>${formatDisplayTime(ev.endTime)}`
            : formatDisplayTime(ev.startTime));

        const locHtml = ev.location
          ? `<div class="cal-event-sub">` +
              `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>` +
              `<span>${escapeHtml(ev.location)}</span>` +
            `</div>`
          : "";

        let sideHtml = "";
        if (!isLocal && ev.feedName) {
          sideHtml = `<span class="cal-feed-badge" title="${escapeAttr(ev.feedName)}">${escapeHtml(ev.feedName)}</span>`;
        } else if (isLocal) {
          sideHtml =
            `<button type="button" class="cal-check-btn ${ev.done ? "is-checked" : ""}" data-toggle-id="${escapeAttr(ev.id)}" aria-label="${escapeAttr(t("calendar.toggleDoneAria"))}" title="${escapeAttr(t("calendar.toggleDoneAria"))}">` +
              `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>` +
            `</button>`;
        }

        return (
          `<div class="${cls.join(" ")}" data-event-id="${escapeAttr(ev.id)}" data-source="${escapeAttr(ev.source || "local")}">` +
            `<span class="cal-event-bar" style="background:${escapeAttr(ev.color || "#00d2ff")}"></span>` +
            `<div class="cal-event-time">${timeLabel}</div>` +
            `<div class="cal-event-main">` +
              `<div class="cal-event-title">${escapeHtml(ev.title || "")}</div>` +
              locHtml +
            `</div>` +
            `<div class="cal-event-side">${sideHtml}</div>` +
          `</div>`
        );
      }).join("");

      return (
        `<div class="cal-day-group">` +
          `<div class="cal-day-group-head ${isToday ? "is-today" : ""}">${escapeHtml(headText)}</div>` +
          itemsHtml +
        `</div>`
      );
    }).join("");

    const moreBtnHtml = remainingCount > 0
      ? `<button type="button" class="cal-load-more-btn" data-action="load-more">${escapeHtml(t("calendar.loadMore", { count: remainingCount }))}</button>`
      : "";

    listEl.innerHTML = html + moreBtnHtml;
  }

  function renderAll() {
    ensureIndexed();
    st.lastTodayStr = toLocalDateStr(new Date());
    st.lastWeekStart = state.config.calendarWeekStart === "sun" ? "sun" : "mon";
    st.lastClock24h = state.config.clock24h !== false;
    renderMiniMonth();
    renderAgenda();
    updateNextUpBanner();
  }

  async function fetchCalendarEvents(targetVer) {
    if (state.config.demoMode) return;
    if (st.loadingEvents) {
      st.pendingReload = true;
      return;
    }
    const verKey = targetVer !== null && targetVer !== undefined ? String(targetVer) : "__init__";
    st.loadingEvents = true;
    st.fetchingVersion = verKey;
    try {
      const res = await fetch("/api/calendar/events", { cache: "no-store" });
      if (!res.ok) {
        st.lastFetchErrAt = Date.now();
        return;
      }
      const json = await res.json();
      if (!json || json.ok === false) {
        st.lastFetchErrAt = Date.now();
        return;
      }
      st.events = Array.isArray(json.events) ? json.events : [];
      if (json.eventsVersion !== undefined && json.eventsVersion !== null) {
        st.loadedVersion = String(json.eventsVersion);
      } else {
        st.loadedVersion = targetVer !== null && targetVer !== undefined ? String(targetVer) : "0";
      }
      st.lastFetchErrAt = 0;
      rebuildEventIndex(st.events);
      if (json.feedsStatus !== undefined) {
        st.feedsStatus = json.feedsStatus;
        renderFeedsStatusSummary();
      }
      if (typeof json.syncing === "boolean") {
        setSyncingUi(json.syncing);
      }
      renderAll();
    } catch (e) {
      st.lastFetchErrAt = Date.now();
    } finally {
      st.loadingEvents = false;
      st.fetchingVersion = null;
      if (st.pendingReload) {
        st.pendingReload = false;
        fetchCalendarEvents();
      }
    }
  }

  function setSyncingUi(syncing) {
    const next = Boolean(syncing);
    if (st.syncing === next) return;
    st.syncing = next;
    const btn = $("cal-btn-refresh");
    if (btn) btn.classList.toggle("is-syncing", st.syncing);
  }

  function resetDeleteConfirm() {
    st.deleteConfirm = false;
    clearTimeout(st.deleteTimer);
    const delBtn = $("cal-btn-delete");
    if (delBtn) {
      delBtn.classList.remove("is-confirm");
      delBtn.textContent = t("calendar.modal.delete");
    }
  }

  function syncAllDayInputs() {
    const allDay = Boolean($("cal-inp-allday") && $("cal-inp-allday").checked);
    const timeRow = $("cal-time-row");
    if (timeRow) timeRow.classList.toggle("hidden", allDay);
  }

  function setModalColor(color) {
    const target = CAL_COLORS.includes(color) ? color : CAL_COLORS[0];
    document.querySelectorAll("#cal-color-picker .cal-color-dot").forEach((dot) => {
      dot.classList.toggle("active", dot.dataset.color === target);
    });
  }

  function showModalError(msg) {
    const errEl = $("cal-modal-error");
    if (!errEl) return;
    if (!msg) {
      errEl.classList.add("hidden");
      errEl.textContent = "";
    } else {
      errEl.textContent = msg;
      errEl.classList.remove("hidden");
    }
  }

  function openEventModal(ev, defaultDate) {
    mountModalPortal();
    const modal = $("cal-modal");
    if (!modal) return;
    if (document.activeElement instanceof HTMLElement && !modal.contains(document.activeElement)) {
      st.lastFocusedBeforeModal = document.activeElement;
    }
    resetDeleteConfirm();
    showModalError("");

    const isEdit = Boolean(ev && ev.id);
    st.editingId = isEdit ? String(ev.id) : "";

    if ($("cal-modal-title")) {
      $("cal-modal-title").textContent = isEdit ? t("calendar.modal.editTitle") : t("calendar.modal.newTitle");
    }
    if ($("cal-inp-title")) {
      $("cal-inp-title").value = isEdit ? (ev.title || "") : "";
      $("cal-inp-title").classList.remove("is-invalid");
    }
    if ($("cal-inp-date")) {
      $("cal-inp-date").value = isEdit
        ? (getEventDateStr(ev) || toLocalDateStr(new Date()))
        : (defaultDate || st.selectedDate || toLocalDateStr(new Date()));
      $("cal-inp-date").classList.remove("is-invalid");
    }
    if ($("cal-inp-allday")) {
      $("cal-inp-allday").checked = isEdit ? Boolean(ev.allDay) : false;
    }
    if ($("cal-inp-start")) {
      $("cal-inp-start").value = isEdit && ev.startTime ? ev.startTime : "09:00";
    }
    if ($("cal-inp-end")) {
      $("cal-inp-end").value = isEdit && ev.endTime ? ev.endTime : "10:00";
    }
    if ($("cal-inp-location")) {
      $("cal-inp-location").value = isEdit ? (ev.location || "") : "";
    }
    if ($("cal-inp-notes")) {
      $("cal-inp-notes").value = isEdit ? (ev.notes || "") : "";
    }
    setModalColor(isEdit ? ev.color : CAL_COLORS[0]);
    syncAllDayInputs();

    const delBtn = $("cal-btn-delete");
    if (delBtn) delBtn.classList.toggle("hidden", !isEdit);

    modal.classList.remove("hidden");
    setTimeout(() => {
      if ($("cal-inp-title")) $("cal-inp-title").focus();
    }, 30);
  }

  function closeEventModal() {
    const modal = $("cal-modal");
    if (modal) modal.classList.add("hidden");
    resetDeleteConfirm();
    showModalError("");
    st.editingId = "";
    if (st.lastFocusedBeforeModal && typeof st.lastFocusedBeforeModal.focus === "function" && document.contains(st.lastFocusedBeforeModal)) {
      try { st.lastFocusedBeforeModal.focus(); } catch (e) {}
    }
    st.lastFocusedBeforeModal = null;
  }

  async function saveEventModal(e) {
    if (e) e.preventDefault();
    if (st.saving) return;

    const titleEl = $("cal-inp-title");
    const dateEl = $("cal-inp-date");
    const allDayEl = $("cal-inp-allday");
    const startEl = $("cal-inp-start");
    const endEl = $("cal-inp-end");
    const locEl = $("cal-inp-location");
    const notesEl = $("cal-inp-notes");
    const activeDot = document.querySelector("#cal-color-picker .cal-color-dot.active");

    const title = titleEl ? titleEl.value.trim() : "";
    const date = dateEl ? dateEl.value.trim() : "";
    const allDay = Boolean(allDayEl && allDayEl.checked);
    const startTime = allDay ? "" : (startEl ? startEl.value.trim() : "09:00");
    const endTime = allDay ? "" : (endEl ? endEl.value.trim() : "");
    const color = activeDot ? activeDot.dataset.color : CAL_COLORS[0];
    const location = locEl ? locEl.value.trim() : "";
    const notes = notesEl ? notesEl.value.trim() : "";

    if (titleEl) titleEl.classList.toggle("is-invalid", !title);
    if (dateEl) dateEl.classList.toggle("is-invalid", !date);

    if (!title) {
      showModalError(t("calendar.modal.errTitle"));
      if (titleEl) titleEl.focus();
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showModalError(t("calendar.modal.errDate"));
      if (dateEl) dateEl.focus();
      return;
    }
    if (!allDay && startTime && endTime && endTime < startTime) {
      showModalError(t("calendar.modal.errTimeRange"));
      return;
    }

    const payload = {
      title,
      date,
      startTime,
      endTime,
      allDay,
      color,
      location,
      notes,
    };
    if (st.editingId) payload.id = st.editingId;

    if (state.config.demoMode) {
      const list = ensureDemoEvents();
      if (st.editingId) {
        const idx = list.findIndex((item) => item.id === st.editingId);
        if (idx >= 0) list[idx] = Object.assign({}, list[idx], payload);
      } else {
        list.push(Object.assign({
          id: "demo-local-" + Date.now(),
          source: "local",
          feedId: "",
          feedName: "",
          done: false,
        }, payload));
      }
      rebuildEventIndex(list);
      closeEventModal();
      renderAll();
      return;
    }

    st.saving = true;
    const saveBtn = $("cal-btn-save");
    if (saveBtn) saveBtn.disabled = true;
    try {
      const res = await apiPost("/api/calendar/events", payload);
      if (!res || res.ok === false) {
        showModalError(t("calendar.modal.errSave"));
        return;
      }
      if (res.event) {
        const idx = st.events.findIndex((item) => item.id === res.event.id);
        if (idx >= 0) st.events[idx] = res.event;
        else st.events.push(res.event);
      }
      if (res.eventsVersion !== undefined && res.eventsVersion !== null) {
        st.loadedVersion = String(res.eventsVersion);
      }
      rebuildEventIndex(st.events);
      closeEventModal();
      renderAll();
    } finally {
      st.saving = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async function handleDeleteEvent() {
    const delBtn = $("cal-btn-delete");
    if (!delBtn || !st.editingId) return;

    if (!st.deleteConfirm) {
      st.deleteConfirm = true;
      delBtn.classList.add("is-confirm");
      delBtn.textContent = t("calendar.modal.deleteConfirm");
      clearTimeout(st.deleteTimer);
      st.deleteTimer = setTimeout(resetDeleteConfirm, 3500);
      return;
    }

    const idToDelete = st.editingId;
    resetDeleteConfirm();

    if (state.config.demoMode) {
      const list = ensureDemoEvents();
      st.demoEvents = list.filter((item) => item.id !== idToDelete);
      rebuildEventIndex(st.demoEvents);
      closeEventModal();
      renderAll();
      return;
    }

    const prevEvents = st.events;
    st.events = prevEvents.filter((item) => item.id !== idToDelete);
    rebuildEventIndex(st.events);
    closeEventModal();
    renderAll();

    const res = await apiPost("/api/calendar/events/delete", { id: idToDelete });
    if (res && res.ok !== false) {
      if (res.eventsVersion !== undefined && res.eventsVersion !== null) {
        st.loadedVersion = String(res.eventsVersion);
      }
    } else {
      st.events = prevEvents;
      rebuildEventIndex(st.events);
      renderAll();
    }
  }

  async function handleToggleDone(eventId) {
    if (!eventId) return;
    if (state.config.demoMode) {
      const list = ensureDemoEvents();
      const target = list.find((ev) => ev.id === eventId);
      if (target) target.done = !target.done;
      rebuildEventIndex(list);
      renderAgenda();
      updateNextUpBanner();
      return;
    }

    const target = st.events.find((ev) => ev.id === eventId);
    const prevDone = target ? Boolean(target.done) : false;
    if (target) {
      target.done = !prevDone;
      st.nextUpCache = null;
      st.nextUpBoundaryMs = 0;
      st.lastBannerSig = "";
      renderAgenda();
      updateNextUpBanner();
    }

    const res = await apiPost("/api/calendar/events/toggle-done", { id: eventId });
    if (res && res.ok !== false) {
      if (res.event) {
        const idx = st.events.findIndex((ev) => ev.id === eventId);
        if (idx >= 0) st.events[idx] = res.event;
      }
      if (res.eventsVersion !== undefined && res.eventsVersion !== null) {
        st.loadedVersion = String(res.eventsVersion);
      }
      rebuildEventIndex(st.events);
    } else if (target) {
      target.done = prevDone;
      rebuildEventIndex(st.events);
      renderAgenda();
      updateNextUpBanner();
    }
  }

  /* ================= SETTINGS DRAWER INTEGRATION ================= */
  async function pasteClipboardInto(inputEl, btnEl) {
    if (!inputEl || !btnEl) return;
    let text = "";
    try {
      const res = await fetch("/api/clipboard", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json.text === "string") text = json.text.trim();
      }
    } catch (e) {}
    if (!text && navigator.clipboard && typeof navigator.clipboard.readText === "function") {
      try { text = (await navigator.clipboard.readText()).trim(); } catch (e) {}
    }
    if (text) {
      inputEl.value = text;
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
      const orig = btnEl.textContent;
      btnEl.textContent = t("core.paste.ok");
      btnEl.classList.add("pasted");
      setTimeout(() => {
        btnEl.textContent = orig;
        btnEl.classList.remove("pasted");
      }, 1100);
    } else {
      const orig = btnEl.textContent;
      btnEl.textContent = t("core.paste.empty");
      setTimeout(() => { btnEl.textContent = orig; }, 1100);
    }
  }

  function renderSettingsFeeds() {
    const host = $("cal-feeds-list");
    if (!host) return;
    const feeds = st.settingsFeeds || [];
    if (feeds.length === 0) {
      host.innerHTML = "";
      return;
    }

    host.innerHTML = feeds.map((f, idx) => {
      const color = CAL_COLORS.includes(f.color) ? f.color : CAL_COLORS[0];
      const dotsHtml = CAL_COLORS.map((c) =>
        `<button type="button" class="cal-feed-color-dot ${c === color ? "active" : ""}" data-feed-idx="${idx}" data-color="${escapeAttr(c)}" style="--dot:${escapeAttr(c)}" aria-label="${escapeAttr(c)}"></button>`
      ).join("");

      return (
        `<div class="cal-feed-row" data-feed-idx="${idx}">` +
          `<div class="cal-feed-top">` +
            `<input type="text" class="text-input cal-feed-name" data-field="name" value="${escapeAttr(f.name || "")}" placeholder="${escapeAttr(t("calendar.settings.feedNamePlaceholder"))}" />` +
            `<button type="button" class="cal-feed-remove" data-remove-idx="${idx}" title="${escapeAttr(t("calendar.settings.removeTitle"))}" aria-label="${escapeAttr(t("calendar.settings.removeTitle"))}">&times;</button>` +
          `</div>` +
          `<div class="cal-feed-url-row">` +
            `<input type="url" class="text-input cal-feed-url" data-field="url" value="${escapeAttr(f.url || "")}" placeholder="${escapeAttr(t("calendar.settings.feedUrlPlaceholder"))}" />` +
            `<button type="button" class="paste-btn cal-feed-paste" data-paste-idx="${idx}" title="${escapeAttr(t("calendar.settings.pasteTitle"))}">${escapeHtml(t("calendar.settings.paste"))}</button>` +
          `</div>` +
          `<div class="cal-feed-bottom">` +
            `<div class="cal-feed-colors">${dotsHtml}</div>` +
            `<label class="cal-feed-enable">` +
              `<input type="checkbox" class="cal-feed-chk" data-field="enabled" ${f.enabled !== false ? "checked" : ""} />` +
              `<span>${escapeHtml(t("calendar.settings.enabled"))}</span>` +
            `</label>` +
          `</div>` +
        `</div>`
      );
    }).join("");
  }

  function syncSettingsFeedsFromDom() {
    const host = $("cal-feeds-list");
    if (!host) return;
    host.querySelectorAll(".cal-feed-row").forEach((row) => {
      const idx = Number(row.dataset.feedIdx);
      const item = st.settingsFeeds[idx];
      if (!item) return;
      const nameEl = row.querySelector('[data-field="name"]');
      const urlEl = row.querySelector('[data-field="url"]');
      const chkEl = row.querySelector('[data-field="enabled"]');
      if (nameEl) item.name = nameEl.value;
      if (urlEl) item.url = urlEl.value;
      if (chkEl) item.enabled = Boolean(chkEl.checked);
    });
  }

  function renderFeedsStatusSummary() {
    const el = $("cal-feeds-status-summary");
    if (!el) return;

    const raw = st.feedsStatus;
    let items = [];
    if (Array.isArray(raw)) {
      items = raw;
    } else if (raw && typeof raw === "object") {
      items = Object.keys(raw).map((k) => Object.assign({ id: k }, raw[k]));
    }

    if (items.length === 0) {
      el.classList.remove("has-error");
      el.textContent = t("calendar.settings.statusNone");
      return;
    }

    let hasErr = false;
    const parts = items.map((entry) => {
      const name = entry.name || entry.id || "Feed";
      const ok = entry.ok !== false && !entry.error;
      if (!ok) hasErr = true;
      const rawCount = entry.count !== undefined ? entry.count : entry.eventCount;
      const count = Number.isFinite(Number(rawCount)) ? Number(rawCount) : 0;
      return ok
        ? `${name}: ${t("calendar.settings.statusOk", { count })}`
        : `${name}: ${t("calendar.settings.statusError")}`;
    });
    el.classList.toggle("has-error", hasErr);
    el.textContent = t("calendar.settings.statusSummary", { summary: parts.join(" · ") });
  }

  function wireCalendarEvents() {
    if ($("cal-btn-prev-month")) {
      $("cal-btn-prev-month").addEventListener("click", () => {
        st.viewMonth -= 1;
        if (st.viewMonth < 0) {
          st.viewMonth = 11;
          st.viewYear -= 1;
        }
        renderMiniMonth();
      });
    }

    if ($("cal-btn-next-month")) {
      $("cal-btn-next-month").addEventListener("click", () => {
        st.viewMonth += 1;
        if (st.viewMonth > 11) {
          st.viewMonth = 0;
          st.viewYear += 1;
        }
        renderMiniMonth();
      });
    }

    if ($("cal-btn-today")) {
      $("cal-btn-today").addEventListener("click", () => {
        const now = new Date();
        st.viewYear = now.getFullYear();
        st.viewMonth = now.getMonth();
        st.selectedDate = "";
        st.agendaLimit = AGENDA_PAGE_SIZE;
        renderAll();
      });
    }

    if ($("cal-btn-add")) {
      $("cal-btn-add").addEventListener("click", () => {
        openEventModal(null, st.selectedDate || toLocalDateStr(new Date()));
      });
    }

    if ($("cal-btn-refresh")) {
      $("cal-btn-refresh").addEventListener("click", async () => {
        if (state.config.demoMode) {
          setSyncingUi(true);
          setTimeout(() => {
            setSyncingUi(false);
            renderAll();
          }, 550);
          return;
        }
        setSyncingUi(true);
        await apiPost("/api/calendar/refresh", {});
        setTimeout(fetchCalendarEvents, 250);
        setTimeout(pollState, 300);
      });
    }

    if ($("cal-next-banner")) {
      const activateBanner = () => {
        const ev = st.nextUpEvent;
        if (!ev) return;
        if (ev.source !== "ics") {
          openEventModal(ev);
        } else {
          const dStr = getEventDateStr(ev);
          if (dStr) {
            const parts = dStr.split("-").map(Number);
            if (parts.length === 3) {
              st.viewYear = parts[0];
              st.viewMonth = parts[1] - 1;
            }
            st.selectedDate = dStr;
            renderAll();
          }
        }
      };
      $("cal-next-banner").addEventListener("click", activateBanner);
      $("cal-next-banner").addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateBanner();
        }
      });
    }

    if ($("cal-view-switch")) {
      $("cal-view-switch").addEventListener("click", (e) => {
        const btn = e.target.closest(".cal-view-btn[data-cal-view]");
        if (!btn) return;
        setViewMode(btn.dataset.calView);
      });
    }

    if ($("cal-btn-pick-date")) {
      $("cal-btn-pick-date").addEventListener("click", () => {
        setViewMode("month");
      });
    }

    if ($("cal-grid")) {
      $("cal-grid").addEventListener("click", (e) => {
        const btn = e.target.closest(".cal-day-btn[data-date]");
        if (!btn) return;
        const dStr = btn.dataset.date;
        if (!dStr) return;

        const prevSelected = st.selectedDate;
        const inMonthOnlyView = st.effectiveView === "month";
        let monthChanged = false;
        if (!inMonthOnlyView && st.selectedDate === dStr) {
          st.selectedDate = "";
        } else {
          st.selectedDate = dStr;
          const parts = dStr.split("-").map(Number);
          if (parts.length === 3) {
            if (st.viewYear !== parts[0] || st.viewMonth !== parts[1] - 1) {
              monthChanged = true;
            }
            st.viewYear = parts[0];
            st.viewMonth = parts[1] - 1;
          }
        }
        st.agendaLimit = AGENDA_PAGE_SIZE;

        if (inMonthOnlyView) {
          const targetMode = (st.returnViewFromMonth === "auto" || st.returnViewFromMonth === "agenda")
            ? st.returnViewFromMonth
            : "agenda";
          st.returnViewFromMonth = "";
          setViewMode(targetMode, { preserveReturn: true });
          return;
        }

        if (monthChanged) {
          renderMiniMonth();
        } else {
          const gridEl = $("cal-grid");
          if (gridEl) {
            if (prevSelected) {
              const oldBtn = gridEl.querySelector(`.cal-day-btn[data-date="${prevSelected}"]`);
              if (oldBtn) oldBtn.classList.remove("is-selected");
            }
            if (st.selectedDate) {
              btn.classList.add("is-selected");
            }
          }
          const todayBtn = $("cal-btn-today");
          if (todayBtn) {
            const nowD = new Date();
            const onDefault = !st.selectedDate && st.viewYear === nowD.getFullYear() && st.viewMonth === nowD.getMonth();
            todayBtn.classList.toggle("is-active", onDefault);
          }
        }
        renderAgenda();
      });
    }

    if ($("cal-btn-clear-filter")) {
      $("cal-btn-clear-filter").addEventListener("click", () => {
        const prevSelected = st.selectedDate;
        st.selectedDate = "";
        st.agendaLimit = AGENDA_PAGE_SIZE;
        const gridEl = $("cal-grid");
        if (gridEl && prevSelected) {
          const oldBtn = gridEl.querySelector(`.cal-day-btn[data-date="${prevSelected}"]`);
          if (oldBtn) oldBtn.classList.remove("is-selected");
        }
        const todayBtn = $("cal-btn-today");
        if (todayBtn) {
          const nowD = new Date();
          const onDefault = st.viewYear === nowD.getFullYear() && st.viewMonth === nowD.getMonth();
          todayBtn.classList.toggle("is-active", onDefault);
        }
        renderAgenda();
      });
    }

    if ($("cal-agenda-list")) {
      $("cal-agenda-list").addEventListener("click", (e) => {
        const loadMoreBtn = e.target.closest(".cal-load-more-btn[data-action='load-more']");
        if (loadMoreBtn) {
          st.agendaLimit += AGENDA_PAGE_SIZE;
          renderAgenda();
          return;
        }
        const chkBtn = e.target.closest(".cal-check-btn[data-toggle-id]");
        if (chkBtn) {
          e.stopPropagation();
          handleToggleDone(chkBtn.dataset.toggleId);
          return;
        }
        const row = e.target.closest(".cal-event-item[data-event-id]");
        if (!row || row.dataset.source === "ics") return;
        const ev = getActiveEvents().find((item) => item.id === row.dataset.eventId);
        if (ev) openEventModal(ev);
      });
    }

    // Modal wiring
    if ($("cal-modal-close")) $("cal-modal-close").addEventListener("click", closeEventModal);
    if ($("cal-modal-backdrop")) $("cal-modal-backdrop").addEventListener("click", closeEventModal);
    if ($("cal-btn-cancel")) $("cal-btn-cancel").addEventListener("click", closeEventModal);
    if ($("cal-inp-allday")) $("cal-inp-allday").addEventListener("change", syncAllDayInputs);
    if ($("cal-event-form")) $("cal-event-form").addEventListener("submit", saveEventModal);
    if ($("cal-btn-delete")) $("cal-btn-delete").addEventListener("click", handleDeleteEvent);

    document.querySelectorAll("#cal-color-picker .cal-color-dot").forEach((dot) => {
      dot.addEventListener("click", () => setModalColor(dot.dataset.color));
    });

    if (!st.keydownBound) {
      st.keydownBound = true;
      document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        const modal = $("cal-modal");
        if (modal && !modal.classList.contains("hidden")) {
          e.preventDefault();
          e.stopPropagation();
          closeEventModal();
        }
      });
    }

    // Settings wiring
    if ($("cal-btn-add-feed")) {
      $("cal-btn-add-feed").addEventListener("click", () => {
        syncSettingsFeedsFromDom();
        st.settingsFeeds.push({
          id: `feed-${Date.now()}-${st.settingsFeeds.length}`,
          name: "",
          url: "",
          color: CAL_COLORS[st.settingsFeeds.length % CAL_COLORS.length],
          enabled: true,
        });
        renderSettingsFeeds();
      });
    }

    if ($("cal-feeds-list")) {
      $("cal-feeds-list").addEventListener("click", (e) => {
        const removeBtn = e.target.closest(".cal-feed-remove[data-remove-idx]");
        if (removeBtn) {
          syncSettingsFeedsFromDom();
          const idx = Number(removeBtn.dataset.removeIdx);
          if (Number.isInteger(idx) && idx >= 0 && idx < st.settingsFeeds.length) {
            st.settingsFeeds.splice(idx, 1);
            renderSettingsFeeds();
          }
          return;
        }

        const pasteBtn = e.target.closest(".cal-feed-paste[data-paste-idx]");
        if (pasteBtn) {
          const row = pasteBtn.closest(".cal-feed-row");
          const urlInput = row ? row.querySelector(".cal-feed-url") : null;
          pasteClipboardInto(urlInput, pasteBtn);
          return;
        }

        const colorDot = e.target.closest(".cal-feed-color-dot[data-feed-idx]");
        if (colorDot) {
          syncSettingsFeedsFromDom();
          const idx = Number(colorDot.dataset.feedIdx);
          if (st.settingsFeeds[idx]) {
            st.settingsFeeds[idx].color = colorDot.dataset.color || CAL_COLORS[0];
            renderSettingsFeeds();
          }
        }
      });

      $("cal-feeds-list").addEventListener("input", syncSettingsFeedsFromDom);
      $("cal-feeds-list").addEventListener("change", syncSettingsFeedsFromDom);
    }

    document.querySelectorAll("#seg-cal-week-start .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-cal-week-start .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#seg-cal-refresh-min .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-cal-refresh-min .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    if ($("btn-cal-stage")) {
      $("btn-cal-stage").addEventListener("click", () => {
        if (typeof H.getActiveStage === "function" && H.getActiveStage() === "calendar") {
          H.deactivateStage("calendar");
        } else {
          H.activateStage("calendar", { force: true });
        }
      });
    }

    on("stage:changed", () => {
      syncCalTopbarBtn();
      if (isStageActive()) {
        st.panelWidth = 0;
        st.panelHeight = 0;
        syncLayoutMode(true);
      }
    });
  }

  H.registerApp("calendar", {
    init() {
      H.registerStage("calendar", {
        el: $("calendar-stage"),
        priority: 15,
        onActivate: () => {
          syncCalTopbarBtn(true);
          st.panelWidth = 0;
          st.panelHeight = 0;
          renderAll();
          requestAnimationFrame(() => {
            st.panelWidth = 0;
            st.panelHeight = 0;
            syncLayoutMode(true);
          });
        },
        onDeactivate: () => {
          syncCalTopbarBtn(false);
        },
      });
      mountModalPortal();
      wireCalendarEvents();
      initPanelResizeObserver();
      syncLayoutMode(false);
      applyI18n(document);
      renderAll();

      if (typeof H.hasMainApps === "function" && !H.hasMainApps()) {
        if (typeof H.getActiveStage !== "function" || !H.getActiveStage()) {
          H.activateStage("calendar", { force: true });
        } else {
          H.activateStage("calendar");
        }
      }
      syncCalTopbarBtn();

      if (st.countdownTimer) clearInterval(st.countdownTimer);
      st.countdownTimer = setInterval(() => {
        const nowStr = toLocalDateStr(new Date());
        if (st.lastTodayStr && st.lastTodayStr !== nowStr) {
          renderAll();
        } else {
          updateNextUpBanner();
        }
      }, 1000);

      on("i18n:changed", () => {
        applyI18n(document);
        syncCalTopbarBtn();
        const modal = $("cal-modal");
        if (modal && !modal.classList.contains("hidden")) {
          if ($("cal-modal-title")) {
            $("cal-modal-title").textContent = st.editingId ? t("calendar.modal.editTitle") : t("calendar.modal.newTitle");
          }
          if ($("cal-btn-delete") && st.editingId) {
            $("cal-btn-delete").textContent = st.deleteConfirm ? t("calendar.modal.deleteConfirm") : t("calendar.modal.delete");
          }
        }
        renderAll();
        if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
          renderSettingsFeeds();
          renderFeedsStatusSummary();
        }
      });
    },

    onState(data, isDemo) {
      if (!data) return;
      const cal = data.calendar || null;
      const todayStr = toLocalDateStr(new Date());
      const weekStart = state.config.calendarWeekStart === "sun" ? "sun" : "mon";

      if (isDemo) {
        st.wasDemo = true;
        setSyncingUi(false);
        st.feedsStatus = cal ? cal.feedsStatus : null;
        const sig = `demo|${getLang()}|${todayStr}|${weekStart}|${state.config.clock24h !== false}|${isStageActive()}`;
        if (st.lastRenderSig !== sig) {
          st.lastRenderSig = sig;
          renderAll();
        }
        return;
      }

      if (st.wasDemo) {
        st.wasDemo = false;
        st.loadedVersion = null;
        st.demoEvents = null;
        st.lastRenderSig = "";
      }

      setSyncingUi(Boolean(cal && cal.syncing));
      if (cal && cal.feedsStatus !== undefined) {
        st.feedsStatus = cal.feedsStatus;
        if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
          renderFeedsStatusSummary();
        }
      }
      st.serverNextEvent = cal && cal.nextEvent ? cal.nextEvent : null;

      const ver = cal && cal.eventsVersion !== undefined && cal.eventsVersion !== null
        ? String(cal.eventsVersion)
        : null;
      const verKey = ver !== null ? ver : "__init__";
      const clock24h = state.config.clock24h !== false;

      if ((st.loadedVersion === null || (ver !== null && ver !== st.loadedVersion)) && st.fetchingVersion !== verKey) {
        if (!st.lastFetchErrAt || (Date.now() - st.lastFetchErrAt) > 3000) {
          fetchCalendarEvents(ver);
        }
      } else if (st.lastWeekStart !== weekStart || st.lastTodayStr !== todayStr || st.lastClock24h !== clock24h) {
        renderAll();
      }
    },

    onSettingsOpen(cfg) {
      const feeds = Array.isArray(cfg.calendarFeeds) ? cfg.calendarFeeds : [];
      st.settingsFeeds = feeds.map((f, idx) => ({
        id: f.id || `feed-${idx}`,
        name: f.name || "",
        url: f.url || "",
        color: CAL_COLORS.includes(f.color) ? f.color : CAL_COLORS[idx % CAL_COLORS.length],
        enabled: f.enabled !== false,
      }));
      renderSettingsFeeds();
      renderFeedsStatusSummary();

      const weekStart = cfg.calendarWeekStart === "sun" ? "sun" : "mon";
      document.querySelectorAll("#seg-cal-week-start .seg-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.weekStart === weekStart);
      });

      const refreshMin = String(cfg.calendarRefreshMin || 15);
      document.querySelectorAll("#seg-cal-refresh-min .seg-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.refreshMin === refreshMin);
      });
    },

    collectSettings() {
      syncSettingsFeedsFromDom();
      const feeds = (st.settingsFeeds || [])
        .map((f, idx) => ({
          id: String(f.id || `feed-${Date.now()}-${idx}`),
          name: String(f.name || "").trim(),
          url: String(f.url || "").trim(),
          color: CAL_COLORS.includes(f.color) ? f.color : CAL_COLORS[0],
          enabled: f.enabled !== false,
        }))
        .filter((f) => f.url.length > 0 || f.name.length > 0);

      const activeWeekBtn = document.querySelector("#seg-cal-week-start .seg-btn.active");
      const activeRefreshBtn = document.querySelector("#seg-cal-refresh-min .seg-btn.active");
      const refreshVal = activeRefreshBtn ? Number(activeRefreshBtn.dataset.refreshMin) : 15;

      return {
        calendarFeeds: feeds,
        calendarWeekStart: activeWeekBtn ? activeWeekBtn.dataset.weekStart : "mon",
        calendarRefreshMin: [5, 15, 30, 60].includes(refreshVal) ? refreshVal : 15,
      };
    },

    onDemoPayload(payload) {
      const nowMs = Date.now();
      const todayStr = toLocalDateStr(new Date(nowMs));
      const events = ensureDemoEvents();
      const todayCount = events.filter((ev) => !ev.done && getEventDateStr(ev) === todayStr).length;
      const upcomingCount = events.filter((ev) => !ev.done && getEventDateStr(ev) >= todayStr).length;
      const nextInfo = findNextUpEvent(nowMs);

      payload.calendar = {
        eventsVersion: `demo-${getLang()}-${todayStr}`,
        todayCount,
        upcomingCount,
        syncing: false,
        nextEvent: nextInfo ? nextInfo.ev : null,
        feedsStatus: [
          { id: "demo-team", name: t("calendar.demo.feedTeam"), ok: true, count: 1 },
          { id: "demo-work", name: t("calendar.demo.feedWork"), ok: true, count: 1 },
        ],
      };
    },
  });
})();
