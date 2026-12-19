'use strict';
/**
 * M Kombi – Werte für die Zusatzanzeigen (widgets.js), die nicht schon das Kit liefert (Tempo, Drehzahl, Gang,
 * Öl/Wasser kommen über kit/car): Musik, Reichweite und Schnitt des Bordcomputers, Außentemperatur, Reifendruck.
 * Eigene Abos (host.signals.watch), erst wenn die Zusatzanzeigen eingeschaltet sind (start()); ohne sie abonniert die
 * App nichts davon. Alle Schnittstellen sind in app.json "_optional": fehlt eine, bleibt ihr Wert leer.
 *
 * Formate der Felder (BMWs Schnittstellen):
 *   KombiIF.statusRangeTankStatus        range km (ab 4095 ungültig)
 *   KombiIF.statusBordcomputerAverage    consumptionAverage1BC1 x 0.1 in der Einheit statusUnitOfMeasurementConsumptionBC
 *                                        (1 l/100 km, 2 mpg UK, 3 mpg US, 4 km/l, 7 ungültig), speedAverage1BC1 x 0.1
 *   EnvironmentalInformation.ExteriorTemperature   temperatureExterior x 0.5 - 40 (°C)
 *   TPMS.statusTyrePressure              actualValuePressureTyreFLH/FRH/RLH/RRH x 0.1 in der Einheit des Autos: 0,5-6,5
 *                                        bar, 7-65 psi, 65-600 kPa (umgerechnet in bar); nur Abfrage (pollMs)
 *   TPMS.statusTargetTyrePressure        Solldruck (seit 1.9.6; Typ TargetTyrePressureWrapper aus dem Katalog, QR-Log
 *                                        11.12.2026): targetPressureTyreFLH/FRH/RLH/RRH, UInt16, 65535 = kein Wert. Der
 *                                        Name des Felds ist erschlossen (im Log abgeschnitten, nach BMWs Muster status +
 *                                        Typ), die Einheit unbekannt: targetOf nimmt die Skala, die zum Istdruck passt
 *   HmiMediaState.playerMetadata (Instanz HMI_CID)   firstLineText / secondLineText mit firstLineType / secondLineType
 *                                        (1 Interpret, 2 Album, 3 Titel; auch als Name). Im Auto (QR-Log 1.7.4) bei
 *                                        CarPlay nur "ARTIST" und "ALBUM", kein Titel: dann gilt der Titel von CarPlay
 *   HmiMediaState.trackProgress          elapsed / total (Sekunden, über 21600 Millisekunden), hasProgress; im Auto
 *                                        als Text ("14", "134")
 *   HmiMediaState.coverArt               das Albumcover in Stücken (cover.js); bei CarPlay leer (totalSize 0)
 *   MediaPlayer.playerState (Instanz CarPlayMedia)   1 spielt, 2 Pause, 3 Stopp (im Auto "PLAYER_STATE_PLAY");
 *                                        currentItemMetadata: Liste { key, value }, im Auto mit Namen und
 *                                        { stringValue } ("TITLE", "ARTIST", "ALBUM", "COVER_FILE": Pfad des Covers),
 *                                        früher angenommen 3 / 5 / 17; currentItemTime { elapsed, total } in ms
 *                                        (die Spielzeit von CarPlay)
 * Apple Music hängt an den Interpreten Zusätze wie " • Lossless" oder " • Dolby Atmos": die fallen weg (artistOf).
 *   Light.IndicatorSteeringColumn(Complete)  operationColumnStalks: Bitmaske des Blinkerhebels, 0x40 die BC-Taste;
 *                                        loslassen nach höchstens BC_TAP_MS zählt als Druck (länger: BMW setzt den
 *                                        Bordcomputer zurück, das zählt nicht); nicht, solange die Taste des
 *                                        Fernlichtassistenten gedrückt ist (statusPushButtonMainBeamAssistant)
 *   ConnectivityAggregator.aggregatedCallState (seit 1.9.7)   Anruf über das Handy: 0 keiner, 1 klingelt, 2 Gespräch,
 *                                        3 wählt, 4 gehalten (so nimmt es auch Cockpit+); im Auto kommt der Zustand als
 *                                        Name, ohne Anruf "DISCONNECTED" (QR-Log 16.12.2026; die anderen Namen sind noch
 *                                        ungesehen, CALL_NAME). Die Dauer zählt die App selbst ab dem Gespräch. Klingelt
 *                                        oder wählt es länger als CALL_STALE_MS, gilt der Anruf als vorbei (eine verlorene
 *                                        Meldung)
 *   VoiceCall.name / number (seit 1.9.8, Instanzen Call1..Call3; im Katalog bis Call9)   Name und Nummer des Anrufers,
 *                                        gefunden mit der telefon-suche (QR-Log 16.12.2026), mit Anruf im Auto ungeprüft.
 *                                        Es gilt die zuletzt gemeldete Instanz; ändert sich während des Anrufs etwas,
 *                                        gilt das Neue. Ins Protokoll kommt nur, dass es sie gibt, nie der Name selbst.
 *                                        Seit 1.9.9 nach jedem Anruf, wie viele Meldungen von VoiceCall kamen und ob die
 *                                        Karte Name oder Nummer hatte (am 18.12.2026 hatte sie bei drei Anrufen keins)
 * Spielt Musik? CarPlay meldet es; sonst: die Spielzeit läuft weiter (in den letzten PLAY_MS).
 * Eilige Änderungen (ein Druck auf die BC-Taste, ein neues Cover) meldet onUrgent(), damit die Karte nicht erst auf
 * ihren Takt wartet.
 *
 * Node 8: kein ?., ??, Objekt-Spread. Wirft nie.
 */
