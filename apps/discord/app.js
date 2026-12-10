(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const { $, state, apiPost, escapeHtml, escapeAttr, renderSlider, attachTouchSlider, pollState, openSettings, on } = H;
  const t = typeof H.t === "function" ? H.t : (k, _v, fb) => (fb !== undefined ? fb : k);
  const applyI18n = typeof H.applyI18n === "function" ? H.applyI18n : () => {};
  const registerI18n = typeof H.registerI18n === "function" ? H.registerI18n : () => {};

  registerI18n({
    de: {
      discord: {
        panelAria: "Discord HUD",
        headingDefault: "Discord Voice",
        headingAudioHud: "Discord Audio-HUD",
        subDefault: "Audiomixer & Steuerung",
        focusTitle: "Discord in den Vordergrund holen",
        volMuteTitle: "Discord-Audio stumm/ein",
        volLabel: "DISCORD-LAUTSTÄRKE",
        pill: {
          ready: "BEREIT",
          inVoice: "IM VOICE",
          connected: "VERBUNDEN",
          waiting: "WARTET",
          streamkit: "STREAMKIT",
          online: "ONLINE",
          standby: "STANDBY",
        },
        rpc: {
          voiceChannel: "Sprachkanal",
          inVoiceCount: "{count} im Sprachkanal",
          connectedReady: "Verbunden — Bereit für Sprachchat",
          statusPrefix: "Status: {status}",
          configureInSettings: "In den Einstellungen einrichten",
          notInVoice: "Nicht in einem Sprachkanal",
          connecting: "Verbinde...",
          joinHint: "Tritt einem Discord-Sprachkanal bei, um aktive Sprecher hier zu sehen.",
          enterCredentialsHint: "Einstellungen öffnen, um Discord App Client ID & Secret einzutragen.",
        },
        member: {
          muted: "Stummgeschaltet",
          deafened: "Taubgeschaltet",
          cameraOn: "Kamera aktiv",
          streaming: "Überträgt Stream",
          unknownUser: "Nutzer",
        },
        streamkit: {
          iframeTitle: "Discord StreamKit Sprach-Overlay",
          liveOverlay: "Live-Sprach-Overlay",
          notRunning: "Discord Desktop läuft nicht",
        },
        mixer: {
          running: "{name} aktiv",
          notDetected: "Discord nicht erkannt",
        },
        meter: {
          micInput: "MIKROFONEINGANG",
          voiceAudio: "DISCORD-SPRACHAUDIO",
        },
        badge: {
          live: "LIVE",
          cam: "CAM",
          waiting: "WARTET",
          muted: "STUMM",
          speaking: "SPRICHT",
          noAudio: "KEIN TON",
          active: "AKTIV",
          quiet: "LEISE",
        },
        connect: {
          hint: "Live-Avatare & Sprech-Ringe gewünscht?",
          cta: "StreamKit / RPC verbinden",
        },
        btn: {
          muteMic: "Mikro stumm",
          unmute: "Mikro ein",
          deafen: "Taub",
          undeafen: "Taub aus",
          leave: "Verlassen",
          focus: "Fokus",
        },
        settings: {
          modeLabel: "Discord-Panel-Modus",
          modeAuto: "Auto",
          modeStreamkit: "StreamKit",
          modeRpc: "Discord RPC",
          modeMixer: "Audiomixer",
          streamkitLabel: "Discord StreamKit Voice-URL (Schnellstes Setup)",
          paste: "Einfügen",
          pasteTitle: "Aus Windows-Zwischenablage einfügen",
          streamkitHintHtml: "Öffne <strong>streamkit.discord.com/overlay</strong> &rarr; Voice Widget &rarr; URL kopieren und auf <strong>Einfügen</strong> tippen.",
          rpcLabel: "Discord Lokales RPC (Live-Avatare + Natives Stumm/Taub/Verlassen)",
          clientIdPlaceholder: "Discord-App Client-ID",
          pasteClientIdTitle: "Client-ID aus Windows-Zwischenablage einfügen",
          clientSecretPlaceholder: "Client Secret (bleibt lokal)",
          clientSecretSavedPlaceholder: "•••••••• (lokal gespeichert)",
          pasteClientSecretTitle: "Client Secret aus Windows-Zwischenablage einfügen",
          rpcHintHtml: "Erstelle eine App unter <strong>discord.com/developers/applications</strong>, füge unter OAuth2 die Redirect-URI <code>http://127.0.0.1</code> hinzu, kopiere die Daten &amp; tippe auf <strong>Einfügen</strong> (oder öffne <code>http://127.0.0.1:18765</code> im Browser zum Tippen).",
          rpcStatusIdle: "RPC-Status: Leerlauf",
          rpcStatusLine: "RPC-Status: {status}{errorPart}",
          rpcReconnect: "Discord RPC neu verbinden",
        },
        rpcStatus: {
          idle: "Leerlauf",
          unconfigured: "Nicht konfiguriert",
          reconnecting: "Verbinde neu…",
          connecting: "Verbinde…",
          disconnected: "Getrennt",
          waiting_for_discord: "Warte auf Discord",
          handshaking: "Handshake…",
          authenticating: "Authentifizierung…",
          connected: "Verbunden",
          awaiting_discord_approval: "Warte auf Discord-Freigabe",
          exchanging_token: "Token-Austausch…",
          config_error: "Konfigurationsfehler",
          auth_error: "Authentifizierungsfehler",
        },
      },
    },
    en: {
      discord: {
        panelAria: "Discord HUD",
        headingDefault: "Discord Voice",
        headingAudioHud: "Discord Audio HUD",
        subDefault: "Audio Mixer & Controls",
        focusTitle: "Bring Discord to Front",
        volMuteTitle: "Toggle Discord Audio Mute",
        volLabel: "DISCORD VOICE VOLUME",
        pill: {
          ready: "READY",
          inVoice: "IN VOICE",
          connected: "CONNECTED",
          waiting: "WAITING",
          streamkit: "STREAMKIT",
          online: "ONLINE",
          standby: "STANDBY",
        },
        rpc: {
          voiceChannel: "Voice Channel",
          inVoiceCount: "{count} in voice",
          connectedReady: "Connected — Ready for Voice",
          statusPrefix: "Status: {status}",
          configureInSettings: "Configure in Settings",
          notInVoice: "Not in a Voice Channel",
          connecting: "Connecting...",
          joinHint: "Join any Discord voice channel to see live speakers here.",
          enterCredentialsHint: "Open Settings to enter your Discord App Client ID & Secret.",
        },
        member: {
          muted: "Muted",
          deafened: "Deafened",
          cameraOn: "Camera on",
          streaming: "Streaming",
          unknownUser: "User",
        },
        streamkit: {
          iframeTitle: "Discord StreamKit Voice Overlay",
          liveOverlay: "Live Voice Overlay",
          notRunning: "Discord desktop not running",
        },
        mixer: {
          running: "{name} Running",
          notDetected: "Discord Not Detected",
        },
        meter: {
          micInput: "MICROPHONE INPUT",
          voiceAudio: "DISCORD VOICE AUDIO",
        },
        badge: {
          live: "LIVE",
          cam: "CAM",
          waiting: "WAITING",
          muted: "MUTED",
          speaking: "SPEAKING",
          noAudio: "NO AUDIO",
          active: "ACTIVE",
          quiet: "QUIET",
        },
        connect: {
          hint: "Want live voice avatars & speaking rings?",
          cta: "Connect StreamKit / RPC",
        },
        btn: {
          muteMic: "Mute Mic",
          unmute: "Unmute",
          deafen: "Deafen",
          undeafen: "Undeafen",
          leave: "Leave",
          focus: "Focus",
        },
        settings: {
          modeLabel: "Discord Panel Mode",
          modeAuto: "Auto",
          modeStreamkit: "StreamKit",
          modeRpc: "Discord RPC",
          modeMixer: "Audio Mixer",
          streamkitLabel: "Discord StreamKit Voice URL (Fastest Setup)",
          paste: "Paste",
          pasteTitle: "Paste from Windows Clipboard",
          streamkitHintHtml: "Open <strong>streamkit.discord.com/overlay</strong> &rarr; Voice Widget &rarr; copy URL and tap <strong>Paste</strong>.",
          rpcLabel: "Discord Local RPC (Live Avatars + Native Mute/Deafen/Leave)",
          clientIdPlaceholder: "Discord App Client ID",
          pasteClientIdTitle: "Paste Client ID from Windows Clipboard",
          clientSecretPlaceholder: "Client Secret (kept local)",
          clientSecretSavedPlaceholder: "•••••••• (saved locally)",
          pasteClientSecretTitle: "Paste Client Secret from Windows Clipboard",
          rpcHintHtml: "Create an app at <strong>discord.com/developers/applications</strong>, add redirect URI <code>http://127.0.0.1</code> in OAuth2, then copy &amp; tap <strong>Paste</strong> (or open <code>http://127.0.0.1:18765</code> in your browser to type).",
          rpcStatusIdle: "RPC Status: Idle",
          rpcStatusLine: "RPC Status: {status}{errorPart}",
          rpcReconnect: "Reconnect Discord RPC",
        },
        rpcStatus: {
          idle: "Idle",
          unconfigured: "Unconfigured",
          reconnecting: "Reconnecting…",
          connecting: "Connecting…",
          disconnected: "Disconnected",
          waiting_for_discord: "Waiting for Discord",
          handshaking: "Handshaking…",
          authenticating: "Authenticating…",
          connected: "Connected",
          awaiting_discord_approval: "Awaiting Discord approval",
          exchanging_token: "Exchanging token…",
          config_error: "Configuration error",
          auth_error: "Authentication error",
        },
      },
    },
  });

  state.config.discordMode = state.config.discordMode || "auto";
  state.config.streamkitUrl = state.config.streamkitUrl || "";
  state.config.clientId = state.config.clientId || "";
  state.config.hasClientSecret = Boolean(state.config.hasClientSecret);
  state.lastStreamkitUrl = "";

  function translateRpcStatus(rawStatus) {
    const key = String(rawStatus || "idle").trim().toLowerCase();
    const mapKey = "discord.rpcStatus." + key;
    const translated = t(mapKey, undefined, "");
    if (translated && translated !== mapKey) return translated;
    return rawStatus || t("discord.rpcStatus.idle");
  }

  function initVuMeters() {
    ["vu-mic", "vu-discord"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.innerHTML = "";
      for (let i = 0; i < 24; i++) {
        const seg = document.createElement("div");
        seg.className = "vu-seg";
        el.appendChild(seg);
      }
    });
  }

  function renderVuMeter(id, peak, muted) {
    const el = $(id);
    if (!el) return;
    const segs = el.children;
    const litCount = muted ? 0 : Math.min(24, Math.round(Math.pow(Math.max(0, Math.min(1, peak)), 0.72) * 24));
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (i < litCount) {
        seg.className = i >= 20 ? "vu-seg lit-high" : i >= 15 ? "vu-seg lit-mid" : "vu-seg lit-low";
      } else {
        seg.className = "vu-seg";
      }
    }
  }

  function makeAvatarSvg(color, letter) {
    return "data:image/svg+xml;utf8," + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
        <rect width="100" height="100" rx="50" fill="${color}"/>
        <text x="50" y="64" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="44" font-weight="700" fill="#ffffff">${letter}</text>
      </svg>`
    );
  }

  function resolveDiscordViewMode(discord) {
    const mode = state.config.discordMode || "auto";
    const hasStreamkit = Boolean(state.config.streamkitUrl && state.config.streamkitUrl.trim());
    const rpcAuth = Boolean(discord && discord.rpc && discord.rpc.authenticated);

    if (mode === "streamkit" && hasStreamkit) return "streamkit";
    if (mode === "rpc") return "rpc";
    if (mode === "mixer") return "mixer";
    // Auto priority: live RPC > StreamKit > Local Audio Mixer
    if (rpcAuth) return "rpc";
    if (hasStreamkit) return "streamkit";
    return "mixer";
  }

  function renderDiscord(discord, audio) {
    const viewMode = resolveDiscordViewMode(discord);
    $("stage-rpc").classList.toggle("hidden", viewMode !== "rpc");
    $("stage-streamkit").classList.toggle("hidden", viewMode !== "streamkit");
    $("stage-mixer").classList.toggle("hidden", viewMode !== "mixer");

    const rpc = (discord && discord.rpc) || {};
    const pill = $("discord-status-pill");
    const heading = $("discord-heading");
    const sub = $("discord-sub");

    const inVoice = Boolean(rpc.authenticated && rpc.channelId);
    const selfVideo = Boolean(rpc.authenticated && rpc.selfVideo);
    const selfStream = Boolean(rpc.authenticated && rpc.selfStream);

    if ($("badge-self-cam")) $("badge-self-cam").classList.toggle("hidden", !selfVideo);
    if ($("badge-self-live")) $("badge-self-live").classList.toggle("hidden", !selfStream);

    if (viewMode === "rpc") {
      if (inVoice) {
        heading.textContent = rpc.channelName || t("discord.rpc.voiceChannel");
        sub.textContent = t("discord.rpc.inVoiceCount", { count: (rpc.participants || []).length });
        pill.textContent = t("discord.pill.inVoice");
        pill.className = "discord-pill in-voice";
      } else if (rpc.authenticated) {
        heading.textContent = rpc.selfName || "Discord RPC";
        sub.textContent = t("discord.rpc.connectedReady");
        pill.textContent = t("discord.pill.connected");
        pill.className = "discord-pill";
      } else {
        heading.textContent = "Discord RPC";
        sub.textContent = rpc.error || (rpc.status ? t("discord.rpc.statusPrefix", { status: translateRpcStatus(rpc.status) }) : t("discord.rpc.configureInSettings"));
        pill.textContent = t("discord.pill.waiting");
        pill.className = "discord-pill offline";
      }

      const members = rpc.participants || [];
      const grid = $("voice-members");
      const empty = $("voice-empty");
      if (inVoice && members.length > 0) {
        empty.classList.add("hidden");
        grid.classList.remove("hidden");
        grid.innerHTML = members.map((m) => {
          const isMuted = m.mute || m.selfMute;
          const isDeaf = m.deaf || m.selfDeaf;
          const hasCam = Boolean(m.selfVideo);
          const hasStream = Boolean(m.selfStream);
          const flags = [];
          if (isMuted) flags.push(`<span class="member-flag" title="${escapeAttr(t("discord.member.muted"))}">M</span>`);
          if (isDeaf) flags.push(`<span class="member-flag" title="${escapeAttr(t("discord.member.deafened"))}">D</span>`);
          const mediaBadges = [];
          if (hasCam) mediaBadges.push(`<span class="media-badge badge-cam" title="${escapeAttr(t("discord.member.cameraOn"))}">${escapeHtml(t("discord.badge.cam"))}</span>`);
          if (hasStream) mediaBadges.push(`<span class="media-badge badge-live" title="${escapeAttr(t("discord.member.streaming"))}">${escapeHtml(t("discord.badge.live"))}</span>`);
          const cardCls = [
            "member-card",
            m.speaking ? "speaking" : "",
            hasCam ? "has-cam" : "",
            hasStream ? "is-streaming" : "",
          ].filter(Boolean).join(" ");
          return `
            <div class="${cardCls}">
              <div class="member-avatar-wrap">
                <img class="member-avatar" src="${escapeAttr(m.avatarUrl)}" alt="${escapeAttr(m.nick || m.username)}" />
                ${flags.length ? `<div class="member-flags">${flags.join("")}</div>` : ""}
              </div>
              <div class="member-name">${escapeHtml(m.nick || m.username || t("discord.member.unknownUser"))}</div>
              ${mediaBadges.length ? `<div class="member-media-badges">${mediaBadges.join("")}</div>` : ""}
            </div>
          `;
        }).join("");
      } else {
        grid.classList.add("hidden");
        empty.classList.remove("hidden");
        $("voice-empty-title").textContent = rpc.authenticated ? t("discord.rpc.notInVoice") : t("discord.rpc.connecting");
        $("voice-empty-sub").textContent = rpc.authenticated
          ? t("discord.rpc.joinHint")
          : (rpc.error || t("discord.rpc.enterCredentialsHint"));
      }
    } else if (viewMode === "streamkit") {
      heading.textContent = parseDiscordTitle(discord && discord.windowTitle) || "Discord StreamKit";
      sub.textContent = discord && discord.running ? t("discord.streamkit.liveOverlay") : t("discord.streamkit.notRunning");
      pill.textContent = t("discord.pill.streamkit");
      pill.className = "discord-pill in-voice";
      if (state.lastStreamkitUrl !== state.config.streamkitUrl) {
        state.lastStreamkitUrl = state.config.streamkitUrl;
        $("streamkit-iframe").src = state.config.streamkitUrl;
      }
    } else {
      const ctxTitle = parseDiscordTitle(discord && discord.windowTitle);
      heading.textContent = ctxTitle || t("discord.headingAudioHud");
      sub.textContent = discord && discord.running
        ? t("discord.mixer.running", { name: discord.processName || "Discord" })
        : t("discord.mixer.notDetected");
      pill.textContent = discord && discord.running ? t("discord.pill.online") : t("discord.pill.standby");
      pill.className = "discord-pill" + (discord && discord.running ? " in-voice" : " offline");
    }

    // Mute / Deafen / Leave buttons
    const micMuted = rpc.authenticated ? Boolean(rpc.mute) : Boolean(audio && audio.mic && audio.mic.muted);
    const deafened = rpc.authenticated ? Boolean(rpc.deaf) : Boolean(audio && audio.discordApp && audio.discordApp.muted && micMuted);

    $("btn-mic-mute").classList.toggle("is-active-danger", micMuted);
    $("icon-mic-on").classList.toggle("hidden", micMuted);
    $("icon-mic-off").classList.toggle("hidden", !micMuted);
    $("lbl-mic-mute").textContent = micMuted ? t("discord.btn.unmute") : t("discord.btn.muteMic");

    $("btn-deafen").classList.toggle("is-active-danger", deafened);
    $("icon-deaf-off").classList.toggle("hidden", deafened);
    $("icon-deaf-on").classList.toggle("hidden", !deafened);
    $("lbl-deafen").textContent = deafened ? t("discord.btn.undeafen") : t("discord.btn.deafen");

    $("btn-leave-call").classList.toggle("in-call", inVoice);
    $("lbl-leave").textContent = inVoice ? t("discord.btn.leave") : t("discord.btn.focus");

    if ($("rpc-status-line")) {
      $("rpc-status-line").textContent = t("discord.settings.rpcStatusLine", {
        status: translateRpcStatus(rpc.status || "idle"),
        errorPart: rpc.error ? " — " + rpc.error : "",
      });
    }
  }

  function parseDiscordTitle(raw) {
    if (!raw) return "";
    return raw.replace(/\s*-\s*Discord$/i, "").replace(/^•\s*/, "").trim();
  }

  function renderDiscordAudio(audio) {
    if (!audio) return;
    const discordApp = audio.discordApp;
    if (discordApp) {
      renderSlider("discord", discordApp.volume, discordApp.muted);
      if ($("btn-discord-vol-mute")) $("btn-discord-vol-mute").classList.toggle("muted", Boolean(discordApp.muted));
    } else {
      renderSlider("discord", 100, false);
      if ($("btn-discord-vol-mute")) $("btn-discord-vol-mute").classList.toggle("muted", false);
    }

    const mic = audio.mic || { muted: false, peak: 0 };
    renderVuMeter("vu-mic", mic.peak || 0, Boolean(mic.muted));
    if ($("mic-status-text")) {
      $("mic-status-text").textContent = mic.muted
        ? t("discord.badge.muted")
        : (mic.peak > 0.04 ? t("discord.badge.speaking") : t("discord.badge.live"));
    }
    if ($("mic-live-dot")) $("mic-live-dot").className = "meter-dot " + (mic.muted ? "muted" : (mic.peak > 0.04 ? "active" : ""));

    const dPeak = discordApp ? (discordApp.peak || 0) : 0;
    const dMuted = discordApp ? Boolean(discordApp.muted) : false;
    renderVuMeter("vu-discord", dPeak, dMuted);
    if ($("discord-audio-badge")) {
      $("discord-audio-badge").textContent = !discordApp
        ? t("discord.badge.noAudio")
        : dMuted
          ? t("discord.badge.muted")
          : (dPeak > 0.03 ? t("discord.badge.active") : t("discord.badge.quiet"));
    }
    if ($("discord-live-dot")) $("discord-live-dot").className = "meter-dot " + (dMuted ? "muted" : (dPeak > 0.03 ? "active" : ""));
  }

  function syncSecretPlaceholder(hasSecret) {
    if ($("inp-client-secret")) {
      $("inp-client-secret").placeholder = hasSecret
        ? t("discord.settings.clientSecretSavedPlaceholder")
        : t("discord.settings.clientSecretPlaceholder");
    }
  }

  function wireDiscordEvents() {
    attachTouchSlider(
      $("slider-discord"),
      (pct) => {
        if ($("fill-discord")) $("fill-discord").style.width = `${pct}%`;
        if ($("discord-vol-val")) $("discord-vol-val").textContent = `${pct}%`;
        if (state.config.demoMode) state.demoDiscordVol = pct;
      },
      (pct) => {
        if (state.config.demoMode) return;
        const dApp = state.data && state.data.audio && state.data.audio.discordApp;
        apiPost("/api/audio/app", { processName: (dApp && dApp.processName) || "Discord", volume: pct, muted: false });
      }
    );

    if ($("btn-discord-vol-mute")) {
      $("btn-discord-vol-mute").addEventListener("click", () => {
        if (state.config.demoMode) return;
        const dApp = state.data && state.data.audio && state.data.audio.discordApp;
        apiPost("/api/audio/app", { processName: (dApp && dApp.processName) || "Discord", muted: !(dApp && dApp.muted) }).then(pollState);
      });
    }
    if ($("btn-mic-mute")) {
      $("btn-mic-mute").addEventListener("click", () => {
        if (state.config.demoMode) { state.demoMuted = !state.demoMuted; pollState(); return; }
        apiPost("/api/discord/action", { action: "mute" }).then(() => setTimeout(pollState, 120));
      });
    }
    if ($("btn-deafen")) {
      $("btn-deafen").addEventListener("click", () => {
        if (state.config.demoMode) {
          state.demoDeaf = !state.demoDeaf;
          if (state.demoDeaf) state.demoMuted = true;
          pollState();
          return;
        }
        apiPost("/api/discord/action", { action: "deafen" }).then(() => setTimeout(pollState, 120));
      });
    }
    if ($("btn-leave-call")) {
      $("btn-leave-call").addEventListener("click", () => {
        if (state.config.demoMode) return;
        const inVoice = Boolean(state.data && state.data.discord && state.data.discord.rpc && state.data.discord.rpc.channelId);
        apiPost("/api/discord/action", { action: inVoice ? "leave" : "focus" }).then(() => setTimeout(pollState, 150));
      });
    }
    if ($("btn-focus-discord")) {
      $("btn-focus-discord").addEventListener("click", () => {
        if (!state.config.demoMode) apiPost("/api/discord/action", { action: "focus" });
      });
    }
    if ($("btn-open-discord-setup")) {
      $("btn-open-discord-setup").addEventListener("click", () => {
        if (typeof openSettings === "function") openSettings("apps");
      });
    }
    document.querySelectorAll("#seg-discord-mode .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-discord-mode .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });
    if ($("btn-rpc-reconnect")) {
      $("btn-rpc-reconnect").addEventListener("click", () => {
        apiPost("/api/discord/action", { action: "reconnect" }).then(() => setTimeout(pollState, 300));
      });
    }
  }

  H.registerApp("discord", {
    init() {
      initVuMeters();
      wireDiscordEvents();
      applyI18n(document);
      if (typeof on === "function") {
        on("i18n:changed", () => {
          applyI18n(document);
          syncSecretPlaceholder(Boolean(state.config.hasClientSecret));
          if (state.data) {
            renderDiscordAudio(state.data.audio);
            renderDiscord(state.data.discord, state.data.audio);
          }
        });
      }
    },
    onState(data) {
      if (!data) return;
      renderDiscordAudio(data.audio);
      renderDiscord(data.discord, data.audio);
    },
    onSettingsOpen(cfg) {
      if ($("inp-streamkit")) $("inp-streamkit").value = cfg.streamkitUrl || "";
      if ($("inp-client-id")) $("inp-client-id").value = cfg.clientId || "";
      if ($("inp-client-secret")) {
        $("inp-client-secret").value = "";
        syncSecretPlaceholder(Boolean(cfg.hasClientSecret));
      }
      document.querySelectorAll("#seg-discord-mode .seg-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === (cfg.discordMode || "auto"));
      });
    },
    collectSettings() {
      const activeModeBtn = document.querySelector("#seg-discord-mode .seg-btn.active");
      const out = {
        discordMode: activeModeBtn ? activeModeBtn.dataset.mode : "auto",
        streamkitUrl: $("inp-streamkit") ? $("inp-streamkit").value.trim() : "",
        clientId: $("inp-client-id") ? $("inp-client-id").value.trim() : "",
      };
      const sec = $("inp-client-secret") ? $("inp-client-secret").value.trim() : "";
      if (sec) out.clientSecret = sec;
      return out;
    },
    onDemoPayload(payload) {
      const tNow = Date.now() / 1000;
      const wave1 = Math.abs(Math.sin(tNow * 3.1) * Math.cos(tNow * 1.7));
      const wave2 = Math.abs(Math.sin(tNow * 2.3 + 1.4));
      const speakerIdx = Math.floor(tNow / 2.6) % 4;
      if (payload.audio) {
        payload.audio.mic.peak = state.demoMuted ? 0 : wave2 * 0.78;
        payload.audio.discordApp.peak = state.demoDeaf ? 0 : wave1 * 0.65;
      }
      payload.discord = {
        running: true,
        processName: "Discord",
        windowTitle: "#squad-voice - Discord",
        rpc: {
          enabled: true,
          connected: true,
          authenticated: true,
          status: "connected",
          error: "",
          mute: state.demoMuted,
          deaf: state.demoDeaf,
          selfVideo: false,
          selfStream: false,
          channelId: "demo-vc",
          channelName: "Squad Lobby",
          participants: [
            { id: "1", nick: "Nils", avatarUrl: makeAvatarSvg("#00d2ff", "N"), selfMute: state.demoMuted, selfDeaf: state.demoDeaf, selfVideo: false, selfStream: false, speaking: !state.demoMuted && speakerIdx === 0 },
            { id: "2", nick: "Alex", avatarUrl: makeAvatarSvg("#5865f2", "A"), selfMute: false, selfDeaf: false, selfVideo: true, selfStream: false, speaking: speakerIdx === 1 },
            { id: "3", nick: "Maya", avatarUrl: makeAvatarSvg("#10b981", "M"), selfMute: false, selfDeaf: false, selfVideo: false, selfStream: true, speaking: speakerIdx === 2 },
            { id: "4", nick: "Kai", avatarUrl: makeAvatarSvg("#f43f5e", "K"), selfMute: true, selfDeaf: false, selfVideo: false, selfStream: false, speaking: false },
          ],
        },
      };
    },
  });
})();
