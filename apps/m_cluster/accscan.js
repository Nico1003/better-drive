'use strict';
/**
 * M Kombi – Suche nach den Signalen des Abstandstempomaten (seit 1.8.4, schärfer seit 1.8.5; nur zum Herausfinden).
 *
 * Für eine Anzeige des Abstandstempomaten (Wunschtempo, Abstandsstufe, Fahrzeug davor, an/unterbrochen) fehlen die
 * Namen von BMWs Schnittstellen und Feldern: sie stehen nirgends öffentlich, nur im Katalog des Head Units
 * (/etc/oap/someip/someip-interfaces.json, daraus erzeugt der Installer die Schnittstellen einer App). Diese Suche liest
 * ihn einmal kurz nach dem Start und schreibt Zeilen "acc-suche: ..." ins Protokoll (Settings > QR log). Abonniert wird
 * nichts: das geht erst, wenn die Namen in app.json stehen.
 *
 * Aus dem Auto bekannt (1.8.4): der Katalog hat 4,7 MB mit den obersten Schlüsseln datatypes, instanceIDs, interfaces,
 * version; die 40 Zeilen von 1.8.4 waren voller Fehltreffer (ACCESS, ACCEPTED, Longitudinal). Seit 1.8.5 darum:
 *   1. eine Zeile mit Größe und Anzahl Schnittstellen / Datentypen,
 *   2. alle Namensräume der Schnittstellen mit Anzahl (de.bmw.dass 12, ...): zeigt, wo die Assistenz liegt,
 *   3. jede Schnittstelle eines Namensraums der Assistenz (dass, adas, fas, …assist…) mit ihren Feldern,
 *   4. andere Schnittstellen, deren Name oder Felder passen (nur strenge Wörter, "ACC" nur als eigenes Wort),
 *   5. passende Datentypen mit ihren Werten (etwa die Zustände des Tempomaten),
 *   6. ein Stück Rohtext der ersten Schnittstelle der Assistenz, damit man das Format sieht.
 * Eine Schnittstelle ist ein Schlüssel oder ein "name" der Form de.bmw.… / com.…; darunter zählen Schlüssel und
 * "name"-Werte als Bestandteile (ohne Wörter des Formats wie fields, outputs, dataRef; ohne den eigenen Kurznamen).
 *
 *   scan(text)          -> [Zeilen] (ohne "acc-suche: "), die breite Suche (1.8.5)
 *   detail(text)        -> [Zeilen], Rohtext der gefundenen Schnittstellen und ihrer Datentypen (seit 1.8.6)
 *   values(text|ctx)    -> [Zeilen], kurz (seit 1.9.0): je Datentyp, auf den FASuS und GapVehicleAhead verweisen
 *                       (zwei Stufen), seine Teile bzw. die Werte der Aufzählung (etwa die von displayGapInformation)
 *   tyres(text|ctx)     -> [Zeilen], Suche nach Solldruck und Zustand der Reifen (seit 1.9.0, seit 1.9.1 das Wichtigste
 *                       zuerst): Felder mit Reifen-Typ samt Schnittstelle und Instanz, die Reifen-Typen kurz, die Felder
 *                       von de.bmw.infotainment.vehicle.TPMS und anderer Reifen-Schnittstellen, zuletzt Rohtext
 *   ahead(text|ctx)     -> [Zeilen], Fahrzeug davor (seit 1.9.7): die Werte von displayGapInformation, die Felder von
 *                       de.bmw.dass.GapVehicleAhead mit Typ, Zugriff und Werten, und welche Felder BMWs Symbole fürs
 *                       Fahrzeug davor tragen (LDMIconId ACC_WITH_TARGET_OBJECT, HUD, SichtAbsicht Acc)
 *   searchOnce(log, opts, done)  'search', aber nur einmal je Katalog und Fassung dieser Suche (seit 1.9.5): das
 *                       Ergebnis liegt in opts.store (Datenordner), passt es, kommen seine Zeilen ohne Lesen ins
 *                       Protokoll; done(Zeilen) für die Wiederholung (main.js); gesucht wird nur, wenn opts.ready()
 *                       (im Stand), sonst alle READY_MS wieder gefragt
 *   run(log, opts)      liest die Datei (opts.file, Standard CATALOG, MK_SOMEIP_CATALOG; opts.readFile für Tests) und schreibt
 *                       detail() ins Protokoll (opts.mode 'scan': die breite Suche; 'tyres': die Reifen, Zeilen
 *                       "reifen-suche: ..."; 'search': einmal gelesen searchLines(), seit 1.9.7 ahead() als "vorne-suche: ..." und
 *                       eine Zeile zum Solldruck; bis 1.9.6 values() als "acc-werte: ..." und tyres()); wirft nie
 *
 * Node 8: kein ?., ??, Objekt-Spread.
 */
const fs = require('fs');
const crypto = require('crypto');

