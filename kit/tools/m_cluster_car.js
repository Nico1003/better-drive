'use strict';
/**
 * M Kombi – Auto-Simulator am PC: das ganze Kombi so, wie es im Auto zu sehen wäre.
 *
 *   node kit/tools/m_cluster_car.js [--port 8794]    dann im Browser: http://localhost:8794
 *
 * Anders als m_cluster_sim.js (nur die Zeichnung) läuft hier die **echte App**: main.js (Fahrmodi, Check-Control,
 * Sicherheitsregeln, Einstellungen) und cluster.js (Ebenen, Shader, Takt der Zeiger, Waze-Karte mit Maske) wie im Head
 * Unit. Statt des Cluster-Renderers nimmt eine Nachbildung seines Clients alle Befehle an (Texturen, Effektebenen mit
 * den echten Fragment-Shadern, Bilder, Uniforms, Animationen, Cut-outs, host/unhost) und schickt sie an die Seite;
 * die setzt daraus mit WebGL dieselbe Fläche "panel" (1920 x 720) zusammen wie der Renderer im Kombi:
 *   - darunter BMWs eigene Anzeige (nachgestellt, je Fahrmodus: Bögen, Nadeln, Digitaltempo, Widget, Gang, Tempolimit, Tank,
 *     Öl, Reichweite, Uhr, Außentemperatur, Fahrmodus, Kontrollleuchten, Check-Control, Warnung, Auto aus);
 *   - darüber die Waze-Karte vom "Handy" (nachgemacht, fährt mit dem Tempo), im Rechteck und mit der Maske, die die App
 *     schickt (mit den Werkzeugen der M Kombi 1632 x 720 und zugeschnitten, mit denen aus dem Store 1088 x 480 ohne);
 *   - darüber die Ebenen der App, mit den Cut-outs über den freien Zonen.
 * Dazu der Bildschirm des Head Units (ui.js, antippbar) und die Signale des Autos: Testfahrt (kit/runtime/sim.js) oder
 * von Hand, Fahrmodus, Motorart, Auto an/aus, Datenausfall, Check-Control, Warnung, Waze und Werkzeuge.
 *
 * Nachgestellt (nicht BMWs Originalgrafik) ist nur BMWs Anzeige darunter und die Karte; was die App zeigt und wann,
 * kommt aus ihrem eigenen Code. Nicht nachgebildet: die GPU des Head Units (Tempo der Shader), BMWs Widgets im Detail.
 */
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const Module = require('module');
const EventEmitter = require('events');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'apps', 'm_cluster');
const SPEC = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-car-'));
const DATA = path.join(TMP, 'data');
fs.mkdirSync(DATA);

/* ---------- Nachbildung des Clients des Cluster-Renderers ---------- */
const sim = {
    client: null,
    tools: 'mk',          // 'mk' (unsere Werkzeuge: 1632x720, Maske), 'store' (1088x480, ohne Maske), 'none' (kein Waze on Cluster)
    phone: true,          // Handy verbunden (CarPlay / Android Auto liefert ein Bild)
    bmwRoute: false,      // BMWs eigene Navigation führt eine Route: Maps on cluster (ab 0.17) schaltet die Karte ab
    blocked: false,       // Warnung: das Kombi sperrt die Fläche
    scene: { layers: new Map(), cutouts: {}, host: null, hosting: { state: '', reason: '' } },
    out: [],              // Befehle seit dem letzten Senden
};
const b64 = (px) => Buffer.from(px.buffer, px.byteOffset, px.length).toString('base64');
function op(o) { sim.out.push(o); }

