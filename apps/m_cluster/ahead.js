'use strict';
/**
 * M Kombi – Fahrzeug davor (Protokoll seit 1.9.7, Anzeige seit 1.9.8).
 *
 * BMW zeigt beim Abstandstempomaten ein Auto vor dem eigenen, sobald er jemanden erfasst hat. Die Schnittstelle dafür ist
 * de.bmw.dass.GapVehicleAhead mit drei Feldern (Katalog im Auto, QR-Log 1.8.5; Namen auch bei Cockpit+ so):
 *   GapVehicleDrivingAhead    qualifierFunction…, statusMeasurement…, gap…, vehicleType…, lampStatusVehicleDrivingAhead
 *   DataFrontVehicle          frontVehicleObjectID, frontVehicleSpeedX/Y, frontVehicleGapX/Y,
 *                             qualifierEventDataFunctionFrontVehicle (EVENT_DATA_AVAILABLE, …_REDUCED, …_NOT_AVAILABLE),
 *                             qualifierExtendedFunctionFrontVehicle (NORMAL_OPERATION_MODE, SENSOR_BLOCKED, …)
 *   DataFrontVehicleExtended  frontVehicleExtendedObjectID, …ObjectType (CAR_WITH_OR_WITHOUT_TRAILER, TRUCK_BUS_VAN,
 *                             CYCLIST, …), …StatusMove (MOVING_OBJECT_MOVEMENT_DIRECTION_SAME_AS_EGOVEHICLE, …), …Width
 * So kam es im Auto (QR-Log 1.9.7, 16.12.2026, auch ohne Tempomat, jedes Feld etwa 16 mal je Sekunde):
 *   ohne Fahrzeug  mess KEIN_ELEMENT_GEMESSEN, gap 253, id und w 253, vx/vy/x/y 4093, typ ..._NICHT_VERFUEGBAR
 *   mit Fahrzeug   mess ELEMENT__GEMESSEN, gap 252 (mehr als 50 m) oder der Abstand, typ ZWEISPURIGES_FAHRZEUG /
 *                  TYP_UNBEKANNT; front x = 2 * gap, y und vy um 1500 (wohl die Null), vx um 1590; ext typ, w 15-16
 * Einheiten, aus den Werten geschlossen und nicht bestätigt: gap 0,2 m, x 0,1 m, vx 0,1 m/s über 1500. Dafür spricht: mit
 * ACC auf Stufe 3 hinter einem Auto mit vx 1590 (9 m/s) waren es 20-25 m, also rund 2 s. Ob x jenseits von 50 m weiterzählt,
 * ist noch ungesehen; bleibt es stehen, gilt "weiter als 50 m" (state).
 *
 *   new Ahead({ log, signals, acc, speed, clock }).start()   acc: das Acc-Objekt (state()) oder null; speed(): km/h
 *   ahead.state()   null = es kommen keine Werte, sonst { on, d, far }: Fahrzeug erfasst, Abstand m (null: unbekannt), far:
 *                   nur "weiter als d". Geht es kurz verloren, gilt es noch HOLD_MS (im Auto flackert die Messung)
 *   ahead.add(a)    der gedeutete Tempomat (acc.state()) mit car: Platz des Autos (placeOf) oder null = keins davor.
 *                   Ohne Werte der Schnittstelle entscheidet a.target (acc.js), das Auto steht dann am Ende des Teppichs
 *   ahead.onPlace   wird mit Tempomat höchstens alle PLACE_MS mit diesem Platz (oder null) gerufen: das Auto folgt flüssig
 *   placeOf(d, kmh) Abstand -> Platz auf dem Teppich, gemessen wie die Abstandsstufen in Sekunden: 1..4 = genau der
 *                   Abstand dieser Stufe (GAP_S), kleiner = näher (bis PLACE_MIN), über 4 = weiter weg, dort 5 minus Größe
 *                   (4,5 = halb so groß; bis PLACE_MAX)
 * Ins Protokoll kommen der erste Wert jedes Felds und mit Tempomat, wenn ein Fahrzeug kommt oder geht, sonst höchstens alle
 * SAMPLE_MS der Abstand ("vorne: 24,7 m, Platz 3,5 (gap 124, x 247) | ACC an, 3 Striche, Ziel ja, 35 km/h"), höchstens
 * MAX_LOG Zeilen je Fahrt (newDrive, seit 1.9.9; vorher je Start); dazu nach AVAIL_MS, ob die Schnittstelle da ist.
 *
 * Node 8: kein ?., ??, Objekt-Spread. Wirft nie.
 */
