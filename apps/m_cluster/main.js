'use strict';
/**
 * M Kombi – Tacho und Drehzahlmesser im Stil der BMW-M-Modelle, selbst gezeichnet nach Messwerten (Kontur, Striche,
 * Ziffern wie im G42-Kombi mit M-Skala): sechseckig angeschnittener Tachobogen, Drehzahlbogen mit gelb/rotem Bereich,
 * die Drehzahlskala passend zum Motor (Diesel bis 6, Benziner bis 8; erkannt oder eingestellt), oben in der Mitte ein
 * austauschbares Emblem (emblem.png). Genau über BMWs eigenen Bögen eingepasst; alles andere bleibt durchsichtig
 * (Digitaltempo, Gang, Tank, Öl, Reichweite, Uhrzeit zeigt BMW). Seit 1.7.0 wahlweise eigene Zusatzanzeigen
 * (widgets.js: Digitaltempo über der Karte, Infokarte mit Musik, Fahrt, Öl/Wasser, Reifen; Werte aus info.js), Standard nur
 * zusammen mit der Waze-Karte.
 *
 * Wann: nur in den eingestellten Fahrmodi (modes.js), Standard nur in Sport Individual; wahlweise in allen
 * Sport-Modi, in einer eigenen Auswahl (Häkchen oder Chips auf dem Bildschirm), immer oder nie. Ein neuer Fahrmodus
 * gilt erst nach DWELL_MS (beim Durchschalten springt das Kombi nicht hin und her), dann blendet die M-Anzeige weich
 * über. Erkennt die App einen Modus nicht (oder falsch), lernt sie ihn: Chip des Modus lang drücken.
 * Schaltanzeige (shift.js, seit 1.8.0 statt des Schaltblitzes am Drehzahlband): wie in den M-Modellen oben in der Mitte
 * unter dem Emblem je Seite fünf Felder, die sich vor dem roten Bereich von außen füllen (orange, innen rot); am
 * Schaltpunkt alle rot und blinkend.
 * Startanimation (intro.js) beim Erscheinen: im Stand Zeigerausschlag und M-Logo, sonst nur das Logo (nie falsche
 * Werte während der Fahrt).
 *
 * Wo es gezeichnet wird:
 *   - im Kombi über den Cluster-Renderer aus dem Store (cluster.js), flüssig: die App rechnet die Zeiger zwischen den
 *     Meldungen des Autos selbst weich weiter (motion.js) und setzt sie im eigenen Takt (16 ms); die Bilder der
 *     Instrumente legt sie schon beim Start verborgen an (aus dem Zwischenspeicher im Datenordner), der erste Wechsel
 *     ist dann sofort da. Mit Waze on Cluster liegt dessen Karte im Vollbild hinter den Instrumenten (Einstellung "map":
 *     nur in der M-Anzeige, überall oder aus);
 *   - auf dem Bildschirm des Head Units (ui.js, 1600 x 520 wie Sound Drive): Reiter "Status" neben "Settings", links
 *     der Status, rechts die Fahrmodi als Chips und Kacheln der häufigsten Einstellungen (kein zweites Kombi).
 *
 * Sicherheit (immer, nicht abschaltbar):
 *   - BMWs Kontrollleuchten und die Mitte (Check-Control, Karte, Hinweise) bleiben frei: dort zeichnet die App nie,
 *     und Cut-outs des Cluster-Renderers halten auch andere Apps fern. Einzige Ausnahme: das Emblem oben in der
 *     Mitte (abschaltbar); die freie Mitte beginnt dann direkt darunter. Außerhalb der Instrumente ist die Fläche
 *     durchsichtig (Einstellung "Hintergrund"). Die Waze-Karte (Einstellung "map", Standard an, nur mit Waze on
 *     Cluster und einem Cluster-Renderer mit Hosting) liegt auch in der Mitte, nie über den Kontrollleuchten; bei einer
 *     neuen Check-Control-Meldung ist sie 20 s weg (Kombi.pauseMap), die Mitte frei. "Überall" (map 'always') hält
 *     die Karte auch in BMWs Anzeige, aber nur bei weichem Grund (anderer Fahrmodus, state.alone); ohne Daten, Auto aus,
 *     Check-Control-Pause oder stehende Drehzahl ist sie weg. Zusatzanzeigen nie über Kontrollleuchten, nie in der
 *     freien Mitte und nicht in den Streifen oben und unten in der Karte, wo Waze seine Hinweise zeichnet.
 *   - Neue Check-Control-Meldung: sie erscheint in der freien Mitte, die M-Anzeige bleibt (Standard). Wahlweise
 *     (Einstellung "ccHold" 10-120 s) tritt die App für eine Weile ganz zurück, BMWs
 *     eigene Anzeige kommt zurück. Während einer Warnung sperrt das Kombi die Fläche ohnehin selbst.
 *   - Nur echte Daten im Kombi, nie Demo-Daten. Laufender Motor ohne neue Drehzahl für 2,5 s (Daten bleiben aus):
 *     zurücktreten, damit nie ein eingefrorener Wert stehen bleibt. Auto aus: zurücktreten.
 *
 * Node 8: kein ?., ??, Objekt-Spread. Wirft nie (ein Absturz löscht beim ersten Mal die Daten der App).
 */
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const Engine = require('./kit/engine');
const { Kombi, SLICE_MS } = require('./cluster');
const Modes = require('./modes');
const Ui = require('./ui');
const { Info } = require('./info');
const { Acc } = require('./acc');
const { Ahead } = require('./ahead');
const AccScan = require('./accscan');
const Warm = require('./warm');

