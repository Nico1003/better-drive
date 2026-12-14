'use strict';
/**
 * M Kombi – Fahrzeug davor, nur fürs Protokoll (seit 1.9.7).
 *
 * BMW zeigt beim Abstandstempomaten ein Auto vor dem eigenen, sobald er jemanden erfasst hat. Unser Signal dafür,
 * FASuS.displayGapInformation (acc.js), stand in jedem Log auf KEINE_ANZEIGE_DER_AI, auch hinter anderen Autos: welcher
 * Wert "Fahrzeug davor" heißt, ist offen. Der Katalog im Auto (QR-Log 1.8.5, 7.12.2026) hat dazu die Schnittstelle
 * de.bmw.dass.GapVehicleAhead mit drei Feldern (Namen auch bei Cockpit+ so):
 *   GapVehicleDrivingAhead    qualifierFunction…, statusMeasurement…, gap…, vehicleType…, lampStatusVehicleDrivingAhead
 *   DataFrontVehicle          frontVehicleObjectID, frontVehicleSpeedX/Y, frontVehicleGapX/Y,
 *                             qualifierEventDataFunctionFrontVehicle (EVENT_DATA_AVAILABLE, …_REDUCED, …_NOT_AVAILABLE),
 *                             qualifierExtendedFunctionFrontVehicle (NORMAL_OPERATION_MODE, SENSOR_BLOCKED, …)
 *   DataFrontVehicleExtended  frontVehicleExtendedObjectID, …ObjectType (CAR_WITH_OR_WITHOUT_TRAILER, TRUCK_BUS_VAN,
 *                             CYCLIST, …), …StatusMove (MOVING_OBJECT_MOVEMENT_DIRECTION_SAME_AS_EGOVEHICLE, …), …Width
 * Ahead abonniert sie (optional, in app.json) und schreibt kurz ins Protokoll, damit das nächste QR-Log zeigt, wie
 * sie sich bei einem Fahrzeug davor verhalten; die Anzeige ändert sich damit noch nicht:
 *   - den ersten Wert jedes Felds,
 *   - jede Änderung der Zustände (Aufzählungen: Messung, Art, Qualität, Bewegung; nicht die ID des Objekts),
 *   - bei eingeschaltetem Tempomaten höchstens alle SAMPLE_MS die Zahlen (Abstand, Geschwindigkeit), wenn sie sich
 *     geändert haben,
 * je mit dem Stand des Tempomaten dahinter ("| ACC an, ai KEINE_ANZEIGE_DER_AI"); höchstens MAX_LOG Zeilen je Start,
 * dazu nach AVAIL_MS einmal, ob die Schnittstelle da ist und wie viele Werte kamen.
 *
 *   new Ahead({ log, signals, acc, clock }).start()     acc: das Acc-Objekt (state(), v) oder null
 *
 * Node 8: kein ?., ??, Objekt-Spread. Wirft nie.
 */
const IF = 'de.bmw.dass.GapVehicleAhead';
const INSTANCE = '1';
const FIELDS = { GapVehicleDrivingAhead: 'gap', DataFrontVehicle: 'front', DataFrontVehicleExtended: 'ext' };
const MAX_LOG = 80;         // so viele Zeilen je Start
const SAMPLE_MS = 5000;     // Zahlen höchstens so oft (nur mit Tempomat)
const AVAIL_MS = 30000;     // danach einmal: ist die Schnittstelle da?
const LINE = 280;           // das QR-Log schneidet bei 300 ab, mit Uhrzeit davor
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
// Zustände, auch wenn sie als Zahl kommen (Aufzählung); die ID zählt nicht als Zustand
const STATE = /^(q|q2|mess|typ|lamp|move)$/;

/** der Wert ohne Prüfsumme und Zähler, mit kurzen Namen: { all: {…}, state: Text der Zustände, nums: Text der Zahlen } */
function brief(v) {
    const all = {}, st = {}, nm = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { all: v, state: JSON.stringify(v), nums: '' };
    Object.keys(v).forEach((k) => {
        if (NOISE.test(k)) return;
        const s = SHORT[k] || k, x = v[k];
        all[s] = x;
        if (s !== 'id' && (STATE.test(s) || typeof x === 'string' || typeof x === 'boolean')) st[s] = x;
        else if (s !== 'id') nm[s] = x;
    });
    return { all, state: JSON.stringify(st), nums: JSON.stringify(nm) };
}

class Ahead {
    constructor(o) {
        this.log = o.log; this.signals = o.signals; this.acc = o.acc || null; this.clock = o.clock || Date.now;
        this.started = false; this.sub = null; this.lines = 0;
        this.n = {}; this.last = {};    // je Feld: Anzahl Werte; zuletzt geschrieben { state, nums, at }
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
    /** Stand des Tempomaten für die Zeile */
    _acc() {
        try {
            const a = this.acc, st = a && typeof a.state === 'function' ? a.state() : null, v = a && a.v;
            const ai = v && typeof v === 'object' ? v.displayGapInformation : undefined;
            return (st ? (st.mode === 'acc' ? 'ACC ' + (st.active ? 'an' : 'grau') : st.mode) : 'ACC aus') + (ai !== undefined ? ', ai ' + ai : '');
        } catch (e) { return '?'; }
    }
    _accOn() { try { const st = this.acc && this.acc.state(); return !!(st && st.mode === 'acc'); } catch (e) { return false; } }
    feed(field, v) {
        try {
            this.n[field] = (this.n[field] || 0) + 1;
            if (this.lines >= MAX_LOG) return;
            const b = brief(v), last = this.last[field], now = this.clock();
            let why = '';
            if (!last) why = 'erstes ';
            else if (b.state !== last.state) why = '';
            else if (this._accOn() && b.nums !== last.nums && now - last.at >= SAMPLE_MS) why = '';
            else return;
            this.last[field] = { state: b.state, nums: b.nums, at: now };
            this.lines++;
            let s = 'vorne: ' + why + FIELDS[field] + ' ' + JSON.stringify(b.all) + ' | ' + this._acc();
            if (s.length > LINE) s = s.slice(0, LINE - 1) + '…';
            this.log.info(s);
        } catch (e) { this.log.warn('vorne: ' + (e && e.message)); }
    }
}

module.exports = { Ahead, IF, FIELDS, brief, MAX_LOG, SAMPLE_MS, AVAIL_MS };
