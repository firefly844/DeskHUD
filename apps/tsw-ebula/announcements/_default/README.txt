TSW Companion — FIS-Ansagepakete (Fahrgastinformationssystem)
=================================================================

In diesem Ordner liegen Ihre lokalen Audio-Pakete für Stations- und
Sonderansagen. Unterstützte Audioformate: .mp3, .wav, .m4a, .flac, .wma, .ogg

1. Ordnerstruktur
-----------------
- _default/
    Globales Fallback-Paket. Gongs und Standard-Phrasen aus _default/
    werden automatisch verwendet, wenn ein Strecken-Paket sie nicht selbst
    mitbringt.

- <paketname>/   (z. B. "muenchen-augsburg", "sbahn-rheinmain", "re-franken")
    Eigenes Ansagepaket für eine Strecke, ein DLC oder ein Fahrzeug/Netz.
    Jeder Unterordner wird beim Scan automatisch als Paket erkannt.

Innerhalb eines Paketordners:
- stations/   -> Stationsansagen (z. B. "muenchen_hbf.mp3", "augsburg_hbf_full.mp3")
- phrases/    -> Gongs & Textbausteine (z. B. "gong.mp3", "naechster_halt.mp3")
- pack.json   -> Optionale Paket-Konfiguration (DLC-Zuordnung, Zuordnungen)

2. Dateinamen für Stationen (stations/)
---------------------------------------
Dateinamen werden automatisch normalisiert:
- Umlaute: ä -> ae, ö -> oe, ü -> ue, ß -> ss
- Zusätze in Klammern wie (tief) oder (Main) werden ignoriert bzw. mitabgedeckt
- "Hauptbahnhof" <-> "Hbf" sowie "Bahnhof" <-> "Bf" werden angeglichen
- Sonderzeichen/Leerzeichen/Unterstriche werden ignoriert

Beispiele:
- "München Hbf"            -> muenchen_hbf.mp3  (oder muenchen_hauptbahnhof.wav)
- "Frankfurt (Main) Hbf"   -> frankfurt_hbf.mp3 (oder frankfurt_main_hbf.mp3)
- "Köln-Ehrenfeld"         -> koeln_ehrenfeld.mp3

Vollansagen (_full / -full):
- Endet der Dateiname (vor der Endung) auf "_full" oder "-full"
  (z. B. "muenchen_hbf_full.mp3"), wird die Datei als komplette Ansage
  abgespielt: [Gong] -> [Stationsdatei] (ohne extra "Nächster Halt" /
  "Ausstieg links/rechts" / "Endhalt").
- Normale Stationsdateien spielen im Baukasten-Modus:
  [Gong] -> [Nächster Halt] -> [Station] -> [Ausstieg links/rechts] -> [Endhalt (nur am echten Endbahnhof)]

3. Standard-Phrasen (phrases/)
------------------------------
Folgende Phrasen-Schlüssel werden automatisch anhand des Dateinamens erkannt
(deutsche und englische Bezeichnungen):

- gong             : gong.mp3, chime.wav, gong_db.mp3, gong_regio.mp3, gong_sbahn.mp3, gong_ice.mp3
- naechster_halt   : naechster_halt.mp3, next_stop.mp3, next_station.wav
- ausstieg_links   : ausstieg_links.mp3, exit_left.mp3, exit_on_left.wav
- ausstieg_rechts  : ausstieg_rechts.mp3, exit_right.mp3, exit_on_right.wav
- endhalt          : endhalt.mp3, endstation.mp3, final_stop.mp3, terminus.wav
- begruessung      : begruessung.mp3, willkommen.mp3, welcome.mp3
- verspaetung      : verspaetung.mp3, delay.mp3
- signalhalt       : signalhalt.mp3, signal_stop.mp3, betriebshalt.mp3
- zurueckbleiben   : zurueckbleiben.mp3, stand_clear.mp3, doors_closing.mp3

Weitere Audio-Dateien in phrases/ stehen ebenfalls als manuelle Sonderansagen
zur Verfügung.

4. Optionale pack.json
----------------------
Felder in pack.json (UTF-8 ohne BOM):
- id          : Eindeutige Paket-ID
- name        : Anzeigename in der Oberfläche
- dlcIds      : Liste von TSW-DLC-IDs für automatische Auswahl (z. B. ["HMA"])
- routeIds    : Liste von Routen-IDs für automatische Auswahl
- defaultGong : Standard-Gong-Variante dieses Pakets
- stationMap  : Manuelle Zuordnung { "Stationsname": { "file": "stations/...", "mode": "modular"|"full" } }
- phrases     : Manuelle Zuordnung { "gong": "phrases/gong.mp3", ... }
- trueTermini : Bahnhöfe, die immer als echter Endbahnhof gelten
- notTermini  : Bahnhöfe, die nie als Endbahnhof angesagt werden
