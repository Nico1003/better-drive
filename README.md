<h1 align="center">Better Drive</h1>

<p align="center"><b>Sound Drive · M Kombi · Maps im Vollbild</b></p>

<p align="center">
  <b>Für BMW mit iDrive 7 (MGU): echter Motorsound aus den eigenen Lautsprechern, ein Kombi im Stil der M-Modelle und
  die Navigation vom Handy scharf im Vollbild hinter den Instrumenten.</b><br>
  Entwickelt und im Alltag gefahren in einem BMW 220d (G42). Installierbar über den MGU Store.
</p>

<p align="center">
  <img alt="iDrive 7" src="https://img.shields.io/badge/BMW-iDrive%207%20MGU-e4002b?style=for-the-badge">
  <img alt="MGU Store" src="https://img.shields.io/badge/Installation-MGU%20Store-1c6dd0?style=for-the-badge">
  <img alt="Lizenz MIT" src="https://img.shields.io/badge/Lizenz-MIT-8957e5?style=for-the-badge">
</p>

<table>
  <tr>
    <td width="33%" align="center">
      <a href="#sound-drive"><img src="docs/screens/sound_drive.png" alt="Sound Drive: Tempo, Status des Tonwegs, Profilwahl und Lautstärke"></a><br>
      <b><a href="#sound-drive">Sound Drive</a></b><br>
      <sub>Motorsound live aus Drehzahl, Last und Tempo – acht Motoren, über die Fahrzeuglautsprecher</sub>
    </td>
    <td width="33%" align="center">
      <a href="#m-kombi"><img src="docs/screens/m_cluster_shift.png" alt="M Kombi: Tacho und Drehzahl im M-Stil mit Schaltanzeige"></a><br>
      <b><a href="#m-kombi">M Kombi</a></b><br>
      <sub>Tacho und Drehzahlmesser im M-Design direkt im Kombi, mit Schaltanzeige</sub>
    </td>
    <td width="33%" align="center">
      <a href="#maps-im-vollbild"><img src="docs/screens/m_cluster_map.png" alt="Maps im Vollbild: Karte vom Handy im Fenster hinter Tacho und Drehzahlmesser"></a><br>
      <b><a href="#maps-im-vollbild">Maps im Vollbild</a></b><br>
      <sub>Waze, Google Maps oder Apple Maps vom Handy in 1632 × 720 hinter den Instrumenten</sub>
    </td>
  </tr>
</table>

> **Hinweis.** Inoffizielles Hobbyprojekt, nicht von der BMW AG unterstützt oder mit ihr verbunden.
> Änderungen am eigenen Head Unit erfolgen auf eigenes Risiko. Lautstärke vernünftig wählen, damit
> Warn- und Umgebungsgeräusche hörbar bleiben.