const CATALOG = process.env.MK_SOMEIP_CATALOG || '/etc/oap/someip/someip-interfaces.json';
const IFACE = /^(de|com)\.[a-z][\w]*(\.[\w]+)+$/;
// gesucht (Groß/klein egal), nur Wörter, die kaum anderes bedeuten
const WORDS = /cruise|tempomat|abstandsreg|speedcontrol|speed_control|setspeed|set_speed|sollgeschw|targetspeed|speedtarget|speed_?desired|desired_?speed|wunschgeschw|distancecontrol|distance_control|distancelevel|followdistance|headway|gapvehicle|vehicleahead|frontvehicle|leadvehicle|aktivgeschw|longitudinalcontrol|longitudinalguid|laengsfuehr|laengsdyn|speedlimiter|stopandgo|stop_and_go/i;
// Abkürzungen nur als eigenes Wort (ACC_STATE, statusAcc, accActive), nicht in ACCESS, ACCEPTED, Acceleration, access
const ABBR = /(^|[^A-Z])(ACC|DCC|FGR|LDM)($|[^A-Za-z]|[A-Z][a-z])|(^|[^A-Za-z])(Acc|Dcc|Fgr|Ldm|acc|dcc|fgr|ldm)(?=[A-Z0-9_]|$)|[a-z0-9](Acc|Dcc|Fgr|Ldm)(?=[A-Z0-9_]|$)/;
// Namensräume der Fahrerassistenz
const ASSIST = /\.(dass|adas|fas|fla|driverassist\w*|drivingassist\w*|assist\w*|driverassistance)(\.|$)/i;
// Wörter des Formats, die im Pfad nichts sagen
const FORMAT = /^(fields?|members?|elements?|attributes?|events?|broadcasts?|methods?|types?|structs?|enums?|enumerators?|items?|properties|params|parameters|in|out|inputs?|outputs?|args|arguments|type|datatype|dataType|dataRef|name|id|value|values|getter|setter|notifier|flags|description|comment|version|major|minor|instances?|eventgroups?|serviceId|instanceId|methodId|eventId|fieldId|selective|reliable|cRC|crc|counter|dataID|length|eventDataQualifier|bitWidth|defaultValue|enumWidth|[0-9]+)$/;
const MAX_LINES = 120, LINE = 250, MAX_DEPTH = 9, FIELDS = 30, NS_LINES = 10;

const hit = (s) => WORDS.test(s) || ABBR.test(s);
const short = (n) => n.slice(n.lastIndexOf('.') + 1);

// alle Schnittstellen (bzw. Datentypen) unter node: Name -> { node, parts: {Pfad: true} }
function collect(root) {
    const found = {};
    const add = (iface, node) => found[iface] || (found[iface] = { node: node, parts: {} });
    function walk(node, iface, path, depth) {
        if (depth > MAX_DEPTH + (iface ? 0 : 4) || node === null || typeof node !== 'object') return;
        if (Array.isArray(node)) {
            // Listen von Namen (etwa die Werte eines Enums) zählen als Teile
            node.forEach((x) => { if (typeof x === 'string' && iface && !FORMAT.test(x)) found[iface].parts[path.concat(x).join('.')] = true; else walk(x, iface, path, depth + 1); });
            return;
        }
        let here = iface, p = path;
        const part = (n) => {
            if (!here || FORMAT.test(n) || (!p.length && n === short(here))) return p;
            const q = p.concat(n); found[here].parts[q.join('.')] = true; return q;
        };
        if (typeof node.name === 'string') {
            if (IFACE.test(node.name)) { here = node.name; p = []; add(here, node); }
            else p = part(node.name);
        }
        Object.keys(node).forEach((k) => {
            const v = node[k];
            if (IFACE.test(k)) { add(k, v); walk(v, k, [], 0); return; }
            if (!here) { walk(v, null, [], depth + 1); return; }
            walk(v, here, part(k), depth + 1);
        });
    }
    walk(root, null, [], 0);
    return found;
}

// eine lange Aufzählung in Zeilen bis LINE Zeichen, Folgezeilen eingerückt
function wrap(head, items, out) {
    let s = head + (items.length ? items.join(', ') : '(keine)');
    while (s.length > LINE) {
        const cut = s.lastIndexOf(', ', LINE);
        if (cut < 40) break;
        out.push(s.slice(0, cut));
        s = '  … ' + s.slice(cut + 2);
    }
    out.push(s.length > LINE ? s.slice(0, LINE - 1) + '…' : s);
}
// Felder einer Schnittstelle: erste Ebene, dazu tiefere Teile, deren letzter Name passt
function fields(f, onlyHits) {
    const out = [], seen = {};
    Object.keys(f.parts).forEach((p) => {
        const c = p.split('.'), first = c[0];
        if (!onlyHits && c.length === 1 && !seen[first]) { seen[first] = true; out.push(first); }
        if (c.length > 1 && c.length <= 3 && hit(c[c.length - 1]) && !seen[p]) { seen[p] = true; out.push(p); }
        if (onlyHits && c.length === 1 && hit(first) && !seen[first]) { seen[first] = true; out.push(first); }
    });
    return out.length > FIELDS ? out.slice(0, FIELDS).concat(['… ' + (out.length - FIELDS) + ' mehr']) : out;
}