const IF = 'de.bmw.dass.GapVehicleAhead';
const INSTANCE = '1';
const FIELDS = { GapVehicleDrivingAhead: 'gap', DataFrontVehicle: 'front', DataFrontVehicleExtended: 'ext' };
const MAX_LOG = 40;         // so viele Zeilen je Fahrt (kurze; bis 1.9.7 80 lange: sie füllten das QR-Log)
const SAMPLE_MS = 15000;    // Abstand höchstens so oft (nur mit Tempomat)
const AVAIL_MS = 30000;     // danach einmal: ist die Schnittstelle da?
const LINE = 280;           // das QR-Log schneidet bei 300 ab, mit Uhrzeit davor
const FRESH_MS = 2000;      // ältere Werte gelten nicht mehr (sie kommen etwa 16 mal je Sekunde)
const HOLD_MS = 800;        // so lange gilt ein Fahrzeug noch, wenn die Messung abreißt
const PLACE_MS = 150;       // so oft höchstens der Platz fürs Bild (onPlace)
const GAP_MAX = 252;        // gap: 252 = weiter, als das Feld zählt; 253 und mehr = keins
const X_MAX = 4092;         // x: ab 4093 kein Wert
const GAP_M = 0.2, X_M = 0.1;
// Abstand der Stufen 1..4 in Sekunden, dazu GAP_0 m. Stufe 3 aus zwei QR-Logs, beide gleichmäßig hinter einem Auto: 16.12.2026
// im Mittel 21,5 m bei 9 m/s, 18.12.2026 60 m bei 110 km/h (30,5 m/s). Daraus 5 m + 1,8 s (seit 1.9.9; 1.9.8: 3 m + 2 s, bei
// 110 km/h stand das Auto dann knapp vor dem Ende des Teppichs, Platz 2,8). Die anderen Stufen im gleichen Verhältnis, geschätzt
const GAP_S = [0.9, 1.35, 1.8, 2.25], GAP_0 = 5, V_MIN = 2;
const PLACE_MIN = 0.5, PLACE_MAX = 4.55;
const NOISE = /^(cRC|crc|alive|aLIV|cHL|counter)/;
// kurze Namen (sonst der volle)
const SHORT = {
    qualifierFunctionVehicleDrivingAhead: 'q', statusMeasurementVehicleDrivingAhead: 'mess', gapVehicleDrivingAhead: 'gap',
    vehicleTypeVehicleDrivingAhead: 'typ', lampStatusVehicleDrivingAhead: 'lamp',
    frontVehicleObjectID: 'id', frontVehicleSpeedX: 'vx', frontVehicleSpeedY: 'vy', frontVehicleGapX: 'x', frontVehicleGapY: 'y',
    qualifierEventDataFunctionFrontVehicle: 'q', qualifierExtendedFunctionFrontVehicle: 'q2',
    frontVehicleExtendedObjectID: 'id', frontVehicleExtendedObjectType: 'typ', frontVehicleExtendedStatusMove: 'move',
    frontVehicleExtendedWidth: 'w',
};
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : null);
const de = (x) => x.toFixed(1).replace('.', ',');

/** der Wert ohne Prüfsumme und Zähler, mit kurzen Namen */
function brief(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const all = {};
    Object.keys(v).forEach((k) => { if (!NOISE.test(k)) all[SHORT[k] || k] = v[k]; });
    return all;
}
/** die letzten Werte beider Felder -> { on, d, far } (siehe oben); gap: GapVehicleDrivingAhead, front: DataFrontVehicle, je
 *  mit kurzen Namen (brief) oder null */
function measure(gap, front) {
    const g = gap ? num(gap.gap) : null, x = front ? num(front.x) : null, id = front ? num(front.id) : null;
    const gOk = g !== null && g >= 0 && g <= GAP_MAX, xOk = x !== null && x > 0 && x <= X_MAX && (id === null || id < 253);
    // die Messung sagt, ob eins da ist; ohne sie (oder als Zahl) die Werte selbst
    const on = gap && typeof gap.mess === 'string' ? /^ELEMENT/.test(gap.mess) : gap ? gOk : xOk;
    if (!on) return { on: false, d: null, far: false };
    // x ist feiner und zählt weiter; am Ende von gap nur, wenn es wirklich darüber liegt
    if (xOk && (g !== GAP_MAX || x * X_M > GAP_MAX * GAP_M + 0.2)) return { on: true, d: x * X_M, far: false };
    if (gOk) return { on: true, d: g * GAP_M, far: g === GAP_MAX };
    return { on: true, d: null, far: false };
}
/** Abstand (m) bei kmh -> Platz auf dem Teppich (siehe oben) */
function placeOf(d, kmh) {
    const v = Math.max(V_MIN, (num(kmh) || 0) / 3.6), D = GAP_S.map((s) => GAP_0 + s * v), n = D.length;
    if (d <= D[0]) return Math.max(PLACE_MIN, d / D[0]);
    for (let i = 1; i < n; i++) if (d <= D[i]) return i + (d - D[i - 1]) / (D[i] - D[i - 1]);
    return Math.min(PLACE_MAX, n + 1 - D[n - 1] / d);
}