const IF = {
    kombi: 'de.bmw.infotainment.KombiIF',
    env: 'de.bmw.infrastructure.EnvironmentalInformation',
    tpms: 'de.bmw.infotainment.vehicle.TPMS',
    hmi: 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState',
    cp: 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer',
    light: 'de.bmw.body.Light',
    tel: 'de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator',
    voice: 'de.bmw.infotainment.connectivity.telephony.VoiceCall',
};
const VOICES = ['Call1', 'Call2', 'Call3'];   // Instanzen von VoiceCall (ein Anruf, ein wartender, Reserve)
const { Cover } = require('./cover');

const PLAY_MS = 4000;          // so lange nach dem letzten Weiterlaufen der Spielzeit gilt Musik als spielend
const TPMS_POLL_MS = 10000;    // der Reifendruck kommt nur auf Abfrage
const BRIEF = 220;              // so lang höchstens die erste Meldung eines Felds im Log (_first)
const BC_BIT = 0x40;           // BC-Taste in operationColumnStalks
const BC_TAP_MS = 1200;        // länger gehalten: kein Druck (BMW setzt dann den Bordcomputer zurück)
const BC_GAP_MS = 350;         // zwei Drücke so kurz hintereinander: einer (beide Felder melden denselben)
const COVER_ASK_MS = 700;      // neuer Titel ohne neues Cover: so spät das Cover einmal abfragen
const CALL_STALE_MS = 120000;  // so lange höchstens "klingelt" oder "wählt" (danach: kein Anruf mehr)
const CALL_END_MS = 3000;      // so lange steht ein beendetes Gespräch noch da (mit seiner Dauer)

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
/** Zahl, auch als Text ("14": so kommt die Spielzeit von BMW im Auto) */
const numText = (v) => (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? parseFloat(v) : num(v));
const CP_HOLD_MS = 30000;      // so lange nach dem letzten Titel von CarPlay gilt ein Titel ohne Titelzeile von BMW nicht
/** Text aus dem Auto: ohne Nullzeichen und doppelte Leerzeichen, höchstens max Zeichen */
function clean(s, max) {
    if (typeof s !== 'string') return '';
    const t = s.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
    return t.length > (max || 120) ? t.slice(0, max || 120) : t;
}

/* ---------- Umrechnungen (rein, getestet) ---------- */
function rangeOf(v) { const r = num(v && v.range); return r !== null && r >= 0 && r < 4095 ? r : null; }
/** Schnittverbrauch in l/100 km oder null */
function consumptionOf(v) {
    if (!v || typeof v !== 'object') return null;
    const raw = num(v.consumptionAverage1BC1);
    if (raw === null || raw <= 0 || raw >= 4095) return null;
    const x = raw * 0.1, u = v.statusUnitOfMeasurementConsumptionBC, s = String(u || '').toUpperCase();
    if (u === 7 || /UNGUELTIG|INVALID/.test(s)) return null;
    if (u === 3 || /MPG_*US/.test(s)) return 235.214583 / x;
    if (u === 2 || /MPG_*UK/.test(s)) return 282.480936 / x;
    if (u === 4 || /KM_*S?_*L$/.test(s)) return 100 / x;
    return x;
}
function avgSpeedOf(v) {
    const raw = num(v && v.speedAverage1BC1);
    if (raw === null || raw < 0 || raw >= 4095) return null;
    return raw * 0.1 * (/MPH/i.test(String((v && v.statusUnitOfMeasurementSpeedBC) || '')) ? 1.609344 : 1);
}
function outsideOf(v) { const r = num(v && v.temperatureExterior); return r === null || r >= 254 ? null : r * 0.5 - 40; }
/** ein Reifendruck (roh) in bar oder null */
function barOf(raw) {
    const x = num(raw);
    if (x === null) return null;
    const v = x * 0.1;
    if (v >= 0.5 && v <= 6.5) return v;
    if (v >= 7 && v <= 65) return v / 14.5038;
    if (v > 65 && v <= 600) return v / 100;
    return null;
}
/** Rohwerte des Solldrucks { fl, fr, rl, rr } (null: kein Wert, 65535 oder 0) */
function targetRawOf(v) {
    if (!v || typeof v !== 'object') return null;
    const one = (x) => { const n = num(x); return n !== null && n > 0 && n < 65535 ? n : null; };
    const t = { fl: one(v.targetPressureTyreFLH), fr: one(v.targetPressureTyreFRH), rl: one(v.targetPressureTyreRLH), rr: one(v.targetPressureTyreRRH) };
    return t.fl === null && t.fr === null && t.rl === null && t.rr === null ? null : t;
}
/* Skalen, in denen der Solldruck kommen könnte (Rohwert x f = bar): 0,1 / 0,01 / 0,001 bar, 0,1 / 1 psi */
const TARGET_SCALES = [[0.1, '0,1 bar'], [0.01, '0,01 bar (kPa)'], [0.001, 'mbar'], [0.1 / 14.5038, '0,1 psi'], [1 / 14.5038, 'psi']];
/**
 * Solldruck in bar { fl, fr, rl, rr, scale } aus den Rohwerten raw, mit der Skala, bei der er am besten zum Istdruck
 * tyres (bar) passt: Soll durch Ist im Mittel zwischen 0,75 und 1,35 (warm ist der Istdruck etwas höher als der kalte
 * Solldruck), am nächsten an 1. Passt keine oder fehlt der Istdruck: null (dann gelten die festen Grenzen).
 */