const VERSION = '1.9.7';
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const CCM = 'de.bmw.infotainment.checkcontrol.CheckControlMaster';
const STALE_MS = 2500;
const DWELL_MS = 1200;                  // so lange muss ein neuer Fahrmodus anliegen, bis er gilt
const INTRO_AGAIN_MS = 60000;           // so lange nach dem Verbergen kommt beim Wiedererscheinen keine Startanimation

/** Sport-Modus aus dem Fahrerlebnisschalter (Zahl oder Name): irgendein Sport-Modus (modes.js) */
function sportOf(raw) {
    const m = Modes.modeOf(raw);
    return m === null ? null : m === 'sport' || m === 'sportInd' || m === 'sportPlus';
}

/* ---------------- Kern: Signale, Sicherheit, Kombi (läuft auch ohne Bildschirm) ---------------- */
/**
 * Drehzahlskala je Auto: Einstellungen "rpmMax" / "redline" (x1000, 0 = Auto) und "engine" (auto / diesel / petrol)
 * über das Kit (engine.js): Auto liest die Motorart aus Vehicle2.statusVehiclePartType (gemerkt in data/engine.json)
 * und nimmt für Diesel die Skala bis 6 mit Rot ab 5, für Benziner bis 8 mit Rot ab 7.
 */
function makeEngine(host) {
    const { settings, log } = host;
    const k = (key) => Math.round((Number(settings.get(key)) || 0) * 1000);
    const es = {
        get: (key) => (key === 'engine' ? settings.get('engine') || 'auto' : key === 'rpmScale' ? k('rpmMax') : key === 'redline' ? k('redline') : settings.get(key)),
        onChange: (fn) => settings.onChange((key) => fn(key === 'rpmMax' ? 'rpmScale' : key)),
    };
    // ohne Datenordner (nur in Tests denkbar) wird nichts gemerkt
    return new Engine({ settings: es, dataDir: host.dataDir || require('path').join(require('os').tmpdir(), 'm_cluster-ohne-daten-' + process.pid), log });
}
/** Skala bis (x1000, ganze 5..8) und Rot ab (x1000, Viertel, mindestens 250 U/min unter dem Ende) */
function scaleOf(engine) {
    const rpmMax = Math.max(5, Math.min(8, Math.round(engine.scaleMax() / 1000)));
    const redline = Math.max(3, Math.min(rpmMax - 0.25, Math.round(engine.redline() / 250) / 4));
    return { rpmMax, redline };
}
const ENGINE_NAME = { diesel: 'Diesel', petrol: 'Benziner' };