function scan(text) {
    let db;
    try { db = JSON.parse(text); } catch (e) { return ['Katalog kein JSON: ' + (e && e.message)]; }
    const obj = db && typeof db === 'object' && !Array.isArray(db);
    const split = obj && (db.interfaces || db.datatypes);
    const ifs = collect(split ? db.interfaces || {} : db), types = split ? collect(db.datatypes || {}) : {};
    const names = Object.keys(ifs).sort(), tnames = Object.keys(types).sort();
    const top = db && typeof db === 'object' ? (Array.isArray(db) ? ['[' + db.length + ']'] : Object.keys(db).slice(0, 6)) : [];
    const lines = ['Katalog: ' + Math.round(text.length / 1024) + ' kB, ' + names.length + ' Schnittstellen, ' + tnames.length + ' Datentypen, oben: ' + top.join(', ')];
    // Namensräume
    const ns = {};
    names.forEach((n) => { const k = n.slice(0, n.lastIndexOf('.')); ns[k] = (ns[k] || 0) + 1; });
    const nsl = [];
    wrap('Namensräume: ', Object.keys(ns).sort().map((k) => k + ' ' + ns[k]), nsl);
    if (nsl.length > NS_LINES) { const n = nsl.length - NS_LINES + 1; nsl.length = NS_LINES - 1; nsl.push('  … ' + n + ' Zeilen Namensräume mehr'); }
    nsl.forEach((l) => lines.push(l));
    let hits = 0;
    // Assistenz: alle Schnittstellen mit ihren Feldern
    const assist = names.filter((n) => ASSIST.test(n.slice(0, n.lastIndexOf('.'))));
    assist.forEach((n) => { hits++; wrap('Assistenz ' + n + ': ', fields(ifs[n], false), lines); });
    // andere passende Schnittstellen
    names.forEach((n) => {
        if (assist.indexOf(n) >= 0) return;
        const own = hit(short(n)), fl = fields(ifs[n], !own);
        if (!own && !fl.length) return;
        hits++;
        wrap(n + ': ', fl, lines);
    });
    // passende Datentypen mit ihren Werten / Teilen (erste Ebene)
    tnames.filter((n) => hit(short(n))).forEach((n) => { hits++; wrap('Typ ' + n + ': ', fields(types[n], false), lines); });
    // Format: Rohtext der ersten Schnittstelle der Assistenz (oder des ersten Treffers)
    const sample = assist[0] || names.filter((n) => hit(short(n)))[0];
    if (sample) {
        let raw = '';
        try { raw = JSON.stringify(ifs[sample].node); } catch (e) { raw = String(e); }
        raw = (raw || '').slice(0, 2 * LINE - 40);
        lines.push('Format ' + sample + ': ' + raw.slice(0, LINE - 20));
        if (raw.length > LINE - 20) lines.push('  … ' + raw.slice(LINE - 20));
    }
    if (!hits) lines.push('nichts gefunden');
    if (lines.length > MAX_LINES) { const n = lines.length - MAX_LINES + 1; lines.length = MAX_LINES - 1; lines.push('… ' + n + ' Zeilen mehr'); }
    return lines;
}

/* ---------- Einzelheiten (seit 1.8.6) ----------
 * Die Suche von 1.8.5 fand im Auto die Schnittstelle des Tempomaten im Kombi (de.bmw.infotainment.fasus.FASuS) und den
 * Abstand zum Vordermann (de.bmw.dass.GapVehicleAhead). Für die Anzeige fehlen noch die Werte der Aufzählungen (etwa
 * displayXCC, displayGapChoice) und das Format: detail() schreibt den Rohtext dieser Schnittstellen, ihren Eintrag in
 * instanceIDs und die Datentypen, auf die sie verweisen (zwei Stufen: Hülle, dann deren Teile), je gekürzt. */
