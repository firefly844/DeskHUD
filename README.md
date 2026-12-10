# _public-export — Quick Guide / Kurzanleitung

[English](#english) · [Deutsch](#deutsch)

## English

Includes the following modules:
- **TSW Companion** — Authentic DB eBuLa timetable, ERA-CSG ETCS/LZB/GNT/PZB/Indusi I60/I60R speedometer, track calibration & custom train announcements (FIS + offline TTS) for Train Sim World.
- **Media & YouTube** — Windows media control (SMTC), touch volume mixer & YouTube theater mode.
- **Discord Voice HUD** — Live mic/voice VU meters, Discord volume slider, Mute/Deafen, StreamKit overlay & local RPC (with CAM/LIVE badges).
- **Calendar & Agenda** — Stage app for iCal (.ics) feeds & local events with Auto/Agenda/Month/Split views and live countdown.

### Quick Start

1. **Extract the entire ZIP folder** (Right-click → *Extract All…* — do not launch directly from inside the ZIP preview).
2. Double-click **`Start-DeskHUD-Window.bat`** — opens the HUD directly as a standalone frameless window (without browser bars).
   - Alternatively, `Start-DeskHUD.bat` shows the status console; use **`Restart-DeskHUD.bat`** to restart and **`Stop-DeskHUD.bat`** (or **⚙ → System → Stop Server** inside the HUD) to cleanly shut down the background server.
3. **Customize Colors, Layout Proportions & Language:**
   - **Accent Colors:** Pick from 5 presets or any **Custom HEX** color under **`⚙` → General** (updates both Night and high-contrast Day theme tokens).
   - **Adjustable Module Proportions:** Drag the interactive splitters directly between modules or between Stage and side rail (double-click to reset), or fine-tune presets/sliders under **`⚙` → General → Window Proportions**.
   - The UI supports **English & German** (switch anytime via **`⚙` → General → Language**, or top-right inside the Editor).
4. **Optional — Second Monitor, Tablet, Phone, or Auto-Start:**
   - Open `http://127.0.0.1:18765` in any browser (fullscreen via **`⛶`** in the top-right corner).
   - For a tablet/phone on the same Wi-Fi, click **`⚙` → System** → enable **Allow LAN / Tablet Access** → click **Save Settings** (the server restarts automatically) → scan the **QR code**.
   - *(Optional)* Double-click **`Install-Startup.bat`** (or run `Install-Startup.ps1`) to install or remove Windows auto-start.

### Usage

#### TSW Companion

- **One-time setup in Train Sim World:**
  1. In Steam, right-click *Train Sim World* → **Properties** → **General** → **Launch Options**.
  2. Enter `-HTTPAPI` and launch the game.
  3. As soon as you sit in the driver's cab, the HUD connects automatically.
- **ERA-CSG Speedometer & Train Protection:**
  - Automatic detection of **PZB 90**, classic **Indusi `I60` / `I60R`** (cab-faithful `95` / `75` / `60`, flashing `1000 Hz`, `Bef`, `S` indicators), **LZB**, **GNT / NeiTec**, **ETCS**, **AFB**, and **Sifa** — with 1-tap **Speedo / eBuLa Swap (`⇄`)**.
- **Timetable buttons along the bottom (Softkeys `1`–`0`):**
  - `1` **Auto / Manual** — toggle automatic scrolling on/off
  - `2` **Speedo ON / OFF** — show/hide the speedometer (when a route or preview is active: toggle between route map and speedometer)
  - `3` **Filter** — switch between *All*, *Aspects*, *Compact*, and *Stops*
  - `4` **Day / Night** — toggle light and dark eBuLa theme
  - `5` **FIS** — open custom train announcements (lights up green while playing, cyan when Auto-FIS is active)
  - `6` **Out / Return** — switch driving direction (`Hin` / `Rück`)
  - `7` **Route** — manually pick a route or start demo mode
  - `8` **ZDE** — train data calculator (`BRA`, `BRH`, `ZL`, `VMZ`)
  - `9` **Menu** — structured MFD submenus (`1` Route, `2` ZDE, `3` FIS, `4` **Auto-Sifa**, `5` **Sounds (`♪`)**, `6` **Editor**, `7` **Display & Speedo** [Day/Night, Speedo, Swap `⇄`, Train Protection, `km/h ↔ mph`, `km ↔ mi`, Direction], `8` **System & Debug** [`DEBUG` default OFF, Auto-PAK, Reconnect, API Diagnostics])
  - `0` **Close** — returns to the normal HUD view
- **Custom Train Announcements (FIS) & Multi-Engine Offline TTS:**
  - **Auto-FIS is disabled by default** and built-in synthesized chimes are stripped from this export.
  - **Multi-Engine TTS (`Hybrid` / `TTS Only` / `Off`):** Synthesizes missing station or special announcements locally using built-in **Windows OneCore / SAPI5 / Windows 11 Natural Voices** or optional **Piper Neural TTS** (place `piper.exe` + `.onnx`/`.onnx.json` models into `apps/tsw-ebula/announcements/_tts/piper/`).
  - Tap **`5` (`FIS`)** → **Open Folder** → place station clips into a pack's `stations\` subfolder (e.g. `_default\stations\`) and optionally your own chime (`gong.mp3`/`gong.wav`) under `phrases\` → click **Rescan** and enable **Auto-FIS** if desired.
  - Audio plays directly on your Windows PC (works even when controlling the HUD from a tablet).
- **Route Import, Auto-PAK Scanner & Track Editor:**
  - Prebuilt routes load automatically via GPS. For installed DLC routes not yet in the bundle, **Auto-PAK** automatically reads your local TSW `.pak` files (Steam / Epic / Xbox — including **Windows symlinks, junctions & subfolders**, e.g. via TSW Addon Manager) when TSW starts and generates track timetables & corridors under `apps/tsw-ebula/pak-routes/` and `segments/`.
  - If your game is in a custom library folder, set the path once in **Settings (⚙) → PAK Folder** (or via **📁 PAK Folder** in the **Editor**), or open **Editor (`Menu → 6`)** anytime for quick inline edits (**`Lf 7 ↔ Zs 3`**, Direction, `Vmax`), **Pak Scan**, and **Prebuild**.
- **Optional Warning Sounds (Web Audio, default OFF):**
  - Enable in **Settings (⚙)** or eBuLa **Menu → `5` (`Sounds`)** with individual toggles & volume slider for **Overspeed**, **Next Signal Aspect (Red / Yellow / Double Yellow)**, **Doors (Open / Close)**, **Train Protection (`PZB` / `Indusi` / `LZB` / manual `Sifa`)**, and **Upcoming Speed Drops**.

#### Media & YouTube

- Detects running music and videos (e.g., Spotify, YouTube in browser, Apple Music, VLC) **automatically with zero setup**.
- **Controls:** Play/Pause, next/previous track, and tap/drag directly along the progress scrubber.
- **Volume:** Dedicated sliders for Windows Master output and the active media app; tap the speaker icon to mute.
- **YouTube Video Mode:** When a YouTube video is playing in your browser, the Video button switches straight to the large theater view.

#### Discord Voice HUD

- **Ready out of the box:** Shows live Microphone and Discord audio levels, a dedicated Discord volume slider, plus **Mute Mic**, **Deafen**, and **Focus Discord** buttons.
- **Optional (Avatars, Speaking Indicators & `CAM` / `LIVE` Badges):**
  - **StreamKit Overlay:** Open `https://streamkit.discord.com/overlay` → choose **Voice Widget**, copy the URL, and paste it under **`⚙` → Apps / Modules**.
  - **Discord Local RPC:** Configure **Client ID** & **Client Secret** in **`⚙`** for native avatars, speaking rings, 2-way controls, and read-only native IPC **`CAM`** / **`LIVE`** participant badges.

#### Calendar & Agenda

- **Stage App via Topbar Button (`Calendar`):** Opens cleanly in the main **Stage** via the **`Calendar`** button in the top bar while keeping **Media** and **Discord** visible in the side rail, automatically adapting between **Auto / Agenda / Month / Split** views.
- **Create local events directly:** Tap **`+`** in the calendar header to add events with date, time, color, and location, or tap an entry to edit/check off/delete.
- **Day Filter & Countdown:** The top banner shows a live countdown to the current/next event; tapping a day in the mini-month filters the agenda (tap again or **`Today`** to reset).
- **Optional — Subscribe to iCal (`.ics`) Feeds:** Under **`⚙` → Calendar → iCal Feeds**, add any `.ics` URL (e.g. Google Calendar, Outlook, iCloud, or holidays) and click **`↻`** to refresh.

### Troubleshooting

- **Windows SmartScreen warning on launch ("Windows protected your PC"):** Click **More info** → **Run anyway**.
- **HUD is unresponsive or shows stale data:** Run **`Restart-DeskHUD.bat`** once.
- **Tablet/phone cannot reach the HUD:** Check that both devices are on the same Wi-Fi, enable **Allow LAN / Tablet Access** under **`⚙`**, click **Save Settings**, and confirm the Windows Firewall prompt once.

---

## Deutsch

Enthält folgende Module:
- **TSW Companion** — Train Sim World 5/6/7 Companion — DB eBuLa, ETCS/LZB/GNT/PZB Tacho, Auto-Sifa, ZDE-Rechner & Strecken-Kalibrator
- **Media & YouTube** — Windows Media-Player (SMTC), Touch-Mixer & YouTube-Video auf Knopfdruck
- **Discord Voice HUD** — Discord Voice-Teilnehmer (RPC / StreamKit), Mic-VU-Meter & Mute/Deafen Touch-Steuerung
- **Kalender & Agenda** — Termine über iCal (.ics)-Abos & lokale Einträge mit Mini-Monat und Countdown

### Schnellstart

1. **ZIP-Ordner komplett entpacken** (Rechtsklick → *Alle extrahieren…* — nicht direkt aus der ZIP-Vorschau starten).
2. **`Start-DeskHUD-Window.bat`** doppelklicken — öffnet das HUD direkt als eigenes Fenster (ohne Browser-Leisten).
   - Alternativ zeigt `Start-DeskHUD.bat` das Status-Fenster; zum Neustarten gibt es **`Restart-DeskHUD.bat`** und zum sauberen Beenden **`Stop-DeskHUD.bat`** (bzw. **⚙ → System → Server beenden** direkt im HUD).
3. **Farben, Fensteranteile & Sprache anpassen:**
   - **Akzentfarben:** Wähle unter **`⚙` → Allgemein** aus 5 Presets oder einer **eigenen HEX-Farbe** (passt Dark- und kontraststarke Day-Theme-Tokens dynamisch an).
   - **Anpassbare Fensteranteile:** Ziehe die Trennlinien direkt zwischen den Modulen oder zwischen Stage und Seitenleiste (Doppelklick setzt zurück), oder nutze die Presets/Regler unter **`⚙` → Allgemein → Fensteranteile**.
   - Die Oberfläche unterstützt **Deutsch & Englisch** (umschaltbar oben rechts unter **`⚙` → Allgemein → Sprache** bzw. im Editor oben rechts).
4. **Optional — Zweitmonitor, Tablet, Handy oder Autostart:**
   - Im Browser unter `http://127.0.0.1:18765` öffnen (Vollbild über **`⛶`** oben rechts).
   - Für Tablet/Handy im gleichen WLAN oben rechts auf **`⚙` → System** → **LAN-/Tablet-Zugriff** aktivieren → **Save Settings** klicken (Server startet automatisch neu) → **QR-Code** scannen.
   - *(Optional)* **`Install-Startup.bat`** doppelklicken (oder `Install-Startup.ps1` ausführen), um den Windows-Autostart einzurichten oder zu entfernen.

### Nutzung

#### TSW Companion

- **Einmalige Vorbereitung in Train Sim World:**
  1. In Steam Rechtsklick auf *Train Sim World* → **Eigenschaften** → **Allgemein** → **Startoptionen**.
  2. Dort `-HTTPAPI` eintragen und das Spiel starten.
  3. Sobald du im Führerstand sitzt, verbindet sich die Anzeige automatisch.
- **ERA-CSG-Tacho & Zugsicherung:**
  - Automatische Erkennung von **PZB 90**, klassischer **Indusi `I60` / `I60R`** (führerstandstreue Leuchtmelder `95` / `75` / `60`, blinkendes `1000 Hz`, `Bef`, `S`), **LZB**, **GNT / NeiTec**, **ETCS**, **AFB** und **Sifa** — inkl. 1-Tipp-**Tausch (`⇄`)** zwischen eBuLa und Tacho.
- **Die Tasten unten im Fahrplan (Softkeys `1`–`0`):**
  - `1` **Auto / Manuell** — automatisches Mitscrollen an-/ausschalten
  - `2` **Tacho AN / AUS** — Tacho ein-/ausblenden (bei aktiver Strecke/Streckenvorschau: Wechsel zwischen Karte und Tacho)
  - `3` **Filter** — zwischen *Alle*, *Aspekte*, *Kompakt* und *Halte* umschalten
  - `4` **Tag / Nacht** — zwischen hellem und dunklem Design wechseln
  - `5` **FIS** — eigene Zugansagen öffnen (leuchtet grün beim Abspielen, cyan bei Auto-FIS)
  - `6` **Hin / Rück** — Fahrtrichtung wechseln
  - `7` **Strecke** — Strecke manuell wählen oder Demo starten
  - `8` **ZDE** — Zugdaten-Rechner (`BRA`, `BRH`, `ZL`, `VMZ`)
  - `9` **Menü** — strukturierte MFD-Untermenüs (`1` Strecke, `2` ZDE, `3` FIS, `4` **Auto-Sifa**, `5` **Sounds (`♪`)**, `6` **Editor**, `7` **Anzeige & Tacho** [Tag/Nacht, Tacho, Tauschen `⇄`, Zugsicherung, `km/h ↔ mph`, `km ↔ mi`, Richtung], `8` **System & Debug** [`DEBUG` standardmäßig AUS, Auto-PAK, Neu verbinden, API-Diagnose])
  - `0` **Schließen** — zurück zur normalen HUD-Ansicht
- **Eigene Zugansagen (FIS) & Multi-Engine Offline-TTS:**
  - **Auto-FIS ist standardmäßig deaktiviert** und eingebaute synthetische Gongs sind im Export nicht enthalten.
  - **Multi-Engine TTS (`Hybrid` / `TTS Only` / `Aus`):** Synthetisiert fehlende Stationen oder Sonderansagen lokal über **Windows OneCore / SAPI5 / Windows 11 Natural Voices** oder optionales **Piper Neural TTS** (`piper.exe` + `.onnx`/`.onnx.json`-Modelle in `apps/tsw-ebula/announcements/_tts/piper/` ablegen).
  - Unten auf **`5` (`FIS`)** tippen → **Ordner öffnen** → Stationsansagen in den Unterordner `stations\` eines Pakets (z. B. `_default\stations\`) und optional einen eigenen Gong (`gong.mp3`/`gong.wav`) unter `phrases\` ablegen → **Neu scannen** und bei Bedarf **Auto-FIS** einschalten.
  - Der Ton läuft direkt über deinen Windows-PC (funktioniert auch bei Steuerung per Tablet).
- **Streckenimport, Auto-PAK-Scanner & Strecken-Editor:**
  - Vorgefertigte Strecken laden automatisch per GPS. Für alle weiteren installierten DLCs liest **Auto-PAK** beim TSW-Start automatisch deine lokalen `.pak`-Dateien (Steam / Epic / Xbox — inklusive **Windows-Symlinks, Junctions & Unterordner**, z. B. über TSW Addon Manager) und erzeugt Buchfahrpläne & Korridore in `apps/tsw-ebula/pak-routes/` und `segments/`.
  - Bei einem eigenen Installationspfad einfach einmalig unter **Einstellungen (⚙) → PAK-Speicherort** (oder im **Editor** über **📁 PAK-Ordner**) hinterlegen bzw. über **Editor (`Menü → 6`)** direkt Inline-Schnellaktionen (**`Lf 7 ↔ Zs 3`**, Richtung, `Vmax`), **Pak-Scan** und **Vorbauen** nutzen.
- **Optionale Warnsounds (Web Audio, standardmäßig AUS):**
  - Einschaltbar über **Einstellungen (⚙)** oder das eBuLa-**Menü → `5` (`Sounds`)** mit separaten Schaltern & Lautstärkeregler für **Vmax-Überschreitung**, **Nächstes Signal (Halt/Warn)**, **Türen (Auf/Zu)**, **Zugsicherung (`PZB` / `Indusi` / `LZB` / manuelle `Sifa`)** und **Geschwindigkeitsabfall (Lf 6)**.

#### Media & YouTube

- Erkennt laufende Musik und Videos (z. B. Spotify, YouTube im Browser, Apple Music, VLC) **automatisch ohne Einrichtung**.
- **Steuerung:** Play/Pause, nächster/vorheriger Titel und direktes Tippen/Ziehen in der Fortschrittsleiste.
- **Lautstärke:** Eigene Regler für Windows-Gesamtlautstärke und die aktive App; Antippen des Lautsprecher-Symbols schaltet stumm.
- **YouTube-Videomodus:** Läuft im Browser ein YouTube-Video, wechselt die Video-Taste direkt in die große Video-Ansicht.

#### Discord Voice HUD

- **Sofort einsatzbereit:** Zeigt Mikrofon- und Discord-Pegel live an, bietet einen eigenen Discord-Lautstärkeregler sowie Tasten für **Mikro stumm**, **Taub (Deafen)** und **Discord öffnen**.
- **Optional (Avatare, Sprechanzeige & `CAM` / `LIVE`-Badges):**
  - **StreamKit Overlay:** `https://streamkit.discord.com/overlay` öffnen → **Voice Widget** wählen, URL kopieren und in **`⚙`** einfügen.
  - **Discord Local RPC:** **Client ID** & **Client Secret** in **`⚙`** hinterlegen für native Avatare, Sprechringe, 2-Wege-Steuerung sowie schreibgeschützte native IPC-Status-Badges (**`CAM`** / **`LIVE`**).

#### Kalender & Agenda

- **Stage-App über Topbar-Taste (`Kalender`):** Öffnet sich sauber in der Haupt-**Stage** über die Taste **`Kalender`** in der Top-Bar (während **Media** & **Discord** in der Seitenleiste sichtbar bleiben) und wechselt automatisch zwischen **Auto / Agenda / Monat / Split**.
- **Eigene Termine direkt anlegen:** Über **`+`** im Kalender-Kopf neue Termine mit Datum, Uhrzeit, Farbe und Ort speichern oder per Tipp bearbeiten/abhaken/löschen.
- **Tagesfilter & Countdown:** Oben läuft der Live-Countdown bis zum nächsten Termin; Antippen eines Tags im Mini-Monat filtert die Agenda (erneutes Tippen oder **`Heute`** zeigt wieder die Übersicht).
- **Optional — iCal (`.ics`)-Abos einbinden:** In **`⚙` → Kalender** unter **iCal-Abos** eine beliebige `.ics`-URL (z. B. Google Kalender, Outlook, iCloud oder Feiertage) hinzufügen und mit **`↻`** aktualisieren.

### Hilfe bei Problemen

- **Windows-Warnung beim Start („Der Computer wurde durch Windows geschützt“):** Auf **Weitere Informationen** → **Trotzdem ausführen** klicken.
- **HUD reagiert nicht oder zeigt veraltete Daten:** Einmal **`Restart-DeskHUD.bat`** ausführen.
- **Tablet/Handy findet das HUD nicht:** Prüfen, ob beide Geräte im selben WLAN sind, in **`⚙`** den **LAN-/Tablet-Zugriff** aktivieren, **Save Settings** klicken und die Windows-Firewall-Abfrage einmalig bestätigen.