**Inhalt:** [Sound Drive](#sound-drive) · [M Kombi](#m-kombi) · [Maps im Vollbild](#maps-im-vollbild) ·
[Installation](#installation) ·
[Versionen](#versionen) · [Fahrstil-Coach](#außerdem-fahrstil-coach) · [Für Entwickler](#für-entwickler) ·
[Danksagung](#danksagung)

---

## Sound Drive

Sound Drive erzeugt live einen Motorsound und spielt ihn über die Fahrzeuglautsprecher ab – ähnlich wie BMWs eigenes
„Active Sound Design“, aber mit wählbarem Charakter. Grundlage sind die echten Fahrzeugdaten: Drehzahl, Motormoment
(Last) und Geschwindigkeit. Gibst du Gas, wird der Sound voller; beim Gleiten bleibt er dezent im Hintergrund, im Schub
blubbert er leise aus.

- **Klingt wie im Innenraum, nicht wie ein Synthesizer.** Jeder Zylinder erzeugt pro Zündung einen Abgas-Druckimpuls
  (echte Zündfolge), der durch eine nachgebildete Auspuffanlage läuft: Krümmer, Hauptrohr, Schalldämpfer. Dazu kommt
  Körperschall über Motorlager und Karosserie, und die Karosserie dämpft die Höhen.
- **Laut, wo ein Motor laut ist.** Eine Pegelkarte gibt die Lautstärke aus Drehzahl, Last und Schub vor: Leerlauf und
  Rollen leise, Teillast zurückhaltend, Vollgas oben deutlich lauter, Schub leiser als Last.
- **Mischt sich in die CarPlay-Musik.** Läuft Musik über CarPlay oder Android Auto, kommt der Motorsound direkt in die
  Musik: nichts wird abgesenkt, nichts pausiert, der Lautstärkeknopf gehört der Musik.
- **Folgt dem Fahrmodus:** Eco Pro dezent und dumpfer, Comfort normal, Sport lauter und offener, Sport+ noch etwas mehr.
- **Lauter bei hohem Tempo** (ab 50 km/h, bei 130 km/h +2, +4 oder +6 dB) gegen Wind- und Abrollgeräusche.
- **Startsound** beim Motorstart, passend zum Profil (abschaltbar).
- **Startet von selbst** mit dem Auto und läuft im Hintergrund; die App muss nicht geöffnet werden.
- **Keine schrillen Töne, keine Knackser, kein Rauschen** – Prüfwerkzeuge im Repository messen das automatisch.

### Die Profile

| Profil | Charakter |
|---|---|
| **Power Four** (Standard) | Kräftiger Vierzylinder, auf das schmale Drehzahlband eines Diesels abgestimmt: oben satt statt dünn. |
| **Supra** | Reihensechser im Supra-Stil: seidig und rauchig, dreht frei hoch. |
| **Flat Four** | Vierzylinder-Boxer: Ungleich lange Krümmer je Seite geben das bekannte Grummeln. |
| **Flat Six** | Sechszylinder-Boxer: kehlig und sonor, dreht frei hoch. |
| **Rally Five** | Fünfzylinder: Die ungerade Zündfolge gibt das typische Trällern, rau und kehlig. |
| **Muscle V8** | Cross-Plane-V8 mit dem typischen ungleichmäßigen Blubbern. |
| **Track V10** | Voller, dichter Zehnzylinder. |
| **Grand V12** | Seidig und mächtig, singt oben heraus. |

**Hörproben** (so, wie sie im Auto ankommen: 24 kHz mono; Leerlauf, Vollgas bis 4800 U/min, Schub, Konstantfahrt,
Teillast):
[Power Four](docs/audio/sounddrive_power_four.wav) ·
[Supra](docs/audio/sounddrive_supra.wav) ·
[Flat Four](docs/audio/sounddrive_flat_four.wav) ·
[Flat Six](docs/audio/sounddrive_flat_six.wav) ·
[Rally Five](docs/audio/sounddrive_turbo5.wav) ·
[Grand V12](docs/audio/sounddrive_v12.wav)

<details>
<summary><b>Bedienung und Einstellungen</b></summary>

- Profil und Lautstärke per Antippen wählen (den Lautstärke-Regler auch antippen oder ziehen) – große Knöpfe, zwei je
  Reihe, gut während der Fahrt zu treffen; der iDrive-Knopf und die Lautstärkeregelung des Autos bleiben unangetastet
- Lautstärke 0–100 % (100 % ist so laut wie früher 150 %: leise Passagen deutlich lauter, Spitzen begrenzt),
  **Ausprägung** (wie stark der Sound mit der Last aufmacht), Sport-Boost, stumm im Stand
- **Sound folgt dem Fahrmodus** (abschaltbar); **Schmale Ansicht** lässt Platz für das Seitenfenster der geteilten Ansicht
- **Lautstärkeknopf:** Mit CarPlay-Musik gehört der Knopf der Musik. Ohne solche Musik (Pause, Radio, Bluetooth) nimmt
  die App den Overlay-Weg; den behandelt das Auto wie eine Durchsage, senkt die Musik ab und gibt ihm den Knopf. Darum
  tritt der Motorsound dort beim Drehen kurz zur Seite (abschaltbar) und kommt 2–4 Sekunden nach dem letzten Drehen
  zurück. **Motorsound bei Radio, Bluetooth und USB** ausgeschaltet: dort bleibt er still, Radio und Knopf verhalten sich
  wie ohne die App
- **Motorsound unabhängig vom Lautstärkeknopf** (Standard: Normal): Die App liest die Lautstärke des Autos mit und
  regelt gegenläufig – der Motorsound bleibt beim Drehen gleich laut
- **Lautstärke abgleichen:** im Stand mit Musik einschalten, dann bei verschiedenen Auto-Lautstärken mit **+** und
  **−** nachstellen, bis der Motor gleich laut klingt; der Abgleich bleibt gespeichert
- **Bei Telefon/Ansagen leiser:** Telefonate, Sprachassistent, Parkpiepser und Warngongs senken den Motorsound um
  etwa 12 dB ab; Navigationsansagen bewusst nicht
- **Klang anpassen:** Bass (Dröhnen) ±6 dB und Auspuff-Bellen 50–150 % – für jedes Profil
- **Motor anpassen:** Leerlauf- und Abregeldrehzahl sowie maximales Drehmoment des eigenen Motors
- **Testsound:** 9 Sekunden Leerlauf → Vollgas → Schub, auch im Stand
- **BMW-Lautstärkeanzeige:** Beim Drehen wird genau die Stelle von BMWs Lautstärkebalken für 1,8 Sekunden durchsichtig
- **Audio-Diagnose** in klaren Worten: Gesamturteil und sechs Karten (Audio-Dienst, Daten vom Auto, Tonweg, Ton,
  Lautstärke, Start) mit Ampel und Tipp; **Technische Details** zeigt Verbindungen, Quellen, Kanäle und Ringpuffer
- **QR log** in den Einstellungen: das Log als QR-Codes zum Abfotografieren (für ein Issue ohne SSH)

</details>

<details>
<summary><b>So kommt der Ton in die Lautsprecher</b></summary>

Store-Apps haben keine Audio-Schnittstelle. Deshalb erzeugt das Tool **Sound Drive Audio** (ein kleiner Dienst auf dem
Head Unit) den Sound. Der **Tonweg** ist unter „Experten“ wählbar, Standard ist **Automatisch**:

- **In der Musik:** Solange CarPlay oder Android Auto Musik spielt, addiert der Dienst den Motorsound auf die Musik im
  gemeinsamen Speicher (SmartX-Ringpuffer), kurz bevor das Auto sie abholt. Er öffnet keinen Kanal und braucht keine
  Verbindung. Der Aufbau des Puffers wird vorher streng geprüft; passt etwas nicht, bleibt der Speicher unangetastet.
- **Overlay-Mix:** sonst. Der Motorsound liegt als eigener Kanal über der Musik, die weiterläuft, aber abgesenkt wird.
  Ton aus dem Head Unit spielt der Verstärker nur mit angemeldeter Verbindung – darum senkt das Auto Radio, Bluetooth und
  USB ab, solange der Motorsound läuft.

Die Verbindung im Audiomanager braucht im Auto rund 6 Sekunden, bis sie hörbar ist. Darum baut Sound Drive sie schon
auf, wenn das Auto aufwacht, und hält sie, solange der Motor läuft – so kommt der Ton beim Anlassen sofort. Der Player
läuft mit Echtzeit-Priorität, damit es auf einem ausgelasteten Head Unit nicht knistert. Der Overlay-Kanal ist mono.

</details>

---

## M Kombi

<p align="center">
  <img src="docs/screens/m_cluster_drive.png" alt="M Kombi in Fahrt: Tacho und Drehzahl im Stil der M-Modelle" width="100%">
</p>

M Kombi legt Tacho und Drehzahlmesser im Stil der M-Modelle direkt ins Kombi – genau über BMWs eigene Bögen
eingepasst und im Layout dem G42-Kombi mit M-Skala nachgemessen. Alles andere bleibt durchsichtig: Digitaltempo, Gang,
Tank, Öl, Reichweite, Uhrzeit und Check-Control zeigt BMW selbst.

- **M-Instrumente:** sechseckiger Tachobogen bis 330 km/h, Drehzahlbogen mit gelb/rotem Bereich, der sich dem Motor
  anpasst (Diesel erkannt: bis 6, rot ab 5000 U/min; Benziner: bis 8, rot ab 7000; einstellbar), Emblem oben in der Mitte
- **Schaltanzeige** wie in den M-Modellen: unter dem Emblem füllen sich je Seite fünf Felder von außen (orange bis rot),
  am Schaltpunkt blinken alle rot
- **Kommt im richtigen Fahrmodus:** standardmäßig in Sport Individual (einstellbar: alle Sport-Modi, eigene Auswahl,
  immer; jeder Modus lässt sich anlernen), mit weichem Überblenden und Startanimation
- **Flüssige Zeiger:** Die App rechnet sie zwischen den Meldungen des Autos weich weiter
- **Karte vom Handy im Kombi:** siehe [Maps im Vollbild](#maps-im-vollbild)
- **Zusatzanzeigen wie bei Cockpit+:** Digitaltempo an BMWs Stelle und eine Infokarte mit Musik und Albumcover,
  Reichweite und Verbrauch, Öl und Wasser oder Reifendruck; die BC-Taste am Blinkerhebel blättert
- **Sicher:** BMWs Kontrollleuchten und die Mitte mit Check-Control bleiben immer frei; bei einer Warnung tritt die App
  auf Wunsch ganz zurück

<table>
  <tr>
    <td width="50%"><img src="docs/screens/m_cluster_diesel.png" alt="M Kombi im Diesel: Skala bis 6, rot ab 5"></td>
    <td width="50%"><img src="docs/screens/m_cluster_cid.png" alt="M Kombi: Bildschirm im Head Unit mit Fahrmodi und Einstellungen"></td>
  </tr>
  <tr>
    <td align="center"><sub>Diesel-Skala: bis 6, rot ab 5000 U/min</sub></td>
    <td align="center"><sub>Bildschirm im Head Unit: Status, Fahrmodi, Einstellungen</sub></td>
  </tr>
</table>

<sub>Bilder aus der PC-Vorschau (`node kit/tools/m_cluster_preview.js`). Schwarz ist hier nur der Hintergrund: im Kombi
ist alles außerhalb der Instrumente durchsichtig.</sub>

Braucht das Store-Werkzeug **Cluster-Renderer**, nur iDrive 7. **Im Auto erst teilweise getestet** – Details, Grenzen
und was offen ist: [docs/m_cluster.md](docs/m_cluster.md).

---

## Maps im Vollbild

<p align="center">
  <img src="docs/screens/m_cluster_map.png" alt="Maps im Vollbild: Karte im Fenster zwischen und in den Instrumenten" width="100%">
</p>

Die Karte vom **Handy** – CarPlay mit Waze, Google Maps oder Apple Maps, oder Android Auto mit Google Maps – liegt groß
und scharf hinter Tacho und Drehzahlmesser der M Kombi. Dafür baut dieses Repository eigene Fassungen der beiden
Store-Werkzeuge von Robert Nisipeanu: **Maps on cluster (M Kombi)** und **Cluster-Renderer (M Kombi)**.

- **Vollbild in 1632 × 720:** Das Handy zeichnet die Karte gleich in der Größe, in der sie im Kombi steht, 1:1 scharf.
  Mit den normalen Werkzeugen sind es 1088 × 480, hochgezogen und weicher.
- **Genau im Kartenfenster:** Die App schickt dem Renderer eine Maske mit; die Karte liegt nur innen in beiden
  Instrumenten und in der Mitte dazwischen – oben und unten gerade, an den Seiten rund, ringsum weich auslaufend. Ziffern,
  Skalen und BMWs Verkehrszeichen bleiben frei.
- **Hinweise am richtigen Platz:** Das Handy legt Abbiegehinweis, Ankunft und Tempo in den sicheren Bereich in der Mitte
  zwischen den Instrumenten.
- **Sauber darunter:** eine schwarze Unterlage, damit BMWs eigene Anzeige und Navigation nicht durchscheinen; liefert
  das Handy 20 s kein Bild, kommt BMWs Mitte zurück.
- **Wann:** nur in der M-Anzeige (Standard), überall (auch in BMWs Anzeige) oder aus. Bei einer neuen
  Check-Control-Meldung ist die Karte 20 s weg und die Mitte frei.
- **Mit Zusatzanzeigen** wie bei Cockpit+: Digitaltempo und Infokarte mit Musik und Albumcover über der Karte.

<sub>Bild aus der PC-Vorschau mit einer nachgestellten Karte (`m_cluster_preview.js --webgl --map`); im Auto kommt
das echte Bild vom Handy.</sub>

Braucht die M Kombi, beide Werkzeuge aus dieser Quelle und die App **Maps on cluster** aus dem offiziellen Store, nur
iDrive 7. Details: [docs/m_cluster.md](docs/m_cluster.md#waze-karte-im-vollbild-seit-150).

---

## Installation

Voraussetzung ist ein iDrive 7 (MGU) mit Root-Zugang und installiertem
[MGU Store](https://github.com/robertnisipeanu/mgu-store).

1. Im MGU Store dieses Repository als Quelle hinzufügen: `Nico1003/better-drive` (bis 14.12.2026 hieß es
   `Nico1003/sound-drive`; GitHub leitet den alten Namen weiter)
2. **Sound Drive:** installieren, das Tool **Sound Drive Audio** kommt als Abhängigkeit automatisch mit. App öffnen,
   **Testsound** drücken – fertig.
3. **M Kombi:** installieren, dazu aus dieser Quelle das Werkzeug **Cluster-Renderer (M Kombi)**.
4. **Maps im Vollbild:** zusätzlich das Werkzeug **Maps on cluster (M Kombi)** aus dieser Quelle und die App **Maps on
   cluster** aus dem offiziellen Store (dort **Patch**, Head Unit neu starten). Wer Cockpit+ hatte: erst dessen App und Werkzeuge deinstallieren, Schritt für
   Schritt in [docs/m_cluster.md](docs/m_cluster.md#eigene-werkzeuge-seit-160).

Updates kommen über den Store. Klappt bei Sound Drive etwas nicht: In der Statuszeile sollte „In der CarPlay-Musik“
oder „Overlay-Mix: verbunden“ stehen. Wenn nicht, **Audio-Diagnose** öffnen, ein Foto machen und gern ein
[Issue](https://github.com/Nico1003/better-drive/issues) mit dem Foto anlegen (bei M Kombi mit einem Foto des QR-Logs).

## Versionen

| Komponente | Version |
|---|---|
| Sound Drive (App) | 1.2.3 |
| Sound Drive Audio (Tool) | 1.2.3 |
| M Kombi (App) | 1.9.10 |
| Cluster-Renderer (M Kombi) | 0.9.1014 |
| Maps on cluster (M Kombi) | 0.17.1002 |
| Fahrstil-Coach (App) | 1.0.3 |

**Sound Drive 1.2.3:** kürzere Beschreibung im Store (App und Tool), sonst wie 1.2.2.

**Sound Drive 1.2.2:** Zurück auf den Stand von 1.1.3, nur die Pegelkarte aus 1.2.0 bleibt (Leerlauf leise, Teillast
zurückhaltend, Vollgas oben, Schub leiser). Ausgebaut sind wieder Begrenzer mit Vorschau, Boxenschutz, Klapperfrequenz,
Resonanz-Suche, Motorordnungen, Rauigkeit und Schalteffekt; der Lautstärkeknopf gleicht wieder wie bis 1.1.3 im Player
aus. Am PC gemessen ist Power Four bei Vollgas so laut wie 1.1.3, bei Teillast 2–3 dB leiser. Im Auto noch nicht geprüft.

**Kombi-Werkzeuge 0.9.1014 / 0.17.1002** (Original `a4bb63c`): die Karte im Kombi soll seltener verschwinden.
Der Renderer bremst das Hochladen selbst, wenn das Kombi nicht mitkommt, und merkt sich das für spätere Fahrten;
verliert die CarPlay-Karte ihr Bild, holt das Head Unit beim Handy ein neues, ohne das iPhone neu zu verbinden. Führt
BMWs eigene Navigation eine Route, ist die Karte im Kombi so lange aus. Mit der App Maps on cluster 0.8.0 aus Roberts
Store dazu Kartenfarben für CarPlay und die gleiche Ansicht von Apple Karten auf beiden Bildschirmen. Unser Patch
(1632 × 720, Maske) greift unverändert. Noch über die Action „Kombi-Werkzeuge bauen“ zu bauen; im Auto noch nicht
geprüft.

**Kombi-Werkzeuge 0.9.1007 / 0.16.1006** (Original `2cafdd6`): weniger Datenverkehr für die Karte im Kombi. Der
Renderer schreibt nur noch, was sich geändert hat, und Maps on cluster überspringt veraltete Bilder vom Handy; das
entlastet das WLAN, das sich die Karte mit der Musik teilt. Dazu bleibt BMWs Abbiegebox nach einer Gurtwarnung wieder
verborgen. Gebaut über die Action „Kombi-Werkzeuge bauen“. Im Auto noch nicht geprüft.

**Kombi-Werkzeuge 0.9.1004 / 0.16.1003** (Cluster-Renderer / Maps on cluster der M Kombi, Original `b2472d1`):
gegen stockende CarPlay-Musik schickt das Handy die Karte fürs Kombi nur noch mit höchstens 30 statt 60 Bildern je
Sekunde (die Karte teilt sich das WLAN mit dem Ton; bei unserer größeren Karte zählt das doppelt; Maps on cluster 0.16.2,
wirkt nach dem nächsten Start von CarPlay). Seit 0.16.1001: die Karte bleibt nach einem Neustart des Head Units nicht mehr schwarz, und Maps on cluster nimmt den Abbiegehinweis
über der Karte jetzt direkt aus der Zielführung des Handys (CarPlay, Android Auto). Den Hinweis zeigt es nur in BMWs
eigenem Kartenplatz, nicht in der M-Anzeige. Gebaut über die Action „Kombi-Werkzeuge bauen“. Im Auto noch nicht
geprüft.

**M Kombi 1.9.10:** Führt BMWs eigene Navigation eine Route, ist BMWs Karte mit der Route jetzt gleich im Kombi zu
sehen. Maps on cluster (ab 0.17) schaltet die Waze-Karte dann ab und meldet das; bis 1.9.9 wartete die App 20 s auf ein
Bild, so lange blieb das Kartenfenster schwarz. Ist die Route vorbei, kommt die Waze-Karte mit ihrem nächsten Bild
zurück. Im Auto noch nicht geprüft.

**M Kombi 1.9.9:** Das Auto über dem Digitaltempo steht beim Folgen jetzt genau am Ende der grünen Streifen. Dein
QR-Log vom 18.12. zeigte, dass der BMW auf Stufe 3 bei 110 km/h mit rund 60 m folgt; die App hatte etwas mehr
angenommen, das Auto stand darum knapp davor. Stufe 3 passt jetzt zu beiden Fahrten (Stadt und Autobahn), die Stufen 1,
2 und 4 sind weiter geschätzt. Dass der Abstand auch über 50 m genau weitergemessen wird, hat das Log bestätigt. Das
Ohne Auto davor ist auch der dunkle Schatten über den Streifen weg. Das Protokoll des Tempomaten zählt jetzt je Fahrt, nicht mehr je Start der App, und nach jedem Anruf steht darin, ob BMW einen
Namen oder eine Nummer geliefert hat (nie der Name selbst). Im Auto noch nicht geprüft.

**M Kombi 1.9.8:** Die Karte endet in BMWs Anzeige oben jetzt wirklich gerade. Auf den Fotos aus dem Auto war zu sehen,
warum die Kante trotz 1.9.7 fleckig aussah: BMWs graue Seitenflächen enden genau dort, wo die Karte noch halb
durchsichtig war, und ihre Kante schien durch. Die Karte blendet oben jetzt kürzer ein und läuft gerade bis an diese
Flächen; BMWs Ziffern bleiben frei. Die M-Anzeige bleibt, wie sie war. Die Anrufkarte nimmt Name und Nummer jetzt aus
BMWs Telefonschnittstelle, die das QR-Log gezeigt hat; im Protokoll steht nur, dass es sie gibt, nie wer anruft. Beim
Abstandstempomaten erscheint das Auto über dem Digitaltempo jetzt nur, wenn wirklich eins vor dir erkannt ist, und es
steht nach seinem Abstand näher oder weiter weg: im eingestellten Abstand genau am Ende der grünen Streifen. Ohne Auto
bleiben nur die Streifen. Die Abstände der Stufen 1, 2 und 4 sind geschätzt. Die Suche im Katalog läuft nicht mehr, das
QR-Log hat wieder Platz für das Wichtige. Im Auto noch nicht geprüft.

**M Kombi 1.9.7:** Wir lernen, wann ein Fahrzeug davor ist. BMW zeigt beim Abstandstempomaten ein Auto vor dem eigenen,
sobald er jemanden erfasst hat. Das Signal, das wir dafür lesen, stand bisher in jedem Log auf „keine Anzeige“. Die App
liest jetzt auch BMWs Schnittstelle für das Fahrzeug davor (Abstand, Art, Messung) und schreibt ihre Werte kurz ins
Protokoll (Zeilen „vorne: …“); die Anzeige ändert sich damit noch nicht. Die Suche im Katalog läuft einmal neu und
nennt zuerst, was dafür zählt (Zeilen „vorne-suche: …“): die möglichen Werte, die Felder mit ihren Typen und welche
Felder BMWs Symbol „ACC mit Fahrzeug davor“ tragen. Auch die Bilder der Startanimation rechnet die App jetzt
nebenbei in kurzen Zeitscheiben statt in einem Stück, Pixel für Pixel gleich. Oben in der Mitte sah die Karte
abgeschnitten aus: In BMWs Anzeige mit der Karte läuft ihre Oberkante zwischen den Ringen jetzt als gerade Linie statt
als flache Kuppel. Die M-Anzeige und das Emblem bleiben, wie sie waren. Neu ist eine Anrufkarte: Ruft jemand an, zeigt
die Infokarte für das ganze Gespräch einen grünen Knopf mit Hörer (beim Klingeln mit einem Ring), den Namen oder die
Nummer, falls das Auto sie meldet, den Zustand und die Dauer, und nach dem Auflegen kurz „Anruf beendet“. Wie das Auto
den Anruf genau meldet, schreibt die App ins Protokoll (Zeilen „telefon: …“ und „telefon-suche: …“). Im Auto noch
nicht geprüft.

**M Kombi 1.9.6:** Solldruck und keine Hänger mehr beim Rechnen. Die Reifenkarte kennt jetzt BMWs Solldruck (im
Katalog des Autos gefunden). Mit ihm wird ein Rad schon 0,2 bar darunter orange und 20 % darunter rot, und im
Normalfall steht „Soll 2,3 / 2,5“ da. Die Einheit erkennt die App am Istdruck und schreibt sie ins Protokoll. Fehlt das
Feld, bleibt alles wie bisher. Nach einem Update rechnet die App die Bilder der Instrumente nebenbei in kurzen
Zeitscheiben, statt dafür einige Sekunden stillzustehen; Pixel für Pixel gleich. Im Auto noch nicht geprüft.

**M Kombi 1.9.5:** schneller und ohne Hänger. Nach einem Update rechnete das Auto die Bilder der Instrumente 10–12 s
lang, in denen die App stand; die Rechnung braucht jetzt am PC die Hälfte (430 → 216 ms), Pixel für Pixel gleich. Den
Katalog des Head Units (4,7 MB, nur fürs Protokoll) liest die App nur noch einmal im Stand und merkt sich das Ergebnis,
statt ihn alle 30 min neu zu lesen; im Auto stand sie dabei jedes Mal einige Sekunden, auch während der Fahrt. Die
Startanimation beginnt beim ersten Mal wieder von Anfang an (ihre Bilder sind vorab gerechnet; bisher fehlte im Auto gut
die Hälfte). Im Auto noch nicht geprüft.

**M Kombi 1.9.4:** Wunschtempo und Abstandsstriche des Tempomaten nach dem QR-Log vom 11.12.: das Auto schickt das
Wunschtempo mit vertauschten Hälften (1798 heißt 103 km/h), die App las es bisher als km/h und zeigte darum meist keine
Zahl. Die Abstandsstufe kommt als doppelter Wert, beim Drücken kurz um eins höher; die App hielt den kurzen Wert für eine
eigene Stufe. Jetzt zeigen Zahl, grüner Strich und Streifen die Werte aus dem Log. Unsicher ist noch die Richtung der
Striche (ob der kleinste Wert ein oder vier Striche sind). Das Digitaltempo ist nur noch mit Tempomat klein; ohne ihn
steht es wieder groß an BMWs Stelle wie bis 1.9.0, und beim Ein- und Ausschalten gleitet es weich hinüber. Die
Beschreibung beim Herunterladen im Auto ist kurz (290 statt 2100 Zeichen). Im Auto noch nicht geprüft.

**M Kombi 1.9.3:** auch der grüne Strich und die Zahl des Wunschtempos am Tacho gleiten beim Verstellen weich zur
neuen Stelle, statt zu springen; die Zahl zeigt dabei gleich das neue Tempo. Im Auto noch nicht geprüft.

**M Kombi 1.9.2:** beim Umschalten des Abstands gleiten der grüne Teppich und das Auto davor weich in die neue Stufe,
statt zu springen; der nächste Streifen schiebt sich dabei von oben herein. Im Auto noch nicht geprüft.

**M Kombi 1.9.1:** der Abstandstempomat sieht aus wie in BMWs eigener Anzeige: über dem Digitaltempo das Auto davor
von hinten (silbern, mit Rückleuchten), darunter ein grüner Teppich mit so vielen hellgrünen Streifen wie die
Abstandsstufe und eine Linie über dem Tempo; am Tacho der M-Anzeige steht wie bei BMW ein grüner Strich und daneben
das Wunschtempo in Grün, in der Schrift der Skalenziffern (eine Skalenziffer, die es verdecken würde, verschwindet dafür).
Das Digitaltempo ist dafür kleiner und tiefer gerückt, Tempomat und Tempo stehen zusammen mittig im Tacho. Die Abstandsstriche sind umgedreht und sollten jetzt beim Umschalten zu BMWs Anzeige
passen. Das QR-Log liest mehr vom Protokoll (lange Fehlermeldungen von BMWs SDK hatten es fast leer gemacht), und die
Suche nach dem Solldruck der Reifen schreibt das Wichtigste zuerst. Im Auto noch nicht geprüft.

**M Kombi 1.9.0:** Warmlauf wie bei BMW M: bei kaltem Öl beginnen der gelbe und der rote Bereich am Drehzahlmesser
früher (Diesel bis 30 °C ab 3750 statt 5000 U/min) und wandern mit dem Warmwerden in Schritten von 250 U/min nach
oben, die Schaltanzeige folgt (Einstellung „Warmlauf wie BMW M“, Ende bei „Öl gilt als kalt unter“). Neu ist auch die
Infokarte **Leistung** wie BMWs Sportanzeige: Nm und kW in BMWs Form, als geknickte Bänder mit Skala, die sich stufenlos
rot mit der Leistung füllen (aus dem Drehmoment des Motors; fest wählbar oder mit der BC-Taste). Die Infokarte rechts
ist größer und nach oben gewachsen, ein festes Rechteck für alle Karten. Der Reifendruck ist jetzt ein Bild: das Auto
von oben mit vier Rädern in Grün, Orange oder Rot und dem Druck daneben; eine Suche im Katalog des Head Units schreibt
ins QR-Log, wo BMW den Solldruck der Reifen ablegt, und welche Werte der Tempomat für „Fahrzeug davor“ kennt (alle
30 min wiederholt, damit es im QR-Log ankommt). Im Auto noch nicht geprüft.

**M Kombi 1.8.7:** der Abstandstempomat ist zu sehen. Unter dem Digitaltempo über der Karte stehen wie bei BMW das
Auto davor mit den Strichen der Abstandsstufe und das Wunschtempo, grün solange er regelt, grau unterbrochen, „LIM“
beim Begrenzer. In der M-Anzeige steht eine grüne Marke am Tacho beim Wunschtempo (Einstellung „Abstandstempomat“).
In BMWs Anzeige mit Karte beginnt die Karte seitlich wie bisher, blendet aber viel weiter zur Mitte hin ein, so dass
BMWs Zeiger von Tempo und Drehzahl durchscheinen, und das M-Emblem kann dort auch oben in der Mitte stehen (Einstellung „Emblem: Auch in BMWs Anzeige mit Karte“).
Gedeutet aus der Fahrt mit 1.8.6. Im Auto noch offen: ob das Wunschtempo in km/h kommt (im QR-Log abgeschnitten, das
Protokoll zeigt es jetzt vorn) und wie „Fahrzeug davor“ gemeldet wird. 1.8.6: die Suche hat die Schnittstelle des
Tempomaten im Kombi gefunden (FASuS mit Wunschtempo, Abstandsstufe und Fahrzeug davor); die App abonniert sie und
schreibt jede Änderung ins QR-Log. Die Aussparung unten in der Karte ist wieder weg, wie bei Cockpit+. 1.8.5: die Karte in BMWs Anzeige hat jetzt die Form von Cockpit+: innen an den Ringen entlang ohne
gerade Kante links und rechts, weich auslaufend, unten bis kurz vor die Leiste, und unten in der Mitte durchsichtig, so
dass Check-Control-Meldungen und Symbole der Assistenten zu sehen sind. Die Suche nach dem Abstandstempomaten ist
schärfer (1.8.4 fand im Auto vor allem ACCESS und ACCEPTED) und listet die Namensräume und die Schnittstellen der
Assistenz; aus ihren Namen entsteht die Anzeige des Tempomaten. 1.8.4 brachte die erste Suche (QR-Log „acc-suche“). 1.8.3: Tempo und Infokarte bleiben nach mehreren Wechseln des Fahrmodus nicht mehr leer (der Speicher
des Renderers lief voll), BMWs orange Ruhenadel neben der 0 ist abgedeckt, und mit „Karte überall“ reicht die Karte
in BMWs Anzeige wie bei Cockpit+ bis an BMWs Ringe. 1.8.2: ohne Handy keine Karte und keine Zusatzanzeigen. 1.8.1
brachte Albumcover auch aus Stücken in anderer Reihenfolge und PNG-Cover in Zeitscheiben, 1.8.0 die Schaltanzeige unter dem Emblem, ein neues Kartenfenster und die schwarze
Unterlage unter der Karte.

---

## Außerdem: Fahrstil-Coach

<p align="center">
  <img src="docs/screens/drive_coach.png" alt="Fahrstil-Coach: Live-Seite mit Wertungsring, Wasserglas, Tipp und Kategorien" width="80%">
</p>

Die dritte App im Repository bewertet jede Fahrt live und im Rückblick, ähnlich einem Fahrlehrer auf dem Beifahrersitz:
**Wertung von 0 bis 100** aus sieben Kategorien (Vorausschau, Beschleunigen, Kurven, Ruhe, Drehzahl, Motorschonung,
Leerlauf), ein **Wasserglas**, das mit den echten Längs- und Querkräften schwappt, **Live-Tipps**, **Verlauf** mit
Wochenvergleich sowie **Level und 15 Abzeichen**. Coach-Modus Eco, Ausgewogen oder Sportlich – „Auto“ folgt dem
Fahrerlebnisschalter. Läuft im Hintergrund und erkennt Fahrtbeginn und -ende selbst.

<details>
<summary>Weitere Bilder</summary>

<table>
  <tr>
    <td><img src="docs/screens/drive_coach_trip.png" alt="Fahrstil-Coach: Auswertung der Fahrt"></td>
    <td><img src="docs/screens/drive_coach_history.png" alt="Fahrstil-Coach: Verlauf"></td>
  </tr>
  <tr>
    <td align="center"><sub>Fahrt: Kategorien, Ereignisse, Kennzahlen</sub></td>
    <td align="center"><sub>Verlauf: Wertung der letzten Fahrten</sub></td>
  </tr>
</table>

</details>

---

## Für Entwickler

| Pfad | Inhalt |
|---|---|
| `apps/iconix_sounds/` | Sound Drive: `main.js`, `ui.js`, `car_route.js` (Tonweg), `audio_link.js` (zum Dienst), `vehicle_feed.js`, `diagnose.js` |
| `tools/iconix-audiod/` | Audio-Dienst: Klang (`synth.js`, `profiles.js`), Takt (`engine.js`), Ausgabe und Mischen (`alsa_play.py`) |
| `apps/m_cluster/` | M Kombi: `meas.js`/`geometry.js` (gemessene Form), `art.js`/`view.js` (Zeichnung), `fields.js` + `shader.js` (Kombi-GPU), `cluster.js` (Cluster-Renderer), `shift.js` (Schaltanzeige), `widgets.js` + `info.js` + `cover.js`/`jpeg.js`/`png.js` (Zusatzanzeigen, Albumcover), `main.js` |
| `tools/cluster-render/`, `tools/waze-on-cluster/` | Werkzeuge der M Kombi, gebaut aus dem Original mit `native/` (Lizenzen wie das Original, siehe Ordner) |
| `apps/drive_coach/` | Fahrstil-Coach: `coach.js` (Bewertung), `goals.js` (Level, Abzeichen), `main.js` |
| `kit/runtime/` | Laufzeit des Kits (Bildschirm, Signale, Einstellungen), wird in jede App gepackt |
| `kit/tools/` | `build.py` (baut die App auf dem Head Unit), Tests, Klang-Werkzeuge, Vorschau und Auto-Simulator der M Kombi |
| `mgu-repo.json` | was der MGU Store aus diesem Repository anbietet |

Alles läuft mit Node, ohne Auto:

```bash
node kit/tools/test_quick.js
```

(kurz, unter 15 s; `--full` prüft alles samt Dauertests und braucht einige Minuten). Dieselben Prüfungen laufen bei
jedem Push als GitHub-Action (`.github/workflows/app-tests.yml`).

<details>
<summary>Werkzeuge im Einzelnen</summary>

- `test_iconix_route.js`: Tonweg, Diagnose, Oberfläche und Klang (keine Höhen, keine Knackser, kaum Rauschen)
- `iconix_calibrate.js`: Pegel und Klangbild je Profil, schreibt Hörproben
  (`node kit/tools/iconix_calibrate.js --wav docs/sounds --rate 24000`)
- `iconix_popscan.js`: sucht in einer Fahrt mit Schaltvorgängen nach Knacksern
- `iconix_soak.js`: jedes Profil in jedem Fahrmodus und jeder Lautstärke durch alle Fahrsituationen (Kaltstart,
  Schalten, Kickdown, Schub, Telefon, Profilwechsel, Datenlücke, Extremwerte), prüft auf NaN, Übersteuern, Knacken, Stille
- `test_alsa_play.py`: der Python-Player mit simulierter Soundkarte; `test_engine_e2e.js` und `test_daemon.js`: der
  Dienst mit echtem Player-Prozess bzw. über seinen Socket
- `test_m_cluster.js`: Geometrie, Shader-Text, Befehle an den Cluster-Renderer, Sicherheitsregeln, Albumcover, Node 8;
  `m_cluster_preview.js` (Bilder, WebGL-Prüfseite) und `m_cluster_car.js` (Auto-Simulator)

</details>

Der Klang folgt dem physikalisch informierten Ansatz von Baldan et al. (2015, „Physically informed car engine sound
synthesis“) und den offenen Projekten [engine-sound-lab](https://github.com/geoffmyers/engine-sound-lab) und
[ice-engine-simulator](https://github.com/daveruiz/ice-engine-simulator) (Ideen und Größenordnungen, kein übernommener
Code). Die Apps basieren auf dem Kit aus
[cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps); dieses Repository enthält
nur den Teil, den die Apps brauchen ([Doku zum Kit](https://github.com/cauliflowermossgrape/idrive7-apps#readme),
englisch).

---

## Danksagung

- [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps): Kit, Laufzeit und Build
- [Robert Nisipeanu](https://github.com/robertnisipeanu): [MGU Store](https://github.com/robertnisipeanu/mgu-store),
  Cluster-Renderer und Waze on Cluster ([idrive-apps](https://github.com/robertnisipeanu/idrive-apps)), Grundlage der
  Werkzeuge der M Kombi
- Der Audiomanager-Weg folgt dem, was Moonride (JustAnotherPU),
  [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) und
  [loenne007/idrive-enginesound](https://github.com/loenne007/idrive-enginesound) dokumentiert haben (eigene
  Umsetzung, kein übernommener Code)
- Der Aufbau des SmartX-Ringpuffers ist aus Intels offenem Quelltext abgelesen
  ([intel/AVB-AudioModules](https://github.com/intel/AVB-AudioModules), BSD-3-Clause; eigene Umsetzung); dass CarPlay
  genau diesen Puffer benutzt, hat [NamelsMissing/mgu-apps](https://github.com/NamelsMissing/mgu-apps) beobachtet
- Die Pegelkarte folgt [TomWrks Sound](https://github.com/pnda420/sounds) 1.4.0 (pnda420, MIT-Lizenz), einem Ableger
  von Sound Drive; Werte und Aufbau übernommen und an diesen Synth angepasst
- Die Eingänge des Verstärkers haben [Vizualyse/idrive-apps](https://github.com/Vizualyse/idrive-apps) und
  [pllanaio/bmw-airplay](https://github.com/pllanaio/bmw-airplay) dokumentiert (eigene Umsetzung)

## Lizenz

[MIT](LICENSE), wie das Kit des Originalprojekts. Ausnahme: die Werkzeuge in `tools/cluster-render` und
`tools/waze-on-cluster` stehen wie ihr Original unter GPL-3 (Teile unter MPL-2.0); die Lizenzdateien liegen im jeweiligen
Ordner.