const DETAIL = ['de.bmw.infotainment.fasus.FASuS', 'de.bmw.dass.GapVehicleAhead'];
const RAW_LINES = 6, TYPE_LINES = 3, MAX_TYPES = 30, DETAIL_LINES = 110;
function rawLines(head, node, n, out) {
    let raw = '';
    try { raw = JSON.stringify(node); } catch (e) { raw = String(e); }
    raw = raw || 'null';
    // je Zeile höchstens LINE Zeichen samt Kopf
    let at = 0;
    for (let i = 0; i < n && at < raw.length; i++) {
        const h = i ? '  … ' : head, w = Math.max(40, LINE - h.length);
        out.push(h + raw.slice(at, at + w));
        at += w;
    }
    if (at < raw.length) out.push('  … (' + (raw.length - at) + ' Zeichen mehr)');
}
// Katalog lesen und für describe() vorbereiten; ein Text bei Fehler
function context(text) {
    let db;
    try { db = JSON.parse(text); } catch (e) { return 'Katalog kein JSON: ' + (e && e.message); }
    if (!db || typeof db !== 'object') return 'Katalog leer';
    const ifs = collect(db.interfaces || db), types = collect(db.datatypes || {}), tnames = Object.keys(types);
    const byShort = {};
    tnames.forEach((n) => { const k = short(n); (byShort[k] || (byShort[k] = [])).push(n); });
    // Verweise auf Datentypen im Rohtext: voller Name, Name mit Teil des Pfads, oder eindeutiger Kurzname (groß)
    const refs = (raw) => {
        const out = [], re = /"([A-Za-z_][\w.]*)"/g;
        let m;
        while ((m = re.exec(raw))) {
            const s = m[1];
            let hit = types[s] ? s : null;
            if (!hit && s.indexOf('.') > 0) hit = tnames.filter((n) => n.slice(-s.length - 1) === '.' + s)[0] || null;
            if (!hit && /^[A-Z]/.test(s) && byShort[s] && byShort[s].length === 1) hit = byShort[s][0];
            if (hit && out.indexOf(hit) < 0) out.push(hit);
        }
        return out;
    };
    return { db, ifs, types, tnames, refs, seen: {} };
}
// Rohtext einer Schnittstelle, ihr Eintrag in instanceIDs und die Datentypen, auf die sie verweist (zwei Stufen)
function describe(name, ctx, lines, rawN) {
    const db = ctx.db, ifs = ctx.ifs, types = ctx.types, refs = ctx.refs, seen = ctx.seen;
    {
        const f = ifs[name];
        if (!f) { lines.push(name + ': nicht im Katalog'); return; }
        rawLines('Roh ' + name + ': ', f.node, rawN || RAW_LINES, lines);
        const ids = db.instanceIDs;
        if (ids && typeof ids === 'object') {
            let inst = Array.isArray(ids) ? ids.filter((x) => JSON.stringify(x).indexOf(name) >= 0) : ids[name];
            if (inst === undefined) { const k = Object.keys(ids).filter((x) => x.indexOf(short(name)) >= 0); inst = k.length ? k.map((x) => [x, ids[x]]) : 'kein Eintrag'; }
            rawLines('Instanzen ' + name + ': ', inst, 1, lines);
        }
        // Datentypen: erst die, auf die die Schnittstelle verweist, dann deren Teile
        let level = refs(JSON.stringify(f.node));
        for (let d = 0; d < 2 && level.length; d++) {
            const next = [];
            level.forEach((t) => {
                if (seen[t] || Object.keys(seen).length >= MAX_TYPES) return;
                seen[t] = true;
                const raw = JSON.stringify(types[t].node);
                rawLines('Typ ' + t + ': ', types[t].node, TYPE_LINES, lines);
                refs(raw).forEach((r) => { if (!seen[r] && next.indexOf(r) < 0) next.push(r); });
            });
            level = next;
        }
    }
}
function detail(text) {
    const ctx = context(text);
    if (typeof ctx === 'string') return [ctx];
    const lines = ['Einzelheiten: ' + Object.keys(ctx.ifs).length + ' Schnittstellen, ' + ctx.tnames.length + ' Datentypen'];
    DETAIL.forEach((name) => describe(name, ctx, lines));
    if (lines.length > DETAIL_LINES) { const n = lines.length - DETAIL_LINES + 1; lines.length = DETAIL_LINES - 1; lines.push('… ' + n + ' Zeilen mehr'); }
    return lines;
}

/* ---------- Reifen (seit 1.9.0) ----------
 * BMW zeigt im Fahrzeugstatus je Rad Ist- und Solldruck. Die App liest bisher nur TPMS.statusTyrePressure (die vier
 * Istwerte, im Auto 2,1/2,1/2,2/2,2 bar). Das QR-Log 1.9.0 (8.12.2026) zeigte den Solldruck im Katalog als Datentyp
 * VehicleTypes.TyreParkSupervisionWrapper (relRecommendedColdInflationPressureFrontAxle/RearAxle, UInt8, 255 = keiner),
 * aber nur das Ende der Suche: nicht, in welcher Schnittstelle und welchem Feld er steht. Seit 1.9.1 darum das Wichtigste
 * zuerst und kurz:
 *   1. je Schnittstelle die Felder, deren Datentyp nach Reifen klingt (oder deren Name), mit Typ und Instanz,
 *   2. die Datentypen, die nach Reifen klingen, mit ihren Teilen (Name:Typ) bzw. Werten,
 *   3. die Felder von TPMS und andere Schnittstellen, die nach Reifen klingen,
 *   4. zuletzt ein kurzes Stück Rohtext von TPMS. */