function targetOf(raw, tyres) {
    if (!raw || !tyres) return null;
    let best = null;
    TARGET_SCALES.forEach((sc) => {
        const r = [];
        ['fl', 'fr', 'rl', 'rr'].forEach((k) => { if (raw[k] !== null && typeof tyres[k] === 'number' && tyres[k] > 0) r.push(raw[k] * sc[0] / tyres[k]); });
        if (!r.length) return;
        const m = r.reduce((a, b) => a + b, 0) / r.length, d = Math.abs(Math.log(m));
        if (m >= 0.75 && m <= 1.35 && (!best || d < best.d)) best = { d, sc };
    });
    if (!best) return null;
    const bar = (x) => (x === null ? null : Math.round(x * best.sc[0] * 100) / 100);
    return { fl: bar(raw.fl), fr: bar(raw.fr), rl: bar(raw.rl), rr: bar(raw.rr), scale: best.sc[1] };
}
function tyresOf(v) {
    if (!v || typeof v !== 'object') return null;
    const t = { fl: barOf(v.actualValuePressureTyreFLH), fr: barOf(v.actualValuePressureTyreFRH), rl: barOf(v.actualValuePressureTyreRLH), rr: barOf(v.actualValuePressureTyreRRH) };
    return t.fl === null && t.fr === null && t.rl === null && t.rr === null ? null : t;
}
const TYPES = { 1: 'artist', 2: 'album', 3: 'title', ARTIST: 'artist', ALBUM: 'album', TITLE: 'title' };
/** Interpret ohne die Zusätze von Apple Music (" • Lossless", " • Dolby Atmos", " · Hi-Res Lossless") */
function artistOf(s) {
    const t = clean(s);
    return t.replace(/\s*[•·]\s*(hi-?res\s+)?(lossless|dolby\s+atmos|dolby\s+audio|spatial\s+audio|hi-?res|apple\s+digital\s+master)\s*$/i, '').trim() || t;
}
/**
 * { title, artist } aus HmiMediaState.playerMetadata. Ohne Titelzeile (CarPlay im Auto: Interpret und Album) ist
 * title leer und artist der Interpret; das Album zeigt die Karte nie.
 */
