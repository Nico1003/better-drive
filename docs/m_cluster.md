# M Kombi

Tacho und Drehzahlmesser im Stil der BMW-M-Modelle für den iDrive 7 (MGU), selbst nachgezeichnet nach Formen,
Farben und Anordnung des Vorbilds und **genau über BMWs eigenen Bögen eingepasst**. Innen in jedem Instrument liegt
eine eigene dunkelgraue Seitenfläche, in jedem Fahrmodus gleich (sie deckt BMWs Fläche ab, die je Modus anders
aussieht). Alles andere bleibt durchsichtig: Digitaltempo mit km/h, Verkehrszeichen, Gang, Tank, Öltemperatur,
Reichweite, Uhrzeit, Außentemperatur, Fahrzeugbild, Fahrmodus und Check-Control zeigt BMW selbst.

**Mit Waze-Karte (seit 1.5.0, eigene Werkzeuge seit 1.6.0):** Ist [Waze on Cluster](#waze-karte-im-vollbild-seit-150) installiert, liegt die
Karte in den Maßen von FullView (1632 × 540) hinter den Instrumenten, aber **nur im Kartenfenster**: innen in beiden
Zifferblättern und in der Mitte dazwischen, seit 1.7.6 oben und unten gerade und an den Seiten rund, ringsum mit
demselben kurzen Schatten wie die Seitenfläche (abschaltbar). Bei einer neuen Check-Control-Meldung ist sie 20 s weg.
Seit 1.7.0 wahlweise auch **überall** (in BMWs Anzeige, wenn ein anderer Fahrmodus gilt) und mit
[Zusatzanzeigen](#zusatzanzeigen-seit-170) wie bei Cockpit+: Digitaltempo an BMWs Stelle und eine Infokarte (Musik, Fahrt,
Öl und Wasser, Reifen). Die nötigen Werkzeuge (Cluster-Renderer, Maps on cluster) baut dieses
Repository selbst (`native/`), die Quelle von Cockpit+ wird nicht mehr gebraucht.
Konturen, Skalen, die eckige Ziffernschrift (`apps/m_cluster/mfont.js`) und die Symbole sind eigene Zeichnungen.
Einzige Ausnahme ist das Emblem: das Bild `apps/m_cluster/emblem.png` ist austauschbar. Wer dort ein BMW- oder
M-Logo ablegt, verwendet eine Marke von BMW; das ist nur für den privaten Gebrauch gedacht und gehört nicht in ein
öffentliches Repository oder eine veröffentlichte App.

Die M-Anzeige kommt **standardmäßig nur im Fahrmodus Sport Individual** ins Kombi. In den anderen Modi bleibt
BMWs eigene Anzeige; welche Modi es sein sollen, ist einstellbar (siehe [Wann die M-Anzeige kommt](#wann-die-m-anzeige-kommt-fahrmodi)).

Die **Drehzahlskala passt sich dem Auto an**: Die App erkennt Diesel oder Benziner und zeichnet beim Diesel
0–6 mit Rot ab 5000 U/min, beim Benziner 0–8 mit Rot ab 7000 U/min. Beides lässt sich in den Einstellungen
festlegen.

<p align="center">
  <img src="screens/m_cluster.png" alt="M Kombi im Stand" width="100%">
  <img src="screens/m_cluster_drive.png" alt="M Kombi in Fahrt: 128 km/h, 3900 U/min" width="100%">
  <img src="screens/m_cluster_diesel.png" alt="M Kombi im Diesel: Skala bis 6, rot ab 5" width="100%">
</p>

<sub>PC-Vorschau (`node kit/tools/m_cluster_preview.js`, Kit-Zeichenbefehle). Schwarz ist hier nur der Hintergrund
der Vorschau: im Kombi ist alles außerhalb der beiden Instrumente durchsichtig, dort sieht man BMWs Inhalt.</sub>

## Einpassung auf BMWs Bögen (Stand 2.12.2026)

Die Formen stammen aus einem Nachtfoto (`apps/m_cluster/meas.js`: Kontur je Grad, Doppellinie, Unterkante, Lage jedes
großen Teilstrichs, Mitte jeder Skalenziffer, Zeigerlängen, Band- und Glühprofile). Version 1.0 hatte sie 1:1 als
Kombi-Pixel genommen und lag damit **zu klein** in BMWs Bögen (im Foto aus dem Auto sah man BMWs Rahmen, Tank und Öl
außen um die App herum).

Neu vermessen aus dem Foto im Auto, in dem beide zu sehen waren: eine Homographie über 21 Skalenziffern der App
(Restfehler unter 1 px) bildet das Foto auf die Kombi-Fläche ab; darin liegen BMWs eigene Rahmen. Ergebnis:
BMWs Instrumente haben **dieselbe Form, 16 % größer**, und liegen **spiegelgleich zur Displaymitte** (x 960).
Nach der Einpassung liegt die Kontur der App im Mittel 1,2 px neben BMWs Rahmen (`geometry.place`, geprüft im
Kurztest an 24 Rahmenpunkten aus dem Foto).

Für den Feinschliff im Auto gibt es drei Einstellungen: **Größe** (Standard 116 %), **Lage seitlich** (px, + nach
außen, beide Seiten spiegelgleich) und **Lage senkrecht** (px, + nach unten). Das Foto war schräg aufgenommen; ein bis
zwei Pixel Abweichung sind möglich.

## Wann die M-Anzeige kommt (Fahrmodi)

Einstellung **M-Anzeige im Kombi**:

| Auswahl | Wann |
|---|---|
| Nur in Sport Individual | Standard |
| In allen Sport-Modi | Sport, Sport Individual, Sport Plus |
| Eigene Auswahl der Fahrmodi | Häkchen unter „Fahrmodi auswählen“: Comfort/Adaptiv, Eco Pro, Sport, Sport Individual, Sport Plus |
| Immer | in jedem Fahrmodus, auch wenn das Auto keinen meldet |
| Aus | nie (BMW-Anzeige) |

Der neue Standard gilt einmal auch für Autos, in denen die App schon mit „Immer“ lief (`"reset": 1` in `app.json`);
danach bleibt, was eingestellt wird. **Kombi an/aus** auf dem Bildschirm schaltet aus und stellt beim Einschalten die
vorige Auswahl wieder her.

Den Fahrmodus liest die App aus `FES.statusFESVehicleDynamicSwitchHMI` (`actualValueModeDrivingExperience`,
`apps/m_cluster/modes.js`):

- Kommt er als **Name**, wird er direkt erkannt: jeder Name mit `SPORT` und `INDIV` als Sport Individual,
  `SPORT_PLUS` als Sport Plus, sonst `SPORT…` als Sport, `ECO…` als Eco Pro, `COMFORT`/`ADAPTIV`/… als Comfort.
- **Was der G42 meldet** (QR-Logs von Sound Drive und M Kombi, iDrive 7): Namen, nämlich `COMFORT`, `SPORT_DYNAMIC`
  (Sport) und `SPORT_INDIVIDUAL`; beim Start kurz `SIGNAL_UNBEFUELLT`. Solche `SIGNAL_…`-Platzhalter gelten als „kein
  Wert“, nicht als unbekannter Modus. Wie Eco Pro heißt, steht in keinem der Logs.
- Kommt er als **Zahl**, sind nur die Gruppen bekannt: 1–3, 15, 16, 23, 28 Sport; 4–6, 10, 17–22 Comfort; 7–9 Eco
  Pro. Welche Zahl Sport Individual ist, ist nirgends veröffentlicht.
- **Fahrmodus anlernen:** Im jeweiligen Modus den **Chip dieses Modus lang drücken** (0,7 s; ein Balken im Chip
  füllt sich). Die App merkt sich den jetzigen Wert vom Auto als diesen Modus in `drivemodes.json` im Datenordner.
  Nochmal lang drücken vergisst ihn wieder. Für Sport Individual geht es auch ganz unten in den Einstellungen
  („Fahrmodus anlernen“; seit 1.4.0 nicht mehr als Knopf in der Leiste, dort war er zu leicht aus Versehen gedrückt).
  Anlernen gibt es nur für Zahlen und unbekannte Namen: einen Namen, den die App schon erkennt (`COMFORT`,
  `SPORT_DYNAMIC`, …), biegt sie nicht auf einen anderen Modus um. Im QR-Log vom 3.12.2026 war so `COMFORT` als
  Sport Individual gemerkt worden; früher so Gemerktes vergisst die App beim Start. Meldet das Auto Sport und Sport
  Individual mit demselben Wert, kann die App die beiden nicht unterscheiden.
- Ist der Modus unbekannt oder noch nicht gemeldet, kommt die M-Anzeige nur bei „Immer“. Die Karte **Fahrmodus** auf
  dem Bildschirm zeigt den Wert, den das Auto meldet.
- **Ruhig beim Durchschalten:** Ein neuer Fahrmodus gilt erst, wenn er 1,2 s anliegt. Wer mit der Taste durch
  Sport Individual hindurch weiterschaltet, sieht das Kombi nicht kurz umspringen. Dann **blendet** die M-Anzeige
  weich über (0,4 s; der rote Bereich und das Emblem wechseln in der Mitte davon). Aus Sicherheitsgründen
  (Daten weg, Auto aus, Check-Control falls eingestellt) tritt sie weiterhin **sofort** zurück. Die Startanimation
  kommt dabei nur, wenn die M-Anzeige mindestens eine Minute weg war: wer zwischen Sport und Sport Individual hin-
  und herschaltet, sieht nur das Überblenden.

## Der Bildschirm im Head Unit

<p align="center">
  <img src="screens/m_cluster_cid.png" alt="Bildschirm der App im Head Unit" width="100%">
</p>

Seit 1.4.0 wie Sound Drive: eine Seite von 1600 × 520, die das Kit im Auto unter BMWs Titelleiste und über der
schmalen Knopfleiste einpasst. Oben stehen der Name der App und die Reiter **Status** (diese Seite) und **Settings**.
Das Kombi ist hier nicht noch einmal abgebildet, die Seite zeigt nur Status und Einstellungen:

- **links, Status:** ob die M-Anzeige im Kombi ist („M-Anzeige aktiv“ grün, „BMW-Anzeige“ gelb, „Aus“, „Fehler“
  rot) und warum nicht. Darunter, was das Auto meldet: Fahrmodus (mit dem Wert vom Auto, „angelernt“ oder dem
  Hinweis aufs Anlernen), Drehzahl, Tempo, dazu die Drehzahlskala. „DEMO“, solange Demo-Daten laufen (nie im Kombi).
- **rechts oben, M-Anzeige in:** ein großer Chip je Fahrmodus. Blau heißt gewählt, „JETZT“ mit dem Strich darunter
  markiert den Modus, in dem das Auto gerade ist. Antippen schaltet einen Modus um. Lang drücken lernt den jetzigen
  Wert vom Auto als diesen Modus.
- **rechts unten, Einstellungen:** acht Kacheln in zwei Reihen für Schaltanzeige, Startanimation, M-Emblem,
  Check-Control, Motor (Skala), Zeiger, Waze-Karte (nur M-Anzeige / überall / aus) und Zusatzanzeigen (mit Karte /
  immer / aus). Antippen schaltet weiter, die Punkte zeigen, welcher Wert gerade gilt. Alles andere steht
  unter Settings.
- Chips und Kacheln sind Ziele des Kits, also auch mit dem iDrive-Knopf erreichbar (drehen, drücken).
- **Knöpfe:** Kombi an/aus, Testbild 10 s, Startanimation zeigen, Einstellungen (gleich breit, wie Sound Drive).
- Die Einstellungen sind in Gruppen geordnet: Fahrmodi auswählen, Drehzahlskala, Einpassung auf BMWs Bögen,
  Zusatzanzeigen, Erweitert.

Das App-Symbol (`apps/m_cluster/icon.png`, 140 × 140, durchsichtiger Grund) ist eine eigene Zeichnung: nur drei
schräge Farbstreifen nebeneinander in Hellblau, Dunkelblau und Rot, je nach unten etwas dunkler (seit 1.4.5; vorher
ein Drehzahlbogen mit Nadel und kleinen Streifen darunter). Es entsteht mit `node kit/tools/m_cluster_icon.js`.

## Layout nach dem G42-Kombi mit M-Skala (Stand 3.12.2026)

Vorlage ist ein Foto des originalen G42-Kombis mit M-Skala. Die Messskripte waren einmalige Hilfen und liegen nicht
im Repository; die Ergebnisse stehen in `meas.js`. So wurde gemessen:

- Eine Homographie entzerrt das Foto. Eine ICP-Einpassung legt seinen Ring auf unsere Kontur, mit 1,1 px
  Restfehler: Die Form ist dieselbe.
- Die Lage der großen Teilstriche wurde entlang von Parallelen 5–10 px innerhalb der Innenlinie gemessen. Sie
  weicht bis zu 3° von der alten Nachtfoto-Messung ab.
- Die Mitte jeder Skalenziffer wurde aus der Fläche der hellen Pixel bestimmt. Die Ziffern liegen beim G42 etwa
  3 px tiefer; „330“ steht weiter innen, damit es „300“ nicht berührt.

Übernommen sind:

- **Teilstriche und Ziffern** an den gemessenen Stellen (`meas.js KNOTS`, `LABELS`).
- **Graue Linien** von der Kerbe jedes großen Strichs bis kurz vor die Ziffer (ohne „0“).
- Das **dunkelgraue Schattenband** innen an der Kontur. Es läuft unten zum Skalenanfang und oben zum Skalenende
  hin aus.
- Die Einheiten **km/h** und **1/min x1000** an den gemessenen Stellen (rechts seit 1.4.4 zweizeilig unter der 0).

Bei den Skalen 5, 6 und 7 (Diesel) stehen die Ziffern an derselben Stelle wie beim G42-Benziner. Dazwischen werden
sie entlang des Bogens verteilt. Die oberste Ziffer steht immer an der Stelle der „8“, und darauf sitzt das Emblem.

## Drehzahlskala je Auto

Die Skala richtet sich nach dem Motor:

- Mit „Motor: Automatisch erkennen“ liest die App `typeEngine` aus `Vehicle2.statusVehiclePartType` (gemeinsamer
  Baustein `kit/runtime/engine.js`).
- **Diesel** ergibt eine Skala bis 6 mit Rot ab 5000 U/min. **Benziner, Elektro und Hybrid** ergeben eine Skala
  bis 8 mit Rot ab 7000 U/min. Gelb ist jeweils 250 U/min davor.
- Der zuletzt erkannte Motor wird in `engine.json` im Datenordner der App gemerkt, damit schon die ersten Bilder
  nach dem Start stimmen. Ist noch nichts bekannt, gilt Benziner.
- **Roter Bereich ab** und **Drehzahlskala bis** lassen sich einzeln festlegen; „Auto“ heißt, sie folgen dem
  Motor. Ist nur der rote Bereich festgelegt, ergibt sich die Skala daraus: rot ab plus 800 U/min, aufgerundet auf
  volle 1000. So wird aus Rot ab 5500 eine Skala bis 7.
- Der rote Bereich endet immer mindestens 250 U/min vor dem Skalenende.
- Ändert sich die Skala, legt die App die Ebenen im Kombi neu an; das passiert nur beim Wechsel, nicht je Bild.
- Auf dem Bildschirm des Head Units steht unten, was gilt, zum Beispiel „Drehzahlskala bis 6000 U/min, rot ab
  5000 U/min – Diesel erkannt“.

## Was die App zeigt

- links den sechseckig angeschnittenen Tachobogen 0–330 km/h, rechts den Drehzahlbogen 0–5 … 0–8 (×1000 U/min, je
  nach Motor) mit gelb/rotem Bereich oben, beide mit weißer Doppelkontur, Schattenband, Kerben und grauen Linien zu
  den Ziffern
- rote Zeiger als gleichmäßig rote, weich leuchtende Linie von der Außenkontur bis an den inneren Rand des Bands, quer
  über das Band, seit 1.5.0 **in Richtung der grauen Linien von den großen Strichen zu ihren Ziffern** (zwischen zwei
  Strichen gleitend übergeblendet). **Bei 0 steht er seit 1.7.6 steil nach oben, leicht zur Skala hin geneigt**
  (links -66°, rechts gespiegelt -114°, Bildschirmwinkel mit -90° = senkrecht; nach einer Skizze aus dem Auto) und
  dreht sich bis zum ersten großen Strich weich in dessen Richtung. 1.7.5 stand er bei 0 genau senkrecht, bis 1.7.4
  lag er wie die Linie zur „0“, schräg zur Ziffer hin; beides sah im Auto nicht gut aus. 1.4.5 lag er radial zur Mitte des Bogens, im Auto
  passte das nicht zu den Strichen; davor zeigte er auf BMWs Zielpunkt und lag unten flach im Band. Von
  dort läuft eine feine rote Linie am Rand zurück und verblasst, dazwischen schimmert das Band rot (wie in BMWs M-Kombi
  in Fahrt). Das graue Band von 0 bis zum Zeiger beginnt gleich an der Innenlinie, ist etwa halb so hell wie die
  Ziffern und wird nach innen fast gleichmäßig dunkler; es endet genau an der Linie des Zeigers. Die Zeigerspitze
  endet gerade abgeschnitten (seit 1.4.4; vorher lief sie rund mit einem großen roten Leuchtpunkt aus, was bei
  stehendem Auto unnatürlich aussah); ein schwacher roter Schimmer liegt nur noch hinter der Spitze auf dem Zeiger.
  Bei 0 U/min endet der Drehzahlzeiger vor „1/min x1000“, damit er die Schrift nicht kreuzt. Steht der Zeiger ganz am Anfang (0 km/h), läuft die rote Linie
  von der Spitze nach vorn zu höheren Werten (wie in den Fotos bei 0 km/h; im Leerlauf läuft sie zurück zur 0). Das
  rote Punktraster-Glühen im Stand (bis 1.4.2) gibt es nicht mehr: im M-Kombi ist es nicht zu sehen
- **Schaltanzeige** (`shift.js`, seit 1.8.0, im Auto gewünscht nach einem Foto eines echten M-Kombis): oben in der
  Mitte, gleich unter dem Emblem, je Seite fünf leuchtende Felder (22 × 20 px), die sich mit der Drehzahl von außen
  zur Mitte füllen, außen orange, zur Mitte rot. Das erste Feld kommt 1500 U/min vor dem roten Bereich, jedes
  weitere 250 U/min später (weich eingeblendet); am Schaltpunkt (250 U/min vor Rot) werden alle rot und blinken mit
  4 Hz, erst 100 U/min darunter gehen sie wieder aus (kein Flackern genau an der Grenze). Beim Diesel mit Rot ab
  5000: das erste Feld ab 3500, das fünfte ab 4500, ab 4750 alle rot und blinkend; beim Benziner (Rot ab 7000) ab
  5500, Schaltpunkt 6750. Darunter ist sie unsichtbar (nichts gezeichnet). Eine eigene kleine Effektebene des
  Renderers (x 800–1120, y 108–144 bei der Standard-Einpassung, ohne Texturen), die mit der M-Anzeige ein- und
  ausblendet. Einstellbar: blinkend, ohne Blinken (rot stehend) oder aus. Bis 1.7.7 färbte sich stattdessen das
  graue Drehzahlband rot und blinkte (Schaltblitz); das Band bleibt jetzt immer grau.
- **Warmlauf wie BMW M** (`warm.js`, seit 1.9.0, Einstellung „Warmlauf wie BMW M“, Standard an): wie die variable
  Drehzahlvorwarnung der M-Modelle beginnen der gelbe und der rote Bereich am Drehzahlmesser bei kaltem Öl früher und
  wandern mit der Öltemperatur (`CDS.statusEngineTemperature`) nach oben; die Schaltanzeige folgt (ihre Felder und der
  Schaltpunkt liegen dann ebenso tiefer). Bis 30 °C Öl liegt „rot ab“ um ein Viertel tiefer (auf 250 U/min gerundet:
  Diesel 5000 → 3750, Benziner 7000 → 5250), ab „Öl gilt als kalt unter“ (Standard 75 °C) wieder an der normalen
  Stelle, dazwischen in Schritten von 250 U/min; erst 1,5 °C Änderung zählt (kein Hin und Her an einer Stufe). Beim
  kalten Diesel leuchtet das erste Feld der Schaltanzeige damit schon ab 2250 U/min, der Schaltpunkt liegt bei 3500.
  Das Bild des Bereichs ist immer so groß wie bei kaltem Öl angelegt (ohne freie Zone), bei einer neuen Stufe gehen
  nur neue Pixel hin. Das QR-Log zeigt jede Stufe („kombi: Warmlauf: rot ab 4250 U/min (Öl 48 °C)“, am Ende
  „Warmlauf vorbei“), der Bildschirm im Head Unit die Grenze bei der Drehzahlskala. Ohne Öltemperatur bleibt alles wie
  bisher. Die Stufen und Temperaturen sind eigene Wahl: BMW nennt keine Zahlen, und ein G42 hat die Anzeige selbst nicht
- **Startanimation** (`intro.js`) beim Erscheinen der M-Anzeige (beim Start und beim Wechsel in einen gewählten
  Fahrmodus):
  - **im Stand:** beide Zeiger laufen einmal bis zum Skalenende und zurück auf den echten Wert (1,4 s, wie beim
    Motorstart der M-Modelle), oben leuchtet die Schaltanzeige ganz rot (ohne Blinken); dazu das Logo;
  - **M-Logo:** das Emblem oben in der Mitte zoomt von 82 % auf und blendet ein, dann läuft ein schräger Lichtreflex
    darüber (1,3 s). Es bleibt in seinem Rechteck, die freie Mitte darunter wird nie berührt;
  - **in Fahrt nur das Logo**, damit nie falsche Werte im Kombi stehen. Fährt das Auto während des Zeigerausschlags
    los, bricht er sofort ab; tritt die M-Anzeige zurück, endet alles sofort mit ihr.
  - Einstellbar: Logo und Zeigerausschlag, nur Logo, aus. Der Knopf **Startanimation zeigen** spielt sie von Hand im
    Kombi, wenn es die M-Anzeige zeigt. Von selbst kommt sie nur, wenn die M-Anzeige mindestens eine Minute weg war.
  - Ihre 27 Bilder des Logos rechnet die App seit 1.9.5 gleich nach dem Anlegen, solange die M-Anzeige verborgen ist
    (einmal je Start der App, nur wenn die Startanimation an ist). Bis 1.9.4 rechnete sie sie erst beim Start der
    Animation, nachdem deren Uhr schon lief: am PC 34 ms, im Auto grob 0,7 s, um die Zeigerausschlag und Logo beim
    ersten Mal zu spät begannen (gut die Hälfte fehlte). Jetzt läuft die Uhr erst, wenn die Bilder da sind.
  - **Seit 1.9.7 in Zeitscheiben** wie die Bilder der Instrumente seit 1.9.6: `Intro.logoFramesG` gibt alle 8 Zeilen
    eines Bilds ab (am PC 235 Stücke, das längste 0,14 ms), `cluster.js` (`_logoSoon`) rechnet höchstens `sliceMs`
    am Stück und lässt dazwischen alles andere dran; vorher am Stück im Auto grob 0,5 s. Kommt die Animation, bevor
    alles gerechnet ist, rechnet `_logoNow` den Rest sofort fertig (was schon da ist, bleibt). Pixel für Pixel gleich
    wie am Stück; Protokoll „kombi: Startanimation vorab gerechnet (27 Bilder, … ms in … Scheiben, längste … ms)“.
- eine eigene **Seitenfläche** innen in jedem Instrument (seit 1.4.4, `art.js`, Form `geometry.panel`): dunkelgrau,
  nach unten etwas heller, zum Ring hin weich ins Schwarz auslaufend, an der schrägen Kante zur Mitte eine hellere
  Fase wie bei BMW. Sie liegt genau über BMWs eigener Fläche (deren Kante aus den Fotos vermessen, `meas.js
  PANEL_EDGE`, 3 px darüber hinaus). Bis 1.4.3 war die Mitte des Instruments durchsichtig: dann sah man neben dem Ring
  BMWs Fläche, im Sport grau mit Raster, im Comfort grau mit orangem Schein und BMWs orangem Zeiger darauf
- Digitaltempo mit km/h und Gang zeichnet die App ohne Karte **nicht**: die Mitte rechts von der
  Seitenfläche ist durchsichtig, dort zeigt BMW sie selbst. Über der Waze-Karte zeichnet sie ihr Digitaltempo an
  derselben Stelle, siehe [Zusatzanzeigen](#zusatzanzeigen-seit-170)
- ein **Emblem**: das Bild `apps/m_cluster/emblem.png`, 1:1 **oben in der Mitte**, dort, wo die M-Modelle ihr
  Modell-Logo zeigen: waagrecht mittig, senkrecht seit 1.7.0 24 px über der Höhe der obersten Drehzahlziffer (der
  sichtbare Teil des Bildes wird gemittelt, nicht der durchsichtige Rand; mit dem jetzigen Bild sichtbar y 57–94,
  Rechteck y 41–111). Bis 1.6.x lag es auf der Höhe der Ziffer (y 65–135) und rückte zu nah an BMWs Inhalt der Mitte. Es folgt der senkrechten
  Feinjustage und lässt sich ausschalten. Seit 1.8.7 auf Wunsch auch in BMWs Anzeige (Einstellung „Emblem oben in der
  Mitte: Auch in BMWs Anzeige mit Karte“, Kachel „M-EMBLEM OBEN: Auch mit Karte“): solange dort die Waze-Karte liegt
  (Einstellung „Waze-Karte im Kombi: Überall“, Bild vom Handy), an derselben Stelle; beim Wechsel zwischen den Ansichten
  bleibt es stehen (`cluster._emblemSync`, weg erst nach 80 ms, die M-Anzeige bricht das ab). Die Karte beginnt dort seit
  1.9.7 unter dem sichtbaren Emblem (siehe „Karte in BMWs Anzeige“). Das Bild ist austauschbar (PNG, 8 Bit RGBA oder RGB, ohne Interlace,
  durchsichtiger Hintergrund, höchstens 232 × 120 px); eine Vorlage (kursives „N“ in Rot/Bernstein) erzeugt
  `node kit/tools/m_cluster_emblem.js`
- auf dem Bildschirm des Head Units Status und Einstellungen (siehe
  [Der Bildschirm im Head Unit](#der-bildschirm-im-head-unit))

Deckend sind nur der **Ring** mit Kontur, Skala, Ziffern und Zeigern und die **Seitenfläche** innen: dort sollen
BMWs gleiche Skala, Nadel und Fläche darunter nicht doppelt zu sehen sein. Die Grenze zur Mitte (`geometry.coverM`):

- oben eng um die oberste Ziffer (330 bzw. 8) herum; bis 1.4.3 lief sie mitten durch die Ziffer, dahinter schien
  ein kleines Symbol von BMW durch die „0“;
- innen an BMWs schräger Kante entlang nach unten;
- unten bis auf BMWs Unterkante (4 px darunter) und dort waagerecht von der 0 bis an die Kante gleich hinter „km/h“
  (seit 1.5.0; vorher endete sie 8 px darüber, im Auto schauten dort BMWs kleine Striche und sein roter Ruhezeiger
  zwischen 0 und 30 heraus). Bis 1.4.3 lief unten ein dunkler Streifen bis an die Stufe
  zur Mitte und verdeckte das Verkehrszeichen (Tempolimit) zur Hälfte; jetzt ist es ganz frei, ebenso BMWs
  Unterkante mit der Stufe. Rechts steht „1/min x1000“ dafür zweizeilig unter der 0 (einzeilig reichte es bis in
  die freie Mitte).

**Unten** liegt seit 1.5.0 der Ring der App genau auf BMWs Unterkante (bis hinter „km/h“); die Stufe zur Mitte und
die Unterkante in der Mitte zeigt nur BMW.
Zeiger, rote Linie und Schimmer zeichnet die App nur im Ring.

**Nm und kW im Comfort verschwinden mit der M-Anzeige:** Das macht das Kombi selbst. Solange die Fläche „panel“ des
Cluster-Renderers zu sehen ist, nimmt das Kombi BMWs Widget-Platz (Slot 0x200, dort stehen Nm/kW) vom Bildschirm und
gibt ihn erst zurück, wenn die Fläche wieder weg ist (README des Cluster-Renderers, im Auto beobachtet). Eine App
kann das nicht ändern. Abhilfe (seit 1.9.0): die Infokarte „Leistung“ zeichnet Nm und kW selbst, in BMWs Form (geknickte Bänder,
rot gefüllt) aus dem Drehmoment `FES.statusActualValueTorque2`.

## Kann eine App das Kombi überhaupt bespielen? (geklärt vor dem Bau)

Ja, über das Store-Werkzeug **Cluster-Renderer** (`cluster-render`, robertnisipeanu/idrive-apps,
`native/cluster-render`; dasselbe, das „Maps on cluster“, Redlines HUD und Side View benutzen). Auf dem iDrive 7
bietet es die Fläche **`panel`**: 1920 × 720, „das ganze Kombi, über den Rundinstrumenten“ (Slot 0x203). Die App
braucht Version **0.8.19** (Cut-outs, Textebenen). Das Werkzeug wird **separat installiert**; fehlt es oder ist es zu
alt, sagt die Statuszeile der App das.

- Die Ebenen der App liegen **über** BMWs Rundinstrumenten; wo sie durchsichtig ist, sieht man BMWs Inhalt.
- **Warnungen:** Während einer Warnung oder bei offener Tür sperrt das Kombi selbst Gruppen von Slots.
- **Cut-outs** sind Fenster durch alle Ebenen des Renderers (auch anderer Apps).
- Verborgen gibt der Renderer die Fläche nach rund 3 s frei, BMWs Anzeige ist wieder vollständig da.
- Auf dem iDrive 8 gibt es `panel` nicht; die App ist darum nur für den iDrive 7 (`mguHmi: ID7`).

## Sicherheit: was nie verdeckt wird

Fest eingebaut, nicht abschaltbar:

1. **Nur innerhalb von BMWs Bögen.** Die App zeichnet nur Tacho und Drehzahlmesser, genau dort, wo BMW selbst seine
   Instrumente zeichnet. Kontrollleuchten liegen bei BMW außen neben den Bögen (im Foto die Parkbremse rechts bei
   x 1842–1903).
2. **Freie Zonen mit Cut-outs:** links x 0–79, rechts x 1841–1920 (Kontrollleuchten) und die Mitte x 840–1080
   (Check-Control, Fahrzeugbild, Hinweise). Dort zeichnet die App nie, auch nicht mit Feinjustage (die Ebenen werden
   an den Zonen beschnitten), und die Cut-outs halten auch Ebenen anderer Apps fern. **Ausnahme Emblem:** ist es an,
   beginnt die freie Mitte erst 4 px unter dem Emblem (mit dem jetzigen Bild: ab y 115); darüber zeichnet die App in der Mitte nur
   das Emblem. **Ausnahme Schaltanzeige** (seit 1.8.0): sie steht gleich unter dem Emblem, die freie Mitte beginnt
   dann erst 4 px unter ihrer Ebene (Standard-Einpassung: ab y 148 statt 115, auch mit „Emblem: Aus“). Die Felder
   leuchten nur kurz vor dem roten Bereich, sonst ist dort nichts gezeichnet. Mit „Emblem: Aus“ und „Schaltanzeige:
   Aus“ ist die Mitte wieder über die ganze Höhe frei. **Ausnahme Waze-Karte** (seit
   1.5.0, Einstellung „Waze-Karte im Kombi“): sie liegt auch in der Mitte, der Cut-out der Mitte ist dann weg (er
   schnitte ein Loch in die Karte). Links und rechts bleibt sie draußen. **Zusatzanzeigen** (seit 1.7.0) liegen nur
   innen in den Instrumenten, nie in den drei Zonen und nicht in den Streifen, in die Waze seine Hinweise legt.
3. **Check-Control-Meldungen bleiben sichtbar.** BMW zeigt sie in der Mitte, und die ist frei (Cut-out, dazu
   durchsichtig): darum bleibt die M-Anzeige standardmäßig stehen („Bei Check-Control zurücktreten: Nie“).
   Wahlweise (10–120 s) gibt die App bei jeder neuen aktiven Meldung in `CheckControlMaster.basicList` (auch beim
   Start) das Kombi so lange ganz an BMW zurück. Liegt die Waze-Karte in der Mitte, ist sie bei jeder neuen Meldung
   20 s weg (die M-Anzeige bleibt), die Mitte ist frei wie ohne Karte. Unabhängig davon sperrt das Kombi bei Warnungen
   selbst Bereiche.
4. **Nur echte Daten im Kombi.** Demo-Daten nur auf dem Bildschirm des Head Units. Ohne Daten, bei ausgeschaltetem
   Auto oder wenn bei laufendem Motor 2,5 s keine Drehzahl mehr kommt, tritt die App zurück. Die Waze-Karte
   „überall“ (seit 1.7.0) bleibt nur bei einem weichen Grund (anderer Fahrmodus) in BMWs Anzeige; in diesen Fällen
   und bei der Check-Control-Pause ist auch sie weg.

**Was verdeckt ist:** was BMW im Ring der beiden Instrumente und auf seiner Seitenfläche innen zeichnet (Nadel,
Skala, Ziffern, die Fläche selbst; falls BMW dort Markierungen wie ein ACC-Wunschtempo zeigt, auch diese), dazu ein
kleines Stück rechts neben der obersten Ziffer, wo im Foto ein graues Symbol von BMW lag (vermutlich Tempomat bzw.
Begrenzer in Bereitschaft; keine Kontrollleuchte, die liegen außen), und seit 1.8.3 ein kleiner Keil unten gleich
rechts neben der Kante zur Mitte, über BMWs oranger Ruhenadel neben der 0 (im Auto in Comfort zu sehen; links vom
Verkehrszeichen bleibt Platz). **Testbild 10 s** macht die
ganze Fläche der App 10 s lang schwarz, so dass man im Stand sieht, was sie abdeckt.

## Flüssig, ohne Ruckeln

- **Seit 1.5.0 rechnet die App die Zeiger selbst:** je Meldung eine weiche Kurve (`motion.js`, unten), und im eigenen
  Takt (alle 16 ms, nur solange sich ein Zeiger bewegt) setzt sie die Stelle darauf (`u_nd`). Bis 1.4.x ging je
  Meldung eine Animation an den Renderer, die die laufende ersetzte. Im Auto (QR-Log 1.4.5, 4.12.2026) kam das Tempo
  in Fahrt etwa alle 20 ms (45× je Sekunde), die Drehzahl etwa alle 110 ms: so oft ersetzt, ruckelte der Tachozeiger,
  „Direkt“ sah ruhiger aus. Das Modell unten nahm an, der Renderer spiele jede Animation sauber ab; das stimmte im
  Auto nicht.
- **Kurve (seit 1.4.0, `motion.js`):** eine weiche Kurve von der jetzigen Stelle **mit der jetzigen
  Geschwindigkeit** zum neuen Wert, sanft auslaufend und ohne Überschwingen. Sie dauert das 2-Fache des Abstands der
  Meldungen (Median der letzten neun; bis 1.4.3 das 1,5-Fache), ist also noch unterwegs, wenn die nächste Meldung
  kommt, und geht dort ohne Knick weiter.
- **Gemessen im Auto (QR-Log 1.4.3, 3.12.2026):** die Drehzahl kommt etwa alle 115–120 ms, aber nur, wenn sie sich
  ändert (im ruhigen Leerlauf rund einmal je Sekunde); das Tempo meldete das Auto im Stand gar nicht. Bei diesem
  Abstand lief der Zeiger mit dem 1,5-Fachen spürbar ungleichmäßig: er beschleunigte zu jeder Meldung und bremste
  davor wieder (im Modell schwankte seine Geschwindigkeit um 14 %, kurz bis auf die Hälfte). Mit dem 2-Fachen sind es
  4 %, der Ruck sinkt um ein Drittel, dafür kommt er etwa 35 ms später an. Fehler der App standen im Log keine; die
  `SDK_ERROR`-Zeilen (Analytics, USSO, `INVALID_MODELID`) kommen von BMWs Plattform und stehen bei jeder App dort.
- Bis 1.3.0 war es eine gerade Strecke von höchstens 160 ms. Meldet das Auto seltener als etwa 6× je Sekunde,
  blieb der Zeiger dazwischen stehen und sprang dann schnell weiter. Genau das war im Auto zu sehen („geht
  ruckartig, dann recht schnell hoch“).
- Zeiger und Band sind ein einziger Wert (`u_nd`): der Shader rechnet den Winkel des Bands aus dem Fuß des
  Zeigers, so laufen sie nie auseinander. Bis 1.3.0 waren es zwei, die der Renderer getrennt übernehmen konnte.
- Wie oft das Auto neue Werte meldet, schreibt die App jede Minute ins Protokoll („kombi: neue Werte Drehzahl …/s
  (Abstand … ms, längster … ms)“). Das nächste QR-Log zeigt so, wie oft der G42 wirklich meldet.
- **Anlegen ohne Warten (seit 1.5.0):** Die Texturen zu rechnen dauerte im Auto 4–5 s, und zwar beim ersten Wechsel in
  die M-Anzeige: der Übergang hakte, und in der Zeit kam keine Drehzahl an (einmal fälschlich „Drehzahl kommt nicht
  mehr“). Jetzt legt die App alles 1,5 s nach dem Start verborgen an, und die Texturen liegen im Datenordner
  (`fields/`, höchstens 12 Dateien; neu gerechnet nur nach einem Update der Zeichnung oder mit anderer Skala/Lage). Im
  Log steht „Bilder 4 gespeichert, 0 neu gerechnet“.
- **Schneller gerechnet (seit 1.9.5):** Nach einem Update der Zeichnung rechnete das Auto alle neun Bilder 10–12 s lang
  (QR-Logs 1.7.3, 1.8.4, 1.8.5: „Ebenen angelegt (10272 ms, … 9 neu gerechnet)“), und so lange stand die App
  (Bildschirm, Signale). Am meisten kosteten die Abstände zu den Kanten (Kartenfenster, Rand der Seitenfläche): jedes
  Pixel rechnete sie zu allen Kanten seiner Zeile mit `Math.hypot`, in Node 8 langsam. Jetzt nur zu den Kanten, die ihm
  waagrecht nahe genug kommen, mit Quadraten und einer Wurzel am Ende (`art.distAt`); weit hinter dem Schatten der
  Seitenfläche reicht der Abstand der Pixelmitte statt vier Unterabtastungen; Vielecke füllen und prüfen (`kit/canvas`
  `fillPolys`, `art.insideTest`) mit nach Zeilen vorsortierten Kanten. Am PC 430 → 216 ms für alle neun Bilder,
  Pixel für Pixel gleich (geprüft über die Prüfsummen aller Bilder und gegen die einfache Rechnung). Im Auto
  vermutlich etwa die Hälfte; zu sehen beim ersten Start nach dem Update in derselben Zeile im Log.
- **Nebenbei gerechnet (seit 1.9.6):** Auch halb so lang stand die App nach einem Update noch einige Sekunden. Jetzt
  rechnet sie fehlende Bilder in Zeitscheiben von 12 ms (`cluster.SLICE_MS`); dazwischen kommt alles andere dran
  (Signale, Karte, Menü). Die Bilder sind Generatoren (`fields.make`, `art.maskG`/`veilG`/`mapMasksG`/`bmwMaskG`), die
  nach jeder Zeile anhalten. Gezeichnetes sammelt `art.later` erst und führt es Befehl für Befehl aus, große Flächen in
  Streifen von 48 Zeilen (`kit/canvas` `fillPolys` mit `rows`). Das längste Stück ohne Pause dauert am PC unter 5 ms
  (vorher alle neun Bilder am Stück); Pixel für Pixel gleich. Erst wenn alle Bilder da sind, legt die App die Ebenen
  an, bis dahin bleibt BMWs Anzeige. Im Log: „kombi: rechne 9 Bilder nebenbei (…)“ und „Bilder nebenbei gerechnet
  (… ms in … Scheiben, längste … ms)“. Liegen alle im Datenordner, legt sie sofort an wie bisher.
- Einmal beim Anlegen vorberechnet (`fields.js`), eingepasst und in Bildschirmauflösung: je Seite statische Zeichnung,
  Band in voller Länge als Graustufen-Texturen (je 760 × 705 Byte; seit 1.4.3 zwei statt drei je Seite). Der
  Shader (`shader.js`) gibt je Bildpunkt nur das Band bis zum Zeiger frei, zeichnet Zeiger, rote Linie am Bandrand
  (ihre Lage liest er aus dem Verlauf des Bands) und Schimmer.
- Der rote Drehzahlbereich und das Emblem sind kleine Bildebenen (einmal hochgeladen); Texte schickt die App nur
  für die [Zusatzanzeigen](#zusatzanzeigen-seit-170), und nur wenn sich etwas ändert.
- Fallback „Zeigerbewegung: Direkt“: setzt die Zeiger je Meldung ohne weiche Kurve.

**Gemessen am PC (5.12.2026, 1.5.0, `node kit/tools/m_cluster_perf.js`).** Das Modell setzt jetzt die Takte der App
mit ihrer eigenen Uhrzeit um; der Renderer zeigt je Bild (60/s) den zuletzt gesetzten Wert.

| Meldungen vom Auto | 1.5.0 Takt: Verzug / stockt / Ruck | Direkt: Verzug / stockt / Ruck |
|---|---|---|
| **wie im Auto 1.4.5: Drehzahl alle 110 ms** | 190 ms / 3,2 % / **0,63** | 65 ms / 85 % / 6,8 |
| **wie im Auto 1.4.5: Tempo alle 20 ms** | 70 ms / 0 % / **1,7** | 25 ms / 22 % / 11 |
| 20/s (Zeitversatz, 5 % Pakete) | 95 ms / 1,6 % / 0,9 | 40 ms / 68 % / 7,8 |
| 10/s | 175 ms / 1,6 % / 0,68 | |
| etwa alle 120 ms, Zeitversatz 25 ms | 215 ms / 3,5 % / 0,58 | |
| 5/s | 300 ms / 4,9 % / 0,41 | |
| 3/s | 300 ms / 13,5 % / 0,36 | |

Der Ruck des Takts kommt vom Raster (16 ms gegen 16,7 ms je Bild): ab und zu zeigt ein Bild denselben Wert wie das
vorige. Ein zusätzliches Bild je Meldung schickt die App nicht (das ergab im Takt ungleichmäßige Schritte). Kosten:
etwa 100 Befehle bzw. 6 KB je Sekunde an den Renderer (zwei Zeiger × ein Wert je Takt), 4–25 µs je Meldung.

**Trend (seit 1.7.5):** Bis 1.7.4 kam die Kurve an jedem neuen Wert zur Ruhe, und die nächste Meldung beschleunigte
den Zeiger wieder; bei der Drehzahl (im Auto etwa alle 110–120 ms) blieb so ein leichtes Pulsieren. Jetzt merkt sich
die App, wie schnell sich der Wert zwischen den letzten beiden Meldungen geändert hat, und lässt die Kurve am Ziel
mit dieser Geschwindigkeit ankommen (höchstens mit der mittleren der Kurve, nur in Richtung der Bewegung, so läuft
sie vorher nie über das Ziel). Kommt keine neue Meldung, läuft der Zeiger ein kleines Stück weiter und gleitet
weich zurück aufs Ziel (höchstens 9 % des letzten Schritts, nach dem Doppelten der Kurvendauer wieder still). Der
Preis ist etwas mehr Verzug:

| Meldungen vom Auto (Drehzahl) | 1.7.4: Verzug / stockt / Ruck | 1.7.5 mit Trend |
|---|---|---|
| **etwa alle 120 ms, Zeitversatz 25 ms (wie im Auto)** | 215 ms / 3,5 % / 0,58 | 260 ms / 5,8 % / **0,51** |
| 20/s (Zeitversatz, 5 % Pakete) | 95 ms / 1,6 % / 0,9 | 115 ms / 1,3 % / **0,69** |
| 10/s | 175 ms / 1,6 % / 0,68 | 215 ms / 2,5 % / **0,5** |
| 5/s | 300 ms / 4,9 % / 0,41 | 300 ms / 5,7 % / **0,36** |
| 3/s | 300 ms / 13,5 % / 0,36 | 300 ms / 14 % / **0,32** |

Die Prüfung „Flüssig“ hält seit 1.7.5 fest: 20/s Verzug bis 120 ms, Ruck unter 0,8; 10/s bis 220 ms; alle 120 ms
Ruck unter 0,55, stockt unter 7 %, Verzug bis 270 ms.

**Ältere Messungen (1.3.0–1.4.4, Animationen im Renderer, 3.12.2026).** Eine nachgestellte Fahrt (Diesel, Anfahren bis zum
Schaltblitz, Zwischengas, Kickdown, Bremsen) geht wie vom Auto gemeldet in den echten Code; der Zeiger wird so
nachgerechnet, wie der Renderer ihn abspielt (linear zwischen den Schlüsseln, 60 Bilder/s). „Stockt“: Anteil der
Bilder, in denen der Zeiger steht, obwohl sich der Wert bewegt. „Ruck“: wie stark sich die Geschwindigkeit des
Zeigers von Bild zu Bild ändert, im Verhältnis zur echten Drehzahl (unter 1 ist ruhiger als die Drehzahl selbst).

| Meldungen vom Auto (Drehzahl) | 1.3.0: Verzug / stockt / Ruck | 1.4.0: Verzug / stockt / Ruck |
|---|---|---|
| 20/s, Zeitversatz 8 ms | 65 ms / 0,6 % / 0,7 | 65 ms / 1 % / 0,6 |
| 20/s, dazu 5 % Pakete | 65 ms / 2,2 % / 0,8 | 70 ms / 1,7 % / 1,1 |
| 10/s | 125 ms / 1 % / 0,5 | 130 ms / 1 % / 0,5 |
| **5/s** | 205 ms / **17 %** / 0,8 | 255 ms / **4 %** / 0,4 |
| **3/s** | 295 ms / **51 %** / 0,8 | 300 ms / **9 %** / 0,2 |
| 20/s, Renderer übernimmt bis 40 ms später | 90 ms / 8 % / 2,3 | 95 ms / 6 % / 1,8 |

| Meldungen vom Auto (Drehzahl) | 1.4.3 (1,5 × Abstand): Verzug / stockt / Ruck | 1.4.4 (2 × Abstand) |
|---|---|---|
| **etwa alle 120 ms, Zeitversatz 25 ms (wie im Auto gemessen)** | 170 ms / 3,6 % / **0,49** | 205 ms / 3,9 % / **0,33** |
| 10/s | 135 ms / 1,3 % / 0,53 | 165 ms / 1,3 % / 0,37 |
| 5/s | 265 ms / 3,2 % / 0,32 | 300 ms / 5,1 % / 0,21 |
| 20/s | 75 ms / 1,6 % / 1,02 | 90 ms / 1,0 % / 0,68 |

- Der Preis für ruhige Zeiger ist ein Verzug von etwas mehr als einem Meldeabstand. Bleiben Meldungen ganz aus
  (Hänger), läuft der Zeiger sanft aus und gleitet dann ohne Sprung zum neuen Wert.
- Ganz schnelle Sprünge (Kickdown, Zwischengas: über 2000 U/min in 0,1 s) liegen kurz hinter dem echten Wert, weil
  zwischen zwei Meldungen nichts bekannt ist.
- Kosten (1.4.x): je Meldung etwa 45 µs (Node 26) im Code der App, bei 20 Meldungen/s 35 Befehle bzw. 6 KB je
  Sekunde an den Renderer. Der Shader beider Seiten braucht auf einer
  RTX 3060 Ti 0,033 ms je Bild. Auf der viel schwächeren GPU des Head Units sind es geschätzt 2–3 ms je Bild (von
  16,7 ms); gemessen ist das nicht.
- Die Prüfung „Flüssig“ im Kurztest hält die Werte von 1.5.0 fest (20/s: stockt unter 5 %, Ruck unter 1,2; 5/s:
  unter 8 %, Ruck unter 0,6; 3/s: unter 15 %, Ruck unter 0,5; alle 120 ms: Ruck unter 0,7; wie im Auto: Ruck unter
  einem Drittel von „Direkt“; unter 130 Befehle/s).

## Waze-Karte im Vollbild (seit 1.5.0)

Die Karte kommt vom **Handy** (CarPlay oder Android Auto, mit Waze, Google Maps oder Apple Maps), das Tool
`waze-on-cluster` aus **Maps on cluster** (`robertn_waze_cluster`, „Waze on Cluster“) holt sie ins Kombi. Die
M-Anzeige legt sie als Vollbild hinter ihre Instrumente, **in denselben Maßen wie FullView von Cockpit+**
([Hyperionism/idrive7-cockpit-plus](https://github.com/Hyperionism/idrive7-cockpit-plus), `overlay_renderer.js`
`_fullviewHostRect`): x 144–1776 (1632 breit, die Zonen der Kontrollleuchten bleiben frei), y 76–616 (darunter BMWs
Leiste mit Reichweite, Uhr, Gang). Die Bögen, Ziffern und Zeiger liegen darüber, die durchsichtigen Teile zeigen die Karte.

**Kartenfenster (seit 1.6.0):** Die Karte liegt nur noch dort, wo sie hingehört. Die App schickt dem Renderer
mit der Karte eine Maske (`art.mapMask`, 816 × 270, halbe Auflösung, bilinear gestreckt, Feld `mask` beim `host`);
der Renderer multipliziert die Karte damit. Das Fenster ist innen in beiden Seitenflächen plus die Mitte dazwischen
(`geometry.mapWindow`):
- **Form (seit 1.7.6):** oben und unten gerade, links und rechts je ein halbes Oval, wie im Auto auf ein Foto
  gezeichnet (Oval 304 × 208 px um x 544 / y 356, gespiegelt um x 1376). Gleichmäßig um 3 % verkleinert, damit
  keine Ziffer der Skalen (5–8) ins Fenster ragt: Halbachsen 295 × 202, oben y 154. Die Form wandert und wächst mit
  der Einpassung (Größe, Lage);
- **unten größer (seit 1.7.7, im Auto gewünscht):** die untere Hälfte reicht bis y 563 (Halbachse 207) und ist
  voller, eine Superellipse mit Exponent 2,35 statt der Ellipse. So rückt der Bogen links an „60“, „30“ und „0“
  heran (rechts gespiegelt an „1“ und „0“), bei x 300 gut 20 px tiefer als 1.7.6. Mehr geht nicht: Alle Ziffern aller
  Drehzahlskalen, „km/h“, „1/min x1000“ und BMWs Verkehrszeichen (gleich hinter „km/h“) bleiben frei, mit mindestens
  2,5 px Abstand (die „60“ und beide „0“ begrenzen). Oben und an der Seite bleibt es wie 1.7.6, dort lässt die „180“
  nur 4 px. Wo das Fenster unten über die Seitenfläche hinaus in die Deckfläche bis an BMWs Unterkante reicht, ist
  auch die Deckfläche dort durchsichtig;
- **Kante (seit 1.7.6 ringsum weich):** überall der Verlauf des Schattens der Seitenfläche (`VEIL`: 4 px deckend,
  dann 72 % und auf 18 px auslaufend), so läuft die Karte ohne Stufe ins Schwarz. Bis 1.7.5 war die Kante am Ring
  und an den Ziffern hart (1,5 px geglättet) und nur oben und unten in der Mitte weich;
- **in den Instrumenten (Kartenmodus seit 1.5.1):** läuft die Karte (`hosting` live), blendet die App die dunkle
  Seitenfläche in 0,6 s aus und lässt am Ring nur den kurzen Schatten (`art.veil`, gleiche Kurve) stehen. Wartet die
  Karte oder Pause bei Check-Control: sofort wieder die dunkle Fläche.
- **schwarz statt grau (seit 1.7.7):** Mit dem kleineren Fenster von 1.7.6 lag zwischen Fenster und Ziffern mehr von
  der dunkelgrauen Seitenfläche, im Auto schien das Grau rechts und links hervor. Läuft die Karte, wird die
  Seitenfläche im selben Übergang schwarz, wie die Mitte. `art.veil` markiert dafür die Stellen der Fläche (Werte
  0–254: Deckkraft, schwarz; 255: wie gezeichnet), der Shader macht dort nur das Grau der Fläche schwarz (bis
  Grauwert 60), Ziffern und Linien bleiben. Das graue Schattenband innen am Ring bleibt, es gehört zum M-Look
  (G42-Foto). Ohne Karte bleibt die Fläche grau wie immer.

**Form bis 1.7.5:** 1.7.5 senkte sich die Unterkante zur Mitte hin um 30 px (Bogen), oben folgte das Fenster dem
Ring mit Ecken; bis 1.7.4 lief es gerade von Instrument zu Instrument, mit Ecken. Beides sah im Auto nicht schön aus,
seit 1.7.6 ist der Bogen weg und oben wie unten gerade.

**Unterlage (seit 1.7.5, Einstellung „Unter der Karte“, Standard schwarz):** Im Auto schien unter unserer Karte
BMWs eigene Anzeige durch (seine alte Navigation, „Ziel erreicht“, die Ruhenadel). Jetzt liegt ganz unten eine
schwarze Effektebene über dem Kartenrechteck (`art.backMask`: innen im Fenster deckend, 4 px weich nach außen); sie
deckt BMWs Anzeige ab, weil sie schwarz und deckend ist. Sie ist außerdem `exclusive`: Die Karte legt der Renderer
unter die unterste Ebene der App über dem Kartenrechteck, ist diese aber `exclusive`, gleich darüber
(`tools/cluster-render/README.md`, „Hosting from layers“). Ohne `exclusive` läge die Karte unter dem Schwarz. Zu sehen ist sie nur, solange die Karte in der
M-Anzeige liegt; in der Check-Control-Pause, in BMWs Anzeige („überall“) und ohne Karte ist sie weg. Außerdem ist
die Seitenfläche jetzt überall außerhalb des Kartenfensters deckend (am unteren Rand lag bis 1.7.4 dort keine Karte,
nur BMW). Zeigt der Renderer im Auto die Karte nicht über der Unterlage, bleibt das Fenster schwarz; dann
„Unter der Karte: Durchsichtig“ wählen, das ist der Stand bis 1.7.4. Seit 1.7.6 kommt die Unterlage erst, wenn
die Karte einmal lief (`hosting` live); ohne Waze on Cluster bleibt BMWs Mitte wie bis 1.7.4.

**Navigation im Fenster, BMWs Kartenplatz (seit 1.7.6, mit „Unter der Karte: Schwarz“):** Im Auto fehlte bei
laufender Zielführung die Route im Fenster, mit anderen Apps (Waze on Cluster allein, Cockpit+) ist sie da. Grund
nach dem Protokoll des Renderers (`tools/cluster-render/README.md`): Er hält BMWs Abbiegebox von CarPlay (Inhalt
0x01000310) nur zurück, solange das Ziel `map` in seinem eigenen Platz gezeigt wird, sonst gibt er sie frei. Holt die
App die Karte in ihr Fenster, ist BMWs Kartenplatz (Slot 0x100) leer; bei Zielführung legt BMW dort seine eigene
Navigation hin, und die Abbiegebox kommt zurück. Jetzt legt die App eine kleine schwarze Bildebene auf das Ziel
`map` (`contend`, über die ganze Kartenfläche, unter unserer Anzeige), solange die Karte bei ihr liegt und einmal
lief. Damit gilt der Kartenplatz als gezeigt, der Renderer hält die Abbiegebox zurück, und BMWs Navigation kommt
nicht an die Stelle. Jeder Wechsel am Kartenplatz steht im QR-Log als „kombi: Kartenplatz shown (us)“ o. ä. (höchstens
30 Zeilen). Das ist eine Annahme aus dem Protokoll und im Auto **ungetestet**; „Unter der Karte: Durchsichtig“
schaltet Unterlage und Kartenplatz zusammen ab.

**Karte bleibt aus (seit 1.7.7):** Kommt nach einem Bild 20 s lang keines mehr (Handy getrennt, Waze geschlossen),
gibt die App Unterlage und Kartenplatz frei: BMWs Mitte und seine eigene Navigation sind wieder zu sehen, statt
eines schwarzen Fensters (so blieb es bis 1.7.6). Mit dem nächsten Bild ist beides zurück. Im QR-Log steht dann
„kombi: Waze-Karte seit 20 s ohne Bild: BMWs Mitte und Kartenplatz frei bis zum nächsten Bild“. Kurze Lücken
(etwa beim Umschalten in Waze) ändern nichts.

**BMWs Zielführung (seit 1.9.10):** Maps on cluster schaltet die Karte seit 0.17 (bei uns 0.17.1002) im Kombi und im HUD
ab, solange BMWs eigene Navigation eine Route führt (CarPlay- und Android-Auto-Routen nie), und schreibt dann
`"bmw_route": 1` in seine Statusdatei (`/run/waze-on-cluster/status.json`, `"state": "off"`). Die App liest die Datei
ohnehin jede Sekunde, solange die Karte bei ihr liegt (`cluster.feedOf`), und gibt dann gleich Unterlage und
Kartenplatz frei, ohne die 3 s für ein fehlendes Bild und die 20 s oben abzuwarten: BMWs Karte mit der Route ist im
Fenster zu sehen, die Seitenfläche wird grau, die Zusatzanzeigen „mit Karte“ gehen. Bis 1.9.9 blieb das Fenster so
lange schwarz und BMWs Route verdeckt. Ist die Route vorbei, kommt die Waze-Karte mit ihrem ersten Bild zurück. Im
QR-Log: „kombi: BMWs Zielführung führt: …“ und „… vorbei: …“, die Statuszeile im Head Unit sagt „Waze-Karte aus,
solange BMWs Zielführung führt“. Mit einem älteren Maps on cluster fehlt das Feld, dann gilt die Wartezeit wie bisher.

**Kartenbild (seit 1.8.2):** Der Cluster-Renderer meldet „live“, sobald unsere Einbindung steht, auch ganz ohne Handy.
Bis 1.8.1 galt die Karte damit als da: Tempo, Infokarte und das Kartenfenster kamen, obwohl kein Bild vom Handy
kam. Jetzt liest die App jede Sekunde die Statusdatei von Maps on cluster (`/run/waze-on-cluster/status.json`, für
alle lesbar) und zeigt Karte und Zusatzanzeigen nur, wenn dort `"state": "showing"` steht. Fällt das Bild weg,
gehen sie nach 3 s aus (kurze Lücken beim Umschalten bleiben unsichtbar), die Seitenflächen werden wieder grau, und
nach 20 s ist BMWs Mitte frei wie oben. Im QR-Log steht „kombi: Maps on cluster: idle“ und „kombi: Kartenbild weg
(kein Bild vom Handy)“, der Status „Waze-Karte wartet (kein Bild vom Handy)“. Fehlt die Datei (ältere Werkzeuge),
bleibt alles wie bis 1.8.1. Im Auto bestätigt (QR-Log 7.12.2026): die App liest die Datei, „showing“ und „idle“
wechseln mit dem Handy.

**Karte in BMWs Anzeige (seit 1.8.3, „überall“, Form seit 1.8.5, ohne Aussparung seit 1.8.6, seitlich langer Saum seit 1.8.7):** Ist die M-Anzeige verborgen (anderer Fahrmodus),
liegt die Karte groß in BMWs Anzeige, mit der Form, die Cockpit+ dort benutzt (die Zahlen aus dem Renderer von
Cockpit+, `mask_mode` 1, die Rechnung ist eigen): eine Randlinie innen an BMWs Ringen (etwa 60 px innen am Ring),
oben leicht gebogen ab y 86, unten bis y 606 (außen 598). Bis an diese Linie deckend, davor ein weicher Saum von 52 px
(oben und unten 44 px, Ecken weich verbunden), so dass BMWs Ziffern lesbar bleiben. Wie bei Cockpit+ ohne eigene
Aussparung für Meldungen: BMWs Kasten der Check-Control-Meldungen liegt unter y 606 (1.8.5 hatte unten in der Mitte
eine durchsichtige Tasche; im Auto gefiel sie nicht, seit 1.8.6 wieder weg). Seit 1.8.7 beginnt die Karte seitlich an
derselben Stelle wie bisher, blendet aber über 130 px statt 52 ein (`BMW.feather`, ausklingend `1 − (1 − t)^1,6`;
oben und unten weiter 44 px, die drei Säume multipliziert): im Auto deckte sie in BMWs Comfort-Anzeige das innere Ende
der Zeiger von Tempo und Drehzahl ab. BMWs Zeiger sind etwa 110–120 px lang; bis 1.8.6 war die Karte 100–125 px innen
am Ring schon deckend, jetzt erst 160–190 px innen (auf halber Höhe ab x 280 bzw. 1640 statt 204 bzw. 1716). Am
inneren Ende der Zeiger liegt sie zu 30–55 % darüber, die Zeiger scheinen durch. Feste Bildschirmkoordinaten (`art.bmwMask`, `bmwAt`, `BMW`), unabhängig von der
Feinjustage. **Seit 1.9.7 oben in der Mitte gerade** (im Auto auf einem Foto in Comfort markiert: oben in der Mitte sah
die Karte abgeschnitten aus; dann auf einem Bild aus dem Simulator als gerader roter Strich gewünscht, etwa y 116 von
x 724 bis 1186): bis 1.9.6 war die obere Linie eine flache Kuppel über die ganze Breite (`BMW.top + BMW.topRise ·
(Abstand zur Mitte / 560)²`), in der Mitte am höchsten. In 1.9.7 lief sie bis 200 px neben der Mitte waagrecht (halb deckend y 113, über 44 px eingeblendet) und
fiel ab 280 px wie bisher ab.

**Seit 1.9.8 gerade bis an BMWs graue Flächen** (auf dem Foto vom 16.12.2026 war die Kante trotz 1.9.7 fleckig): Die
Linie selbst war gerade, aber BMWs graue Seitenflächen enden neben der Mitte schräg bei x 670 bzw. 1250 (y 88 bis 106),
ihre Unterkante fällt bis x 550 bzw. 1370 auf y 122 und knickt dann steil nach unten, darunter ist BMWs Anzeige schwarz.
Dort war die Karte erst halb deckend (oben 44 px, seitlich 130 px Saum), und BMWs Kante schien als grauer Zipfel mit
schwarzem Spalt durch. Jetzt gilt bis 400 px neben der Mitte (`BMW.flat`) eine gerade Linie mit kurzem Saum: Beginn
y 103 (`flatTop`), halb deckend y 113, ganz deckend y 123 (`flatFeather` 20), seitlich 60 statt 130 px (`featherTop`,
nur oberhalb y 360). BMWs Unterkante liegt damit ab y 122 unter der deckenden Karte. Unter „200“ und „5“ (385 bis
520 px neben der Mitte, `digit`) beginnt die Karte 10 px tiefer, damit BMWs Ziffern ganz bleiben; bis 520 px
(`BMW.round`) geht alles ohne Stufe in die Form von 1.9.6 über, weiter außen und unten ist es dieselbe. Höher geht die
Linie nicht: „260“ und „6“ reichen bis y 104. Preis dafür: oben deckt die Karte etwas mehr vom inneren Ende des Zeigers
(etwa ab 180 km/h). Der Zipfel von BMWs Fläche über der Linie bleibt zu sehen, er gehört zu BMWs Anzeige. Die Maße
stammen aus drei entzerrten Fotos (8. und 16.12.2026, Abweichung gut 1 px); der Simulator zeichnet BMWs Flächen seitdem
nach ihnen (`BMW_FACE`), vorher nahm er unsere eigene Seitenfläche und zeigte den Fehler nicht.

Unter dem sichtbaren Emblem ist so gut wie keine Karte (unter 5 %, Standard-Einpassung). Ein Bogen nach oben (Karte
in der Mitte höher, das Emblem in BMWs Anzeige dafür höher und gleitend, dazu oben ein Bogen im Kartenfenster der
M-Anzeige), kurz in 1.9.7 gebaut, war im Auto nicht gewünscht und ist wieder weg; die M-Anzeige bleibt, wie sie war.
In der M-Anzeige gilt das Kartenfenster. Beim Wechsel der Ansicht bekommt die Maske der
Karte neue Pixel (dasselbe Asset, kein neues Hosten). 1.8.3/1.8.4 reichte die Karte bis an BMWs Ring selbst, links und
rechts schnitt das Kartenrechteck (ab x 144) sie aber gerade ab, und unten endete sie bei y 566; bis 1.8.2 lag sie
auch in BMWs Anzeige im kleineren Kartenfenster der M-Anzeige.

**Neu anlegen ohne Reste (seit 1.8.3):** Beim Wechsel des Fahrmodus legt die App ihre Ebenen neu an. Bis 1.8.2 löschte
sie dabei die Bilder vor den Ebenen; die Maske der schwarzen Unterlage (seit 1.8.0) lehnte der Renderer dann ab, weil die
Unterlage noch aus ihr las („abgelehnt drop: asset in use“ im QR-Log), und sie blieb liegen. Nach drei, vier Wechseln
war der Bildspeicher des Renderers voll („the service's pixel memory is full“), die Schrift der Zusatzanzeigen wurde
abgelehnt, und Tempo und Infokarte blieben leere Kästen. Jetzt gehen erst die Ebenen, dann die Bilder.

**Was die App nicht ändern kann:** Ob eine Route, Abbiegehinweise und Ziel auf der Karte stehen, entscheidet das
Handy (Waze, Google Maps, Apple Maps) und Maps on cluster, das das Bild ins Kombi holt; die App legt nur das fertige
Bild ins Fenster. Kommt vom Handy ein leeres oder stehendes Bild, gibt Maps on cluster den Platz nach 10 s an BMW
zurück; BMWs Abbiegebox erscheint dann wieder (bis 1.7.4 schien sie unter unserer Karte durch, jetzt deckt die
Unterlage sie ab).

Ring, Ziffern, Band, roter Bereich und Zeiger bleiben deckend. Außer der Karte (und was Waze darauf zeichnet) zeigt
die App dort nur ihre [Zusatzanzeigen](#zusatzanzeigen-seit-170), wenn sie an sind (Standard: mit der Karte).

**Schärfe und Zuschnitt je nach installierten Werkzeugen:**

| Installiert | Karte vom Handy | im Kombi |
|---|---|---|
| normal: Maps on cluster aus dem Store | 1088 × 480 | hochgezogen auf 1632 × 540, weicher; **ohne Zuschnitt** (Statuszeile „ohne Zuschnitt: Werkzeuge der M Kombi fehlen“), die Karte liegt dann auch außen um die Instrumente |
| **Werkzeuge der M Kombi** (Cluster-Renderer 0.9.1014, Maps on cluster 0.17.1002, aus `tools/`) | **1632 × 720** | **1:1** (Ausschnitt y 76–616), scharf, genau auf das Kartenfenster zugeschnitten |

Welche Größe kommt, liest die App aus der Antwort des Renderers (`map:WxH`); die Statuszeile zeigt sie („Waze-Karte im
Kombi (1632x720)“).

### Eigene Werkzeuge (seit 1.6.0)

Gebaut aus dem Original [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps) (Stand in
`native/pins.json`) mit unseren Änderungen aus `native/patch_tools.js`:
- **Cluster-Renderer:** Karte bis 1632 × 720; neues Feld `mask` beim `host` (eine r8-Textur der App, gestreckt über die
  Fläche der Karte, gibt deren Deckkraft; Shader zur Laufzeit aus den unveränderten Original-Shadern abgeleitet);
  meldet sich mit `host_mask_asset` 1. Version = Original + 1000 (0.9.4 → 0.9.1004).
- **Waze on Cluster:** fordert vom Handy 1632 × 720 an, sicherer Bereich `920x414+356+136` (zwischen den
  Instrumenten; ersetzt den Standard des Originals, `safe_area.js`). Version 0.16.3 → 0.16.1003, braucht unseren
  Cluster-Renderer.
- **Stand:** seit 19.12.2026 Original `a4bb63c` (Cluster-Renderer 0.9.14, Maps on cluster 0.17.2 → bei uns 0.9.1014 /
  0.17.1002; vorher `2cafdd6` mit 0.9.7 / 0.16.6, davor `b2472d1` mit 0.9.4 / 0.16.3, davor `1ab584a`
  mit 0.9.4 / 0.16.1, davor `067c04a` mit 0.9.3 / 0.15.2, davor `547f0e2` mit 0.8.25 / 0.14.31).
  Neu im Original seit `2cafdd6`: Der Cluster-Renderer bremst das Hochladen der Karte selbst, wenn das Kombi spät
  antwortet oder kurz nichts annimmt, und wird wieder schneller, sobald es mithält (0.9.11); hängt sich das Kombi
  während der Fahrt auf, laden spätere Fahrten eine Stufe langsamer, auch nach einem Neustart des Head Units (0.9.8,
  0.9.9, 0.9.14). Das Log zeigt dazu Sekunde für Sekunde, wie die Verbindung mithält, und `stages.txt` (in „Save logs“)
  die Zeit jedes Schritts beim Hochladen (0.9.10, 0.9.12). Maps on cluster: Verliert die CarPlay-Karte ihr Bild
  (`Stream lost`), fordert das Head Unit beim Handy ein neues an, die Karte kommt meist in Sekunden von selbst zurück
  (0.16.10). Führt BMWs eigene Navigation eine Route, ist die Karte im Kombi und im HUD aus, bis die Route endet
  (0.16.7). Neue Einstellungen der App Maps on cluster (0.8.0, kommt aus Roberts Store): Kartenfarben für CarPlay
  (Dunkel wie bei BMW als Standard, Hell, Automatisch) und „Same Apple Maps view on both screens“ (0.17.0). Der Store
  zeigt, wenn ein Patch wegen des Werkzeugs selbst nicht greift (0.17.2); „Save logs“ sammelt mehr zum WLAN von
  kabellosem CarPlay (0.16.8, 0.16.9). `patch_tools.js` griff ohne Änderung an allen Stellen; die Neuerungen betreffen
  weder die Kartengröße noch die Maske.
  Neu im Original seit `b2472d1`: weniger Verkehr für die Karte (robertnisipeanu/idrive-apps#385): der Renderer
  schreibt nur noch, was sich wirklich geändert hat, und schärft das Bild nach einer Bewegung in Streifen nach, wie es
  das Budget erlaubt; Maps on cluster überspringt Bilder vom Handy, die schon ein neueres ersetzt hat, und rechnet bei
  CarPlay und Android Auto weniger um. Das Wörterbuch für Blöcke (`map_upload`, eigener Shader) gilt nur für die Karte
  des Originals (1088 × 480), nicht für unsere 1632 × 720; unsere Maske bleibt darum beim bisherigen Shader und ist bei
  einer solchen Karte aus. Dazu: BMWs Abbiegebox bleibt nach einer Gurtwarnung wieder verborgen (#384), Android Auto
  behält die automatische Puffergröße der Verbindung zum Handy (#375), „Save logs“ sammelt Werte je Sekunde und die
  Tonleitungen von CarPlay und Android Auto (#383). `patch_tools.js` musste an drei Stellen nachziehen (`u_indexed`
  im Block-Quad, drei Kanten-Effekte im Compositor, `set_edge` mit `dictionary()`).
  Neu im Original seit `1ab584a` (Maps on cluster 0.16.2/0.16.3): CarPlay und Android Auto bitten das Handy, die
  Karte fürs Kombi mit höchstens 30 statt 60 Bildern je Sekunde zu schicken. Sie teilt sich das WLAN mit dem Ton des
  Handys; mit der Karte im Kombi stockte die Musik (Issue robertnisipeanu/idrive-apps#378; bei uns stockte sie ebenso,
  ohne dass Sound Drive Aussetzer zählte). Unsere Karte ist mit 1632 × 720 gut doppelt so groß wie die des Originals,
  darum zählt das bei uns besonders. Wirkt nach dem nächsten Start von CarPlay bzw. Android Auto. Dazu ein Bericht
  des Patch-Zustands im Arbeitsspeicher für die anonyme Nutzungsstatistik des Stores und ein kürzeres Warten beim
  Ausschalten. Unsere Änderungen greifen unverändert (`patch_tools.js` ohne Fehler; `patchd.js` hat das Original
  geändert, unsere Stelle darin passt weiter). Die App Maps on cluster aus dem offiziellen Store
  (0.7.0, jetzt 0.7.1) verlangt das Werkzeug ab 0.15.0, darum muss unser Stand mitziehen. Beim Nachziehen auf
  `1ab584a` hat das Original keine der Dateien geändert, an denen unsere Änderungen greifen.
  Neu im Original seit `067c04a`: der Renderer zeigt BMWs Kartenplatz wieder, wenn das Kombi ihn ausgeblendet hat,
  obwohl die Karte dort liegt (nach einem Neustart des Head Units blieb er bis zu 12 min schwarz: BMWs eigene
  Navi-Karte schlug beim Laden fehl, das Kombi blendete darauf den Platz aus; 0.9.4); Maps on cluster zeichnet den
  Abbiegehinweis über der Karte jetzt aus der Zielführung des Handys selbst (CarPlay und Android Auto, im Speicher
  von carplay bzw. aapd abgegriffen, abgesichert gegen Abstürze von CarPlay; 0.16.0/0.16.1), sonst wie bisher aus
  BMWs Routenbox, und die Statuszeile nennt die Einstellung des Kombis, die ihn leer lässt („Zentraler
  Anzeigebereich“ Aus oder Assistenzansicht; 0.15.3). Den Abbiegehinweis zeigt das Original nur, solange die Karte
  in BMWs Kartenplatz liegt, nicht, solange eine App sie hält: in der M-Anzeige (und mit „Überall“ auch in BMWs
  Anzeige) also nicht. Die Manöver schreibt das Werkzeug nirgends hin, wo die App sie lesen könnte. Updates des Originals kommen nicht von selbst: Der Store aktualisiert unsere
  Werkzeuge nur aus dieser Quelle. Nachziehen: Commit in `native/pins.json` erhöhen, `node native/patch_tools.js
  <Checkout>` muss ohne Fehler durchlaufen (sonst die Stellen in `patch_tools.js` anpassen), dann bauen wie unten.
  Neu im Original seit 0.9: eine Quarantäne (der Renderer hält eine App bis zum nächsten Zündungslauf vom Kombi
  fern, wenn ihre Ebenen BMWs Anzeigedienst wiederholt abstürzen lassen).

Bauen (braucht Linux mit git, node und docker; die Build-Images sind die des Originals, Ubuntu 18.04 wie das Head
Unit): **auf GitHub** unter Actions → „Kombi-Werkzeuge bauen“ → Run workflow (committet `tools/` und `mgu-repo.json`
selbst, danach in GitHub Desktop „Pull origin“), oder lokal `bash native/build.sh` (`MK_TEST=1` mit den Tests des
Renderers). Ergebnis: fertige Ordner `tools/cluster-render` und `tools/waze-on-cluster` mit `component.json` ohne
Bauschritt, Lizenz (GPL-3 bzw. MPL-2.0 wie das Original) und `QUELLE.md`; `mgu-repo.json` führt sie unter `tools`.

**Lokal unter Windows (seit 19.12.2026 eingerichtet):** WSL 2 mit `Ubuntu-24.04` (root, systemd an), darin aus den
Ubuntu-Quellen Docker Engine (`docker.io`, `docker-buildx`, startet mit WSL), `make` und Node 18 unter `/usr/bin/node`.
Node 8 in `/usr/local/bin` bleibt für unsere Node-8-Prüfungen; `native/build_wsl.sh` nimmt fürs Bauen das erste Node ab
10. Aufruf aus PowerShell im Repo: `powershell -File native\build_wsl.ps1` (mit den Tests des Renderers wie die Action,
`-NoTest` ohne). Arbeitsordner in WSL `/var/tmp/mk-kombi`; die Build-Images bleiben in Docker, darum geht jeder weitere
Bau schneller als der erste. Danach `tools/` und `mgu-repo.json` prüfen und selbst committen. Nicht gleichzeitig mit
der Action bauen: die committet `tools/` auf main, ein lokaler Bau ändert dieselben Dateien.

**Einrichten (Cockpit+ ganz entfernen):**

1. Im MGU Store deinstallieren: die App **Cockpit+**, `cockpit-fullview` und die Werkzeuge Cluster-Renderer und
   Waze on Cluster, die von der Quelle Cockpit+ kamen. Kam auch Maps on cluster von dort: ebenfalls deinstallieren.
2. Unter **Sources** die Quelle `Hyperionism/idrive7-cockpit-plus` entfernen (ein installiertes Teil aktualisiert der
   Store nur aus der Quelle, aus der es kam).
3. Aus dieser Quelle **Cluster-Renderer (M Kombi)** und **Maps on cluster (M Kombi)** installieren; **Maps on
   cluster** (die App) aus dem offiziellen Store, dort **Patch**, Head Unit neu starten.
4. M Kombi: „Waze-Karte im Kombi: Nur in der M-Anzeige“ (Standard) oder „Überall“. Die Statuszeile zeigt „Waze-Karte im Kombi (1632x720)“ ohne
   den Zusatz „ohne Zuschnitt“.

- **Wie:** über die Schnittstelle des Cluster-Renderers (`host` mit `mask`).
- **Wann:** solange die M-Anzeige zu sehen ist und der Renderer Hosting kann (`hostLayers`). Verborgen (anderer
  Fahrmodus, Check-Control mit Zurücktreten, Daten weg) gibt die App die Karte frei; sie geht zurück in BMWs
  Kartenbereich.
- **Überall (seit 1.7.0):** ist die M-Anzeige nur wegen des Fahrmodus verborgen, bleibt die Karte im Vollbild und
  liegt in BMWs Anzeige (über BMWs Bögen und Innenflächen, nie über den Kontrollleuchten). Damit der Renderer die
  Karte hält, lässt die App eine winzige durchsichtige Ebene stehen. Ohne Daten, bei Auto aus, bei der
  Check-Control-Pause und beim Zurücktreten gibt sie die Karte frei wie bisher.
- **Check-Control:** bei jeder neuen Meldung ist die Karte 20 s weg, die Mitte frei (mit Cut-out); die M-Anzeige
  bleibt. Eine weitere Meldung in der Zeit verlängert die Pause.
- **Status:** „Waze-Karte im Kombi (Größe)“, „Waze-Karte wartet (Grund)“ (z. B. kein Bild vom Handy), „Pause
  (Check-Control)“, „Cluster-Renderer zu alt (Hosting fehlt)“; läuft noch die App Cockpit+: „Kombi belegt von der
  App Cockpit+: bitte deinstallieren“.
- Ohne Waze on Cluster oder mit „Waze-Karte im Kombi: Aus“ ist alles wie bis 1.4.x.

## Zusatzanzeigen (seit 1.7.0)

Wie bei Cockpit+ über der Karte zeichnet die App auf Wunsch eigene Anzeigen ins Kombi (`apps/m_cluster/widgets.js`,
Werte aus `apps/m_cluster/info.js`), dort, wo BMW selbst sie hat (Lage wie bei Cockpit+, das sie im Auto vermessen
hat):

- **Digitaltempo mit km/h** innen im Tacho: Ziffern rechtsbündig, km/h rechts daneben. Ohne Tempomat groß (132 px,
  km/h 28 px) dort, wo BMW sein eigenes Digitaltempo zeigt (Ziffern bis x 557, Grundlinie y 401), wie bis 1.9.0 und
  seit 1.9.4 wieder. Mit Tempomat (seit 1.9.1; 1.9.1 bis 1.9.3 auch ohne ihn) kleiner (90 px, km/h 24 px) und tiefer,
  Ziffern und km/h zusammen mittig auf der Mitte des Tachos (Standard-Einpassung: Ziffern bis x 540, Grundlinie y 448,
  Platte 415–607 × 380–468), damit darüber der Tempomat mittig Platz hat und beides zusammen mittig im Kartenfenster
  steht, auf gleicher Höhe wie die Infokarte gegenüber. Kommt oder geht der Tempomat, gleiten Ziffern, km/h und Platte
  in 300 ms in die andere Größe (`SIZE_MS`; die Schriftgröße in ganzen px je Schritt, 30-mal je Sekunde); beim
  Einblenden und mit der Einstellung „direkt“ sofort. Die Platte dahinter wächst mit der Zahl der Ziffern nach links. **Nur über der Karte**: ohne Karte zeigt BMW sein eigenes Digitaltempo an
  derselben Stelle, dann bleibt das der App weg (es stünde sonst doppelt da);
- gegenüber im Drehzahlmesser eine **Infokarte** (Einstellung „Infokarte rechts“). Seit 1.9.0 ist sie ein festes
  Rechteck von 264 × 242 px für jede Karte (bis 1.8 höchstens 256 × 212 und so hoch wie ihr Inhalt), vor allem nach
  oben gewachsen, bis knapp unter Wazes oberen Streifen (y 238); der Inhalt steht mittig darin:
  - **Musik** (seit 1.7.4 neu gestaltet): oben mittig das **Albumcover** (80 px, runde Ecken), darunter mittig
    Titel (fett) und Interpret, rechts die Restzeit „-1:31“ über einem schmalen türkisen Fortschrittsbalken mit
    runden Enden; kein Kopf mehr. Angehalten steht „Pause“ vor der Restzeit. Ohne Cover rücken die Zeilen nach
    oben. Radio, USB und Bluetooth über `HmiMediaState`, CarPlay über `MediaPlayer`; zwischen zwei Meldungen läuft
    die Zeit weiter. Bei einem Titelwechsel bleibt die Karte auf der Musik (bis 1.7.1 sprang sie kurz weg).
    **Seit 1.7.5 wie im Auto gemeldet:** Bei CarPlay schickt BMW (`HmiMediaState`) nur Interpret und Album, ohne
    Titel; den Titel nimmt die App von CarPlay (`MediaPlayer.currentItemMetadata`, Schlüssel `TITLE`, `ARTIST`,
    `COVER_FILE` mit `{ stringValue }`). Das Album zeigt die Karte nie (bis 1.7.4 stand es an Stelle des Titels).
    Zusätze von Apple Music am Interpreten („• Lossless“, „• Dolby Atmos“, „Hi-Res“) fallen weg. Meldet nur BMW
    etwas ohne Titel (CarPlay seit 30 s still), steht der Interpret allein oben. Spielzeit als Text („14“ von „134“
    s) und Zustände als Namen („PLAYER_STATE_PAUSE“ ist Pause, bis 1.7.4 galt es als Wiedergabe) versteht sie jetzt;
  - **Fahrt:** Reichweite, Verbrauch im Schnitt (l/100 km, mpg oder km/l, wie das Auto es meldet), Schnitt in km/h
    und die Außentemperatur;
  - **Motor:** Öl- und Wassertemperatur, „Öl noch kalt“ in Blau unter der eingestellten Grenze (Standard 75 °C);
  - **Reifendruck** (seit 1.9.0 als Bild): das Auto von oben, die vier Räder in der Farbe ihres Zustands, daneben
    auf Höhe der Achse der Druck in bar, darunter der Zustand in Worten. Grün: in Ordnung; orange: unter 1,8 bar oder
    mindestens 0,3 bar weniger als das Rad auf derselben Achse (schleichender Verlust), „Druck prüfen“; rot: unter
    1,5 bar, „Druck zu niedrig“; grau: kein Wert. Ein Wert, der nicht in Ordnung ist, steht in derselben Farbe.
    **Solldruck (seit 1.9.6):** Der Katalog im Auto hat ihn (QR-Log 11.12., „reifen-suche“): `TPMS` mit dem Typ
    `TargetTyrePressureWrapper`, je Rad `targetPressureTyreFLH`/`FRH`/`RLH`/`RRH` (UInt16, 65535 = kein Wert). Den
    Namen des Felds hat das Log abgeschnitten; die App abonniert `statusTargetTyrePressure` (nach BMWs Muster, optional:
    fehlt es, nimmt es der Installer heraus und alles bleibt wie bisher). Die Einheit ist unbekannt: die App nimmt die
    Skala (0,1 bar, 0,01 bar, mbar, 0,1 psi, psi), bei der Soll durch Ist im Mittel zwischen 0,75 und 1,35 liegt und am
    nächsten an 1, und schreibt sie einmal ins Protokoll („zusatz: Solldruck 2.3 / 2.3 / 2.5 / 2.5 bar (Rohwert in …)“
    oder „passt zu keiner Skala“). Mit Solldruck zusätzlich orange ab 0,2 bar unter Soll und rot ab 20 % darunter; ist
    alles in Ordnung, steht statt „In Ordnung“ der Solldruck je Achse da („Soll 2,3 / 2,5“). Ohne ihn feste Grenzen wie
    bisher (bis 1.8: zwei Textzeilen, eine Achse unter 1,8 bar gelb);
  - **Leistung** (seit 1.9.0): wie BMWs eigene Anzeige von Nm und kW, links Nm, rechts kW: je ein nach rechts
    geknicktes Band („>“), oben und unten waagrecht abgeschlossen, mit weißer Außenkante und Strichen bei ¼, ½ und
    ¾; rechts oben die Skala, rechts unten 0, darunter fett die Einheit. Innen grau, von unten stufenlos rot gefüllt
    bis zum Wert (unten dunkler, oben hell, an der Oberkante heller; ganz unten immer ein roter Rand), daneben ein
    leichter roter Schein; die Füllung steigt schnell und fällt etwas langsamer (bis 30-mal je Sekunde neu). Ein
    heller Strich hält 1,5 s die Spitze und sinkt dann langsam. Die Skala ist wie bei BMW beim Diesel 400 Nm /
    160 kW, beim Benziner 550 Nm / 300 kW; erst wenn der Motor sie um mehr als 5 % übersteigt, wächst sie (auf 50
    gerundet). Das Drehmoment an der Kurbelwelle kommt von `FES.statusActualValueTorque2` (×0,5, −1023,5 Nm; beim
    Schieben 0), die Leistung rechnet die App: kW = Nm × U/min / 9549,3. Nie automatisch, nur fest gewählt oder mit
    der BC-Taste; so gibt es Nm und kW auch in der M-Anzeige, in der BMWs eigene (Comfort) verschwinden;
  - **Anruf** (seit 1.9.7, im Auto gewünscht wie BMWs eigene Anrufkarte): klingelt das Handy, wählt es oder läuft ein
    Gespräch, steht die Anrufkarte vor jeder anderen, auch vor der mit der BC-Taste gewählten und unabhängig von der
    Einstellung (außer „keine Karte“), für das ganze Gespräch. Oben ein runder Knopf (80 px) mit Hörer, eine eigene
    Effektebene (`FS_CALL`): grün; klingelt oder wählt es, läuft ein grüner Ring vom Knopf nach außen und verblasst
    (eine Animation von `u_ring` im Renderer, in Schleife, 1,4 s; sie endet mit dem Klingeln); gehalten orange; nach
    dem Auflegen 3 s rot mit liegendem Hörer. Darunter fett Name oder Nummer des Anrufers (seit 1.9.8 aus
    `VoiceCall`; ohne beides der Zustand), dann der Zustand („Eingehender Anruf“, „Ausgehender Anruf“, „Telefonat“, „Gehalten“, „Anruf
    beendet“) und mittig die Dauer des Gesprächs („1:23“, ab dem Annehmen, über „gehalten“ hinweg). Ein Anruf, der
    nicht angenommen wird, verschwindet gleich. Die Signale: `ConnectivityAggregator.aggregatedCallState` und `VoiceCall` (siehe
    [Signale](#signale));
  - **Automatisch** (Standard): Musik, solange etwas läuft; sonst Motor, solange das Öl kalt ist; sonst die Fahrt.
    Ein Anruf geht immer vor.

**BC-Taste** (seit 1.7.2, Einstellung „BC-Taste am Blinkerhebel blättert die Infokarte“, Standard an): ein kurzer
Druck auf die Taste vorn am linken Hebel blättert die Infokarte weiter, im Kreis Musik → Fahrt → Motor → Leistung → Reifendruck
(nur Karten, für die es Werte gibt). Kommt sie dabei wieder an der Karte an, die die Einstellung ohnehin zeigt, gilt
wieder die Einstellung (so ist „Automatisch“ Teil des Kreises). Lang gehalten (über 1,2 s, BMW setzt damit den
Bordcomputer zurück) zählt nicht, ebenso wenig, solange die Taste des Fernlichtassistenten gedrückt ist. BMW blättert
mit derselben Taste seine eigene Anzeige weiter; das bleibt so.

**Albumcover:** BMW schickt das Bild in Stücken (`HmiMediaState.coverArt`), CarPlay nennt manchmal eine Datei. Die
App setzt die Stücke zusammen und liest JPEG (Baseline und Progressive) und PNG mit eigenem Code (`jpeg.js`,
`png.js`, keine Fremdmodule). Weil nur 80 px gebraucht werden, nimmt sie bei großen Bildern nur den Gleichanteil
jedes 8×8-Blocks und überspringt bei Progressive den Rest ungelesen. Gelesen wird in Zeitscheiben von 4 ms
(`cover.js`), die Zeiger laufen also weiter. Am PC dauert ein Cover mit 600 px 4–6 ms; die letzten sechs Cover
bleiben im Speicher. Kommt nach einem Titelwechsel 5 s lang kein neues Bild, verschwindet das alte; meldet BMW
„kein Bild“, nach 3 s.

**Cover von CarPlay (seit 1.7.5):** Im Auto kommt das Cover bei CarPlay nicht über BMW (`coverArt` ist leer,
`totalSize` 0), sondern als Datei: `COVER_FILE` in den Metadaten nennt einen Pfad unter `/tmp/…` (auch als
`file://`). Die App liest die Datei gleich und noch einmal nach 1,2 s und 3,5 s (sie entsteht oft erst kurz nach den
Metadaten). BMWs leeres Cover löscht ein Bild aus der Datei nicht mehr (bis 1.7.4 verschwand es so sofort wieder).
Ist die Datei nicht lesbar, steht einmal je Grund `zusatz: Cover-Datei nicht lesbar (ENOENT)` o. ä. im QR-Log.

**Übergänge** (seit 1.7.3): Tempo und Infokarte blenden beim Erscheinen in gut 0,3 s weich ein (über die Deckkraft
der Ebenen, Schritte von 33 ms). Eine neue Karte (BC-Taste, anderer Inhalt, neuer Titel oder neues Cover) blendet aus
fast durchsichtig ein (die Platte dahinter bleibt seit 1.9.0 gleich groß; bis 1.8 wuchs oder schrumpfte sie weich
auf die Höhe des Inhalts); die Platte des Tempos wird weich breiter, wenn eine Ziffer dazukommt. Zahlen, die sich nur ändern (Reichweite,
Spielzeit, Tempo), blenden nicht. Ausblenden geht sofort (Check-Control, Karte weg). Der Takt für die Übergänge läuft
nur, solange einer läuft; mit „Zeigerbewegung direkt“ gibt es keine Übergänge.

**Lange Titel** (seit 1.7.3): Passt ein Titel nicht in die Karte, fällt zuerst ein Zusatz wie „- Remastered 2011“
oder „(2015 Remaster)“ weg, dann wird er etwas kleiner (30 statt 36 px, auf derselben Grundlinie), erst dann
gekürzt, wenn möglich an einer Wortgrenze („Cafe del Mar…“ statt „Cafe del Mar (Ene…“).

**Fehler in 1.7.3, behoben in 1.7.4:** Der Fortschrittsbalken kam im Auto nicht an („effect did not compile“).
Ursache war der Name seiner Variable `u_p`: Der Renderer im iDrive 7 (RAMSES) hält `u_mvp`, `u_mv`, `u_m`, `u_v`,
`u_p` und `u_normal` für seine Matrizen frei und verlangt dort `mat4`. Der Balken nimmt jetzt `u_prog`; ein Test
prüft, dass kein Shader der App einen dieser Namen benutzt.

**Diagnose** (seit 1.7.4): Für den QR-Log schreibt die App jetzt mit, wenn eine Ebene im Renderer hängt oder einen
Fehler meldet (`kombi: Ebene Tacho (4) stalled: …`, höchstens 40 Zeilen), 4 s nach dem Erscheinen eine Zeile mit
dem Zustand von Tacho, Drehzahlmesser, Drehzahlbereich und Emblem, und je Signal der Zusatzanzeigen einmal den
ersten Wert, der wirklich ankommt (`zusatz: erstes HmiMediaState.coverArt …`, Bilder nur als Größe). Außerdem
setzt sie nach jedem weichen Übergang von Deckkraft und Karte den Endwert noch einmal direkt, falls der Renderer
im Auto die Animation nicht zu Ende führt.

Einen eigenen Gang zeichnet die App nicht (bis 1.7.0 innen im Drehzahlmesser): BMW zeigt ihn unten in der Leiste.

**Wann:** „Mit der Waze-Karte“ (Standard): nur solange die Karte wirklich läuft (auch „überall“ in BMWs Anzeige);
„Immer in der M-Anzeige“: die Infokarte auch ohne Karte, dann mit deckender Platte (BMWs Inhalt darunter scheint
nicht durch); „Aus“: keine Zusatzanzeigen, die App fragt dann auch keine dieser Werte ab. In der Check-Control-Pause
der Karte sind sie mit ihr weg.

**Wo:** nur innen in den Instrumenten, nie über Kontrollleuchten und nie in der freien Mitte. In den sicheren
Bereich der Karte, in den Waze seine Hinweise legt (x 500–1420, y 136–550), ragen Tempo und Infokarte wie bei
Cockpit+ seitlich etwas hinein (dort ist nur Karte); seine Streifen oben (Abbiegehinweis, bis y 236) und unten (ab
y 486) bleiben frei. Die Lage folgt der Einpassung auf BMWs Bögen. Hintergrund über der Karte einstellbar: seit 1.7.4
weicher Schatten (Standard: ein dunkler Hof, der nach außen ausläuft, keine sichtbare Kante), dunkles Glas, nur
Rand oder keiner. Ohne Karte ist die Platte immer deckend.

**Tempo:** „Genau“ zeigt das Signal des Autos. „Wie BMWs Tacho“ rechnet wie BMWs Anzeige etwas drauf (+2,5 % und
bis zu +1,5 km/h); das gilt für Zahl und Zeiger. Die Zahl springt an der Grenze x,5 nicht hin und her (sie wechselt
erst 0,1 km/h danach).

**Sparsam gezeichnet:** Text sind Textebenen des Cluster-Renderers. Drei Schriften des Kits gehen einmal als kleine
Atlanten hin (zusammen rund 220 KB), danach nur noch Zeichenketten. Das Tempo geht höchstens alle 100 ms und nur bei
einer neuen Zahl hin, die Karte alle 0,5 s und je Zeile nur bei neuem Text; der Balken ändert sich nur, wenn er um
einen Pixel wächst (keine Daueranimation im Renderer). Am PC: ein Takt 7 µs, eine Tempo-Meldung unter 0,1 µs, im
Mittel rund 3 Befehle je Sekunde an den Renderer. Lange Titel enden mit „…“, Zeichen ohne Glyphe werden auf den
Grundbuchstaben zurückgeführt (é → e).

**Braucht** einen Cluster-Renderer mit Textebenen (`hello` meldet `texts`); ohne ihn gibt es keine
Zusatzanzeigen (Hinweis im Protokoll), alles andere läuft wie bisher.

**Am PC ansehen:** `node kit/tools/m_cluster_car.js`, dann http://localhost:8794. Das ist der Auto-Simulator mit der
echten App; dort gibt es Knöpfe für Musik (spielen, Pause, nächster Titel, Cover an/aus; eigene abstrakte Testbilder
aus `kit/tools/m_cluster_covers`; seit 1.7.5 „CarPlay / Radio“: CarPlay meldet wie im Auto, BMW nur Interpret und
Album, das Cover als Datei), die BC-Taste, kaltes Öl und zu wenig Reifendruck. BMWs
Anzeige darunter ist nachgestellt (Digitaltempo und Widget an den Stellen, die Cockpit+ vermessen hat, Gang unten;
seit 1.7.7 das Verkehrszeichen gleich hinter „km/h“ wie im Auto, bis dahin stand es geraten weiter innen).

## Einstellungen

| Einstellung | Standard | |
|---|---|---|
| M-Anzeige im Kombi | Nur in Sport Individual | In allen Sport-Modi / Eigene Auswahl der Fahrmodi / Immer / Aus |
| Fahrmodi auswählen (bei eigener Auswahl) | Sport, Sport Individual, Sport Plus | Häkchen je Modus, auch Comfort/Adaptiv und Eco Pro |
| Drehzahlskala → Motor | Automatisch erkennen | oder Diesel / Benziner fest |
| Drehzahlskala bis | Auto | Auto (nach Motor bzw. rotem Bereich), 5, 6, 7, 8 (×1000 U/min) |
| Roter Bereich ab | Auto | Auto (Diesel 5000, Benziner 7000), 4 … 7,5; gelb 250 U/min davor |
| Bei Check-Control zurücktreten | Nie (Meldungen sind in der Mitte frei) | oder für 10–120 s ganz an BMW |
| Hintergrund außerhalb der Instrumente | durchsichtig | oder schwarz |
| Emblem oben in der Mitte | in der M-Anzeige | oder auch in BMWs Anzeige mit Karte (seit 1.8.7), oder aus (mit Schaltanzeige aus ist die Mitte dann wieder ganz frei) |
| Abstandstempomat | zeigen | oder aus (seit 1.8.7; seit 1.9.1 wie BMW über dem Digitaltempo und ein grüner Strich am Tacho) |
| Schaltanzeige | Felder unter dem Logo, blinken am Schaltpunkt | oder ohne Blinken, oder aus |
| Warmlauf wie BMW M | an | oder aus (seit 1.9.0: bei kaltem Öl gelb/roter Bereich und Schaltanzeige früher) |
| Öl gilt als kalt unter | 75 °C | 60–90 °C: Ende des Warmlaufs und „Öl noch kalt“ der Infokarte (seit 1.9.0 auch ohne Zusatzanzeigen einstellbar) |
| Startanimation beim Erscheinen | M-Logo und Zeigerausschlag (im Stand) | oder nur M-Logo, oder aus |
| Größe (Einpassung) | 116 % | 110–122 % |
| Lage seitlich / senkrecht | 0 / 0 px | ±12 px (seitlich + = nach außen, senkrecht + = nach unten) |
| Waze-Karte im Kombi | Nur in der M-Anzeige (Kartenfenster hinter den Instrumenten) | oder überall (auch in BMWs Anzeige, wenn nur der Fahrmodus nicht passt), oder aus |
| Unter der Karte | Schwarz (BMWs Anzeige scheint nicht durch, BMWs Kartenplatz wird gehalten) | oder durchsichtig (weder noch, wie bis 1.7.4) |
| Zusatzanzeigen im Kombi | Mit der Waze-Karte | oder immer in der M-Anzeige, oder aus |
| Digitaltempo über der Karte | an | oder aus (nur die Infokarte) |
| Infokarte rechts | Automatisch (Musik, kaltes Öl, Fahrt) | oder fest: Musik, Fahrt, Öl und Wasser, Reifendruck, Leistung (seit 1.9.0); oder aus |
| BC-Taste am Blinkerhebel blättert die Infokarte | an | oder aus |
| Hintergrund der Anzeigen | weicher Schatten | oder dunkles Glas, nur Rand, keiner |
| Tempo (Zeiger und Zahl) | Genau (Signal des Autos) | oder wie BMWs Tacho (+2,5 % +1,5 km/h) |
| Zeigerbewegung | flüssig (60 Bilder/s) | oder direkt |
| Demo auf diesem Bildschirm | Auto | nur der Bildschirm des Head Units, nie das Kombi |

## Signale

Drehzahl `CDS.statusEngineSpeed2` (×0,25), Tempo `Vehicle2.statusCarSpeed2` (×0,015625), Fahrzeugzustand `VehicleCondition`, Fahrmodus
`FES.statusFESVehicleDynamicSwitchHMI`, Check-Control `CheckControlMaster.basicList`, Motorart
`Vehicle2.statusVehiclePartType` (`typeEngine`).

Öl- und Wassertemperatur `CDS.statusEngineTemperature` (Warmlauf seit 1.9.0, Infokarte), Drehmoment
`FES.statusActualValueTorque2` (Leistungskarte, seit 1.9.0).

Nur für die Zusatzanzeigen (alle optional, nur mit „Zusatzanzeigen“ an): Reichweite und Schnitt
`KombiIF.statusRangeTankStatus`/`statusBordcomputerAverage`, Außentemperatur
`EnvironmentalInformation.ExteriorTemperature`, Reifendruck `TPMS.statusTyrePressure` und seit 1.9.6 der Solldruck
`TPMS.statusTargetTyrePressure` (beide alle 10 s), Musik
`HmiMediaState` (`HMI_CID`: `playerMetadata`, `trackProgress`, seit 1.7.2 `coverArt`) und CarPlay `MediaPlayer`
(`CarPlayMedia`: `currentItemMetadata`, `playerState`, seit 1.7.2 `currentItemTime`), seit 1.7.2 die BC-Taste
`Light.IndicatorSteeringColumn`/`IndicatorSteeringColumnComplete` (`operationColumnStalks`, Bit 0x40), seit 1.9.7
das Telefon `de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator.aggregatedCallState` (Instanz 1, wie
Cockpit+; von dort nur Name und Feld übernommen). Im Auto kommt der Zustand als Name: ohne Anruf „DISCONNECTED“
(QR-Log 16.12.2026); die Namen während eines Anrufs sind noch ungesehen. Die App versteht die naheliegenden
(„INCOMING“, „RINGING“, „CONNECTED“, „ACTIVE“, „DIALING“, „ON_HOLD“ …), eine Zahl (0 kein Anruf, 1 klingelt,
2 Gespräch, 3 wählt, 4 gehalten, wie Cockpit+) oder eine Hülle mit einem davon (`info.callOf`). Jeder Wechsel steht im
Protokoll („telefon: klingelt“, „telefon: Gespräch (mit Name und Nummer)“, „telefon: kein Anruf, Gespräch 71 s“), die
erste Meldung ganz („zusatz: erstes ConnectivityAggregator.aggregatedCallState …“), eine unlesbare auch. Klingelt oder
wählt es länger als 2 min ohne neue Meldung, gilt der Anruf als vorbei.

**Name und Nummer des Anrufers (seit 1.9.8):** Die Suche von 1.9.7 fand im Auto
`de.bmw.infotainment.connectivity.telephony.VoiceCall` mit den Instanzen `Call1` bis `Call9` und den Feldern `name`,
`number` (beide Text), `contactID`, `duration` und `multiparty`. Die App abonniert `name` und `number` von `Call1` bis
`Call3` (`info.VOICES`, in app.json optional). Es gilt die zuletzt geänderte Instanz; kommt der Name erst nach dem
Klingeln, steht er sofort auf der Karte. Im Gespräch überschreibt ein wartender zweiter Anruf den Gesprächspartner
nicht, und leert BMW die Felder vor dem Auflegen, bleibt der Name bis zum Ende stehen. Ins Protokoll kommt nur, dass es
einen Namen oder eine Nummer gibt („telefon: VoiceCall Call1 meldet einen Namen (12 Zeichen, Text)“), nie der Inhalt:
das QR-Log geht als Foto weiter. Im QR-Log vom 18.12.2026 (drei gewählte Anrufe, 2 bis 10 s) hatte die Karte weder
Name noch Nummer; die Zeilen vom Start fehlten, ob VoiceCall überhaupt etwas meldete, war nicht zu sehen. Seit 1.9.9
steht deshalb einmal „telefon: erste Meldung von VoiceCall (Call1 name, leer)“ (oder „mit Inhalt“) im Protokoll und nach
jedem Anruf, wie viele Meldungen seit dem letzten kamen und ob die Karte Name oder Nummer hatte: „telefon: kein Anruf,
Gespräch 10 s, VoiceCall 0 Meldungen, Karte ohne Name und Nummer“. Fehlt dem
Auto ein Feld, nimmt die Installation es heraus; dann fehlt nur das, wofür es da war.

**Abstandstempomat (Suche seit 1.8.4, Abo seit 1.8.6, Anzeige seit 1.8.7):** Für eine Anzeige wie bei BMW (im
Digitaltempo das Auto davor mit den Abstandsstrichen, am Tacho ein grüner Strich und das Wunschtempo)
fehlten die Namen der Schnittstellen; sie stehen nur im Katalog des Head Units (`/etc/oap/someip/someip-interfaces.json`,
4,7 MB, Schlüssel `datatypes`, `instanceIDs`, `interfaces`, `version`; 683 Schnittstellen, 7325 Datentypen).
`apps/m_cluster/accscan.js` liest ihn 20 s nach dem Start. Die Suche von 1.8.5 fand im Auto (QR-Log 7.12.2026):

- `de.bmw.infotainment.fasus.FASuS`, Feld `displayDriverAssistenceSystemLongitudinalGuidance` (Typ
  `FASuSTypes.DisplayDriverAssistenceSystemLongitudinalGuidanceWrapper`) mit `displayXCC`,
  `activeFunctionDriverAssistenceSystemLDM` (`KEINE_LAENGSDYNAMIKFUNKTION_AKTIV`, `XCC_AKTIV`, `SLD_AKTIV`,
  `HDC_AKTIV`, …), `displayRequestSpeed`/`valueRequestSpeed` (Wunschtempo), `displayGapChoice`/`displayGapChoiceMode`
  (Abstandsstufe), `displayGapInformation` (Fahrzeug davor), `displaySLD`, `displayHDC`, `statusISA2` und Prüfsumme/Zähler;
  das ist die Anzeige des Tempomaten im Kombi.
- `de.bmw.dass.GapVehicleAhead` (Abstand und Daten des Vordermanns, wie Cockpit+), dazu Typen des Display-Data-Servers
  (`LDMAccBars` `DISTANCE_1`…`DISTANCE_4_RUEKO`, `LDMSetSpeed`, `LDMSetSpeedColour` `ACTIVE_GREEN`/`INACTIVE_GREY`,
  `LDMIconId` `ACC_WITH_TARGET_OBJECT`/`ACC_WITHOUT_TARGET_OBJECT`, `LDMIconState`), vermutlich für das HUD.

Seit 1.8.6 abonniert die App FASuS immer (`apps/m_cluster/acc.js`, in app.json optional) und schreibt jede Änderung
des Werts ohne Prüfsumme und Zähler als „acc: {…}“ ins Protokoll (höchstens 60 je Fahrt, seit 1.9.9; vorher je Start der App, am 18.12.2026 war damit
schon die zweite Fahrt stumm), nach 30 s auch, ob die
Schnittstelle da ist. Statt der breiten Suche schreibt `accscan.detail` den Rohtext von FASuS und GapVehicleAhead,
ihren Eintrag in `instanceIDs` und die Datentypen, auf die sie verweisen (mit den Werten der Aufzählungen).

**Fahrzeug davor (Protokoll seit 1.9.7, Anzeige seit 1.9.8):** `displayGapInformation` stand in jedem Log auf
`KEINE_ANZEIGE_DER_AI`, auch hinter anderen Autos. **Gefunden (QR-Log vom 16.12.2026 mit 1.9.7, Fahrt hinter einem
Auto):** `de.bmw.dass.GapVehicleAhead` meldet es, auch ohne eingeschalteten Tempomaten.

| Feld | ohne Fahrzeug | mit Fahrzeug |
|---|---|---|
| `GapVehicleDrivingAhead` | `KEIN_ELEMENT_GEMESSEN`, Abstand 253 | `ELEMENT__GEMESSEN`, Abstand 252 (zu weit) oder der Wert, Art `ZWEISPURIGES_FAHRZEUG` oder `TYP_UNBEKANNT` |
| `DataFrontVehicle` | alle Zahlen 4093, ID 253 | `x` = 2 × Abstand, `y` und `vy` um 1500 (wohl die Null), `vx` um 1590 |

Einheiten, aus den Werten geschlossen und nicht bestätigt: Abstand in 0,2 m (100 bis 124 sind 20 bis 25 m bei 38 km/h),
`x` in 0,1 m, `vx` in 0,1 m/s über 1500. Gleichzeitig trug `displayXCC` (FASuS) das Bit 4 (60 und 2108 statt 56 und
2104), vermutlich BMWs „Fahrzeug erfasst“. `displayGapInformation` blieb dabei auf `KEINE_ANZEIGE_DER_AI`.

**Anzeige (seit 1.9.8):** Das Auto über dem Digitaltempo erscheint nur noch, wenn eins erfasst ist; sonst steht der
grüne Teppich allein da. Es steht nach seinem wirklichen Abstand näher oder weiter weg:

- **Platz** (`ahead.placeOf`, 0,5 bis 4,55): gemessen wie die Abstandsstufen in Sekunden. 1 bis 4 heißt genau im Abstand
  dieser Stufe, das Auto steht dann direkt am Ende des Teppichs mit so vielen Streifen. Näher rückt es über die Streifen
  nach unten und wird größer (höchstens 1,45-fach, näher geht es im Bild nicht), weiter weg wird es kleiner und steht höher.
- **Abstand der Stufen (seit 1.9.9):** 5 m und dazu 0,9 / 1,35 / 1,8 / 2,25 s (`GAP_0`, `GAP_S`). Stufe 3 stammt aus zwei
  QR-Logs, beide gleichmäßig hinter einem Auto: 16.12.2026 im Mittel 21,5 m bei 9 m/s, 18.12.2026 rund 60 m bei 110 km/h.
  **Die Stufen 1, 2 und 4 sind im gleichen Verhältnis geschätzt.** 1.9.8 rechnete 3 m und 1 / 1,5 / 2 / 2,5 s; bei 110 km/h
  stand das Auto damit knapp vor dem Ende des Teppichs (Platz 2,7 bis 2,9 statt 3).
- **Mehr als 50 m:** Dort steht `gap` auf 252, `x` zählt weiter (18.12.2026: 51 bis 71 m) und gilt. Kommt kein `x`, ist
  nur „weiter als 50 m“ bekannt; das Auto steht dann nie näher als am Ende des Teppichs.
- **Bewegung** (`Widgets.follow`, `_carSet`, `_carFade`): Es blendet in 250 ms ein und in 400 ms aus und folgt dem Abstand
  mit 350 ms Trägheit, gesendet nur bei Änderung. Den neuen Platz gibt `ahead.onPlace` höchstens alle 150 ms weiter. Reißt
  die Messung kurz ab, bleibt das Auto noch 0,8 s stehen. Ohne Übergänge (Einstellung „Zeigerbewegung“ direkt) sofort.
- **Dunkler Grund (seit 1.9.9):** Ohne Auto davor liegt er nur um den Teppich und läuft über ihm weich aus; mit dem Auto
  blendet der obere Teil mit ein. In 1.9.8 stand er auch ohne Auto als dunkler Fleck über dem Teppich.
- **Ohne Werte der Schnittstelle** (nicht da oder 2 s alt) entscheidet Bit 4 in `displayXCC`; das Auto steht dann am Ende
  des Teppichs.

- `apps/m_cluster/ahead.js` abonniert `de.bmw.dass.GapVehicleAhead` (in app.json optional) mit den drei Feldern aus
  dem Katalog im Auto (QR-Log 1.8.5): `GapVehicleDrivingAhead` (`statusMeasurement…`, `gap…`, `vehicleType…`,
  `qualifierFunction…`, `lampStatusVehicleDrivingAhead`), `DataFrontVehicle` (`frontVehicleGapX/Y`,
  `frontVehicleSpeedX/Y`, `frontVehicleObjectID`, `qualifierEventDataFunctionFrontVehicle` `EVENT_DATA_AVAILABLE` /
  `…_REDUCED` / `…_NOT_AVAILABLE`, `qualifierExtendedFunctionFrontVehicle`) und `DataFrontVehicleExtended`
  (`…ObjectType` `CAR_WITH_OR_WITHOUT_TRAILER`, `TRUCK_BUS_VAN`, `CYCLIST` …, `…StatusMove`, `…Width`). Ins
  Protokoll „vorne: …“ kommt mit kurzen Namen (`mess`, `gap`, `typ`, `q`, `x`, `vx`, `id` …) der erste Wert jedes
  Felds. Danach schreibt es nur mit eingeschaltetem Tempomaten: wenn ein Fahrzeug kommt oder geht, sonst höchstens alle
  15 s, etwa `vorne: 24,7 m, Platz 3,5 (gap 124, x 247) | ACC an, 3 Striche, Ziel ja, 35 km/h` („Ziel“ ist Bit 4 in
  `displayXCC`, zum Vergleich). Höchstens 40 kurze Zeilen je Fahrt (seit 1.9.9, `newDrive`; vorher je Start der App; bis
  1.9.7 80 lange, sie füllten das QR-Log), nach 30 s
  einmal, ob die Schnittstelle da ist und wie viele Werte kamen.
- Die Suche im Katalog (`accscan.ahead`, Zeilen „vorne-suche: …“, höchstens 40) ersetzte in 1.9.7 „acc-werte“ und
  nannte nur, was dafür zählt, das Wichtigste zuerst: die Werte von `displayGapInformation`; die Felder von
  GapVehicleAhead mit Typ und Zugriff (r Abfrage, s Benachrichtigung, w Setzen), die Teile ihrer Hüllen und die Werte
  ihrer Aufzählungen; welche Felder (`Schnittstelle.Feld`, bis drei Hüllen tief) BMWs Symbole fürs Fahrzeug davor
  tragen (`LDMIconId` mit `ACC_WITH_TARGET_OBJECT`, `AccSymHUD`, `DisplayDataServerTypes.ACC`,
  `SichtAbsichtTypes.Acc` mit `followingState`), höchstens zwölf; zuletzt die Teile dieser Typen. Die Reifensuche
  ist beantwortet (1.9.6) und schrumpft auf eine Zeile: welches Feld von TPMS den Solldruck trägt. Weil `accscan.js`
  neu ist, sucht die App im Auto einmal neu (im Stand, danach aus dem Datenordner).

**Solldruck der Reifen (Suche seit 1.9.0):** BMW zeigt im Fahrzeugstatus je Rad Ist- und Solldruck; die App kennt bisher
nur `TPMS.statusTyrePressure` mit den vier Istwerten (im Auto 2,1/2,1/2,2/2,2 bar, mehr Teile hat der Wert nicht).
Wo Solldruck und Warnung je Rad stehen, ist nirgends öffentlich. Darum schreibt `accscan.tyres` Zeilen
„reifen-suche: …“ ins Protokoll: den Rohtext der ganzen Schnittstelle `de.bmw.infotainment.vehicle.TPMS` mit
Instanzen und Datentypen (zwei Stufen), ihre Felder, und alle anderen Schnittstellen und Datentypen, deren Name oder
Felder nach Reifen klingen (tyre, tire, reifen, rdc, tpms, inflation, Solldruck …), höchstens 50 Zeilen. Mit diesem
QR-Log kann die Infokarte die Räder am Solldruck messen statt an den festen Grenzen 1,8 / 1,5 bar.

Das QR-Log mit 1.9.0 (8.12.2026, geparkt) zeigte nur das Ende dieser Suche: den Datentyp
`de.bmw.infotainment.vehicletypes.VehicleTypes.TyreParkSupervisionWrapper` mit `relRecommendedColdInflationPressureFrontAxle`
und `…RearAxle` (je UInt8, Vorgabe 255 = kein Wert), dazu `lastReceivedAmbientPressure`, `rDCSystemReferenceTemp` und
weitere. Das ist der empfohlene Kaltdruck je Achse; offen ist, in welcher Schnittstelle und welchem Feld er steht und
wie die Zahl zu lesen ist (vermutlich in Schritten wie die Istwerte). Seit 1.9.1 schreibt `accscan.tyres` darum das
Wichtigste zuerst und kurz (höchstens 40 Zeilen): je Schnittstelle die Felder, deren Datentyp nach Reifen klingt, als
`Schnittstelle.Feld: Typ (Instanz …)`, dann die Reifen-Typen mit ihren Teilen (`Name:Typ`), dann die Felder von TPMS
und anderer Reifen-Schnittstellen, zuletzt drei Zeilen Rohtext.

**Warum die Suchen bisher nie im QR-Log standen, und was 1.9.0 anders macht:** Das QR-Log nimmt nur das Ende des
Protokolls (128 kB, höchstens 8 Seiten, das Neueste zuerst). Die Suchen liefen einmal 20 s nach dem Start und waren
lang (1.8.5: 160 Zeilen, die Einzelheiten von 1.8.6 bis 110); im QR-Log von 1.8.6 fehlten sie darum ganz, es begann
erst mit der Fahrt. Seit 1.9.0 liest die App den Katalog 20 s nach dem Start und dann alle 30 min wieder, einmal je
Lauf, und schreibt kurz: „acc-werte: …“ (`accscan.values`, höchstens 40 Zeilen) nennt je Datentyp, auf den FASuS und
GapVehicleAhead verweisen, nur Kurznamen und Teile bzw. Werte der Aufzählung, also auch, welche Werte
`displayGapInformation` haben kann (offen: welcher „Fahrzeug davor“ meldet); danach die Reifensuche.

**Seit 1.9.5 nur einmal je Katalog:** Ein Lauf über die 4,7 MB dauert am PC gut 0,2 s (künstlicher Katalog derselben
Größe), im Auto also einige Sekunden, in denen die App steht: bis 1.9.4 alle 30 min, auch während der Fahrt (Zeiger
bleiben stehen und springen dann). Der Katalog ändert sich nur mit einem Update des Head Units. Jetzt sucht
`accscan.searchOnce` einmal, frühestens 20 s nach dem Start und nur im Stand (bis 3 km/h, sonst alle 10 s wieder
gefragt), und legt die Zeilen im Datenordner ab (`katalog_suche.json`), gültig, solange Größe und Zeit des Katalogs
und `accscan.js` gleich sind. Danach kommen die gemerkten Zeilen ohne Lesen ins Protokoll, nach dem Start und weiter
alle 30 min (fürs QR-Log). Die letzte Zeile nennt die Dauer des Laufs: „katalog: 4.7 MB in … ms durchsucht“ (im Auto
3,1 s für 4,9 MB).

**Seit 1.9.8 läuft die Suche nicht mehr:** Tempomat, Solldruck, Fahrzeug davor und Anrufer sind gefunden, und ihre Zeilen
machten ein Viertel des QR-Logs vom 16.12.2026 aus. `accscan.js` bleibt für die nächste offene Frage (der Aufruf steht als
Hinweis in `main.js`).

**Und warum das QR-Log von 1.9.0 trotzdem fast leer war (17 Zeilen, eine Seite):** Das QR-Log las nur die letzten
128 kB der Datei. BMWs SDK schreibt zu manchen Fehlern (etwa „openEntryState … INVALID_UUID“ beim Öffnen der App)
lange Speicherauszüge über viele Zeilen, die das QR-Log auslässt; sie füllten das Ende, so dass von der Suche nur die
letzten drei Zeilen übrig blieben. Seit 1.9.1 liest es 512 kB (`kit/runtime/qrlog.js`, `TAIL_BYTES`); die Seiten
bleiben höchstens 8.

Die Fahrten mit 1.8.6 (QR-Log 7.12.2026: ACC ein, Abstand verstellt, unterbrochen, Begrenzer, aus) und 1.9.3 (QR-Log
11.12.2026: viermal ACC ein, Wunschtempo und Abstand verstellt) zeigten die Werte:

| Teil | im Auto gesehen | gedeutet (`acc.decode`) |
|---|---|---|
| `activeFunctionDriverAssistenceSystemLDM` | `XCC_AKTIV`, `SLD_AKTIV`, `KEINE_LAENGSDYNAMIKFUNKTION_AKTIV` | ACC / Begrenzer / aus |
| `displayXCC` | 56; 48 kurz vor dem Ausschalten; 60 und 2108 hinter einem Auto; 2104 (= 2048 + 56) beim Setzen; 0 | Bit 8: regelt (fehlt bei 48: unterbrochen); Bit 4: vermutlich Fahrzeug erfasst (seit 1.9.8 `target`, zählt nur, wenn `ahead.js` keine Werte hat); 0: aus |
| `displayGapChoice` | 1.8.6: 6, 5, 4, 7, 6; 1.9.3: 4, 3, 2, 3, 2, 5, 4, 7, 6, 5, 4, 7, 6, 5, 4 beim Drücken der Abstandstasten, der ungerade Wert jeweils nur kurz vor dem geraden; auf 2 änderte ein Druck nichts; 0 bei Begrenzer und aus | seit 1.9.4 Striche = halber Wert, abgerundet (2 = 1 Strich, 8 = 4 Striche; der kurze Wert + 1 zählt schon zur neuen Stufe). Dass 6 drei Striche sind: am 7.12. blieb 6 stehen, BMWs Anzeige zeigte am 8.12. drei (Foto). 1.8.7 bis 1.9.0 rechneten Wert − 3, 1.9.1 bis 1.9.3 8 − Wert: beides falsch, der kurze Wert galt als eigene Stufe |
| `displayRequestSpeed` | 10 meist, 11 kurz beim Verstellen, 6 zusammen mit `displayXCC` 48 | 6: Wunschtempo grau |
| `valueRequestSpeed` | 1.8.6 abgeschnitten; 1.9.3: 1798, 3078, 2310, 1797, 2053, 2565, 5, 2821, 3078, 7, 3846; 0 aus | die km/h mit vertauschten Hälften: Bit 8…11 sind die unteren 4 Bit, Bit 0…7 die oberen (1798 = 0x706 → 0x67 = 103 km/h). Die Wippe belegt es: +1 km/h = +256, zum nächsten Zehner 88 → 90, zurück auf 80 = 5 (über 4096 hinaus). Seit 1.9.4 so gelesen (103, 108, 105, 87, 88, 90, 80, 91, 108, 112, 111), 5…250, sonst keine Zahl; 1.8.7 bis 1.9.3 lasen den Wert als km/h (meist keine Zahl, 5 und 7 als 5 und 7 km/h); seit 1.9.1 auch aus einer Struktur |
| `displayGapInformation` | immer `KEINE_ANZEIGE_DER_AI` | jeder andere Wert (außer `SIGNAL_UNBEFUELLT`, `RESERVIERT…`): Fahrzeug davor |
| `displaySLD`, `statusISA2` | 8 und `ISA_AKTIV_MANUELL` mit dem Begrenzer | (nur im Protokoll) |
| `displayGapChoiceMode`, `displayHDC` | immer `SIGNAL_UNBEFUELLT`, `KEINE_HDC_MINUS_ANZEIGE` | (nur im Protokoll) |

Seit 1.8.7 zeigt die App den Tempomaten (Einstellung „Abstandstempomat“, Standard an):

- **über dem Digitaltempo** (`widgets.js`, also überall, wo das eigene Digitaltempo über der Karte steht), seit 1.9.1
  nachgebaut nach einem Foto von BMWs eigener Anzeige (1.8.7 bis 1.9.0: ein kleines Symbol mit vier Strichen unter dem
  Tempo, die Platte wuchs dafür nach unten): das Auto davor von hinten, silbern mit Verlauf und Glanzlinie, dunkler
  Heckscheibe, roten Rückleuchten, Kennzeichen, Rädern und Schatten; darunter ein dunkelgrüner Teppich in Perspektive
  mit so vielen hellgrünen Streifen, wie die Abstandsstufe sagt (1 bis 4, zu uns hin größer; der Teppich ist so lang
  wie die Streifen und wächst von unten nach oben: unten an der Linie steht er fest, mit jeder Stufe kommt oben ein
  Streifen dazu; bis 1.9.7 stand das Auto immer gleich darüber, seit 1.9.8 nach seinem wirklichen Abstand und nur, wenn
  eins erfasst ist (oben, „Fahrzeug davor“); in den ersten Bildern von 1.9.1
  wuchs er vom Auto nach unten; seit 1.9.2 gleitet der Teppich beim Umschalten in 360 ms weich zur neuen Stufe,
  der nächste Streifen schiebt sich dabei über den oberen Rand herein; ohne Übergänge (Einstellung „Zeigerbewegung“
  direkt), beim ersten Zeigen und nach „LIM“ sofort); dahinter ein weicher dunkler Grund (aus mit „Hintergrund:
  keiner“). Darunter auf der Oberkante der Platte eine helle Linie mit kleinem Absatz wie bei BMW. Unterbrochen alles
  grau, beim Begrenzer „LIM“ statt des Autos (weiß, unterbrochen grau). Auto und Teppich stehen mittig über dem Tempo
  (auf der Mitte des Tachos, Standard x 443–587, y 254–378), ganz unter Wazes oberem Streifen. Das Wunschtempo stand
  in den ersten Bildern von 1.9.1 grün rechts neben dem Teppich; jetzt steht es wie bei BMW am Tacho (unten). Das Auto
  ist seit dem Nachbau gezeichnet wie BMWs Bild: von hinten und leicht von oben, helles Dach, dunkle Heckscheibe mit
  gespiegeltem Himmel und dritter Bremsleuchte, Rückleuchten in L-Form mit leuchtender Linie und rotem Schein,
  Glanzlinien, Kennzeichen, Reflektoren, Diffusor mit zwei Endrohren, Spiegel, Räder und Schatten. Effektebenen
  `FS_ACC` (144 × 124 px, gezeichnet im Maß 120 × 104; Uniforms `u_bars`, `u_bc`, `u_pc`, `u_cc`, `u_cf`, `u_bg`, `u_car`) und
  `FS_ACCLINE` (`u_lwh`, `u_lc`), eine Textebene („LIM“);
- **am Tacho der M-Anzeige** (`shader.js`, Uniform `u_acc` nur des Tachos, `accMark`): seit 1.9.1 ein grüner Strich wie
  bei BMW (vorher ein kleines Dreieck): vom Ring 20 px quer über das Band nach innen, 4,6 px dick, rund abgeschlossen,
  mit etwas Schein, grün / grau / weiß (Begrenzer); der Zeiger läuft darüber. BMW regelt auf das
  angezeigte Tempo (wie BMWs Tacho); zeigt der Zeiger das genaue Signal („Tempo: Genau“, Standard), steht die Marke
  um diesen Vorlauf tiefer (bei 120 etwa bei 115,6), so decken sich Zeiger und Marke beim Halten des Tempos. Mit „Wie
  BMWs Tacho“ steht sie genau auf dem Wunschtempo. Gesendet nur bei Änderung (`acc.onChange` → `kombi.accNow`, dazu
  im 250-ms-Takt). Seit 1.9.3 gleitet sie beim Verstellen des Wunschtempos in 300 ms weich zur neuen Stelle (eigener
  Takt mit 30 Schritten je Sekunde, `_accStep`; kommt dabei ein neues Ziel, geht es von der jetzigen Stelle weiter);
  sofort beim ersten Wunschtempo, beim Wechsel zwischen Tempomat und Begrenzer, beim Aus, wenn die Instrumente nicht
  zu sehen sind, und mit „Zeigerbewegung“ direkt;
- **das Wunschtempo am Tacho** (seit 1.9.1, wie im Foto von BMWs Anzeige, wo „108“ grün neben dem Strich steht und die
  Skalenziffer 100 dafür fehlt): die Zahl in der Schrift der Skalenziffern und so hoch wie sie (21 px in
  Zeichenkoordinaten, 24 px bei Standard-Einpassung), grün / grau / weiß wie der Strich, auf dem Ring der Ziffern beim
  Winkel des Strichs (Abstand zu C zwischen den Nachbarziffern eingeschoben; `shader.accLabel`). Eine eigene Textebene
  der M-Anzeige (`cluster.js`, Schrift aus `mfont.atlas`, nur mit einem Renderer, der Text kann; erscheint und geht
  mit den Bildebenen). Skalenziffern, die die Zahl berühren würde (mit 4 px Abstand; höchstens zwei), blendet der
  Shader samt der feinen Linie von ihrer Kerbe aus (`u_hd0`/`u_hd1`: Kasten, `u_hl0`/`u_hl1`: Linie; die Kerbe bleibt):
  dort gilt die Fläche gleich daneben, auch ihre Deckkraft über der Karte. Bei 120 steht die Zahl genau an der Stelle
  der „120“, bei 108 passt sie zwischen „90“ und „120“, ohne etwas zu verdecken. Ohne Text im Renderer gibt es keine
  Zahl und es verschwindet keine Ziffer. Seit 1.9.3 gleitet die Zahl mit dem Strich; sie zeigt dabei schon das neue
  Tempo, und verdeckte Skalenziffern folgen der Stelle (eine Ziffer, über die sie hinweggleitet, ist nur so lange weg).

Das Protokoll schreibt seit 1.8.7 kurze Namen mit dem Wunschtempo vorn und die Deutung dahinter, etwa
`acc: {"v":120,"req":10,"xcc":56,"ldm":"XCC_AKTIV","gap":6,…} = ACC aktiv 120, 2 Striche` (höchstens 280 Zeichen,
passt ins QR-Log). Im Auto-Simulator: Karte „Abstandstempomat“ (regelt, unterbrochen, Begrenzer, aus; Wunschtempo
±10, Abstandstaste wie im Auto: der Wert zählt herunter, die Striche 1, 2, 3, 4, 1 …; Fahrzeug davor
an/aus und sein Abstand in Metern, seit 1.9.8 mit den Werten, wie sie im Auto kamen).

## Im Auto noch ungetestet

Am PC geprüft: Geometrie und Einpassung (gegen BMWs Rahmen aus dem Foto), Schrift, Texturen, Shader-Text, alle
Befehle an den Cluster-Renderer (gegen eine Attrappe seines Clients), die Sicherheitsregeln, Node 8, der Shader per
WebGL im Browser, seit 1.7.0 alles zusammen im Auto-Simulator (`kit/tools/m_cluster_car.js`, echte App gegen eine
Nachbildung des Renderers). **Nicht** geprüft, weil es nur im Auto geht:

- **Werkzeuge auf `a4bb63c` (Cluster-Renderer 0.9.1014, Maps on cluster 0.17.1002):** ob die Karte im Kombi
  mit dem neuen Bremsen beim Hochladen seltener verschwindet und nach einem `Stream lost` von selbst zurückkommt, und
  ob sie mit unserer Größe 1632 × 720 nicht unnötig langsam wird (das Bremsen ist für die kleinere Karte des Originals
  abgestimmt; im Log und in `stages.txt` nachsehen). Ob die Kartenfarben und die gleiche Ansicht auf beiden
  Bildschirmen mit unserer Größe gehen, nur wenn sie in der App Maps on cluster eingeschaltet werden.
- **Werkzeuge auf `2cafdd6` (Cluster-Renderer 0.9.1007, Maps on cluster 0.16.1006):** ob die Karte im Kombi mit
  dem neuen Schreiben nur der Änderungen gleich scharf und flüssig bleibt, die Maske weiter sitzt und die CarPlay-Musik
  ruhiger läuft.
- **Werkzeuge auf `b2472d1` (Maps on cluster 0.16.1003):** ob die CarPlay-Musik mit der Karte im Kombi nicht
  mehr stockt (Handy schickt die Karte mit höchstens 30 Bildern je Sekunde; nach dem Update CarPlay einmal neu
  verbinden oder das Head Unit neu starten).
- **Werkzeuge auf `1ab584a` (Cluster-Renderer 0.9.1004, Maps on cluster 0.16.1001):** ob die Karte nach einem
  Neustart des Head Units nicht mehr schwarz bleibt, ob Roberts neues Wiederherstellen des Kartenplatzes mit unserem
  Halten der Karte (`host` mit Maske) zusammenpasst, und ob der Abbiegehinweis vom Handy in BMWs Anzeige (Karte „Nur
  in der M-Anzeige“) mit unserer Größe 1632 × 720 richtig sitzt.
- **1.9.10, BMWs Zielführung:** eine Route in BMWs eigener Navigation starten, während die Waze-Karte in der
  M-Anzeige liegt: ob BMWs Karte mit der Route nach höchstens etwa einer Sekunde im Fenster steht und nach dem Ende
  der Route die Waze-Karte zurückkommt (QR-Log „kombi: BMWs Zielführung …“). Ob Maps on cluster das im Auto so meldet,
  ist nur aus seinem Quelltext bekannt.
- **1.9.9, Abstand der Stufen und Anrufer:** ob das Auto beim Folgen auf Stufe 3 jetzt genau am Ende der Streifen steht,
  und auf den Stufen 1, 2 und 4 (geschätzt) auch: am besten jede Stufe eine Weile gleichmäßig hinter einem Auto fahren,
  dann das QR-Log. Bei einem Anruf, am besten einem eingehenden: was „telefon: … VoiceCall …“ nach dem Auflegen sagt.
- **1.9.8, Auto nur bei erkanntem Fahrzeug:** ob das Auto über dem Tempo erscheint und verschwindet wie der Verkehr davor
  (auch wenn die Messung flackert). Gesehen am 18.12.2026 (QR-Log): `x` zählt über 50 m weiter, „Ziel ja/nein“ passt
  zur Messung; auf Stufe 3 stand das Auto bei 110 km/h knapp vor dem Ende des Teppichs (seit 1.9.9 neu eingestellt).
- **1.9.8, gerade Kante und Anrufer:** ob die Karte oben in BMWs Anzeige jetzt sauber gerade endet (Comfort,
  „überall“; auf dem Foto vom 18.12.2026 im Stand sauber gerade), ohne grauen Zipfel, Spalt oder Flecken unter der Linie, und ob „200“, „260“, „5“ und „6“ ganz zu lesen sind; ob
  das etwas stärker verdeckte innere Ende des Zeigers oberhalb von etwa 180 km/h stört. Ob bei einem Anruf die Karte
  kommt, mit Name und Nummer aus `VoiceCall`: am besten angerufen werden, annehmen, kurz halten, auflegen, dann das
  QR-Log („telefon: …“). Ob BMWs eigene Anrufkarte im Kombi daneben auftaucht. Der Ring beim Klingeln ist die erste
  Animation der App in Schleife (`loop` im Renderer).
- **1.9.7, Startanimation nebenbei:** im QR-Log vom 16.12.2026 4,6 s in 61 Scheiben, die längste 215 ms. Ob dabei etwas
  sichtbar ruckelt und ob die Animation beim ersten Mal ganz läuft. Die Einheiten von `GapVehicleAhead` (siehe oben).
- **1.9.6, Solldruck und nebenbei gerechnet:** ob das Auto `statusTargetTyrePressure` unter diesem Namen hat (sonst
  im Log „this unit has no … statusTargetTyrePressure“, alles wie bisher) und welche Skala die App nimmt (Zeile
  „zusatz: Solldruck …“: sie muss zum Reifendruckschild in der Tür passen); wie lange das Rechnen nach dem Update im
  Auto dauert („Bilder nebenbei gerechnet (… ms in … Scheiben, längste … ms)“; die längste Scheibe sollte deutlich
  unter einer halben Sekunde liegen) und ob Menü, Karte und Musik dabei flüssig bleiben.
- **1.9.5, schneller und ohne Hänger:** wie lange das Anlegen nach dem Update im Auto dauert („Ebenen angelegt (… ms,
  … neu gerechnet)“, bisher 10–12 s, erwartet etwa die Hälfte); wie lange die eine Suche im Katalog dauert („katalog:
  … MB in … ms durchsucht“) und ob danach nach jedem Start die gemerkten Zeilen kommen; ob die Startanimation beim
  ersten Mal von Anfang an läuft (Zeiger ganz hoch, Logo von klein auf).
- **1.9.4, Wunschtempo und Abstandsstriche:** das Wunschtempo ist aus der Wippe sicher abgeleitet (siehe die Tabelle
  oben); ob Zahl und Strich am Tacho jetzt BMWs Wunschtempo zeigen, nur im Simulator gesehen. Unsicher ist die Richtung
  der Striche: 2 ist ein Ende, belegt ist aber nur über die Fahrt vom 7.12. und das Foto vom 8.12., dass 6 drei Striche
  sind (falls der Abstand dazwischen verstellt wurde, wäre es umgekehrt: 2 = 4 Striche). Bitte im Auto: ACC ein, den
  Abstand ganz klein und ganz groß stellen und BMWs und unsere Striche vergleichen.
- **1.9.3, Gleiten des Wunschtempos am Tacho:** dafür gehen 30-mal je Sekunde `u_acc`, bei Bedarf `u_hd0`…`u_hl1`
  und die Lage der Textebene an den Renderer; ob Strich und Zahl im Auto gleichmäßig zusammen gleiten.
- **1.9.2, Gleiten der Abstandsstufe:** die App schickt dafür 30-mal je Sekunde einen Zwischenwert von `u_bars` (wie
  beim Wachsen der Platte); ob der Renderer das im Auto ohne Ruckeln zeigt.
- **1.9.4, Tempo groß ohne Tempomat:** das Gleiten zwischen groß und klein schickt je Schritt eine neue Schriftgröße
  (`textStyle size`) an die Ziffern und km/h; bisher änderte die App eine Schriftgröße nur einmal (langer Titel). Ob der
  Renderer das im Auto ohne Flackern zeigt.
- **1.9.1, Tempo kleiner und tiefer (seit 1.9.4 nur mit Tempomat):** ob BMWs eigenes Digitaltempo an der alten Stelle
  (Grundlinie y 401) ganz unter der Karte bleibt (die Karte deckt dort, im Simulator ja) und ob 90 px im Auto gut
  lesbar sind.
- **1.9.1, Wunschtempo am Tacho:** die Schrift der Skalenziffern als Schrift einer Textebene (`mfont.atlas`) war im
  Auto bisher nie in Gebrauch, nur im Simulator gesehen; ebenso das Ausblenden der verdeckten Skalenziffer samt Linie
  (Shader, im Simulator per WebGL). Bitte im Auto: ACC ein, Wunschtempo verstellen (etwa 108, 120, 130).
- **1.9.1, Tempomat wie BMW und Strich am Tacho:** nur im Simulator gesehen (Shader dort per WebGL kompiliert); ob Auto
  und Streifen im Kombi scharf genug und gut lesbar über Wazes heller Karte sind, und ob das Bild oben links im
  Kartenfenster frei von Wazes eigenen Hinweisen bleibt. Der Strich erscheint nur, wenn `valueRequestSpeed` ein
  Wunschtempo liefert (seit 1.9.4 richtig gelesen, siehe die Tabelle oben; im QR-Log steht der Rohwert in den Zeilen
  „acc: {"v":…“ vorn, das gelesene Tempo am Ende).
- **1.9.1, QR-Log und Reifensuche:** ob mit 512 kB jetzt die Zeilen „acc-werte“ und „reifen-suche“ ankommen und wie lange
  das Erzeugen der Seiten auf dem Head Unit dauert.
- **1.9.0, Warmlauf:** ob die Öltemperatur im G42 schon kurz nach dem Start kommt (sonst bleibt der Bereich bis dahin
  normal) und ob die Bildebene des Bereichs neue Pixel ohne Flackern übernimmt (im Simulator ja); ob die Stufen sich
  beim Diesel gut anfühlen (kalt Schaltanzeige ab 2250, Schaltpunkt 3500; nicht im Auto gefahren).
- **1.9.0, Reifendruck als Bild und größere Karte:** nur im Simulator gesehen; ob Auto und Räder im Kombi scharf
  genug sind und ob die feste Grenze 1,8 bar zum Solldruck des G42 passt (vorn und hinten oft verschieden).
- **1.9.0, Leistung:** ob `FES.statusActualValueTorque2` im G42 kommt und mit ×0,5 −1023,5 stimmt (Skalierung aus dem
  Kit, im Auto mit dieser App nicht gesehen); die Karte erscheint nur mit Drehmoment. Ob die Bänder im Kombi so
  flüssig laufen wie im Simulator (dort bis 30 Bilder je Sekunde für die Füllung) und ob das Signal oft genug kommt.
- **1.8.7, Abstandstempomat:** ob `valueRequestSpeed` wirklich das Wunschtempo in km/h ist (seit 1.9.4 geklärt: ja, mit
  vertauschten Hälften; im QR-Log 1.8.6
  abgeschnitten; das Protokoll von 1.8.7 zeigt es vorn); welcher Wert von `displayGapInformation` „Fahrzeug davor“
  meldet (in der Fahrt mit 1.8.6 nie ein anderer als `KEINE_ANZEIGE_DER_AI`; vielleicht steckt es in `displayXCC`, das
  einmal 60 statt 56 war); ob die Marke im Auto an der richtigen Stelle steht (Annahme: BMW regelt auf das angezeigte
  Tempo); wie das Symbol und die Marke im Auto aussehen (nur im Simulator gesehen, Shader dort per WebGL kompiliert).
- **1.8.6, Abstandstempomat:** FASuS liefert im Auto Werte (QR-Log 7.12.2026); die Werte der Aufzählungen aus dem
  Katalog standen nie im QR-Log (zu früh, zu lang); seit 1.9.0 kurz als „acc-werte“, alle 30 min wiederholt.
- **1.9.0, Suchen im Katalog:** ob „acc-werte“ und „reifen-suche“ im QR-Log ankommen und wie lange ein Lauf auf dem
  Head Unit dauert (4,7 MB JSON lesen, alle 30 min; im Simulator gibt es den Katalog nicht).
- **1.8.7, Karte in BMWs Anzeige:** ob BMWs Zeiger durch den längeren Saum gut zu sehen sind (die Länge der Zeiger,
  110–120 px, ist aus den Fotos geschätzt).
- **1.8.7, Emblem in BMWs Anzeige:** ob dort oben in der Mitte nichts von BMW liegt, das es verdeckt (im Foto der
  Comfort-Anzeige ist die Stelle frei), und ob es beim Wechsel der Fahrmodi wirklich ohne Flackern stehen bleibt.
- **1.8.6, Karte in BMWs Anzeige:** ohne die Tasche unten mit 1.8.6 im Auto gesehen; weiter offen, ob BMWs Meldungen
  und die Symbole der Assistenten darüber ganz frei bleiben.
- **1.8.3, Karte in BMWs Anzeige:** ob der Renderer neue Pixel der Maske beim Wechsel der Ansicht gleich übernimmt
  (im Simulator ja).
- **1.8.3, Ruhenadel:** ob der kleine Keil neben der 0 (`geometry.needleM`, Lage aus dem Nachtfoto mit ~5 px Rand)
  BMWs orange Nadel ganz abdeckt, auf beiden Seiten.
- **1.8.2, Kartenbild:** ob die App (Nutzer von OAP) `/run/waze-on-cluster/status.json` im Auto lesen darf (laut
  Maps on cluster für alle lesbar; sonst steht „Maps on cluster: keine Statusdatei“ im QR-Log und es bleibt wie bis
  1.8.1) und ob „showing“ mit echtem Handy zuverlässig kommt und beim Trennen wechselt (im Simulator geprüft).
- **1.8.1, Albumcover:** Stücke des Covers dürfen jetzt in anderer Reihenfolge kommen (erst wenn jedes Byte da ist,
  wird gelesen), und PNG-Cover werden wie JPEG in kurzen Zeitscheiben gelesen (vorher am Stück, die Zeiger konnten
  kurz hängen). Ob BMW die Stücke im Auto überhaupt durcheinander schickt, ist offen.
- **1.8.0, Schaltanzeige:** ob der Renderer die kleine Effektebene ohne Texturen annimmt und kompiliert (im
  Simulator per WebGL geprüft; sonst steht „kombi: Schaltanzeige nicht angelegt“ bzw. ein Shaderfehler im QR-Log,
  die Instrumente laufen dann weiter); ob die Schwellen sich gut anfühlen (Diesel 3500–4750, nicht im Auto
  gefahren); ob BMW in der Mitte zwischen y 115 und 148 etwas zeigt, das dort jetzt nicht mehr frei ist (bis 1.7.7
  gehörte der Streifen zur freien Mitte; was BMW dort zeigen kann, ist nicht geprüft; sonst „Schaltanzeige: Aus“);
- **1.7.7, Kartenfenster unten, schwarze Seitenfläche:** ob der größere untere Bogen im Auto gut zu den Ziffern
  passt und BMWs Verkehrszeichen ganz frei bleibt (seine Lage ist aus den Fotos geschlossen, nicht vermessen); ob die
  Seitenfläche mit Karte im Auto wirklich schwarz wirkt (der Shader rechnet das, die GPU des Head Units muss die
  Marke in `u_veil` genau lesen; sonst bliebe sie grau wie 1.7.6); ob nach 20 s ohne Bild BMWs Mitte sauber
  zurückkommt;
- **1.7.6, Kartenfenster, Zeiger, Navigation:** ob das neue Fenster (gerade, runde Seiten, weich) im Auto so liegt
  wie skizziert und der Zeiger bei 0 auf der gezeichneten Linie; vor allem, ob der Renderer unsere Bildebene auf
  `map` neben der Karte in unserem Fenster annimmt, ob die Route dann bei Zielführung im Fenster erscheint und
  BMWs Navigation weg bleibt (QR-Log: „kombi: Kartenplatz …“ während einer Zielführung). Wenn das Fenster dabei
  schwarz bleibt oder hängt: „Unter der Karte: Durchsichtig“;
- **1.7.5, Unterlage:** ob der Renderer im Auto die Karte wirklich über die `exclusive`-Unterlage legt (so steht es
  in seinem Protokoll, und so zeichnet es der Simulator nach). Wenn nicht, ist das Kartenfenster schwarz; dann
  „Unter der Karte: Durchsichtig“. Ebenso, ob die App die Cover-Datei von CarPlay unter `/tmp` lesen darf (sonst
  steht der Grund im QR-Log) und wie sich der Trend der Zeiger im Auto anfühlt;
- **1.7.4:** Mit 1.7.4 erscheinen Tacho und Drehzahlmesser im M-Layout im Auto (QR-Log: alle Ebenen „shown“,
  `u_fade` 1). Musik, Cover und Spielzeit kamen in anderen Formen als erwartet (`{ stringValue }`, Zahlen als Text,
  Cover als Datei); das liest 1.7.5. Nicht lösbar:
  Über BMWs eigener Anzeige liegt unsere Karte über BMWs Zahlen; andere Apps legen die Karte unter BMWs Skala,
  dorthin kommt eine App über den Cluster-Renderer nicht;
- **1.7.3, Übergänge:** ob der Renderer im Auto die Deckkraft (`opacity`) auch für Text-, Bild- und Effektebenen
  beachtet und ob 30 Meldungen/s während eines Übergangs flüssig ankommen. Beachtet er sie nicht, erscheinen die
  Anzeigen wie bis 1.7.2 sofort, sonst ändert sich nichts. Ebenso, ob die kleinere Titelschrift (`textStyle` mit
  `size`) im Auto auf derselben Grundlinie steht;
- **1.7.2, Cover und BC-Taste:** ob BMW das Cover wirklich so in Stücken schickt (Felder `coverArt`, `offset`,
  `totalSize`, `coverArtId`, `trackId`, `sink`; als Buffer oder Zahlenliste) und ob es auch für CarPlay kommt; ob
  die Bildebene im Renderer die Transparenz der runden Ecken so zeigt wie der Simulator; wie lange ein Cover auf
  der CPU des Head Units braucht (am PC 4–30 ms, in Häppchen); ob die Bitmaske des Blinkerhebels (BC-Taste 0x40)
  im G42 stimmt und ob beide Felder kommen; ob `MediaPlayer.currentItemTime` die Zeit in s oder ms meldet. Die
  Feldnamen stammen aus dem quelloffenen Cockpit+ (übernommen sind nur die Namen, kein Code);
- **1.7.0, Zusatzanzeigen:** ob der Renderer im Auto Textebenen (`font`/`text`) so zeichnet wie der Simulator
  (Schärfe, Lage der Grundlinie); ob die Signale so kommen wie angenommen: Musik über `HmiMediaState` (Instanz
  `HMI_CID`, Zeit in s oder ms) und CarPlay über `MediaPlayer` (`CarPlayMedia`), die Einheiten von `KombiIF`
  (Verbrauch, Schnitt) und `TPMS` (bar, psi oder kPa); ob Tempo und Infokarte wirklich genau auf BMWs Digitaltempo
  und Widget liegen (Lage von Cockpit+ übernommen) und ob BMWs Digitaltempo dort auch im M-Layout steht; ob die Anzeigen wirklich
  neben den eigenen Hinweisen von Waze liegen (der sichere Bereich ist angenommen); ob BMWs Digitaltempo mit „Immer“
  stört;
- **1.7.0, Karte überall:** ob die kleine durchsichtige Ebene den Renderer die Karte in BMWs Anzeige halten lässt;
  wie die Karte über BMWs Bögen und Innenflächen in Comfort und Eco Pro wirkt; ob „Wie BMWs Tacho“ zu BMWs Nadel
  passt;
- **1.7.0, Emblem:** ob es 24 px höher (sichtbar y 57–94) klar frei steht und nichts von BMW oben in der Mitte
  verdeckt;
- ob die Einpassung im Auto auf den Pixel sitzt (das Foto war schräg; dafür die Feinjustage);
- ob der Shader auf der GPU des Kombis kompiliert und schnell genug ist (zwei Effektebenen über je 760 × 705 px);
- **1.5.0:** wie flüssig die Zeiger mit dem eigenen Takt der App wirken (ob `setInterval` von 16 ms im Head Unit
  gleichmäßig läuft und der Renderer jedes gesetzte `u_nd` im nächsten Bild zeigt); was die rund 100 Befehle je
  Sekunde den Renderer kosten;
- **1.5.0, Waze-Karte:** ob die Karte mit den Fassungen von Cockpit+ wirklich 1:1 kommt (die Lage ist von Cockpit+
  übernommen, dessen FullView im Auto läuft; mit unseren Instrumenten darüber nicht gesehen), ob Cockpit+ im Modus
  „native“ die Fläche wirklich frei lässt, ob der weiche Rand (`mask_mode` 1) zu unseren Bögen passt; ob der Renderer die Karte in die Fläche `panel` holt und sie hinter den Instrumenten zeigt
  (die Schnittstelle ist neu, `host`/`hosting` nur aus der Doku des Renderers bekannt); ob die Karte in der Mitte
  gut lesbar ist und wie viel von BMWs Mitte (Digitaltempo, Verkehrszeichen) dann fehlt; ob die Cut-outs links und
  rechts auch die Karte freihalten (sie liegt dort ohnehin nicht); ob die 20-s-Pause bei Check-Control zuverlässig
  kommt;
- **1.5.1, Kartenmodus:** wie die durchsichtige Seitenfläche mit echter Karte wirkt (am PC nur mit einer
  nachgemachten Karte im Browser gesehen); ob `hosting` live im Auto zuverlässig kommt (sonst bleibt die Fläche
  dunkel und die Karte nur außerhalb sichtbar); ob der weiche Rand des Renderers (`mask_mode` 1) mit unserem Saum
  doppelt dunkel wirkt; ob nach dem Deinstallieren der App Cockpit+ die Werkzeuge bleiben und ob ohne `cockpit-fullview`
  Waze wieder eigene Felder (Tempo, Abbiegehinweis) auf die Karte zeichnet;
- **1.6.0, eigene Werkzeuge und Kartenfenster:** der Bau selbst (bisher nur der Patch gegen den Stand von upstream
  geprüft, die geänderten C++-Dateien per `g++ -fsyntax-only`, die Shader der Maske per WebGL im Browser; die Tests
  des Renderers und `make target` liefen noch nicht); ob die Shader der Maske auf der GPU des Head Units
  kompilieren; ob die Maske im Auto genau auf den Ring passt; ob CarPlay/Android Auto 1632 × 720 mit dem sicheren
  Bereich annehmen (Android Auto skaliert evtl. anders); ob Maps on cluster wegen der anderen Größe als 1088 × 480
  „Update nötig“ meldet; wie stark die Karte im Modus von BMW (M-Anzeige verborgen) ohne den Zoom-Patch von
  Cockpit+ verkleinert wirkt; ob der Store die Werkzeuge aus `tools/` so installiert wie erwartet;
- **1.5.0:** ob der Zeiger in Richtung der grauen Linien im Auto gut zu den Strichen passt, und ob unten zwischen 0 und
  30 nichts mehr von BMW herausschaut (Abdeckung bis 4 px unter die Unterkante);
- **1.5.0:** ob der Zwischenspeicher im Datenordner geschrieben werden darf (sonst nur eine Warnung im Log, die App
  rechnet dann bei jedem Start) und ob der erste Wechsel in die M-Anzeige jetzt ohne Haken kommt;
- ob die neue Seitenfläche BMWs Fläche in jedem Fahrmodus ganz abdeckt (kein grauer oder oranger Saum an der
  schrägen Kante) und ob ein dreistelliges Digitaltempo die Kante berührt (BMW schreibt es auf seine Fläche, die
  App deckt dort ab);
- ob das Verkehrszeichen unten und BMWs Unterkante mit Stufe jetzt ganz frei sind und „1/min x1000“ zweizeilig unter
  der 0 gut lesbar ist;
- was das graue Symbol rechts neben „330“ ist, das jetzt abgedeckt wird (im Foto im Stand zu sehen);
- ob BMWs Nadel innen nicht doch ein Stück aus dem Ring herausragt (Zeigerlänge aus dem Nachtfoto; in Ruhestellung
  ragte sie unten neben der 0 heraus, seit 1.8.3 deckt das ein Keil ab);
- wie der G42 Sport Individual meldet (Comfort und Sport sind aus den Logs bekannt) und ob es am Namen erkannt wird;
  sonst den Chip einmal lang drücken. Bis das klappt, zeigt der Standard „Nur in Sport Individual“ die M-Anzeige
  nicht (dann „Immer“ wählen);
- ob Chips und Kacheln auf dem Touchscreen und mit dem iDrive-Knopf ankommen und lang drücken klappt (sonst ganz
  unten in den Einstellungen „Fahrmodus anlernen“);
- ob BMWs Unterkante im Auto genau auf dem Ring der App liegt (sonst ein kleiner Absatz);
- ob der Renderer des Kombis `u_fade` so animiert wie die Zeiger (Überblenden) und ob das Blinken der Schaltanzeige
  (ein Uniform alle 125 ms) gleichmäßig ankommt;
- die Startanimation: ob der Renderer neue Bilder des Emblems 20× je Sekunde annimmt (dafür setzt die App die
  Bildrate der Bildebene kurz auf 20, unbekannt ob der Renderer das per `set` kennt) und wie flüssig der
  Zeigerausschlag läuft;
- ob `Vehicle2.statusVehiclePartType` im G42 den Diesel als `typeEngine` meldet (bis dahin: „Motor: Diesel“ fest
  einstellen); wie die Diesel-Skala bis 6 im Kombi wirkt;
- ob das neue Layout (Ziffern, graue Linien, Schattenband nach dem G42-Foto) im Auto genau auf BMWs Skala liegt;
- wie das Emblem im Kombi wirkt und ob BMW im G42 oben in der Mitte (y 41–111) etwas zeigt, das es verdeckt
  (Check-Control-Symbole, Fahrerassistenz); falls ja: Emblem aus oder „Bei Check-Control zurücktreten“ einstellen;
- ob alle Kontrollleuchten außerhalb der Bögen liegen (gesehen nur die Parkbremse rechts) und jede Check-Control-
  Meldung ganz in der freien Mitte bzw. im durchsichtigen Teil liegt (ragt eine in den Ring, deckt ihn die App dort;
  dann „Bei Check-Control zurücktreten“ einstellen);
- ob `CheckControlMaster.basicList` im G42 neue Meldungen so meldet wie in DTC Scanner gesehen;
- die Prüfung „Drehzahl kommt nicht mehr“ (könnte bei sehr ruhigem Leerlauf fälschlich zurücktreten).

Erster Test im Stand: App öffnen, Statuszeile lesen, schauen, ob die Bögen genau auf BMWs Rahmen liegen (sonst
Größe / Lage nachstellen), **Testbild 10 s** drücken; dann eine Tür öffnen (Check-Control) und prüfen, dass BMWs
Meldung vollständig zu sehen ist, während die M-Anzeige stehen bleibt.

## Für Entwickler

| Datei | Inhalt |
|---|---|
| `apps/m_cluster/meas.js` | Messwerte aus dem Nachtfoto und dem G42-Foto (Zeichenkoordinaten) |
| `apps/m_cluster/geometry.js` | Kontur, Skala entlang der Kontur, Ziffernlagen je Skala (`labels`), Deckfläche und Seitenfläche (`coverM`, `panel`), Einpassung auf BMWs Bögen (`place`), freie Zonen |
| `apps/m_cluster/art.js` | statische Teile: Graustufen-Masken fürs Kombi (mit dem Verlauf der Seitenfläche), farbige Ebene für Bildschirm und Vorschau |
| `apps/m_cluster/view.js` | bewegte Teile mit Kit-Befehlen (Bildschirm des Head Units, PC-Vorschau) |
| `apps/m_cluster/fields.js` | vorberechnete Texturen und kleine Bilder fürs Kombi; seit 1.9.6 auch in Stücken (`make`, Generator) |
| `apps/m_cluster/shader.js` | Fragment-Shader je Seite, Uniforms, WebGL-Prüfseite |
| `apps/m_cluster/mfont.js` | eigene eckige Ziffernschrift der Skalen |
| `apps/m_cluster/glow.js` | wie stark die Zeichen des Stillstands sind (gleich für Vorschau und Shader) |
| `apps/m_cluster/emblem.js`, `png.js`, `emblem.png` | Emblem: Lage oben mittig, freie Zonen mit Emblem, PNG-Leser (Node 8, nur zlib); Vorlage für `emblem.png` erzeugt `node kit/tools/m_cluster_emblem.js` |
| `apps/m_cluster/cluster.js` | Anbindung an den Cluster-Renderer: Ebenen, Takt der Zeiger, Cut-outs, Waze-Karte (`host`), Zwischenspeicher der Texturen (`FieldCache`), Status |
| `native/patch_tools.js`, `pins.json`, `build.sh`, `assemble.js`, `build_wsl.sh`, `build_wsl.ps1` | eigene Werkzeuge: Patch gegen das Original, Stand, Bau (docker), Ablage in `tools/` und `mgu-repo.json`; Workflow `.github/workflows/tools.yml`; lokal in WSL (`build_wsl.*`) |
| `apps/m_cluster/modes.js` | Fahrmodus erkennen (Name oder Zahl, `SIGNAL_…` = kein Wert), Auswahl der Fahrmodi, Anlernen je Modus (`drivemodes.json`) |
| `apps/m_cluster/intro.js` | Startanimation: Ablauf des Zeigerausschlags, Bilder des Logos (Zoom, Lichtreflex), seit 1.9.7 auch als Generator (`logoFramesG`) für Zeitscheiben |
| `apps/m_cluster/shift.js` | Schaltanzeige (seit 1.8.0): Felder je Drehzahl, Blinken, Lage unter dem Emblem, Farben (gleich für Vorschau und Shader `shader.shiftFragment`) |
| `apps/m_cluster/warm.js` | Warmlauf (seit 1.9.0): Drehzahlgrenze zur Öltemperatur (`limit`, `coldest`), mit Hysterese (`Warm`) |
| `apps/m_cluster/ui.js` | Bildschirm des Head Units (1600 × 520): Status, Chips der Fahrmodi (mit Balken beim lang Drücken), Kacheln der Einstellungen |
| `apps/m_cluster/motion.js` | Zeigerbewegung: weiche Kurve je Meldung mit mitgenommener Geschwindigkeit, Abstand der Meldungen |
| `apps/m_cluster/main.js` | Signale, Fahrmodi, Motorart → Drehzahlskala (`scaleOf`, `kit/runtime/engine.js`), Sicherheitsregeln (auch Karte überall nur bei weichem Grund), Bildschirm |
| `apps/m_cluster/accscan.js` | Suche im Katalog des Head Units: Signale des Abstandstempomaten (1.8.4, schärfer 1.8.5, Einzelheiten 1.8.6, Protokoll „acc-suche“), seit 1.9.0 kurz die Werte des Tempomaten („acc-werte“) und Solldruck und Zustand der Reifen („reifen-suche“); seit 1.9.5 einmal je Katalog im Stand (`searchOnce`, Ergebnis im Datenordner), alle 30 min nur die gemerkten Zeilen wieder; seit 1.9.7 statt „acc-werte“ gezielt das Fahrzeug davor („vorne-suche“, `ahead`) und eine Zeile zum Feld des Solldrucks, dazu die Felder des Telefons („telefon-suche“, `phone`); seit 1.9.8 nicht mehr aufgerufen (alles gefunden) |
| `apps/m_cluster/ahead.js` | Fahrzeug davor (seit 1.9.7): Abo von `de.bmw.dass.GapVehicleAhead`, kurz ins Protokoll „vorne“ (erste Werte; mit Tempomat, wenn ein Fahrzeug kommt oder geht, sonst alle 15 s; höchstens 40 Zeilen je Fahrt); seit 1.9.8 gedeutet (`measure`) und als Platz des Autos über dem Digitaltempo (`placeOf`, `add`, `onPlace`) |
| `apps/m_cluster/acc.js` | Abstandstempomat: Abo von FASuS, jede Änderung ins Protokoll „acc“ (seit 1.8.6), gedeutet für die Anzeige (`decode`, seit 1.8.7; Striche `barsOf` seit 1.9.4 = halber Wert, Wunschtempo `speedOf` seit 1.9.4 mit vertauschten Hälften) |
| `apps/m_cluster/info.js` | Werte der Zusatzanzeigen: Reichweite, Verbrauch, Schnitt, Außentemperatur, Reifendruck, Musik (HmiMediaState, CarPlay, mit Spielzeit und Cover), BC-Taste (Blinkerhebel), seit 1.9.7 der Anruf (`callOf`, `callFeed`, `callNow`: Zustand, Name, Nummer, Dauer), seit 1.9.8 der Anrufer aus `VoiceCall` (`voiceFeed`); Parser ohne Seiteneffekte |
| `apps/m_cluster/jpeg.js` | eigener JPEG-Leser (Baseline, Progressive, Unterabtastung, Restart-Marken) als Generator; bei großen Bildern nur Gleichanteile (1/8) |
| `apps/m_cluster/cover.js` | Albumcover: Stücke zusammensetzen, in Zeitscheiben lesen, Vorschaubild 80 px mit runden Ecken, Vorrat |
| `kit/tools/m_cluster_covers.py` | erzeugt die Testbilder in `kit/tools/m_cluster_covers/` (eigene, abstrakt; für Tests und Simulator) |
| `apps/m_cluster/widgets.js` | Zusatzanzeigen: Schriften fürs Kombi packen (`pack`), Lage (`layout`: Tempo an BMWs Stelle, Karte gegenüber, außerhalb der Zonen und der Streifen von Waze; `plateFor`, `shape`), Inhalt der Infokarte (`card`, seit 1.9.7 auch der Anruf mit Knopf `FS_CALL`), Text- und Effektebenen (`Widgets`) |
| `kit/tools/test_m_cluster.js` | Kurztest (unter 2 s, auch in `test_quick.js`) |
| `kit/tools/m_cluster_car.js`, `m_cluster_car.html` | Auto-Simulator: die echte App gegen eine Nachbildung des Cluster-Renderers, BMWs Anzeige und Waze nachgestellt, alle Signale von Hand oder als Testfahrt (`node kit/tools/m_cluster_car.js`, dann http://localhost:8794) |
| `kit/tools/m_cluster_sim.js` | Test-Simulator am PC: Regler für Tempo, Drehzahl, Größe und Lage, abspielbare Testfahrt (`node kit/tools/m_cluster_sim.js`, dann http://localhost:8792) |
| `kit/tools/m_cluster_perf.js` | Messung: Zeigerverlauf einer Fahrt bei 60 Bildern/s (Takt der App mit eigener Uhrzeit) (Verzug, Stocken, Sprünge, Ruck; 3–20 Meldungen/s, verspäteter Renderer) und Kosten je Meldung; `MK_PERF_APP=<Ordner>` misst eine andere Fassung |
| `kit/tools/m_cluster_icon.js` | erzeugt das App-Symbol `icon.png` (`--preview x.png`: groß auf dunklem und hellem Grund) |
| `kit/tools/m_cluster_preview.js` | PC-Vorschau als PNG (`--drive`, `--diesel`, `--cid`, `--zones`, `--noEmblem`, `--rpmMax/--redline`, `--fitScale/--fitX/--fitY`, `--press eco`), `--webgl x.html [--shift 1]` führt die echten Shader im Browser aus |