class SimClient extends EventEmitter {
    constructor(app, sock) {
        super();
        this.app = app; this.sock = sock; this.next = 1; this.nextAnim = 1;
        sim.client = this;
    }
    _hello() {
        this.backend = 'id7 (Simulator)';
        this.targets = 'map:' + (sim.tools === 'mk' ? '1632x720' : '1088x480') + ',panel:1920x720,hud:800x480';
        this.cuts = true; this.texts = true; this.hostLayers = true;
        this.hostMaskAsset = sim.tools === 'mk';
    }
    connect() { this._hello(); setTimeout(() => { this.emit('ready'); targetState(); }, 60); }
    _add(kind, o) {
        const ref = this.next++, L = { ref, kind, o: Object.assign({}, o), px: null, binds: {}, uniforms: {}, anims: {} };
        sim.scene.layers.set(ref, L);
        op({ op: 'add', ref, kind, o: L.o });
        if (kind !== 'asset') targetState();
        return ref;
    }
    asset(o) { return this._add('asset', o); }
    effect(o) { return this._add('effect', o); }
    image(o) { return this._add('image', o); }
    /** Schrift mit eigenem Atlas (r8): die Pixel gehen getrennt (base64) wie bei pixels */
    font(o) {
        const oo = Object.assign({}, o); delete oo.pixels;
        const ref = this._add('font', oo), L = sim.scene.layers.get(ref);
        if (o.pixels) { L.px = b64(o.pixels); op({ op: 'pixels', ref, px: L.px }); }
        return ref;
    }
    text(o) { return this._add('text', o); }
    textStyle(ref, o) { this.set(ref, o); return true; }
    pixels(ref, rects, px) {
        const L = sim.scene.layers.get(ref);
        if (!L || !px) return false;
        L.px = b64(px);
        op({ op: 'pixels', ref, px: L.px });
        return true;
    }
    bind(ref, name, asset) { const L = sim.scene.layers.get(ref); if (L) L.binds[name] = asset; op({ op: 'bind', ref, name, asset }); }
    uniform(ref, name, v) {
        const L = sim.scene.layers.get(ref);
        if (L) { L.uniforms[name] = v; delete L.anims[name]; }
        op({ op: 'uniform', ref, name, v });
    }
    animate(ref, o) {
        const id = o.anim || this.nextAnim++, L = sim.scene.layers.get(ref), a = { id, name: o.name, keys: o.keys, t0: Date.now(), loop: !!o.loop };
        if (L && o.property === 'uniform') L.anims[o.name] = a;
        op({ op: 'animate', ref, a });
        return id;
    }
    /** wie der Renderer: eine Animation endet (die Uniform bleibt, wo sie gerade ist; seit 1.9.7 für den Ring des Anrufs) */
    stop(ref, anim) {
        const L = sim.scene.layers.get(ref);
        if (L) Object.keys(L.anims).forEach((n) => { if (L.anims[n].id === anim) delete L.anims[n]; });
        op({ op: 'stop', ref, anim });
    }
    set(ref, o) {
        const L = sim.scene.layers.get(ref);
        if (L) Object.assign(L.o, o);
        op({ op: 'set', ref, o });
        targetState();
    }
    setText(ref, t) {
        const L = sim.scene.layers.get(ref);
        if (!L) return false;
        if (L.o.text !== t) { L.o.text = t; op({ op: 'set', ref, o: { text: t } }); }
        return true;
    }
    cutout(target, r, id) {
        if (r && r.w > 0 && r.h > 0) sim.scene.cutouts[id] = { x: r.x, y: r.y, w: r.w, h: r.h }; else delete sim.scene.cutouts[id];
        op({ op: 'cutouts', c: sim.scene.cutouts });
    }
    drop(ref) { sim.scene.layers.delete(ref); op({ op: 'drop', ref }); targetState(); }
    host(target, o) {
        sim.scene.host = Object.assign({}, o);
        op({ op: 'host', h: sim.scene.host });
        setTimeout(hostingState, 350);
        return true;
    }
    unhost() { sim.scene.host = null; sim.scene.hosting = { state: '', reason: '' }; op({ op: 'host', h: null }); }
    close() { this.closed = true; }
}
/** Zustand der Fläche "panel" wie der Renderer ihn meldet */
let lastTarget = '';
function targetState() {
    const c = sim.client;
    if (!c) return;
    let any = false, slot = false;
    sim.scene.layers.forEach((L) => { if (L.kind !== 'asset' && L.o.visible) { if (L.o.target === 'map') slot = true; else any = true; } });
    const st = sim.blocked ? 'waiting' : any ? 'shown' : 'idle';
    // BMWs Kartenplatz (Ziel "map"): von der App gehalten, sonst bei Waze on Cluster bzw. BMW
    const ms = slot ? 'shown' : sim.scene.host ? 'idle' : 'shown', mh = slot ? 'us' : sim.scene.host ? '' : 'Waze on Cluster';
    const key = st + '|' + ms + '|' + mh;
    if (key === lastTarget) return;
    lastTarget = key;
    setTimeout(() => { c.emit('target', 'panel', st, sim.blocked ? 'Kombi' : '', sim.blocked ? 'Warnung im Kombi' : ''); c.emit('target', 'map', ms, mh, ''); }, 0);
}
/** Waze on Cluster: wie im Auto meldet der Renderer "live", sobald unsere Einbindung steht, auch ohne Handy; ob ein Bild
 * kommt, steht in der Statusdatei von Maps on cluster (MK_WOC_STATUS: "showing" mit Handy, sonst "idle"; ohne Waze on
 * Cluster keine Datei; führt BMWs Navigation, wie Maps on cluster 0.17 "off" mit "bmw_route": 1) */
function feedFile() {
    try {
        if (sim.tools === 'none') { if (fs.existsSync(process.env.MK_WOC_STATUS)) fs.unlinkSync(process.env.MK_WOC_STATUS); return; }
        const st = sim.bmwRoute ? { ev: 'status', state: 'off', reason: '', bmw_route: 1 }
            : { ev: 'status', state: sim.phone ? 'showing' : 'idle', reason: sim.phone ? '' : 'waiting for the phone' };
        fs.writeFileSync(process.env.MK_WOC_STATUS, JSON.stringify(st) + '\n');
    } catch (e) { /* egal */ }
}
function hostingState() {
    feedFile();
    const c = sim.client;
    if (!c || !sim.scene.host) return;
    const ev = sim.tools === 'none' ? { state: 'waiting', reason: 'Waze on Cluster nicht installiert' } : { state: 'live', reason: '' };
    sim.scene.hosting = ev;
    op({ op: 'hosting', ev });
    c.emit('hosting', 'map', ev);
}
global.__MK_SIM_MODULE = { ClusterRender: SimClient, DEFAULT_PATH: path.join(TMP, 'render.sock') };
fs.writeFileSync(path.join(TMP, 'sim_client.js'), 'module.exports = global.__MK_SIM_MODULE;\n');
process.env.MK_CR_CLIENT = path.join(TMP, 'sim_client.js');
process.env.MK_CR_SOCK = path.join(TMP, 'render.sock');
process.env.MK_WOC_STATUS = path.join(TMP, 'woc_status.json');
feedFile();

// ./kit/... der App liegt im Repo unter kit/runtime; ./kit/mgu (das Head Unit) nicht starten
fs.writeFileSync(path.join(TMP, 'mgu_stub.js'), 'module.exports = { run() {} };\n');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent) {
    if (parent && parent.filename && parent.filename.indexOf(APP) === 0 && req.indexOf('./kit/') === 0) {
        if (req === './kit/mgu') return path.join(TMP, 'mgu_stub.js');
        return origResolve.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent);
    }
    return origResolve.apply(this, arguments);
};

const Main = require(path.join(APP, 'main'));
const Ui = require(path.join(APP, 'ui'));
const Modes = require(path.join(APP, 'modes'));
const Gm = require(path.join(APP, 'geometry'));
const Emblem = require(path.join(APP, 'emblem'));
const AccMod = require(path.join(APP, 'acc'));
const { Canvas } = require(path.join(ROOT, 'kit', 'runtime', 'canvas'));
const Sim = require(path.join(ROOT, 'kit', 'runtime', 'sim'));

/* ---------- Einstellungen (wie im Settings-Menü, Standard aus app.json) ---------- */
const vals = { demo: 'off' }, listeners = [];
SPEC.settings.forEach((s) => { vals[s.key] = s.default; });
const settings = {
    get: (k) => vals[k],
    set: (k, v) => { if (vals[k] === v) return; vals[k] = v; listeners.forEach((f) => { try { f(k, v); } catch (e) { logAdd('E', 'Einstellung ' + k + ': ' + e.message); } }); },
    onChange: (f) => listeners.push(f),
};