class Ahead {
    constructor(o) {
        this.log = o.log; this.signals = o.signals; this.acc = o.acc || null; this.speed = o.speed || (() => 0); this.clock = o.clock || Date.now;
        this.started = false; this.sub = null; this.lines = 0;
        this.n = {}; this.v = {};       // je Feld: Anzahl Werte; letzter Wert { b, at }
        this.held = null;               // letztes erfasstes Fahrzeug { d, far, at }
        this.said = { on: null, at: 0 };
        this.onPlace = null; this.placeAt = 0;
    }
    start() {
        if (this.started || !this.signals || typeof this.signals.watch !== 'function') return;
        this.started = true;
        const h = {};
        Object.keys(FIELDS).forEach((f) => { h[f] = (v) => this.feed(f, v); });
        try {
            Promise.resolve(this.signals.watch(IF, INSTANCE, h, this.log)).then((s) => {
                this.sub = s;
                this.log.info('vorne: GapVehicleAhead ' + (s && s.error ? 'fehlt (' + s.error + ')' : 'abonniert'));
            }).catch((e) => this.log.info('vorne: GapVehicleAhead fehlt (' + (e && e.message) + ')'));
        } catch (e) { this.log.warn('vorne: ' + (e && e.message)); }
        const t = setTimeout(() => {
            const s = this.sub, c = Object.keys(FIELDS).map((f) => FIELDS[f] + ' ' + (this.n[f] || 0)).join(', ');
            this.log.info('vorne: nach ' + AVAIL_MS / 1000 + ' s ' + (!s ? 'kein Abo' : s.error ? 'Fehler' : s.available ? 'GapVehicleAhead da' : 'GapVehicleAhead nicht da') + ', Werte ' + c);
        }, AVAIL_MS);
        if (t && t.unref) t.unref();
    }
    feed(field, v) {
        try {
            const now = this.clock(), b = brief(v), first = !this.n[field];
            this.n[field] = (this.n[field] || 0) + 1;
            this.v[field] = { b: b && typeof b === 'object' && !Array.isArray(b) ? b : null, at: now };
            if (first) this._say('erstes ' + FIELDS[field] + ' ' + JSON.stringify(b));
            if (field !== 'GapVehicleDrivingAhead') return;
            this._note(now);
            if (this.onPlace && now - this.placeAt >= PLACE_MS) {
                const a = this.add(this.acc ? this.acc.state() : null);
                if (a && a.mode === 'acc') { this.placeAt = now; this.onPlace(a.car); }
            }
        } catch (e) { this.log.warn('vorne: ' + (e && e.message)); }
    }
    /** neue Fahrt (main.js, wenn das Auto fahrbereit wird): wieder MAX_LOG Zeilen; die ersten Werte stehen schon da */
    newDrive() { this.lines = 0; this.said = { on: null, at: 0 }; }
    _last(field, now) { const x = this.v[field]; return x && x.b && now - x.at <= FRESH_MS ? x.b : null; }
    state() {
        const now = this.clock(), g = this._last('GapVehicleDrivingAhead', now), f = this._last('DataFrontVehicle', now);
        if (!g && !f) { this.held = null; return null; }
        const m = measure(g, f);
        if (m.on) { this.held = { d: m.d, far: m.far, at: now }; return m; }
        if (this.held && now - this.held.at <= HOLD_MS) return { on: true, d: this.held.d, far: this.held.far };
        this.held = null;
        return m;
    }
    add(a) {
        if (!a || a.mode !== 'acc') return a;
        let car = null;
        try {
            const s = this.state(), end = a.bars || GAP_S.length;
            if (s ? s.on : a.target) car = s && s.d !== null ? placeOf(s.d, this.speed()) : end;
            if (car !== null && s && s.far) car = Math.max(car, end);
        } catch (e) { car = null; }
        return Object.assign({}, a, { car });
    }
    /** mit Tempomat: kommt oder geht ein Fahrzeug, sonst ab und zu der Abstand */
    _note(now) {
        const a = this.acc ? this.acc.state() : null;
        if (!a || a.mode !== 'acc') { this.said.on = null; return; }
        if (this.lines >= MAX_LOG) return;
        const s = this.state(), on = !!(s && s.on);
        if (on === this.said.on && !(on && now - this.said.at >= SAMPLE_MS)) return;
        this.said = { on, at: now };
        const g = this._last('GapVehicleDrivingAhead', now) || {}, f = this._last('DataFrontVehicle', now) || {}, kmh = num(this.speed()) || 0;
        this._say((!on ? 'kein Fahrzeug' : s.d === null ? 'Fahrzeug ohne Abstand' : (s.far ? 'über ' : '') + de(s.d) + ' m, Platz ' + de(this.add(a).car)) +
            ' (gap ' + g.gap + ', x ' + f.x + ') | ACC ' + (a.active ? 'an' : 'grau') + ', ' + a.bars + ' Striche, Ziel ' + (a.target ? 'ja' : 'nein') + ', ' + Math.round(kmh) + ' km/h');
    }
    _say(s) {
        if (this.lines >= MAX_LOG) return;
        this.lines++;
        s = 'vorne: ' + s;
        this.log.info(s.length > LINE ? s.slice(0, LINE - 1) + '…' : s);
    }
}

module.exports = { Ahead, IF, FIELDS, brief, measure, placeOf, GAP_S, GAP_0, PLACE_MIN, PLACE_MAX, MAX_LOG, SAMPLE_MS, AVAIL_MS, HOLD_MS, FRESH_MS };
