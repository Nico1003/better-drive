'use strict';
/**
 * M Kombi – das Kombi selbst, über den Cluster-Renderer (Store-Werkzeug "cluster-render", robertnisipeanu/idrive-apps,
 * native/cluster-render): seine Fläche "panel" ist das ganze Kombi (1920 x 720) über BMWs Rundinstrumenten.
 *
 * Was die App dort hat (alles einmal angelegt; der Client des Renderers legt es nach einem Neustart des Dienstes
 * selbst wieder an), nur Tacho und Drehzahlmesser, genau über BMWs eigenen Bögen (geometry.place):
 *   - je Seite drei Graustufen-Texturen (r8, fields.js: statische Zeichnung, Band, Glühen), einmal hochgeladen;
 *   - zwei Effektebenen (shader.js): links Tempo, rechts Drehzahl, mit Band, Zeiger und Glühen;
 *   - kleine Bildebenen: der rote Drehzahlbereich und das Emblem (emblem.png, oben in der Mitte);
 *   - Cut-outs über den freien Zonen (links, rechts: Kontrollleuchten; Mitte, mit Emblem erst darunter): dort zeichnet keine Ebene des
 *     Renderers, auch keine einer anderen App.
 * Alles andere ist durchsichtig: Digitaltempo, Gang, Tank, Öl, Reichweite, Uhrzeit usw. zeigt BMW selbst (ohne
 * Zusatzanzeigen, siehe unten).
 * Zeiger "flüssig" (seit 1.5.0): je Meldung des Autos eine weiche Kurve (motion.js: von der jetzigen Stelle mit der
 * jetzigen Geschwindigkeit zum neuen Wert, etwas länger als der Abstand der Meldungen); die App rechnet daraus im
 * eigenen Takt (FRAME_MS, nur solange sich ein Zeiger bewegt) die Stelle und setzt u_nd. Bis 1.4.x ging je Meldung eine
 * Animation an den Renderer, die die laufende ersetzte; bei 45 Tempo-Meldungen je Sekunde ruckelte das im Auto.
 * Wie oft das Auto neue Werte meldet, steht minütlich im Protokoll.
 * Die Texturen sind teuer zu rechnen (im Auto 4-5 s): prepare() legt alles schon beim Start der App verborgen an, und
 * FieldCache hält sie im Datenordner (beim nächsten Start nur Lesen). Seit 1.9.6 (o.sliceMs, main.js) rechnet die App
 * fehlende Bilder nebenbei in Zeitscheiben (fields.make, je Scheibe sliceMs, dazwischen kommt alles andere dran) und
 * legt die Ebenen erst an, wenn alle da sind; bis dahin bleibt BMWs Anzeige. Bis 1.9.5 stand die App dabei im Auto nach
 * jedem Update 5-10 s still.
 * Waze-Karte (Waze on Cluster, Einstellung map): mit cr.host holt sich die App deren Bild in die Fläche, im Vollbild
 * (MAP, ohne die Zonen der Kontrollleuchten) hinter den Instrumenten; der Cut-out der Mitte ist dann weg (er schnitte
 * ein Loch in die Karte). Neue Check-Control-Meldung (pauseMap): Karte MAP_CC_MS weg, Mitte frei. Verborgen oder neu
 * angelegt: freigegeben, sie geht zurück in BMWs Kartenbereich.
 * Kartenmodus (seit 1.5.1): sobald die Karte wirklich läuft (hosting live), wird die dunkle Seitenfläche innen
 * durchsichtig (u_map über VEIL_MS, Textur u_veil aus art.veil): deutliche Stufe an den Ziffern, dahinter ein kurzer Schatten,
 * Ring, Ziffern, Band und Zeiger bleiben deckend. Seit 1.6.0 schneidet unser cluster-render (tools/, native/) die Karte
 * mit der Maske art.mapMask auf das Kartenfenster zu (innen in den Instrumenten und die Mitte); außerhalb bleibt alles,
 * wie es ist.
 * Karte überall (seit 1.7.0, map 'always'): auch wenn die M-Anzeige aus weichem Grund verborgen ist (anderer Fahrmodus,
 * mapAlone), bleibt die Karte gehostet und liegt dann in BMWs Anzeige. Der Renderer hält das Hosting nur, solange eine
 * Ebene der App über dem Rechteck gezeichnet wird: dafür eine durchsichtige 4x4-Bildebene (refs.keep, _keepSync).
 * Harte Gründe (keine Daten, Auto aus, Check-Control-Pause) geben die Karte wie bisher frei.
 * Unterlage (seit 1.7.5, Einstellung mapBack, Standard schwarz): solange die Karte in der M-Anzeige liegt, deckt eine
 * schwarze Effektebene ganz unten (refs.back, art.backMask) das Kartenfenster ab. Sie ist "exclusive", so legt der
 * Renderer die Karte gleich darüber (PROTOCOL.md "Stacking": über einem exclusive-Anker statt darunter). Ohne sie schien
 * BMWs Anzeige durch, wo die Karte ausläuft oder gerade kein Bild hat (im Auto: BMWs graue Kartenfläche mit seiner
 * Abbiegebox "Ziel erreicht", die Linien der Fahrerassistenz unten in der Mitte). Seit 1.7.6 erst, wenn die Karte
 * einmal lief (map.seen): ohne Waze on Cluster bleibt BMWs Mitte wie bis 1.7.4.
 * Kartenplatz (seit 1.7.6, mit mapBack schwarz): liegt die Karte bei uns, ist BMWs Kartenplatz (Ziel "map", Slot 0x100,
 * unter unserer Fläche) frei. Dort kommt dann BMWs eigene Navigation zurück, und BMWs Abbiegebox für CarPlay verdeckt
 * der Renderer nur, solange "map" zu sehen ist (README "Guide hold"); vermutlich schickt Waze on Cluster dann auch
 * keine Bilder (README: keine, solange das Ziel der Karte geparkt ist). Darum hält eine schwarze 4x4-Bildebene auf
 * "map" (refs.slot, contend) den Platz, solange die Karte bei uns liegt und einmal lief (_slotSync); vor dem Freigeben
 * der Karte geht sie zuerst weg.
 * Karte bleibt aus (seit 1.7.7): wartet die Karte nach einem Bild länger als MAP_STALE_MS (Handy getrennt, Waze zu),
 * gilt sie als nicht mehr gesehen (map.seen falsch, _staleSync): Unterlage und Kartenplatz gehen weg, BMWs Mitte und
 * seine Navigation sind wieder zu sehen, bis das nächste Bild kommt. Bis 1.7.6 blieb das Fenster dann schwarz.
 * Kartenbild (seit 1.8.2): "hosting live" heißt nur, dass unsere Einbindung steht, nicht, dass vom Handy ein Bild kommt
 * (ohne Handy blieb es live, die Zusatzanzeigen kamen trotzdem). Ob Maps on cluster wirklich ein Bild zeigt, steht in
 * seiner Statusdatei (WOC_STATUS, "state": "showing"); die App liest sie je Sekunde, solange sie die Karte hostet
 * (_feedTick, map.pic: true / false / null = Datei fehlt, dann wie bisher). Ohne Bild (erst nach PIC_LOSS_MS, gegen
 * Flackern) gilt die Karte als nicht live (_live): keine Zusatzanzeigen "mit Karte", Seitenfläche grau, und Unterlage
 * und Kartenplatz kommen erst mit dem ersten Bild (vorher nach MAP_STALE_MS wieder frei).
 * BMWs Zielführung (seit 1.9.10): Maps on cluster (ab 0.17) schaltet die Karte ab, solange BMWs eigene Navigation eine
 * Route führt, und schreibt dann "bmw_route": 1 in die Statusdatei (map.bmw). Die App gibt dann gleich Unterlage und
 * Kartenplatz frei (map.seen falsch), ohne PIC_LOSS_MS und MAP_STALE_MS abzuwarten: BMWs Route ist sofort zu sehen,
 * statt 20 s eines schwarzen Fensters. Ist die Route vorbei, kommt die Karte mit ihrem ersten Bild zurück.
 * Zusatzanzeigen (seit 1.7.0, widgets.js, Einstellung widgets): Digitaltempo und Infokarte als Textebenen, nur
 * mit der Karte (Standard) oder immer in der M-Anzeige; außerhalb der freien Zonen und der Streifen, in die Waze
 * seine Hinweise legt. Tempo, Temperaturen und Infowerte holt _extra() aus main.js (dazu mapLive: das Digitaltempo nur über der
 * Karte), im Takt TICK_MS (_wTimer, _wSync).
 *
 * Sichtbar oder nicht entscheidet die App (main.js, show(on, fade)); verborgen gibt der Renderer die Fläche nach
 * kurzer Zeit frei, BMWs eigene Anzeige kommt zurück. Während einer Warnung sperrt das Kombi die Fläche ohnehin selbst.
 * fade (Wechsel des Fahrmodus): die Effektebenen blenden über FADE_MS ein oder aus (u_fade), die kleinen Bildebenen
 * (roter Bereich, Emblem) wechseln in der Mitte davon. Ohne fade (Sicherheit: Check-Control, Daten weg) sofort.
 * Schaltanzeige (seit 1.8.0, shift.js, Einstellung shift): eigene kleine Effektebene unter dem Emblem (refs.fx.S, Shader
 * Sh.shiftFragment) mit u_lit / u_red / u_on, im Blinken mit eigenem Takt; blendet mit u_fade wie die Instrumente. Bis
 * 1.7.7 färbte sich das Drehzahlband rot (u_shift, Schaltblitz).
 * Warmlauf (seit 1.9.0, warm.js, Einstellung warm): bei kaltem Öl beginnt der gelb/rote Bereich der Drehzahl früher und
 * die Schaltanzeige folgt (wie BMW M). Das Bild des Bereichs ist immer so groß wie bei kaltem Öl; ändert sich die Grenze
 * (Schritte von 250 U/min), gehen nur neue Pixel hin (_warmSync, im Takt von update). Die Öltemperatur gibt o.oil().
 * Abstandstempomat am Tacho (seit 1.8.7, seit 1.9.1 wie BMW): der Strich am Wunschtempo im Shader (u_acc) und die Zahl
 * daneben als eigene Textebene in der Schrift der Skalenziffern (mfont.atlas, refs.txt.acc, nur mit einem Renderer,
 * der Text kann); Skalenziffern, die sie verdeckt, blendet der Shader samt ihrer Linie aus (u_hd0/1, u_hl0/1,
 * shader.accLabel). Die Zahl erscheint und geht mit den Bildebenen (_setImg), nur bei Änderung neu gesetzt (_accSync,
 * _accNum). Seit 1.9.3 gleiten Strich und Zahl beim Verstellen des Wunschtempos weich hinüber (ACC_GLIDE_MS, eigener
 * Takt _accStep; die Zahl zeigt dabei schon das neue Tempo, verdeckte Skalenziffern folgen der Stelle).
 * Startanimation (intro.js, show(true, fade, intro)): beim Erscheinen ein eigener Takt (je T.frame ms): neue Bilder des
 * Emblems und (nur 'full') Zeigerbewegungen von der jetzigen Stelle zum Ausschlag; Meldungen des Autos warten so lang.
 * Fährt das Auto los oder kommt verborgen, endet sie sofort.
 *
 * Der Client ist nicht Teil der App: er wird zur Laufzeit von dort geladen, wohin das Werkzeug ihn installiert, und
 * nur, wenn die Datei root gehört und nur root sie schreiben darf. Für Tests: MK_CR_CLIENT, MK_CR_SOCK.
 *
 * Wirft nie: ein Fehler hier darf die App nicht beenden (das Kit löscht sonst beim ersten Absturz die Daten).
 */
const fs = require('fs');
const path = require('path');
const Gm = require('./geometry');
const F = require('./fields');
const Art = require('./art');
const Sh = require('./shader');
const MF = require('./mfont');
const Glow = require('./glow');
const Emblem = require('./emblem');
const Shift = require('./shift');
const Intro = require('./intro');
const Motion = require('./motion');
const Wg = require('./widgets');
const Warm = require('./warm');