/* ---------- Protokoll ---------- */
const logs = [];
function logAdd(lv, m) { logs.push({ t: Date.now(), lv, m: String(m) }); if (logs.length > 300) logs.shift(); }
const log = { info: (m) => logAdd('I', m), warn: (m) => logAdd('W', m), error: (m) => logAdd('E', m), debug() {} };

/* ---------- Signale des Autos ---------- */
const handlers = {};
const host = {
    log, settings, spec: SPEC, dataDir: DATA,
    signals: { watch: (iface, inst, h) => { if (/^Call[2-9]$/.test(inst)) return Promise.resolve({ available: true }); handlers[iface] = Object.assign(handlers[iface] || {}, h); return Promise.resolve({ available: true }); } },
};
const core = Main.makeCore(host);
const VERSION = SPEC.version;

const FES_RAW = { comfort: 'COMFORT', eco: 'ECO_PRO', sport: 'SPORT_DYNAMIC', sportInd: 'SPORT_INDIVIDUAL', sportPlus: 'SPORT_PLUS' };
const ENGINE_RAW = { diesel: 'DIESEL_DIREKTEINSPRITZUNG', petrol: 'BENZIN_DIREKTEINSPRITZUNG' };
const car = {
    drive: 'stand',       // 'stand' | 'test' | 'manual'
    speed: 0, rpm: 820, gear: 0, mspeed: 50, mrpm: 2000, torque: 0,
    on: true, dataOk: true, fes: 'sportInd', engine: 'diesel',
    cc: [], ccNext: 101,  // aktive Check-Control-Meldungen { id, text, until }
    blinker: 0, lowBeam: true, highBeam: false, belt: true, fuel: 62, outside: 8, limit: 100,
    oil: 40, range: 540, odo: 23817,
    // für die Zusatzanzeigen (1.7.0)
    coolant: 60, consumption: 6.4, avgSpeed: 47, tyres: { fl: 2.5, fr: 2.5, rl: 2.4, rr: 2.4 },
    // Solldruck (seit 1.9.6): im Auto gefunden (TargetTyrePressureWrapper), die Einheit geraten (hier 0,01 bar)
    target: { front: 2.3, rear: 2.3 },
    // src 'cp' (seit 1.7.5, wie im Auto mit CarPlay laut QR-Log): BMW meldet nur Interpret und Album, CarPlay den Titel mit
    // Namen als Schlüssel ({ stringValue }) und das Cover als Datei; 'hmi': Radio/USB mit Titelzeile und Cover in Stücken
    media: { on: true, playing: true, i: 0, elapsed: 47, src: 'cp', cover: true },
    // Abstandstempomat (1.8.7): mode 'off' | 'acc' (regelt) | 'pause' (unterbrochen) | 'lim' (Begrenzer); bars 1..4
    // target: Fahrzeug davor, accDist Meter davor (seit 1.9.8)
    acc: { mode: 'off', speed: 120, bars: 3, target: false }, accDist: 40,
    // Anruf (seit 1.9.7): 0 keiner, 1 klingelt, 2 Gespräch, 3 wählt, 4 gehalten; name: dazu Name und Nummer aus VoiceCall
    call: { state: 0, name: false },
};
const TRACKS = [
    { title: 'Midnight City', artist: 'M83', album: 'Hurry Up, We\'re Dreaming', total: 243 },
    { title: 'Blinding Lights', artist: 'The Weeknd', album: 'After Hours', total: 200 },
    { title: 'Café del Mar (Energy 52 Remix) – Extended Version', artist: 'Energy 52', album: 'Café del Mar', total: 568 },
    { title: 'Bohemian Rhapsody', artist: 'Queen', album: 'A Night at the Opera', total: 354 },
    { title: 'Wish You Were Here - Remastered 2011', artist: 'Pink Floyd', album: 'Wish You Were Here', total: 334 },
];
const CC_TEXTS = ['Reifendruck prüfen', 'Waschwasser nachfüllen', 'Motoröl nachfüllen bei nächstem Tankstopp', 'Service fällig', 'Tür hinten links offen'];
const sig = (iface) => handlers[iface] || {};
const driveSim = new Sim();
function sendFes() { const h = sig('de.bmw.infotainment.drivingexcitement.FES').statusFESVehicleDynamicSwitchHMI; if (h) h({ actualValueModeDrivingExperience: FES_RAW[car.fes] }); }
function sendEngine() { const h = sig('de.bmw.infotainment.vehicle.Vehicle2').statusVehiclePartType; if (h) h({ typeEngine: ENGINE_RAW[car.engine] }); }
function sendCond() { const h = sig('de.bmw.infrastructure.VehicleCondition').VehicleCondition; if (h) h({ statusConditionVehicle: car.on ? 'FAHREN' : 'PARKEN_BN_IO' }); }
/* Abstandstempomat wie im Auto (QR-Logs 1.8.6 und 1.9.3): FASuS displayDriverAssistenceSystemLongitudinalGuidance;
 * mit Fahrzeug davor kommt in displayXCC das Bit 4 dazu (QR-Log 16.12.2026), displayGapInformation bleibt. Seit 1.9.4 wie das Auto:
 * Wunschtempo mit vertauschten Hälften (acc.js swapSpeed), Abstandsstufe als displayGapChoice = Striche * 2, beim Drücken
 * erst kurz + 1 (ACC_FLASH_MS) */