function makeCore(host) {
    const { settings, log } = host;
    const engine = makeEngine(host);
    const opts = () => {
        const sc = scaleOf(engine);
        return {
            rpmMax: sc.rpmMax,
            redline: sc.redline,
            bg: settings.get('background') === 'black',
            smooth: settings.get('smooth') || 'anim',
            emblem: settings.get('emblem') !== 'off',
            // seit 1.8.7: Emblem auch in BMWs Anzeige, wenn dort die Karte liegt (Einstellung "always")
            emblemMap: settings.get('emblem') === 'always',
            shift: settings.get('shift') || 'flash',
            // Waze-Karte: 'full' nur in der M-Anzeige, 'always' auch in BMWs Anzeige, 'off'
            map: settings.get('map') === 'off' ? 'off' : settings.get('map') === 'always' ? 'always' : 'full',
            // Zusatzanzeigen (widgets.js): 'map' mit Karte, 'always' auch in der M-Anzeige ohne Karte, 'off'
            widgets: ['map', 'always', 'off'].indexOf(settings.get('widgets')) >= 0 ? settings.get('widgets') : 'map',
            wSpeed: settings.get('wSpeed') === 'off' ? 'off' : 'on',
            wRight: settings.get('wRight') || 'auto',
            wBc: settings.get('wBc') === 'off' ? 'off' : 'on',
            wPlate: settings.get('wPlate') || 'soft',
            // unter der Karte: 'black' (seit 1.7.5) deckt BMWs Anzeige im Kartenfenster ab und hält seit 1.7.6 BMWs Kartenplatz, 'off' weder noch
            mapBack: settings.get('mapBack') === 'off' ? 'off' : 'black',
            speedShow: settings.get('speedShow') === 'oem' ? 'oem' : 'car',
            coldOil: Number(settings.get('coldOil')) || 75,
            // Abstandstempomat (seit 1.8.7, acc.js): unter dem Digitaltempo und als Marke am Tacho; 'off' weder noch
            acc: settings.get('acc') === 'off' ? 'off' : 'on',
            // Warmlauf wie BMW M (seit 1.9.0, warm.js): bei kaltem Öl gelb/roter Bereich und Schaltanzeige früher
            warm: settings.get('warm') === 'off' ? 'off' : 'on',
            // Startanimation (cluster.js rechnet ihre Bilder vorab, nur wenn sie an ist; seit 1.9.5)
            intro: settings.get('intro') === 'off' ? 'off' : 'on',
            // Feinjustage der Einpassung auf BMWs Bögen (Standard: vermessen)
            fit: { scale: Number(settings.get('fitScale')) || 116, x: Number(settings.get('fitX')) || 0, y: Number(settings.get('fitY')) || 0 },
        };
    };
    const drive = new Modes.DriveMode({ dataDir: host.dataDir, log });
    // der Fahrmodus, nach dem entschieden wird: folgt drive.mode erst, wenn der DWELL_MS anliegt (der erste sofort)
    const eff = { mode: null, seen: false, at: 0 };
    const cc = { known: null, active: new Set(), holdUntil: 0, last: '' };
    let rpmAt = 0;
    const now = () => Date.now();

    // temps für die Zusatzanzeigen (Öl/Wasser) und den Warmlauf, torque für die Leistungskarte; den Gang zeigt BMW selbst
    const car = new Car(host, ['speed', 'rpm', 'condition', 'temps', 'torque'], {
        [FES]: { statusFESVehicleDynamicSwitchHMI: (v) => { if (drive.set(v && typeof v === 'object' ? v.actualValueModeDrivingExperience : v)) { eff.at = now(); log.info('Fahrmodus: ' + (drive.mode ? Modes.NAMES[drive.mode] : 'unbekannt')); decide(); } } },
        [CCM]: { basicList: (v) => checkControl(v) },
        [Engine.SIGNAL[0]]: engine.handlers(),
    });
    const demoRedline = () => car.setRedline(Math.min(7600, opts().redline * 1000 + 200));
    demoRedline();
    // Motorart erkannt oder Einstellung geändert: Skala neu (Kombi legt nur bei geänderter Skala neu an)
    let lastScale = JSON.stringify(scaleOf(engine));
    engine.onChange(() => {
        const s = scaleOf(engine), key = JSON.stringify(s);
        if (key === lastScale) return;
        lastScale = key;
        log.info('Drehzahlskala: bis ' + s.rpmMax + ', rot ab ' + s.redline + ' (' + engine.profile() + (engine.detected() ? ', erkannt' : '') + ')');
        demoRedline();
        kombi.reconfigure();
    });

    /** Kurz für die Karte: "rot ab 5000 · Diesel erkannt"; im Warmlauf (seit 1.9.0) "rot ab 3750 (Öl 42 °C) · ..." */
    function scaleSub() {
        const s = scaleOf(engine), mode = settings.get('engine') || 'auto', det = engine.detected();
        const why = mode !== 'auto' ? ENGINE_NAME[engine.profile()] + ' (eingestellt)' : det ? ENGINE_NAME[det] + ' erkannt' : 'Motor noch unbekannt';
        const d = car.data(), o = opts(), lim = d.demo || o.warm === 'off' ? s.redline : Warm.limit(s.redline, d.oil, o.coldOil);
        const warm = lim < s.redline ? ' (Öl ' + Math.round(d.oil) + ' °C)' : '';
        return 'rot ab ' + Math.round(lim * 1000) + warm + ' · ' + why;
    }
    /** Für die Anzeige: welche Skala und warum */
    function engineInfo() {
        const s = scaleOf(engine), mode = settings.get('engine') || 'auto', det = engine.detected();
        const why = mode !== 'auto' ? ENGINE_NAME[engine.profile()] + ' (Einstellung)'
            : det ? ENGINE_NAME[det] + ' erkannt' : 'Motor noch nicht erkannt, Benziner angenommen';
        return 'Drehzahlskala bis ' + s.rpmMax * 1000 + ' U/min, rot ab ' + Math.round(s.redline * 1000) + ' U/min – ' + why;
    }
    car.onSample((d) => {
        if (d.demo) return;
        if (typeof d.rpm === 'number') rpmAt = now();
        state.kind = 'live';
        changed();
    });

    /* Check-Control: jede neue aktive Meldung lässt die App zurücktreten, wenn so eingestellt (Standard: nicht) */
    function checkControl(v) {
        const seen = new Set();
        const walk = (o) => {
            if (!o || typeof o !== 'object') return;
            if (Array.isArray(o)) { o.forEach(walk); return; }
            if (o.ccmId !== undefined && (o.activeState === 'AKTIV' || o.activeState === 0)) seen.add(String(o.ccmId));
            Object.keys(o).forEach((k) => { if (o[k] && typeof o[k] === 'object') walk(o[k]); });
        };
        walk(v);
        const first = cc.known === null;
        let fresh = 0;
        seen.forEach((id) => { if (!cc.active.has(id)) fresh++; });
        cc.active = seen; cc.known = true;
        // beim ersten Lesen nur zurücktreten, wenn schon Meldungen anstehen (der Fahrer soll sie sehen)
        if (fresh > 0) {
            // Standard "Nie": die Meldung erscheint in der freien Mitte (Cut-out), die M-Anzeige bleibt
            const hold = Number(settings.get('ccHold')) || 0;
            // liegt die Waze-Karte in der Mitte, geht sie für 20 s weg (die Mitte ist dann wieder frei, mit Cut-out)
            const paused = kombi.pauseMap();
            if (hold <= 0) { log.info('Check-Control: ' + fresh + ' neue Meldung(en), sichtbar in der freien Mitte; M-Anzeige bleibt' + (paused ? ', Waze-Karte 20 s weg' : '')); return; }
            const s = Math.max(5, hold);
            cc.holdUntil = now() + s * 1000;
            log.info('Check-Control: ' + fresh + ' neue Meldung(en)' + (first ? ' beim Start' : '') + ', Kombi für ' + s + ' s an BMW');
            decide();
        }
    }

    /** Stand zum Zeichnen (live oder Demo für den Bildschirm) */
    function snapshot() {
        const d = car.data();
        return { demo: !!d.demo, speed: d.speed || 0, rpm: d.rpm || 0, torque: d.demo ? null : d.torque };
    }

    /* Musik, Fahrt, Außentemperatur, Reifendruck für die Zusatzanzeigen: abonniert erst, wenn sie an sind */
    const info = new Info({ log, signals: host.signals });
    // Abstandstempomat (acc.js; Abo seit 1.8.6, Anzeige seit 1.8.7): immer, auch ohne Zusatzanzeigen (Marke am Tacho)
    const acc = new Acc({ log, signals: host.signals });
    acc.start();
    // Fahrzeug davor (ahead.js, seit 1.9.7): GapVehicleAhead nur ins Protokoll, um zu lernen, welcher Wert es zeigt
    new Ahead({ log, signals: host.signals, acc }).start();
    if (opts().widgets !== 'off') info.start();
    /** Werte der Zusatzanzeigen (cluster.js holt sie im eigenen Takt) */
    function extra() {
        const d = car.data();
        if (d.demo) return { info: info.data() };
        return { speed: d.speed, rpm: d.rpm, torque: d.torque, oil: d.oil, coolant: d.coolant, info: info.data(), acc: acc.state() };
    }

    /* Ob das Kombi die M-Anzeige zeigt, und warum nicht; alone: nur die Waze-Karte in BMWs Anzeige (map "always") */
    const state = { show: false, why: 'Start', kind: '', test: 0, hiddenAt: 0, alone: false };
    /**
     * Welche Startanimation beim Erscheinen: 'full' nur im Stand mit echten Daten, sonst 'logo'; null = keine. again:
     * auch kurz nach dem Verbergen (sonst nicht: wer zwischen Sport und Sport Individual hin- und herschaltet, sieht sie
     * nicht jedes Mal, nur das Überblenden)
     */
    function introKind(again) {
        const set = settings.get('intro') || 'full', d = car.data();
        if (set === 'off') return null;
        if (!again && state.hiddenAt && now() - state.hiddenAt < INTRO_AGAIN_MS) return null;
        return set === 'full' && !d.demo && (d.speed || 0) < 3 ? 'full' : 'logo';
    }
    function decide() {
        const t = now(), d = car.data(), w = Modes.wanted(settings), was = state.show;
        if (drive.mode !== eff.mode && (!eff.seen || t - eff.at >= DWELL_MS)) { eff.mode = drive.mode; eff.seen = drive.raw !== null; }
        const m = eff.mode;
        // soft: der Grund ist Fahrmodus oder Einstellung (weich ausblenden), sonst Sicherheit (hard: sofort)
        let why = '', soft = false, hard = '';
        if (w.none || (w.modes && !w.modes.length)) { why = 'aus (Einstellung)'; soft = true; }
        else if (w.modes && w.modes.indexOf(m) < 0) {
            why = Modes.wantedText(w) + (m ? ' (jetzt ' + Modes.NAMES[m] + ')' : drive.raw !== null ? ' (Fahrmodus ' + drive.raw + ' unbekannt)' : ' (Fahrmodus noch nicht gemeldet)');
            soft = true;
        }
        if (d.demo || settings.get('demo') === 'on' || !car.carPresent()) hard = 'keine Daten vom Auto';
        else if (typeof d.condition === 'number' && d.condition <= 3) hard = 'Auto aus';
        else if (cc.holdUntil > t) hard = 'Check-Control: noch ' + Math.ceil((cc.holdUntil - t) / 1000) + ' s BMW-Anzeige';
        else if (typeof d.rpm === 'number' && d.rpm > 400 && rpmAt && t - rpmAt > STALE_MS) hard = 'Drehzahl kommt nicht mehr';
        if (!why) why = hard;
        const show = !why;
        // Waze-Karte auch in BMWs Anzeige (Einstellung "Überall"): nur wenn die M-Anzeige aus weichem Grund fehlt
        // (Fahrmodus, Einstellung), nie bei Check-Control-Pause, Auto aus oder ohne Daten
        state.alone = !show && soft && !hard && opts().map === 'always';
        kombi.mapAlone(state.alone);
        if (show !== state.show || why !== state.why) {
            if (show !== state.show) log.info('Kombi ' + (show ? 'zeigt die M-Anzeige' : 'an BMW: ' + why));
            if (!show && state.show) state.hiddenAt = t;
            state.show = show; state.why = why;
        }
        // einblenden immer weich; ausblenden nur beim Fahrmodus/Einstellung, aus Sicherheitsgründen sofort
        kombi.show(show, show || soft, show && !was ? introKind() : null);
    }

    // sliceMs: fehlende Bilder nebenbei rechnen (seit 1.9.6), die App steht dabei nicht mehr still
    const kombi = new Kombi({ log, app: 'm_cluster', opts, cacheDir: host.dataDir, sliceMs: SLICE_MS, extra, acc: () => acc.state(),
        // Öltemperatur für den Warmlauf (nur echte Daten)
        oil: () => { const d = car.data(); return d.demo ? null : d.oil; } });
    // Tempomat geändert: Marke am Tacho und Zeile unter dem Digitaltempo gleich nachziehen (nicht erst im Takt)
    acc.onChange = () => kombi.accNow();
    // BC-Taste gedrückt oder neues Cover: die Infokarte gleich nachziehen (nicht erst im Takt)
    info.onUrgent = () => kombi.widgetsNow();
    // gleich verbinden und alles unsichtbar anlegen: der erste Wechsel in die M-Anzeige ist dann sofort da
    setTimeout(() => { try { kombi.prepare(); } catch (e) { log.warn('Kombi vorbereiten: ' + e.message); } }, 1500);
    function changed(kind) {
        if (state.show) kombi.update(snapshot(), kind || 'live');
        else if (state.alone) { const s = snapshot(); kombi.widgetSpeed(s.speed, s); }
    }
    // Testbild: 10 s die ganze Fläche der App schwarz (zeigt, was sie abdeckt)
    function test() {
        state.test = now() + 10000;
        kombi.opts = () => Object.assign(opts(), { bg: now() < state.test });
        kombi.reconfigure();
        setTimeout(() => { kombi.reconfigure(); }, 10100);
    }
    /** Kombi an/aus: aus merkt sich die Auswahl der Fahrmodi und stellt sie beim Einschalten wieder her */
    function toggle() {
        const m = settings.get('mode') || 'sportInd';
        if (m === 'off') settings.set('mode', settings.get('modeLast') || 'sportInd');
        else { settings.set('modeLast', m); settings.set('mode', 'off'); }
    }
    /**
     * Einen Fahrmodus an- oder abwählen (Chip auf dem Bildschirm): macht aus der jetzigen Auswahl eine eigene und
     * schaltet den Modus darin um; eine Auswahl, die einer festen entspricht, wird wieder diese. true = jetzt an.
     */
    function chooseMode(k) {
        const w = Modes.wanted(settings), cur = w.all ? Modes.MODES.slice() : w.none ? [] : w.modes.slice();
        const i = cur.indexOf(k);
        if (i >= 0) cur.splice(i, 1); else cur.push(k);
        Modes.MODES.forEach((m) => { if (settings.get(Modes.KEYS[m]) !== (cur.indexOf(m) >= 0)) settings.set(Modes.KEYS[m], cur.indexOf(m) >= 0); });
        const same = (list) => list.length === cur.length && list.every((m) => cur.indexOf(m) >= 0);
        settings.set('mode', same(['sportInd']) ? 'sportInd' : same(['sport', 'sportInd', 'sportPlus']) ? 'sport' : cur.length ? 'custom' : 'off');
        return cur.indexOf(k) >= 0;
    }
    /**
     * Startanimation von Hand (Knopf): im Kombi, wenn es die M-Anzeige zeigt (Art wie beim Erscheinen), und immer in
     * der Vorschau auf dem Bildschirm. Gibt eine Meldung zurück.
     */
    function playIntro() {
        if (!state.show) return 'Startanimation: das Kombi zeigt gerade BMW (' + state.why + ')';
        const k = introKind(true) || 'full';
        if (!kombi.playIntro(k)) return 'Startanimation: Kombi noch nicht verbunden';
        return k === 'full' ? 'Startanimation im Kombi' : 'Startanimation im Kombi (nur Logo: das Auto fährt)';
    }
    /** jetzigen Wert vom Auto als Fahrmodus k anlernen (Standard Sport Individual) oder wieder vergessen; gilt sofort */
    function learn(k) {
        const r = drive.learn(k);
        log.info('Fahrmodus anlernen: ' + r.text);
        if (r.changed) { eff.mode = drive.mode; eff.seen = true; decide(); }
        return r;
    }
    /** Kachel auf dem Bildschirm: Einstellung key einen Wert weiter (wie im Settings-Menü); gibt den neuen Text zurück */
    function cycle(key) {
        const t = Ui.TILES.filter((x) => x.key === key)[0];
        if (!t) return '';
        if (typeof settings.cycle === 'function' && settings.item && settings.item(key)) settings.cycle(key);
        else settings.set(key, Ui.next(t, settings.get(key)));
        return t.title.charAt(0) + t.title.slice(1).toLowerCase() + ': ' + Ui.tileText(t, settings.get(key));
    }
    settings.onChange((k) => {
        if (['rpmMax', 'redline', 'engine', 'background', 'smooth', 'emblem', 'fitScale', 'fitX', 'fitY', 'map', 'mapBack', 'widgets', 'wSpeed', 'wRight', 'wPlate', 'speedShow', 'coldOil'].indexOf(k) >= 0) kombi.reconfigure();
        if (k === 'widgets' && opts().widgets !== 'off') info.start();
        if (k === 'acc') kombi.accNow();
        if (k === 'rpmMax' || k === 'redline' || k === 'engine') demoRedline();
        decide();
    });
    setInterval(() => { try { decide(); if (state.show) kombi.update(snapshot(), 'slow'); } catch (e) { log.warn('Takt: ' + (e && e.stack || e)); } }, 250);
    decide();
    log.info('M Kombi ' + VERSION + ' läuft');
    // Katalog des Head Units (seit 1.8.4, nur Protokoll). Seit 1.9.0 kurz die Werte des Tempomaten (accscan.values, etwa
    // displayGapInformation) und die Suche nach dem Solldruck der Reifen (accscan.tyres), ab 20 s nach dem Start. Seit
    // 1.9.5 nur einmal je Katalog und im Stand (das Lesen hielt die App im Auto einige Sekunden an, bis 1.9.4 alle
    // 30 min); alle 30 min kommen die gemerkten Zeilen wieder ins Protokoll: das QR-Log nimmt nur dessen Ende. Seit
    // 1.9.7 gezielt das Fahrzeug davor (accscan.ahead, "vorne-suche"), eine Zeile zum Feld des Solldrucks und die Felder
    // des Telefons (accscan.phone, "telefon-suche": Kodierung des Anrufs, Name und Nummer des Anrufers)
    {
        let found = null;
        const store = host.dataDir ? require('path').join(host.dataDir, 'katalog_suche.json') : null;
        const t = setTimeout(() => AccScan.searchOnce(log, { store, ready: () => !(car.data().speed > 3) }, (lines) => { found = lines; }), 20000);
        if (t && t.unref) t.unref();
        const iv = setInterval(() => { if (found) found.forEach((l) => log.info(l)); }, AccScan.SEARCH_MS); if (iv && iv.unref) iv.unref();
    }
    return { car, kombi, state, opts, snapshot, extra, info, acc, test, decide, engine, engineInfo, scaleSub, drive, toggle, learn, chooseMode, playIntro, cycle, wanted: () => Modes.wanted(settings) };
}

