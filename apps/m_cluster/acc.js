'use strict';
/**
 * M Kombi – Abstandstempomat (Abo und Protokoll seit 1.8.6, Anzeige seit 1.8.7).
 *
 * Die Suche im Katalog des Head Units (accscan.js, QR-Log 7.12.2026 mit 1.8.5) fand die Schnittstelle, mit der BMW den
 * Tempomaten im Kombi anzeigt: de.bmw.infotainment.fasus.FASuS, Feld displayDriverAssistenceSystemLongitudinalGuidance
 * (Typ FASuSTypes.DisplayDriverAssistenceSystemLongitudinalGuidanceWrapper). Gesehen im Auto (QR-Log 1.8.6, 7.12.2026,
 * ACC ein, Abstand verstellt, unterbrochen, Begrenzer, aus):
 *   activeFunctionDriverAssistenceSystemLDM  XCC_AKTIV (ACC an), SLD_AKTIV (Begrenzer), KEINE_LAENGSDYNAMIKFUNKTION_AKTIV
 *                                            (Katalog dazu: HDC_AKTIV, RESERVIERT_FEHLER, RESERVIERT_NICHT_VERFUEGBAR,
 *                                            SIGNAL_UNBEFUELLT)
 *   displayXCC                               56 ACC an, 48 kurz vor dem Ausschalten (zugleich displayRequestSpeed 6:
 *                                            unterbrochen, Wunschtempo grau), 60 einmal in Fahrt, 2104 (= 2048 + 56) beim
 *                                            Setzen/Wiederaufnehmen, 0 aus. Als Bits gelesen: 8 = aktiv (fehlt bei 48);
 *                                            4 = Fahrzeug davor, vermutlich (QR-Log 16.12.2026: 60 und 2108, solange ahead.js
 *                                            eins maß): zählt seit 1.9.8 als target
 *   displayGapChoice                         die Abstandsstufe mal 2: 2, 4, 6, 8 = 1..4 Striche (seit 1.9.4). Je Tastendruck
 *                                            kommt erst kurz der Wert + 1 (QR-Log 1.9.3, 11.12.2026: 4, 3, 2, 3, 2, 5, 4, 7,
 *                                            6, 5, 4, ...; 1.8.6: 6, 5, 4, 7, 6), auf 2 änderte ein Druck nichts (das Ende).
 *                                            Striche = halber Wert, abgerundet. Dass 6 drei Striche sind: am 7.12. blieb 6
 *                                            stehen, BMWs Anzeige zeigte am 8.12. drei (Foto); im Auto noch nicht bestätigt.
 *                                            1.8.7 bis 1.9.0 rechneten Wert - 3, 1.9.1 bis 1.9.3 8 - Wert (beides falsch,
 *                                            der kurze Zwischenwert galt als eigene Stufe); 0 bei Begrenzer und aus
 *   displayRequestSpeed                      10 meist, 11 kurz beim Verstellen, 6 unterbrochen (grau)
 *   valueRequestSpeed                        das Wunschtempo in km/h, aber mit vertauschten Hälften (QR-Log 1.9.3, 11.12.2026):
 *                                            die unteren 4 Bit stehen in Bit 8..11, die oberen in Bit 0..7. 1798 = 0x706 ist
 *                                            0x67 = 103 km/h. Belegt durch die Wippe: +1 km/h = +256 (1797, 2053), zum
 *                                            nächsten Zehner 88 -> 90 (2565), zurück auf 80 = 5 (2565 - 10 * 256, über 4096
 *                                            hinaus). 1.8.7 bis 1.9.3 lasen den Wert als km/h: meist keine Zahl, 5 und 7
 *                                            als 5 und 7 km/h. Seit 1.9.1 auch als Struktur mit einer Zahl darin
 *   displayGapInformation                    immer KEINE_ANZEIGE_DER_AI, auch hinter einem Auto (QR-Log 16.12.2026): es meint
 *                                            etwas anderes; jeder andere Wert gilt weiter auch als "Fahrzeug davor"
 * Ob ein Fahrzeug davor ist und wie weit weg, sagt seit 1.9.8 ahead.js; target zählt nur, wenn dort nichts kommt.
 *   displaySLD, displayHDC, statusISA2,      Begrenzer (8 im Begrenzerbetrieb), Bergabfahrhilfe, Tempolimit-Assistent
 *   displayGapChoiceMode                     (ISA_AKTIV_MANUELL mit Begrenzer), Modus der Abstandswahl (SIGNAL_UNBEFUELLT)
 *   cRC…, alive…, cHL…                       Prüfsumme und Zähler (ändern sich mit jeder Meldung, fürs Log weggelassen)
 * Jede Änderung geht (ohne die Zähler, mit kurzen Namen, gedeutet) als Zeile "acc: {...} = ..." ins Protokoll (höchstens
 * MAX_LOG Zeilen je Fahrt, seit 1.9.9: newDrive; vorher je Start, im QR-Log vom 18.12.2026 war nach zwei Fahrten Schluss), dazu nach AVAIL_MS, ob die Schnittstelle da ist. Abonniert wird immer (auch ohne
 * Zusatzanzeigen): die grüne Marke am Tacho kommt auch in der M-Anzeige ohne Karte.
 *
 *   new Acc({ log, signals, clock }).start()
 *   acc.v        letzter Wert (Struktur wie vom Auto) oder null; acc.rev zählt Änderungen
 *   acc.state()  gedeutet (decode): null = nichts zu zeigen, sonst { mode: 'acc' | 'lim', active, speed, bars, target }
 *   acc.onChange wird nach jeder Änderung gerufen (main.js: Anzeigen gleich nachziehen)
 *   acc.newDrive() neue Fahrt (main.js, wenn das Auto fahrbereit wird): wieder MAX_LOG Zeilen
 *
 * Node 8: kein ?., ??, Objekt-Spread. Wirft nie.
 */