const ACC_FLASH_MS = 150;
let accAlive = 0, accFlash = false, accFlashT = null;
function sendAcc() {
    const h = sig('de.bmw.infotainment.fasus.FASuS').displayDriverAssistenceSystemLongitudinalGuidance, a = car.acc;
    if (!h) return;
    const xcc = a.mode === 'acc' || a.mode === 'pause';
    accAlive = (accAlive + 1) % 15;
    h({ cRCDisplayDriverAssistenceSystemLongitudinalGuidance: (accAlive * 37) % 256, aliveDisplayDriverAssistenceSystemLongitudinalGuidance: accAlive,
        displayXCC: (a.mode === 'acc' ? 56 : a.mode === 'pause' ? 48 : 0) + (xcc && a.target ? 4 : 0),
        activeFunctionDriverAssistenceSystemLDM: xcc ? 'XCC_AKTIV' : a.mode === 'lim' ? 'SLD_AKTIV' : 'KEINE_LAENGSDYNAMIKFUNKTION_AKTIV',
        displaySLD: a.mode === 'lim' ? 8 : 0, statusISA2: a.mode === 'lim' ? 'ISA_AKTIV_MANUELL' : 'ISA_NICHT_AKTIV',
        displayGapChoiceMode: 'SIGNAL_UNBEFUELLT', displayHDC: 'KEINE_HDC_MINUS_ANZEIGE',
        displayGapInformation: 'KEINE_ANZEIGE_DER_AI',
        displayGapChoice: xcc ? a.bars * 2 + (accFlash ? 1 : 0) : 0, displayRequestSpeed: a.mode === 'pause' ? 6 : 10,
        valueRequestSpeed: a.mode === 'off' ? 0 : AccMod.swapSpeed(a.speed) });
}
/** Abstandstaste: neue Stufe, erst mit dem kurzen Zwischenwert (+ 1), dann ohne */
function pressAccGap() {
    car.acc.bars = car.acc.bars < 4 ? car.acc.bars + 1 : 1;
    accFlash = true; sendAcc();
    if (accFlashT) clearTimeout(accFlashT);
    accFlashT = setTimeout(() => { accFlashT = null; accFlash = false; sendAcc(); }, ACC_FLASH_MS);
}
function sendCc() { const h = sig('de.bmw.infotainment.checkcontrol.CheckControlMaster').basicList; if (h) h({ list: car.cc.map((c) => ({ ccmId: c.id, activeState: 'AKTIV' })) }); }
/* Zusatzwerte wie das Auto sie meldet (Rohwerte; die App rechnet um) */
const call = (iface, field, v) => { const h = sig(iface)[field]; if (h) h(v); };
const HMI = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', CPM = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';
const CP_COVER = path.join(os.tmpdir(), 'mk_sim_carplay_cover.img');     // immer derselbe Name, wie vermutlich im Auto
// im Auto ein Pfad mit / vorn (/tmp/...): unter Windows ohne Laufwerk (gilt für das aktuelle), sonst nimmt die App ihn nicht
const CP_COVER_PATH = CP_COVER.replace(/^[A-Za-z]:/, '').split(path.sep).join('/');
function sendMeta() {
    const t = TRACKS[car.media.i % TRACKS.length];
    if (!car.media.on) return;
    const i = car.media.i;
    if (car.media.src === 'cp') {
        // wie im Auto (QR-Log 1.7.4): BMW nur Interpret (mit " • Lossless") und Album, CarPlay alles mit Namen
        const sv = (s) => ({ stringValue: s });
        call(HMI, 'playerMetadata', { sink: 'FRONT', menuEntry: '0', trackId: '0', uiType: 'TWO_LINES', firstLineText: t.artist + ' • Lossless', firstLineType: 'ARTIST', secondLineText: t.album, secondLineType: 'ALBUM', threeRowText: '' });
        call(CPM, 'currentItemMetadata', [{ key: 'ARTIST', value: sv(t.artist + ' • Lossless') }, { key: 'ALBUM', value: sv(t.album) }, { key: 'TITLE', value: sv(t.title) }, { key: 'COVER_FILE', value: sv(CP_COVER_PATH) }]);
        call(CPM, 'playerState', car.media.playing ? 'PLAYER_STATE_PLAY' : 'PLAYER_STATE_PAUSE');
        // BMW meldet dazu "kein Bild"; das Handy schreibt die Datei erst etwas nach dem Titel
        setTimeout(() => call(HMI, 'coverArt', { sink: 'FRONT', menuEntry: '0', trackId: '0', coverArt: [], coverArtId: '0', totalSize: 0, offset: 0 }), 200);
        setTimeout(() => writeCpCover(i), 500);
        return;
    }
    call(HMI, 'playerMetadata', { firstLineText: t.title, firstLineType: 3, secondLineText: t.artist, secondLineType: 1 });
    // das Cover kurz nach dem Titel, in Stücken wie BMWs HMI (eigene abstrakte Testbilder, kit/tools/m_cluster_covers)
    setTimeout(() => sendCover(i), 300);
}
const COVERS = ['cover_1.jpg', 'cover_2.jpg', 'cover_3.jpg', 'cover_4.png'];
const COVER_CHUNK = 8192;
function writeCpCover(i) {
    if (!car.media.on || car.media.i !== i) return;
    try {
        if (car.media.cover) fs.writeFileSync(CP_COVER, fs.readFileSync(path.join(__dirname, 'm_cluster_covers', COVERS[i % COVERS.length])));
        else fs.unlinkSync(CP_COVER);
    } catch (e) { /* egal */ }
}
function sendCover(i) {
    if (!car.media.on || car.media.i !== i) return;
    if (car.media.src === 'cp') { writeCpCover(i); return; }
    if (!car.media.cover) { call(HMI, 'coverArt', { coverArt: [], totalSize: 0, offset: 0 }); return; }
    let buf;
    try { buf = fs.readFileSync(path.join(__dirname, 'm_cluster_covers', COVERS[i % COVERS.length])); } catch (e) { return; }
    for (let off = 0; off < buf.length; off += COVER_CHUNK) {
        call('de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', 'coverArt', { coverArt: buf.slice(off, off + COVER_CHUNK), offset: off, totalSize: buf.length, coverArtId: 100 + (i % COVERS.length), trackId: i, sink: 0 });
    }
}
/* BC-Taste am Blinkerhebel: drücken und nach 150 ms loslassen (Bit 0x40 in operationColumnStalks) */
let stalkSent = false;
function pressBc() {
    const h = sig('de.bmw.body.Light').IndicatorSteeringColumn;
    if (!h) return;
    if (!stalkSent) { stalkSent = true; h({ operationColumnStalks: 0 }); }
    h({ operationColumnStalks: 0x40 });
    setTimeout(() => h({ operationColumnStalks: 0 }), 150);
}
/* Fahrzeug davor (ahead.js): de.bmw.dass.GapVehicleAhead mit den Werten, wie sie im Auto kamen (QR-Log 16.12.2026): gap in
 * 0,2 m (252: weiter, 253: keins), x in 0,1 m (4093: keins); mehrmals je Sekunde. Dass x über 50 m weiterzählt, ist
 * angenommen. Schalter accTarget, Abstand accDist */