function hmiMetaOf(v) {
    if (!v || typeof v !== 'object') return null;
    const l1 = clean(v.firstLineText), l2 = clean(v.secondLineText), t1 = TYPES[v.firstLineType], t2 = TYPES[v.secondLineType];
    let title = '', artist = '';
    if (t1 === 'title') { title = l1; artist = t2 === 'artist' ? artistOf(l2) : ''; }
    else if (t2 === 'title') { title = l2; artist = t1 === 'artist' ? artistOf(l1) : ''; }
    else if (t1 === 'artist' || t2 === 'artist' || t1 === 'album' || t2 === 'album') artist = artistOf(t1 === 'artist' ? l1 : t2 === 'artist' ? l2 : '');
    else { title = l1; artist = artistOf(l2); }
    if (!title && clean(v.threeRowText)) title = clean(v.threeRowText);
    return { title, artist };
}
/** { elapsed, total } in ms aus trackProgress, oder null (kein Fortschritt); Zahlen auch als Text */
function progressOf(v) {
    if (!v || typeof v !== 'object' || v.hasProgress === false || v.hasProgress === 'false') return null;
    const e = numText(v.elapsed), t = numText(v.total);
    if (e === null || t === null || t <= 0 || e < 0) return null;
    const k = t > 21600 || e > 21600 ? 1 : 1000;
    return { elapsed: Math.min(e, t) * k, total: t * k };
}
const CP_KEYS = { 3: 'title', 5: 'artist', 17: 'file', TITLE: 'title', ARTIST: 'artist', COVER_FILE: 'file' };
/** Text eines Werts der Metadaten: im Auto { stringValue }, sonst Text oder Zahl */
function cpText(x) {
    if (x === undefined || x === null) return '';
    if (typeof x === 'object') return cpText(x.stringValue !== undefined ? x.stringValue : x.string !== undefined ? x.string : x.value);
    return String(x);
}
/** { title, artist, file } aus MediaPlayer.currentItemMetadata (Liste { key, value }; file: Pfad des Covers oder '') */
function cpMetaOf(v) {
    const list = Array.isArray(v) ? v : v && Array.isArray(v.metadata) ? v.metadata : v && Array.isArray(v.items) ? v.items : null;
    if (!list) return null;
    const m = {};
    list.forEach((x) => {
        const k = x && CP_KEYS[typeof x.key === 'string' ? x.key.toUpperCase() : x.key];
        if (k && !m[k]) m[k] = clean(cpText(x.value), 360);
    });
    return m.title ? { title: m.title, artist: artistOf(m.artist || ''), file: m.file || '' } : null;
}
/** BC-Taste aus Light.IndicatorSteeringColumn: true gedrückt, false nicht, null unbekannt (oder Fernlichtassistent gedrückt) */
function bcOf(v) {
    const raw = v && typeof v === 'object' ? v.operationColumnStalks : v;
    if (typeof raw !== 'number' || !isFinite(raw) || raw < 0 || raw >= 255) return null;
    if (v && typeof v === 'object' && v.statusPushButtonMainBeamAssistant !== undefined) {
        const h = v.statusPushButtonMainBeamAssistant, t = String(h).toUpperCase();
        if (h === 1 || (/GEDRUECKT|PRESSED/.test(t) && !/NICHT|NOT/.test(t))) return null;
    }
    return (raw & BC_BIT) !== 0;
}
/** Wert kurz für das Log: Bytes als Anzahl, lange Texte gekürzt, höchstens BRIEF Zeichen */
function brief(v) {
    let out;
    try {
        out = JSON.stringify(v, function (k, x) {
            const raw = this[k];
            if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) return '<' + raw.length + ' Bytes>';
            if (x && x.type === 'Buffer' && Array.isArray(x.data)) return '<' + x.data.length + ' Bytes>';
            if (Array.isArray(x) && x.length > 24 && x.every((n) => typeof n === 'number')) return '<' + x.length + ' Zahlen>';
            if (typeof x === 'string' && x.length > 48) return x.slice(0, 48) + '…';
            return x;
        });
    } catch (e) { out = String(v); }
    out = String(out);
    return out.length > BRIEF ? out.slice(0, BRIEF) + '…' : out;
}
/* ---------- Telefon (seit 1.9.7) ---------- */
// Zustand als Zahl (Reihenfolge) oder als Name: erst die Wörter für "vorbei" (DISCONNECTED enthält CONNECTED,
// INACTIVE enthält ACTIVE), dann gehalten, klingelt, wählt, Gespräch
const CALL_NUM = ['idle', 'ringing', 'active', 'dialing', 'held'];
const CALL_NAME = [
    ['idle', /DISCONNECT|NO_?CALL|IDLE|NONE|INACTIVE|ENDED|TERMINAT|RELEASED/],
    ['held', /HELD|HOLD/],
    ['ringing', /INCOMING|RING|ALERT|WAITING/],
    ['dialing', /DIAL|OUTGOING|CALLING|CONNECTING|ESTABLISH/],
    ['active', /ACTIVE|CONNECTED|TALK|ONGOING|IN_?CALL/],
];
const CALL_KEYS = ['aggregatedCallState', 'callState', 'state', 'status', 'value'];
function callStateOf(v, d) {
    if (typeof v === 'number') return isFinite(v) && v >= 0 && v < CALL_NUM.length && v === Math.round(v) ? CALL_NUM[v] : null;
    if (typeof v === 'string') {
        const s = v.trim().toUpperCase();
        if (/^\d$/.test(s)) return callStateOf(Number(s), d);
        const hit = CALL_NAME.filter((w) => w[1].test(s))[0];
        return hit ? hit[0] : null;
    }
    if (!v || typeof v !== 'object' || (d || 0) >= 3) return null;
    for (let i = 0; i < CALL_KEYS.length; i++) {
        if (v[CALL_KEYS[i]] === undefined) continue;
        const r = callStateOf(v[CALL_KEYS[i]], (d || 0) + 1);
        if (r) return r;
    }
    return null;
}
/** Name und Nummer des Anrufers, falls die Meldung sie trägt (Teile, deren Name danach klingt; bis 3 Hüllen tief) */
function callerOf(v) {
    const out = { name: '', number: '' };
    const walk = (x, d) => {
        if (!x || typeof x !== 'object' || d > 3) return;
        Object.keys(x).forEach((k) => {
            const y = x[k];
            if (typeof y === 'string' && y.trim()) {
                if (!out.number && /number|msisdn|phoneno|telno/i.test(k)) out.number = clean(y, 40);
                else if (!out.name && /name|caller|contact|display|partner/i.test(k) && !/state|status|type|id$/i.test(k)) out.name = clean(y, 60);
            } else if (y && typeof y === 'object') walk(y, d + 1);
        });
    };
    walk(v, 0);
    return out;
}
/** Text aus einem Feld vom Typ Utf8D: als Text, als Bytes oder in einer Hülle (ihr erster Text) */
function textOf(v, max, d) {
    if (typeof v === 'string') return clean(v, max);
    if (Buffer.isBuffer(v) || v instanceof Uint8Array) return clean(Buffer.from(v).toString('utf8'), max);
    if (!v || typeof v !== 'object' || (d || 0) >= 2) return '';
    const k = Object.keys(v);
    for (let i = 0; i < k.length; i++) { const t = typeof v[k[i]] === 'number' ? '' : textOf(v[k[i]], max, (d || 0) + 1); if (t) return t; }
    return '';
}
/** Anruf aus einer Meldung: { state: 'idle'|'ringing'|'dialing'|'active'|'held', name, number } oder null (unbekannt) */
function callOf(v) {
    const state = callStateOf(v, 0);
    if (!state) return null;
    const c = callerOf(v);
    return { state, name: c.name, number: c.number };
}
const CALL_TEXT = { idle: 'kein Anruf', ringing: 'klingelt', dialing: 'wählt', active: 'Gespräch', held: 'gehalten' };