const TYRE_IF = 'de.bmw.infotainment.vehicle.TPMS';
const TYRE = /tyre|tire|reifen|rdc|tpms|inflation|solldruck|targetpressure|pressuretarget|nominalpressure|pressurenominal|setpressure|pressureset/i;
const TYRE_RAW = 3, TYRE_LINES = 40, CARRIERS = 14;
// Teile mit Datentyp unter node: [[Name, Typ]] (Objekte mit name und dataRef/dataType/type als Text)
function typed(node) {
    const out = [];
    (function walk(x, d) {
        if (!x || typeof x !== 'object' || d > MAX_DEPTH) return;
        if (Array.isArray(x)) { x.forEach((y) => walk(y, d + 1)); return; }
        const t = x.dataRef || x.dataType || x.type;
        if (typeof x.name === 'string' && typeof t === 'string') out.push([x.name, t]);
        Object.keys(x).forEach((k) => walk(x[k], d + 1));
    })(node, 0);
    return out;
}
function tyres(text) {
    const ctx = typeof text === 'string' ? context(text) : text;
    if (typeof ctx === 'string') return [ctx];
    const ifs = ctx.ifs, names = Object.keys(ifs).sort(), types = ctx.types, ids = ctx.db.instanceIDs;
    const lines = ['Reifen: ' + names.length + ' Schnittstellen, ' + ctx.tnames.length + ' Datentypen'];
    const resolve = (t) => (types[t] ? t : ctx.refs(JSON.stringify(t))[0] || null);
    const tyreTypes = ctx.tnames.filter((n) => TYRE.test(short(n))).sort();
    const isTyre = {};
    tyreTypes.forEach((n) => { isTyre[n] = true; });
    const inst = (n) => {
        const v = ids && typeof ids === 'object' && !Array.isArray(ids) ? ids[n] : undefined;
        return v === undefined ? '' : ' (Instanz ' + JSON.stringify(v) + ')';
    };
    // 1. wer trägt die Reifen-Typen: Schnittstelle.Feld: Typ (Instanz)
    const carriers = [], done = {};
    names.forEach((n) => typed(ifs[n].node).forEach((ft) => {
        const rt = resolve(ft[1]), key = n + '.' + ft[0];
        if (done[key] || !((rt && isTyre[rt]) || TYRE.test(ft[0]))) return;
        done[key] = true;
        carriers.push(key + ': ' + short(rt || ft[1]) + inst(n));
    }));
    carriers.slice(0, CARRIERS).forEach((l) => lines.push(l.length > LINE ? l.slice(0, LINE - 1) + '…' : l));
    if (carriers.length > CARRIERS) lines.push('… ' + (carriers.length - CARRIERS) + ' Felder mehr');
    if (!carriers.length) lines.push('kein Feld mit Reifen-Typ');
    // 2. die Reifen-Typen kurz: Teile mit Typ, sonst die Werte
    tyreTypes.forEach((n) => {
        ctx.seen[n] = true;
        const parts = typed(types[n].node).map((ft) => ft[0] + ':' + short(ft[1]));
        wrap('Typ ' + short(n) + ': ', parts.length ? parts : fields(types[n], false), lines);
    });
    // 3. Felder von TPMS, andere Schnittstellen: Name passt (alle Felder) oder Felder passen (nur die)
    if (ifs[TYRE_IF]) wrap('Felder ' + TYRE_IF + ': ', fields(ifs[TYRE_IF], false), lines);
    else lines.push(TYRE_IF + ': nicht im Katalog');
    names.forEach((n) => {
        if (n === TYRE_IF) return;
        const own = TYRE.test(short(n));
        const fl = own ? fields(ifs[n], false) : Object.keys(ifs[n].parts).filter((p) => p.split('.').length <= 2 && TYRE.test(p)).slice(0, FIELDS);
        if (!own && !fl.length) return;
        wrap(n + ': ', fl, lines);
    });
    // 4. Rohtext von TPMS (Format), kurz
    if (ifs[TYRE_IF]) describe(TYRE_IF, ctx, lines, TYRE_RAW);
    if (lines.length > TYRE_LINES) { const n = lines.length - TYRE_LINES + 1; lines.length = TYRE_LINES - 1; lines.push('… ' + n + ' Zeilen mehr'); }
    return lines;
}

/* ---------- Werte des Tempomaten, kurz (seit 1.9.0) ----------
 * Die Einzelheiten von 1.8.6 (Rohtext, bis 110 Zeilen) standen nie im QR-Log: es nimmt nur das Ende des Protokolls
 * (128 kB, 8 Seiten), und 20 s nach dem Start war zu früh. Offen ist vor allem, welcher Wert von displayGapInformation
 * "Fahrzeug davor" meldet: values() schreibt je verwiesenem Datentyp nur seinen Kurznamen und seine Teile/Werte. */
const VALUE_LINES = 40;
function values(text) {
    const ctx = typeof text === 'string' ? context(text) : text;
    if (typeof ctx === 'string') return [ctx];
    const lines = [], seen = {};
    DETAIL.forEach((name) => {
        const f = ctx.ifs[name];
        if (!f) { lines.push(short(name) + ': nicht im Katalog'); return; }
        let level = ctx.refs(JSON.stringify(f.node));
        if (!level.length) wrap(short(name) + ': ', fields(f, false), lines);
        for (let d = 0; d < 2 && level.length; d++) {
            const next = [];
            level.forEach((t) => {
                if (seen[t]) return;
                seen[t] = true;
                wrap(short(t) + ': ', fields(ctx.types[t], false), lines);
                ctx.refs(JSON.stringify(ctx.types[t].node)).forEach((r) => { if (!seen[r] && next.indexOf(r) < 0) next.push(r); });
            });
            level = next;
        }
    });
    if (lines.length > VALUE_LINES) { const n = lines.length - VALUE_LINES + 1; lines.length = VALUE_LINES - 1; lines.push('… ' + n + ' Zeilen mehr'); }
    return lines;
}

/* ---------- Fahrzeug davor (seit 1.9.7) ----------
 * BMW zeigt beim Abstandstempomaten ein Auto vor dem eigenen, sobald er jemanden erfasst hat. FASuS.displayGapInformation
 * stand in jedem Log auf KEINE_ANZEIGE_DER_AI; welche Werte es sonst hat, zeigte values() nie: im QR-Log 1.9.3 war die
 * Liste nach 40 Zeilen zu Ende ("… 264 Zeilen mehr", davor Parksensoren und Anhänger). ahead() schreibt nur, was dafür
 * zählt, das Wichtigste zuerst:
 *   1. die Werte von displayGapInformation,
 *   2. de.bmw.dass.GapVehicleAhead (QR-Log 1.8.5: GapVehicleDrivingAhead, DataFrontVehicle, DataFrontVehicleExtended)
 *      mit Typ und Zugriff je Feld, den Teilen jeder Hülle und den Werten ihrer Aufzählungen,
 *   3. welche Felder (Schnittstelle.Feld, bis drei Hüllen tief) BMWs Symbole fürs Fahrzeug davor tragen: LDMIconId
 *      (ACC_WITH_TARGET_OBJECT), AccSymHUD, DisplayDataServerTypes.ACC, SichtAbsichtTypes.Acc (followingState),
 *   4. die Teile dieser Typen. */