let aheadAlive = 0;
function sendAhead() {
    if (!car.on || !car.dataOk) return;
    const I = 'de.bmw.dass.GapVehicleAhead', t = car.acc.target, d = car.accDist, NO = 'FUNKTIONSSCHNITTSTELLE_IST_NICHT_VERFUEGBAR';
    aheadAlive = (aheadAlive + 1) % 15;
    call(I, 'DataFrontVehicle', { cRCDataFrontVehicle: (aheadAlive * 37) % 256, aLIVDataFrontVehicle: aheadAlive, frontVehicleObjectID: t ? 27 : 253,
        frontVehicleSpeedX: t ? 1500 + Math.round(car.speed / 0.36) : 4093, frontVehicleSpeedY: t ? 1500 : 4093, frontVehicleGapX: t ? Math.round(d * 10) : 4093, frontVehicleGapY: t ? 1500 : 4093,
        qualifierEventDataFunctionFrontVehicle: 'EVENT_DATA_AVAILABLE', qualifierExtendedFunctionFrontVehicle: 'NORMAL_OPERATION_MODE' });
    call(I, 'GapVehicleDrivingAhead', { qualifierFunctionVehicleDrivingAhead: 'FUNKTION_VERFUEGBAR', statusMeasurementVehicleDrivingAhead: t ? 'ELEMENT__GEMESSEN' : 'KEIN_ELEMENT_GEMESSEN',
        gapVehicleDrivingAhead: t ? Math.min(252, Math.round(d * 5)) : 253, vehicleTypeVehicleDrivingAhead: t ? 'ZWEISPURIGES_FAHRZEUG' : 'SIGNAL_UNGUELTIG', lampStatusVehicleDrivingAhead: t ? 'LICHT_AUS' : 'SIGNAL_UNGUELTIG' });
    call(I, 'DataFrontVehicleExtended', { frontVehicleExtendedObjectID: t ? 27 : 253, frontVehicleExtendedObjectType: t ? 'CAR_WITH_OR_WITHOUT_TRAILER' : NO,
        frontVehicleExtendedStatusMove: t ? 'MOVING_OBJECT_MOVEMENT_DIRECTION_SAME_AS_EGOVEHICLE' : NO, frontVehicleExtendedWidth: t ? 16 : 253 });
}
setInterval(sendAhead, 100);
/* Anruf: ConnectivityAggregator.aggregatedCallState, der Zustand als Name wie im Auto ("DISCONNECTED" im QR-Log vom
 * 16.12.2026; die anderen Namen sind geraten). Mit "Name" dazu Name und Nummer aus VoiceCall (Instanz Call1), kurz nach
 * dem Klingeln wie bei einem echten Anruf; nach dem Auflegen leer */