const IF = 'de.bmw.infotainment.fasus.FASuS';
const FIELD = 'displayDriverAssistenceSystemLongitudinalGuidance';
const INSTANCE = '1';
const MAX_LOG = 60;        // so viele Änderungen je Fahrt ins Protokoll
const LINE = 280;          // so lang höchstens eine Zeile (das QR-Log schneidet bei 300 ab, mit Uhrzeit davor)
const AVAIL_MS = 30000;    // danach einmal: ist die Schnittstelle da, kam schon ein Wert?
// Teile, die sich mit jeder Meldung ändern (Prüfsumme, Zähler)
const NOISE = /^(cRC|crc|alive|cHL|counter)/;
// kurze Namen fürs Protokoll, in dieser Reihenfolge (das Wunschtempo vorn: es darf nie abgeschnitten werden)
const SHORT = [
    ['valueRequestSpeed', 'v'], ['displayRequestSpeed', 'req'], ['displayXCC', 'xcc'], ['activeFunctionDriverAssistenceSystemLDM', 'ldm'],
    ['displayGapChoice', 'gap'], ['displayGapInformation', 'ai'], ['displaySLD', 'sld'], ['statusISA2', 'isa'],
    ['displayGapChoiceMode', 'gapMode'], ['displayHDC', 'hdc'],
];
const XCC_ACTIVE = 8;               // Bit in displayXCC: ACC regelt (fehlt beim Unterbrechen)
const XCC_TARGET = 4;               // Bit in displayXCC: Fahrzeug erfasst (vermutlich)
const REQ_GREY = 6;                 // displayRequestSpeed: Wunschtempo grau (unterbrochen)
const SPEED_MIN = 5, SPEED_MAX = 250;
const SPEED_RAW = 0xFFF;            // valueRequestSpeed: 12 Bit, die km/h mit vertauschten Hälften (siehe oben)
const GAP_MIN = 2, GAP_MAX = 9;     // displayGapChoice: Stufe mal 2 (2, 4, 6, 8), dazu kurz + 1 beim Drücken
const NO_TARGET = /^(KEINE|SIGNAL_UNBEFUELLT|RESERVIERT)/;

/** der Wert ohne Prüfsumme und Zähler, mit kurzen Namen (bekannte zuerst), als kurzer Text */
function compact(v) {
    try {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return JSON.stringify(v);
        const o = {}, known = {};
        SHORT.forEach((p) => { known[p[0]] = 1; if (v[p[0]] !== undefined) o[p[1]] = v[p[0]]; });
        Object.keys(v).forEach((k) => { if (!known[k] && !NOISE.test(k)) o[k] = v[k]; });
        return JSON.stringify(o, (k, x) => (k && NOISE.test(k) ? undefined : x));
    } catch (e) { return String(v); }
}

const num = (x) => (typeof x === 'number' && isFinite(x) ? x : typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : null);
/** Rohwert von valueRequestSpeed -> km/h: die 12 Bit um 4 nach links gedreht (0x706 -> 0x067 = 103) */
const unswap = (n) => ((n << 4) & SPEED_RAW) | (n >> 8);
/** und zurück (für den Simulator und die Prüfungen): km/h -> Rohwert wie vom Auto */
const swapSpeed = (s) => ((s & 0xF) << 8) | ((s >> 4) & 0xFF);
/** Wunschtempo (km/h) oder null, wenn der Wert keins ist; eine Struktur: ihr Teil value/speed/... oder ihre einzige Zahl */
function speedOf(v) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
        const k = Object.keys(v), named = k.filter((x) => /value|speed|kmh|wert/i.test(x) && num(v[x]) !== null);
        const nums = k.filter((x) => num(v[x]) !== null && !NOISE.test(x));
        v = named.length ? v[named[0]] : nums.length === 1 ? v[nums[0]] : null;
    }
    const n = num(v);
    if (n === null || n !== Math.floor(n) || n < 0 || n > SPEED_RAW) return null;
    const s = unswap(n);
    return s >= SPEED_MIN && s <= SPEED_MAX ? s : null;
}
/** Striche der Abstandsstufe (1..4) aus displayGapChoice, 0 ohne Stufe; der kurze Zwischenwert (ungerade) zählt schon zur
 *  neuen Stufe */