const AHEAD_IF = 'de.bmw.dass.GapVehicleAhead';
const AHEAD_TYPES = /^(LDMIconId|AccSymHUD|ACC|Acc)$/;
const AHEAD_LINES = 40, AHEAD_CARRIERS = 12, AHEAD_DEPTH = 3;
// Felder einer Schnittstelle: [[Name, Typ, Zugriff r/s/w]]; fields als Liste mit name oder als Objekt Name -> { dataRef }
function ifFields(node) {
    const out = [];
    const f = node && typeof node === 'object' ? node.fields || node.attributes : null;
    const one = (name, x) => {
        if (!x || typeof x !== 'object') return;
        const t = x.dataRef || x.dataType || x.type;
        if (typeof name === 'string' && typeof t === 'string') out.push([name, t, (x.getter ? 'r' : '') + (x.notifier ? 's' : '') + (x.setter ? 'w' : '')]);
    };
    if (Array.isArray(f)) f.forEach((x) => one(x && x.name, x));
    else if (f && typeof f === 'object') Object.keys(f).forEach((k) => one(k, f[k]));
    if (!out.length) typed(node).forEach((ft) => out.push([ft[0], ft[1], '']));
    return out;
}
function ahead(text) {
    const ctx = typeof text === 'string' ? context(text) : text;
    if (typeof ctx === 'string') return [ctx];
    const ifs = ctx.ifs, types = ctx.types, ids = ctx.db.instanceIDs, lines = [];
    // aufgelöste Namen gemerkt: ein kurzer Name mit Pfad sucht sonst jedes Mal unter allen Datentypen (Träger: alle Felder)
    const rmemo = Object.create(null);
    const resolve = (t) => {
        if (typeof t !== 'string') return null;
        if (rmemo[t] === undefined) rmemo[t] = types[t] ? t : ctx.refs(JSON.stringify(t))[0] || null;
        return rmemo[t];
    };
    const inst = (n) => { const v = ids && typeof ids === 'object' && !Array.isArray(ids) ? ids[n] : undefined; return v === undefined ? '' : ' (Instanz ' + JSON.stringify(v) + ')'; };
    const tmemo = {};
    const members = (t) => tmemo[t] || (tmemo[t] = typed(types[t].node).map((ft) => [ft[0], resolve(ft[1]), ft[1]]));
    const parts = (t) => { const m = members(t); return m.length ? m.map((x) => x[0] + ':' + short(x[1] || x[2])) : fields(types[t], false); };
    const enumOf = (t) => !!t && !!types[t] && !members(t).length;
    // 1. displayGapInformation
    const fas = ifs[DETAIL[0]];
    let gi = null;
    if (fas) ifFields(fas.node).forEach((f) => { const w = resolve(f[1]); if (w) members(w).forEach((m) => { if (m[0] === 'displayGapInformation' && !gi) gi = m[1] || m[2]; }); });
    if (gi && types[gi]) wrap('displayGapInformation ' + short(gi) + ': ', fields(types[gi], false), lines);
    else lines.push('displayGapInformation: ' + (fas ? 'Typ nicht gefunden' + (gi ? ' (' + gi + ')' : '') : 'FASuS nicht im Katalog'));
    // 2. GapVehicleAhead
    const gv = ifs[AHEAD_IF];
    if (!gv) lines.push('GapVehicleAhead: nicht im Katalog');
    else {
        const fl = ifFields(gv.node), done = {};
        wrap('GapVehicleAhead' + inst(AHEAD_IF) + ': ', fl.map((f) => f[0] + ':' + short(f[1]) + (f[2] ? ' ' + f[2] : '')), lines);
        fl.forEach((f) => {
            const w = resolve(f[1]);
            if (!w || done[w]) return;
            done[w] = true;
            wrap(short(w) + ': ', parts(w), lines);
            members(w).forEach((m) => {
                if (!enumOf(m[1]) || done[m[1]]) return;
                done[m[1]] = true;
                const vals = fields(types[m[1]], false);
                if (vals.length) wrap('  ' + m[0] + ': ', vals, lines);
            });
        });
    }
    // 3. Träger der Symbole: Schnittstelle.Feld, dessen Typ (bis AHEAD_DEPTH Hüllen tief) einen davon enthält
    const target = {};
    ctx.tnames.forEach((n) => { if (AHEAD_TYPES.test(short(n))) target[n] = true; });
    const memo = {};
    const reach = (t, d) => {
        if (!t || !types[t]) return null;
        if (target[t]) return t;
        if (d >= AHEAD_DEPTH) return null;
        if (memo[t] !== undefined) return memo[t];
        memo[t] = null;
        let r = null;
        members(t).some((m) => !!(r = reach(m[1], d + 1)));
        memo[t] = r;
        return r;
    };
    const carriers = [];
    Object.keys(ifs).sort().forEach((n) => ifFields(ifs[n].node).forEach((f) => {
        const r = reach(resolve(f[1]), 0);
        if (r) carriers.push('Träger ' + n + '.' + f[0] + (f[2] ? ' ' + f[2] : '') + ': ' + short(f[1]) + (short(f[1]) === short(r) ? '' : ' → ' + short(r)) + inst(n));
    }));
    carriers.slice(0, AHEAD_CARRIERS).forEach((l) => lines.push(l.length > LINE ? l.slice(0, LINE - 1) + '…' : l));
    if (carriers.length > AHEAD_CARRIERS) lines.push('… ' + (carriers.length - AHEAD_CARRIERS) + ' Träger mehr');
    if (!carriers.length) lines.push('Träger: keine (' + Object.keys(target).map(short).join(', ') + ')');
    // 4. die Symbol-Typen selbst
    Object.keys(target).sort().forEach((t) => wrap(short(t) + ': ', parts(t), lines));
    if (lines.length > AHEAD_LINES) { const k = lines.length - AHEAD_LINES + 1; lines.length = AHEAD_LINES - 1; lines.push('… ' + k + ' Zeilen mehr'); }
    return lines;
}
/** Solldruck (seit 1.9.6 abonniert als TPMS.statusTargetTyrePressure, Name erschlossen): welches Feld von TPMS ihn trägt */
function targetTyre(ctx) {
    const f = ctx.ifs[TYRE_IF];
    if (!f) return 'Solldruck: ' + TYRE_IF + ' nicht im Katalog';
    const hits = ifFields(f.node).filter((x) => /TargetTyrePressure/.test(short(x[1])));
    return 'Solldruck: ' + (hits.length ? hits.map((x) => 'TPMS.' + x[0] + ' ' + short(x[1]) + (x[2] ? ' ' + x[2] : '')).join(', ') : 'kein Feld von TPMS mit TargetTyrePressure');
}