const CALL_NAMES = ['DISCONNECTED', 'INCOMING', 'CONNECTED', 'DIALING', 'ON_HOLD'];
function sendCall() {
    const T = 'de.bmw.infotainment.connectivity.telephony.', c = car.call, on = c.state > 0 && c.name;
    call(T + 'ConnectivityAggregator', 'aggregatedCallState', CALL_NAMES[c.state] || CALL_NAMES[0]);
    call(T + 'VoiceCall', 'name', on ? 'Anna Schmidt' : '');
    call(T + 'VoiceCall', 'number', on ? '+49 171 2345678' : '');
}
function sendSlow() {
    if (!car.on || !car.dataOk) return;
    call('de.bmw.infotainment.vehicle.CDS', 'statusEngineTemperature', { temperatureEngineDrive: Math.round(car.coolant + 48), temperatureEngineOilDrive: Math.round(car.oil + 48) });
    call('de.bmw.infotainment.KombiIF', 'statusRangeTankStatus', { range: Math.round(car.range), mileageKilometre: Math.round(car.odo) });
    call('de.bmw.infotainment.KombiIF', 'statusBordcomputerAverage', { consumptionAverage1BC1: Math.round(car.consumption * 10), statusUnitOfMeasurementConsumptionBC: 1, speedAverage1BC1: Math.round(car.avgSpeed * 10) });
    call('de.bmw.infrastructure.EnvironmentalInformation', 'ExteriorTemperature', { temperatureExterior: Math.round((car.outside + 40) * 2) });
    const T = car.tyres;
    call('de.bmw.infotainment.vehicle.TPMS', 'statusTyrePressure', { actualValuePressureTyreFLH: Math.round(T.fl * 10), actualValuePressureTyreFRH: Math.round(T.fr * 10), actualValuePressureTyreRLH: Math.round(T.rl * 10), actualValuePressureTyreRRH: Math.round(T.rr * 10) });
    call('de.bmw.infotainment.vehicle.TPMS', 'statusTargetTyrePressure', { targetPressureTyreFLH: Math.round(car.target.front * 100), targetPressureTyreFRH: Math.round(car.target.front * 100), targetPressureTyreRLH: Math.round(car.target.rear * 100), targetPressureTyreRRH: Math.round(car.target.rear * 100) });
    // Musik: je Sekunde eine Meldung des Fortschritts (in Sekunden, wie BMWs HMI; im Auto als Text), bei CarPlay dazu
    // dessen Spielzeit in ms
    const m = car.media, t = TRACKS[m.i % TRACKS.length];
    if (m.on) {
        if (m.playing) m.elapsed += 1;
        if (m.elapsed >= t.total) { m.i++; m.elapsed = 0; sendMeta(); }
        const tot = TRACKS[m.i % TRACKS.length].total;
        call(HMI, 'trackProgress', { sink: 'FRONT', elapsed: String(m.elapsed), total: String(tot), hasProgress: true, isSeekable: false });
        if (m.src === 'cp') call(CPM, 'currentItemTime', { elapsed: m.elapsed * 1000 + 826, total: tot * 1000 + 862 });
    }
    if (car.on) car.coolant = Math.min(90, car.coolant + 0.15);
}
setInterval(sendSlow, 1000);
let lastSpeedAt = 0, lastRpmAt = 0, lastTqAt = 0, tqSpeed = 0;
/** Drehmoment (Nm, seit 1.9.0 für die Leistungskarte), grob: Volllastkurve des Motors mal Last aus der Beschleunigung */
function torqueOf(rpm, accel) {
    if (!(rpm > 600)) return 0;
    const diesel = car.engine === 'diesel';
    const full = diesel ? (rpm < 1750 ? 220 + (rpm - 600) * 0.157 : rpm <= 2500 ? 400 : Math.max(240, 400 - (rpm - 2500) * 0.08))
        : (rpm < 1600 ? 250 + (rpm - 600) * 0.25 : rpm <= 4500 ? 500 : Math.max(380, 500 - (rpm - 4500) * 0.06));
    return Math.round(full * Math.max(0, Math.min(1, 0.15 + accel / 10)));
}
function carTick() {
    const now = Date.now();
    driveSim.setRedline(car.engine === 'diesel' ? 4800 : 6900);
    if (!car.on) { car.speed = 0; car.rpm = 0; car.gear = 0; }
    else if (car.drive === 'test') { const s = driveSim.sample(now); car.speed = s.speed; car.rpm = s.rpm; car.gear = s.gear; car.oil = s.oil; }
    else if (car.drive === 'manual') { car.speed = car.mspeed; car.rpm = car.mrpm; car.gear = car.speed < 1 ? 0 : Math.max(1, Math.min(8, Math.round(car.speed / 22) + 1)); }
    else { car.speed = 0; car.rpm = 800 + Math.random() * 25; car.gear = 0; }
    if (car.on && car.drive !== 'test') car.oil = Math.min(98, car.oil + 0.004);
    const before = car.cc.length;
    car.cc = car.cc.filter((c) => !c.until || c.until > now);
    if (car.cc.length !== before) sendCc();
    // wie im G42: Tempo gut 45x je Sekunde, Drehzahl 20x (bei Datenausfall nichts mehr)
    if (car.dataOk) {
        if (now - lastSpeedAt >= 22) { lastSpeedAt = now; const h = sig('de.bmw.infotainment.vehicle.Vehicle2').statusCarSpeed2; if (h) h({ speedVehicleCentreOfGravity: Math.round(car.speed / 0.015625) }); }
        if (now - lastRpmAt >= 50) { lastRpmAt = now; const h = sig('de.bmw.infotainment.vehicle.CDS').statusEngineSpeed2; if (h) h({ actualValueRPMEngineCrankshaft: Math.round(car.rpm * 4) }); }
        // Drehmoment 10x je Sekunde (FES, wie Cockpit+ es liest: 0,5 Nm je Schritt, -1023,5 versetzt)
        if (now - lastTqAt >= 100) {
            const dt = (now - lastTqAt) / 1000, accel = lastTqAt ? (car.speed - tqSpeed) / dt : 0;
            lastTqAt = now; tqSpeed = car.speed; car.torque = torqueOf(car.rpm, accel);
            const h = sig('de.bmw.infotainment.drivingexcitement.FES').statusActualValueTorque2;
            if (h) h({ actualValueTorqueCrankshaft: Math.round((car.torque + 1023.5) / 0.5) });
        }
    }
    if (car.speed > 0) { car.odo += car.speed / 3.6 * 0.02 / 1000; car.range = Math.max(0, car.range - car.speed / 3.6 * 0.02 / 1000); }
}
// die Signale melden sich erst nach dem Abonnieren (Promise), dann der Anfangszustand
setTimeout(() => { sendCond(); sendEngine(); sendFes(); sendCc(); sendMeta(); sendSlow(); }, 50);
setInterval(carTick, 10);

/* ---------- Bildschirm des Head Units (ui.js) ---------- */
let huTargets = [], toast = null, press = null;
function say(t) { toast = { text: t, until: Date.now() + 4000 }; }
function huPng() {
    const st = core.snapshot(), o = core.opts(), now = Date.now();
    const cv = new Canvas(Ui.W, Ui.H);
    const r = Ui.draw(cv, {
        st, o, show: core.state.show, why: core.state.why, ks: core.kombi.status(), demo: st.demo,
        drive: core.drive, wanted: core.wanted(), scale: { sub: core.scaleSub() }, version: VERSION, get: (k) => settings.get(k),
        press: press ? { mode: press.k, k: Math.min(1, (now - press.at) / 700) } : null, toast: toast && now < toast.until ? toast.text : null,
    });
    huTargets = r.targets;
    return cv.png(1);
}
function huTap(x, y, long) {
    const q = Ui.hit(huTargets, x, y);
    if (!q) return;
    if (q.act === 'mode') {
        if (long) say(core.learn(q.arg).text);
        else { const on = core.chooseMode(q.arg); say(Modes.NAMES[q.arg] + (on ? ': M-Anzeige an' : ': M-Anzeige aus')); }
    } else if (q.act === 'tile') say(core.cycle(q.arg));
}

/* ---------- Lage von BMWs Anzeige (nachgestellt, an BMWs Bögen: Standard-Einpassung) ---------- */
// BMWs graue Fläche im linken Instrument (Comfort), aus den Fotos vom 8. und 16.12.2026 auf Bildschirmpunkte umgerechnet
// (rechts gespiegelt): erst die Innenkante vom oberen Ende (y 88-106, dort schräg abgeschnitten) bis unten, dann ihr
// äußerer Rand (die Leuchtlinie) zurück. Bis 1.9.7 nahm der Simulator dafür unsere eigene Seitenfläche, die oben anders
// endet: dass BMWs Kante durch den Saum der Karte schien, war hier nicht zu sehen
const BMW_FACE = [[670, 88], [664, 106], [600, 112], [570, 117], [552, 122], [540, 130], [526, 147], [508, 173], [462, 242], [425, 305],
    [412, 340], [410, 365], [418, 409], [440, 452], [478, 540], [511, 608]];