/* ---------------- Bildschirm im Head Unit: Status und Einstellungen (ui.js) ---------------- */
// ein eigener Reiter neben "Settings" (wie Sound Drive): Tippen darauf führt aus den Einstellungen zurück
const TAB_INFO = { tabs: ['Status'], sel: 0, badges: [] };
mgu.run({
    background(bg) { return makeCore(bg); },

    async start(ctx) {
        const { ui, log, settings } = ctx;
        const core = ctx.background || makeCore(ctx);
        let targets = [], toast = null, lastKey = '', lastDraw = 0;
        const say = (text) => { toast = { text, until: Date.now() + 4000 }; lastKey = ''; };
        // was ein Tippen (oder der iDrive-Knopf) auf einem Ziel tut
        const choose = (k) => { const on = core.chooseMode(k); say(Modes.NAMES[k] + (on ? ': M-Anzeige an' : ': M-Anzeige aus')); };
        const act = (q) => { if (q.act === 'mode') choose(q.arg); else if (q.act === 'tile') say(core.cycle(q.arg)); };
        // nur neu zeichnen, wenn sich etwas Sichtbares ändert (höchstens 15 Bilder/s, sonst 1/s)
        async function render() {
            const st = core.snapshot(), o = core.opts(), d = core.drive, ks = core.kombi.status(), now = Date.now();
            const t = toast && now < toast.until ? toast.text : null, pr = press && !press.held ? Math.min(1, (now - press.at) / LONG_MS) : -1;
            const key = [Math.round(st.rpm / 10), Math.round(st.speed), st.demo, core.state.show, core.state.why, ks.kind, ks.text, d.mode, d.raw,
                JSON.stringify(core.wanted()), core.scaleSub(), o.rpmMax, t, pr, press && press.k].concat(Ui.TILES.map((x) => settings.get(x.key))).join('|');
            if (now - lastDraw < 66 || (key === lastKey && now - lastDraw < 1000)) return undefined;
            lastKey = key; lastDraw = now;
            const cv = ctx.canvas(Ui.W, Ui.H);
            cv.tabInfo = TAB_INFO;
            const r = Ui.draw(cv, {
                st, o, show: core.state.show, why: core.state.why, ks, demo: st.demo,
                drive: d, wanted: core.wanted(), scale: { sub: core.scaleSub() }, version: VERSION, get: (k) => settings.get(k),
                press: pr >= 0 ? { mode: press.k, k: pr } : null, toast: t,
            });
            targets = r.targets;
            // Ziele für den iDrive-Knopf und das Tippen (wo das Kit den Bildschirm führt)
            if (cv.own && typeof cv.target === 'function') targets.forEach((q) => cv.target(q.x, q.y, q.w, q.h, () => act(q), q.key, q.r));
            return ui.image('MAIN_GFX', cv);
        }
        if (ctx.onTab) ctx.onTab(() => { lastKey = ''; });
        if (ctx.onLayout) ctx.onLayout(() => { lastKey = ''; });
        // Chips der Fahrmodi: lang drücken (LONG_MS) lernt den jetzigen Wert vom Auto als diesen Modus, kurz tippen wählt
        // ihn an oder ab; die Kacheln nimmt das Kit über ihre Ziele (oder onTap, wo es kein onTouch gibt)
        const LONG_MS = 700;
        let press = null;
        const endPress = () => { if (press) clearTimeout(press.timer); press = null; lastKey = ''; };
        const onTouch = ui.onTouch || ctx.onTouch, onTap = ui.onTap || ctx.onTap;
        if (onTap) onTap((x, y) => { const q = Ui.hit(targets, x, y); if (q && (q.act !== 'mode' || !onTouch)) act(q); });
        if (onTouch) onTouch((phase, x, y) => {
            if (phase === 1) {
                endPress();
                const q = Ui.hit(targets, x, y);
                if (!q || q.act !== 'mode') return false;
                const p = press = { k: q.arg, x, y, held: false, at: Date.now() };
                p.timer = setTimeout(() => { if (press === p) { p.held = true; say(core.learn(p.k).text); } }, LONG_MS);
                return true;
            }
            if (!press) return false;
            if (phase === 2 && (Math.abs(x - press.x) > 30 || Math.abs(y - press.y) > 30)) endPress();
            else if (phase === 3) { const p = press; endPress(); if (!p.held) choose(p.k); }
            return true;
        });
        ui.onClick('BTN_TOGGLE', () => { core.toggle(); say(settings.get('mode') === 'off' ? 'M-Anzeige im Kombi aus' : 'M-Anzeige im Kombi an: ' + Modes.wantedText(core.wanted())); });
        ui.onClick('BTN_TEST', () => { core.test(); say('Testbild: 10 s schwarz im Kombi'); });
        ui.onClick('BTN_INTRO', () => { say(core.playIntro()); });
        if (ctx.settingsRow) {
            ctx.settingsRow({
                label: 'Fahrmodus anlernen (Sport Individual)',
                value: () => (core.drive.raw === null ? 'Noch kein Fahrmodus vom Auto' : 'Jetzt: ' + core.drive.raw + (core.drive.learnedAs(core.drive.raw) === 'sportInd' ? ' (angelernt, drücken vergisst)' : ' – im Modus Sport Individual drücken')),
                open: () => { say(core.learn().text); return null; },
            });
        }
        ctx.loop('MAIN', 15, render);
        render().then(() => log.info('M Kombi ' + VERSION + ': erstes Bild')).catch((e) => log.warn('erstes Bild: ' + e));
    },
});

module.exports = { sportOf, makeCore, scaleOf };