/* ---------- Telefon (seit 1.9.7) ----------
 * Den Zustand eines Anrufs liest die App aus ConnectivityAggregator.aggregatedCallState (info.js). Wie er kodiert ist und
 * wo Name und Nummer des Anrufers stehen, ist noch offen: das QR-Log zeigt die Felder von ConnectivityAggregator mit
 * ihren Typen, deren Teile und Werte (Aufzählungen), dazu andere Schnittstellen der Telefonie mit Feldern, die nach
 * Anruf, Name oder Nummer klingen. */
const PHONE_IF = 'de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator';
const PHONE_NS = /\.(telephony|telephone|phone|calls?)(\.|$)/i;
const PHONE_FIELD = /call|caller|contact|name|number|phone|duration|line|party/i;
const PHONE_LINES = 30, PHONE_IFS = 8;
function phone(text) {
    const ctx = typeof text === 'string' ? context(text) : text;
    if (typeof ctx === 'string') return [ctx];
    const ifs = ctx.ifs, types = ctx.types, ids = ctx.db.instanceIDs, lines = [];
    const resolve = (t) => (typeof t !== 'string' ? null : types[t] ? t : ctx.refs(JSON.stringify(t))[0] || null);
    const inst = (n) => { const v = ids && typeof ids === 'object' && !Array.isArray(ids) ? ids[n] : undefined; return v === undefined ? '' : ' (Instanz ' + JSON.stringify(v) + ')'; };
    const members = (t) => typed(types[t].node).map((ft) => [ft[0], resolve(ft[1]), ft[1]]);
    const parts = (t) => { const m = members(t); return m.length ? m.map((x) => x[0] + ':' + short(x[1] || x[2])) : fields(types[t], false); };
    const done = {};
    // ein Typ mit seinen Teilen und, bei Aufzählungen, deren Werten (eine Hülle tief)
    const typeLines = (t, pre) => {
        if (!t || done[t]) return;
        done[t] = true;
        wrap(pre + short(t) + ': ', parts(t), lines);
        members(t).forEach((m) => {
            if (!m[1] || done[m[1]] || !types[m[1]]) return;
            done[m[1]] = true;
            if (!members(m[1]).length) { const vals = fields(types[m[1]], false); if (vals.length) wrap(pre + '  ' + m[0] + ': ', vals, lines); }
            else wrap(pre + '  ' + m[0] + ' ' + short(m[1]) + ': ', parts(m[1]), lines);
        });
    };
    const ca = ifs[PHONE_IF];
    if (!ca) lines.push('ConnectivityAggregator: nicht im Katalog');
    else {
        const fl = ifFields(ca.node);
        wrap('ConnectivityAggregator' + inst(PHONE_IF) + ': ', fl.map((f) => f[0] + ':' + short(f[1]) + (f[2] ? ' ' + f[2] : '')), lines);
        fl.filter((f) => f[0] === 'aggregatedCallState').concat(fl.filter((f) => f[0] !== 'aggregatedCallState' && PHONE_FIELD.test(f[0]))).forEach((f) => typeLines(resolve(f[1]), ''));
    }
    // andere Schnittstellen der Telefonie: nur Felder, die nach Anruf, Name oder Nummer klingen
    const more = Object.keys(ifs).filter((n) => n !== PHONE_IF && PHONE_NS.test(n)).sort();
    more.slice(0, PHONE_IFS).forEach((n) => {
        const fl = ifFields(ifs[n].node).filter((f) => PHONE_FIELD.test(f[0]));
        if (fl.length) wrap(n + inst(n) + ': ', fl.map((f) => f[0] + ':' + short(f[1]) + (f[2] ? ' ' + f[2] : '')), lines);
    });
    if (more.length > PHONE_IFS) lines.push('… ' + (more.length - PHONE_IFS) + ' Schnittstellen der Telefonie mehr');
    if (!more.length) lines.push('andere Schnittstellen der Telefonie: keine');
    if (lines.length > PHONE_LINES) { const k = lines.length - PHONE_LINES + 1; lines.length = PHONE_LINES - 1; lines.push('… ' + k + ' Zeilen mehr'); }
    return lines;
}

