# _public-export — Quick Guide / Kurzanleitung

[English](#english) · [Deutsch](#deutsch)

## English

Includes the following modules:
- **TSW Companion** — Authentic DB eBuLa timetable, ERA-CSG ETCS/PZB/LZB speedometer, track calibration & custom train announcements (FIS) for Train Sim World.
- **Media & YouTube** — Windows media control (SMTC), touch volume mixer & YouTube theater mode.
- **Discord Voice HUD** — Live mic/voice VU meters, Discord volume slider, Mute/Deafen & StreamKit overlay.
- **Calendar & Agenda** — Events via iCal (.ics) feeds & local entries with mini-month, agenda and countdown.

### Quick Start

1. **Extract the entire ZIP folder** (Right-click → *Extract All…* — do not launch directly from inside the ZIP preview).
2. Double-click **`Start-DeskHUD-Window.bat`** — opens the HUD directly as a standalone frameless window (without browser bars).
   - Alternatively, `Start-DeskHUD.bat` shows the status console; use **`Restart-DeskHUD.bat`** to restart and **`Stop-DeskHUD.bat`** (or **⚙ → Stop Server** inside the HUD) to cleanly shut down the background server.
3. **Optional — Language, Second Monitor, Tablet, or Phone:**
   - The UI supports **English & German** (switch anytime via **`⚙` → Language** in the top-right corner, or top-right inside the Editor).
   - Open `http://127.0.0.1:18765` in any browser (fullscreen via **`⛶`** in the top-right corner).
   - For a tablet/phone on the same Wi-Fi, click **`⚙`** in the top-right → enable **Allow LAN / Tablet Access** → click **Save Settings** (the server restarts automatically) → scan the **QR code**.
   - *(Optional)* Double-click **`Install-Startup.bat`** (or run `Install-Startup.ps1`) to install or remove Windows auto-start.

### Usage

#### TSW Companion

- **One-time setup in Train Sim World:**
  1. In Steam, right-click *Train Sim World* → **Properties** → **General** → **Launch Options**.
  2. Enter `-HTTPAPI` and launch the game.
  3. As soon as you sit in the driver's cab, the HUD connects automatically.
- **Timetable buttons along the bottom (Softkeys `1`–`0`):**
  - `1` **Auto / Manual** — toggle automatic scrolling on/off
  - `2` **Speedo ON / OFF** — show/hide the speedometer (when a route or preview is active: toggle between route map and speedometer)
  - `3` **Filter** — switch between *All*, *Aspects*, *Compact*, and *Stops*
  - `4` **Day / Night** — toggle light and dark eBuLa theme
  - `5` **FIS** — open custom train announcements (lights up green while playing, cyan when Auto-FIS is active)
  - `6` **Out / Return** — switch driving direction (`Hin` / `Rück`)
  - `7` **Route** — manually pick a route or start demo mode
  - `8` **ZDE** — train data calculator (`BRA`, `BRH`, `ZL`, `VMZ`)
  - `9` **Menu** — additional settings (**Auto-Sifa** under key `2`, **Swap Speedo / eBuLa (`⇄`)**, and **Warning Sounds (`♪`)** toggle)
  - `0` **Close** — returns to the normal HUD view
- **Custom Train Announcements (FIS, optional):**
  - **Auto-FIS is disabled by default** and built-in synthesized chimes are not included in this export.
  - Tap **`5` (`FIS`)** → **Open Folder** → place station clips into a pack's `stations\` subfolder (e.g. `_default\stations\`) and optionally your own chime (`gong.mp3`/`gong.wav`) under `phrases\` → click **Rescan** and enable **Auto-FIS** if desired.
  - Audio plays directly on your Windows PC (works even when controlling the HUD from a tablet).
- **Route Import & Auto-PAK Scanner (no manual import needed):**
  - Prebuilt routes load automatically via GPS. For installed DLC routes not yet in the bundle, **Auto-PAK** automatically reads your local TSW `.pak` files (Steam / Epic / Xbox) when TSW starts and generates track timetables & corridors under `apps/tsw-ebula/pak-routes/` and `segments/`.
  - If your game is in a custom library folder, set the path once in **Settings (⚙) → PAK Folder** (or via **📁 PAK Folder** in the **Editor**), or trigger a scan anytime via eBuLa **Menu → API → Pak Scan**.
- **Optional Warning Sounds (Web Audio, default OFF):**
  - Enable in **Settings (⚙)** or eBuLa **Menu (`♪`)** with individual toggles & volume slider for **Overspeed**, **Next Signal Aspect (Red / Yellow)**, **Doors (Open / Close)**, **Train Protection (`PZB` / `LZB` / manual `Sifa`)**, and **Upcoming Speed Drops**.

#### Media & YouTube

- Detects running music and videos (e.g., Spotify, YouTube in browser, Apple Music, VLC) **automatically with zero setup**.
- **Controls:** Play/Pause, next/previous track, and tap/drag directly along the progress scrubber.
- **Volume:** Dedicated sliders for Windows Master output and the active media app; tap the speaker icon to mute.
- **YouTube Video Mode:** When a YouTube video is playing in your browser, the Video button switches straight to the large theater view.

#### Discord Voice HUD

- **Ready out of the box:** Shows live Microphone and Discord audio levels, a dedicated Discord volume slider, plus **Mute Mic**, **Deafen**, and **Focus Discord** buttons.
- **Optional (Avatars & Speaking Indicators):**
  1. Open `https://streamkit.discord.com/overlay` → choose **Voice Widget** and copy the generated URL.
  2. Click **`⚙`** in the top-right of the HUD, paste the URL, and save.

#### Calendar & Agenda

- **Create local events directly:** Tap **`+`** in the calendar header to add events with date, time, color, and location, or tap an entry to edit/check off.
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
   - Alternativ zeigt `Start-DeskHUD.bat` das Status-Fenster; zum Neustarten gibt es **`Restart-DeskHUD.bat`** und zum sauberen Beenden **`Stop-DeskHUD.bat`** (bzw. **⚙ → Server beenden** direkt im HUD).
3. **Optional — Sprache, Zweitmonitor, Tablet oder Handy:**
   - Die Oberfläche unterstützt **Deutsch & Englisch** (umschaltbar oben rechts unter **`⚙` → Sprache** bzw. im Editor oben rechts).
   - Im Browser unter `http://127.0.0.1:18765` öffnen (Vollbild über **`⛶`** oben rechts).
   - Für Tablet/Handy im gleichen WLAN oben rechts auf **`⚙`** → **LAN-/Tablet-Zugriff** aktivieren → **Save Settings** klicken (Server startet automatisch neu) → **QR-Code** scannen.
   - *(Optional)* **`Install-Startup.bat`** doppelklicken (oder `Install-Startup.ps1` ausführen), um den Windows-Autostart einzurichten oder zu entfernen.

### Nutzung

#### TSW Companion

- **Einmalige Vorbereitung in Train Sim World:**
  1. In Steam Rechtsklick auf *Train Sim World* → **Eigenschaften** → **Allgemein** → **Startoptionen**.
  2. Dort `-HTTPAPI` eintragen und das Spiel starten.
  3. Sobald du im Führerstand sitzt, verbindet sich die Anzeige automatisch.
- **Die Tasten unten im Fahrplan (Softkeys `1`–`0`):**
  - `1` **Auto / Manuell** — automatisches Mitscrollen an-/ausschalten
  - `2` **Tacho AN / AUS** — Tacho ein-/ausblenden (bei aktiver Strecke/Streckenvorschau: Wechsel zwischen Karte und Tacho)
  - `3` **Filter** — zwischen *Alle*, *Aspekte*, *Kompakt* und *Halte* umschalten
  - `4` **Tag / Nacht** — zwischen hellem und dunklem Design wechseln
  - `5` **FIS** — eigene Zugansagen öffnen (leuchtet grün beim Abspielen, cyan bei Auto-FIS)
  - `6` **Hin / Rück** — Fahrtrichtung wechseln
  - `7` **Strecke** — Strecke manuell wählen oder Demo starten
  - `8` **ZDE** — Zugdaten-Rechner (`BRA`, `BRH`, `ZL`, `VMZ`)
  - `9` **Menü** — weitere Einstellungen (inkl. **Auto-Sifa** unter Taste `2`, **Swap Tacho / eBuLa (`⇄`)** und **Warnsounds (`♪`)**)
  - `0` **Schließen** — zurück zur normalen HUD-Ansicht
- **Eigene Zugansagen (FIS, optional):**
  - **Auto-FIS ist standardmäßig deaktiviert** und eingebaute Gongs sind im Export nicht enthalten.
  - Unten auf **`5` (`FIS`)** tippen → **Ordner öffnen** → Stationsansagen in den Unterordner `stations\` eines Pakets (z. B. `_default\stations\`) und optional einen eigenen Gong (`gong.mp3`/`gong.wav`) unter `phrases\` ablegen → **Neu scannen** und bei Bedarf **Auto-FIS** einschalten.
  - Der Ton läuft direkt über deinen Windows-PC (funktioniert auch bei Steuerung per Tablet).
- **Streckenimport & Auto-PAK-Scanner (kein manueller Import nötig):**
  - Vorgefertigte Strecken laden automatisch per GPS. Für alle weiteren installierten DLCs liest **Auto-PAK** beim TSW-Start automatisch deine lokalen `.pak`-Dateien (Steam / Epic / Xbox) und erzeugt Buchfahrpläne & Korridore in `apps/tsw-ebula/pak-routes/` und `segments/`.
  - Bei einem eigenen Installationspfad einfach einmalig unter **Einstellungen (⚙) → PAK-Speicherort** (oder im **Editor** über **📁 PAK-Ordner**) hinterlegen bzw. über das eBuLa-Menü (**API → Pak-Scan**) direkt anstoßen.
- **Optionale Warnsounds (Web Audio, standardmäßig AUS):**
  - Einschaltbar über **Einstellungen (⚙)** oder das eBuLa-Menü (**`♪`**) mit separaten Schaltern & Lautstärkeregler für **Vmax-Überschreitung**, **Nächstes Signal (Halt/Warn)**, **Türen (Auf/Zu)**, **Zugsicherung (`PZB` / `LZB` / manuelle `Sifa`)** und **Geschwindigkeitsabfall (Lf 6)**.

#### Media & YouTube

- Erkennt laufende Musik und Videos (z. B. Spotify, YouTube im Browser, Apple Music, VLC) **automatisch ohne Einrichtung**.
- **Steuerung:** Play/Pause, nächster/vorheriger Titel und direktes Tippen/Ziehen in der Fortschrittsleiste.
- **Lautstärke:** Eigene Regler für Windows-Gesamtlautstärke und die aktive App; Antippen des Lautsprecher-Symbols schaltet stumm.
- **YouTube-Videomodus:** Läuft im Browser ein YouTube-Video, wechselt die Video-Taste direkt in die große Video-Ansicht.

#### Discord Voice HUD

- **Sofort einsatzbereit:** Zeigt Mikrofon- und Discord-Pegel live an, bietet einen eigenen Discord-Lautstärkeregler sowie Tasten für **Mikro stumm**, **Taub (Deafen)** und **Discord öffnen**.
- **Optional (Avatare & Sprechanzeige):**
  1. `https://streamkit.discord.com/overlay` öffnen → **Voice Widget** wählen und die erzeugte URL kopieren.
  2. Im HUD oben rechts auf **`⚙`** klicken, URL einfügen und speichern.

#### Kalender & Agenda

- **Eigene Termine direkt anlegen:** Über **`+`** im Kalender-Kopf neue Termine mit Datum, Uhrzeit, Farbe und Ort speichern oder per Tipp bearbeiten/abhaken.
- **Tagesfilter & Countdown:** Oben läuft der Live-Countdown bis zum nächsten Termin; Antippen eines Tags im Mini-Monat filtert die Agenda (erneutes Tippen oder **`Heute`** zeigt wieder die Übersicht).
- **Optional — iCal (`.ics`)-Abos einbinden:** In **`⚙` → Kalender** unter **iCal-Abos** eine beliebige `.ics`-URL (z. B. Google Kalender, Outlook, iCloud oder Feiertage) hinzufügen und mit **`↻`** aktualisieren.

### Hilfe bei Problemen

- **Windows-Warnung beim Start („Der Computer wurde durch Windows geschützt“):** Auf **Weitere Informationen** → **Trotzdem ausführen** klicken.
- **HUD reagiert nicht oder zeigt veraltete Daten:** Einmal **`Restart-DeskHUD.bat`** ausführen.
- **Tablet/Handy findet das HUD nicht:** Prüfen, ob beide Geräte im selben WLAN sind, in **`⚙`** den **LAN-/Tablet-Zugriff** aktivieren, **Save Settings** klicken und die Windows-Firewall-Abfrage einmalig bestätigen.