const BMW_GLOW = [[342, 608], [299, 594], [267, 570], [233, 533], [199, 470], [167, 408], [156, 370], [160, 333], [180, 289], [214, 238],
    [267, 190], [320, 151], [414, 121], [480, 108], [520, 103], [560, 98], [600, 93], [640, 90], [670, 88]];
const bmwSide = (pts, s) => (s === 'R' ? pts.map((p) => [Gm.W - p[0], p[1]]) : pts);
function layout() {
    const DEF = { fit: { scale: 116, x: 0, y: 0 } };
    const side = (s) => {
        const scale = s === 'R' ? 'rpm' : 'speed', pts = [];
        for (let i = 0; i <= 400; i++) {
            const f = i / 400, a = Gm.angleOf(f, scale), r = Gm.rc(a, s);
            const P = (rr) => Gm.fwd(Gm.at(a, rr, s), s, DEF).map((v) => Math.round(v * 10) / 10);
            pts.push([].concat(P(r - 10), P(r - 34), P(r - 62), P(70)));
        }
        const step = Math.max(1, Math.floor(Gm.outline(s).length / 260));
        return {
            ring: Gm.outline(s).filter((p, i) => i % step === 0).map((p) => Gm.fwd(p, s, DEF).map(Math.round)),
            face: bmwSide(BMW_FACE.concat(BMW_GLOW), s), edge: bmwSide(BMW_FACE, s), glow: bmwSide(BMW_GLOW, s),
            c: Gm.fwd(Gm.S(Gm.C, s), s, DEF), pts,
        };
    };
    // BMWs Verkehrszeichen: unten gleich hinter "km/h" (im Auto; bis 1.7.6 stand es hier geraten weiter innen, bei x 720)
    const sign = Gm.fwd([680, 596], 'L', DEF).map(Math.round);
    return { W: Gm.W, H: Gm.H, zones: Gm.freeZones(), map: Gm.MAP_RECT, L: side('L'), R: side('R'), version: VERSION, sign,
        safe: { mk: [356, 136, 920, 414], store: [244, 90, 600, 300] } };
}

/* ---------- Stand für die Seite ---------- */
function status() {
    const k = core.kombi;
    return {
        car: { speed: car.speed, rpm: car.rpm, gear: car.gear, on: car.on, dataOk: car.dataOk, fes: car.fes, engine: car.engine, drive: car.drive,
            cc: car.cc.map((c) => c.text), blinker: car.blinker, lowBeam: car.lowBeam, highBeam: car.highBeam, belt: car.belt,
            fuel: car.fuel, outside: car.outside, limit: car.limit, oil: car.oil, range: car.range, odo: car.odo, mspeed: car.mspeed, mrpm: car.mrpm, consumption: car.consumption,
            acc: car.acc, accDist: car.accDist, call: car.call },
        sim: { tools: sim.tools, phone: sim.phone, bmwRoute: sim.bmwRoute, blocked: sim.blocked, hosting: sim.scene.hosting },
        app: { show: core.state.show, why: core.state.why, alone: core.state.alone, ks: k.status(), map: k.mapStatus(), rpmMax: core.opts().rpmMax, redline: core.opts().redline, engine: core.engineInfo(), widgets: k.widgetState() },
        media: { on: car.media.on, playing: car.media.playing, title: TRACKS[car.media.i % TRACKS.length].title, src: car.media.src, cover: car.media.cover, coolant: car.coolant, tyreRR: car.tyres.rr },
        settings: vals,
    };
}
function snapshotOps() {
    const ops = [{ op: 'reset' }];
    sim.scene.layers.forEach((L) => {
        ops.push({ op: 'add', ref: L.ref, kind: L.kind, o: L.o });
        if (L.px) ops.push({ op: 'pixels', ref: L.ref, px: L.px });
        Object.keys(L.binds).forEach((n) => ops.push({ op: 'bind', ref: L.ref, name: n, asset: L.binds[n] }));
        Object.keys(L.uniforms).forEach((n) => ops.push({ op: 'uniform', ref: L.ref, name: n, v: L.uniforms[n] }));
        Object.keys(L.anims).forEach((n) => ops.push({ op: 'animate', ref: L.ref, a: L.anims[n] }));
    });
    ops.push({ op: 'cutouts', c: sim.scene.cutouts }, { op: 'host', h: sim.scene.host }, { op: 'hosting', ev: sim.scene.hosting });
    return ops;
}