const CLIENT = process.env.MK_CR_CLIENT || '/var/opt/cluster-render/current/cluster_render_client.js';
const SOCK = process.env.MK_CR_SOCK || '/dev/shm/cluster-render/render.sock';
const TESTING = !!(process.env.MK_CR_CLIENT || process.env.MK_CR_SOCK);
const TARGET = 'panel';
const RETRY_MS = 30000;
const FADE_MS = 400;
const END_MS = 60;         // so lange nach dem Ende einer Animation setzt die App ihren Endwert noch einmal selbst
const EMBLEM_OFF_MS = 80;   // Emblem in BMWs Anzeige: so spät weg (kommt gleich die M-Anzeige, bleibt es stehen)
const CHECK_MS = 4000;     // so lange nach dem Zeigen kommt der Stand der Ebenen ins Log
const LAYER_LOG = 40;      // höchstens so viele Zeilen über Zustände von Ebenen je Verbindung
const SLOT_LOG = 30;       // höchstens so viele Zeilen über BMWs Kartenplatz je Verbindung
const WARM_LOG = 12;       // höchstens so viele Zeilen über den Warmlauf je Start
const BLINK_MS = 1000 / Shift.HZ / 2;
const KEY_MS = 40;          // höchstens so weit liegen die Schlüssel einer Zeigerbewegung auseinander
// Zeiger "flüssig": die App rechnet die weiche Bewegung (motion.js) selbst und setzt u_nd alle FRAME_MS direkt (bis 1.4.5
// schickte sie je Meldung eine Animation; im Auto kam das Tempo 45x je Sekunde, jede Meldung ersetzte die laufende
// Animation, und "direkt" sah ruhiger aus als "flüssig")
const FRAME_MS = 16;
// Waze-Karte (Waze on Cluster) im Vollbild hinter den Instrumenten, in den Maßen von FullView aus Cockpit+:
// 1632 breit in der Mitte (x 144-1776, die Zonen der Kontrollleuchten bleiben frei), y 76-616 (darunter BMWs Leiste mit
// Reichweite, Uhr, Gang). Mit unseren Werkzeugen (tools/, native/: Waze on Cluster mit tex_size 1632x720) ist das Bild
// 1:1, mit dem normalen Waze on Cluster (1088x480) hochgezogen. Kann der Renderer eine Maske (host_mask_asset, unser
// cluster-render), schneidet er die Karte auf das Kartenfenster zu (art.mapMask: innen in den Instrumenten und die Mitte).
const MAP = Object.assign({ H: 720 }, Gm.MAP_RECT);
const VEIL_MS = 600;       // so weich wird die Seitenfläche durchsichtig, wenn die Karte da ist (zurück: sofort)
const MAP_CC_MS = 20000;   // so lange ist die Karte nach einer neuen Check-Control-Meldung weg (die Mitte frei für BMW)
// Statusdatei von Maps on cluster (waze-on-cluster, jede Sekunde neu, für alle lesbar); Für Tests: MK_WOC_STATUS
const WOC_STATUS = process.env.MK_WOC_STATUS || '/run/waze-on-cluster/status.json';
/** Inhalt der Statusdatei von Maps on cluster gedeutet: { state: "showing" ... oder null, bmwRoute } (null: keine Datei) */
function feedOf(text) {
    let j = null;
    if (typeof text === 'string') { try { j = JSON.parse(text); } catch (x) { j = null; } }
    if (!j || typeof j !== 'object') return { state: null, bmwRoute: false };
    return { state: typeof j.state === 'string' ? j.state : null, bmwRoute: j.bmw_route === 1 };
}
const PIC_POLL_MS = 1000, PIC_LOSS_MS = 3000;   // so oft gelesen; so lange ohne Bild, bis es als weg gilt
const MAP_STALE_MS = 20000; // wartet die Karte nach einem Bild so lange, sind Unterlage und BMWs Kartenplatz wieder frei
const STATS_MS = 60000;     // so oft: Meldungen je Sekunde ins Protokoll
const ACC_GLIDE_MS = 300;   // so weich gleiten Strich und Zahl am Tacho zum neuen Wunschtempo (seit 1.9.3)
const ACC_STEP_MS = 33;     // Schritte dabei (30 je Sekunde, wie die Übergänge der Zusatzanzeigen)
const SLICE_MS = 12;        // Bilder nebenbei rechnen (seit 1.9.6): so lange je Zeitscheibe, dann ist alles andere dran
/** Waze-Karte eingeschaltet ('full': nur in der M-Anzeige, 'always': auch in BMWs Anzeige); Zusatzanzeigen ('map', 'always') */
const mapOn = (o) => o.map === 'full' || o.map === 'always';
/** Schlüssel eines vorberechneten Bilds (wie im Zwischenspeicher, ohne den Fingerabdruck der Dateien) */
const fieldKey = (kind, side, o) => JSON.stringify([kind, side, o.rpmMax, o.redline, o.fit || null, !!o.emblem]);
const widgetsOn = (o) => o.widgets === 'map' || o.widgets === 'always';

/** Root gehört die Datei und ihr Ordner, und nur root darf sie schreiben */
function trusted(file) {
    try {
        const real = fs.realpathSync(file), st = fs.statSync(real), dir = fs.statSync(path.dirname(real));
        return st.isFile() && st.uid === 0 && !(st.mode & 0o022) && dir.uid === 0 && !(dir.mode & 0o022);
    } catch (e) { return false; }
}
const exists = (p) => { try { fs.statSync(p); return true; } catch (e) { return false; } };

/** { ClusterRender, sock } oder { error, text } */
function loadClient() {
    if (!exists(CLIENT)) return exists(SOCK) ? { error: 'noclient', text: 'Cluster-Renderer zu alt (Client fehlt), bitte im Store aktualisieren' } : { error: 'missing', text: 'Cluster-Renderer nicht installiert (Store)' };
    if (!TESTING && !trusted(CLIENT)) return { error: 'untrusted', text: 'Cluster-Renderer-Client nicht vertrauenswürdig' };
    try {
        const m = require(CLIENT);
        if (!m || typeof m.ClusterRender !== 'function') return { error: 'load', text: 'Cluster-Renderer-Client nicht erkannt' };
        return { ClusterRender: m.ClusterRender, sock: process.env.MK_CR_SOCK || m.DEFAULT_PATH || SOCK };
    } catch (e) { return { error: 'load', text: 'Cluster-Renderer-Client lädt nicht: ' + e.message }; }
}

/** Animierter Wert: wo er jetzt steht (linear von from nach to über dur ms ab t0) */
class Tween {
    constructor(v) { this.from = v; this.to = v; this.t0 = 0; this.dur = 1; }
    now(t) {
        const k = this.dur > 0 ? Math.max(0, Math.min(1, (t - this.t0) / this.dur)) : 1;
        return this.from.map((x, i) => x + (this.to[i] - x) * k);
    }
    go(t, to, dur) { this.from = this.now(t); this.to = to; this.t0 = t; this.dur = dur; return this.from; }
}

/**
 * Zwischenspeicher der vorberechneten Bilder (fields.js) im Datenordner der App: Rechnen kostet im Head Unit einige
 * Sekunden (im Auto 4-5 s für alle vier), Lesen nur Millisekunden. Schlüssel: Skala, Einpassung, Emblem und ein
 * Fingerabdruck der Zeichen-Dateien (ändert sich die Zeichnung mit einem Update, wird neu gerechnet). Höchstens KEEP
 * Dateien; das Schreiben (wenige ms) fällt neben dem Rechnen nicht ins Gewicht.
 */
const crypto = require('crypto');
const DRAW_FILES = ['art.js', 'view.js', 'geometry.js', 'meas.js', 'fields.js', 'mfont.js', 'glow.js'];
class FieldCache {
    constructor(dir, log) {
        this.dir = path.join(dir, 'fields'); this.log = log; this.hits = 0; this.made = 0; this.KEEP = 16;
        const h = crypto.createHash('md5');
        DRAW_FILES.forEach((f) => { try { h.update(fs.readFileSync(path.join(__dirname, f))); } catch (e) { h.update(f); } });
        this.print = h.digest('hex').slice(0, 10);
    }
    file(kind, side, o) {
        const k = JSON.stringify([this.print, kind, side, o.rpmMax, o.redline, o.fit || null, !!o.emblem]);
        return path.join(this.dir, kind + '_' + side + '_' + crypto.createHash('md5').update(k).digest('hex').slice(0, 16) + '.r8');
    }
    /** gespeichertes Bild oder null */
    read(kind, side, o) {
        try {
            const b = fs.readFileSync(this.file(kind, side, o)), w = b.readUInt32LE(0), h = b.readUInt32LE(4);
            if (b.length === 8 + w * h && w > 0 && h > 0) { this.hits++; return { w, h, pixels: b.slice(8) }; }
        } catch (e) { /* nicht da */ }
        return null;
    }
    get(kind, side, o, make) {
        const c = this.read(kind, side, o);
        if (c) return c;
        const r = make();
        this.put(kind, side, o, r);
        return r;
    }
    /** gerechnetes Bild ablegen */
    put(kind, side, o, r) {
        const f = this.file(kind, side, o);
        this.made++;
        try {
            if (!exists(this.dir)) fs.mkdirSync(this.dir);
            const head = Buffer.alloc(8); head.writeUInt32LE(r.w, 0); head.writeUInt32LE(r.h, 4);
            fs.writeFileSync(f, Buffer.concat([head, Buffer.from(r.pixels.buffer, r.pixels.byteOffset, r.pixels.length)]));
            this._trim();
        } catch (e) { this.log.warn('kombi: Zwischenspeicher ' + e.message); }
    }
    _trim() {
        try {
            const list = fs.readdirSync(this.dir).filter((n) => /\.r8$/.test(n)).map((n) => ({ n, t: fs.statSync(path.join(this.dir, n)).mtime.getTime() }));
            list.sort((a, b) => b.t - a.t).slice(this.KEEP).forEach((x) => { try { fs.unlinkSync(path.join(this.dir, x.n)); } catch (e) { /* weg */ } });
        } catch (e) { /* egal */ }
    }
    summary() { return 'Bilder ' + this.hits + ' gespeichert, ' + this.made + ' neu gerechnet'; }
}