/** true spielt, false Pause/Stopp, null unbekannt */
function cpPlayingOf(v) {
    const x = v && typeof v === 'object' ? (v.playerState !== undefined ? v.playerState : v.state) : v;
    // erst Pause und Stopp ("PLAYER_STATE_PAUSE" beginnt auch mit PLAY)
    if (x === 2 || x === 3 || /PAUSE|STOP|IDLE/i.test(String(x))) return false;
    if (x === 1 || /PLAY/i.test(String(x))) return true;
    return null;
}

class Info {
    /** o: log, signals (host.signals), clock */
    constructor(o) {
        this.log = o.log; this.signals = o.signals; this.clock = o.clock || Date.now;
        this.started = false;
        this.v = { range: null, consumption: null, avgSpeed: null, outside: null, tyres: null, targetRaw: null };
        this.targetLog = '';
        this.m = { title: '', artist: '', src: '', elapsed: null, total: null, at: 0, moved: 0, cp: null, changed: 0, cpTitle: '', cpAt: 0, hmiAt: 0 };
        this.rev = 0;      // zählt jede Änderung (die Anzeigen schreiben nur bei neuer Nummer)
        this.bc = 0;       // zählt die Drücke auf die BC-Taste
        this.bcAt = 0; this.stalk = {}; this.subs = {}; this.askT = null; this.seen = {};
        // Anruf (seit 1.9.7): Zustand seit at; start: Beginn des Gesprächs (0: keins), end/talked: zuletzt beendetes
        this.call = { state: 'idle', name: '', number: '', from: -1, at: 0, start: 0, end: 0, talked: 0, had: {} };
        // Name und Nummer je Instanz von VoiceCall (seit 1.9.8): { name, number, at: zuletzt geändert }
        this.voice = VOICES.map(() => ({ name: '', number: '', at: 0 })); this.voiceSeen = {};
        // Meldungen von VoiceCall: alle (voiceN) und bis zum Ende des letzten Anrufs (voiceAt)
        this.voiceN = 0; this.voiceAt = 0;
        this.onUrgent = null;
        this.cover = new Cover({ log: this.log, onChange: () => { this.rev++; this._urgent(); } });
    }
    _urgent() { if (this.onUrgent) { try { this.onUrgent(); } catch (e) { this.log.warn('zusatz: ' + e.message); } } }