/** die Zeilen von 'search' (einmal gelesen): seit 1.9.7 Fahrzeug davor, das Feld des Solldrucks und das Telefon (bis
 * 1.9.6 die Werte des Tempomaten und die Reifensuche, beides beantwortet) */
function searchLines(text) {
    const ctx = context(text);
    if (typeof ctx === 'string') return ['reifen-suche: ' + ctx];
    return ahead(ctx).map((l) => 'vorne-suche: ' + l).concat(['reifen-suche: ' + targetTyre(ctx)], phone(ctx).map((l) => 'telefon-suche: ' + l));
}

/* ---------- einmal suchen, dann merken (seit 1.9.5) ----------
 * Bis 1.9.4 las die App den Katalog (4,7 MB JSON) 20 s nach dem Start und dann alle 30 min neu: am PC gut 0,2 s, im
 * Auto (etwa 20-mal langsamer) einige Sekunden, in denen die App steht (Zeiger, Anzeigen), auch während der Fahrt. Der
 * Katalog ändert sich nur mit einem Update des Head Units: jetzt wird er einmal gelesen, wenn das Auto steht, und das
 * Ergebnis bleibt im Datenordner, gültig, solange Größe und Zeit des Katalogs und diese Datei gleich sind. Fürs
 * QR-Log (nimmt nur das Ende des Protokolls) wiederholt main.js die gemerkten Zeilen. */
const PRINT = (() => { try { return crypto.createHash('md5').update(fs.readFileSync(__filename)).digest('hex').slice(0, 10); } catch (e) { return '?'; } })();
const READY_MS = 10000;
function searchOnce(log, opts, done) {
    const o = opts || {}, file = o.file || CATALOG, store = o.store, fin = done || (() => {});
    const read = o.readFile || fs.readFile, stat = o.stat || fs.stat, write = o.writeFile || fs.writeFile;
    const out = (lines) => { lines.forEach((l) => log.info(l)); fin(lines); };
    const later = () => { const t = setTimeout(() => searchOnce(log, opts, done), o.readyMs || READY_MS); if (t && t.unref) t.unref(); };
    try {
        stat(file, (e, st) => {
            try {
                if (e) { out(['reifen-suche: Katalog nicht lesbar (' + file + '): ' + (e.code || e.message)]); return; }
                const key = [PRINT, st.size, st.mtime ? new Date(st.mtime).getTime() : 0].join(':');
                let saved = null;
                if (store) { try { const j = JSON.parse(fs.readFileSync(store, 'utf8')); if (j && j.key === key && Array.isArray(j.lines)) saved = j.lines; } catch (x) { /* keins */ } }
                if (saved) { out(saved); return; }
                if (o.ready && !o.ready()) { later(); return; }
                const t0 = Date.now();
                read(file, 'utf8', (e2, text) => {
                    try {
                        if (e2) { out(['reifen-suche: Katalog nicht lesbar (' + file + '): ' + (e2.code || e2.message)]); return; }
                        const lines = searchLines(text);
                        lines.push('katalog: ' + (text.length / 1e6).toFixed(1) + ' MB in ' + (Date.now() - t0) + ' ms durchsucht (einmal, danach aus dem Datenordner)');
                        if (store) write(store, JSON.stringify({ key, lines }), () => {});
                        out(lines);
                    } catch (x) { log.warn('reifen-suche: ' + (x && x.stack || x)); }
                });
            } catch (x) { log.warn('reifen-suche: ' + (x && x.stack || x)); }
        });
    } catch (x) { log.warn('reifen-suche: ' + (x && x.stack || x)); }
}

function run(log, opts) {
    const file = (opts && opts.file) || CATALOG, read = (opts && opts.readFile) || fs.readFile;
    const mode = opts && opts.mode, tag = mode === 'tyres' || mode === 'search' ? 'reifen-suche: ' : 'acc-suche: ';
    try {
        read(file, 'utf8', (e, text) => {
            try {
                if (e) { log.info(tag + 'Katalog nicht lesbar (' + file + '): ' + (e.code || e.message)); return; }
                if (mode === 'search') { searchLines(text).forEach((l) => log.info(l)); return; }
                (mode === 'scan' ? scan(text) : mode === 'tyres' ? tyres(text) : detail(text)).forEach((l) => log.info(tag + l));
            } catch (x) { log.warn(tag + (x && x.stack || x)); }
        });
    } catch (e) { log.warn(tag + (e && e.stack || e)); }
}

module.exports = { scan, detail, values, tyres, ahead, phone, PHONE_IF, ifFields, run, searchOnce, searchLines, hit, CATALOG, DETAIL, TYRE_IF, TYRE, PRINT, READY_MS, SEARCH_MS: 30 * 60 * 1000 };