/* ---------- Aktionen von der Seite ---------- */
function action(a) {
    const v = a.v;
    switch (a.k) {
        case 'drive': car.drive = v; if (v === 'test') driveSim.t0 = Date.now(); break;
        case 'mspeed': car.mspeed = Number(v); car.drive = 'manual'; break;
        case 'mrpm': car.mrpm = Number(v); car.drive = 'manual'; break;
        case 'fes': car.fes = v; sendFes(); break;
        case 'engine': car.engine = v; sendEngine(); break;
        case 'on': car.on = !!v; sendCond(); break;
        case 'dataOk': car.dataOk = !!v; break;
        case 'cc': { const t = CC_TEXTS[(car.ccNext - 101) % CC_TEXTS.length]; car.cc.push({ id: car.ccNext++, text: t, until: Date.now() + (Number(v) || 15) * 1000 }); sendCc(); break; }
        case 'ccClear': car.cc = []; sendCc(); break;
        case 'blocked': sim.blocked = !!v; lastTarget = ''; targetState(); break;
        case 'phone': sim.phone = !!v; hostingState(); break;
        case 'bmwRoute': sim.bmwRoute = !!v; hostingState(); break;
        case 'tools': {
            sim.tools = v;
            feedFile();
            // wie nach dem Installieren und einem Neustart des Head Units: der Renderer meldet sich neu, die App legt alles neu an
            const c = sim.client, kb = core.kombi;
            if (c) { c._hello(); if (kb.refs) { kb._dropAll(); kb._build(); } }
            break;
        }
        case 'blinker': car.blinker = Number(v); break;
        case 'lowBeam': car.lowBeam = !!v; break;
        case 'highBeam': car.highBeam = !!v; break;
        case 'belt': car.belt = !!v; break;
        case 'fuel': car.fuel = Number(v); break;
        case 'outside': car.outside = Number(v); break;
        case 'limit': car.limit = Number(v); break;
        case 'media':
            if (v === 'play') { car.media.on = true; car.media.playing = true; sendMeta(); }
            else if (v === 'pause') { car.media.playing = false; if (car.media.src === 'cp') call(CPM, 'playerState', 'PLAYER_STATE_PAUSE'); }
            else if (v === 'src') { car.media.src = car.media.src === 'cp' ? 'hmi' : 'cp'; car.media.on = true; sendMeta(); }
            else if (v === 'next') { car.media.on = true; car.media.i++; car.media.elapsed = 0; sendMeta(); }
            else if (v === 'off') { car.media.on = false; car.media.playing = false; call('de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', 'trackProgress', { hasProgress: false, elapsed: 0, total: 0 }); }
            else if (v === 'cover') { car.media.cover = !car.media.cover; sendCover(car.media.i); }
            break;
        case 'bc': pressBc(); break;
        // Abstandstempomat: Zustand, Wunschtempo ±10 (wie BMWs Wippe), Abstandstaste (Striche 1, 2, 3, 4, 1, ...; im Auto
        // zwei Tasten, näher und weiter), Fahrzeug davor
        case 'acc': car.acc.mode = v; sendAcc(); break;
        case 'accSpeed': car.acc.speed = Math.max(30, Math.min(210, car.acc.speed + Number(v))); sendAcc(); break;
        case 'accGap': pressAccGap(); break;
        case 'accDist': car.accDist = Math.max(2, Math.min(200, Number(v) || 2)); break;
        case 'accTarget': car.acc.target = !car.acc.target; sendAcc(); break;
        case 'call': car.call.state = Number(v) || 0; sendCall(); break;
        case 'callName': car.call.name = !car.call.name; sendCall(); break;
        case 'oilCold': car.oil = 45; car.coolant = 50; break;
        // Warmlauf (seit 1.9.0): Öl ganz kalt (Kaltstart) oder warm
        case 'oilStart': car.oil = 15; car.coolant = 15; break;
        case 'oilWarm': car.oil = 92; car.coolant = 90; break;
        case 'oil': car.oil = Math.max(-20, Math.min(140, Number(v))); break;
        case 'tyreLow': car.tyres.rr = car.tyres.rr < 2 ? 2.4 : 1.6; break;
        case 'set': settings.set(a.key, a.v); break;
        case 'toggle': core.toggle(); say(settings.get('mode') === 'off' ? 'M-Anzeige im Kombi aus' : 'M-Anzeige im Kombi an: ' + Modes.wantedText(core.wanted())); break;
        case 'test': core.test(); say('Testbild: 10 s schwarz im Kombi'); break;
        case 'intro': say(core.playIntro()); break;
        case 'learn': say(core.learn().text); break;
        case 'tap': huTap(Number(a.x), Number(a.y), !!a.long); break;
        case 'press': { const q = Ui.hit(huTargets, Number(a.x), Number(a.y)); press = q && q.act === 'mode' ? { k: q.arg, at: Date.now() } : null; break; }
        case 'release': press = null; break;
        default: return false;
    }
    return true;
}

/* ---------- Server ---------- */
const clients = new Set();
setInterval(() => {
    if (!sim.out.length) return;
    const msg = 'data: ' + JSON.stringify({ t: Date.now(), ops: sim.out }) + '\n\n';
    sim.out = [];
    clients.forEach((res) => res.write(msg));
}, 16);
setInterval(() => {
    const msg = 'event: st\ndata: ' + JSON.stringify(status()) + '\n\n';
    clients.forEach((res) => res.write(msg));
}, 100);

const PAGE = path.join(__dirname, 'm_cluster_car.html');
const i = process.argv.indexOf('--port');
const PORT = i >= 0 ? Number(process.argv[i + 1]) : 8794;
const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    try {
        if (u.pathname === '/') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(fs.readFileSync(PAGE));
        } else if (u.pathname === '/layout.json') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(Object.assign(layout(), { settings: SPEC.settings })));
        } else if (u.pathname === '/events') {
            res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
            res.write('data: ' + JSON.stringify({ t: Date.now(), ops: snapshotOps() }) + '\n\n');
            clients.add(res);
            req.on('close', () => clients.delete(res));
        } else if (u.pathname === '/hu.png') {
            res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
            res.end(huPng());
        } else if (u.pathname === '/log') {
            const since = Number(u.searchParams.get('since')) || 0;
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(logs.filter((l) => l.t > since)));
        } else if (u.pathname === '/shot' && req.method === 'POST') {
            // Bild des ganzen Kombis (von der Seite zusammengesetzt) als PNG ablegen
            const parts = [];
            req.on('data', (c) => parts.push(c));
            req.on('end', () => {
                const m = /^data:image\/png;base64,(.*)$/.exec(Buffer.concat(parts).toString());
                const f = path.join(TMP, 'kombi-' + new Date().toISOString().replace(/[:.]/g, '-') + '.png');
                if (m) fs.writeFileSync(f, Buffer.from(m[1], 'base64'));
                res.writeHead(m ? 200 : 400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ file: m ? f : null }));
                if (m) process.stdout.write('Bild: ' + f + '\n');
            });
        } else if (u.pathname === '/act' && req.method === 'POST') {
            let body = '';
            req.on('data', (c) => { body += c; });
            req.on('end', () => {
                let ok = false;
                try { ok = action(JSON.parse(body)); } catch (e) { logAdd('E', 'Aktion: ' + e.message); }
                res.writeHead(ok ? 200 : 400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok }));
            });
        } else { res.writeHead(404); res.end(); }
    } catch (e) {
        res.writeHead(500); res.end(String(e && e.stack || e));
    }
});
server.listen(PORT, () => {
    process.stdout.write('M Kombi ' + VERSION + ' – Auto-Simulator: http://localhost:' + PORT + '\n');
});

module.exports = { sim, core, car, action, layout, status, Emblem };