function barsOf(v) {
    const g = num(v);
    return g !== null && g === Math.floor(g) && g >= GAP_MIN && g <= GAP_MAX ? Math.floor(g / 2) : 0;
}

/**
 * Wert vom Auto -> was zu zeigen ist: null (aus) oder { mode, active, speed, bars, target }
 *   mode    'acc' Abstandstempomat, 'lim' Begrenzer
 *   active  true: regelt (grün), false: unterbrochen (grau)
 *   speed   Wunschtempo km/h oder null (unbekannt: keine Zahl, keine Marke)
 *   bars    0..4 gewählte Abstandsstufe (nur ACC)
 *   target  Fahrzeug davor erkannt (nur ACC)
 */
function decode(v) {
    if (!v || typeof v !== 'object') return null;
    const ldm = String(v.activeFunctionDriverAssistenceSystemLDM || '');
    const speed = speedOf(v.valueRequestSpeed);
    const req = num(v.displayRequestSpeed);
    if (ldm === 'XCC_AKTIV') {
        const xcc = num(v.displayXCC) || 0;
        if (!xcc) return null;
        const bars = barsOf(v.displayGapChoice);
        const ai = String(v.displayGapInformation || '');
        return { mode: 'acc', active: (xcc & XCC_ACTIVE) !== 0 && req !== REQ_GREY, speed, bars, target: (xcc & XCC_TARGET) !== 0 || (!!ai && !NO_TARGET.test(ai)) };
    }
    if (ldm === 'SLD_AKTIV') return { mode: 'lim', active: req !== REQ_GREY, speed, bars: 0, target: false };
    return null;
}
/** gedeutet, kurz fürs Protokoll */
function describe(s) {
    if (!s) return 'aus';
    if (s.mode === 'lim') return 'Begrenzer ' + (s.speed !== null ? s.speed : '?') + (s.active ? '' : ' (grau)');
    return 'ACC ' + (s.active ? 'aktiv' : 'unterbrochen') + ' ' + (s.speed !== null ? s.speed : '?') + ', ' + s.bars + ' Striche' + (s.target ? ', Fahrzeug davor' : '');
}

class Acc {
    /** o: log, signals (host.signals), clock */
    constructor(o) {
        this.log = o.log; this.signals = o.signals; this.clock = o.clock || Date.now;
        this.v = null; this.rev = 0; this.n = 0; this.lines = 0; this.last = null; this.started = false; this.sub = null;
        this.st = null; this.onChange = null;
    }
    start() {
        if (this.started || !this.signals || typeof this.signals.watch !== 'function') return;
        this.started = true;
        const h = {};
        h[FIELD] = (v) => this.feed(v);
        try {
            Promise.resolve(this.signals.watch(IF, INSTANCE, h, this.log)).then((s) => {
                this.sub = s;
                if (s && s.error) this.log.info('acc: FASuS fehlt (' + s.error + ')');
                else this.log.info('acc: FASuS abonniert (' + FIELD + ')');
            }).catch((e) => this.log.info('acc: FASuS fehlt (' + (e && e.message) + ')'));
        } catch (e) { this.log.warn('acc: ' + (e && e.message)); }
        const t = setTimeout(() => {
            const s = this.sub;
            this.log.info('acc: nach ' + AVAIL_MS / 1000 + ' s ' + (!s ? 'kein Abo' : s.error ? 'Fehler' : s.available ? 'FASuS da' : 'FASuS nicht da') +
                ', ' + this.n + ' Werte');
        }, AVAIL_MS);
        if (t && t.unref) t.unref();
    }
    feed(v) {
        try {
            const s = compact(v);
            if (s === this.last) return;
            this.last = s; this.v = v; this.rev++;
            this.st = decode(v);
            if (this.lines < MAX_LOG) {
                const d = ' = ' + describe(this.st), room = LINE - 'acc: '.length - d.length;
                this.log.info('acc: ' + (s.length > room ? s.slice(0, room - 1) + '…' : s) + d);
            } else if (this.lines === MAX_LOG) this.log.info('acc: weitere Änderungen dieser Fahrt nicht mehr im Protokoll');
            this.n++; this.lines++;
            if (typeof this.onChange === 'function') this.onChange(this.st);
        } catch (e) { this.log.warn('acc: ' + (e && e.message)); }
    }
    /** neue Fahrt: wieder MAX_LOG Zeilen */
    newDrive() { this.lines = 0; }
    /** gedeutet: null oder { mode, active, speed, bars, target } (decode) */
    state() { return this.st; }
}

module.exports = { Acc, IF, FIELD, compact, decode, describe, speedOf, barsOf, swapSpeed, SHORT, LINE, MAX_LOG };