class Kombi {
    /** o: log, app (Name für den Renderer), opts() -> { rpmMax, redline, bg, smooth, emblem, fit: { scale, x, y } } */
    constructor(o) {
        this.log = o.log; this.app = o.app || 'm_cluster'; this.opts = o.opts;
        this.load = o.loadClient || loadClient;
        this.clock = o.clock || Date.now;
        this.cr = null; this.ready = false; this.err = null; this.errAt = 0;
        this.refs = null; this.visible = false; this.wantOn = false;
        this.target = { state: '', holder: '', reason: '' };
        this.layerState = {};
        this.names = {};          // Ref -> Name der Ebene (für das Log)
        this.layerLog = 0;        // so viele Zeilen über Ebenen schon im Log (je Verbindung höchstens LAYER_LOG)
        this.endT = {};           // je Animation: setzt danach den Endwert noch einmal selbst (_animate)
        this.checkAt = 0;         // ab dann kommt der Stand der Ebenen ins Log (beim nächsten update; 0: nicht)
        this.refused = null;
        this.tw = { still: null, fade: null, map: null };
        this.gl = { L: null, R: null };      // Zeiger: Skalenanteil 0..1 (motion.js)
        this.dir = { L: null, R: null };     // zuletzt gesendete Richtung (Grad), damit sie nicht über ±180 springt
        this.anim = {};
        this.built = '';
        this.iv = { L: new Motion.Interval(100), R: new Motion.Interval(100) };   // Abstand der Meldungen je Zeiger
        this.raw = { L: null, R: null };
        this.prevF = { L: null, R: null };   // letzter gemeldeter Wert je Zeiger { f, t } (für den Trend, motion.js)
        this.stats = { at: 0, L: [], R: [] };
        this.timer = o.timer || { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t), every: (fn, ms) => setInterval(fn, ms), stop: (t) => clearInterval(t) };
        this.fadeT = []; this.fxOn = false;
        this.shift = { rpm: 0, blink: null, sent: null, red: false };
        this.intro = null; this.introNext = null; this.lastSt = { speed: 0, rpm: 0 };
        this.frameT = null; this.sent = { L: null, R: null };
        this.cache = o.cacheDir ? new FieldCache(o.cacheDir, this.log) : null;
        // Bilder nebenbei rechnen (seit 1.9.6): sliceMs je Scheibe (0: am Stück, wie bis 1.9.5); pre: schon gerechnete
        // Bilder (Schlüssel fieldKey), job: die laufende Rechnung
        this.sliceMs = o.sliceMs > 0 ? o.sliceMs : 0; this.pre = {}; this.job = null; this.logoJob = null;
        this.map = { hosted: false, pausedUntil: 0, timer: null, state: '', reason: '', seen: false, stale: null, pic: null, picOff: 0, feed: '', feedT: null, bmw: false };
        // Statusdatei von Maps on cluster lesen: cb(state, bmwRoute) mit "showing", "idle" ...; null, wenn sie fehlt oder
        // unlesbar ist; bmwRoute true, solange BMWs eigene Navigation eine Route führt (seit 1.9.10)
        this.readFeed = o.readFeed || ((cb) => fs.readFile(WOC_STATUS, 'utf8', (e, s) => { const f = feedOf(e ? null : s); cb(f.state, f.bmwRoute); }));
        this.slotLog = ''; this.slotLines = 0;
        // Karte auch in BMWs Anzeige (Einstellung map "always", main.js: nur bei weichem Grund, nie bei Check-Control,
        // Auto aus oder ohne Daten); Zusatzanzeigen (widgets.js) mit ihrem Takt
        this.alone = false;
        this.extra = o.extra || (() => ({}));
        this.wg = null; this.wgT = null;
        // Abstandstempomat (seit 1.8.7, acc.js): o.acc() gibt den gedeuteten Stand; die Marke am Tacho (u_acc) geht nur bei
        // Änderung hin
        this.accOf = o.acc || (() => null);
        this.accSent = null; this.hdSent = null; this.accNum = null; this.imgOn = false;
        // Gleiten zum neuen Wunschtempo (seit 1.9.3): accTo Ziel, accV Stelle der Marke jetzt, accGl laufender Übergang
        this.accA = null; this.accTo = null; this.accV = null; this.accMode = null; this.accGl = null;
        // Warmlauf (seit 1.9.0, warm.js): o.oil() gibt die Öltemperatur (°C) oder null; die Grenze steht in shift.lim
        this.oilOf = o.oil || (() => null);
        this.warm = new Warm.Warm(); this.zoneLim = null; this.warmLog = 0;
    }

    /** Verbinden und alles unsichtbar anlegen, bevor es gebraucht wird (beim Start der App): der erste Wechsel in die
     * M-Anzeige ist dann sofort da (im Auto dauerte das Anlegen beim ersten Wechsel 4-5 s) */
    prepare() { if (!this.cr) this._connect(); }

    /** Zeigen (true) oder BMW die Fläche lassen (false); fade: weich über- statt sofort umblenden */
    show(on, fade, intro) {
        on = !!on;
        if (on && !this.visible && intro) this.introNext = intro;
        if (!on) this.introNext = null;
        this.wantOn = on;
        if (on && !this.cr) this._connect();
        if (this.refs) this._visible(on, !!fade);
    }

    _connect() {
        const now = this.clock();
        if (this.err && now - this.errAt < RETRY_MS) return;
        const c = this.load();
        if (c.error) {
            if (!this.err || this.err.error !== c.error) this.log.warn('kombi: ' + c.text);
            this.err = c; this.errAt = now;
            return;
        }
        this.err = null;
        let cr;
        try { cr = this.cr = new c.ClusterRender(this.app, c.sock); } catch (e) { this.err = { error: 'load', text: e.message }; this.errAt = now; this.cr = null; return; }
        cr.on('ready', () => this._safe('ready', () => {
            if (this.cr !== cr) return;
            this.ready = true;
            this.layerLog = 0; this.layerState = {}; this.slotLines = 0; this.slotLog = '';
            this.log.info('kombi: mit dem Cluster-Renderer verbunden (' + cr.backend + ', ' + cr.targets + ')');
            if (!/(^|,)\s*panel:1920x720/.test(String(cr.targets || ''))) {
                this.err = { error: 'nopanel', text: 'Der Cluster-Renderer bietet hier keine Kombi-Fläche (panel 1920x720): ' + (cr.targets || '?') };
                this.log.warn('kombi: ' + this.err.text);
                return;
            }
            if (!cr.cuts) this.log.warn('kombi: dieser Cluster-Renderer kennt keine Cut-outs (ältere Version): die freien Zonen hält nur die App selbst frei');
            this.old = !cr.cuts;
            if (!this.refs) this._buildSoon();
        }));
        cr.on('disconnected', () => { if (this.cr === cr) { this.ready = false; this.log.warn('kombi: Verbindung zum Cluster-Renderer weg, verbinde neu'); } });
        cr.on('target', (name, state, holder, reason, guideOff) => this._safe('target', () => {
            if (name === 'map') {
                // BMWs Kartenplatz: für den QR-Log (wer ihn hat, während die Karte bei uns liegt)
                const k = (state || '') + '|' + (holder || '') + '|' + (reason || '') + '|' + !!guideOff;
                if (k !== this.slotLog && this.slotLines < SLOT_LOG) { this.slotLines++; this.log.info('kombi: Kartenplatz ' + (state || '?') + (holder ? ' (' + holder + ')' : '') + (reason ? ': ' + reason : '') + (guideOff ? ', Abbiegebox frei' : '')); }
                this.slotLog = k;
                return;
            }
            if (name !== TARGET) return;
            const was = this.target.state;
            this.target = { state: state || '', holder: holder || '', reason: reason || '' };
            if (state !== was) this.log.info('kombi: Fläche ' + state + (holder ? ' (' + holder + ')' : '') + (reason ? ': ' + reason : ''));
        }));
        cr.on('layer', (ref, state, reason) => this._safe('layer', () => this._layerEv(ref, state, reason)));
        cr.on('hosting', (target, ev) => this._safe('hosting', () => {
            if (target !== 'map' || !ev) return;
            const st = ev.state || '', why = ev.reason || '';
            if (st !== this.map.state || why !== this.map.reason) this.log.info('kombi: Waze-Karte ' + (st === 'live' ? 'im Kombi' : 'wartet') + (why ? ': ' + why : ''));
            this.map.state = st; this.map.reason = why;
            this._mapState();
            this._mapVeil();
            this._slotSync();
            this._backSync();
            this._wSync();
        }));
        cr.on('refused', (op, ref, reason) => this._safe('refused', () => {
            this.refused = { op, ref, reason, at: this.clock() };
            this.log.warn('kombi: abgelehnt ' + (op || '?') + (ref ? ' (' + ref + ')' : '') + ': ' + (reason || '?'));
        }));
        try { cr.connect(); } catch (e) { this.log.warn('kombi: connect ' + e.message); }
    }

    /** Zustand einer Ebene vom Renderer (shown, waiting, stalled, suspended, hidden, error): Probleme ins Log (mit Namen,
     * je Verbindung höchstens LAYER_LOG Zeilen), damit ein Foto des QR-Logs zeigt, warum etwas fehlt */
    _layerEv(ref, state, reason) {
        const prev = this.layerState[ref], logged = !!(prev && prev.logged);
        if (prev && prev.state === state && prev.reason === (reason || '')) return;
        const bad = state === 'error' || state === 'stalled' || state === 'waiting' || state === 'suspended';
        this.layerState[ref] = { state: state || '', reason: reason || '', logged: logged || bad };
        if (!bad && !logged) return;
        if (this.layerLog >= LAYER_LOG) return;
        this.layerLog++;
        this.log[state === 'error' ? 'warn' : 'info']('kombi: Ebene ' + (this.names[ref] || ref) + ' (' + ref + ') ' + state + (reason ? ': ' + reason : ''));
    }
    /** CHECK_MS nach dem Zeigen (beim nächsten update, ohne eigenen Zeitgeber): in welchem Zustand die Instrumente und
     * die Bilder sind, eine Zeile ins Log */
    _checkLayers() {
        const refs = this.refs;
        this.checkAt = 0;
        if (!refs || !this.visible) return;
        const one = (ref) => { const st = this.layerState[ref]; return (this.names[ref] || ref) + ' ' + (st ? st.state + (st.reason ? ' (' + st.reason + ')' : '') : '?'); };
        const list = [refs.fx.L, refs.fx.R, refs.img.zone, refs.img.emblem].filter((r) => !!r).map(one);
        this.log.info('kombi: Ebenen nach ' + (CHECK_MS / 1000) + ' s: ' + list.join(', ') + ', u_fade ' + (this.tw.fade ? this.tw.fade.to[0] : '?'));
    }
    /** die Endwerte der Animationen nicht mehr nachsetzen (neue Lage: wer animiert, setzt sie neu) */
    _stopEnds() { Object.keys(this.endT).forEach((k) => { if (this.endT[k]) this.timer.clear(this.endT[k]); }); this.endT = {}; }

    _safe(what, fn) { try { fn(); } catch (e) { this.log.warn('kombi: ' + what + ': ' + (e && e.stack || e)); } }

    /** Alles anlegen (einmal je Verbindungsaufbau der App; nach einem Neustart des Dienstes legt der Client es neu an) */
    _build() {
        const cr = this.cr, o = this.opts(), vis = this.wantOn;
        const t0 = Date.now();
        const refs = { assets: [], fx: {}, img: {} };
        const asset = (f, sampling) => {
            const a = cr.asset({ target: TARGET, format: 'r8', w: f.w, h: f.h, sampling: sampling || 'nearest' });
            if (!a || !cr.pixels(a, null, f.pixels)) return 0;
            refs.assets.push(a);
            return a;
        };
        // je Seite: zwei Texturen (mit Waze-Karte drei) und eine Effektebene, eingepasst auf BMWs Bögen (screenRect)
        ['L', 'R'].forEach((s) => {
            const R = Gm.screenRect(s, o).scr;
            const am = asset(this._field('mask', s, o)), ab = asset(this._field('band', s, o));
            const av = mapOn(o) ? asset(this._field('veil', s, o)) : 0;
            if (!am || !ab) { this.log.warn('kombi: Texturen ' + s + ' nicht angelegt'); return; }
            const fx = cr.effect({ target: TARGET, klass: 'content', z: 0, x: R.x, y: R.y, w: R.w, h: R.h, fs: Sh.fragment(s, o), visible: vis, contend: true });
            if (!fx) { this.log.warn('kombi: Effektebene ' + s + ' nicht angelegt'); return; }
            cr.bind(fx, 'u_mask', am); cr.bind(fx, 'u_band', ab);
            if (av) { cr.bind(fx, 'u_veil', av); refs.veil = true; }
            refs.fx[s] = fx;
            const side = s === 'L' ? 'Tacho' : 'Drehzahl';
            this.names[fx] = side; this.names[am] = side + ' Zeichnung'; this.names[ab] = side + ' Band'; if (av) this.names[av] = side + ' Seitenfläche';
        });
        // Maske der Karte (über ihrem Rechteck, halbe Auflösung, weich gestreckt): nur der Renderer liest sie (host mask)
        if (mapOn(o)) {
            const mf = this._field('mapmask', 'C', o);
            refs.mapMask = asset(mf, 'bilinear') || 0;
            // "überall": dazu die Maske für BMWs Anzeige (bis an BMWs Ringe, seit 1.8.3); sie kommt beim Wechsel der
            // Ansicht in dasselbe Asset (_maskSync), so muss die Karte nicht neu gehostet werden
            const bf = refs.mapMask && o.map === 'always' ? this._field('bmwmask', 'C', o) : null;
            if (bf && bf.w === mf.w && bf.h === mf.h) refs.maskPx = { m: mf.pixels, bmw: bf.pixels, now: 'm' };
        }
        if (refs.mapMask) this.names[refs.mapMask] = 'Maske der Karte';
        // schwarze Unterlage unter der Karte (ganz unten, exclusive: die Karte kommt gleich darüber)
        if (mapOn(o) && o.mapBack !== 'off') {
            const ab = asset(this._field('backmask', 'C', o), 'bilinear');
            const bk = ab ? cr.effect({ target: TARGET, klass: 'content', z: -10, x: MAP.x, y: MAP.y, w: MAP.w, h: MAP.h, fs: Sh.backFragment(), visible: false, contend: true, exclusive: true }) : 0;
            if (bk) { cr.bind(bk, 'u_mask', ab); refs.back = bk; this.names[bk] = 'Unterlage der Karte'; this.names[ab] = 'Maske der Unterlage'; }
        }
        const u = Sh.uniformsFor({ speed: 0, rpm: 0 }, o);
        ['L', 'R'].forEach((s) => {
            const fx = refs.fx[s];
            if (!fx) return;
            Object.keys(u[s]).forEach((k) => cr.uniform(fx, k, u[s][k]));
        });
        const now = this.clock();
        this.gl.L = new Motion.Glide(0); this.gl.R = new Motion.Glide(0);
        this.gl.L.jump(now, 0); this.gl.R.jump(now, 0);
        this.dir = { L: u.L.u_nd[2], R: u.R.u_nd[2] };
        this.accSent = u.L.u_acc.join(','); this.hdSent = [u.L.u_hd0, u.L.u_hd1, u.L.u_hl0, u.L.u_hl1].join(';');
        this.tw.still = new Tween([u.L.u_still[0]]);
        this.tw.fade = new Tween([1]);
        this.tw.map = new Tween([0]);
        this.fxOn = vis;
        this.shift.sent = null; this.shift.red = false;
        this.anim = {};
        // gelb/roter Bereich der Drehzahl als kleine Bildebene (so groß wie bei kaltem Öl, ab der Grenze des Warmlaufs)
        const lim0 = this._limit(o), zf = F.rpmZone(o, lim0), zb = zf.box;
        this.shift.lim = lim0; this.zoneLim = null;
        const zr = cr.image({ target: TARGET, klass: 'content', z: 3, x: zb.x, y: zb.y, w: zb.w, h: zb.h, iw: zb.w, ih: zb.h, fps: 1, visible: vis, contend: true });
        if (zr && cr.pixels(zr, null, zf.pixels)) { refs.img.zone = zr; refs.zoneWH = [zb.w, zb.h]; this.zoneLim = lim0; this.names[zr] = 'Drehzahlbereich'; }
        // Emblem (emblem.png) oben in der Mitte, über der freien Mitte (Emblem.zones)
        const em = o.emblem ? Emblem.load() : null;
        if (em) {
            const eb = Emblem.box(o);
            const er = cr.image({ target: TARGET, klass: 'content', z: 3, x: eb.x, y: eb.y, w: eb.w, h: eb.h, iw: em.w, ih: em.h, fps: 1, visible: vis, contend: true });
            if (er && cr.pixels(er, null, em.pixels)) { refs.img.emblem = er; this.names[er] = 'Emblem'; }
            // die Bilder der Startanimation schon jetzt rechnen, solange nichts läuft (einmal je Start der App; im Auto
            // grob 0,5 s, bis 1.9.4 erst beim Start der Animation, deren Anfang dann fehlte; seit 1.9.7 in Zeitscheiben)
            if (!vis && o.intro !== 'off') this._logoSoon(em);
        } else if (o.emblem) this.log.warn('kombi: emblem.png fehlt oder ist nicht lesbar');
        // Schaltanzeige gleich unter dem Emblem (eigene kleine Effektebene ohne Texturen; dunkel, bis die Drehzahl steigt)
        if (o.shift !== 'off') {
            const sl = Shift.layer(o);
            const sx = cr.effect({ target: TARGET, klass: 'content', z: 3, x: sl.x, y: sl.y, w: sl.w, h: sl.h, fs: Sh.shiftFragment(o), visible: vis, contend: true });
            if (sx) {
                refs.fx.S = sx; this.names[sx] = 'Schaltanzeige';
                [['u_lit', 0], ['u_red', 0], ['u_on', 1], ['u_fade', 1]].forEach((u) => cr.uniform(sx, u[0], [u[1]]));
                this.shift.sent = { lit: 0, red: 0, on: 1 };
            } else this.log.warn('kombi: Schaltanzeige nicht angelegt');
        }
        // Halter der Karte in BMWs Anzeige: der Renderer zeigt eine gehostete Karte nur, solange eine Ebene der App über
        // ihrem Rechteck gezeichnet wird; ohne M-Anzeige ist das diese winzige, ganz durchsichtige Bildebene (4 x 4)
        if (o.map === 'always') {
            const kr = cr.image({ target: TARGET, klass: 'content', z: 0, x: MAP.x + 40, y: MAP.y + MAP.h - 8, w: 4, h: 4, iw: 4, ih: 4, fps: 1, visible: false, contend: true });
            if (kr && cr.pixels(kr, null, Buffer.alloc(64))) { refs.keep = kr; this.names[kr] = 'Halter der Karte'; }
        }
        // BMWs Kartenplatz halten, solange die Karte bei uns liegt (schwarz, über allem auf "map")
        const ms = /(?:^|,)\s*map:(\d+)x(\d+)/.exec(String(cr.targets || ''));
        if (mapOn(o) && o.mapBack !== 'off' && ms) {
            const sr = cr.image({ target: 'map', klass: 'overlay', z: 50, x: 0, y: 0, w: +ms[1], h: +ms[2], iw: 4, ih: 4, fps: 1, visible: false, contend: true });
            const px = Buffer.alloc(64); for (let i = 3; i < 64; i += 4) px[i] = 255;
            if (sr && cr.pixels(sr, null, px)) { refs.slot = sr; this.names[sr] = 'Kartenplatz von BMW'; }
        }
        // Wunschtempo am Tacho (seit 1.9.1): Textebene in der Schrift der Skalenziffern, so hoch wie sie (Atlas in
        // Bildschirmgröße, die Zeile ohne Skalieren); verborgen, bis der Tempomat ein Wunschtempo hat
        this.accNum = null;
        if (refs.fx.L && cr.texts) {
            const h = Math.round(Gm.LABELS.speed.h * Gm.place('L', o).s), A = MF.atlas(h, MF.STYLES.scale);
            const fr = cr.font({ target: TARGET, w: A.w, h: A.h, pixels: A.pixels, line: A.line, glyphs: A.glyphs });
            if (fr) { refs.assets.push(fr); this.names[fr] = 'Schrift Wunschtempo'; }
            const w = Math.ceil(MF.width('888', h, MF.STYLES.scale)) + 8;
            const tr = fr ? cr.text({ target: TARGET, klass: 'content', z: 1, x: 0, y: 0, w, h: A.line, font: fr, max: 4, align: 'center', spacing: 0, size: A.line, color: Sh.ACC_RGB[2].concat([1]), text: '', visible: false, contend: true }) : 0;
            if (tr) { refs.txt = { acc: tr }; this.names[tr] = 'Wunschtempo am Tacho'; this.accNum = { ref: tr, w, h: A.line, text: '', col: '', x: null, y: null, kind: 0, on: false }; }
            else this.log.warn('kombi: Wunschtempo am Tacho nicht angelegt');
        }
        this.imgOn = vis;
        // Zusatzanzeigen (Textebenen; nur mit einem Renderer, der Text kann)
        this.wg = null;
        if (widgetsOn(o) && cr.texts) {
            try {
                const wg = new Wg.Widgets(cr, TARGET, o, this.log, this.clock, this.timer);
                if (wg.ok) { this.wg = wg; Object.assign(this.names, wg.names()); } else wg.drop();
            } catch (e) { this.log.warn('kombi: Zusatzanzeigen ' + (e && e.stack || e)); }
        } else if (widgetsOn(o)) this.log.info('kombi: Zusatzanzeigen brauchen einen Cluster-Renderer mit Text (Werkzeuge der M Kombi)');
        this.refs = refs;
        this.emblemAlone = false;
        this._accSync();
        this.visible = vis;
        this.built = this._key(o);
        this.sent = { L: null, R: null };
        this.map.hosted = false; this.map.seen = false;
        this._staleSync();
        this._zones();
        this._mapSync();
        this._keepSync();
        this._wSync();
        if (vis && this.introNext) this._introStart();
        this.log.info('kombi: Ebenen angelegt (' + (Date.now() - t0) + ' ms' + (this.cache ? ', ' + this.cache.summary() : '') + ')');
    }

    /** vorberechnetes Bild (fields.js): schon nebenbei gerechnet (pre), aus dem Zwischenspeicher im Datenordner, sonst
     * am Stück gerechnet und dort abgelegt */
    _field(kind, side, o) {
        const pre = this.pre[fieldKey(kind, side, o)];
        if (pre) return pre;
        const make = () => Art.run(F.make(kind, side, o));
        return this.cache ? this.cache.get(kind, side, o, make) : make();
    }
    /** die Bilder, die _build für o braucht: [kind, side] */
    _need(o) {
        const n = [['mask', 'L'], ['band', 'L'], ['mask', 'R'], ['band', 'R']];
        if (mapOn(o)) {
            n.push(['veil', 'L'], ['veil', 'R'], ['mapmask', 'C']);
            if (o.map === 'always') n.push(['bmwmask', 'C']);
            if (o.mapBack !== 'off') n.push(['backmask', 'C']);
        }
        return n;
    }
    /**
     * Ebenen anlegen, sobald die Bilder da sind (seit 1.9.6): ohne sliceMs oder wenn alle gespeichert sind sofort; sonst
     * rechnet ein Job die fehlenden in Zeitscheiben (je höchstens sliceMs am Stück, dann timer.set(0)) und legt danach
     * an. Ein neuer Aufruf ersetzt den laufenden Job (schon gerechnete Bilder bleiben in pre).
     */
    _buildSoon() {
        if (this.job) { this.timer.clear(this.job.t); this.job = null; }
        const o = this.opts(), todo = this._need(o).filter((n) => {
            const k = fieldKey(n[0], n[1], o);
            if (this.pre[k]) return false;
            const c = this.cache ? this.cache.read(n[0], n[1], o) : null;
            if (c) this.pre[k] = c;
            return !c;
        });
        if (!this.sliceMs || !todo.length) { this._buildNow(); return; }
        const job = this.job = { o, todo, gen: null, t: null, t0: Date.now(), slices: 0, longest: 0 };
        this.log.info('kombi: rechne ' + todo.length + ' Bilder nebenbei (' + todo.map((n) => n[0] + (n[1] === 'C' ? '' : ' ' + n[1])).join(', ') + ')');
        const step = () => this._safe('bilder', () => {
            if (this.job !== job) return;
            const s0 = Date.now();
            let last = s0;
            while (job.todo.length && last - s0 < this.sliceMs) {
                const n = job.todo[0];
                if (!job.gen) job.gen = F.make(n[0], n[1], job.o);
                const r = job.gen.next();
                last = Date.now();
                if (!r.done) continue;
                this.pre[fieldKey(n[0], n[1], job.o)] = r.value;
                if (this.cache) this.cache.put(n[0], n[1], job.o, r.value);
                job.todo.shift(); job.gen = null;
            }
            job.slices++; job.longest = Math.max(job.longest, last - s0);
            if (job.todo.length) { job.t = this.timer.set(step, 0); return; }
            this.job = null;
            this.log.info('kombi: Bilder nebenbei gerechnet (' + (Date.now() - job.t0) + ' ms in ' + job.slices + ' Scheiben, längste ' + job.longest + ' ms)');
            this._buildNow();
        });
        job.t = this.timer.set(step, 0);
    }
    /** anlegen, wenn noch verbunden und nicht schon angelegt; danach brauchen die gerechneten Bilder keinen Speicher mehr.
     * Haben sich die Einstellungen beim Rechnen geändert, fehlen Bilder: die rechnet erst ein neuer Job */
    _buildNow() {
        if (!this.cr || !this.ready || this.refs) return;
        const o = this.opts();
        if (this.sliceMs && this._need(o).some((n) => !this.pre[fieldKey(n[0], n[1], o)])) { this._buildSoon(); return; }
        this._build();
        this.pre = {};
    }

    /** was ein neues Anlegen braucht: Skala, Einpassung, Emblem */
    _key(o) { return JSON.stringify([o.rpmMax, o.redline, o.fit || null, !!o.emblem, mapOn(o) ? o.map : 'off', widgetsOn(o), o.mapBack === 'off' ? 'off' : 'black', o.shift !== 'off']); }

    /** Cut-outs über den freien Zonen (Kontrollleuchten links und rechts, die Mitte; mit Emblem und Schaltanzeige erst
     * darunter) */
    _zones() {
        if (!this.cr) return;
        // liegt die Waze-Karte in der Mitte, schnitte der Cut-out der Mitte ein Loch hinein: dann ist er weg (neue
        // Check-Control-Meldung: die Karte geht für MAP_CC_MS, der Cut-out kommt zurück, pauseMap)
        Emblem.zones(this.opts()).forEach((z) => {
            if (z.name === 'Mitte' && this.map.hosted) this.cr.cutout(TARGET, { w: 0, h: 0 }, z.id);
            else this.cr.cutout(TARGET, { x: z.x, y: z.y, w: z.w, h: z.h }, z.id);
        });
    }

    /** Soll die Waze-Karte jetzt in der M-Anzeige liegen? (Einstellung, der Renderer kann es, M-Anzeige zu sehen, keine Pause) */
    _mapWanted() {
        const o = this.opts();
        return !!(this.refs && this.cr && this.ready && (this.visible || (this.alone && o.map === 'always')) && mapOn(o) && this.cr.hostLayers && this.clock() >= this.map.pausedUntil);
    }
    /** Karte hosten oder freigeben (sie geht dann zurück in BMWs Kartenbereich, wo Waze on Cluster sie sonst zeigt) */
    _mapSync() {
        if (!this.cr) return;
        this._maskSync();
        const want = this._mapWanted();
        if (want === this.map.hosted) { this._backSync(); return; }
        if (want) {
            const ok = this.cr.host(TARGET, this._mapRect());
            if (ok === false) return;
            this.map.hosted = true;
            this.log.info('kombi: Waze-Karte im Vollbild angefordert');
            this._feedTimer(true);
        } else {
            // zuerst BMWs Kartenplatz frei, dann geht die Karte dorthin zurück
            this.map.hosted = false; this.map.state = ''; this.map.seen = false;
            this._feedTimer(false);
            this._slotSync();
            this.cr.unhost('map');
            this.log.info('kombi: Waze-Karte zurück in BMWs Kartenbereich');
        }
        this._zones();
        this._staleSync();
        this._mapVeil();
        this._keepSync();
        this._slotSync();
        this._backSync();
        this._wSync();
    }
    /** Form der Karte (seit 1.8.3, nur "überall"): in der M-Anzeige ihr Kartenfenster, in BMWs Anzeige bis an BMWs Ringe
     * (art.bmwMask). Neue Pixel ins Asset der Maske; der Renderer liest es beim Zeichnen */
    _maskSync() {
        const r = this.refs;
        if (!r || !r.maskPx || !r.mapMask) return;
        const want = this.visible ? 'm' : 'bmw';
        if (r.maskPx.now === want) return;
        if (this.cr.pixels(r.mapMask, null, r.maskPx[want]) === false) return;
        r.maskPx.now = want;
        this.log.info('kombi: Karte ' + (want === 'bmw' ? 'in BMWs Anzeige bis an die Ringe' : 'im Kartenfenster der M-Anzeige'));
    }
    /** Liegt die Karte wirklich mit Bild bei uns? Renderer "live" und Maps on cluster zeigt ein Bild (oder meldet nichts) */
    _live() { return !!(this.map.hosted && this.map.state === 'live' && this.map.pic !== false); }
    /** Zustand der Karte geändert (Renderer oder Statusdatei): gesehen merken, alles daran Hängende nachziehen */
    _mapState() {
        if (this._live()) this.map.seen = true;
        this._staleSync();
        this._mapVeil();
        this._slotSync();
        this._backSync();
        this._wSync();
    }
    /** Statusdatei von Maps on cluster lesen, solange die Karte bei uns liegt (gleich einmal, dann je PIC_POLL_MS) */
    _feedTimer(on) {
        const m = this.map;
        if (on && !m.feedT) { m.feedT = this.timer.every(() => this._feedTick(), PIC_POLL_MS); this._feedTick(); }
        else if (!on && m.feedT) { this.timer.stop(m.feedT); m.feedT = null; m.pic = null; m.picOff = 0; m.feed = ''; m.bmw = false; }
    }
    _feedTick() {
        const refs = this.refs;
        this.readFeed((st, route) => this._safe('kartenbild', () => {
            const m = this.map;
            if (!m.hosted || !m.feedT || this.refs !== refs) return;
            if (st !== m.feed) { this.log.info('kombi: Maps on cluster: ' + (st === null ? 'keine Statusdatei (wie bisher: Karte gilt mit dem Renderer als da)' : st)); m.feed = st; }
            const bmw = route === true;
            if (bmw !== m.bmw) {
                m.bmw = bmw;
                this.log.info(bmw ? 'kombi: BMWs Zielführung führt: Kartenfenster und Kartenplatz gleich frei für BMWs Navigation'
                    : 'kombi: BMWs Zielführung vorbei: die Waze-Karte kommt mit ihrem nächsten Bild zurück');
            }
            let pic = st === null ? null : st === 'showing';
            // weg erst nach PIC_LOSS_MS ohne Bild (kurze Wechsel, etwa beim Umschalten in Waze, ändern nichts); da sofort.
            // Führt BMWs Navigation, ist die Karte gleich weg und nicht mehr gesehen (Unterlage und Kartenplatz frei)
            if (bmw) { pic = false; m.picOff = 0; }
            else if (pic === false && m.pic !== false) {
                if (!m.picOff) m.picOff = this.clock();
                if (m.pic === true && this.clock() - m.picOff < PIC_LOSS_MS) pic = true;
            } else m.picOff = 0;
            const unseen = bmw && m.seen;
            if (unseen) m.seen = false;
            if (pic === m.pic && !unseen) return;
            if (pic !== m.pic) {
                m.pic = pic;
                this.log.info('kombi: Kartenbild ' + (pic === true ? 'da' : pic === false ? (bmw ? 'weg (BMWs Zielführung)' : 'weg (kein Bild vom Handy)') : 'unbekannt'));
            }
            this._mapState();
        }));
    }
    /** Wartet die Karte nach einem Bild länger als MAP_STALE_MS, gilt sie als nicht gesehen: Unterlage und BMWs
     * Kartenplatz frei, bis wieder eines kommt (hosting live setzt map.seen neu) */
    _staleSync() {
        const m = this.map, wait = m.hosted && m.seen && !this._live();
        if (!wait) { if (m.stale) { this.timer.clear(m.stale); m.stale = null; } return; }
        if (m.stale) return;
        m.stale = this.timer.set(() => this._safe('karte', () => {
            const n = this.map;
            n.stale = null;
            if (!n.hosted || !n.seen || this._live()) return;
            n.seen = false;
            this.log.info('kombi: Waze-Karte seit ' + Math.round(MAP_STALE_MS / 1000) + ' s ohne Bild: BMWs Mitte und Kartenplatz frei bis zum nächsten Bild');
            this._slotSync();
            this._backSync();
        }), MAP_STALE_MS);
    }
    /** BMWs Kartenplatz: gehalten, solange die Karte bei uns liegt und einmal lief (auch "überall" in BMWs Anzeige) */
    _slotSync() {
        const r = this.refs;
        if (!r || !r.slot || !this.cr) return;
        const on = this.map.hosted && this.map.seen;
        if (on === !!r.slotOn) return;
        r.slotOn = on;
        this.cr.set(r.slot, { visible: on });
    }
    /** Unterlage: zu sehen, solange die Karte in der M-Anzeige liegt und einmal lief (nicht in BMWs Anzeige, nicht in der
     * Pause) */
    _backSync() {
        const r = this.refs;
        if (!r || !r.back || !this.cr) return;
        const on = this.map.hosted && this.map.seen && this.visible;
        if (on === !!r.backOn) return;
        r.backOn = on;
        this.cr.set(r.back, { visible: on });
    }
    /** Seitenfläche durchsichtig (u_map 1), nur solange die Karte wirklich dahinter liegt (Renderer meldet "live");
     * sonst sofort wieder deckend, sonst sähe man darunter BMWs Fläche und Nadel */
    _mapVeil() {
        if (!this.refs || !this.cr || !this.tw.map) return;
        const want = this._live() && this.refs.veil ? 1 : 0;
        if (want === this.tw.map.to[0]) return;
        // zurück: dieselbe Animation ersetzt (eine laufende zum Durchsichtigen endet damit), in 1 ms auf 0
        this._animate('map', [want], want ? VEIL_MS : 1);
    }
    /** Größe der Karte, wie der Renderer sie meldet (targets "map:WxH"; normal 1088x480, mit unseren Werkzeugen 1632x720) */
    _mapSource() {
        const m = /(?:^|,)\s*map\s*:\s*(\d+)x(\d+)/i.exec(String((this.cr && this.cr.targets) || ''));
        const w = m ? parseInt(m[1], 10) : 0, h = m ? parseInt(m[2], 10) : 0;
        return w >= 64 && h >= 32 ? { w, h } : { w: 1088, h: 480 };
    }
    /** Auftrag an den Renderer: wo die Karte liegt und welcher Teil davon (wie FullView: das Bild steht für die Höhe
     * 0-720 des Kombis, gezeigt wird y 76-616, die Breite ganz; so bleibt das Seitenverhältnis) */
    _mapRect() {
        const ms = this._mapSource();
        const sy = Math.max(0, Math.min(ms.h - 32, Math.floor(ms.h * MAP.y / MAP.H) & ~1));
        const sh = Math.max(32, Math.min(ms.h - sy, Math.floor(ms.h * MAP.h / MAP.H) & ~1));
        const r = { target: 'map', x: MAP.x, y: MAP.y, w: MAP.w, h: MAP.h, src_x: 0, src_y: sy, src_w: ms.w, src_h: sh, shown: 1 };
        if (this._masked()) r.mask = this.refs.mapMask;
        return r;
    }
    /** Neue Check-Control-Meldung: die Karte für ms weg (die Mitte ist wieder frei, mit Cut-out), danach wieder da */
    pauseMap(ms) {
        if (!this.cr) return false;
        const was = this.map.hosted;
        this.map.pausedUntil = this.clock() + (ms || MAP_CC_MS);
        if (this.map.timer) this.timer.clear(this.map.timer);
        this.map.timer = this.timer.set(() => this._safe('karte', () => { this.map.timer = null; this._mapSync(); }), (ms || MAP_CC_MS) + 20);
        this._mapSync();
        return was;
    }
    /** Für die Statuszeile: Zustand der Waze-Karte oder '' */
    /** die Karte wird auf das Kartenfenster zugeschnitten (unser cluster-render, Maske angelegt) */
    _masked() { return !!(this.cr && this.cr.hostMaskAsset && this.refs && this.refs.mapMask); }
    mapStatus() {
        const o = this.opts();
        if (!mapOn(o)) return '';
        if (this.cr && this.ready && !this.cr.hostLayers) return 'Waze-Karte: Cluster-Renderer zu alt (Hosting fehlt)';
        if (this.clock() < this.map.pausedUntil) return 'Waze-Karte: Pause (Check-Control)';
        if (!this.map.hosted) return '';
        const ms = this._mapSource();
        if (this.map.bmw) return 'Waze-Karte aus, solange BMWs Zielführung führt';
        if (this.map.state === 'live' && this.map.pic === false) return 'Waze-Karte wartet (kein Bild vom Handy)';
        return this.map.state === 'live' ? 'Waze-Karte im Kombi (' + ms.w + 'x' + ms.h + (this._masked() ? '' : ', ohne Zuschnitt: Werkzeuge der M Kombi fehlen') + ')' : 'Waze-Karte wartet' + (this.map.reason ? ' (' + this.map.reason + ')' : '');
    }

    /** Einstellungen geändert: Skala oder Einpassung -> alles neu, sonst nur Uniforms */
    reconfigure() {
        if (!this.cr || !this.refs) return;
        const o = this.opts();
        if (this._key(o) !== this.built) {
            this.log.info('kombi: Skala/Lage geändert, Ebenen neu');
            this._dropAll();
            this._buildSoon();
            return;
        }
        ['L', 'R'].forEach((s) => { if (this.refs.fx[s]) this.cr.uniform(this.refs.fx[s], 'u_bg', [o.bg ? 1 : 0]); });
        if (this.wg) this.wg.style(o);
        this._mapSync();
        this._wSync();
    }

    _dropAll() {
        this._frameStop();
        const r0 = this.refs;
        if (r0 && r0.slot && this.cr) { try { this.cr.drop(r0.slot); } catch (e) { /* weg */ } r0.slot = 0; }
        if (this.map.hosted && this.cr) { try { this.cr.unhost('map'); } catch (e) { /* weg */ } }
        this.map.hosted = false; this.map.seen = false;
        this._feedTimer(false);
        this._staleSync();
        this._introStop(false);
        this._stopFade();
        this._stopEnds();
        this._blink(false);
        this._wTimer(false);
        if (this.wg) { try { this.wg.drop(); } catch (e) { /* weg */ } this.wg = null; }
        const r = this.refs;
        if (!r) return;
        // erst die Ebenen, dann die Bilder: ein Bild, aus dem noch eine Ebene liest, lehnt der Dienst ab ("asset in use")
        // und es bliebe liegen (bis 1.8.2 die Maske der Unterlage, je Neuanlegen eine: der Speicher lief voll, dann
        // wurde die Schrift der Zusatzanzeigen abgelehnt)
        const txt = r.txt ? Object.keys(r.txt).map((k) => r.txt[k]) : [];
        const all = [].concat(Object.keys(r.img).map((k) => r.img[k]), Object.keys(r.fx).map((k) => r.fx[k]), txt, r.keep ? [r.keep] : [], r.back ? [r.back] : [], r.assets);
        all.forEach((ref) => { try { if (ref) this.cr.drop(ref); } catch (e) { /* weg */ } });
        this.refs = null; this.accNum = null;
        this._accGlide(null); this.accTo = null; this.accV = null; this.accMode = null;
    }

    _stopFade() { this.fadeT.forEach((t) => this.timer.clear(t)); this.fadeT = []; }
    _setFx(on) { const r = this.refs; this.fxOn = on; Object.keys(r.fx).forEach((k) => this.cr.set(r.fx[k], { visible: on })); }
    /** Bildebenen der M-Anzeige an/aus; das Emblem bleibt, solange es auch in BMWs Anzeige steht (emblemAlone) */
    _setImg(on) {
        const r = this.refs;
        Object.keys(r.img).forEach((k) => this.cr.set(r.img[k], { visible: on || (k === 'emblem' && !!this.emblemAlone) }));
        this.imgOn = on;
        this._accNum(null);
    }
    /** u_fade beider Seiten: sofort (dur 0) oder animiert */
    _fade(to, dur) {
        if (!dur) { if (this.endT.fade) { this.timer.clear(this.endT.fade); this.endT.fade = null; } this.tw.fade.go(this.clock(), [to], 0); Object.keys(this.refs.fx).forEach((s) => this.cr.uniform(this.refs.fx[s], 'u_fade', [to])); return; }
        this._animate('fade', [to], dur);
    }
    _later(ms, fn) {
        const refs = this.refs;
        this.fadeT.push(this.timer.set(() => this._safe('blende', () => { if (this.refs === refs && this.cr) fn(); }), ms));
    }

    _visible(on, fade) {
        if (on === this.visible || !this.refs) return;
        this.visible = on;
        this._stopFade();
        this._stopEnds();
        if (!on) { this._blink(false); this._introStop(true); this._frameStop(); }
        if (!fade || this.opts().smooth === 'direct') {
            this._fade(1, 0);
            this._setFx(on);
            this._setImg(on);
        } else if (on) {
            if (!this.fxOn) { this._fade(0, 0); this._setFx(true); }
            this._fade(1, FADE_MS);
            this._later(FADE_MS / 2, () => this._setImg(true));
        } else {
            this._fade(0, FADE_MS);
            this._later(FADE_MS / 2, () => this._setImg(false));
            this._later(FADE_MS + 30, () => this._setFx(false));
        }
        if (on) this._safe('warmlauf', () => this._warmSync());
        this.log.info('kombi: ' + (on ? 'gezeigt' : 'verborgen, BMWs Anzeige zurück') + (fade ? ' (überblendet)' : ''));
        this.checkAt = on ? this.clock() + CHECK_MS : 0;
        this._mapSync();
        this._keepSync();
        this._wSync();
        if (on) this._frameGo();
        if (on && this.introNext) this._introStart();
    }

    /** Startanimation: 'full' (Zeigerausschlag und Logo) oder 'logo' */
    _introStart() {
        const kind = this.introNext;
        this.introNext = null;
        if (!this.refs || !kind) return;
        const o = this.opts(), em = o.emblem && this.refs.img.emblem ? Emblem.load() : null;
        if (kind === 'logo' && !em) return;
        this._introStop(false);
        // erst die Bilder (beim ersten Mal gerechnet), dann die Uhr: sonst begänne die Animation um die Rechenzeit zu spät
        const frames = em ? this._logoNow(em) : null;
        this.intro = { kind, t0: this.clock(), frames, frame: -1, timer: null };
        if (em) this.cr.set(this.refs.img.emblem, { fps: Math.round(1000 / Intro.T.frame) });
        this.log.info('kombi: Startanimation (' + (kind === 'full' ? 'Zeigerausschlag und Logo' : 'Logo') + ')');
        this._introTick();
        this.intro.timer = this.timer.every(() => this._safe('intro', () => this._introTick()), Intro.T.frame);
    }
    /**
     * Bilder der Startanimation vorab (seit 1.9.7 wie die Bilder seit 1.9.6): mit sliceMs in Zeitscheiben
     * (Intro.logoFramesG, je höchstens sliceMs am Stück, dann timer.set(0)), ohne am Stück wie bis 1.9.6.
     */
    _logoSoon(em) {
        this._logoStop();
        if (!this.sliceMs) { this.logoJob = { em, gen: null, t: this.timer.set(() => { this.logoJob = null; this._safe('intro', () => Intro.logoFrames(em)); }, 0) }; return; }
        if (Intro.logoReady(em)) return;
        const job = this.logoJob = { em, gen: Intro.logoFramesG(em), t: null, t0: Date.now(), slices: 0, longest: 0 };
        const step = () => this._safe('intro', () => {
            if (this.logoJob !== job) return;
            const s0 = Date.now();
            let last = s0, r = { done: false };
            while (!r.done && last - s0 < this.sliceMs) { r = job.gen.next(); last = Date.now(); }
            job.slices++; job.longest = Math.max(job.longest, last - s0);
            if (!r.done) { job.t = this.timer.set(step, 0); return; }
            this.logoJob = null;
            this.log.info('kombi: Startanimation vorab gerechnet (' + r.value.length + ' Bilder, ' + (Date.now() - job.t0) + ' ms in ' + job.slices + ' Scheiben, längste ' + job.longest + ' ms)');
        });
        job.t = this.timer.set(step, 0);
    }
    /** alle Bilder jetzt (Start der Animation): einen laufenden Job zu Ende rechnen (was er hat, bleibt), sonst wie bisher */
    _logoNow(em) {
        const job = this.logoJob;
        if (job && job.gen && job.em === em) {
            this.timer.clear(job.t); this.logoJob = null;
            let r;
            do r = job.gen.next(); while (!r.done);
            return r.value;
        }
        this._logoStop();
        return Intro.logoFrames(em);
    }
    _logoStop() { if (this.logoJob) { this.timer.clear(this.logoJob.t); this.logoJob = null; } }
    /** beenden; restore: Emblem wieder als ruhiges Bild (sonst bleibt ein Zwischenbild stehen) */
    _introStop(restore) {
        const it = this.intro;
        if (!it) return;
        this.intro = null;
        if (it.timer) this.timer.stop(it.timer);
        if (this.refs && this.cr && it.frames && this.refs.img.emblem) {
            if (restore || it.frame !== it.frames.length - 1) this.cr.pixels(this.refs.img.emblem, null, it.frames[it.frames.length - 1]);
            this.cr.set(this.refs.img.emblem, { fps: 1 });
        }
    }
    _introTick() {
        const it = this.intro;
        if (!it || !this.refs) return;
        const t = this.clock() - it.t0, o = this.opts();
        if (it.frames) {
            const n = Math.min(it.frames.length - 1, Math.floor(t / Intro.T.frame));
            if (n !== it.frame) { it.frame = n; this.cr.pixels(this.refs.img.emblem, null, it.frames[n]); }
        }
        if (it.kind === 'full') {
            const st = this.lastSt, liveR = (st.rpm || 0) / 1000 / o.rpmMax, liveS = (st.speed || 0) / Gm.SPEED_MAX;
            const fR = Intro.sweep(t, liveR), fS = Intro.sweep(t, liveS);
            if (fR !== null) {
                this._move('L', fS, Intro.T.frame * Motion.SPAN);
                this._move('R', fR, Intro.T.frame * Motion.SPAN);
                this._shiftShow(Shift.state(fR * o.rpmMax * 1000, this.shift.lim || o.redline, o.shift === 'off' ? 'off' : 'glow', 0));
            }
        }
        if (t >= Intro.T.total) {
            this._introStop(false);
            this.update(this.lastSt, 'slow');     // zurück auf die Meldungen des Autos
        }
    }
    /** Startanimation jetzt (nur wenn sichtbar): 'full' oder 'logo' */
    playIntro(kind) {
        if (!this.refs || !this.visible || !kind) return false;
        this.introNext = kind;
        this._introStart();
        return !!this.intro;
    }
    /** Für die Vorschau: läuft eine Startanimation? { kind, t } oder null */
    introState() { return this.intro ? { kind: this.intro.kind, t: this.clock() - this.intro.t0 } : null; }

    /** Schaltanzeige: u_lit, u_red, u_on setzen (je nur bei Änderung; u_lit in Schritten von 0,02, ganz aus und ganz an
     * immer genau) */
    _shiftShow(st) {
        const fx = this.refs && this.refs.fx.S, s = this.shift.sent;
        if (!fx || !s) return;
        const lit = Math.round(st.lit * 100) / 100, edge = (v) => v === 0 || v === Shift.N;
        if (Math.abs(lit - s.lit) >= 0.02 || (lit !== s.lit && (edge(lit) || edge(s.lit)))) { s.lit = lit; this.cr.uniform(fx, 'u_lit', [lit]); }
        if (st.red !== s.red) { s.red = st.red; this.cr.uniform(fx, 'u_red', [st.red]); }
        if (st.on !== s.on) { s.on = st.on; this.cr.uniform(fx, 'u_on', [st.on]); }
    }
    _shiftNow() {
        const o = this.opts(), mode = o.shift || 'flash', red = this.shift.lim || o.redline;
        const st = Shift.state(this.shift.rpm, red, mode, this.clock(), this.shift.red);
        this.shift.red = !!st.red;
        this._shiftShow(st);
        this._blink(this.visible && Shift.blinking(this.shift.rpm, red, mode, this.shift.red));
    }

    /* ---------- Warmlauf (seit 1.9.0) ---------- */
    /** Grenze (x1000 U/min) zur jetzigen Öltemperatur (warm.js; ohne Öltemperatur oder warm "off": o.redline) */
    _limit(o) {
        let oil = null;
        try { oil = this.oilOf(); } catch (e) { oil = null; }
        return this.warm.at(oil, o.redline, o);
    }
    /** Grenze nachziehen: Schaltanzeige gleich, Bild des Bereichs nur bei einer neuen Stufe (neue Pixel, gleiches Rechteck) */
    _warmSync() {
        const r = this.refs;
        if (!r || !this.cr) return;
        const o = this.opts(), lim = this._limit(o);
        this.shift.lim = lim;
        if (lim === this.zoneLim || !r.img.zone || !r.zoneWH) return;
        const zf = F.rpmZone(o, lim);
        if (zf.w !== r.zoneWH[0] || zf.h !== r.zoneWH[1] || this.cr.pixels(r.img.zone, null, zf.pixels) === false) return;
        const was = this.zoneLim;
        this.zoneLim = lim;
        if (this.warmLog >= WARM_LOG) return;
        this.warmLog++;
        const oil = this.warm.t, rpm = Math.round(lim * 1000);
        this.log.info('kombi: Warmlauf' + (lim >= o.redline ? ' vorbei' : '') + ': rot ab ' + rpm + ' U/min' + (oil !== null ? ' (Öl ' + Math.round(oil) + ' °C)' : '') + (was !== null && lim < was ? ', wieder kälter' : ''));
    }
    /** eigener Takt nur, solange es blinkt */
    _blink(on) {
        if (on && !this.shift.blink) this.shift.blink = this.timer.every(() => this._safe('blink', () => this._shiftNow()), BLINK_MS);
        else if (!on && this.shift.blink) { this.timer.stop(this.shift.blink); this.shift.blink = null; }
    }

    /** Animieren: key 'still' (u_still beider Seiten) oder 'fade' (u_fade aller Effektebenen, mit Schaltanzeige), linear */
    _animate(key, to, dur) {
        const tw = this.tw[key];
        if (!tw) return;
        const now = this.clock(), from = tw.go(now, to, dur), r3 = (x) => Math.round(x * 1000) / 1000;
        // u_fade auch für die Schaltanzeige (S), u_still und u_map nur für die Instrumente
        const keys = key === 'fade' ? Object.keys(this.refs.fx) : ['L', 'R'];
        keys.forEach((s) => {
            const fx = this.refs.fx[s], id = key + s;
            if (!fx) return;
            if (this.opts().smooth === 'direct') { this.cr.uniform(fx, 'u_' + key, to); return; }
            this.anim[id] = this.cr.animate(fx, { property: 'uniform', name: 'u_' + key, anim: this.anim[id], keys: [[0].concat(from.map(r3)), [Math.round(dur)].concat(to.map(r3))] });
        });
        // danach den Endwert noch einmal selbst: läuft die Animation im Renderer nicht (oder wird sie verworfen), steht er
        // trotzdem (sonst bliebe z. B. u_fade auf 0 und die Instrumente unsichtbar, während die Bilder schon da sind)
        // (nur für das, was sichtbar macht: u_fade und u_map; das Glühen im Stand darf auch einmal ausbleiben)
        if (this.opts().smooth === 'direct' || (key !== 'fade' && key !== 'map')) return;
        if (this.endT[key]) this.timer.clear(this.endT[key]);
        const refs = this.refs;
        this.endT[key] = this.timer.set(() => this._safe('ende', () => {
            this.endT[key] = null;
            if (this.refs !== refs || !this.cr) return;
            keys.forEach((s) => { if (refs.fx[s]) this.cr.uniform(refs.fx[s], 'u_' + key, to); });
        }), Math.round(dur) + END_MS);
    }

    /** u_nd eines Zeigers zum Skalenanteil f; die Richtung ohne Sprung über ±180° zur vorigen */
    _nd(side, f, o) {
        const v = Sh.needle(side, f, o.rpmMax).u_nd, prev = this.dir[side];
        if (prev !== null) while (v[2] - prev > 180) v[2] -= 360;
        if (prev !== null) while (v[2] - prev < -180) v[2] += 360;
        this.dir[side] = v[2];
        return v;
    }

    /** Zeiger side ('L' / 'R') weich zum Skalenanteil f, in dur ms (motion.js); die Stellen dazwischen rechnet der Takt
     * (_frame) und setzt u_nd selbst: Animationen im Renderer, je Meldung ersetzt, ruckelten im Auto (bis 1.4.x) */
    _move(side, f, dur, trend) {
        const fx = this.refs && this.refs.fx[side], g = this.gl[side];
        if (!fx || !g) return;
        const o = this.opts(), now = this.clock(), r2 = (x) => Math.round(x * 100) / 100;
        f = Math.max(0, Math.min(1, f));
        if (o.smooth === 'direct') { g.jump(now, f); this.sent[side] = f; this.cr.uniform(fx, 'u_nd', this._nd(side, f, o).map(r2)); return; }
        g.go(now, f, dur, KEY_MS, trend || 0);
        this._frameGo();
    }
    /** Takt starten, solange sich ein Zeiger bewegt (läuft er schon, setzt das nächste Bild die neue Bewegung fort: ein Bild
     * zusätzlich je Meldung brächte nur mehr Befehle, der Renderer zeigt ohnehin das letzte je Bild) */
    _frameGo() { if (!this.frameT && this._frame()) this.frameT = this.timer.every(() => this._safe('takt', () => this._frame()), FRAME_MS); }
    /** ein Bild der Zeiger: beide auf ihre Stelle der weichen Bewegung zur jetzigen Zeit (nur, wenn sie sich bewegt haben);
     * true, solange einer noch unterwegs ist */
    _frame() {
        if (!this.refs || !this.cr || !this.visible) { this._frameStop(); return false; }
        const o = this.opts(), now = this.clock(), r2 = (x) => Math.round(x * 100) / 100;
        let moving = false;
        ['L', 'R'].forEach((s) => {
            const fx = this.refs.fx[s], g = this.gl[s];
            if (!fx || !g) return;
            if (now < g.until) moving = true;
            const p = g.pos(now);
            if (this.sent[s] !== null && Math.abs(p - this.sent[s]) < 0.00005) return;
            this.sent[s] = p;
            this.cr.uniform(fx, 'u_nd', this._nd(s, p, o).map(r2));
        });
        if (!moving) this._frameStop();
        return moving;
    }
    _frameStop() { if (this.frameT) { this.timer.stop(this.frameT); this.frameT = null; } }

    /** neue Werte je Sekunde (geänderte Meldungen) und ihr Abstand (Median, längster) ins Protokoll, solange die M-Anzeige zu sehen ist */
    _stats(now) {
        const S = this.stats;
        if (!S.at) { S.at = now; return; }
        if (now - S.at < STATS_MS) return;
        const sec = (now - S.at) / 1000, part = (name, list) => {
            if (list.length < 2) return name + ' ' + list.length + ' Meldung(en)';
            const d = []; for (let i = 1; i < list.length; i++) d.push(list[i] - list[i - 1]);
            d.sort((a, b) => a - b);
            return name + ' ' + (list.length / sec).toFixed(1) + '/s (Abstand ' + Math.round(d[d.length >> 1]) + ' ms, längster ' + Math.round(d[d.length - 1]) + ' ms)';
        };
        if (this.visible && (S.L.length || S.R.length)) this.log.info('kombi: neue Werte ' + part('Drehzahl', S.R) + ', ' + part('Tempo', S.L) + ', Zeiger ' + Math.round(Motion.duration(this.iv.R.value())) + '/' + Math.round(Motion.duration(this.iv.L.value())) + ' ms');
        S.at = now; S.L = []; S.R = [];
    }

    /**
     * Neuer Stand vom Auto (nur echte Daten, nie Demo): { speed, rpm }.
     * kind: 'live' (eine Meldung des Autos) | 'slow' (der 250-ms-Takt).
     */
    update(st, kind) {
        if (!this.refs || !this.cr || !this.ready) return;
        if (this.checkAt && this.clock() >= this.checkAt) this._safe('ebenen', () => this._checkLayers());
        // Tempo wie eingestellt (Signal oder wie BMWs Tacho): Zeiger und Digitaltempo gleich
        const sp = Wg.shownSpeed(st.speed, this.opts().speedShow);
        if (this.wg && this.wg.on) this._safe('tempo', () => { this.wg.speed(sp); this.wg.power(st.torque, st.rpm); });
        this.lastSt = { speed: sp, rpm: st.rpm || 0 };
        // Startanimation: die Zeiger gehören ihr; fährt das Auto los, endet sie sofort
        if (this.intro && this.intro.kind === 'full') {
            if ((st.speed || 0) < 3) return;
            this.log.info('kombi: Auto fährt, Startanimation abgebrochen');
            this._introStop(true);
        }
        this._safe('update', () => {
            const o = this.opts(), now = this.clock();
            // je Zeiger: neuer Wert -> weiche Bewegung dorthin, etwas länger als der Abstand der Meldungen (motion.js)
            const f = { L: sp / Gm.SPEED_MAX, R: (st.rpm || 0) / 1000 / o.rpmMax }, raw = { L: st.speed || 0, R: st.rpm || 0 };
            ['L', 'R'].forEach((k) => {
                // Trend: wie schnell sich der Wert zwischen den letzten beiden Meldungen änderte (Lücken zählen nicht)
                let trend = 0;
                if (kind !== 'slow' && raw[k] !== this.raw[k]) {
                    this.iv[k].add(now); if (this.stats[k].length < 5000) this.stats[k].push(now);
                    const p = this.prevF[k], fc = Math.max(0, Math.min(1, f[k]));
                    if (p && now - p.t >= 15 && now - p.t <= 1500) trend = (fc - p.f) / (now - p.t);
                    this.prevF[k] = { f: fc, t: now };
                }
                this.raw[k] = raw[k];
                if (Math.abs(Math.max(0, Math.min(1, f[k])) - this.gl[k].target) < 0.0002) return;
                this._move(k, f[k], kind === 'slow' ? 250 : Motion.duration(this.iv[k].value()), trend);
            });
            this._stats(now);
            // Glühen nur im Stand: sanft ein- und ausblenden
            const still = Glow.standstill(st.speed || 0);
            if (Math.abs(still - this.tw.still.to[0]) > 0.02) this._animate('still', [still], 350);
            // Warmlauf (Grenze für Bereich und Schaltanzeige), dann die Schaltanzeige
            this._warmSync();
            this.shift.rpm = st.rpm || 0;
            this._shiftNow();
            this._accSync();
        });
    }

    /* ---------- Abstandstempomat (seit 1.8.7) ---------- */
    /** Marke am Tacho (u_acc des Tachos) und das Wunschtempo daneben nach dem Stand des Tempomaten; nur bei Änderung
     * (Einstellung acc "off": nichts). Skalenziffern verschwinden nur, wenn die Zahl auch kommt (Renderer mit Text) */
    _accSync() {
        const fx = this.refs && this.refs.fx.L;
        if (!fx || !this.cr) return;
        const o = this.opts();
        let a = null;
        try { a = o.acc === 'off' ? null : this.accOf(); } catch (e) { a = null; }
        const v = a && typeof a.speed === 'number' && isFinite(a.speed) ? a.speed : null, mode = a ? a.mode : null;
        if (v !== this.accTo || mode !== this.accMode) {
            // neues Wunschtempo: von der jetzigen Stelle weich hinüber (gleiche Art, zu sehen, mit Übergängen), sonst sofort
            const glide = v !== null && this.accTo !== null && this.accV !== null && mode === this.accMode && !!this.fxOn && o.smooth !== 'direct';
            this._accGlide(glide ? { a: this.accV, b: v, at: this.clock() } : null);
            if (!glide) this.accV = v;
            this.accTo = v; this.accMode = mode;
        }
        this.accA = a;
        this._accDraw();
    }
    /** ein Übergang der Marke starten (g: { a: von, b: nach, at }) oder beenden (null) */
    _accGlide(g) {
        if (this.accGl && this.accGl.t) this.timer.stop(this.accGl.t);
        this.accGl = g;
        if (g) g.t = this.timer.every(() => this._safe('tempomat', () => this._accStep()), ACC_STEP_MS);
    }
    _accStep() {
        const g = this.accGl;
        if (!g) return;
        const k = Math.min(1, Math.max(0, (this.clock() - g.at) / ACC_GLIDE_MS));
        this.accV = k >= 1 ? g.b : Math.round((g.a + (g.b - g.a) * Wg.ease(k)) * 100) / 100;
        if (k >= 1) this._accGlide(null);
        this._accDraw();
    }
    /** Marke, verdeckte Ziffern und Zahl zur Stelle accV (beim Gleiten zwischen altem und neuem Wunschtempo) */
    _accDraw() {
        const fx = this.refs && this.refs.fx.L;
        if (!fx || !this.cr) return;
        const o = this.opts(), a0 = this.accA;
        const a = a0 && this.accV !== null && this.accV !== a0.speed ? Object.assign({}, a0, { at: this.accV }) : a0;
        const u = Sh.accMark(a, o), key = u.join(',');
        if (key !== this.accSent) { this.accSent = key; this.cr.uniform(fx, 'u_acc', u); }
        const lab = Sh.accLabel(a, o), no = [0, 0, 0, 0], hide = this.accNum ? lab.hide.concat(lab.lines) : [no, no, no, no], hk = hide.join(';');
        if (hk !== this.hdSent) {
            this.hdSent = hk;
            ['u_hd0', 'u_hd1', 'u_hl0', 'u_hl1'].forEach((nm, i) => this.cr.uniform(fx, nm, hide[i]));
        }
        this._accNum(lab);
    }
    /** Wunschtempo am Tacho (lab: shader.accLabel; null: nur die Sichtbarkeit): Text, Farbe wie die Marke und Lage (Mitte
     * auf lab.c) nur bei Änderung; zu sehen mit den Bildebenen der M-Anzeige */
    _accNum(lab) {
        const n = this.accNum;
        if (!n || !this.cr) return;
        if (lab) {
            n.kind = lab.kind;
            if (lab.text !== n.text) { n.text = lab.text; this.cr.setText(n.ref, lab.text); }
            const col = lab.kind ? Sh.ACC_RGB[lab.kind].concat([1]) : null;
            if (col && col.join(',') !== n.col) { n.col = col.join(','); this.cr.textStyle(n.ref, { color: col }); }
            if (lab.c) {
                const p = Gm.fwd(lab.c, 'L', this.opts()), x = Math.round(p[0] - n.w / 2), y = Math.round(p[1] - n.h / 2);
                if (x !== n.x || y !== n.y) { n.x = x; n.y = y; this.cr.set(n.ref, { x, y }); }
            }
        }
        const on = !!this.imgOn && n.kind > 0 && !!n.text;
        if (on !== n.on) { n.on = on; this.cr.set(n.ref, { visible: on }); }
    }
    /** Für Simulator und Tests: was am Tacho zum Tempomaten steht ({ text, on, x, y, col }) oder null */
    accNumState() { const n = this.accNum; return n ? { text: n.text, on: n.on, x: n.x, y: n.y, w: n.w, h: n.h, col: n.col } : null; }
    /** der Tempomat hat sich geändert (main.js, acc.onChange): Marke und Zusatzanzeige gleich nachziehen */
    accNow() {
        this._safe('tempomat', () => this._accSync());
        this.widgetsNow();
    }

    /* ---------- Karte in BMWs Anzeige und Zusatzanzeigen ---------- */
    /** Karte auch ohne M-Anzeige (in BMWs Anzeige) liegen lassen: main.js, nur bei Einstellung "always" und weichem Grund */
    mapAlone(on) {
        on = !!on;
        if (on === this.alone) return;
        this.alone = on;
        if (on && !this.cr) this._connect();
        if (!this.refs) return;
        this.log.info('kombi: Waze-Karte ' + (on ? 'auch in BMWs Anzeige' : 'nur in der M-Anzeige'));
        this._mapSync();
        this._keepSync();
        this._wSync();
    }
    /** Tempo (und seit 1.9.0 die Leistungsbalken, st: { torque, rpm }) für die Zusatzanzeigen, solange die M-Anzeige
     * nicht zu sehen ist (Karte in BMWs Anzeige) */
    widgetSpeed(v, st) {
        if (!this.wg || !this.wg.on || this.visible) return;
        this._safe('tempo', () => { this.wg.speed(Wg.shownSpeed(v, this.opts().speedShow)); if (st) this.wg.power(st.torque, st.rpm); });
    }
    /** Halter der Karte: nur sichtbar, solange die Karte ohne M-Anzeige liegt */
    _keepSync() {
        const r = this.refs;
        if (!r || !r.keep || !this.cr) return;
        const on = this.map.hosted && !this.visible;
        if (on === !!r.keepOn) return;
        r.keepOn = on;
        this.cr.set(r.keep, { visible: on });
    }
    /** Zusatzanzeigen an oder aus: Einstellung widgets "map" nur, solange die Karte wirklich da ist; "always" auch in der
     * M-Anzeige ohne Karte; in BMWs Anzeige nur mit Karte */
    _wSync() {
        this._emblemSync();
        if (!this.wg) return;
        const o = this.opts(), live = this._live();
        const on = this.ready && (o.widgets === 'always' ? (this.visible || live) : o.widgets === 'map' ? live : false);
        if (on === this.wg.on) {
            // Karte kam oder ging, die Anzeigen bleiben: Digitaltempo und Platten gleich nachziehen
            if (on && this.wg.live !== live) this._safe('zusatz', () => this.wg.tick(this._extra(), o));
            return;
        }
        this._safe('zusatz', () => {
            this.wg.show(on, o, on ? this._extra() : null);
            this._wTimer(on);
            this.log.info('kombi: Zusatzanzeigen ' + (on ? 'an' : 'aus'));
        });
    }
    /** Emblem auch in BMWs Anzeige (seit 1.8.7, Einstellung emblem "always"): solange die M-Anzeige verborgen ist und
     * die Karte dort wirklich liegt (wie die Zusatzanzeigen); sonst gehört das Emblem der M-Anzeige (_setImg). Weg erst
     * nach EMBLEM_OFF_MS: kommt gleich die M-Anzeige (main.js ruft mapAlone(false) vor show(true)), bricht _visible das
     * ab und das Emblem bleibt einfach stehen, ohne kurz zu verschwinden */
    _emblemSync() {
        const r = this.refs;
        if (!r || !r.img.emblem || !this.cr) return;
        const on = !!this.opts().emblemMap && !this.visible && this.alone && this._live();
        if (on === !!this.emblemAlone) return;
        this.emblemAlone = on;
        if (on) this.cr.set(r.img.emblem, { visible: true });
        else if (!this.visible) this._later(EMBLEM_OFF_MS, () => { if (!this.visible && !this.emblemAlone && this.refs.img.emblem) this.cr.set(this.refs.img.emblem, { visible: false }); });
        this.log.info('kombi: Emblem ' + (on ? 'auch in BMWs Anzeige' : 'nur in der M-Anzeige'));
    }
    _extra() {
        let x = {};
        try { x = this.extra() || {}; } catch (e) { x = {}; }
        if (typeof x.speed === 'number') x.speed = Wg.shownSpeed(x.speed, this.opts().speedShow);
        x.mapLive = this._live();
        return x;
    }
    _wTimer(on) {
        if (on && !this.wgT) this.wgT = this.timer.every(() => this._safe('zusatz', () => { if (this.wg && this.wg.on) this.wg.tick(this._extra(), this.opts()); }), Wg.TICK_MS);
        else if (!on && this.wgT) { this.timer.stop(this.wgT); this.wgT = null; }
    }
    /** gleich ein Takt der Zusatzanzeigen (BC-Taste gedrückt, neues Cover), statt bis zu TICK_MS zu warten */
    widgetsNow() {
        if (this.wg && this.wg.on) this._safe('zusatz', () => this.wg.tick(this._extra(), this.opts()));
    }
    /** Fahrzeug davor bewegt sich (ahead.onPlace): Platz des Autos über dem Digitaltempo, null = keins */
    carNow(place) {
        if (this.wg && this.wg.on) this._safe('fahrzeug davor', () => this.wg.follow(place));
    }
    /** Für Simulator und Tests: was die Zusatzanzeigen zeigen, oder null */
    widgetState() { return this.wg ? this.wg.state() : null; }

    /** Für die Statuszeile: { kind: 'on' | 'wait' | 'off' | 'error', text } */
    status() {
        if (this.err) return { kind: 'error', text: this.err.text };
        if (!this.wantOn && this.alone && this.map.hosted) { const m = this.mapStatus(); return { kind: 'on', text: 'Kombi: BMW-Anzeige' + (m ? ' · ' + m : ' · Waze-Karte') }; }
        if (!this.wantOn) return { kind: 'off', text: 'Kombi: BMW-Anzeige' };
        if (!this.cr || !this.ready) return { kind: 'wait', text: 'Verbinde mit dem Cluster-Renderer' };
        if (this.refused && this.clock() - this.refused.at < 30000) return { kind: 'error', text: 'Abgelehnt: ' + (this.refused.reason || this.refused.op) };
        const t = this.target.state;
        if (this.old) return { kind: 'wait', text: 'Cluster-Renderer veraltet: im Store auf 0.8.19 oder neuer aktualisieren' };
        if (t === 'shown' || t === 'lingering') { const m = this.mapStatus(); return { kind: 'on', text: 'Kombi: M-Anzeige aktiv' + (m ? ' · ' + m : '') }; }
        // die App Cockpit+ zeichnet selbst auf die ganze Fläche: nur eine App kann sie haben
        if ((t === 'waiting' || t === 'parked') && /cockpit/i.test(this.target.holder)) return { kind: 'wait', text: 'Kombi belegt von der App Cockpit+: bitte deinstallieren (Werkzeuge der M Kombi nehmen)' };
        if (t === 'waiting' || t === 'parked') return { kind: 'wait', text: 'Kombi wartet' + (this.target.holder ? ' (Fläche belegt: ' + this.target.holder + ')' : '') + (this.target.reason ? ': ' + this.target.reason : '') };
        return { kind: 'wait', text: 'Kombi: ' + (t || 'warte auf Fläche') };
    }

    close() {
        this._stopEnds();
        this._frameStop();
        this._wTimer(false);
        if (this.map.timer) { this.timer.clear(this.map.timer); this.map.timer = null; }
        this._introStop(false);
        this._stopFade();
        this._blink(false);
        this._feedTimer(false);
        if (this.cr) { try { this._dropAll(); } catch (e) { /* weg */ } try { this.cr.close(); } catch (e) { /* zu */ } }
        if (this.job) { this.timer.clear(this.job.t); this.job = null; }
        this._logoStop();
        this.pre = {};
        this.cr = null; this.refs = null; this.ready = false;
    }
}

module.exports = { SLICE_MS, feedOf, fieldKey, Kombi, Tween, FieldCache, loadClient, trusted, TARGET, FRAME_MS, MAP, FADE_MS, END_MS, CHECK_MS, PIC_POLL_MS, PIC_LOSS_MS, WOC_STATUS, ACC_GLIDE_MS, ACC_STEP_MS };