    /** die Abos (einmal; danach bleiben sie) */
    start() {
        if (this.started || !this.signals || typeof this.signals.watch !== 'function') return;
        this.started = true;
        const w = (iface, inst, h, opts) => {
            try {
                Promise.resolve(this.signals.watch(iface, inst, this._wrap(h, iface.split('.').pop()), this.log, opts)).then((s) => {
                    this.subs[iface] = s;
                    if (s && s.error) this.log.info('zusatz: ' + iface.split('.').pop() + ' fehlt (' + s.error + ')');
                }).catch(() => { /* fehlt */ });
            } catch (e) { this.log.warn('zusatz: ' + iface + ': ' + e.message); }
        };
        w(IF.kombi, '1', {
            statusRangeTankStatus: (v) => this._put('range', rangeOf(v)),
            statusBordcomputerAverage: (v) => { this._put('consumption', consumptionOf(v)); this._put('avgSpeed', avgSpeedOf(v)); },
        });
        w(IF.env, '1', { ExteriorTemperature: (v) => this._put('outside', outsideOf(v)) });
        w(IF.tpms, '1', { statusTyrePressure: (v) => this._put('tyres', tyresOf(v)), statusTargetTyrePressure: (v) => this._put('targetRaw', targetRawOf(v)) }, { pollMs: TPMS_POLL_MS });
        w(IF.hmi, 'HMI_CID', { playerMetadata: (v) => this._meta(hmiMetaOf(v), 'hmi'), trackProgress: (v) => { const p = progressOf(v); if (p) this.m.hmiAt = this.clock(); this._progress(p); }, coverArt: (v) => this.cover.feed(v) });
        w(IF.cp, 'CarPlayMedia', {
            currentItemMetadata: (v) => { const m = cpMetaOf(v); if (m) { this.m.cpTitle = m.title; this.m.cpAt = this.clock(); } this._meta(m, 'cp'); if (m && m.file) this.cover.file(m.file); },
            playerState: (v) => { this.m.cp = cpPlayingOf(v); this.rev++; },
            // Spielzeit von CarPlay: nur für den Titel von CarPlay, und nur wenn BMWs eigene (trackProgress) fehlt
            currentItemTime: (v) => { if (this.m.cpTitle && this.m.cpTitle === this.m.title && (this.m.src === 'cp' || this.clock() - this.m.hmiAt > 3000)) this._progress(progressOf(v)); },
        });
        w(IF.light, '1', { IndicatorSteeringColumn: (v) => this._stalk('isc', bcOf(v)), IndicatorSteeringColumnComplete: (v) => this._stalk('iscc', bcOf(v)) });
        w(IF.tel, '1', { aggregatedCallState: (v) => this.callFeed(v) });
        // Anrufer: ohne _wrap, der schriebe Namen und Nummern ins Protokoll
        VOICES.forEach((c, i) => {
            const miss = (e) => { if (i === 0) this.log.info('zusatz: VoiceCall fehlt (' + e + ')'); };
            try {
                Promise.resolve(this.signals.watch(IF.voice, c, { name: (v) => this.voiceFeed(i, 'name', v), number: (v) => this.voiceFeed(i, 'number', v) }, this.log))
                    .then((s) => { if (s && s.error) miss(s.error); }).catch((e) => miss(e && e.message));
            } catch (e) { miss(e && e.message); }
        });
        this.log.info('zusatz: Signale für Musik, Cover, Fahrt, Außentemperatur, Reifendruck, BC-Taste und Telefon abonniert');
    }

