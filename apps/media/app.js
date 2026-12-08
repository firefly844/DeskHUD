(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const { $, state, apiPost, formatTime, escapeHtml, renderSlider, attachTouchSlider, pollState, on, emit } = H;
  const t = typeof H.t === "function" ? H.t : (k, _v, fb) => (fb !== undefined ? fb : k);
  const applyI18n = typeof H.applyI18n === "function" ? H.applyI18n : () => {};
  const registerI18n = typeof H.registerI18n === "function" ? H.registerI18n : () => {};
  const getLang = typeof H.getLang === "function" ? H.getLang : () => "de";

  registerI18n({
    de: {
      media: {
        panelAria: "Medienplayer",
        artFrameTitle: "Tippen, um Medien-App in den Vordergrund zu holen",
        noMedia: "KEINE MEDIEN",
        sourceDefault: "Windows Medien",
        sourceFallback: "Medien",
        smtcUnavailable: "SMTC nicht verfügbar",
        nothingPlaying: "Keine Wiedergabe",
        idleSub: "Spotify, YouTube oder eine Windows-Medien-App starten",
        unknownTrack: "Unbekannter Titel",
        prevTrackAria: "Vorheriger Titel",
        playPauseAria: "Wiedergabe oder Pause",
        nextTrackAria: "Nächster Titel",
        playbackPosAria: "Wiedergabeposition",
        masterMuteTitle: "Gesamtton stumm/ein",
        masterOutput: "HAUPTAUSGANG",
        mediaMuteTitle: "Medien-App stumm/ein",
        mediaApp: "MEDIEN-APP",
        appVol: "{app} LAUTST.",
        state: {
          idle: "INAKTIV",
          playing: "WIEDERGABE",
          paused: "PAUSIERT",
          stopped: "GESTOPPT",
          buffering: "PUFFERT",
          changing: "WECHSELT",
          closed: "BEENDET",
          opened: "BEREIT",
        },
        theater: {
          toggleTitle: "YouTube-Video-Theatermodus umschalten",
          video: "Video",
          videoOff: "Video AUS",
        },
        settings: {
          label: "Medien & YouTube",
          autoYtVideo: "Auto-YouTube-Video (sonst nur auf Knopfdruck)",
        },
        yt: {
          playerAria: "YouTube-Videoplayer",
          tapPlayTitle: "Videowiedergabe starten",
          tapToPlay: "Tippen zum Abspielen",
          embedDisabledTitle: "Einbetten für dieses Video deaktiviert",
          embedDisabledSub: "Der Ton läuft im Browser weiter. Unten tippen, um YouTube nach vorn zu holen.",
          error153Title: "YouTube-Einbettung blockiert (Fehler 153)",
          error153Sub: "Dieses WebView hat den Referrer-Header entfernt. Der Ton läuft im Browser weiter.",
          embedDisabledOwnerSub: "Der Video-Ersteller hat die eingebettete Wiedergabe deaktiviert. Der Ton läuft im Browser weiter.",
          focusBrowser: "Browser fokussieren",
          sync: "Sync",
          syncTitle: "Video wieder mit Browser-Zeitstempel synchronisieren",
          audioTitle: "HUD-Videoton umschalten (standardmäßig stumm, damit Browser-Ton ohne Echo läuft)",
          muted: "Stumm",
          audio: "Ton",
          exit: "Schließen",
          exitTitle: "Video wieder auf Standard-HUD minimieren",
          statusSynced: "YOUTUBE · SYNCHRON",
          statusPlaying: "YOUTUBE · WIEDERGABE",
          statusLiveAudio: "YOUTUBE · LIVE-TON",
          statusBuffering: "YOUTUBE · PUFFERT",
          statusPaused: "YOUTUBE · PAUSIERT",
          statusLoading: "YOUTUBE · LÄDT",
          statusTapToPlay: "YOUTUBE · TIPPEN ZUM START",
          statusEmbedBlocked: "YOUTUBE · EINBETTUNG BLOCKIERT",
          statusError: "YOUTUBE · FEHLER {code}",
        },
      },
    },
    en: {
      media: {
        panelAria: "Media Player",
        artFrameTitle: "Tap to focus media app",
        noMedia: "NO MEDIA",
        sourceDefault: "Windows Media",
        sourceFallback: "Media",
        smtcUnavailable: "SMTC Unavailable",
        nothingPlaying: "Nothing Playing",
        idleSub: "Play Spotify, YouTube, or any Windows media app",
        unknownTrack: "Unknown Track",
        prevTrackAria: "Previous Track",
        playPauseAria: "Play or Pause",
        nextTrackAria: "Next Track",
        playbackPosAria: "Playback Position",
        masterMuteTitle: "Toggle Master Mute",
        masterOutput: "MASTER OUTPUT",
        mediaMuteTitle: "Toggle Media App Mute",
        mediaApp: "MEDIA APP",
        appVol: "{app} VOL",
        state: {
          idle: "IDLE",
          playing: "PLAYING",
          paused: "PAUSED",
          stopped: "STOPPED",
          buffering: "BUFFERING",
          changing: "CHANGING",
          closed: "CLOSED",
          opened: "READY",
        },
        theater: {
          toggleTitle: "Toggle YouTube Video Theater Mode",
          video: "Video",
          videoOff: "Video OFF",
        },
        settings: {
          label: "Media & YouTube",
          autoYtVideo: "Auto YouTube Video (otherwise on button press only)",
        },
        yt: {
          playerAria: "YouTube Video Player",
          tapPlayTitle: "Start video playback",
          tapToPlay: "Tap to Play Video",
          embedDisabledTitle: "Embedding Disabled for This Video",
          embedDisabledSub: "Audio continues in your browser. Tap below to bring YouTube to front.",
          error153Title: "YouTube Embed Blocked (Error 153)",
          error153Sub: "This WebView stripped the referrer header. Audio continues in your browser.",
          embedDisabledOwnerSub: "The video owner disabled embedded playback. Audio continues in your browser.",
          focusBrowser: "Focus Browser",
          sync: "Sync",
          syncTitle: "Re-sync video to browser timestamp",
          audioTitle: "Toggle HUD video audio (muted by default so browser audio plays without echo)",
          muted: "Muted",
          audio: "Audio",
          exit: "Exit",
          exitTitle: "Minimize video back to standard HUD",
          statusSynced: "YOUTUBE · SYNCED",
          statusPlaying: "YOUTUBE · PLAYING",
          statusLiveAudio: "YOUTUBE · LIVE AUDIO",
          statusBuffering: "YOUTUBE · BUFFERING",
          statusPaused: "YOUTUBE · PAUSED",
          statusLoading: "YOUTUBE · LOADING",
          statusTapToPlay: "YOUTUBE · TAP TO PLAY",
          statusEmbedBlocked: "YOUTUBE · EMBED BLOCKED",
          statusError: "YOUTUBE · ERROR {code}",
        },
      },
    },
  });

  state.config.autoYouTubeVideo = Boolean(state.config.autoYouTubeVideo === true);
  state.yt = {
    activeVideoId: "",
    dismissedVideoId: "",
    manualOpen: false,
    apiRequested: false,
    apiReady: false,
    preconnectDone: false,
    forceDirectNoCookie: false,
    apiFallbackTimer: 0,
    player: null,
    playerReady: false,
    playerState: -1,
    mountedAt: 0,
    lastPlayKickAt: 0,
    triedNoCookie: false,
    muted: true,
    embedError: false,
    lastErrorCode: 0,
    syncLabelKey: "media.yt.statusSynced",
    lastSeekAt: 0,
    lastSyncState: "",
    lastStateRecvAt: 0,
    lastServerTimeMs: 0,
    pendingSince: 0,
    needsPostStartSync: false,
    currentRate: 1,
    lastRafSyncAt: 0,
    warmPaused: false,
    iframeConnected: false,
    iframeHandshakeTimer: 0,
    iframeTime: 0,
    iframeTimeAt: 0,
    iframeState: -1,
    measuredSeekLeadSec: 1.15,
    measuredLoadLeadSec: 1.85,
    pendingSeek: null,
    messageListenerBound: false,
    lastRateChangeAt: 0,
    lastProgrammaticStateCmdAt: 0,
    userActionHoldUntil: 0,
  };
  state.draggingScrubber = false;
  state.scrubPct = 0;
  state.lastArtUrl = "";
  state.localPosAnchor = { trackKey: "", posSec: 0, durSec: 0, isPlaying: false, capturedAt: 0 };

  function renderSessionTabs(media) {
    const container = $("session-tabs");
    if (!container) return;
    const sessions = (media && media.sessions) || [];
    const activeId = media && media.active ? media.active.id : "";

    if (sessions.length <= 1) {
      container.innerHTML = "";
      return;
    }

    const sig = sessions.map((s) => `${s.id}:${s.isPlaying ? 1 : 0}:${s.id === activeId ? 1 : 0}`).join("|") + `|${getLang()}`;
    if (container.dataset.sig === sig) return;
    container.dataset.sig = sig;

    container.innerHTML = "";
    sessions.slice(0, 4).forEach((s) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "session-tab" + (s.id === activeId ? " active" : "") + (s.isPlaying ? " playing" : "");
      btn.innerHTML = `<span class="tab-dot"></span><span>${escapeHtml(s.appName || t("media.sourceFallback"))}</span>`;
      btn.addEventListener("click", () => {
        if (!state.config.demoMode) {
          apiPost("/api/media/action", { action: "select", sessionId: s.id }).then(pollState);
        }
      });
      container.appendChild(btn);
    });
  }

  function getBasePlaybackRate(active) {
    const r = active && Number(active.playbackRate);
    return (Number.isFinite(r) && r > 0.1 && r <= 4.0) ? r : 1;
  }

  function clampLead(sec) {
    return Math.max(0.45, Math.min(2.8, sec));
  }

  function pickDiscreteYtRate(desiredRate) {
    const steps = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    let best = 1;
    let bestDiff = 999;
    for (const s of steps) {
      const diff = Math.abs(s - desiredRate);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = s;
      }
    }
    return best;
  }

  function computeLivePosition(active, serverTimeMs) {
    if (!active) return 0;
    let pos = Number(active.positionSec || 0);
    const dur = Number(active.durationSec || 0);
    const baseRate = getBasePlaybackRate(active);
    if (active.isPlaying && active.lastUpdatedMs && serverTimeMs) {
      const ageSec = Math.max(0, (Number(serverTimeMs) - Number(active.lastUpdatedMs)) / 1000);
      if (ageSec > 0 && ageSec < 43200) {
        pos += ageSec * baseRate;
      }
    }
    if (dur > 0) {
      pos = Math.min(dur, pos);
    }
    return Math.max(0, pos);
  }

  function getExactLivePosition(active) {
    if (!active) return 0;
    const refServerMs = state.yt.lastServerTimeMs || (state.data && state.data.serverTimeMs) || 0;
    const baseRate = getBasePlaybackRate(active);
    let pos = computeLivePosition(active, refServerMs);
    if (active.isPlaying && state.yt.lastStateRecvAt > 0) {
      const elapsedSec = Math.max(0, (performance.now() - state.yt.lastStateRecvAt) / 1000);
      if (elapsedSec < 30) {
        pos += elapsedSec * baseRate;
      }
    }
    const dur = Number(active.durationSec || 0);
    if (dur > 0) {
      pos = Math.min(dur, pos);
    }
    return Math.max(0, pos);
  }

  function preconnectYouTube() {
    if (state.yt.preconnectDone) return;
    state.yt.preconnectDone = true;
    const origins = ["https://www.youtube.com", "https://www.youtube-nocookie.com", "https://i.ytimg.com"];
    for (const href of origins) {
      const link = document.createElement("link");
      link.rel = "preconnect";
      link.href = href;
      link.crossOrigin = "anonymous";
      document.head.appendChild(link);
    }
  }

  function stopIframeHandshake() {
    if (state.yt.iframeHandshakeTimer) {
      clearInterval(state.yt.iframeHandshakeTimer);
      state.yt.iframeHandshakeTimer = 0;
    }
  }

  function startIframeHandshake() {
    stopIframeHandshake();
    let attempts = 0;
    const ping = () => {
      attempts++;
      const iframe = getActiveYtIframe();
      if (state.yt.iframeConnected || state.yt.player || !iframe || !iframe.contentWindow || attempts > 20) {
        stopIframeHandshake();
        return;
      }
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
      } catch (e) {}
    };
    ping();
    state.yt.iframeHandshakeTimer = setInterval(ping, 300);
  }

  function setYtPlaybackRate(player, rate) {
    const targetRate = pickDiscreteYtRate(rate);
    if (!player || state.yt.currentRate === targetRate) return;
    try {
      if (typeof player.setPlaybackRate === "function") {
        player.setPlaybackRate(targetRate);
        state.yt.currentRate = targetRate;
      }
    } catch (e) {}
  }

  function setActivePlayerRate(rate) {
    const targetRate = pickDiscreteYtRate(rate);
    if (state.yt.currentRate === targetRate) return;
    if (state.yt.player && state.yt.playerReady) {
      setYtPlaybackRate(state.yt.player, targetRate);
      state.yt.lastRateChangeAt = performance.now();
    } else if (getActiveYtIframe() && state.yt.iframeConnected) {
      sendYtCommand("setPlaybackRate", [targetRate]);
      state.yt.currentRate = targetRate;
      state.yt.lastRateChangeAt = performance.now();
    }
  }

  function handleUserYtStateTransition(prevState, nextState) {
    if (state.config.demoMode) return;
    if (nextState !== 1 && nextState !== 2) return;
    const now = performance.now();
    if (now <= state.yt.userActionHoldUntil) return;
    if (now - state.yt.lastProgrammaticStateCmdAt <= 900) return;
    if (now - state.yt.mountedAt <= 1500) return;
    if (now - state.yt.lastSeekAt <= 1200) return;

    const cur = state.data && state.data.media && state.data.media.active;
    if (!cur || cur.youtubeId !== state.yt.activeVideoId) return;

    if (nextState === 1 && !cur.isPlaying) {
      state.yt.userActionHoldUntil = now + 1800;
      apiPost("/api/media/action", { action: "playpause" }).then(() => setTimeout(pollState, 120));
    } else if (nextState === 2 && prevState === 1 && cur.isPlaying) {
      state.yt.userActionHoldUntil = now + 1800;
      apiPost("/api/media/action", { action: "playpause" }).then(() => setTimeout(pollState, 120));
    }
  }

  function seekActivePlayer(targetSec, now) {
    const active = state.data && state.data.media && state.data.media.active;
    const baseRate = getBasePlaybackRate(active);
    const dur = active ? Number(active.durationSec || 0) : 0;
    const clampedTarget = dur > 0 ? Math.min(dur, Math.max(0, targetSec)) : Math.max(0, targetSec);
    setActivePlayerRate(baseRate);
    state.yt.pendingSeek = { startedAt: now, targetPos: clampedTarget };
    state.yt.lastSeekAt = now;
    if (state.yt.player && state.yt.playerReady) {
      try { state.yt.player.seekTo(clampedTarget, true); } catch (e) {}
    } else if (getActiveYtIframe()) {
      sendYtCommand("seekTo", [clampedTarget, true]);
      state.yt.iframeTime = clampedTarget;
      state.yt.iframeTimeAt = now;
    }
  }

  function bindYouTubeMessageListener() {
    if (state.yt.messageListenerBound) return;
    state.yt.messageListenerBound = true;
    window.addEventListener("message", (event) => {
      if (!event || !event.origin) return;
      if (
        !event.origin.startsWith("https://www.youtube.com") &&
        !event.origin.startsWith("https://www.youtube-nocookie.com")
      ) {
        return;
      }
      if (state.yt.player || !getActiveYtIframe() || !state.yt.activeVideoId) return;
      if (typeof event.data !== "string" || event.data[0] !== "{") return;

      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch (e) {
        return;
      }
      if (!msg || !msg.event) return;

      if (msg.event === "onReady" || msg.event === "initialDelivery" || msg.event === "infoDelivery") {
        state.yt.iframeConnected = true;
        stopIframeHandshake();
        const info = msg.info;
        const now = performance.now();
        if (info && typeof info === "object") {
          if (typeof info.currentTime === "number" && Number.isFinite(info.currentTime)) {
            state.yt.iframeTime = info.currentTime;
            state.yt.iframeTimeAt = now;
          }
          if (typeof info.playerState === "number") {
            const prevState = state.yt.iframeState;
            state.yt.iframeState = info.playerState;
            state.yt.playerState = info.playerState;
            if (info.playerState === 1) {
              $("btn-yt-tap-play").classList.add("hidden");
              $("yt-fallback").classList.add("hidden");
              if (state.yt.pendingSeek) {
                const elapsed = (now - state.yt.pendingSeek.startedAt) / 1000;
                if (elapsed > 0.2 && elapsed < 4.5) {
                  state.yt.measuredSeekLeadSec = clampLead(state.yt.measuredSeekLeadSec * 0.6 + elapsed * 0.4);
                }
                state.yt.pendingSeek = null;
              }
              if (state.yt.needsPostStartSync) {
                state.yt.needsPostStartSync = false;
                const cur = state.data && state.data.media && state.data.media.active;
                if (cur && cur.youtubeId === state.yt.activeVideoId) {
                  syncYouTubePlayer(cur, getExactLivePosition(cur), false);
                }
              }
            }
            if (prevState !== info.playerState) {
              handleUserYtStateTransition(prevState, info.playerState);
            }
          }
        }
      }
    });
  }

  function ensureYouTubeApi() {
    if (window.YT && window.YT.Player) {
      state.yt.apiReady = true;
      return;
    }
    if (state.yt.apiRequested) return;
    state.yt.apiRequested = true;
    window.onYouTubeIframeAPIReady = () => {
      state.yt.apiReady = true;
      if (state.yt.apiFallbackTimer) {
        clearTimeout(state.yt.apiFallbackTimer);
        state.yt.apiFallbackTimer = 0;
      }
      if (state.yt.activeVideoId && !state.yt.player && !state.yt.embedError) {
        const active = state.data && state.data.media && state.data.media.active;
        const livePos = active ? getExactLivePosition(active) : 0;
        createYtApiPlayer(state.yt.activeVideoId, livePos, active);
      }
    };
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    tag.async = true;
    document.head.appendChild(tag);
  }

  function getActiveYtIframe() {
    return document.querySelector("#yt-player-host iframe");
  }

  function sendYtCommand(func, args) {
    const iframe = getActiveYtIframe();
    if (!iframe || !iframe.contentWindow) return;
    try {
      if (!state.yt.iframeConnected) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
      }
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: "command", func, args: args || [], id: 1, channel: "widget" }),
        "*"
      );
    } catch (e) {}
  }

  function stampIframeAttrs(iframe) {
    if (!iframe) return;
    iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
    iframe.setAttribute("allowfullscreen", "true");
    iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  }

  function setYtSyncLabel(key, vars) {
    state.yt.syncLabelKey = key;
    if ($("yt-sync-label")) $("yt-sync-label").textContent = t(key, vars);
  }

  function updateYouTubeAudioUi() {
    const muted = state.yt.muted;
    $("icon-yt-muted").classList.toggle("hidden", !muted);
    $("icon-yt-unmuted").classList.toggle("hidden", muted);
    $("lbl-yt-audio").textContent = muted ? t("media.yt.muted") : t("media.yt.audio");
    $("btn-yt-audio").classList.toggle("active", !muted);
  }

  function showYouTubeFallback(videoId, active, errorCode) {
    state.yt.embedError = true;
    state.yt.lastErrorCode = errorCode || 0;
    $("btn-yt-tap-play").classList.add("hidden");
    const fb = $("yt-fallback");
    const img = $("yt-fallback-img");
    img.src = (active && active.artUrl) || `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    const titleEl = $("yt-fallback-title");
    const subEl = $("yt-fallback-sub");
    if (titleEl) {
      titleEl.textContent = errorCode === 153
        ? t("media.yt.error153Title")
        : t("media.yt.embedDisabledTitle");
    }
    if (subEl) {
      subEl.textContent = errorCode === 153
        ? t("media.yt.error153Sub")
        : t("media.yt.embedDisabledOwnerSub");
    }
    fb.classList.remove("hidden");
    setYtSyncLabel(errorCode ? "media.yt.statusError" : "media.yt.statusEmbedBlocked", errorCode ? { code: errorCode } : undefined);
  }

  function mountDirectYouTubeIframe(videoId, startSec, active, useNoCookie) {
    stopIframeHandshake();
    if (state.yt.player) {
      try { state.yt.player.destroy(); } catch (e) {}
      state.yt.player = null;
      state.yt.playerReady = false;
    }

    const dur = active ? Number(active.durationSec || 0) : 0;
    const baseRate = getBasePlaybackRate(active);
    const rawStart = Math.max(0, Number(startSec || 0));
    const leadStart = (active && active.isPlaying)
      ? Math.min(dur > 0 ? dur : 1e9, rawStart + state.yt.measuredLoadLeadSec * baseRate)
      : rawStart;
    const startParam = Math.max(0, Math.round(leadStart));

    state.yt.iframeConnected = false;
    state.yt.iframeState = -1;
    state.yt.iframeTime = startParam;
    state.yt.iframeTimeAt = performance.now();
    state.yt.currentRate = 1;
    state.yt.warmPaused = false;
    state.yt.pendingSeek = null;
    state.yt.needsPostStartSync = Boolean(active && active.isPlaying);

    const host = $("yt-player-host");
    host.innerHTML = "";
    const iframe = document.createElement("iframe");
    iframe.id = "yt-iframe";
    iframe.title = t("media.yt.playerAria");
    stampIframeAttrs(iframe);

    const params = new URLSearchParams({
      autoplay: active && !active.isPlaying ? "0" : "1",
      mute: state.yt.muted ? "1" : "0",
      controls: "1",
      enablejsapi: "1",
      playsinline: "1",
      rel: "0",
      modestbranding: "1",
      iv_load_policy: "3",
      start: String(startParam),
      origin: window.location.origin,
    });
    const base = useNoCookie
      ? "https://www.youtube-nocookie.com/embed/"
      : "https://www.youtube.com/embed/";
    iframe.src = `${base}${encodeURIComponent(videoId)}?${params.toString()}`;
    iframe.addEventListener("load", () => {
      if (state.yt.activeVideoId !== videoId) return;
      startIframeHandshake();
      const cur = state.data && state.data.media && state.data.media.active;
      if (cur && cur.isPlaying) {
        if (state.yt.muted) sendYtCommand("mute", []);
        state.yt.lastProgrammaticStateCmdAt = performance.now();
        sendYtCommand("playVideo", []);
        setTimeout(() => {
          if (state.yt.activeVideoId !== videoId || state.yt.player) return;
          const latest = state.data && state.data.media && state.data.media.active;
          if (latest && latest.youtubeId === videoId && latest.isPlaying) {
            syncYouTubePlayer(latest, getExactLivePosition(latest), false);
          }
        }, 350);
      }
    });
    host.appendChild(iframe);
    state.yt.mountedAt = performance.now();
    updateYouTubeAudioUi();
  }

  function createYtApiPlayer(videoId, startSec, active) {
    if (!window.YT || !window.YT.Player) {
      mountDirectYouTubeIframe(videoId, startSec, active, Boolean(state.yt.forceDirectNoCookie));
      return;
    }

    stopIframeHandshake();
    if (state.yt.player) {
      try { state.yt.player.destroy(); } catch (e) {}
      state.yt.player = null;
      state.yt.playerReady = false;
    }

    const host = $("yt-player-host");
    host.innerHTML = "";
    const slot = document.createElement("div");
    slot.id = "yt-player-slot";
    host.appendChild(slot);

    const dur = active ? Number(active.durationSec || 0) : 0;
    const baseRate = getBasePlaybackRate(active);
    const rawStart = Number(startSec || 0);
    const leadSec = (active && active.isPlaying)
      ? Math.min(dur > 0 ? dur : 1e9, Math.max(0, rawStart + 0.45 * baseRate))
      : Math.max(0, rawStart);
    const initialStart = Math.max(0, Math.round(leadSec));
    state.yt.playerReady = false;
    state.yt.playerState = -1;
    state.yt.currentRate = 1;
    state.yt.warmPaused = false;
    state.yt.pendingSeek = null;
    state.yt.mountedAt = performance.now();

    try {
      state.yt.player = new window.YT.Player(slot, {
        width: "100%",
        height: "100%",
        videoId,
        host: "https://www.youtube.com",
        playerVars: {
          autoplay: active && !active.isPlaying ? 0 : 1,
          mute: state.yt.muted ? 1 : 0,
          controls: 1,
          enablejsapi: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          fs: 1,
          start: initialStart,
          origin: window.location.origin,
        },
        events: {
          onReady: (evt) => {
            state.yt.playerReady = true;
            state.yt.currentRate = 1;
            stampIframeAttrs(getActiveYtIframe());
            const target = (evt && evt.target) || state.yt.player;
            try {
              if (state.yt.muted) target.mute();
              else target.unMute();
            } catch (e) {}

            const cur = state.data && state.data.media && state.data.media.active;
            if (cur && cur.youtubeId === state.yt.activeVideoId) {
              const exactPos = getExactLivePosition(cur);
              const curRate = getBasePlaybackRate(cur);
              if (cur.isPlaying) {
                try {
                  if (Math.abs(exactPos - initialStart) > 0.6 && cur.durationSec > 0) {
                    const seekTarget = Math.min(cur.durationSec, Math.max(0, exactPos + state.yt.measuredSeekLeadSec * curRate));
                    state.yt.pendingSeek = { startedAt: performance.now(), targetPos: seekTarget };
                    target.seekTo(seekTarget, true);
                    state.yt.lastSeekAt = performance.now();
                  }
                  target.playVideo();
                  state.yt.lastPlayKickAt = performance.now();
                  state.yt.lastProgrammaticStateCmdAt = performance.now();
                } catch (e) {}
              } else {
                try {
                  target.pauseVideo();
                  state.yt.lastProgrammaticStateCmdAt = performance.now();
                } catch (e) {}
              }
            }
          },
          onStateChange: (evt) => {
            const prevState = state.yt.playerState;
            const pState = evt && typeof evt.data === "number" ? evt.data : -1;
            state.yt.playerState = pState;
            const cur = state.data && state.data.media && state.data.media.active;
            const wantPlaying = Boolean(cur && cur.isPlaying);
            const now = performance.now();

            if (pState === 1) {
              $("btn-yt-tap-play").classList.add("hidden");
              $("yt-fallback").classList.add("hidden");
              setYtSyncLabel(state.yt.muted ? "media.yt.statusPlaying" : "media.yt.statusLiveAudio");

              if (state.yt.pendingSeek) {
                const elapsed = (now - state.yt.pendingSeek.startedAt) / 1000;
                if (elapsed > 0.2 && elapsed < 4.5) {
                  state.yt.measuredSeekLeadSec = clampLead(state.yt.measuredSeekLeadSec * 0.6 + elapsed * 0.4);
                }
                state.yt.pendingSeek = null;
              }

              if (state.yt.needsPostStartSync && wantPlaying && cur && cur.durationSec > 0) {
                state.yt.needsPostStartSync = false;
                try {
                  const exactPos = getExactLivePosition(cur);
                  const ytTime = typeof evt.target.getCurrentTime === "function" ? Number(evt.target.getCurrentTime() || 0) : exactPos;
                  if (Math.abs(exactPos - ytTime) > 1.8) {
                    const seekTarget = Math.min(cur.durationSec, Math.max(0, exactPos + state.yt.measuredSeekLeadSec * getBasePlaybackRate(cur)));
                    state.yt.pendingSeek = { startedAt: now, targetPos: seekTarget };
                    evt.target.seekTo(seekTarget, true);
                    state.yt.lastSeekAt = now;
                  }
                } catch (e) {}
              }
            } else if (pState === 3) {
              setYtSyncLabel("media.yt.statusBuffering");
            } else if (pState === 2 && !wantPlaying) {
              $("btn-yt-tap-play").classList.add("hidden");
              setYtPlaybackRate(evt.target, getBasePlaybackRate(cur));
              setYtSyncLabel("media.yt.statusPaused");
            } else if (wantPlaying && (pState === 5 || pState === -1)) {
              if (now > state.yt.userActionHoldUntil && now - state.yt.lastPlayKickAt > 1200) {
                state.yt.lastPlayKickAt = now;
                state.yt.lastProgrammaticStateCmdAt = now;
                try {
                  if (state.yt.muted) evt.target.mute();
                  evt.target.playVideo();
                } catch (e) {}
              }
            }
            if (prevState !== pState) {
              handleUserYtStateTransition(prevState, pState);
            }
          },
          onError: (evt) => {
            const code = evt && evt.data;
            const cur = state.data && state.data.media && state.data.media.active;
            if (code === 153 && !state.yt.triedNoCookie) {
              state.yt.forceDirectNoCookie = true;
              state.yt.triedNoCookie = true;
              const livePos = cur ? getExactLivePosition(cur) : initialStart;
              mountDirectYouTubeIframe(state.yt.activeVideoId, livePos, cur, true);
              return;
            }
            if (code === 101 || code === 150 || code === 153 || code === 100) {
              showYouTubeFallback(state.yt.activeVideoId, cur, code);
            }
          },
        },
      });
      stampIframeAttrs(getActiveYtIframe());
    } catch (e) {
      mountDirectYouTubeIframe(videoId, startSec, active, Boolean(state.yt.forceDirectNoCookie));
    }
    updateYouTubeAudioUi();
  }

  function mountYouTubeVideo(videoId, startSec, active) {
    preconnectYouTube();
    if (!state.yt.forceDirectNoCookie) {
      ensureYouTubeApi();
    }
    if (state.yt.apiFallbackTimer) {
      clearTimeout(state.yt.apiFallbackTimer);
      state.yt.apiFallbackTimer = 0;
    }

    const dur = active ? Number(active.durationSec || 0) : 0;
    const baseRate = getBasePlaybackRate(active);
    const rawStart = Number(startSec || 0);
    const targetStart = (active && active.isPlaying)
      ? Math.min(dur > 0 ? dur : 1e9, Math.max(0, rawStart + 0.45 * baseRate))
      : Math.max(0, rawStart);

    state.yt.activeVideoId = videoId;
    state.yt.embedError = false;
    state.yt.lastErrorCode = 0;
    state.yt.triedNoCookie = false;
    state.yt.playerState = -1;
    state.yt.mountedAt = performance.now();
    state.yt.lastPlayKickAt = 0;
    state.yt.lastSeekAt = performance.now();
    state.yt.lastSyncState = "";
    state.yt.needsPostStartSync = Boolean(active && active.isPlaying);
    state.yt.warmPaused = false;
    state.yt.currentRate = 1;
    state.yt.pendingSeek = null;
    $("yt-fallback").classList.add("hidden");
    $("btn-yt-tap-play").classList.add("hidden");
    setYtSyncLabel(active && active.isPlaying ? "media.yt.statusLoading" : "media.yt.statusPaused");

    const ambient = $("yt-ambient");
    const bgUrl = (active && active.artUrl) || `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    ambient.style.backgroundImage = `url("${bgUrl.replace(/"/g, '\\"')}")`;

    if (state.yt.player && state.yt.playerReady && typeof state.yt.player.loadVideoById === "function") {
      try {
        if (state.yt.muted) state.yt.player.mute();
        else state.yt.player.unMute();
        setYtPlaybackRate(state.yt.player, baseRate);
        if (active && !active.isPlaying && typeof state.yt.player.cueVideoById === "function") {
          state.yt.lastProgrammaticStateCmdAt = performance.now();
          state.yt.player.cueVideoById({ videoId, startSeconds: targetStart });
        } else {
          state.yt.lastProgrammaticStateCmdAt = performance.now();
          state.yt.player.loadVideoById({ videoId, startSeconds: targetStart });
          state.yt.player.playVideo();
          state.yt.lastPlayKickAt = performance.now();
        }
        updateYouTubeAudioUi();
        return;
      } catch (e) {}
    }

    if (state.yt.forceDirectNoCookie) {
      mountDirectYouTubeIframe(videoId, startSec, active, true);
      return;
    }

    if (window.YT && window.YT.Player) {
      createYtApiPlayer(videoId, startSec, active);
      return;
    }

    // Wait briefly for YouTube IFrame API script so YT.Player creates the iframe natively;
    // fall back to a direct iframe if API is slow/blocked.
    state.yt.apiFallbackTimer = setTimeout(() => {
      state.yt.apiFallbackTimer = 0;
      if (state.yt.activeVideoId === videoId && !state.yt.player && !state.yt.embedError) {
        const cur = state.data && state.data.media && state.data.media.active;
        const livePos = cur ? getExactLivePosition(cur) : startSec;
        mountDirectYouTubeIframe(videoId, livePos, cur || active, false);
      }
    }, 900);
    updateYouTubeAudioUi();
  }

  function teardownYouTubeVideo(destroyPlayer = true) {
    stopIframeHandshake();
    if (state.yt.apiFallbackTimer) {
      clearTimeout(state.yt.apiFallbackTimer);
      state.yt.apiFallbackTimer = 0;
    }
    if (!state.yt.activeVideoId && !state.yt.player && !state.yt.warmPaused) return;

    if (!destroyPlayer && state.yt.player && state.yt.playerReady) {
      try {
        setYtPlaybackRate(state.yt.player, 1);
        state.yt.player.mute();
        state.yt.lastProgrammaticStateCmdAt = performance.now();
        state.yt.player.pauseVideo();
      } catch (e) {}
      state.yt.warmPaused = true;
      state.yt.activeVideoId = "";
      state.yt.playerState = 2;
      state.yt.embedError = false;
      state.yt.lastErrorCode = 0;
      state.yt.triedNoCookie = false;
      state.yt.lastSyncState = "";
      state.yt.needsPostStartSync = false;
      state.yt.pendingSeek = null;
      $("yt-fallback").classList.add("hidden");
      $("btn-yt-tap-play").classList.add("hidden");
      return;
    }

    if (state.yt.player) {
      try { state.yt.player.destroy(); } catch (e) {}
      state.yt.player = null;
      state.yt.playerReady = false;
    }
    const host = $("yt-player-host");
    if (host) host.innerHTML = "";
    $("yt-fallback").classList.add("hidden");
    $("btn-yt-tap-play").classList.add("hidden");
    state.yt.activeVideoId = "";
    state.yt.playerState = -1;
    state.yt.embedError = false;
    state.yt.lastErrorCode = 0;
    state.yt.triedNoCookie = false;
    state.yt.lastSyncState = "";
    state.yt.needsPostStartSync = false;
    state.yt.currentRate = 1;
    state.yt.warmPaused = false;
    state.yt.iframeConnected = false;
    state.yt.iframeState = -1;
    state.yt.iframeTime = 0;
    state.yt.iframeTimeAt = 0;
    state.yt.pendingSeek = null;
  }

  function syncYouTubePlayer(active, livePos, force) {
    if (!active || state.yt.embedError) return;

    const wantPlaying = Boolean(active.isPlaying);
    const baseRate = getBasePlaybackRate(active);
    const normalRate = pickDiscreteYtRate(baseRate);
    const player = state.yt.player;
    const isApi = Boolean(player && state.yt.playerReady);
    const iframe = !isApi ? getActiveYtIframe() : null;
    if (!isApi && !iframe) return;

    const now = performance.now();
    let pState = state.yt.playerState;
    let ytTime = null;

    if (isApi) {
      try {
        pState = typeof player.getPlayerState === "function" ? player.getPlayerState() : state.yt.playerState;
        state.yt.playerState = pState;
        if (active.durationSec > 0 && typeof player.getCurrentTime === "function") {
          ytTime = Number(player.getCurrentTime() || 0);
        }
      } catch (e) {}
    } else {
      pState = state.yt.iframeState;
      if (state.yt.iframeConnected && state.yt.iframeTimeAt > 0) {
        const ageSec = state.yt.iframeState === 1 ? Math.max(0, (now - state.yt.iframeTimeAt) / 1000) : 0;
        ytTime = state.yt.iframeTime + ageSec * state.yt.currentRate;
      }
    }

    if (pState === 1) {
      $("btn-yt-tap-play").classList.add("hidden");
    } else if (!wantPlaying) {
      $("btn-yt-tap-play").classList.add("hidden");
      setActivePlayerRate(normalRate);
      setYtSyncLabel("media.yt.statusPaused");
    } else if (pState === 3) {
      setYtSyncLabel("media.yt.statusBuffering");
    }

    // 1 = PLAYING, 2 = PAUSED, 3 = BUFFERING, 5 = CUED, -1 = UNSTARTED
    const holdUserAction = now < state.yt.userActionHoldUntil;
    if (!holdUserAction && wantPlaying && (pState === 2 || pState === 5 || pState === -1)) {
      const elapsed = now - state.yt.mountedAt;
      const retryDue = isApi
        ? (force || now - state.yt.lastPlayKickAt > 1200)
        : (force || state.yt.lastSyncState !== "play" || (elapsed > 700 && elapsed < 4500 && now - state.yt.lastPlayKickAt > 1100));
      if (retryDue) {
        state.yt.lastSyncState = "play";
        state.yt.lastPlayKickAt = now;
        state.yt.lastProgrammaticStateCmdAt = now;
        setActivePlayerRate(normalRate);
        if (isApi) {
          try {
            if (state.yt.muted) player.mute();
            player.playVideo();
          } catch (e) {}
        } else {
          if (state.yt.muted) sendYtCommand("mute", []);
          sendYtCommand("playVideo", []);
        }
      }
      if ((pState === -1 || pState === 5) && elapsed > 2800) {
        $("btn-yt-tap-play").classList.remove("hidden");
        setYtSyncLabel("media.yt.statusTapToPlay");
      }
    } else if (!holdUserAction && !wantPlaying && (pState === 1 || (!isApi && state.yt.lastSyncState !== "pause") || (!isApi && force))) {
      state.yt.lastSyncState = "pause";
      state.yt.lastProgrammaticStateCmdAt = now;
      setActivePlayerRate(normalRate);
      if (isApi) {
        try { player.pauseVideo(); } catch (e) {}
      } else {
        sendYtCommand("pauseVideo", []);
      }
    } else if (wantPlaying && !isApi && pState === 1) {
      state.yt.lastSyncState = "play";
    }

    if (!active.durationSec || active.durationSec <= 0) {
      if (pState === 1) {
        setYtSyncLabel(state.yt.muted ? "media.yt.statusPlaying" : "media.yt.statusLiveAudio");
      }
      return;
    }

    if (!isApi && !state.yt.iframeConnected) {
      if (force) {
        const target = livePos + (wantPlaying ? state.yt.measuredSeekLeadSec * baseRate : 0);
        seekActivePlayer(target, now);
      }
      setYtSyncLabel(wantPlaying
        ? (state.yt.muted ? "media.yt.statusSynced" : "media.yt.statusLiveAudio")
        : "media.yt.statusPaused");
      return;
    }

    if (ytTime !== null && ((pState === 1 && wantPlaying) || (force && pState !== -1))) {
      const signedDrift = livePos - ytTime;
      const absDrift = Math.abs(signedDrift);

      if ((force && absDrift > 0.40) || (absDrift > 2.8 && now - state.yt.lastSeekAt > 3500)) {
        const target = livePos + (wantPlaying ? state.yt.measuredSeekLeadSec * baseRate : 0);
        seekActivePlayer(target, now);
      } else if (pState === 1 && wantPlaying && now - state.yt.lastSeekAt > 1200) {
        if (absDrift <= 0.20) {
          setActivePlayerRate(baseRate);
        } else if (now - state.yt.lastRateChangeAt >= 1800) {
          if (signedDrift > 0.65) setActivePlayerRate(baseRate * 1.25);
          else if (signedDrift < -0.65) setActivePlayerRate(baseRate * 0.75);
        }
      }

      if (pState === 1 && wantPlaying) {
        if (state.yt.currentRate !== normalRate && absDrift >= 0.25) {
          const sign = signedDrift >= 0 ? "+" : "-";
          const lbl = $("yt-sync-label");
          if (lbl) lbl.textContent = `YOUTUBE · SYNC ${sign}${absDrift.toFixed(1)}s (${state.yt.currentRate}×)`;
        } else {
          setYtSyncLabel(state.yt.muted ? "media.yt.statusPlaying" : "media.yt.statusLiveAudio");
        }
      }
    } else if (pState === 1) {
      setYtSyncLabel(state.yt.muted ? "media.yt.statusPlaying" : "media.yt.statusLiveAudio");
    }
  }

  function syncTheaterButton(active) {
    const btnTheater = $("btn-theater");
    if (!btnTheater) return;
    btnTheater.classList.toggle("active", Boolean(active));
    if ($("lbl-theater")) $("lbl-theater").textContent = active ? t("media.theater.videoOff") : t("media.theater.video");
  }

  function updateYouTubeTheater(media, serverTimeMs) {
    const active = media && media.active;
    const isYtSession = Boolean(!state.config.demoMode && active && active.isYouTube);
    if (isYtSession) {
      preconnectYouTube();
      ensureYouTubeApi();
    }

    const btnTheater = $("btn-theater");
    if (!isYtSession) {
      state.yt.pendingSince = 0;
      state.yt.manualOpen = false;
      if (btnTheater) {
        btnTheater.classList.add("hidden");
        btnTheater.classList.remove("active");
      }
      H.deactivateStage("youtube");
      teardownYouTubeVideo(true);
      return;
    }

    const hasVideoId = Boolean(active.youtubeId);
    if (!hasVideoId) {
      const stageAlreadyOpen = H.getActiveStage() === "youtube" || state.yt.manualOpen;
      if (stageAlreadyOpen) {
        if (!state.yt.pendingSince) state.yt.pendingSince = performance.now();
        if (performance.now() - state.yt.pendingSince < 4000) {
          setYtSyncLabel("media.yt.statusLoading");
          return;
        }
      }
      state.yt.pendingSince = 0;
      state.yt.manualOpen = false;
      if (btnTheater) {
        btnTheater.classList.add("hidden");
        btnTheater.classList.remove("active");
      }
      H.deactivateStage("youtube");
      teardownYouTubeVideo(true);
      return;
    }

    state.yt.pendingSince = 0;
    if (btnTheater) btnTheater.classList.remove("hidden");

    const autoEnabled = state.config.autoYouTubeVideo === true;
    const isDismissed = state.yt.dismissedVideoId === active.youtubeId;
    const wantShow = state.yt.manualOpen || (autoEnabled && !isDismissed);

    if (wantShow) {
      const activated = H.activateStage("youtube", { force: state.yt.manualOpen });
      if (activated) {
        syncTheaterButton(true);
        const livePos = getExactLivePosition(active);
        if (state.yt.activeVideoId !== active.youtubeId) {
          mountYouTubeVideo(active.youtubeId, livePos, active);
        } else {
          syncYouTubePlayer(active, livePos, false);
        }
        return;
      }
    }

    syncTheaterButton(false);
    H.deactivateStage("youtube");
    teardownYouTubeVideo(false);
  }

  function translateMediaState(rawStatus, isPlaying) {
    if (isPlaying) return t("media.state.playing");
    const norm = String(rawStatus || "paused").trim().toLowerCase();
    const map = {
      playing: "media.state.playing",
      paused: "media.state.paused",
      stopped: "media.state.stopped",
      idle: "media.state.idle",
      buffering: "media.state.buffering",
      changing: "media.state.changing",
      closed: "media.state.closed",
      opened: "media.state.opened",
    };
    if (map[norm]) return t(map[norm]);
    return norm ? norm.toUpperCase() : t("media.state.paused");
  }

  function renderMedia(media, serverTimeMs) {
    const active = media && media.active;
    const ambient = $("media-ambient");
    const img = $("album-art");
    const ph = $("art-placeholder");
    const frame = $("art-frame");
    const eq = $("eq-overlay");

    renderSessionTabs(media);
    updateYouTubeTheater(media, serverTimeMs);

    if (!active) {
      $("media-source-name").textContent = media && !media.available ? t("media.smtcUnavailable") : t("media.sourceDefault");
      $("media-state-chip").textContent = t("media.state.idle");
      $("track-title").textContent = t("media.nothingPlaying");
      $("track-artist").textContent = t("media.idleSub");
      $("track-album").textContent = "";
      $("icon-play").classList.remove("hidden");
      $("icon-pause").classList.add("hidden");
      frame.classList.remove("is-playing");
      eq.classList.add("hidden");
      img.classList.add("hidden");
      ph.classList.remove("hidden");
      ambient.classList.remove("has-art");
      state.lastArtUrl = "";
      state.localPosAnchor = { trackKey: "", posSec: 0, durSec: 0, isPlaying: false, capturedAt: performance.now() };
      $("time-elapsed").textContent = "0:00";
      $("time-duration").textContent = "0:00";
      $("scrubber-fill").style.width = "0%";
      $("scrubber-thumb").style.left = "0%";
      return;
    }

    $("media-source-name").textContent = active.appName || t("media.sourceFallback");
    $("media-state-chip").textContent = translateMediaState(active.status, active.isPlaying);
    $("track-title").textContent = active.title || t("media.unknownTrack");
    $("track-artist").textContent = active.artist || active.appName || "";
    $("track-album").textContent = active.album || "";

    $("icon-play").classList.toggle("hidden", Boolean(active.isPlaying));
    $("icon-pause").classList.toggle("hidden", !active.isPlaying);
    frame.classList.toggle("is-playing", Boolean(active.isPlaying));
    eq.classList.toggle("hidden", !active.isPlaying);

    if (active.artUrl) {
      if (state.lastArtUrl !== active.artUrl) {
        state.lastArtUrl = active.artUrl;
        img.src = active.artUrl;
        img.classList.remove("hidden");
        ph.classList.add("hidden");
        ambient.style.backgroundImage = `url("${active.artUrl.replace(/"/g, '\\"')}")`;
        ambient.classList.add("has-art");
      }
    } else {
      state.lastArtUrl = "";
      img.classList.add("hidden");
      ph.classList.remove("hidden");
      ambient.classList.remove("has-art");
    }

    const trackKey = `${active.id}|${active.title}|${active.artist}`;
    const livePos = computeLivePosition(active, serverTimeMs);
    state.localPosAnchor = {
      trackKey,
      posSec: livePos,
      durSec: Number(active.durationSec || 0),
      isPlaying: Boolean(active.isPlaying),
      playbackRate: getBasePlaybackRate(active),
      capturedAt: performance.now(),
    };
  }

  function updateScrubberFrame() {
    const anchor = state.localPosAnchor;
    if (!anchor.durSec || anchor.durSec <= 0) return;

    let pos = anchor.posSec;
    if (state.draggingScrubber) {
      pos = state.scrubPct * anchor.durSec;
    } else if (anchor.isPlaying) {
      const elapsed = (performance.now() - anchor.capturedAt) / 1000;
      const rate = anchor.playbackRate || 1;
      pos = Math.min(anchor.durSec, anchor.posSec + Math.max(0, elapsed) * rate);
    }

    const pct = Math.max(0, Math.min(100, (pos / anchor.durSec) * 100));
    $("scrubber-fill").style.width = `${pct}%`;
    $("scrubber-thumb").style.left = `${pct}%`;
    $("time-elapsed").textContent = formatTime(pos);
    $("time-duration").textContent = formatTime(anchor.durSec);
  }

  function renderMediaAudio(audio, media) {
    if (!audio) return;
    const master = audio.master || { volume: 0, muted: false, ok: false };
    renderSlider("master", master.volume, master.muted);
    if ($("btn-master-mute")) $("btn-master-mute").classList.toggle("muted", Boolean(master.muted));

    const mediaApp = audio.mediaApp;
    const activeAppName = media && media.active ? media.active.appName : "";
    if (mediaApp) {
      if ($("media-vol-label")) $("media-vol-label").textContent = t("media.appVol", { app: (activeAppName || mediaApp.processName).toUpperCase() });
      renderSlider("media", mediaApp.volume, mediaApp.muted);
      if ($("btn-media-mute")) $("btn-media-mute").classList.toggle("muted", Boolean(mediaApp.muted));
    } else {
      if ($("media-vol-label")) $("media-vol-label").textContent = activeAppName ? t("media.appVol", { app: activeAppName.toUpperCase() }) : t("media.mediaApp");
      renderSlider("media", master.volume, master.muted);
      if ($("btn-media-mute")) $("btn-media-mute").classList.toggle("muted", false);
    }
  }

  function initScrubber() {
    const track = $("scrubber-track");
    function pctFromEvent(e) {
      const rect = track.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    }

    track.addEventListener("pointerdown", (e) => {
      if (!state.localPosAnchor.durSec) return;
      e.preventDefault();
      track.setPointerCapture(e.pointerId);
      state.draggingScrubber = true;
      track.classList.add("dragging");
      state.scrubPct = pctFromEvent(e);
      updateScrubberFrame();
    });

    track.addEventListener("pointermove", (e) => {
      if (!state.draggingScrubber) return;
      state.scrubPct = pctFromEvent(e);
      updateScrubberFrame();
    });

    const finishScrub = (e) => {
      if (!state.draggingScrubber) return;
      state.scrubPct = pctFromEvent(e);
      const targetSec = state.scrubPct * state.localPosAnchor.durSec;
      state.localPosAnchor.posSec = targetSec;
      state.localPosAnchor.capturedAt = performance.now();
      state.draggingScrubber = false;
      track.classList.remove("dragging");
      if (!state.config.demoMode) {
        if (state.yt.activeVideoId) {
          seekActivePlayer(targetSec, performance.now());
        }
        apiPost("/api/media/action", { action: "seek", positionSec: targetSec }).then(pollState);
      }
    };

    track.addEventListener("pointerup", finishScrub);
    track.addEventListener("pointercancel", finishScrub);
  }

  function wireMediaEvents() {
    if ($("btn-playpause")) {
      $("btn-playpause").addEventListener("click", () => {
        if (state.config.demoMode) { state.demoPlaying = !state.demoPlaying; pollState(); return; }
        if (state.yt.activeVideoId) {
          const cur = state.data && state.data.media && state.data.media.active;
          const baseRate = getBasePlaybackRate(cur);
          const now = performance.now();
          state.yt.userActionHoldUntil = now + 1200;
          state.yt.lastProgrammaticStateCmdAt = now;
          if (state.yt.player && state.yt.playerReady) {
            try {
              const pState = typeof state.yt.player.getPlayerState === "function" ? state.yt.player.getPlayerState() : state.yt.playerState;
              setYtPlaybackRate(state.yt.player, baseRate);
              if (pState === 1) state.yt.player.pauseVideo();
              else state.yt.player.playVideo();
            } catch (e) {}
          } else if (getActiveYtIframe()) {
            setActivePlayerRate(baseRate);
            sendYtCommand(state.yt.iframeState === 1 ? "pauseVideo" : "playVideo", []);
          }
        }
        apiPost("/api/media/action", { action: "playpause" }).then(() => setTimeout(pollState, 80));
      });
    }
    if ($("btn-prev")) {
      $("btn-prev").addEventListener("click", () => {
        if (!state.config.demoMode) apiPost("/api/media/action", { action: "prev" }).then(() => setTimeout(pollState, 180));
      });
    }
    if ($("btn-next")) {
      $("btn-next").addEventListener("click", () => {
        if (!state.config.demoMode) apiPost("/api/media/action", { action: "next" }).then(() => setTimeout(pollState, 180));
      });
    }
    if ($("art-frame")) {
      $("art-frame").addEventListener("click", () => {
        const active = state.data && state.data.media && state.data.media.active;
        if (active && active.isYouTube && active.youtubeId && !state.yt.activeVideoId && !state.config.demoMode) {
          if (state.game.activeModule) emit("media:request-stage");
          state.yt.manualOpen = true;
          state.yt.dismissedVideoId = "";
          updateYouTubeTheater(state.data.media, state.data.serverTimeMs);
          return;
        }
        const proc = active && active.processName;
        if (proc && !state.config.demoMode) {
          apiPost("/api/system/focus-process", { processName: proc });
        }
      });
    }

    attachTouchSlider(
      $("slider-master"),
      (pct) => {
        if ($("fill-master")) $("fill-master").style.width = `${pct}%`;
        if ($("master-vol-val")) $("master-vol-val").textContent = `${pct}%`;
        if (state.config.demoMode) state.demoMasterVol = pct;
      },
      (pct) => { if (!state.config.demoMode) apiPost("/api/audio/master", { volume: pct, muted: false }); }
    );

    attachTouchSlider(
      $("slider-media"),
      (pct) => {
        if ($("fill-media")) $("fill-media").style.width = `${pct}%`;
        if ($("media-vol-val")) $("media-vol-val").textContent = `${pct}%`;
        if (state.config.demoMode) state.demoMediaVol = pct;
      },
      (pct) => {
        if (state.config.demoMode) return;
        const mApp = state.data && state.data.audio && state.data.audio.mediaApp;
        if (mApp && mApp.processName) apiPost("/api/audio/app", { processName: mApp.processName, volume: pct, muted: false });
        else apiPost("/api/audio/master", { volume: pct, muted: false });
      }
    );

    if ($("btn-master-mute")) {
      $("btn-master-mute").addEventListener("click", () => {
        if (state.config.demoMode) return;
        const muted = Boolean(state.data && state.data.audio && state.data.audio.master && state.data.audio.master.muted);
        apiPost("/api/audio/master", { muted: !muted }).then(pollState);
      });
    }
    if ($("btn-media-mute")) {
      $("btn-media-mute").addEventListener("click", () => {
        if (state.config.demoMode) return;
        const mApp = state.data && state.data.audio && state.data.audio.mediaApp;
        if (mApp && mApp.processName) apiPost("/api/audio/app", { processName: mApp.processName, muted: !mApp.muted }).then(pollState);
      });
    }

    if ($("btn-theater")) {
      $("btn-theater").addEventListener("click", () => {
        const active = state.data && state.data.media && state.data.media.active;
        if (!active || !active.youtubeId) return;
        if (state.yt.activeVideoId || state.yt.manualOpen) {
          state.yt.manualOpen = false;
          state.yt.dismissedVideoId = active.youtubeId;
        } else {
          state.yt.manualOpen = true;
          state.yt.dismissedVideoId = "";
        }
        updateYouTubeTheater(state.data.media, state.data.serverTimeMs);
      });
    }

    if ($("btn-yt-exit")) {
      $("btn-yt-exit").addEventListener("click", () => {
        state.yt.manualOpen = false;
        const active = state.data && state.data.media && state.data.media.active;
        if (active && active.youtubeId) state.yt.dismissedVideoId = active.youtubeId;
        if (state.data && state.data.media) updateYouTubeTheater(state.data.media, state.data.serverTimeMs);
      });
    }
    if ($("btn-yt-sync")) {
      $("btn-yt-sync").addEventListener("click", () => {
        const active = state.data && state.data.media && state.data.media.active;
        if (!active || !state.yt.activeVideoId) return;
        syncYouTubePlayer(active, getExactLivePosition(active), true);
      });
    }
    if ($("btn-yt-audio")) {
      $("btn-yt-audio").addEventListener("click", () => {
        state.yt.muted = !state.yt.muted;
        updateYouTubeAudioUi();
        if (state.yt.player && state.yt.playerReady) {
          try { if (state.yt.muted) state.yt.player.mute(); else state.yt.player.unMute(); } catch (e) {}
        } else {
          sendYtCommand(state.yt.muted ? "mute" : "unMute", []);
        }
        if (state.yt.activeVideoId && !state.yt.embedError && state.data && state.data.media && state.data.media.active) {
          syncYouTubePlayer(state.data.media.active, getExactLivePosition(state.data.media.active), false);
        }
      });
    }
    if ($("btn-yt-tap-play")) {
      $("btn-yt-tap-play").addEventListener("click", () => {
        $("btn-yt-tap-play").classList.add("hidden");
        const now = performance.now();
        state.yt.userActionHoldUntil = now + 1800;
        state.yt.lastProgrammaticStateCmdAt = now;
        const cur = state.data && state.data.media && state.data.media.active;
        if (state.yt.player && state.yt.playerReady) {
          try {
            if (state.yt.muted) state.yt.player.mute(); else state.yt.player.unMute();
            state.yt.player.playVideo();
          } catch (e) {}
        } else {
          if (state.yt.muted) sendYtCommand("mute", []);
          sendYtCommand("playVideo", []);
        }
        if (cur && !cur.isPlaying && !state.config.demoMode) {
          apiPost("/api/media/action", { action: "playpause" }).then(() => setTimeout(pollState, 120));
        }
      });
    }
    if ($("btn-yt-focus-browser")) {
      $("btn-yt-focus-browser").addEventListener("click", () => {
        const proc = state.data && state.data.media && state.data.media.active && state.data.media.active.processName;
        if (proc && !state.config.demoMode) apiPost("/api/system/focus-process", { processName: proc });
      });
    }

    on("stage:changed", ({ activeStage }) => {
      if (!activeStage && state.data && state.data.media) {
        updateYouTubeTheater(state.data.media, state.data.serverTimeMs);
      }
    });
  }

  H.registerApp("media", {
    init() {
      H.registerStage("youtube", {
        el: $("youtube-stage"),
        priority: 10,
        onDeactivate: (info) => {
          state.yt.manualOpen = false;
          syncTheaterButton(false);
          const replaced = Boolean(info && info.replacedBy);
          const cur = state.data && state.data.media && state.data.media.active;
          const keepWarm = !replaced && !state.config.demoMode && Boolean(cur && cur.isYouTube && cur.youtubeId);
          teardownYouTubeVideo(!keepWarm);
        },
      });
      initScrubber();
      bindYouTubeMessageListener();
      wireMediaEvents();
      applyI18n(document);
      on("i18n:changed", () => {
        applyI18n(document);
        const tabs = $("session-tabs");
        if (tabs) tabs.dataset.sig = "";
        if (state.data) {
          renderMedia(state.data.media, state.data.serverTimeMs);
          renderMediaAudio(state.data.audio, state.data.media);
        } else {
          updateYouTubeAudioUi();
          syncTheaterButton(Boolean(state.yt.activeVideoId || state.yt.manualOpen));
        }
        if (state.yt.activeVideoId && state.yt.embedError) {
          const active = state.data && state.data.media && state.data.media.active;
          showYouTubeFallback(state.yt.activeVideoId, active, state.yt.lastErrorCode);
        } else if (state.yt.activeVideoId && state.yt.syncLabelKey) {
          setYtSyncLabel(state.yt.syncLabelKey, state.yt.lastErrorCode ? { code: state.yt.lastErrorCode } : undefined);
        }
      });
    },
    onState(data) {
      if (!data) return;
      state.yt.lastStateRecvAt = performance.now();
      state.yt.lastServerTimeMs = Number(data.serverTimeMs || 0);
      renderMedia(data.media, data.serverTimeMs);
      renderMediaAudio(data.audio, data.media);
    },
    onRaf() {
      updateScrubberFrame();
      const active = state.data && state.data.media && state.data.media.active;
      const normalRate = pickDiscreteYtRate(getBasePlaybackRate(active));
      const canSyncYt = Boolean(
        state.yt.activeVideoId &&
        !state.yt.embedError &&
        !state.config.demoMode &&
        active &&
        active.youtubeId === state.yt.activeVideoId &&
        state.yt.currentRate !== normalRate &&
        ((state.yt.player && state.yt.playerReady) || (getActiveYtIframe() && state.yt.iframeConnected))
      );
      if (canSyncYt) {
        const now = performance.now();
        if (now - state.yt.lastRafSyncAt >= 400) {
          state.yt.lastRafSyncAt = now;
          syncYouTubePlayer(active, getExactLivePosition(active), false);
        }
      }
    },
    onSettingsOpen(cfg) {
      if ($("chk-yt-video")) $("chk-yt-video").checked = cfg.autoYouTubeVideo === true;
    },
    collectSettings() {
      return { autoYouTubeVideo: $("chk-yt-video") ? $("chk-yt-video").checked : false };
    },
    onDemoPayload(payload) {
      const t = Date.now() / 1000;
      const dur = 246;
      const pos = state.demoPlaying ? ((t * 1.0) % dur) : 94;
      const wave1 = Math.abs(Math.sin(t * 3.1) * Math.cos(t * 1.7));
      payload.media = {
        available: true,
        hasSession: true,
        sessions: [
          { id: "demo-spotify", appName: "Spotify", processName: "Spotify", isPlaying: state.demoPlaying },
          { id: "demo-chrome", appName: "Chrome", processName: "chrome", isPlaying: false },
        ],
        active: {
          id: "demo-spotify",
          appName: "Spotify",
          processName: "Spotify",
          status: state.demoPlaying ? "Playing" : "Paused",
          isPlaying: state.demoPlaying,
          title: "Midnight City (Xeneon Mix)",
          artist: "M83, Neon Horizon",
          album: "Hurry Up, We're Dreaming",
          artUrl: "data:image/svg+xml;utf8," + encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0b1026"/><stop offset="48%" stop-color="#4e1d7a"/><stop offset="100%" stop-color="#00c8ff"/></linearGradient><radialGradient id="s" cx="50%" cy="44%" r="36%"><stop offset="0%" stop-color="#ff5e9c"/><stop offset="60%" stop-color="#ff9933" stop-opacity="0.65"/><stop offset="100%" stop-color="#ff5e9c" stop-opacity="0"/></radialGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="175" r="118" fill="url(#s)"/><path d="M0 285 L95 215 L180 270 L285 190 L400 265 L400 400 L0 400 Z" fill="#090c1a" opacity="0.88"/></svg>`
          ),
          positionSec: pos,
          durationSec: dur,
          canSeek: true,
        },
      };
      if (payload.audio) {
        payload.audio.master.peak = state.demoPlaying ? wave1 : 0;
        payload.audio.mediaApp.peak = state.demoPlaying ? wave1 : 0;
      }
    },
  });
})();