    _wrap(h, tag) {
        const out = {};
        Object.keys(h).forEach((k) => { out[k] = (v) => { this._first(tag + '.' + k, v); try { h[k](v); } catch (e) { this.log.warn('zusatz: ' + k + ': ' + e.message); } }; });
        return out;
    }
    /** je Feld die erste Meldung kurz ins Log (Form und Einheiten der Felder sind im Auto noch ungeprüft; so zeigt ein
     * Foto des QR-Logs, was wirklich kommt) */
    _first(name, v) {
        if (this.seen[name]) return;
        this.seen[name] = true;
        this.log.info('zusatz: erstes ' + name + ' ' + brief(v));
    }
    _put(k, v) {
        if (v === null && this.v[k] !== null) return;          // ein ungültiger Wert löscht den letzten guten nicht
        if (JSON.stringify(v) === JSON.stringify(this.v[k])) return;
        this.v[k] = v; this.rev++;
    }
    _meta(m, src) {
        if (!m) return;
        if (!m.title) {
            // BMW ohne Titelzeile (bei CarPlay nur Interpret und Album): läuft CarPlay, gilt dessen Titel; sonst steht der
            // Interpret allein in der Karte (das Album nie)
            if (src !== 'hmi' || !m.artist) return;
            if (this.m.cpTitle && (this.m.cp === true || this.clock() - this.m.cpAt < CP_HOLD_MS)) return;
            m = { title: m.artist, artist: '' };
        }
        // CarPlay meldet seinen Titel auch über HmiMediaState; der zuletzt gemeldete gilt
        if (m.title === this.m.title && m.artist === this.m.artist) return;
        // spielte es eben noch, spielt der neue Titel weiter (sonst spränge die Karte bis zur zweiten Meldung der
        // Spielzeit weg von der Musik)
        const now = this.clock(), was = this.playing(now);
        this.m.title = m.title; this.m.artist = m.artist; this.m.src = src; this.m.changed = now;
        this.m.elapsed = null; this.m.total = null; this.m.moved = was ? now : 0;
        this.rev++;
        this.cover.trackChanged();
        this._askCover();
    }
    /** neuer Titel: kam bis COVER_ASK_MS kein neues Cover, einmal danach fragen (falls die Meldung fehlte) */
    _askCover() {
        if (this.askT) clearTimeout(this.askT);
        const since = Date.now();
        this.askT = setTimeout(() => {
            this.askT = null;
            const s = this.subs[IF.hmi], p = s && s.proxy;
            if (this.cover.at >= since || !p || typeof p.getValue !== 'function') return;
            Promise.resolve(p.getValue('coverArt', 2500)).then((v) => { if (v) this.cover.feed(v); }).catch(() => { /* kein Cover */ });
        }, COVER_ASK_MS);
        if (this.askT.unref) this.askT.unref();
    }
    /** Meldung zum Anruf (ConnectivityAggregator.aggregatedCallState): neuer Zustand ins Protokoll, Karte gleich nachziehen */
    callFeed(v) {
        const c = callOf(v), k = this.call;
        if (!c) { this.log.info('zusatz: Anruf nicht lesbar: ' + brief(v)); return; }
        const now = this.clock(), was = this._callShown(now) ? k.state : 'idle';
        // der Anrufer aus VoiceCall, wenn die Meldung selbst keinen trägt (from: welche Instanz gerade auf der Karte steht)
        if (c.state !== 'idle' && !c.name && !c.number) {
            const vc = this._caller();
            c.name = vc.name; c.number = vc.number; if (vc.i >= 0) k.from = vc.i;
        }
        // nur ob, nicht wer: das Protokoll geht als QR-Foto weiter
        const who = c.name || c.number ? ' (mit ' + [c.name ? 'Name' : '', c.number ? 'Nummer' : ''].filter((s) => s).join(' und ') + ')' : '';
        if (c.state === k.state && !(c.state !== 'idle' && was === 'idle')) {
            // gleicher Zustand: nur Name oder Nummer können neu sein
            if (c.state !== 'idle' && ((c.name && c.name !== k.name) || (c.number && c.number !== k.number))) {
                if (c.name) k.name = c.name;
                if (c.number) k.number = c.number;
                this._had(); this.rev++; this._urgent();
            }
            return;
        }
        let tail = '';
        if (c.state === 'idle') {
            k.talked = k.start ? now - k.start : 0; k.end = now; k.start = 0;
            // nur ob, nicht wer: Meldungen von VoiceCall seit dem letzten Anruf, und hatte die Karte Name oder Nummer
            if (was !== 'idle') {
                const n = this.voiceN - this.voiceAt, had = [k.had.name ? 'Name' : '', k.had.number ? 'Nummer' : ''].filter((x) => x).join(' und ');
                tail = ', VoiceCall ' + n + (n === 1 ? ' Meldung' : ' Meldungen') + ', Karte ' + (had ? 'mit ' + had : 'ohne Name und Nummer');
                this.voiceAt = this.voiceN;
            }
        } else {
            // ein neuer Anruf (vorher keiner, oder er hing): Name und Nummer neu, die Dauer von vorn
            if (was === 'idle') { k.name = c.name; k.number = c.number; k.start = 0; k.end = 0; k.talked = 0; k.had = {}; }
            else { if (c.name) k.name = c.name; if (c.number) k.number = c.number; }
            if ((c.state === 'active' || c.state === 'held') && !k.start) k.start = now;
        }
        k.state = c.state; k.at = now; this._had();
        this.log.info('telefon: ' + CALL_TEXT[c.state] + who + (c.state === 'idle' && k.talked ? ', Gespräch ' + Math.round(k.talked / 1000) + ' s' : '') + tail);
        this.rev++; this._urgent();
    }
    /** Name oder Nummer einer Instanz von VoiceCall; kommt sie während eines Anrufs, steht sie gleich auf der Karte */
    voiceFeed(i, key, v) {
        try {
            const x = this.voice[i], t = textOf(v, key === 'name' ? 60 : 40), now = this.clock();
            if (!x) return;
            if (!this.voiceN++) this.log.info('telefon: erste Meldung von VoiceCall (' + VOICES[i] + ' ' + key + ', ' + (t ? 'mit Inhalt' : 'leer') + ')');
            if (x[key] === t) return;
            x[key] = t; x.at = now;
            if (t && !this.voiceSeen[key]) {
                this.voiceSeen[key] = true;
                this.log.info('telefon: VoiceCall ' + VOICES[i] + ' meldet ' + (key === 'name' ? 'einen Namen' : 'eine Nummer') + ' (' + t.length + ' Zeichen, ' + (typeof v === 'string' ? 'Text' : 'Hülle') + ')');
            }
            const k = this.call;
            if (!this._callShown(now)) return;
            // im Gespräch: BMW leert die Felder beim Auflegen oft vor dem Zustand (der Name bleibt stehen), und ein
            // wartender Anruf (andere Instanz) überschreibt den Gesprächspartner nicht
            if (k.state === 'active' || k.state === 'held') { if (!t || ((k.name || k.number) && k.from !== i)) return; }
            const c = this._caller();
            if (c.name !== k.name || c.number !== k.number) { k.name = c.name; k.number = c.number; k.from = c.i; this._had(); this.rev++; this._urgent(); }
        } catch (e) { this.log.warn('telefon: ' + (e && e.message)); }
    }
    /** merkt sich, ob die Karte während des Anrufs Name oder Nummer hatte (fürs Protokoll nach dem Anruf) */
    _had() { const k = this.call; if (k.name) k.had.name = true; if (k.number) k.had.number = true; }
    /** wer laut VoiceCall anruft: die zuletzt geänderte Instanz mit Name oder Nummer */
    _caller() {
        let i = -1;
        this.voice.forEach((x, j) => { if ((x.name || x.number) && (i < 0 || x.at > this.voice[i].at)) i = j; });
        return { i, name: i < 0 ? '' : this.voice[i].name, number: i < 0 ? '' : this.voice[i].number };
    }
    /** läuft ein Anruf (nicht "kein Anruf", nicht hängengeblieben)? */
    _callShown(now) {
        const k = this.call;
        if (k.state === 'idle') return false;
        return !((k.state === 'ringing' || k.state === 'dialing') && now - k.at > CALL_STALE_MS);
    }
    /** Anruf für die Anzeigen: { state (auch 'ended', CALL_END_MS lang nach einem Gespräch), name, number, ms (Dauer
     * des Gesprächs, sonst null) } oder null */
    callNow(now) {
        now = now || this.clock();
        const k = this.call;
        if (this._callShown(now)) return { state: k.state, name: k.name, number: k.number, ms: k.start ? now - k.start : null };
        if (k.state === 'idle' && k.end && k.talked && now - k.end < CALL_END_MS) return { state: 'ended', name: k.name, number: k.number, ms: k.talked };
        return null;
    }
    /** Blinkerhebel (je Feld ein Kanal): BC-Taste losgelassen nach höchstens BC_TAP_MS = ein Druck */
    _stalk(ch, down) {
        const now = this.clock(), s = this.stalk[ch];
        if (down === null) { if (s) s.down = false; return; }
        if (!s) { this.stalk[ch] = { down, at: now }; return; }          // erster Wert: nur der Stand
        if (down) { if (!s.down) { s.down = true; s.at = now; } return; }
        if (!s.down) return;
        s.down = false;
        if (now - s.at > BC_TAP_MS || now - this.bcAt < BC_GAP_MS) return;
        this.bc++; this.bcAt = now; this.rev++;
        this._urgent();
    }
    _progress(p) {
        const now = this.clock();
        if (!p) { if (this.m.total !== null) { this.m.elapsed = null; this.m.total = null; this.rev++; } return; }
        // läuft die Zeit weiter (zwischen 0,2 und 10 s je Meldung), spielt die Musik
        if (this.m.elapsed !== null && p.elapsed > this.m.elapsed && p.elapsed - this.m.elapsed < 10000) this.m.moved = now;
        const jump = this.m.elapsed === null || Math.abs(p.elapsed - this._elapsedAt(now)) > 1500 || p.total !== this.m.total;
        this.m.elapsed = p.elapsed; this.m.total = p.total; this.m.at = now;
        if (jump) this.rev++;
    }
    /** wo die Spielzeit jetzt steht (zwischen den Meldungen weitergerechnet, solange sie spielt) */
    _elapsedAt(now) {
        if (this.m.elapsed === null) return null;
        return this.playing(now) ? Math.min(this.m.total, this.m.elapsed + (now - this.m.at)) : this.m.elapsed;
    }
    playing(now) {
        now = now || this.clock();
        if (this.m.cp !== null && this.m.src === 'cp') return this.m.cp;
        if (this.m.cp === true) return true;
        return !!this.m.moved && now - this.m.moved < PLAY_MS;
    }

    /** Stand für die Anzeigen */
    data() {
        const now = this.clock(), e = this._elapsedAt(now), target = targetOf(this.v.targetRaw, this.v.tyres);
        // einmal je neuer Deutung ins Protokoll: so zeigt das QR-Log, ob die Skala des Solldrucks stimmt
        const tl = target ? target.scale + ': ' + [target.fl, target.fr, target.rl, target.rr].join('/') : this.v.targetRaw ? 'passt nicht' : '';
        if (tl && tl !== this.targetLog) { this.targetLog = tl; this.log.info('zusatz: Solldruck ' + (target ? [target.fl, target.fr, target.rl, target.rr].join(' / ') + ' bar (Rohwert in ' + target.scale + ')' : 'passt zu keiner Skala: ' + JSON.stringify(this.v.targetRaw) + ', Ist ' + JSON.stringify(this.v.tyres))); }
        return {
            range: this.v.range, consumption: this.v.consumption, avgSpeed: this.v.avgSpeed, outside: this.v.outside, tyres: this.v.tyres, tyreTarget: target,
            media: { title: this.m.title, artist: this.m.artist, src: this.m.src, playing: this.playing(now), elapsed: e, total: this.m.total, changed: this.m.changed, cover: this.m.title ? this.cover.current : null },
            bc: this.bc,
            call: this.callNow(now),
            rev: this.rev,
        };
    }
}

module.exports = { Info, IF, VOICES, textOf, callOf, callStateOf, callerOf, CALL_STALE_MS, CALL_END_MS, rangeOf, consumptionOf, avgSpeedOf, outsideOf, barOf, tyresOf, targetRawOf, targetOf, TARGET_SCALES, hmiMetaOf, progressOf, cpMetaOf, cpPlayingOf, bcOf, clean, artistOf, PLAY_MS, TPMS_POLL_MS, BC_BIT, BC_TAP_MS, BC_GAP_MS, CP_HOLD_MS };
