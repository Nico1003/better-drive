'use strict';
/**
 * M Kombi – Kurztest (wenige Sekunden): Geometrie, Schrift, Masken, Shader-Text, die Befehle an den
 * Cluster-Renderer (gegen eine Attrappe seines Clients) und die Sicherheitsregeln des Kerns (wann die App das Kombi
 * an BMW zurückgibt).
 *
 *   node kit/tools/test_m_cluster.js
 *
 * Läuft auch mit Node 8 (wie im Auto). Was hier nicht geprüft werden kann: der echte Cluster-Renderer und das
 * Kombi (nur im Auto), das Kompilieren des Shaders auf der GPU des Kombis (am PC: m_cluster_preview.js --webgl).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'apps', 'm_cluster');

// Attrappe des Clients (statt /var/opt/cluster-render/current/cluster_render_client.js)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-'));
const FAKE = path.join(TMP, 'fake_client.js');
fs.writeFileSync(FAKE, `'use strict';
const EventEmitter = require('events');
class ClusterRender extends EventEmitter {
    constructor(app, sock) { super(); this.app = app; this.sock = sock; this.msgs = []; this.next = 1; this.layers = new Map(); ClusterRender.last = this; }
    connect() { this.connected = true; }
    hello(o) { this.backend = 'id7'; this.targets = o.targets; this.cuts = o.cuts; this.texts = o.texts; this.hostLayers = o.hostLayers; this.hostMaskAsset = o.hostMaskAsset; this.emit('ready'); }
    host(target, o) { this.msgs.push({ op: 'host', target, o }); return true; }
    unhost(t) { this.msgs.push({ op: 'unhost', target: t }); }
    _add(kind, o) { const r = this.next++; this.layers.set(r, { kind, o: Object.assign({}, o) }); this.msgs.push({ op: kind, ref: r, o }); return r; }
    asset(o) { return this._add('asset', o); }
    pixels(ref, rects, px) { const l = this.layers.get(ref); if (!l) return false; l.px = px; this.msgs.push({ op: 'pixels', ref, n: px.length }); return true; }
    effect(o) { return this._add('effect', o); }
    image(o) { return this._add('image', o); }
    font(o) { return this._add('font', o); }
    text(o) { return this._add('text', o); }
    bind(ref, s, a) { this.msgs.push({ op: 'bind', ref, s, a }); const l = this.layers.get(ref); if (l) { l.binds = l.binds || {}; l.binds[s] = a; } }
    uniform(ref, name, v) { this.msgs.push({ op: 'uniform', ref, name, v }); }
    animate(ref, o) { this.msgs.push({ op: 'animate', ref, o }); return o.anim || 7; }
    set(ref, o) { this.msgs.push({ op: 'set', ref, o }); const l = this.layers.get(ref); if (l) Object.assign(l.o, o); }
    setText(ref, t) { this.msgs.push({ op: 'setText', ref, t }); const l = this.layers.get(ref); if (l) l.text = t; return true; }
    textStyle(ref, o) { this.msgs.push({ op: 'textStyle', ref, o }); return true; }
    cutout(target, r, id) { this.msgs.push({ op: 'cutout', target, r, id }); }
    // wie der Dienst: ein Bild, aus dem eine Ebene liest (bind), oder eine Schrift, aus der ein Text zeichnet, bleibt ("in use")
    drop(ref) {
        let used = false;
        this.layers.forEach((l) => { if (l.o.font === ref) used = true; Object.keys(l.binds || {}).forEach((s) => { if (l.binds[s] === ref) used = true; }); });
        this.msgs.push({ op: used ? 'refused' : 'drop', ref });
        if (!used) this.layers.delete(ref);
    }
    close() { this.closed = true; }
}
module.exports = { ClusterRender, DEFAULT_PATH: '/tmp/none.sock' };
`);
process.env.MK_CR_CLIENT = FAKE;
process.env.MK_CR_SOCK = path.join(TMP, 'none.sock');

// ./kit/... der App liegt im Repo unter kit/runtime; ./kit/mgu nicht starten
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent) {
    if (parent && parent.filename && parent.filename.indexOf(APP) === 0 && req.indexOf('./kit/') === 0) {
        if (req === './kit/mgu') return path.join(TMP, 'mgu_stub.js');
        return origResolve.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent);
    }
    return origResolve.apply(this, arguments);
};
fs.writeFileSync(path.join(TMP, 'mgu_stub.js'), "module.exports = { run() {} };\n");

const Gm = require(path.join(APP, 'geometry'));
/** Winkel des Zeigers um C aus seinem Fuß (u_nd.xy), wie der Shader ihn rechnet */
const footAngle = (v, side) => { const x = side === 'R' ? 2 * Gm.AXIS - v[0] : v[0], a = Math.atan2(-(v[1] - Gm.C[1]), x - Gm.C[0]) * 180 / Math.PI; return a < 0 ? a + 360 : a; };
/** Stelle einer Animation (Schlüssel [[ms, ...]]) dt ms nach ihrem Anfang, linear zwischen den Schlüsseln */
const keyAt = (keys, dt) => { if (dt <= keys[0][0]) return keys[0].slice(1); for (let i = 1; i < keys.length; i++) if (dt <= keys[i][0]) { const a = keys[i - 1], b = keys[i], f = (dt - a[0]) / Math.max(1e-9, b[0] - a[0]); return a.slice(1).map((x, j) => x + (b[j + 1] - x) * f); } return keys[keys.length - 1].slice(1); };
/** Winkel des zuletzt gesetzten Zeigers (u_nd) der Ebene ref (gesetzt vom Takt der App oder Ende einer Animation) */
const lastAngle = (msgs, ref, side) => {
    const a = msgs.filter((m) => m.ref === ref && ((m.op === 'uniform' && m.name === 'u_nd') || (m.op === 'animate' && m.o.name === 'u_nd')));
    if (!a.length) return NaN;
    const m = a[a.length - 1];
    return footAngle(m.op === 'uniform' ? m.v : m.o.keys[m.o.keys.length - 1].slice(1), side);
};
const isNd = (ref) => (m) => m.ref === ref && ((m.op === 'uniform' && m.name === 'u_nd') || (m.op === 'animate' && m.o.name === 'u_nd'));
const MF = require(path.join(APP, 'mfont'));
const Art = require(path.join(APP, 'art'));
const View = require(path.join(APP, 'view'));
const Sh = require(path.join(APP, 'shader'));
const Cl = require(path.join(APP, 'cluster'));
const F = require(path.join(APP, 'fields'));
const Main = require(path.join(APP, 'main'));
const ClientMod = require(FAKE);
const { Canvas } = require(path.join(ROOT, 'kit', 'runtime', 'canvas'));

let failed = 0, open = 0;
// (Prüfungen, die vorübergehend nicht gelten können, laufen über pending() und werden als offen ausgegeben.)
const SHADER_READY = true;
const pending = (name) => { open++; console.log('offen ' + name + ' (Kombi-Shader noch auf alter Geometrie)'); };
const check = (name, fn) => {
    try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n     ')); }
};
const inRect = (p, r, m) => p[0] >= r.x - (m || 0) && p[0] <= r.x + r.w + (m || 0) && p[1] >= r.y - (m || 0) && p[1] <= r.y + r.h + (m || 0);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/* ---------- Geometrie (aus den Messwerten des Fotos) ---------- */
check('Skala: Winkel <-> Anteil umkehrbar, große Striche an den gemessenen Stellen', () => {
    ['speed', 'rpm'].forEach((sc) => {
        for (let f = 0; f <= 1.0001; f += 0.01) assert(Math.abs(Gm.fOf(Gm.angleOf(f, sc), sc) - f) < 1e-9, sc + ' f ' + f);
        const K = Gm.KNOTS[sc];
        K.forEach((k, i) => assert(Math.abs(Gm.angleOf(i / (K.length - 1), sc) - k) < 1e-9, sc + ' Stützstelle ' + i));
    });
    // Tempo-Ziffern liegen innen neben ihrem Strich (Abstand zum Strich 30-95 px)
    Gm.speedTicks().filter((t) => t.major).forEach((t) => {
        const a = Gm.angleOf(t.f, 'speed'), p = Gm.at(a, Gm.rc(a, 'L'), 'L'), c = Gm.LABELS.speed.at[t.label];
        const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
        assert(d > 25 && d < 100, t.label + ': Ziffer ' + d.toFixed(0) + ' px vom Strich');
    });
});
// BMWs eigener Rahmen im Foto aus dem Auto (Außenkante der Linie, Bildschirm-px; über die Homographie der Skalenziffern)
const BMW_FRAME = {
    L: [[150, 216], [228, 150], [303, 99], [381, 72], [465, 57], [546, 48], [633, 39], [105, 270], [90, 300], [81, 330], [84, 360], [93, 390]],
    R: [[1770, 219], [1689, 150], [1617, 102], [1533, 72], [1461, 60], [1374, 51], [1290, 45], [1812, 270], [1827, 300], [1833, 330], [1833, 360], [1824, 390]],
};
check('Einpassung: unsere Kontur liegt auf BMWs Rahmen (Foto im Auto)', () => {
    ['L', 'R'].forEach((sd) => {
        const ol = Gm.outline(sd).map((p) => Gm.fwd(p, sd, {}));
        let sum = 0;
        BMW_FRAME[sd].forEach((q) => {
            const d = Math.min.apply(null, ol.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1])));
            assert(d < 8, sd + ': Rahmenpunkt ' + q + ' ' + d.toFixed(1) + ' px von unserer Kontur');
            sum += d;
        });
        assert(sum / BMW_FRAME[sd].length < 5, sd + ': im Mittel ' + (sum / BMW_FRAME[sd].length).toFixed(1) + ' px');
    });
    // spiegelgleich zur Displaymitte
    const a = Gm.fwd(Gm.at(200, Gm.rc(200, 'L'), 'L'), 'L', {}), b = Gm.fwd(Gm.at(200, Gm.rc(200, 'L'), 'R'), 'R', {});
    assert(Math.abs(a[0] + b[0] - Gm.W) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6, 'nicht spiegelgleich');
});
check('Kontur und Ebenen nie in den freien Zonen, auch mit Feinjustage', () => {
    const zones = Gm.freeZones();
    assert.strictEqual(zones.length, 3);
    const fits = [{}];
    [110, 116, 122].forEach((scale) => [-12, 0, 12].forEach((x) => [-12, 0, 12].forEach((y) => fits.push({ fit: { scale, x, y } }))));
    fits.forEach((o) => ['L', 'R'].forEach((sd) => {
        const R = Gm.screenRect(sd, o).scr;
        zones.forEach((z) => assert(!overlap(z, R), sd + ' ' + JSON.stringify(o) + ': Ebene überdeckt Zone ' + z.name));
        assert(R.x >= 0 && R.y >= 0 && R.x + R.w <= Gm.W && R.y + R.h <= Gm.H && R.w > 600 && R.h > 600, 'Rechteck ' + JSON.stringify(R));
    }));
    // mit der vermessenen Einpassung liegt die Kontur samt Linienbreite ganz in der Ebene, also außerhalb der Zonen
    ['L', 'R'].forEach((sd) => {
        const R = Gm.screenRect(sd, {}).scr;
        Gm.outline(sd).forEach((p) => { const q = Gm.fwd(p, sd, {}); assert(inRect(q, { x: R.x + 2, y: R.y + 2, w: R.w - 4, h: R.h - 4 }, 0), sd + ' Kontur ausserhalb: ' + q); });
    });
    // die Parkbremse rechts (im Foto x 1842..1903) liegt in der freien Zone
    assert(inRect([1842, 213], zones[1], 0) && inRect([1903, 266], zones[1], 0), 'Kontrollleuchte nicht in der Zone');
});

check('Emblem: emblem.png lesbar, oben mittig, nie in den freien Zonen', () => {
    const Emblem = require(path.join(APP, 'emblem'));
    const Png = require(path.join(APP, 'png'));
    const e = Emblem.load();
    assert(e, 'emblem.png nicht lesbar (8 Bit RGBA/RGB, ohne Interlace)');
    // klein genug für die Mitte (240 px breit) und oben
    assert(e.w >= 16 && e.w <= 232 && e.h >= 8 && e.h <= 120, 'Größe ' + e.w + ' x ' + e.h);
    assert.strictEqual(e.pixels.length, e.w * e.h * 4);
    let lit = 0, clear = 0;
    for (let i = 3; i < e.pixels.length; i += 4) { if (e.pixels[i] > 128) lit++; else if (e.pixels[i] === 0) clear++; }
    assert(lit > 200, 'Emblem fast leer: ' + lit);
    assert(clear > 0, 'Emblem ohne durchsichtigen Hintergrund');
    assert.throws(() => Png.decode(Buffer.from('kein png')));
    // der Erzeuger der Vorlage (kursives N) läuft weiter
    const g = require(path.join(ROOT, 'kit', 'tools', 'm_cluster_emblem')).render(1);
    assert.strictEqual(g.pixels.length, g.w * g.h * 4);
    const fits = [{}];
    [110, 116, 122].forEach((scale) => [-12, 0, 12].forEach((x) => [-12, 0, 12].forEach((y) => fits.push({ fit: { scale, x, y } }))));
    fits.forEach((o) => {
        const b = Emblem.box(o), zs = Emblem.zones(Object.assign({ emblem: true, shift: 'off' }, o));
        assert(b.x >= 0 && b.y >= 0 && b.x + b.w <= Gm.W && b.y + b.h <= Gm.H, 'Emblem außerhalb: ' + JSON.stringify(b));
        // sichtbarer Teil waagrecht mittig, senkrecht LIFT px über der Höhe der Drehzahlziffer 8
        let ix0 = e.w, ix1 = -1, iy0 = e.h, iy1 = -1;
        for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) if (e.pixels[(y * e.w + x) * 4 + 3] > 40) { ix0 = Math.min(ix0, x); ix1 = Math.max(ix1, x); iy0 = Math.min(iy0, y); iy1 = Math.max(iy1, y); }
        assert(Math.abs(b.x + (ix0 + ix1 + 1) / 2 - Gm.W / 2) <= 0.5, 'Emblem nicht mittig');
        const eight = Gm.fwd(Gm.LABELS.rpm.at[8], 'R', o);
        assert(Math.abs(b.y + (iy0 + iy1 + 1) / 2 - (eight[1] - Emblem.LIFT)) <= 1, JSON.stringify(o) + ': Emblem nicht LIFT px über der 8');
        // frei über der Waze-Karte: unten mindestens 16 px Luft zum Kartenfenster (Oberkante y ab 120)
        const top = Math.min.apply(null, Gm.mapWindow(o).filter((p) => p[0] > 800 && p[0] < 1120).map((p) => p[1]));
        assert(b.y + iy1 + 1 <= top - 16, JSON.stringify(o) + ': Emblem zu nah an der Karte (' + (b.y + iy1 + 1) + ' / ' + top + ')');
        zs.forEach((z) => assert(!overlap(z, b), JSON.stringify(o) + ': Emblem in Zone ' + z.name));
        // die Mitte bleibt bis auf das oberste Band frei, links und rechts unverändert
        const mid = zs.filter((z) => z.name === 'Mitte')[0];
        assert(mid.y === b.y + b.h + 4 && mid.y <= 250 && mid.y + mid.h === Gm.H && mid.x === 840 && mid.w === 240, 'Mitte: ' + JSON.stringify(mid));
        assert.deepStrictEqual(zs.filter((z) => z.name !== 'Mitte'), Gm.freeZones().filter((z) => z.name !== 'Mitte'));
        // Emblem nicht über der Kontur der Instrumente
        ['L', 'R'].forEach((sd) => assert(!overlap(Gm.screenRect(sd, o).scr, b), 'Emblem über ' + sd));
    });
    // ohne Emblem und Schaltanzeige: die ganze Mitte frei
    assert.deepStrictEqual(Emblem.zones({ emblem: false, shift: 'off' }), Gm.freeZones());
});
check('Konturabstand stetig (kein Sprung über 3 px je 0,5°), Unterkante wie gemessen', () => {
    ['L', 'R'].forEach((sd) => {
        let last = Gm.rc(Gm.A0, sd);
        for (let a = Gm.A0; a >= Gm.A1; a -= 0.5) { const r = Gm.rc(a, sd); assert(Math.abs(r - last) < 3, sd + ' Sprung bei ' + a); last = r; }
    });
    assert(Math.abs(Gm.rc(270, 'L') - (Gm.BOTTOM.L - Gm.C[1])) < 1.5, 'Unterkante links');
});

/* ---------- Schrift ---------- */
check('M-Schrift: alle Ziffern da, Atlas gültig für den Renderer', () => {
    '0123456789PRND-/'.split('').forEach((ch) => assert(MF.chars.indexOf(ch) >= 0, ch));
    ['scale', 'speed', 'gear'].forEach((st) => {
        const A = MF.atlas(52, MF.STYLES[st]);
        assert(A.w <= 2048 && A.h <= 2048 && A.pixels.length === A.w * A.h);
        const gl = A.glyphs.split(' ');
        assert(gl.length <= 1024);
        gl.forEach((g) => {
            const m = /^(\d+):(\d+),(\d+),(\d+),(\d+),(-?\d+),(-?\d+),(\d+)$/.exec(g);
            assert(m, 'Glyphe ' + g);
            assert(+m[2] + +m[4] <= A.w && +m[3] + +m[5] <= A.h, 'Box ausserhalb: ' + g);
        });
        assert(A.pixels.some((v) => v > 200), 'Atlas leer');
    });
    // Breite: drei Ziffern wie im Vorbild (~57 px bei 22 px Höhe)
    const w = MF.width('300', 22, MF.STYLES.scale);
    assert(w > 48 && w < 66, 'Breite ' + w);
});
/* ---------- Masken und Shader ---------- */
let masks;
check('Masken: Größe der Zeichenflächen, Zeichnung vorhanden', () => {
    const t0 = Date.now();
    masks = { L: Art.mask('L', { rpmMax: 8, redline: 7 }), R: Art.mask('R', { rpmMax: 8, redline: 7 }) };
    ['L', 'R'].forEach((s) => {
        const R = Gm.screenRect(s, {}).scr, m = masks[s];
        assert.strictEqual(m.w, R.w); assert.strictEqual(m.h, R.h); assert.strictEqual(m.pixels.length, R.w * R.h);
        let lit = 0; for (let i = 0; i < m.pixels.length; i++) if (m.pixels[i] > 128) lit++;
        assert(lit > 8000, s + ': zu wenig gezeichnet (' + lit + ')');
        // eigene Seitenfläche deckend (sie deckt BMWs je Fahrmodus andere Fläche ab), die Mitte daneben durchsichtig
        // (BMWs Digitaltempo usw.): je Seite gegen die Kante zur Mitte geprüft (geometry.panelEdge), mit 4 px Abstand
        const at = (p) => { const q = Gm.fwd(p, s, {}), x = Math.round(q[0]) - R.x, y = Math.round(q[1]) - R.y; return x < 0 || y < 0 || x >= R.w || y >= R.h ? -1 : m.pixels[y * R.w + x]; };
        const inPoly = (poly, p) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
        const dist = (pts, p) => Math.min.apply(null, pts.slice(0, -1).map((a, i) => { const b = pts[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); }));
        const panel = Gm.panel(s), edge = Gm.panelEdge(s), face = Gm.facePoly(s), needle = Gm.needleM().map((p) => Gm.S(p, s));
        let solid = 0, open = 0;
        for (let x = 400; x < 930; x += 12) for (let y = 180; y < 620; y += 12) {
            const p = Gm.S([x, y], s);
            if (dist(edge, p) < 4) continue;
            if (inPoly(panel, p)) { assert(at(p) >= 1, s + ': Seitenfläche nicht deckend bei ' + p); solid++; }
            else if (inPoly(needle, p)) assert(at(p) >= 1, s + ': BMWs Ruhenadel nicht abgedeckt bei ' + p);
            else if (inPoly(face, p) || (y > 565 && x > 640)) { assert.strictEqual(at(p), 0, s + ': Mitte nicht durchsichtig bei ' + p); open++; }
        }
        assert(solid > 300 && open > 300, s + ': zu wenig geprüft (' + solid + ' deckend, ' + open + ' durchsichtig)');
        // Seitenfläche dunkelgrau mit Verlauf (nicht schwarz, nicht hell)
        const mid = at(Gm.S([500, 420], s));
        assert(mid >= 12 && mid <= 40, s + ': Grau der Seitenfläche ' + mid);
        // rechts neben dem Endwert oben, an der Stufe unten und beim Verkehrszeichen (unten gleich hinter km/h): durchsichtig
        [[880, 140], [900, 175], [915, 585], [660, 600], [700, 590]].forEach((p) => assert.strictEqual(at(Gm.S(p, s)), 0, s + ': zur Mitte hin deckend bei ' + p));
        // die oberste Ziffer ganz auf deckendem Grund (sonst scheint BMW durch sie hindurch)
        [[846, 150], [846, 170], [784, 150]].forEach((p) => assert(at(Gm.S(p, s)) >= 1, s + ': hinter der obersten Ziffer durchsichtig bei ' + p));
        const lab = s === 'R' ? Gm.LABELS.rpm : Gm.LABELS.speed;
        Object.keys(lab.at).forEach((k) => assert(at(lab.at[k]) >= 1, s + ': Ziffer ' + k + ' nicht deckend'));
        // Zeigerspitzen über die ganze Skala im deckenden Teil
        for (let f = 0; f <= 1.0001; f += 0.02) {
            const g = View.needleGeom(s, Gm.angleOf(f, s === 'R' ? 'rpm' : 'speed')), tip = [g.p0[0] + g.u[0] * g.len, g.p0[1] + g.u[1] * g.len];
            assert(at(tip) >= 1, s + ': Zeigerspitze bei ' + f.toFixed(2) + ' über durchsichtiger Fläche');
        }
    });
    assert(Date.now() - t0 < 8000, 'Masken zu langsam: ' + (Date.now() - t0) + ' ms');
});
check('Drehzahlskalen 5, 6, 7, 8: Ziffern, Zeigerspitzen und roter Bereich passen', () => {
    const R = Gm.screenRect('R', {}).scr;
    [5, 6, 7, 8].forEach((k) => {
        const o = { rpmMax: k, redline: k - 1 }, m = Art.mask('R', o);
        const at = (p) => { const q = Gm.fwd(p, 'R', {}), x = Math.round(q[0]) - R.x, y = Math.round(q[1]) - R.y; return x < 0 || y < 0 || x >= R.w || y >= R.h ? -1 : m.pixels[y * R.w + x]; };
        const lab = Gm.labels('rpm', k);
        assert.deepStrictEqual(lab.map((l) => l.label), Array.from({ length: k + 1 }, (_, i) => String(i)), k + ': Ziffern');
        lab.forEach((l) => {
            let ink = 0;
            for (let dx = -8; dx <= 8; dx += 2) for (let dy = -12; dy <= 12; dy += 2) if (at([l.c[0] + dx, l.c[1] + dy]) >= 128) ink++;
            assert(ink > 12, k + ': Ziffer ' + l.label + ' nicht gezeichnet (' + ink + ')');
        });
        // Ziffern überlappen sich nicht (Mittenabstand größer als Ziffernhöhe)
        for (let i = 1; i < lab.length; i++) assert(Math.hypot(lab[i].c[0] - lab[i - 1].c[0], lab[i].c[1] - lab[i - 1].c[1]) > Gm.LABELS.rpm.h + 4, k + ': Ziffern ' + (i - 1) + '/' + i + ' zu eng');
        // die oberste Ziffer immer am Skalenende (dort hängt auch das Emblem)
        assert.deepStrictEqual(lab[k].c, Gm.LABELS.rpm.at[8]);
        for (let f = 0; f <= 1.0001; f += 0.02) {
            const g = View.needleGeom('R', Gm.angleOf(f, 'rpm'), k), tip = [g.p0[0] + g.u[0] * g.len, g.p0[1] + g.u[1] * g.len];
            assert(at(tip) >= 1, k + ': Zeigerspitze bei ' + f.toFixed(2) + ' über durchsichtiger Fläche');
        }
        // roter Bereich: ganz im Bild der Ebene und nicht in einer freien Zone
        const z = F.rpmZone(o), b = z.box;
        Gm.freeZones().forEach((q) => assert(!overlap(q, b), k + ': roter Bereich in Zone ' + q.name));
        let red = 0;
        for (let i = 0; i < z.pixels.length; i += 4) if (z.pixels[i + 3] > 200) red++;
        assert(red > 150, k + ': roter Bereich fast leer (' + red + ')');
        Art.rpmZonePts(o).forEach((p) => { const q = Gm.fwd(p, 'R', {}); assert(q[0] > b.x && q[0] < b.x + b.w && q[1] > b.y && q[1] < b.y + b.h, k + ': roter Bereich angeschnitten'); });
    });
});
(SHADER_READY ? check : pending)('Shader: GLSL ES 1.00, Uniforms, keine JS-Reste, Klammern stimmen', () => {
    ['L', 'R'].forEach((s) => {
        const fs2 = Sh.fragment(s, { rpmMax: 8, redline: 7 });
        ['u_mask', 'u_band', 'u_nd', 'u_still', 'u_bg', 'gl_FragColor', 'v_uv'].forEach((u) => assert(fs2.indexOf(u) >= 0, s + ' ohne ' + u));
        assert(!/undefined|NaN|Infinity|\$\{/.test(fs2), s + ': JS-Rest im Shader');
        assert(!/#version/.test(fs2), 'GLSL ES 1.00 ohne #version');
        let depth = 0; for (const ch of fs2) { if (ch === '{' || ch === '(') depth++; if (ch === '}' || ch === ')') depth--; assert(depth >= 0, 'Klammer'); }
        assert.strictEqual(depth, 0, s + ': Klammern');
        // Zahlen als float geschrieben (GLSL ES 1.00 wandelt int nicht in float)
        assert(!/[^\w.](\d+)\s*[*/+-]\s*q\./.test(fs2), s + ': ganze Zahl in float-Rechnung');
        assert(fs2.length < 20000, 'Shader zu lang: ' + fs2.length);
        assert(fs2.indexOf('u_shift') < 0, s + ': Schaltblitz noch im Shader (seit 1.8.0 eigene Schaltanzeige)');
    });
    // Schaltanzeige (seit 1.8.0): eigener kleiner Shader
    const fs3 = Sh.shiftFragment({ fit: { scale: 116, x: 0, y: 0 } });
    ['u_lit', 'u_red', 'u_on', 'u_fade', 'gl_FragColor', 'v_uv'].forEach((u) => assert(fs3.indexOf(u) >= 0, 'Schaltanzeige ohne ' + u));
    assert(!/undefined|NaN|Infinity|\$\{|#version/.test(fs3), 'Schaltanzeige: JS-Rest oder #version');
    let d3 = 0; for (const ch of fs3) { if (ch === '{' || ch === '(') d3++; if (ch === '}' || ch === ')') d3--; assert(d3 >= 0, 'Klammer'); }
    assert.strictEqual(d3, 0, 'Schaltanzeige: Klammern');
    assert(!/[^\w.]\d+\s*[*/+-]\s*[a-z]/.test(fs3.replace(/vec[234]\(/g, '')), 'Schaltanzeige: ganze Zahl in float-Rechnung');
    const u = Sh.uniformsFor({ speed: 330, rpm: 8000 }, { rpmMax: 8, redline: 7 });
    assert(Math.abs(footAngle(u.L.u_nd, 'L') - Gm.A1) < 1e-6 && u.L.u_nd.length === 4 && u.L.u_still[0] === 0 && !u.L.u_na, 'Uniforms bei Vollgas');
    // der Shader rechnet den Winkel des Bands aus dem Fuß des Zeigers: der liegt in jedem Winkel genau dort
    [0, 0.13, 0.5, 0.87, 1].forEach((f) => ['L', 'R'].forEach((s) => { const v = Sh.needle(s, f, 6); assert(Math.abs(footAngle(v.u_nd, s) - v.u_na[0]) < 1e-6, 'Fuß nicht im Winkel ' + s + ' ' + f); }));
    assert.strictEqual(Sh.uniformsFor({ speed: 0, rpm: 800 }, {}).R.u_still[0], 1, 'im Stand: Glühen an');
});

/* ---------- Kombi gegen die Attrappe des Clients ---------- */
/** Zeitgeber der Attrappe: run(ms) stellt die Uhr vor und ruft alle fälligen in zeitlicher Reihenfolge, jeden zu seiner Uhrzeit */
function fakeTimer(clk) {
    const q = [];
    const timer = {
        set: (fn, ms) => { const t = { fn, at: clk.t + ms }; q.push(t); return t; },
        clear: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); },
        every: (fn, ms) => { const t = { fn, every: ms, at: clk.t + ms }; q.push(t); return t; },
        stop: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); },
    };
    const run = (ms) => {
        const end = clk.t + ms;
        for (;;) {
            let x = null;
            q.forEach((y) => { if (y.at <= end && (!x || y.at < x.at)) x = y; });
            if (!x) break;
            clk.t = Math.max(clk.t, x.at);
            if (x.every) x.at += x.every; else q.splice(q.indexOf(x), 1);
            x.fn();
        }
        clk.t = end;
    };
    return { q, timer, run };
}
function kombiWith(o, clockRef, extra) {
    const logs = [], ft = fakeTimer(clockRef);
    const log = { info: (m) => logs.push('I ' + m), warn: (m) => logs.push('W ' + m), error: (m) => logs.push('E ' + m), debug() {} };
    const k = new Cl.Kombi(Object.assign({ log, app: 'm_cluster_test', opts: () => Object.assign({ rpmMax: 8, redline: 7, bg: false, smooth: 'anim', emblem: true, fit: { scale: 116, x: 0, y: 0 } }, o || {}), clock: () => clockRef.t, timer: ft.timer }, extra || {}));
    return { k, logs, q: ft.q, run: ft.run };
}
const zonesNow = () => require(path.join(APP, 'emblem')).zones({ emblem: true, fit: { scale: 116, x: 0, y: 0 } });
const HELLO = { targets: 'map:1088x480,panel:1920x720,hud:800x480', cuts: true, texts: true };
(SHADER_READY ? check : pending)('Kombi: legt Texturen, Shader und Cut-outs an (einmal), nur die Bögen (keine Texte)', () => {
    const clk = { t: 1e6 }, { k } = kombiWith({}, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    assert(cr && cr.connected, 'nicht verbunden');
    cr.hello(HELLO);
    const by = (op) => cr.msgs.filter((m) => m.op === op);
    const assets = by('asset');
    assert.strictEqual(assets.length, 4, 'Texturen: ' + assets.length);
    assets.forEach((a) => { assert.strictEqual(a.o.format, 'r8'); assert.strictEqual(a.o.target, 'panel'); });
    assert.strictEqual(by('pixels').length, 6, 'Pixel: ' + by('pixels').length);
    assert.strictEqual(by('image').length, 2, 'Bildebenen (Drehzahlbereich, Emblem)');
    const em = by('image')[1].o, ee = require(path.join(APP, 'emblem')).load();
    assert.deepStrictEqual([em.w, em.h, em.iw, em.ih], [ee.w, ee.h, ee.w, ee.h], 'Emblem 1:1');
    by('image').forEach((im) => zonesNow().forEach((z) => assert(!overlap(im.o, z), 'Bildebene in Zone ' + z.name)));
    const fxAll = by('effect'), fx = fxAll.filter((f) => f.o.fs.indexOf('u_mask') >= 0);
    assert(fxAll.length === 3 && fx.length === 2, 'Effektebenen: ' + fxAll.length + ' (Instrumente ' + fx.length + ', dazu die Schaltanzeige)');
    fxAll.forEach((f) => { assert(f.o.visible === true); zonesNow().forEach((z) => assert(!overlap(f.o, z), 'Effektebene in Zone ' + z.name)); });
    const sx = fxAll.filter((f) => /u_lit/.test(f.o.fs))[0].o, sl = require(path.join(APP, 'shift')).layer({ fit: { scale: 116, x: 0, y: 0 } });
    assert.deepStrictEqual([sx.x, sx.y, sx.w, sx.h, sx.contend], [sl.x, sl.y, sl.w, sl.h, true], 'Schaltanzeige: ' + JSON.stringify(sx));
    // Lage wie berechnet, Texturen in derselben Größe
    ['L', 'R'].forEach((sd, i) => {
        const R = Gm.screenRect(sd, {}).scr;
        assert.deepStrictEqual([fx[i].o.x, fx[i].o.y, fx[i].o.w, fx[i].o.h], [R.x, R.y, R.w, R.h], sd + ': Lage');
        assets.slice(i * 2, i * 2 + 2).forEach((a) => { assert.strictEqual(a.o.w, R.w); assert.strictEqual(a.o.h, R.h); });
    });
    assert.strictEqual(by('bind').length, 4);
    // Digitaltempo, km/h und Gang zeigt BMW: keine Zusatzanzeigen; seit 1.9.1 nur die Schrift der Skalenziffern und eine
    // verborgene Textebene für das Wunschtempo am Tacho (über dem Tacho, in keiner Zone)
    assert.strictEqual(by('font').length, 1, 'Schriften: ' + by('font').length);
    assert.strictEqual(by('text').length, 1, 'Textebenen: ' + by('text').length);
    const tx = by('text')[0].o;
    assert(tx.visible === false && tx.text === '' && tx.z >= 1 && tx.font === by('font')[0].ref, 'Wunschtempo: ' + JSON.stringify(tx));
    // Cut-outs genau über den Zonen (die Mitte über die ganze Höhe)
    const cuts = by('cutout').filter((c) => c.r);
    assert.strictEqual(cuts.length, 3, 'Cut-outs: ' + cuts.length);
    zonesNow().forEach((z) => { const c = cuts.filter((x) => x.id === z.id)[0]; assert.deepStrictEqual([c.r.x, c.r.y, c.r.w, c.r.h], [z.x, z.y, z.w, z.h], 'Cut-out ' + z.name); });
    const n = cr.msgs.length;
    cr.emit('ready');                       // Neustart des Dienstes: der Client legt alles selbst neu an, die App nichts
    assert.strictEqual(cr.msgs.length, n);
});
(SHADER_READY ? check : pending)('Kombi: flüssig – die App rechnet die Zeiger im Takt und setzt u_nd, ohne Sprung und Knick', () => {
    const clk = { t: 2e6 }, { k, q, run } = kombiWith({}, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    cr.msgs.length = 0;
    const st = { speed: 0, rpm: 800 };
    for (let i = 0; i < 20; i++) { st.speed = i * 5; st.rpm = 800 + i * 150; run(60); k.update(st, 'live'); }
    run(40);
    // keine Animationen im Renderer mehr (je Meldung ersetzt, ruckelten sie im Auto), auch nicht von u_na
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'animate' && (m.o.name === 'u_nd' || m.o.name === 'u_na')).length, 0, 'Zeiger noch vom Renderer animiert');
    ['L', 'R'].forEach((side) => {
        const u = cr.msgs.filter(isNd(k.refs.fx[side]));
        // etwa ein Bild je Takt (1240 ms / 16 ms)
        assert(u.length >= 60, side + ': nur ' + u.length + ' Bilder');
        u.forEach((m) => assert.strictEqual(m.v.length, 4, 'u_nd: vier Werte'));
        const a = u.map((m) => footAngle(m.v, side)), d = a.slice(1).map((x, i) => x - a[i]);
        // (die ersten Bilder: der Zeiger holt vom Anlegen auf 800/min auf)
        const mean = d.slice(20).reduce((x, y) => x + y, 0) / (d.length - 20);
        // in Fahrt gleichmäßig: immer in dieselbe Richtung, kein Bild bremst bei einer Meldung ab (Knick), keine Sätze
        d.forEach((x, i) => {
            if (i < 20) return;
            assert(Math.abs(x) > 0.6 * Math.abs(mean), side + ': bremst bei Bild ' + i + ' (' + x.toFixed(3) + ', im Mittel ' + mean.toFixed(3) + ')');
            assert(Math.sign(x) === Math.sign(mean), side + ': Knick bei Bild ' + i + ' (' + x.toFixed(3) + ', im Mittel ' + mean.toFixed(3) + ')');
            assert(Math.abs(x) < 1.6 * Math.abs(mean), side + ': Satz bei Bild ' + i + ' (' + x.toFixed(3) + ', im Mittel ' + mean.toFixed(3) + ')');
        });
    });
    // angekommen: am Wert, der Takt steht
    run(1500);
    assert(Math.abs(lastAngle(cr.msgs, k.refs.fx.R, 'R') - Gm.angleOf(st.rpm / 8000, 'rpm')) < 0.5, 'Drehzahl nicht am Wert');
    assert.strictEqual(q.filter((t) => t.every).length, 0, 'Takt läuft ohne Bewegung weiter');
    // unveränderte Werte: nichts Neues
    cr.msgs.length = 0; run(300); k.update(st, 'live'); run(300);
    const extra = cr.msgs.filter((m) => m.op === 'animate' || m.op === 'setText' || m.op === 'pixels' || (m.op === 'uniform' && m.name === 'u_nd'));
    assert.strictEqual(extra.length, 0, 'unnötig gesendet: ' + JSON.stringify(extra));
    // verborgen: kein Takt; wieder gezeigt: gleich an der richtigen Stelle
    st.rpm = 4000; k.update(st, 'live'); k.show(false);
    assert.strictEqual(q.filter((t) => t.every).length, 0, 'Takt läuft verborgen weiter');
    run(1000); cr.msgs.length = 0; k.show(true);
    assert(Math.abs(lastAngle(cr.msgs, k.refs.fx.R, 'R') - Gm.angleOf(4000 / 8000, 'rpm')) < 0.5, 'nach dem Zeigen nicht am Wert');
    k.close();
    assert.strictEqual(q.filter((t) => t.every).length, 0, 'Takt nach close');
});
(SHADER_READY ? check : pending)('Kombi: neue Skala oder Feinjustage legt alles neu an, sichtbar wie vorher', () => {
    const clk = { t: 4e6 }, o = {}, { k } = kombiWith(o, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    const st = { speed: 50, rpm: 2000 };
    clk.t += 1000; k.update(st, 'live');
    // nur u_bg: nichts neu angelegt
    cr.msgs.length = 0; o.bg = true; k.reconfigure();
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'effect').length, 0, 'wegen Hintergrund neu angelegt');
    // neue Skala: alles neu, alte Ebenen weg, neue sichtbar
    cr.msgs.length = 0; o.rpmMax = 7; o.redline = 6; k.reconfigure();
    assert(cr.msgs.filter((m) => m.op === 'drop').length >= 7, 'alte Ebenen nicht entfernt');
    cr.msgs.filter((m) => m.op === 'effect' || m.op === 'image').forEach((m) => assert.strictEqual(m.o.visible, true, 'neu angelegt, aber verborgen'));
    // Feinjustage: alles neu und 4 px weiter außen
    cr.msgs.length = 0; o.fit = { scale: 116, x: 4, y: 0 }; k.reconfigure();
    const fx = cr.msgs.filter((m) => m.op === 'effect');
    assert.strictEqual(fx.length, 3, 'nach Feinjustage nicht neu angelegt');
    assert.strictEqual(fx[0].o.x, Gm.screenRect('L', o).scr.x);
    // verborgen neu angelegt bleibt verborgen
    k.show(false); cr.msgs.length = 0; o.fit = { scale: 117, x: 0, y: 0 }; k.reconfigure();
    cr.msgs.filter((m) => m.op === 'effect' || m.op === 'image').forEach((m) => assert.strictEqual(m.o.visible, false, 'verborgen, aber sichtbar angelegt'));
    // Emblem aus: neu angelegt, nur noch die Bildebene des Drehzahlbereichs
    cr.msgs.length = 0; o.emblem = false; k.reconfigure();
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'image').length, 1, 'Emblem trotz "Aus"');
    // die Mitte beginnt dann gleich unter der Schaltanzeige (seit 1.8.0), ohne beides ist sie über die ganze Höhe frei
    const sl = require(path.join(APP, 'shift')).layer(o);
    const mc = cr.msgs.filter((m) => m.op === 'cutout' && m.id === 3 && m.r)[0];
    assert(mc && mc.r.y === sl.y + sl.h + 4 && mc.r.y + mc.r.h === Gm.H, 'Mitte ohne Emblem nicht unter der Schaltanzeige: ' + JSON.stringify(mc && mc.r));
    cr.msgs.length = 0; o.shift = 'off'; k.reconfigure();
    const mc2 = cr.msgs.filter((m) => m.op === 'cutout' && m.id === 3 && m.r)[0];
    assert(mc2 && mc2.r.y === 0 && mc2.r.h === Gm.H, 'Mitte ohne Emblem und Schaltanzeige nicht ganz frei: ' + JSON.stringify(mc2 && mc2.r));
});
(SHADER_READY ? check : pending)('Kombi: verborgen gibt alles frei, Fehler werden Status statt Absturz', () => {
    const clk = { t: 3e6 }, { k } = kombiWith({}, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    cr.msgs.length = 0;
    k.show(false);
    const sets = cr.msgs.filter((m) => m.op === 'set');
    assert(sets.length >= 3 && sets.every((m) => m.o.visible === false), 'nicht alles verborgen');
    assert.strictEqual(k.status().kind, 'off');
    cr.emit('refused', 'layer', 3, 'the renderer refused its shader');
    k.show(true);
    assert.strictEqual(k.status().kind, 'error');
    // ohne panel (iDrive 8): Fehler, nichts angelegt
    const k2 = kombiWith({}, clk).k;
    k2.show(true);
    const cr2 = ClientMod.ClusterRender.last;
    cr2.hello({ targets: 'map:874x749,hud:353x203', cuts: false, texts: true });
    assert.strictEqual(cr2.msgs.filter((m) => m.op === 'effect').length, 0);
    assert.strictEqual(k2.status().kind, 'error');
});
(SHADER_READY ? check : pending)('Kombi: überblendet beim Fahrmodus (u_fade), sofort ohne; Schaltanzeige unter dem Emblem (seit 1.8.0)', () => {
    const clk = { t: 7e6 }, q = [];
    const timer = {
        set: (fn, ms) => { const t = { fn, at: clk.t + ms }; q.push(t); return t; },
        clear: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); },
        every: (fn, ms) => { const t = { fn, every: ms }; q.push(t); return t; },
        stop: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); },
    };
    const run = (ms) => { clk.t += ms; q.filter((t) => !t.every && t.at <= clk.t).forEach((t) => { q.splice(q.indexOf(t), 1); t.fn(); }); };
    const o = { rpmMax: 8, redline: 7, bg: false, smooth: 'anim', emblem: true, shift: 'flash', fit: { scale: 116, x: 0, y: 0 } };
    const log = { info() {}, warn() {}, error() {}, debug() {} };
    const k = new Cl.Kombi({ log, app: 'm_cluster_test', opts: () => o, clock: () => clk.t, timer });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    const fx = cr.msgs.filter((m) => m.op === 'effect').map((m) => m.ref), img = cr.msgs.filter((m) => m.op === 'image').map((m) => m.ref);
    assert(cr.msgs.some((m) => m.op === 'uniform' && m.name === 'u_fade' && m.v[0] === 1), 'u_fade nicht auf 1 angelegt');
    // Schaltanzeige: eigene kleine Effektebene unter dem Emblem, so groß wie Shift.layer
    const S = require(path.join(APP, 'shift')), barM = cr.msgs.filter((m) => m.op === 'effect' && /u_lit/.test(m.o.fs));
    assert.strictEqual(barM.length, 1, 'Schaltanzeige: ' + barM.length + ' Ebenen');
    const bar = barM[0].ref, L0 = S.layer(o);
    assert.deepStrictEqual([barM[0].o.x, barM[0].o.y, barM[0].o.w, barM[0].o.h], [L0.x, L0.y, L0.w, L0.h], 'Schaltanzeige nicht an ihrem Platz');
    assert(fx.indexOf(bar) >= 0 && fx.length === 3, 'Effektebenen: ' + fx.length);
    const sets = () => cr.msgs.filter((m) => m.op === 'set');
    // aus, weich: erst blendet u_fade aus, die Bildebenen in der Mitte, die Effektebenen am Ende
    cr.msgs.length = 0;
    k.show(false, true);
    assert.strictEqual(sets().length, 0, 'sofort verborgen statt überblendet');
    const an = cr.msgs.filter((m) => m.op === 'animate' && m.o.name === 'u_fade');
    assert.strictEqual(an.length, 3, 'u_fade nicht für beide Instrumente und die Schaltanzeige'); assert(an.some((m) => m.ref === bar));
    assert.strictEqual(an[0].o.keys[1][1], 0);
    run(220); assert.deepStrictEqual(sets().map((m) => m.ref).sort(), img.slice().sort(), 'Bildebenen nicht in der Mitte verborgen');
    run(300); assert(fx.every((r) => sets().some((m) => m.ref === r && m.o.visible === false)), 'Effektebenen am Ende nicht verborgen');
    assert.strictEqual(k.status().kind, 'off');
    // an, weich: u_fade auf 0, Effektebenen sichtbar, dann auf 1
    cr.msgs.length = 0;
    k.show(true, true);
    assert(cr.msgs.some((m) => m.op === 'uniform' && m.name === 'u_fade' && m.v[0] === 0));
    assert(fx.every((r) => sets().some((m) => m.ref === r && m.o.visible === true)));
    assert(cr.msgs.some((m) => m.op === 'animate' && m.o.name === 'u_fade' && m.o.keys[1][1] === 1));
    run(500); assert(img.every((r) => sets().some((m) => m.ref === r && m.o.visible === true)), 'Bildebenen nicht wieder da');
    // weich aus, dann (Sicherheit) sofort: alles auf einmal verborgen, keine Zeitgeber mehr
    k.show(false, true); cr.msgs.length = 0; k.show(true, false); k.show(false, false);
    assert.strictEqual(sets().filter((m) => m.o.visible === false).length, fx.length + img.length, 'nicht sofort alles verborgen');
    assert.strictEqual(q.length, 0, 'Zeitgeber übrig');
    // Schaltanzeige (rot ab 7000: Schaltpunkt 6750, das erste Feld ab 5500): darunter nichts, dann von außen steigend,
    // am Schaltpunkt alle rot und blinkend (eigener Takt), erst HYST darunter wieder aus; das Band bleibt grau
    k.show(true, false);
    const uv = (name, ref) => { const u = cr.msgs.filter((m) => m.op === 'uniform' && m.name === name && m.ref === (ref || bar)); return u.length ? u[u.length - 1].v[0] : null; };
    cr.msgs.length = 0; clk.t += 100; k.update({ speed: 80, rpm: 5400 }, 'live');
    assert.strictEqual(uv('u_lit'), null, 'Schaltanzeige zu früh'); assert.strictEqual(uv('u_red'), null);
    clk.t += 100; k.update({ speed: 80, rpm: 6000 }, 'live'); assert.strictEqual(uv('u_lit'), 2, 'Felder steigen nicht an: ' + uv('u_lit'));
    clk.t += 100; k.update({ speed: 80, rpm: 6003 }, 'live'); assert.strictEqual(cr.msgs.filter((m) => m.name === 'u_lit').length, 1, 'jede Kleinigkeit gesendet');
    clk.t = Math.ceil(clk.t / 250) * 250; k.update({ speed: 80, rpm: 6800 }, 'live');
    // (neben dem Takt der Zeiger, FRAME_MS)
    const blinkT = () => q.filter((t) => t.every && t.every !== Cl.FRAME_MS);
    assert.strictEqual(uv('u_lit'), S.N); assert.strictEqual(uv('u_red'), 1, 'am Schaltpunkt nicht rot'); assert.strictEqual(blinkT().length, 1, 'kein Takt fürs Blinken');
    clk.t += 125; blinkT()[0].fn(); assert.strictEqual(uv('u_on'), S.DIM, 'blinkt nicht');
    clk.t += 125; blinkT()[0].fn(); assert.strictEqual(uv('u_on'), 1, 'blinkt nicht zurück');
    clk.t += 100; k.update({ speed: 80, rpm: 6700 }, 'live'); assert.strictEqual(uv('u_red'), 1, 'ohne Hysterese');
    clk.t += 100; k.update({ speed: 80, rpm: 6600 }, 'live');
    assert.strictEqual(uv('u_red'), 0); assert.strictEqual(uv('u_on'), 1); assert(Math.abs(uv('u_lit') - 4.4) < 0.01, 'u_lit ' + uv('u_lit'));
    assert.strictEqual(blinkT().length, 0, 'Takt läuft weiter');
    clk.t += 100; k.update({ speed: 80, rpm: 3000 }, 'live'); assert.strictEqual(uv('u_lit'), 0);
    assert(!cr.msgs.some((m) => m.name === 'u_shift'), 'Band färbt sich noch (u_shift)');
    o.shift = 'glow'; clk.t += 100; k.update({ speed: 80, rpm: 6950 }, 'live');
    assert.strictEqual(uv('u_red'), 1); assert.strictEqual(uv('u_on'), 1); assert.strictEqual(blinkT().length, 0, '"ohne Blinken" blinkt');
    // Aus: Ebenen neu ohne Schaltanzeige, die freie Mitte gleich unter dem Emblem; wieder an: wieder da, Mitte darunter
    const mid = () => cr.msgs.filter((m) => m.op === 'cutout' && m.id === 3).pop().r;
    o.shift = 'off'; cr.msgs.length = 0; k.reconfigure();
    assert(!cr.msgs.some((m) => m.op === 'effect' && /u_lit/.test(m.o.fs)), 'Schaltanzeige trotz Aus');
    const eb = require(path.join(APP, 'emblem')).box(o);
    assert.strictEqual(mid().y, eb.y + eb.h + 4, 'Mitte ohne Schaltanzeige: ' + JSON.stringify(mid()));
    clk.t += 100; k.update({ speed: 80, rpm: 6950 }, 'live'); assert.strictEqual(blinkT().length, 0, 'Takt trotz Aus');
    o.shift = 'flash'; cr.msgs.length = 0; k.reconfigure();
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'effect' && /u_lit/.test(m.o.fs)).length, 1, 'Schaltanzeige nicht zurück');
    assert.strictEqual(mid().y, L0.y + L0.h + 4, 'Mitte mit Schaltanzeige: ' + JSON.stringify(mid()));
    k.close(); assert.strictEqual(q.length, 0);
});
check('Schnellere Bilder (seit 1.9.5): Abstände, Innen-Prüfung und Füllen wie die einfache Rechnung', () => {
    // Abstand: nur Kanten in der Nähe, Quadrate statt Math.hypot; gleich der Rechnung über alle Kanten (bis far)
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const pts = []; for (let i = 0; i < 60; i++) pts.push([100 + 300 * Math.cos(i / 9) + 40 * rnd(), 200 + 150 * Math.sin(i / 7) + 40 * rnd()]);
    [3, 24, 99].forEach((far) => {
        const list = Art.segs(pts, far);
        for (let n = 0; n < 3000; n++) {
            const x = -50 + 500 * rnd(), y = 20 + 400 * rnd();
            let m = far;
            for (let i = 0; i + 1 < pts.length; i++) {
                const a = pts[i], b = pts[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1;
                const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l2));
                m = Math.min(m, Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t));
            }
            const d = Art.distAt(x, y, list, far);
            assert(Math.abs(d - m) < 1e-9, 'Abstand ' + d + ' statt ' + m + ' bei ' + x + ', ' + y);
        }
    });
    // innen: vorsortiert nach Zeilen wie insidePoly über alle Kanten (auch auf Ecken und waagrechten Kanten)
    const poly = pts.concat([[400, 300], [400, 100], [120, 100]]), inside = Art.insideTest(poly);
    for (let n = 0; n < 5000; n++) {
        const p = n % 5 === 0 ? poly[n % poly.length].slice() : [-50 + 500 * rnd(), 20 + 400 * rnd()];
        assert.strictEqual(inside(p), Art.insidePoly(p, poly), 'innen bei ' + p);
    }
    // Füllen (kit/canvas, Kanten je Zeile): dieselben Pixel wie über alle Kanten je Unterzeile
    const cv = new Canvas(520, 460), ref = new Canvas(520, 460);
    cv.fillPolys([poly, [[10, 10], [60, 15], [30, 70]]], [200, 120, 40, 230]);
    (function fillAll(c, polys, col) {
        const S = 4, X0 = 0, X1 = c.w, acc = new Float32Array(X1), xs = [];
        for (let py = 0; py < c.h; py++) {
            acc.fill(0);
            for (let k = 0; k < S; k++) {
                const sy = py + (k + 0.5) / S; xs.length = 0;
                polys.forEach((q) => { for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if ((a[1] <= sy) !== (b[1] <= sy)) xs.push(a[0] + (sy - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); } });
                xs.sort((p, q) => p - q);
                for (let j = 0; j + 1 < xs.length; j += 2) { const l = Math.max(xs[j], X0), r = Math.min(xs[j + 1], X1); for (let px = Math.floor(l); px < r; px++) acc[px] += Math.min(r, px + 1) - Math.max(l, px); }
            }
            for (let px = 0; px < X1; px++) { const cov = acc[px] / S; if (cov > 0.002) c._blend(px, py, col, Math.min(1, cov)); }
        }
    })(ref, [poly, [[10, 10], [60, 15], [30, 70]]], [200, 120, 40, 230]);
    assert(Buffer.from(cv.d.buffer).equals(Buffer.from(ref.d.buffer)), 'Füllen anders als über alle Kanten');
});
check('Startanimation (seit 1.9.5): Bilder vorab gerechnet, solange verborgen; dauert das Rechnen, beginnt sie trotzdem am Anfang', () => {
    const I = require(path.join(APP, 'intro')), E = require(path.join(APP, 'emblem')), orig = I.logoFrames;
    const clk = { t: 5e6 }, ft = fakeTimer(clk);
    let calls = 0;
    // wie im Auto beim ersten Mal: das Rechnen der 27 Bilder dauert (dort grob 0,7 s)
    I.logoFrames = (e) => { calls++; clk.t += 700; return orig(e); };
    try {
        const o = { rpmMax: 6, redline: 5, bg: false, smooth: 'anim', emblem: true, shift: 'flash', intro: 'on', fit: { scale: 116, x: 0, y: 0 } };
        const k = new Cl.Kombi({ log: { info() {}, warn() {}, error() {}, debug() {} }, app: 'm_cluster_test', opts: () => o, clock: () => clk.t, timer: ft.timer });
        k.prepare();                                     // wie main.js beim Start: verborgen anlegen
        const cr = ClientMod.ClusterRender.last;
        cr.hello(HELLO);
        assert.strictEqual(calls, 0, 'beim Anlegen schon gerechnet');
        ft.run(10);
        assert.strictEqual(calls, 1, 'nicht vorab gerechnet, solange verborgen');
        // erscheint sie jetzt (Bilder schon da) und dauert das Holen trotzdem: alle Bilder, das erste zuerst
        const em = cr.msgs.filter((m) => m.op === 'image')[1];
        cr.msgs.length = 0;
        k.show(true, true, 'full');
        ft.run(I.T.total + 200);
        const px = cr.msgs.filter((m) => m.op === 'pixels' && m.ref === em.ref).length, all = orig(E.load()).length;
        assert(px >= all - 2, 'Anfang der Animation fehlt: ' + px + ' von ' + all + ' Bildern');
        // ohne Startanimation nichts vorab
        calls = 0; o.intro = 'off';
        const k2 = new Cl.Kombi({ log: { info() {}, warn() {}, error() {}, debug() {} }, app: 'm_cluster_test', opts: () => o, clock: () => clk.t, timer: ft.timer });
        k2.prepare(); ClientMod.ClusterRender.last.hello(HELLO); ft.run(10);
        assert.strictEqual(calls, 0, 'ohne Startanimation gerechnet');
        k.close(); k2.close();
    } finally { I.logoFrames = orig; }
});
(SHADER_READY ? check : pending)('Startanimation: Logo-Bilder im Emblem-Rechteck, Zeigerausschlag nur im Stand, Abbruch beim Losfahren', () => {
    const I = require(path.join(APP, 'intro')), E = require(path.join(APP, 'emblem'));
    const clk = { t: 9e6 }, q = [];
    const timer = {
        set: (fn, ms) => { const t = { fn, at: clk.t + ms }; q.push(t); return t; },
        clear: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); },
        every: (fn, ms) => { const t = { fn, every: ms }; q.push(t); return t; },
        stop: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); },
    };
    // alle Zeitgeber bis t abarbeiten (Takte je every)
    const run = (ms, step) => { const end = clk.t + ms; while (clk.t < end) { clk.t += step || 50; q.slice().forEach((t) => { if (t.every) t.fn(); else if (t.at <= clk.t) { q.splice(q.indexOf(t), 1); t.fn(); } }); } };
    const o = { rpmMax: 6, redline: 5, bg: false, smooth: 'anim', emblem: true, shift: 'flash', fit: { scale: 116, x: 0, y: 0 } };
    const log = { info() {}, warn() {}, error() {}, debug() {} };
    const k = new Cl.Kombi({ log, app: 'm_cluster_test', opts: () => o, clock: () => clk.t, timer });
    k.show(true, true, 'full');                      // vor der Verbindung: wartet bis zum Anlegen
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    const em = cr.msgs.filter((m) => m.op === 'image')[1], e = E.load(), fxR = cr.msgs.filter((m) => m.op === 'effect')[1].ref;
    assert(k.introState() && k.introState().kind === 'full', 'Startanimation nach dem Anlegen nicht gestartet');
    // Meldungen des Autos im Stand warten; die Zeiger laufen zum Ende (Drehzahl-Winkel kleiner als bei 0)
    k.update({ speed: 0, rpm: 800 }, 'live');
    run(I.T.up);
    const angR = () => lastAngle(cr.msgs, fxR, 'R');
    assert(Math.abs(angR() - Gm.angleOf(1, 'rpm')) < 3, 'Zeiger nicht am Ende: ' + angR());
    // oben (über dem Schaltpunkt): die Schaltanzeige ganz und rot, ohne Blinken
    const fxS = cr.msgs.filter((m) => m.op === 'effect' && /u_lit/.test(m.o.fs))[0].ref, uS = (nm) => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === fxS && m.name === nm).map((m) => m.v[0]);
    assert(uS('u_lit').indexOf(5) >= 0 && uS('u_red').indexOf(1) >= 0, 'Schaltanzeige oben nicht ganz und rot: ' + uS('u_lit') + ' / ' + uS('u_red'));
    assert(uS('u_on').every((v) => v === 1), 'Schaltanzeige blinkt in der Startanimation');
    // Logo: Bilder in Emblemgröße, am Ende genau das Emblem, Bildrate zurück
    const px = cr.msgs.filter((m) => m.op === 'pixels' && m.ref === em.ref);
    assert(px.length >= 10, 'zu wenige Logo-Bilder: ' + px.length);
    px.forEach((m) => assert.strictEqual(m.n, e.w * e.h * 4));
    run(I.T.total);
    assert.strictEqual(k.introState(), null, 'Startanimation endet nicht');
    assert.strictEqual(q.length, 0, 'Zeitgeber übrig');
    assert(Math.abs(angR() - Gm.angleOf(800 / 6000, 'rpm')) < 2, 'nicht zurück auf dem echten Wert: ' + angR());
    assert.strictEqual(uS('u_lit').pop(), 0, 'Schaltanzeige leuchtet nach der Startanimation'); assert.strictEqual(uS('u_red').pop(), 0);
    const lastPx = cr.layers.get(em.ref).px; assert(lastPx.equals(e.pixels), 'Emblem nach der Animation nicht wie vorher');
    assert(cr.msgs.filter((m) => m.op === 'set' && m.ref === em.ref).some((m) => m.o.fps === 1));
    // losfahren bricht ab: sofort echte Werte, Emblem ruhig
    k.playIntro('full'); run(200);
    cr.msgs.length = 0; clk.t += 50; k.update({ speed: 20, rpm: 1500 }, 'live');
    assert.strictEqual(k.introState(), null, 'beim Losfahren nicht abgebrochen'); assert.strictEqual(q.filter((t) => t.every !== Cl.FRAME_MS).length, 0);
    run(1000); assert.strictEqual(q.length, 0, 'Takt der Zeiger läuft weiter');
    assert(Math.abs(lastAngle(cr.msgs, fxR, 'R') - Gm.angleOf(1500 / 6000, 'rpm')) < 2, 'nicht am echten Wert: ' + lastAngle(cr.msgs, fxR, 'R'));
    assert(cr.layers.get(em.ref).px.equals(e.pixels));
    // nur Logo: keine Zeigeranimationen von ihr, Meldungen laufen weiter
    k.playIntro('logo'); cr.msgs.length = 0; run(300);
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'animate' || isNd(fxR)(m)).length, 0, 'Logo-Animation bewegt die Zeiger');
    clk.t += 50; k.update({ speed: 30, rpm: 2500 }, 'live'); run(100);
    assert(cr.msgs.some(isNd(fxR)), 'Meldungen warten bei der Logo-Animation');
    // verborgen beendet sie
    k.show(false, false); assert.strictEqual(k.introState(), null); assert.strictEqual(q.length, 0);
    // die Bilder: erstes unsichtbar, Lichtreflex heller als das Emblem, alle ohne Pixel außerhalb des Rechtecks (gleiche Größe)
    const fr = I.logoFrames(e), sum = (b) => { let n = 0; for (let i = 0; i < b.length; i += 4) n += b[i] * b[i + 3]; return n; };
    assert.strictEqual(sum(fr[0]), 0, 'erstes Bild nicht leer');
    assert(fr.some((b) => sum(b) > sum(e.pixels) * 1.05), 'kein Lichtreflex');
    assert.strictEqual(fr[fr.length - 1], e.pixels);
    assert.strictEqual(I.sweep(0, 0.2), 0); assert.strictEqual(I.sweep(I.T.up + 10, 0.2), 1); assert.strictEqual(I.sweep(I.T.sweep, 0.2), null);
    assert(Math.abs(I.sweep(I.T.sweep - 1, 0.2) - 0.2) < 0.01);
});
check('Startanimation nebenbei (seit 1.9.7): Logo-Bilder in Zeitscheiben, gleiche Pixel; ihr Start rechnet den Rest, Schließen bricht ab', () => {
    const I = require(path.join(APP, 'intro')), E = require(path.join(APP, 'emblem')), load = E.load, e0 = load();
    const fresh = () => ({ w: e0.w, h: e0.h, pixels: Buffer.from(e0.pixels) });     // eigenes Emblem: noch nicht gerechnet
    const N = Math.ceil(I.T.logo / I.T.frame) + 1;
    const same = (list, e, what) => { assert.strictEqual(list.length, N, what); list.forEach((b, i) => assert(b.equals(I.logoFrame(e, i * I.T.frame)), what + ': Bild ' + i + ' anders')); };
    try {
        // Generator: dieselben Bilder wie am Stück, in vielen Stücken, danach im Speicher
        const e = fresh(), g = I.logoFramesG(e);
        let steps = 0, r = g.next();
        while (!r.done) { steps++; r = g.next(); }
        same(r.value, e, 'Generator');
        assert(steps >= N * Math.floor(e.h / I.ROWS), 'nur ' + steps + ' Stücke');
        assert.strictEqual(I.logoReady(e), r.value); assert.strictEqual(I.logoFrames(e), r.value);
        // in der Kombi: erst die Bilder der Anzeige (1.9.6), dann ein Job für die Startanimation, verborgen
        const build = (extra) => { const w = kombiWith({}, { t: 1e6 }, extra); w.k.prepare(); const cr = ClientMod.ClusterRender.last; cr.hello(HELLO); return w; };
        const one = (w, j) => { const t = w.k[j].t; w.q.splice(w.q.indexOf(t), 1); t.fn(); };
        const imgs = (w) => { while (w.k.job) one(w, 'job'); };
        let em = fresh(); E.load = () => em;
        const a = build({ sliceMs: 1 }); imgs(a);
        assert(a.k.refs && a.k.logoJob && !I.logoReady(em), 'kein Job für die Startanimation');
        let n = 0;
        while (a.k.logoJob && n < 100000) { one(a, 'logoJob'); n++; }
        same(I.logoReady(em) || [], em, 'in Scheiben');
        const done = a.logs.filter((m) => /Startanimation vorab gerechnet/.test(m));
        assert(done.length === 1 && +/in (\d+) Scheiben/.exec(done[0])[1] >= 2, a.logs.filter((m) => /Startanimation/.test(m)).join(' | '));
        a.k.show(true, true, 'full');
        assert(a.k.intro && a.k.intro.frames === I.logoReady(em), 'Animation ohne die gerechneten Bilder');
        // Start der Animation mitten im Rechnen: der Rest am Stück, der Job ist weg, alle Bilder da
        em = fresh();
        const b = build({ sliceMs: 1 }); imgs(b); one(b, 'logoJob'); one(b, 'logoJob');
        b.k.show(true, true, 'full');
        assert(!b.k.logoJob, 'Job läuft nach dem Start weiter');
        assert(b.k.intro && b.k.intro.frames === I.logoReady(em), 'Bilder beim Start nicht fertig');
        same(b.k.intro.frames, em, 'Rest am Stück');
        // Schließen mitten im Rechnen: nichts rechnet weiter
        em = fresh();
        const c = build({ sliceMs: 1 }); imgs(c); one(c, 'logoJob'); c.k.close();
        assert(!c.k.logoJob, 'Job nach dem Schließen'); c.run(1000);
        assert.strictEqual(I.logoReady(em), null, 'nach dem Schließen weitergerechnet');
        // ohne sliceMs wie bis 1.9.6: ein Zeitgeber rechnet am Stück
        em = fresh();
        const d = build({});
        assert(d.k.logoJob && !d.k.logoJob.gen, 'ohne Zeitscheiben anders als bisher'); d.run(0);
        assert(!d.k.logoJob && I.logoReady(em), 'nicht gerechnet');
        [a, b, d].forEach((w) => w.k.close());
    } finally { E.load = load; }
});
check('Flüssig: Zeigerverlauf einer Fahrt bei 60 Bildern/s (Renderer-Modell, m_cluster_perf.js)', () => {
    const Perf = require(path.join(ROOT, 'kit', 'tools', 'm_cluster_perf.js'));
    const sc20 = { seconds: 46, period: { rpm: 50, speed: 50 }, jitter: 8, bunch: 0.05 };
    const sc10 = { seconds: 46, period: { rpm: 100, speed: 100 }, jitter: 10, bunch: 0 };
    const a = Perf.run(sc20, 12345, { smooth: 'anim' }), d = Perf.run(sc20, 12345, { smooth: 'direct' }), t = Perf.run(sc10, 777, { smooth: 'anim' });
    ['R', 'L'].forEach((s) => {
        assert(a[s].stallPct < 5, s + ': Zeiger stockt in ' + a[s].stallPct + ' % der Bilder');
        assert(a[s].jumpPct < 2, s + ': Sprünge in ' + a[s].jumpPct + ' % der Bilder');
        // seit 1.7.5 kommt der Zeiger mit dem Trend am Ziel an (motion.js): ruhiger (Ruck 0,69 statt 0,9), dafür etwa 20 ms mehr Verzug
        assert(a[s].lagMs <= 120, s + ': Verzug ' + a[s].lagMs + ' ms');
        assert(a[s].seamDeg < 0.5, s + ': Ansatz ' + a[s].seamDeg + '°');
        assert(t[s].stallPct < 5 && t[s].lagMs <= 220, s + ' bei 10 Hz: ' + JSON.stringify(t[s]));
    });
    // selten meldendes Auto (5 bzw. 3 neue Werte je Sekunde, wie es der G42 wohl tut): der Zeiger bleibt in Bewegung und ruckt
    // nicht (1.3.0 stand hier in 17 bzw. 51 % der Bilder, Ruck 0,8)
    const s5 = Perf.run({ seconds: 46, period: { rpm: 200, speed: 200 }, jitter: 20, bunch: 0.03 }, 99, { smooth: 'anim' });
    const s3 = Perf.run({ seconds: 46, period: { rpm: 333, speed: 333 }, jitter: 40, bunch: 0.03 }, 98, { smooth: 'anim' });
    assert(s5.R.stallPct < 8 && s5.R.jerk < 0.6, 'bei 5 Hz: ' + JSON.stringify(s5.R));
    assert(s3.R.stallPct < 15 && s3.R.jerk < 0.5, 'bei 3 Hz: ' + JSON.stringify(s3.R));
    assert(a.R.jerk < 0.8, 'Ruck bei 20 Hz: ' + a.R.jerk);
    // wie im Auto gemessen (Drehzahl etwa alle 120 ms, Protokoll 1.4.3): gleichmäßig (seit 1.5.0 setzt die App die Zeiger
    // im eigenen Takt, 16 ms gegen 60 Bilder/s des Modells: etwas Ruck durch das Raster, 0,58; 1.4.3 im Modell 0,49, im
    // Auto aber ruckelig)
    const s8 = Perf.run({ seconds: 46, period: { rpm: 118, speed: 118 }, jitter: 25, bunch: 0.03 }, 4242, { smooth: 'anim' });
    // seit 1.7.5 (Trend, motion.js): Ruck 0,51 statt 0,58, dafür etwa 45 ms mehr Verzug und ein paar Bilder mehr, in denen
    // der Zeiger hinter der Wahrheit zurückbleibt
    assert(s8.R.jerk < 0.55 && s8.R.stallPct < 7 && s8.R.lagMs <= 270, 'bei 120 ms: ' + JSON.stringify(s8.R));
    // wie im Auto 1.4.x: Drehzahl alle 110 ms, Tempo alle 20 ms; "Direkt" war dort besser als die Animationen. Der Takt
    // muss viel ruhiger sein als "Direkt"
    const car = { seconds: 46, period: { rpm: 110, speed: 20 }, jitter: 10, bunch: 0.03 };
    const ca = Perf.run(car, 4243, { smooth: 'anim' }), cd = Perf.run(car, 4243, { smooth: 'direct' });
    ['R', 'L'].forEach((s) => assert(ca[s].jerk < cd[s].jerk / 3 && ca[s].stallPct < 5, s + ' wie im Auto: Takt ' + JSON.stringify(ca[s]) + ', direkt ' + JSON.stringify(cd[s])));
    assert(d.R.stallPct > 30, 'Vergleich "direkt" stockt nicht? ' + d.R.stallPct);
    // höchstens ein u_nd je Zeiger und Takt (2 x 62/s), nicht noch eines je Meldung
    assert(a.cmdsPerS < 130, 'zu viele Befehle an den Renderer: ' + a.cmdsPerS + '/s');
});
check('Zeiger: liegt wie die grauen Linien von den großen Strichen zu ihren Ziffern (1.5.0)', () => {
    const ang = (u) => Math.atan2(u[1], u[0]) * 180 / Math.PI, wrap = (x) => ((x % 360) + 540) % 360 - 180;
    [['L', 'speed', 8], ['R', 'rpm', 6], ['R', 'rpm', 8]].forEach((c) => {
        const side = c[0], scale = c[1], maxK = c[2], byLabel = {}, ticks = side === 'R' ? Gm.rpmTicks(maxK) : Gm.speedTicks();
        Gm.labels(scale, maxK).forEach((l) => { byLabel[l.label] = l; });
        let prev = null, n = 0;
        ticks.forEach((t) => {
            if (!t.major || !byLabel[t.label]) return;
            // wie art.js: Kerbe an der Innenlinie, Spitze 6,5 px nach innen, Linie zur Mitte der Ziffer
            const a = Gm.angleOf(t.f, scale), p = Gm.at(a, Gm.rc(a, side) - Gm.RIM, side), u = Gm.toPivot(p, side);
            const tip = [p[0] + u[0] * 6.5, p[1] + u[1] * 6.5], lc = byLabel[t.label].c;
            // bei 0 seit 1.7.6 steil nach oben, leicht zur Skala hin (links -66°, rechts gespiegelt), nicht schräg zur Ziffer
            let want = t.label === '0' ? (side === 'R' ? -114 : -66) : Math.atan2(lc[1] - tip[1], lc[0] - tip[0]) * 180 / Math.PI;
            const g = View.needleGeom(side, a, maxK);
            if (prev) want = prev.d + wrap(want - prev.d);
            assert(Math.abs(wrap(ang(g.u) - want)) < 0.5, side + ' ' + t.label + ': Zeiger ' + ang(g.u).toFixed(1) + '°, Linie ' + want.toFixed(1) + '°');
            // zwischen zwei Strichen gleitend dazwischen
            if (prev) {
                const mid = View.needleGeom(side, (prev.a + a) / 2, maxK), lo = Math.min(prev.d, want), hi = Math.max(prev.d, want);
                const m = prev.d + wrap(ang(mid.u) - prev.d);
                assert(m >= lo - 0.5 && m <= hi + 0.5, side + ' zwischen ' + prev.label + ' und ' + t.label + ': ' + m.toFixed(1));
            }
            prev = { a, d: want, label: t.label }; n++;
        });
        assert(n >= 6, side + ': nur ' + n + ' Striche');
        // der Fuß liegt im Winkel des Zeigers (daraus rechnet der Shader das Band)
        [0, 0.3, 0.77, 1].forEach((f) => { const v = Sh.needle(side, f, maxK); assert(Math.abs(footAngle(v.u_nd, side) - v.u_na[0]) < 1e-6); });
    });
});
check('Abdeckung: unten von 0 bis hinter "km/h" bis auf BMWs untere Linie (nichts Altes schaut heraus, 1.5.0)', () => {
    const inside = (q, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    ['L', 'R'].forEach((side) => {
        const cv = Gm.coverM(side), B = Gm.BOTTOM[side], x1 = cv[0][0];
        // bis 4 px unter die Linie (CUT), und der gerade Teil unten reicht bis an die Kante hinter "km/h"
        assert(Math.abs(Math.max.apply(null, cv.map((p) => p[1])) - (B - Gm.CUT)) < 0.01, side + ': endet nicht 4 px unter der Linie');
        assert(x1 > 600 && x1 < 700, side + ': Ende unten bei x ' + x1);
        // 1.4.x endete die Deckfläche 8 px darüber: dort schauten BMWs kleine Striche und der rote Ruhezeiger heraus
        for (let x = 490; x < x1 - 2; x += 4) [2, 5, 8].forEach((dy) => assert(inside([x, B - dy], cv), side + ': (' + x + ', ' + (B - dy) + ') nicht abgedeckt'));
    });
});
check('Zwischenspeicher der Bilder: einmal rechnen, danach lesen; neue Zeichnung oder Skala rechnet neu', () => {
    const dir = path.join(TMP, 'cache-' + Date.now()), log = { info() {}, warn(m) { throw new Error(m); }, error() {}, debug() {} };
    fs.mkdirSync(dir);
    const o = { rpmMax: 6, redline: 5, emblem: true, fit: { scale: 116, x: 0, y: 0 } };
    let n = 0;
    const make = () => { n++; return { w: 3, h: 2, pixels: Buffer.from([1, 2, 3, 4, 5, n]) }; };
    const c1 = new Cl.FieldCache(dir, log), r1 = c1.get('mask', 'L', o, make);
    assert.strictEqual(n, 1);
    const c2 = new Cl.FieldCache(dir, log), r2 = c2.get('mask', 'L', o, make);
    assert.strictEqual(n, 1, 'nicht aus dem Zwischenspeicher');
    assert(r2.pixels.equals(r1.pixels) && r2.w === 3 && r2.h === 2, 'anders gelesen als geschrieben');
    assert.strictEqual(c2.summary(), 'Bilder 1 gespeichert, 0 neu gerechnet');
    c2.get('band', 'L', o, make); c2.get('mask', 'R', o, make); c2.get('mask', 'L', Object.assign({}, o, { rpmMax: 7 }), make);
    assert.strictEqual(n, 4, 'Art, Seite oder Skala nicht im Schlüssel');
    // andere Zeichen-Dateien (Update der App): neu rechnen
    const c3 = new Cl.FieldCache(dir, log); c3.print = 'anders'; c3.get('mask', 'L', o, make);
    assert.strictEqual(n, 5, 'nach einem Update der Zeichnung nicht neu gerechnet');
    // kaputte Datei (abgebrochen geschrieben): neu rechnen, nicht falsch anzeigen
    const f = c1.file('mask', 'L', o); fs.writeFileSync(f, fs.readFileSync(f).slice(0, 10));
    const r4 = new Cl.FieldCache(dir, log).get('mask', 'L', o, make);
    assert.strictEqual(n, 6); assert.strictEqual(r4.pixels.length, 6);
    // höchstens KEEP Dateien
    const c5 = new Cl.FieldCache(dir, log); c5.KEEP = 3;
    for (let i = 0; i < 5; i++) c5.get('mask', 'L', Object.assign({}, o, { fit: { scale: 100 + i, x: 0, y: 0 } }), make);
    assert(fs.readdirSync(path.join(dir, 'fields')).length <= 3, 'alte Dateien bleiben liegen');
    // ohne Schreibrecht: nur Warnung, das Bild kommt trotzdem
    let warned = '';
    const bad = new Cl.FieldCache(path.join(TMP, 'gibt-es-nicht', 'tief'), { warn(m) { warned = m; } });
    assert.strictEqual(bad.get('mask', 'L', o, make).w, 3); assert(/Zwischenspeicher/.test(warned), 'keine Warnung');
});
check('Kombi: im Kombi mit Zwischenspeicher gleich wie ohne, beim zweiten Mal ohne Rechnen', () => {
    const dir = path.join(TMP, 'kcache-' + Date.now()); fs.mkdirSync(dir);
    const px = (msgs) => msgs.filter((m) => m.op === 'pixels').map((m) => m.n);
    const build = (cacheDir) => { const clk = { t: 1e6 }, w = kombiWith({}, clk, cacheDir ? { cacheDir } : null); w.k.prepare(); const cr = ClientMod.ClusterRender.last; cr.hello(HELLO); return { w, cr }; };
    const a = build(null), b = build(dir), c = build(dir);
    assert.deepStrictEqual(px(b.cr.msgs), px(a.cr.msgs));
    assert.deepStrictEqual(px(c.cr.msgs), px(a.cr.msgs));
    a.cr.layers.forEach((l, ref) => { if (l.kind === 'asset') { const lc = c.cr.layers.get(ref); assert(lc && lc.px.equals(l.px), 'Bild ' + ref + ' aus dem Zwischenspeicher anders'); } });
    assert(c.w.logs.some((m) => /Bilder 4 gespeichert, 0 neu gerechnet/.test(m)), 'zweites Mal gerechnet: ' + c.w.logs.filter((m) => /Bilder/.test(m)));
    // prepare legt verborgen an (beim Start der App), show zeigt dann ohne Anlegen
    assert(c.cr.msgs.filter((m) => m.op === 'effect').every((m) => m.o.visible === false), 'beim Vorbereiten sichtbar');
    c.cr.msgs.length = 0; c.w.k.show(true);
    assert.strictEqual(c.cr.msgs.filter((m) => m.op === 'effect' || m.op === 'pixels').length, 0, 'beim Zeigen neu angelegt');
    assert(c.cr.msgs.some((m) => m.op === 'set' && m.o.visible === true), 'nicht gezeigt');
});
check('Bilder nebenbei (seit 1.9.6): in Zeitscheiben gerechnet, gleiche Pixel, erst danach angelegt; Zeigen wartet, Schließen bricht ab', () => {
    const px = (msgs) => msgs.filter((m) => m.op === 'pixels').map((m) => m.n);
    const build = (o, extra) => { const clk = { t: 1e6 }, w = kombiWith(o, clk, extra); w.k.prepare(); const cr = ClientMod.ClusterRender.last; cr.hello(HELLO); return { w, cr }; };
    // eine Scheibe des Jobs (run(0) liefe alle durch: jede Scheibe stellt sich auf 0 ms)
    const slice = (w) => { const t = w.k.job.t; w.q.splice(w.q.indexOf(t), 1); t.fn(); };
    ['off', 'always'].forEach((map) => {
        const o = { map, widgets: 'off' }, a = build(o), b = build(o, { sliceMs: 1 });
        // nach dem Verbinden: noch nichts angelegt, ein Job läuft (je Scheibe ein Zeitgeber auf 0 ms)
        assert(!b.w.k.refs && b.w.k.job, map + ': gleich angelegt');
        assert.strictEqual(px(b.cr.msgs).length, 0, map + ': Bilder vor dem Rechnen geschickt');
        // (mit Karte "überall" nicht gezeigt: gezeigt schickt sie die Maske der M-Anzeige statt BMWs, andere Pixel)
        if (map === 'off') b.w.k.show(true, true);
        assert(!b.cr.msgs.some((m) => m.op === 'effect'), map + ': beim Zeigen angelegt, bevor die Bilder da sind');
        let slices = 0;
        while (b.w.k.job && slices < 100000) { slice(b.w); slices++; }
        assert(b.w.k.refs, map + ': nach dem Rechnen nicht angelegt');
        assert.deepStrictEqual(px(b.cr.msgs), px(a.cr.msgs), map + ': andere Bilder');
        a.cr.layers.forEach((l, ref) => { if (l.kind === 'asset') { const lb = b.cr.layers.get(ref); assert(lb && lb.px.equals(l.px), map + ': Bild ' + ref + ' anders'); } });
        const done = b.w.logs.filter((m) => /Bilder nebenbei gerechnet/.test(m));
        assert.strictEqual(done.length, 1, map + ': ' + b.w.logs.filter((m) => /Bilder/.test(m)));
        assert(+/in (\d+) Scheiben/.exec(done[0])[1] >= 20, map + ': zu wenig Scheiben: ' + done[0]);
        // das Zeigen von vorhin gilt: sichtbar angelegt; gerechnete Bilder danach freigegeben
        if (map === 'off') assert(b.cr.msgs.some((m) => m.op === 'effect' && m.o.visible === true), map + ': nicht sichtbar angelegt');
        assert.strictEqual(Object.keys(b.w.k.pre).length, 0, map + ': Bilder bleiben im Speicher');
    });
    // Schließen mitten im Rechnen: der Job ist weg, nichts wird mehr angelegt
    const c = build({}, { sliceMs: 1 });
    slice(c.w); slice(c.w); c.w.k.close();
    assert(!c.w.k.job, 'Job läuft nach dem Schließen weiter'); c.w.run(1000);
    assert(!c.cr.msgs.some((m) => m.op === 'effect'), 'nach dem Schließen angelegt');
    // mit Zwischenspeicher: beim zweiten Mal ohne Job sofort angelegt
    const dir = path.join(TMP, 'kslice-' + Date.now()); fs.mkdirSync(dir);
    const d1 = build({}, { sliceMs: 1, cacheDir: dir });
    while (d1.w.k.job) d1.w.run(0);
    assert(d1.w.logs.some((m) => /Bilder 0 gespeichert, 4 neu gerechnet/.test(m)), d1.w.logs.filter((m) => /Bilder/.test(m)).join(' | '));
    const d2 = build({}, { sliceMs: 1, cacheDir: dir });
    assert(d2.w.k.refs && !d2.w.k.job, 'mit Zwischenspeicher nicht sofort angelegt');
    assert(d2.w.logs.some((m) => /Bilder 4 gespeichert, 0 neu gerechnet/.test(m)), d2.w.logs.filter((m) => /Bilder/.test(m)).join(' | '));
    // andere Skala während des Rechnens: was fehlt, rechnet ein neuer Job (nicht am Stück in _build)
    let scale = 116;
    const e = build({}, { sliceMs: 1, opts: () => ({ rpmMax: 8, redline: 7, bg: false, smooth: 'anim', emblem: true, fit: { scale, x: 0, y: 0 } }) });
    slice(e.w); scale = 110;
    while (e.w.k.job) e.w.run(0);
    assert(e.w.k.refs, 'nach Wechsel nicht angelegt');
    assert.strictEqual(e.w.logs.filter((m) => /rechne \d+ Bilder nebenbei/.test(m)).length, 2, e.w.logs.filter((m) => /Bilder/.test(m)).join(' | '));
});
check('Bilder in Stücken (seit 1.9.6): Generator gleich wie am Stück; Flächen in Streifen gleich wie in einem Zug', () => {
    const Art = require(path.join(APP, 'art')), o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true };
    [['mask', 'L'], ['band', 'R'], ['veil', 'L'], ['bmwmask', 'C']].forEach((n) => {
        const g = F.make(n[0], n[1], o); let steps = 0, r = g.next();
        while (!r.done) { steps++; r = g.next(); }
        const whole = n[0] === 'bmwmask' ? F.bmwMask() : n[0] === 'mask' ? F.mask(n[1], o) : n[0] === 'band' ? F.band(n[1], o) : F.veil(n[1], o);
        assert(r.value.pixels.equals(whole.pixels), n.join(' ') + ': anders');
        if (n[0] !== 'bmwmask') assert(steps >= 20, n.join(' ') + ': nur ' + steps + ' Schritte');
    });
    const { Canvas } = require(path.join(ROOT, 'kit', 'runtime', 'canvas'));
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 20; n++) {
        const pts = []; for (let i = 0; i < 12; i++) pts.push([rnd() * 300 - 20, rnd() * 260 - 20]);
        const a = new Canvas(260, 220), b = new Canvas(260, 220), L = Art.later(b);
        a.clear([0, 0, 0, 255]); b.clear([0, 0, 0, 255]);
        a.fill(pts, [200, 120, 40, 200]); L.fill(pts, [200, 120, 40, 200]);
        assert(L.ops.length > 2, 'nicht in Streifen');
        Art.run(Art.replay(L));
        assert(Buffer.from(a.d.buffer).equals(Buffer.from(b.d.buffer)), 'Fläche ' + n + ' in Streifen anders');
    }
});
check('Kartenmodus: Seitenfläche innen durchsichtig, an den Ziffern deckend mit kurzem Schatten (art.veil)', () => {
    const Art = require(path.join(APP, 'art')), M = Gm.MAP_RECT, V = Art.VEIL;
    ['L', 'R'].forEach((side) => {
        const o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true }, R = Gm.screenRect(side, o).scr, t = Gm.place(side, o);
        const v = F.veil(side, o), at = (sx, sy) => v.pixels[(Math.round(sy) - R.y) * v.w + (Math.round(sx) - R.x)];
        const scr = (p) => [p[0] * t.s + t.tx, p[1] * t.s + t.ty];
        assert.strictEqual(v.w, R.w); assert.strictEqual(v.pixels.length, R.w * R.h);
        // innen in der Seitenfläche (Sichel): große freie Fläche, nur im Kartenfenster
        const win = Gm.mapWindow(o);
        const inPoly = (q, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
        let n = 0, sx = 0, sy = 0;
        for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.pixels[y * v.w + x] === 0) {
            const X = x + R.x + 0.5, Y = y + R.y + 0.5;
            assert(inPoly([X, Y], win), side + ': durchsichtig außerhalb des Kartenfensters (' + X + ', ' + Y + ')');
            n++; sx += X; sy += Y;
        }
        assert(n > 15000, side + ': zu wenig durchsichtig: ' + n + ' px');
        const c = [sx / n, sy / n];
        // Ring, Ziffern: deckend
        assert.strictEqual(at(R.x + 2, R.y + 2), 255);
        Gm.labels(side === 'R' ? 'rpm' : 'speed', 6).forEach((l) => { const q = scr(l.c); if (q[0] > R.x && q[0] < R.x + R.w && q[1] > R.y && q[1] < R.y + R.h) assert.strictEqual(at(q[0], q[1]), 255, side + ' Ziffer ' + l.label + ' nicht deckend'); });
        // unter dem Rand der Karte (y > 616): deckend, dort ist keine Karte
        for (let x = R.x; x < R.x + R.w; x += 7) for (let y = M.y + M.h; y < R.y + R.h; y += 3) assert.strictEqual(at(x, y), 255, side + ': (' + x + ', ' + y + ') unter der Karte durchsichtig');
        // von innen zum Ring hin: nie heller werdend, Schatten höchstens hold + fade (+ Kantenglättung) breit, dann deckend
        // (seit 1.7.7: 254 = deckend und schwarz, 255 = deckend wie gezeichnet)
        const y = Math.round(c[1]), dir = side === 'L' ? -1 : 1;
        let x = Math.round(c[0]);
        while (at(x, y) === 0) x += dir;
        const x0 = x;
        for (; at(x, y) < 254 && x > R.x && x < R.x + R.w - 1; x += dir) assert(at(x + dir, y) >= at(x, y), side + ': Schatten nicht stetig bei x ' + x);
        assert(at(x0, y) < 254 * V.peak, side + ': kein Schatten');
        assert(Math.abs(x - x0) <= Math.ceil((V.hold + V.fade) * t.s) + 3, side + ': Schatten zu breit: ' + Math.abs(x - x0) + ' px');
        // dahinter bis zum Rand am Ring schwarz (254), am Ring selbst (Schattenband) wie gezeichnet (255)
        for (; at(x, y) === 254 && x > R.x && x < R.x + R.w - 1; x += dir);
        assert.strictEqual(at(x, y), 255, side + ': am Ring nicht wie gezeichnet');
        assert(Math.abs(x - x0) > 10, side + ': zu wenig schwarze Seitenfläche: ' + Math.abs(x - x0) + ' px');
    });
    assert(V.peak < 0.9 && V.peak > 0.5 && V.fade >= 10 && V.fade <= 40, 'Schatten: ' + JSON.stringify(V));
    // der Shader nutzt u_veil nur mit u_map (ohne Karte deckend wie immer)
    const fs2 = Sh.fragment('L', {});
    assert(/uniform sampler2D u_veil/.test(fs2) && /if \(u_map > 0\.0\)/.test(fs2), 'Shader ohne Kartenmodus');
});
check('Kartenmodus (seit 1.7.7): Seitenfläche schwarz statt grau, Ziffern, Linien und Schattenband bleiben', () => {
    const Art = require(path.join(APP, 'art'));
    const o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true };
    // der Shader macht genau das Grau der Seitenfläche schwarz (u_veil unter 255, Maske höchstens PANEL.max)
    const fs = Sh.fragment('L', o);
    assert(/vec3 col = vec3\(art \* \(1\.0 - dark\)\)/.test(fs), 'Grau nicht abgedunkelt');
    assert(/step\(254\.5, vt\)/.test(fs) && fs.indexOf(String((Art.PANEL.max + 0.5) / 255).slice(0, 6)) > 0, 'Marke oder Grenze fehlt');
    // nachgerechnet wie im Shader, je Seite: deckende Stellen der Seitenfläche werden schwarz, Ziffern und Linien bleiben
    const dark = (vt, art, m) => m * (vt < 254.5 ? 1 : 0) * (art < (Art.PANEL.max + 0.5) / 255 ? 1 : 0);
    ['L', 'R'].forEach((side) => {
        const v = F.veil(side, o), mk = F.mask(side, o);
        let grey = 0, black = 0, lit = 0;
        for (let i = 0; i < v.pixels.length; i++) {
            const art = mk.pixels[i] / 255, vt = v.pixels[i];
            if (vt !== 254 || art < 1.5 / 255) continue;
            const col = art * (1 - dark(vt, art, 1));
            if (mk.pixels[i] <= Art.PANEL.max) { grey++; if (col === 0) black++; } else if (col !== art) lit++;
        }
        assert(grey > 2000 && black === grey, side + ': Seitenfläche nicht schwarz (' + black + ' von ' + grey + ')');
        // ohne Karte (u_map 0) bleibt alles wie gezeichnet
        assert.strictEqual(dark(254, 20 / 255, 0), 0);
        // was heller als die Fläche ist (Linien, Ziffern), bleibt wie gezeichnet
        assert.strictEqual(lit, 0, side + ': helle Zeichnung abgedunkelt');
        // wo die Karte ganz zu sehen ist, ist unsere Fläche überall durchsichtig, auch unten, wo das Fenster unter der
        // Seitenfläche in die Deckfläche reicht (sonst deckte sie dort die Karte mit einer Kante)
        const mm = Art.mapMask(o), R = Gm.screenRect(side, o).scr;
        let full = 0, hidden = 0, below = 0, edge = 0;
        for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) {
            const cov = Art.mapCover(mm, x + R.x + 0.5, y + R.y + 0.5), i = y * R.w + x;
            // unten (unter der Seitenfläche): so durchsichtig, wie die Karte dort zu sehen ist
            if (cov > 0.01 && y + R.y > 545 && mk.pixels[i] >= 1) { below++; if (v.pixels[i] > Math.round(254 * (1 - cov)) + 2) edge++; }
            if (cov < 0.999) continue;
            full++; if (v.pixels[i] > 1) hidden++;
        }
        assert(full > 20000 && hidden === 0, side + ': Karte verdeckt an ' + hidden + ' von ' + full + ' Stellen');
        assert(below > 300 && edge === 0, side + ': unten in der Deckfläche Karte verdeckt an ' + edge + ' von ' + below + ' Stellen');
    });
});
check('Kartenfenster und Maske der Karte (art.mapMask): innen ganz, außen nichts, an allen Kanten weich wie der Schatten', () => {
    const Art = require(path.join(APP, 'art')), M = Gm.MAP_RECT;
    const o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true };
    const win = Gm.mapWindow(o), m = F.mapMask(o), k = Art.MASK.scale;
    assert.deepStrictEqual([m.w, m.h], [Math.ceil(M.w / k), Math.ceil(M.h / k)]);
    // das Fenster liegt ganz im Kartenrechteck, mit Abstand zu seinem Rand (keine gerade Kartenkante zu sehen)
    win.forEach((p) => assert(p[0] > M.x + 20 && p[0] < M.x + M.w - 20 && p[1] > M.y + 20 && p[1] < M.y + M.h - 20, 'Fenster am Kartenrand: ' + p));
    const at = (X, Y) => m.pixels[Math.floor((Y - M.y) / k) * m.w + Math.floor((X - M.x) / k)];
    // Ecken des Rechtecks (außerhalb der Instrumente): keine Karte; Mitte und Mitte der Zifferblätter: ganz
    [[M.x + 4, M.y + 4], [M.x + M.w - 4, M.y + 4], [M.x + 4, M.y + M.h - 4], [M.x + M.w - 4, M.y + M.h - 4]].forEach((p) => assert.strictEqual(at(p[0], p[1]), 0, 'Ecke ' + p));
    assert.strictEqual(at(960, 340), 255, 'Mitte');
    ['L', 'R'].forEach((side) => { const t = Gm.place(side, o), q = [Gm.C[0], Gm.C[1] + 40], c = side === 'R' ? Gm.mirror(q) : q; assert.strictEqual(at(c[0] * t.s + t.tx, c[1] * t.s + t.ty), 255, side + ': Zifferblatt'); });
    // Ziffern liegen außerhalb des Fensters (die Karte nie hinter den Ziffern)
    ['L', 'R'].forEach((side) => { const t = Gm.place(side, o); Gm.labels(side === 'R' ? 'rpm' : 'speed', 6).forEach((l) => { const X = l.c[0] * t.s + t.tx, Y = l.c[1] * t.s + t.ty; if (X > M.x && X < M.x + M.w && Y > M.y && Y < M.y + M.h) assert.strictEqual(at(X, Y), 0, side + ' Ziffer ' + l.label); }); });
    // weich an allen Kanten (seit 1.7.6; bis 1.7.5 hart an den Ziffern): von der Kante nach innen stetig zunehmend, nach
    // hold + fade ganz; geprüft oben in der Mitte und außen an beiden Ovalen
    const V = Art.VEIL, s = Gm.place('L', o).s, W = Gm.WIN, reach = (V.hold + V.fade) * s;
    [[960, W.cy - W.b, 0, 1], [W.cx - W.a, W.cy, 1, 0], [1920 - W.cx + W.a, W.cy, -1, 0]].forEach((q) => {
        let last = -1;
        for (let d = -4; d < reach + 4; d += k) { const v = at(q[0] + q[2] * d, q[1] + q[3] * d); assert(v >= last, 'nicht stetig bei ' + q + ' ' + d); last = v; }
        assert.strictEqual(at(q[0] + q[2] * (reach + 4), q[1] + q[3] * (reach + 4)), 255, 'innen nicht ganz bei ' + q);
        assert.strictEqual(at(q[0] - q[2] * 4, q[1] - q[3] * 4), 0, 'außen nicht leer bei ' + q);
        assert(at(q[0] + q[2] * 2, q[1] + q[3] * 2) === 0 && at(q[0] + q[2] * reach / 2, q[1] + q[3] * reach / 2) < 250, 'Kante nicht weich bei ' + q);
    });
});
check('Kombi: Waze-Karte im Vollbild hinter den Instrumenten, nie über den Kontrollleuchten, Pause bei Check-Control', () => {
    const clk = { t: 5e6 }, o = { map: 'full' }, { k, q, run } = kombiWith(o, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const hosts = () => cr.msgs.filter((m) => m.op === 'host'), unh = () => cr.msgs.filter((m) => m.op === 'unhost');
    const mid = (msgs) => msgs.filter((m) => m.op === 'cutout' && m.id === 3).pop();
    assert.strictEqual(hosts().length, 1, 'Karte nicht angefordert');
    const h = hosts()[0].o;
    assert.strictEqual(hosts()[0].target, Cl.TARGET); assert.strictEqual(h.target, 'map');
    // Kontrollleuchten links und rechts frei, unten BMWs Leiste frei
    zonesNow().filter((z) => z.name !== 'Mitte').forEach((z) => assert(!overlap(h, z), 'Karte über ' + z.name));
    // genau wie FullView von Cockpit+: x 144-1776, y 76-616; normales Waze on Cluster (1088x480): Ausschnitt 0,50 1088x360
    assert.deepStrictEqual([h.x, h.y, h.w, h.h], [144, 76, 1632, 540], 'Lage ' + JSON.stringify(h));
    assert.deepStrictEqual([h.src_x, h.src_y, h.src_w, h.src_h], [0, 50, 1088, 360], 'Ausschnitt ' + JSON.stringify(h));
    assert(Math.abs(h.src_w / h.src_h - h.w / h.h) < 0.01 * h.w / h.h, 'verzerrt: ' + (h.src_w / h.src_h).toFixed(3) + ' gegen ' + (h.w / h.h).toFixed(3));
    assert.strictEqual(h.mask, undefined, 'Maske ohne host_mask_asset');
    // in der Mitte kein Loch in der Karte
    assert.deepStrictEqual(mid(cr.msgs).r, { w: 0, h: 0 }, 'Cut-out der Mitte schneidet in die Karte');
    // mit Karte je Seite eine dritte Textur (u_veil); die Seitenfläche bleibt deckend, bis die Karte wirklich da ist
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'bind' && m.s === 'u_veil').length, 2, 'u_veil nicht gebunden');
    const umap = () => cr.msgs.filter((m) => (m.op === 'animate' && m.o.name === 'u_map') || (m.op === 'uniform' && m.name === 'u_map')).pop();
    const umapTo = () => { const m = umap(); return !m ? null : m.op === 'uniform' ? m.v[0] : m.o.keys[m.o.keys.length - 1][1]; };
    assert.strictEqual(umapTo(), 0, 'durchsichtig, bevor die Karte da ist');
    cr.emit('target', 'panel', 'shown');
    assert(/Waze-Karte wartet/.test(k.status().text || ''), 'Status ohne Karte: ' + JSON.stringify(k.status()));
    cr.emit('hosting', 'map', { state: 'live' }); assert(/Waze-Karte im Kombi \(1088x480, ohne Zuschnitt/.test(k.status().text), JSON.stringify(k.status()));
    assert.strictEqual(umapTo(), 1, 'Karte da, Seitenfläche nicht durchsichtig');
    assert(umap().op === 'animate' && umap().o.keys[1][0] >= 300, 'nicht weich durchsichtig');
    // Karte wartet (kein Bild vom Handy): sofort wieder deckend (sonst sähe man BMWs Nadel)
    cr.emit('hosting', 'map', { state: 'waiting', reason: 'no picture' });
    assert.strictEqual(umapTo(), 0); assert(umap().o.keys[1][0] <= 1, 'nicht sofort deckend');
    cr.emit('hosting', 'map', { state: 'live' }); assert.strictEqual(umapTo(), 1);
    // neue Check-Control-Meldung: Karte weg, Mitte frei (Cut-out), nach der Pause wieder da
    cr.msgs.length = 0;
    assert.strictEqual(k.pauseMap(), true);
    assert.strictEqual(unh().length, 1, 'Karte bei Check-Control nicht weg');
    assert.strictEqual(umapTo(), 0, 'bei Check-Control nicht sofort deckend');
    assert.strictEqual(mid(cr.msgs).r.h > 0, true, 'Mitte ohne Cut-out');
    assert(/Pause/.test(k.status().text), JSON.stringify(k.status()));
    run(10000); assert.strictEqual(hosts().length, 0, 'Karte vor dem Ende der Pause zurück');
    k.pauseMap(); run(15000); assert.strictEqual(hosts().length, 0, 'zweite Meldung verlängert die Pause nicht');
    run(6000); assert.strictEqual(hosts().length, 1, 'Karte nach der Pause nicht zurück');
    assert.deepStrictEqual(mid(cr.msgs).r, { w: 0, h: 0 });
    // verborgen (BMW-Anzeige): Karte zurück in BMWs Kartenbereich, Mitte wieder mit Cut-out
    cr.msgs.length = 0; k.show(false);
    assert.strictEqual(unh().length, 1, 'Karte beim Verbergen nicht freigegeben'); assert(mid(cr.msgs).r.h > 0);
    cr.msgs.length = 0; k.show(true); assert.strictEqual(hosts().length, 1, 'Karte beim Zeigen nicht wieder da');
    // Einstellung "Aus": freigegeben
    cr.msgs.length = 0; o.map = 'off'; k.reconfigure(); assert.strictEqual(unh().length, 1); assert.strictEqual(k.mapStatus(), '');
    o.map = 'full'; k.reconfigure();
    // neu angelegt (andere Skala): die Karte kommt wieder
    cr.msgs.length = 0; o.rpmMax = 7; k.reconfigure(); assert.strictEqual(hosts().length, 1, 'nach Neuanlegen keine Karte');
    k.close(); assert.strictEqual(q.length, 0, 'Zeitgeber nach close');
    // alter Renderer ohne Hosting: nichts angefordert, Mitte normal frei, Hinweis im Status
    const k2 = kombiWith({ map: 'full' }, clk).k; k2.show(true);
    const cr2 = ClientMod.ClusterRender.last; cr2.hello(HELLO);
    assert.strictEqual(cr2.msgs.filter((m) => m.op === 'host').length, 0);
    assert(mid(cr2.msgs).r.h > 0); assert(/zu alt/.test(k2.mapStatus()));
    assert.strictEqual(k2.pauseMap(), false);
    k2.close();
    // unsere Werkzeuge (tools/, native/): Karte 1632x720 -> 1:1 (Ausschnitt y 76-616), zugeschnitten mit der Maske
    const k3 = kombiWith({ map: 'full' }, clk).k; k3.show(true);
    const cr3 = ClientMod.ClusterRender.last;
    cr3.hello({ targets: 'map:1632x720,panel:1920x720,hud:800x480', cuts: true, texts: true, hostLayers: true, hostMaskAsset: true });
    const h3 = cr3.msgs.filter((m) => m.op === 'host')[0].o;
    assert.deepStrictEqual([h3.x, h3.y, h3.w, h3.h, h3.src_x, h3.src_y, h3.src_w, h3.src_h], [144, 76, 1632, 540, 0, 76, 1632, 540], 'nicht 1:1: ' + JSON.stringify(h3));
    const ma = cr3.msgs.filter((m) => m.op === 'asset' && m.ref === h3.mask)[0];
    assert(ma, 'Maske kein Asset: ' + h3.mask);
    assert.strictEqual(ma.o.target, Cl.TARGET); assert.strictEqual(ma.o.format, 'r8'); assert.strictEqual(ma.o.sampling, 'bilinear');
    assert.deepStrictEqual([ma.o.w, ma.o.h], [816, 270]);
    assert(cr3.msgs.some((m) => m.op === 'pixels' && m.ref === h3.mask), 'Maske ohne Pixel');
    assert.strictEqual(cr3.msgs.filter((m) => m.op === 'bind' && m.a === h3.mask).length, 0, 'Maske an eine Ebene gebunden');
    cr3.emit('target', 'panel', 'shown'); cr3.emit('hosting', 'map', { state: 'live' });
    assert(/Waze-Karte im Kombi \(1632x720\)/.test(k3.status().text), JSON.stringify(k3.status()));
    // die App Cockpit+ hat die Fläche: Hinweis
    cr3.emit('target', 'panel', 'waiting', 'id7_cockpit_plus');
    assert(/Cockpit\+.*deinstallieren/.test(k3.status().text), JSON.stringify(k3.status()));
    k3.close();
});
/* ---------- 1.7.0: Zusatzanzeigen und Karte überall ---------- */
const Info = require(path.join(APP, 'info'));
const Wg = require(path.join(APP, 'widgets'));
check('Zusatzwerte (info.js): Reichweite, Schnitt, Außentemperatur, Reifendruck, Musik aus BMWs Feldern', () => {
    assert.strictEqual(Info.rangeOf({ range: 412 }), 412); assert.strictEqual(Info.rangeOf({ range: 4095 }), null);
    assert(Math.abs(Info.consumptionOf({ consumptionAverage1BC1: 63, statusUnitOfMeasurementConsumptionBC: 1 }) - 6.3) < 1e-9);
    assert(Math.abs(Info.consumptionOf({ consumptionAverage1BC1: 400, statusUnitOfMeasurementConsumptionBC: 3 }) - 5.88) < 0.01, 'mpg US');
    assert.strictEqual(Info.consumptionOf({ consumptionAverage1BC1: 63, statusUnitOfMeasurementConsumptionBC: 7 }), null);
    assert(Math.abs(Info.avgSpeedOf({ speedAverage1BC1: 543 }) - 54.3) < 1e-9);
    assert.strictEqual(Info.outsideOf({ temperatureExterior: 105 }), 12.5);
    // Reifendruck in der Einheit des Autos (x 0,1): bar, psi, kPa -> bar
    assert(Math.abs(Info.barOf(24) - 2.4) < 1e-9); assert(Math.abs(Info.barOf(348) - 2.4) < 0.01); assert(Math.abs(Info.barOf(2400) - 2.4) < 1e-9);
    assert.strictEqual(Info.barOf(0), null); assert.strictEqual(Info.tyresOf({}), null);
    // Solldruck (seit 1.9.6): 65535 = kein Wert; die Skala, die zum Istdruck passt (kalt etwas unter warm)
    assert.strictEqual(Info.targetRawOf({ targetPressureTyreFLH: 65535, targetPressureTyreFRH: 65535, targetPressureTyreRLH: 65535, targetPressureTyreRRH: 65535 }), null);
    const ist = { fl: 2.4, fr: 2.4, rl: 2.5, rr: 2.5 }, raw = (a, b) => Info.targetRawOf({ targetPressureTyreFLH: a, targetPressureTyreFRH: a, targetPressureTyreRLH: b, targetPressureTyreRRH: b });
    const T = (r) => { const t = Info.targetOf(r, ist); return t && [t.fl, t.rl, t.scale].join(' '); };
    assert.strictEqual(T(raw(230, 250)), '2.3 2.5 0,01 bar (kPa)');
    assert.strictEqual(T(raw(23, 25)), '2.3 2.5 0,1 bar');
    assert.strictEqual(T(raw(2300, 2500)), '2.3 2.5 mbar');
    assert.strictEqual(T(raw(334, 363)), '2.3 2.5 0,1 psi');
    assert.strictEqual(T(raw(9, 9)), null, 'passt zu keiner Skala');
    assert.strictEqual(Info.targetOf(raw(230, 250), null), null, 'ohne Istdruck');
    const tl = Info.targetOf(Info.targetRawOf({ targetPressureTyreFLH: 230, targetPressureTyreRRH: 65535 }), ist);
    assert.strictEqual(tl.fl, 2.3); assert.strictEqual(tl.rr, null);
    // Musik: Zeilen nach Typ (Titel 3, Interpret 1; auch als Name), Fortschritt in s oder ms
    assert.deepStrictEqual(Info.hmiMetaOf({ firstLineText: 'Queen', firstLineType: 1, secondLineText: 'Bohemian Rhapsody\u0000', secondLineType: 'TITLE' }), { title: 'Bohemian Rhapsody', artist: 'Queen' });
    assert.deepStrictEqual(Info.progressOf({ elapsed: 30, total: 240, hasProgress: true }), { elapsed: 30000, total: 240000 });
    assert.deepStrictEqual(Info.progressOf({ elapsed: 30000, total: 240000 }), { elapsed: 30000, total: 240000 });
    assert.strictEqual(Info.progressOf({ elapsed: 3, total: 9, hasProgress: false }), null);
    assert.deepStrictEqual(Info.cpMetaOf([{ key: 3, value: 'Song' }, { key: 5, value: 'Band' }]), { title: 'Song', artist: 'Band', file: '' });
    assert.strictEqual(Info.cpMetaOf([{ key: 3, value: 'Song' }, { key: 17, value: '/tmp/cover.jpg' }]).file, '/tmp/cover.jpg');
    assert.strictEqual(Info.cpPlayingOf(1), true); assert.strictEqual(Info.cpPlayingOf({ playerState: 2 }), false);
    // abonniert erst mit start(), einmal; spielt, solange die Zeit weiterläuft
    const h = {}, clk = { t: 1e6 }, inst = {};
    const signals = { watch: (iface, i, hs, log, opts) => { h[iface] = hs; inst[iface] = { i, opts }; return Promise.resolve({ available: true }); } };
    const info = new Info.Info({ log: { info() {}, warn() {} }, signals, clock: () => clk.t });
    assert.strictEqual(Object.keys(h).length, 0, 'vor start() abonniert');
    info.start(); info.start();
    assert.strictEqual(inst[Info.IF.hmi].i, 'HMI_CID'); assert.strictEqual(inst[Info.IF.cp].i, 'CarPlayMedia');
    assert(inst[Info.IF.tpms].opts && inst[Info.IF.tpms].opts.pollMs >= 5000, 'Reifendruck ohne Abfrage');
    // Solldruck (seit 1.9.6) im selben Abo; erst mit Istdruck gedeutet
    assert.strictEqual(typeof h[Info.IF.tpms].statusTargetTyrePressure, 'function', 'Solldruck nicht abonniert');
    h[Info.IF.tpms].statusTargetTyrePressure({ targetPressureTyreFLH: 230, targetPressureTyreFRH: 230, targetPressureTyreRLH: 250, targetPressureTyreRRH: 250 });
    assert.strictEqual(info.data().tyreTarget, null, 'Solldruck ohne Istdruck gedeutet');
    h[Info.IF.tpms].statusTyrePressure({ actualValuePressureTyreFLH: 24, actualValuePressureTyreFRH: 24, actualValuePressureTyreRLH: 25, actualValuePressureTyreRRH: 25 });
    assert.strictEqual(info.data().tyreTarget.rl, 2.5);
    h[Info.IF.hmi].playerMetadata({ firstLineText: 'Titel', firstLineType: 3, secondLineText: 'Band', secondLineType: 1 });
    h[Info.IF.hmi].trackProgress({ elapsed: 10, total: 200 });
    assert.strictEqual(info.data().media.playing, false, 'spielt ohne Bewegung');
    clk.t += 1000; h[Info.IF.hmi].trackProgress({ elapsed: 11, total: 200 });
    const d = info.data();
    assert.strictEqual(d.media.playing, true); assert.strictEqual(d.media.title, 'Titel'); assert.strictEqual(d.media.elapsed, 11000);
    clk.t += 500; assert.strictEqual(info.data().media.elapsed, 11500, 'zwischen den Meldungen nicht weitergerechnet');
    // neuer Titel, während es spielt: spielt weiter (die Karte springt nicht weg, bis die Spielzeit wieder läuft)
    clk.t += 500; h[Info.IF.hmi].playerMetadata({ firstLineText: 'Titel 2', firstLineType: 3 });
    assert.strictEqual(info.data().media.playing, true, 'neuer Titel gilt als Pause');
    clk.t += Info.PLAY_MS + 100; assert.strictEqual(info.data().media.playing, false, 'Pause nicht erkannt');
    h[Info.IF.kombi].statusRangeTankStatus({ range: 380 }); h[Info.IF.kombi].statusRangeTankStatus({ range: 4095 });
    assert.strictEqual(info.data().range, 380, 'ungültiger Wert löscht den guten');
});
check('Zusatzanzeigen (widgets.js): Schrift aus dem Kit, gekürzte Texte, Infokarte je Einstellung, Tempo an BMWs Stelle', () => {
    const big = Wg.pack(Wg.FONTS.big), main = Wg.pack(Wg.FONTS.main), lab = Wg.pack(Wg.FONTS.label);
    assert(big && main && lab, 'Schriften nicht gepackt');
    assert(big.w * big.h <= 1024 * 256, 'Atlas der großen Ziffern zu groß: ' + big.w + 'x' + big.h);
    assert(big.w * big.h + main.w * main.h + lab.w * lab.h <= 300 * 1024, 'Schriften zusammen zu groß');
    assert.strictEqual(big.pixels.length, big.w * big.h);
    // Tabelle wie der Renderer sie nimmt: code:x,y,w,h,left,top,advance, nach Code sortiert, alles ganze Zahlen
    const rows = big.glyphs.split(' ');
    assert.strictEqual(rows.length, Wg.FONTS.big.chars.length);
    let prev = -1;
    rows.forEach((r) => { const m = /^(\d+):(-?\d+(,-?\d+){6})$/.exec(r); assert(m, 'Eintrag ' + r); assert(Number(m[1]) > prev); prev = Number(m[1]); });
    // jede Glyphe liegt mit ihren Pixeln im Atlas
    const zero = rows.filter((r) => r.indexOf('48:') === 0)[0].split(':')[1].split(',').map(Number);
    let ink = 0; for (let y = 0; y < zero[3]; y++) for (let x = 0; x < zero[2]; x++) ink += big.pixels[(zero[1] + y) * big.w + zero[0] + x] > 128 ? 1 : 0;
    assert(ink > zero[2] * zero[3] * 0.15, 'die 0 ist leer');
    // fehlende Zeichen ohne Akzent, zu lange Texte mit …
    assert.strictEqual(Wg.prep(main, 'Beyoncé Mötley'), 'Beyonce Mötley');
    const long = Wg.fit(main, 'Ein sehr langer Titel, der niemals in die Karte passt, auch nicht klein', 36, 220);
    assert(/…$/.test(long) && Wg.width(main, long, 36) <= 220, long);
    // Spielzeit
    assert.strictEqual(Wg.clock(65000), '1:05'); assert.strictEqual(Wg.clock(3723000), '1:02:03'); assert.strictEqual(Wg.clock(0), '0:00');
    // Infokarte: automatisch Musik (spielt), sonst kaltes Öl, sonst Fahrt
    const x = { oil: 92, coolant: 88, info: { range: 410, consumption: 6.3, avgSpeed: 54, outside: 12.5, tyres: { fl: 2.4, fr: 2.4, rl: 2.3, rr: 1.6 }, media: { title: 'Song', artist: 'Band', playing: true, elapsed: 60000, total: 240000 } } };
    const mc = Wg.card('auto', x);
    // Musik wie bei den Kombi-Apps aus China: kein Kopf, mittig, die Restzeit (rechts über dem Balken)
    assert.strictEqual(mc.kind, 'media'); assert.strictEqual(mc.bar.p, 0.25); assert.strictEqual(mc.foot, '-3:00'); assert.strictEqual(mc.l3, '');
    assert.strictEqual(mc.head, ''); assert.strictEqual(mc.center, true);
    x.info.media.src = 'cp'; assert.strictEqual(Wg.card('media', x).l3, '', 'Zeile "über CarPlay"'); delete x.info.media.src;
    x.info.media.playing = false;
    assert.strictEqual(Wg.card('auto', x).kind, 'trip');
    assert.strictEqual(Wg.card('auto', Object.assign({}, x, { oil: 60 })).kind, 'temps', 'kaltes Öl');
    assert.strictEqual(Wg.card('media', x).foot, 'Pause   -3:00');
    const t = Wg.card('trip', x);
    assert.deepStrictEqual([t.head, t.l1, t.l2, t.l3, t.foot], ['REICHWEITE', '410 km', '6,3 l/100 km', 'Schnitt 54 km/h', 'außen 12,5 °C']);
    const tc = Wg.card('temps', Object.assign({}, x, { oil: 60 }));
    assert.deepStrictEqual([tc.l1, tc.l2, tc.l3], ['Öl 60 °C', 'Wasser 88 °C', 'Öl noch kalt']); assert.deepStrictEqual(tc.c1, [0.45, 0.72, 1, 1]);
    // alles passt ungekürzt in die Karte (innen 220 px)
    ['trip', 'temps', 'tpms'].forEach((kk) => {
        const c = Wg.card(kk, Object.assign({}, x, { oil: 60 }));
        assert(Wg.width(main, c.l1, Wg.PX.main) <= 220, kk + ' zu breit: ' + c.l1);
        [c.l2, c.l3].forEach((s) => assert(Wg.width(lab, s, Wg.PX.sub) <= 220, kk + ' zu breit: ' + s));
        assert(Wg.width(lab, c.foot, Wg.PX.foot) <= 220, kk + ' zu breit: ' + c.foot);
    });
    // Reifendruck als Bild (seit 1.9.0): je Rad Wert und Zustand; grün, orange (unter 1,8 bar oder 0,3 bar unter dem
    // Rad derselben Achse), rot (unter 1,5 bar), grau ohne Wert; darunter der schlimmste Zustand in Worten
    const p = Wg.card('tpms', x), st = (o) => ['fl', 'fr', 'rl', 'rr'].map((kk) => o.tyres[kk].s).join(' ');
    assert.deepStrictEqual(['fl', 'fr', 'rl', 'rr'].map((kk) => p.tyres[kk].v), ['2,4', '2,4', '2,3', '1,6']);
    assert.strictEqual(st(p), 'ok ok ok low', 'Zustände: ' + st(p));
    assert.strictEqual(p.l2, 'Druck prüfen'); assert.deepStrictEqual(p.c2, Wg.TP_COL.low); assert.strictEqual(p.l1, '', 'Zeile über dem Auto');
    x.info.tyres.rr = 2.3; const pOk = Wg.card('tpms', x);
    assert.strictEqual(pOk.l2, 'In Ordnung'); assert.strictEqual(st(pOk), 'ok ok ok ok'); assert.deepStrictEqual(pOk.c2, Wg.TP_COL.ok);
    assert.strictEqual(Wg.tyreState(1.4, 2.4), 'alarm'); assert.strictEqual(Wg.tyreState(2.0, 2.3), 'low', 'schleichender Verlust');
    assert.strictEqual(Wg.tyreState(2.1, 2.3), 'ok'); assert.strictEqual(Wg.tyreState(null, 2.3), 'none'); assert.strictEqual(Wg.tyreState(2.3, null), 'ok');
    // mit BMWs Solldruck (seit 1.9.6): orange 0,2 bar darunter, rot 20 % darunter; in Ordnung steht er je Achse da
    assert.strictEqual(Wg.tyreState(2.4, 2.4, 2.6), 'low', '0,2 unter Soll'); assert.strictEqual(Wg.tyreState(2.45, 2.45, 2.6), 'ok');
    assert.strictEqual(Wg.tyreState(2.0, 2.0, 2.6), 'alarm', '23 % unter Soll'); assert.strictEqual(Wg.tyreState(2.3, 2.3, null), 'ok');
    const pSoll = Wg.card('tpms', Object.assign({}, x, { info: { tyres: { fl: 2.4, fr: 2.4, rl: 2.6, rr: 2.6 }, tyreTarget: { fl: 2.3, fr: 2.3, rl: 2.5, rr: 2.5, scale: 'x' } } }));
    assert.strictEqual(pSoll.l2, 'Soll 2,3 / 2,5'); assert.strictEqual(st(pSoll), 'ok ok ok ok');
    const pUnter = Wg.card('tpms', Object.assign({}, x, { info: { tyres: { fl: 2.4, fr: 2.4, rl: 2.3, rr: 2.6 }, tyreTarget: { fl: 2.3, fr: 2.3, rl: 2.6, rr: 2.6, scale: 'x' } } }));
    assert.strictEqual(pUnter.l2, 'Druck prüfen'); assert.strictEqual(st(pUnter), 'ok ok low ok');
    const pBad = Wg.card('tpms', Object.assign({}, x, { info: { tyres: { fl: 1.3, fr: 2.4, rl: null, rr: 2.4 } } }));
    assert.strictEqual(pBad.l2, 'Druck zu niedrig'); assert.strictEqual(st(pBad), 'alarm ok none ok'); assert.strictEqual(pBad.tyres.rl.v, '–');
    // grün, orange, rot wirklich so; die Farben unterscheidbar
    const [g, o, r] = [Wg.TP_COL.ok, Wg.TP_COL.low, Wg.TP_COL.alarm];
    assert(g[1] > g[0] && g[1] > g[2], 'nicht grün'); assert(o[0] > 0.9 && o[1] > 0.4 && o[1] < 0.75 && o[2] < 0.3, 'nicht orange'); assert(r[0] > 0.9 && r[1] < 0.35, 'nicht rot');
    // Shader: GLSL ES 1.00, keine Namen des Renderers, vier Räder
    ['u_tw', 'u_cfl', 'u_cfr', 'u_crl', 'u_crr', 'u_bd', 'u_bl', 'u_gl', 'gl_FragColor'].forEach((u) => assert(Wg.FS_TPMS.indexOf(u) >= 0, 'ohne ' + u));
    assert(!/undefined|NaN|\$\{|#version|\bfor\s*\(/.test(Wg.FS_TPMS), 'JS-Rest im Shader');
    Wg.RESERVED.forEach((u) => assert(!new RegExp('\\b' + u + '\\b').test(Wg.FS_TPMS), 'Name des Renderers ' + u));
    assert((Wg.FS_TPMS.match(/\(/g) || []).length === (Wg.FS_TPMS.match(/\)/g) || []).length, 'Klammern');
    assert.strictEqual((Wg.FS_TPMS.match(/o = tyre\(/g) || []).length, 4);
    // Form: Werte auf Höhe der Achsen links und rechts neben dem Auto, nicht über den Rädern; Zustand darunter
    const tsh = Wg.shape(p), P = Wg.TP, inner = Wg.BOX.w - 36;
    assert.strictEqual(tsh.h, Wg.BOX.h);
    assert.strictEqual(tsh.rows.tpFL + Wg.PX.mainSmall / 2, tsh.rows.tpCar + P.front); assert.strictEqual(tsh.rows.tpRR + Wg.PX.mainSmall / 2, tsh.rows.tpCar + P.rear);
    const carX = (inner - P.w) / 2, wheelL = carX + P.w / 2 - P.ax - P.rw / 2 - 6, wheelR = carX + P.w / 2 + P.ax + P.rw / 2 + 6;
    assert(tsh.cols.tpFL[0] + tsh.cols.tpFL[1] <= wheelL && tsh.cols.tpFR[0] >= wheelR, 'Werte über den Rädern: ' + JSON.stringify(tsh.cols));
    assert(tsh.rows.sub >= tsh.rows.tpCar + P.h && tsh.rows.sub + Wg.PX.sub <= tsh.h - 8, 'Zustand nicht unter dem Auto');
    ['2,4', '–', '6,5'].forEach((v) => assert(Wg.width(main, v, Wg.PX.mainSmall) <= P.val, 'Wert zu breit: ' + v));
    ['Druck zu niedrig', 'Druck prüfen'].forEach((v) => assert(Wg.width(lab, v, Wg.PX.sub) <= inner, 'Zustand zu breit: ' + v));
    assert.strictEqual(Wg.card('off', x), null); assert.strictEqual(Wg.card('auto', {}), null);
    // Leistung (seit 1.9.0): kW aus Drehmoment und Drehzahl, dazu Nm (als Balken, keine Zeilen); ohne Drehmoment keine
    // Karte, nie automatisch
    const pw = Wg.card('power', Object.assign({}, x, { torque: 300, rpm: 2000 }));
    assert.deepStrictEqual([pw.kind, pw.head, pw.l1, pw.l2, pw.l3, pw.foot, Math.round(pw.kw), pw.nm], ['power', '', '', '', '', '', 63, 300]);
    assert.strictEqual(Wg.card('power', Object.assign({}, x, { torque: -40, rpm: 3000 })).kw, 0, 'Schieben');
    assert.strictEqual(Math.round(Wg.card('power', Object.assign({}, x, { torque: 520, rpm: 6500 })).kw), 354);
    assert.strictEqual(Math.round(Wg.kwOf(400, 3342)), 140);
    // Skala: nach Motor wie BMW (Diesel 400 Nm / 160 kW), wächst erst über 5 % mehr (auf 50)
    assert.deepStrictEqual(Wg.pwrScale(5, null), { kw: 160, nm: 400 }); assert.deepStrictEqual(Wg.pwrScale(7, null), { kw: 300, nm: 550 });
    assert.deepStrictEqual(Wg.pwrScale(5, { kw: 140, nm: 410 }), { kw: 160, nm: 400 }, '220d bleibt bei BMWs Skala');
    assert.deepStrictEqual(Wg.pwrScale(5, { kw: 170, nm: 430 }), { kw: 200, nm: 450 });
    assert.strictEqual(Wg.card('power', x), null, 'ohne Drehmoment');
    assert.notStrictEqual(Wg.card('auto', Object.assign({}, x, { torque: 300, rpm: 2000 })).kind, 'power', 'automatisch Leistung');
    assert(Wg.ORDER.indexOf('power') > Wg.ORDER.indexOf('temps'), 'BC-Taste blättert nicht zur Leistung');
    const wr = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
    assert(wr.settings.filter((it) => it.key === 'wRight')[0].options.some((op) => op[0] === 'power'), 'Infokarte rechts: Leistung fehlt');
    assert.strictEqual(wr.signals['de.bmw.infotainment.drivingexcitement.FES'].statusActualValueTorque2, 'rs', 'Drehmoment nicht in signals');
    // Tempo: genau oder wie BMWs Tacho; 0 bleibt 0
    assert.strictEqual(Wg.shownSpeed(100, 'car'), 100); assert(Math.abs(Wg.shownSpeed(100, 'oem') - 104) < 1e-9); assert.strictEqual(Wg.shownSpeed(0, 'oem'), 0);
    // Lage: in den Instrumenten, ganz im Kartenfenster (8 px Rand), nie über Kontrollleuchten, der freien Mitte oder den
    // Streifen, in die Waze seine Hinweise legt, auch bei verschobener Einpassung
    const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    [{ scale: 116, x: 0, y: 0 }, { scale: 110, x: 12, y: -12 }, { scale: 122, x: -12, y: 12 }].forEach((fit) => {
        const o = { fit }, L = Wg.layout(o), win = Gm.mapWindow(o), Ls = L.small;
        [['plateS', L.plateS], ['plateK', L.plateK], ['plateS (Tempomat)', Ls.plateS]].forEach((kr) => {
            const k = kr[0], r = kr[1];
            zonesNow().forEach((z) => assert(!overlap(r, z), k + ' über ' + z.name + ': ' + JSON.stringify(r)));
            Wg.WAZE_KEEP.forEach((z) => assert(!overlap(r, z), k + ' über den Hinweisen von Waze: ' + JSON.stringify(r) + ' ' + JSON.stringify(fit)));
            [[r.x - 8, r.y - 8], [r.x + r.w + 8, r.y - 8], [r.x - 8, r.y + r.h + 8], [r.x + r.w + 8, r.y + r.h + 8]].forEach((pt) => assert(inPoly(pt, win), k + ' ragt aus dem Kartenfenster (' + pt + ', ' + JSON.stringify(fit) + ')'));
        });
        ['speed', 'unit', 'head', 'main', 'sub', 'sub2', 'foot', 'bar'].forEach((k) => {
            const r = L[k], pl = r === L.speed || r === L.unit ? L.plateS : L.plateK;
            assert(r.x >= pl.x && r.x + r.w <= pl.x + pl.w, k + ' breiter als seine Platte');
            if (pl === L.plateK) assert(r.y >= pl.y + 8 && r.y + r.h <= pl.y + pl.h - 8, k + ' ragt aus der Karte');
        });
        // Ziffern (Oberlänge 140, 109 hoch von 169) ganz auf der Platte; km/h auf derselben Grundlinie (groß und klein)
        [[L, Wg.PX.speed, Wg.PX.unit], [Ls, Wg.PX.speedAcc, Wg.PX.unitAcc]].forEach((v) => {
            const Q = v[0], base = Q.speed.y + 140 * v[1] / 169;
            assert.deepStrictEqual([Q.speed.h, Q.unit.h], [v[1], v[2]]);
            assert(Q.speed.x >= Q.plateS.x && Q.speed.x + Q.speed.w <= Q.plateS.x + Q.plateS.w && Q.unit.x + Q.unit.w <= Q.plateS.x + Q.plateS.w, 'Tempo breiter als seine Platte');
            assert(base - 109 * v[1] / 169 >= Q.plateS.y + 4 && base <= Q.plateS.y + Q.plateS.h - 8, 'Ziffern nicht auf der Platte (' + v[1] + ' px)');
            assert(Math.abs(Q.unit.y + 23 * v[2] / 28 - base) <= 1, 'km/h nicht auf der Grundlinie (' + v[1] + ' px)');
        });
        assert(L.sub2.y >= L.sub.y + L.sub.h && L.foot.y >= L.sub2.y + L.sub2.h && L.bar.y >= L.foot.y + L.foot.h, 'Zeilen der Karte überlappen');
    });
    // Standard ohne Tempomat (bis 1.9.0, seit 1.9.4 wieder): groß dort, wo BMW (und Cockpit+) es zeigt (334-630 x
    // 318-426, Ziffern rechtsbündig, km/h rechts daneben), die Karte spiegelgleich gegenüber
    const L0 = Wg.layout({ fit: { scale: 116, x: 0, y: 0 } }), cL0 = Gm.fwd(Gm.C, 'L', { fit: { scale: 116, x: 0, y: 0 } }), S0 = L0.small;
    assert.deepStrictEqual([Wg.PX.speed, Wg.PX.unit], [132, 28], 'ohne Tempomat nicht so groß wie bis 1.9.0');
    assert(L0.unit.x + L0.unit.w <= 632 && L0.unit.x >= 540 && L0.speed.x + L0.speed.w >= 530 && L0.speed.x <= 400, 'Tempo nicht an BMWs Stelle: ' + JSON.stringify([L0.speed, L0.unit]));
    assert(Math.abs(L0.speed.y + 140 * Wg.PX.speed / 169 - 401) <= 1, 'Grundlinie nicht bei y 401');
    assert(Math.abs(L0.plateK.x - (1920 - (L0.plateS.x + L0.plateS.w))) <= 20, 'Karte nicht gegenüber dem Tempo');
    // mit Tempomat (seit 1.9.1): kleiner und tiefer, Ziffern und km/h zusammen mittig auf der Mitte des Tachos, darüber
    // mittig der Tempomat, beides zusammen etwa mittig im Kartenfenster (wie die Infokarte gegenüber)
    assert(Wg.PX.speedAcc <= 92 && Wg.PX.speedAcc >= 80 && Wg.PX.unitAcc <= 24, 'Tempo mit Tempomat nicht kleiner: ' + Wg.PX.speedAcc + '/' + Wg.PX.unitAcc);
    const blk = [S0.speed.x + S0.speed.w - Wg.digitsW(3, Wg.PX.speedAcc), S0.unit.x + S0.unit.w - 4];
    assert(Math.abs((blk[0] + blk[1]) / 2 - cL0[0]) <= 3, 'Tempo nicht mittig im Tacho: ' + blk + ' / ' + cL0[0]);
    assert(Math.abs(L0.accIcon.x + L0.accIcon.w / 2 - cL0[0]) <= 1, 'Tempomat nicht mittig über dem Tempo');
    const st0 = [L0.accIcon.y, S0.plateS.y + S0.plateS.h], wy = Gm.mapWindow({ fit: { scale: 116, x: 0, y: 0 } }).map((q) => q[1]);
    assert(Math.abs((st0[0] + st0[1]) / 2 - (Math.min.apply(null, wy) + Math.max.apply(null, wy)) / 2) <= 12, 'Tempomat und Tempo nicht mittig im Fenster: ' + st0);
    assert(S0.plateS.y > 340, 'Tempo nicht tiefer: ' + S0.plateS.y);
    // Platte des Tempos je Zahl der Ziffern: rechts fest, links 24 px vor der ersten Ziffer; 3 Ziffern = größte Platte
    [L0, S0].forEach((Q) => {
        assert.deepStrictEqual(Wg.plateFor(Q, 3), { x: Q.plateS.x, y: Q.plateS.y, w: Q.plateS.w, h: Q.plateS.h });
        const p1 = Wg.plateFor(Q, 1), p2 = Wg.plateFor(Q, 2);
        assert(p1.x > p2.x && p2.x > Q.plateS.x && p1.x + p1.w === Q.plateS.x + Q.plateS.w, 'Platte wächst nicht mit den Ziffern');
    });
    // Infokarte (seit 1.9.0): festes Rechteck, größer als bis 1.8 (256 x 212) und vor allem nach oben gewachsen; jeder
    // Inhalt passt hinein; Zeilen ohne Überlappung
    assert.deepStrictEqual([L0.plateK.w, L0.plateK.h], [Wg.BOX.w, Wg.BOX.h]);
    assert(Wg.BOX.w > 256 && Wg.BOX.h > 212, 'Karte nicht größer');
    const cy0 = Gm.fwd([Gm.mx(Gm.C[0]), Gm.C[1]], 'R', { fit: { scale: 116, x: 0, y: 0 } })[1] + 24 * Gm.place('L', { fit: { scale: 116, x: 0, y: 0 } }).s / Gm.FIT.s;
    assert(L0.plateK.y < Math.round(cy0) - 106 - 15 && L0.plateK.y + L0.plateK.h <= Math.round(cy0) + 106 + 10, 'nicht nach oben gewachsen: ' + JSON.stringify(L0.plateK));
    x.info.media.playing = true; x.info.media.src = 'cp';
    const forms = ['media', 'trip', 'temps'].map((kk) => Wg.shape(Wg.card(kk, Object.assign({}, x, { oil: 60 }))));
    forms.forEach((sh) => {
        assert(sh.h <= L0.plateK.h, 'Karte höher als ihr Platz: ' + sh.h);
        const ys = Object.keys(sh.rows).map((n) => [sh.rows[n], sh.rows[n] + (n === 'bar' ? Wg.BAR_H : n === 'cover' ? Wg.COVER : Wg.PX[n === 'sub2' ? 'sub' : n])]).sort((a, b) => a[0] - b[0]);
        ys.forEach((r, j) => { if (j) assert(r[0] >= ys[j - 1][1], 'Zeilen überlappen: ' + JSON.stringify(sh)); });
        assert(ys[ys.length - 1][1] <= sh.h - 12, 'unten kein Rand: ' + JSON.stringify(sh));
    });
    delete x.info.media.src;
    const shM = Wg.shape(Wg.card('media', x)), shT = Wg.shape(Wg.card('trip', x));
    assert(shM.h < shT.h && shM.rows.sub2 === undefined && shM.rows.head === undefined && shM.rows.foot === shM.rows.sub + Wg.PX.sub + 2, 'Lücke in der Musikkarte: ' + JSON.stringify(shM));
});
check('Leistung wie BMWs Anzeige (seit 1.9.0): je ein geknicktes Band (Nm, kW) mit Außenkante, rot gefüllt, steigt und fällt, Spitze, Skala', () => {
    // Shader: GLSL ES 1.00, keine Namen des Renderers, die Uniforms da
    ['u_lv', 'u_pwh', 'u_lo', 'u_hi', 'u_tr', 'u_pk', 'u_ol', 'gl_FragColor'].forEach((u) => assert(Wg.FS_PWR.indexOf(u) >= 0, 'ohne ' + u));
    // GLSL ES 1.00: keine Schleifen, keine Arrays, Zahlen mit Punkt
    assert(!/\bfor\s*\(|\[\d|\b\d+\.\d+\.\d/.test(Wg.FS_PWR.replace(/precision[^;]*;/g, '')), 'GLSL');
    assert(!/undefined|NaN|\$\{|#version/.test(Wg.FS_PWR), 'JS-Rest im Shader');
    Wg.RESERVED.forEach((u) => assert(!new RegExp('\\b' + u + '\\b').test(Wg.FS_PWR), 'Name des Renderers ' + u));
    assert((Wg.FS_PWR.match(/\(/g) || []).length === (Wg.FS_PWR.match(/\)/g) || []).length, 'Klammern');
    // ein Balken je Wert, keine Segmente: die Füllung hängt nur am Wert, nicht an Stufen
    assert(!/floor\(|fract\(|mod\(/.test(Wg.FS_PWR) && Wg.PWR.segs === undefined, 'Balken aus Segmenten');
    assert(/clamp\(top - yb \+ 0\.5/.test(Wg.FS_PWR), 'Füllung nicht pixelgenau');
    // Knick wie BMW: in der Mitte weiter rechts, so breit, dass Band, Kante und Skala in die Spalte passen
    assert(Wg.PWR.dx > Wg.PWR.bw && Wg.PWR.x0 + Wg.PWR.dx + Wg.PWR.bw + Wg.PWR.lw < Wg.PWR.col, 'Knick passt nicht');
    assert(Wg.PWR.h > 1.5 * (Wg.PWR.dx + Wg.PWR.bw), 'Band zu flach');
    // Rot: unten dunkler, oben hell, beide mit viel Rot und wenig Grün/Blau
    [Wg.PWR_COL.lo, Wg.PWR_COL.hi].forEach((c) => assert(c[0] > 0.45 && c[1] < 0.2 && c[2] < 0.15, 'nicht rot: ' + c));
    assert(Wg.PWR_COL.hi[0] > Wg.PWR_COL.lo[0], 'oben nicht heller');
    // Form: Skala oben rechts neben dem Band (auf Höhe des oberen Abschlusses), 0 unten rechts, Einheit darunter; passt
    // in die Karte
    const sh = Wg.shape({ kind: 'power' }), full = Wg.shape({ l2: 1, l3: 1, foot: 1, bar: 1 }), P = Wg.PWR;
    const topLine = sh.rows.pwBars + P.m, botLine = topLine + P.h;
    assert.strictEqual(sh.h, Wg.BOX.h, 'Bänder füllen die Karte nicht'); assert(full.h <= Wg.BOX.h);
    assert(sh.rows.pwL <= topLine && sh.rows.pwL + P.labH >= topLine, 'Skala nicht am oberen Abschluss: ' + JSON.stringify(sh));
    assert(sh.rows.pwL0 <= botLine && sh.rows.pwL0 + P.labH >= botLine, '0 nicht am unteren Abschluss');
    assert(sh.rows.pwLu >= botLine + P.lw && sh.rows.pwLu + P.unitH <= sh.h, 'Einheit nicht unter dem Band');
    assert(sh.cols.pwL[0] >= P.x0 + P.bw + P.lw && sh.cols.pwR[0] === P.col + sh.cols.pwL[0], 'Skala auf dem Band');
    assert.deepStrictEqual(sh.cols.pwRu, [P.col + P.x0, P.col - P.x0]);
    // Kombi mit Karte, Infokarte fest auf Leistung
    const clk = { t: 7.5e6 };
    const x = { speed: 50, rpm: 1500, torque: 100, oil: 95, coolant: 90, info: {} };
    const { k, run } = kombiWith({ map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'power', wPlate: 'soft', rpmMax: 6, redline: 5 }, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    const st = () => k.widgetState(), by = (op) => cr.msgs.filter((m) => m.op === op);
    assert.strictEqual(st().card, 'power');
    // links Nm, rechts kW wie BMW; Skala oben (Diesel 400 / 160), 0 unten
    assert.strictEqual(st().texts.pwLu, 'Nm'); assert.strictEqual(st().texts.pwRu, 'kW'); assert.strictEqual(st().texts.main, undefined, 'Zeile über den Bändern');
    assert.strictEqual(st().texts.pwL, '400'); assert.strictEqual(st().texts.pwR, '160');
    assert.strictEqual(st().texts.pwL0, '0'); assert.strictEqual(st().texts.pwR0, '0');
    const bars = k.wg.fx.pwBars, lv = () => by('uniform').filter((m) => m.ref === bars.ref && m.name === 'u_lv');
    assert(cr.layers.get(bars.ref).o.visible === true, 'Balken nicht zu sehen');
    // Vollgas: Bänder füllen sich schnell (nach wenigen Meldungen fast oben)
    let t0 = lv().length;
    for (let i = 0; i < 12; i++) { clk.t += 50; k.update({ speed: 60, rpm: 2500, torque: 400 }, 'live'); }
    const up = st().power;
    assert(up.nm > 0.85 && up.kw > 0.6, 'steigt zu langsam: ' + JSON.stringify(up));
    assert(lv().length - t0 <= 12 && lv().length - t0 >= 4, 'u_lv ' + (lv().length - t0) + 'x');
    // viele Meldungen in kurzer Zeit: höchstens alle 50 ms
    t0 = lv().length;
    for (let i = 0; i < 20; i++) { clk.t += 5; k.update({ speed: 60, rpm: 2500 + i * 10, torque: 380 - i * 5 }, 'live'); }
    assert(lv().length - t0 <= 3, 'zu oft: ' + (lv().length - t0));
    // Gas weg: fällt, die Spitze bleibt 1,5 s stehen und sinkt dann
    const peak = st().power.peakNm;
    for (let i = 0; i < 10; i++) { clk.t += 50; k.update({ speed: 60, rpm: 2000, torque: 0 }, 'live'); }
    assert(st().power.nm < 0.05 && Math.abs(st().power.peakNm - peak) < 1e-9, 'Spitze nicht gehalten: ' + JSON.stringify(st().power));
    for (let i = 0; i < 40; i++) { clk.t += 50; k.update({ speed: 60, rpm: 2000, torque: 0 }, 'live'); }
    assert(st().power.peakNm < peak - 0.3, 'Spitze fällt nicht: ' + JSON.stringify(st().power));
    // ruhig: kein neues u_lv, wenn sich nichts bewegt
    for (let i = 0; i < 60; i++) { clk.t += 50; k.update({ speed: 60, rpm: 2000, torque: 0 }, 'live'); }
    t0 = lv().length; for (let i = 0; i < 10; i++) { clk.t += 50; k.update({ speed: 60, rpm: 2000, torque: 0 }, 'live'); }
    assert.strictEqual(lv().length, t0, 'u_lv ohne Bewegung');
    // Skala wächst mit mehr Drehmoment als erwartet (nie zurück)
    for (let i = 0; i < 10; i++) { clk.t += 50; k.update({ speed: 60, rpm: 4000, torque: 520 }, 'live'); }
    assert(st().power.nm <= 1 && st().power.nm > 0.9, JSON.stringify(st().power));
    assert.strictEqual(st().texts.pwL, '550', 'Skala Nm gewachsen'); assert.strictEqual(st().texts.pwR, '250', 'Skala kW gewachsen');
    // andere Karte: Balken und Zahlen weg
    k.opts = ((o0) => () => Object.assign(o0(), { wRight: 'trip' }))(k.opts);
    x.info = { range: 400 }; run(600);
    assert.strictEqual(st().card, 'trip'); assert.strictEqual(cr.layers.get(bars.ref).o.visible, false, 'Balken bei der Fahrt');
    assert.strictEqual(st().texts.pwL, undefined);
});
check('Reifendruck als Bild (seit 1.9.0): Auto mit vier Rädern in Farbe, Werte daneben, Zustand darunter, Farben nur bei Änderung', () => {
    const clk = { t: 7.7e6 };
    const x = { speed: 50, oil: 95, coolant: 90, info: { tyres: { fl: 2.4, fr: 2.4, rl: 2.3, rr: 2.3 } } };
    const { k, run } = kombiWith({ map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'tpms', wPlate: 'soft' }, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    const st = () => k.widgetState(), car = k.wg.fx.tpCar;
    const cols = () => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === car.ref && /^u_c(fl|fr|rl|rr)$/.test(m.name));
    assert.strictEqual(st().card, 'tpms');
    assert.strictEqual(cr.layers.get(car.ref).o.visible, true, 'Auto nicht zu sehen');
    assert.deepStrictEqual([st().texts.tpFL, st().texts.tpFR, st().texts.tpRL, st().texts.tpRR], ['2,4', '2,4', '2,3', '2,3']);
    assert.strictEqual(st().texts.sub, 'In Ordnung'); assert.strictEqual(st().texts.main, undefined, 'Zeile über dem Auto');
    assert.strictEqual(st().tyres, 'ok,ok,ok,ok');
    const last = (u) => cols().filter((m) => m.name === u).pop().v;
    assert.deepStrictEqual(last('u_crr'), Wg.TP_COL.ok);
    // gleiche Werte: keine neuen Farben je Takt
    const n0 = cols().length; run(2000); assert.strictEqual(cols().length, n0, 'Farben je Takt neu');
    // hinten rechts verliert Luft: orange, Wert orange, Zustand "Druck prüfen"
    x.info.tyres.rr = 1.7; run(600);
    assert.deepStrictEqual(last('u_crr'), Wg.TP_COL.low); assert.deepStrictEqual(last('u_cfl'), Wg.TP_COL.ok);
    assert.strictEqual(st().texts.sub, 'Druck prüfen'); assert.strictEqual(st().texts.tpRR, '1,7');
    assert.deepStrictEqual(k.wg.el.tpRR.color, Wg.TP_COL.low); assert.deepStrictEqual(k.wg.el.tpRL.color, [1, 1, 1, 1]);
    // platt: rot
    x.info.tyres.rr = 1.1; run(600);
    assert.deepStrictEqual(last('u_crr'), Wg.TP_COL.alarm); assert.strictEqual(st().texts.sub, 'Druck zu niedrig');
    // andere Karte: Auto und Werte weg
    k.opts = ((o0) => () => Object.assign(o0(), { wRight: 'trip' }))(k.opts);
    x.info.range = 400; run(600);
    assert.strictEqual(st().card, 'trip'); assert.strictEqual(cr.layers.get(car.ref).o.visible, false, 'Auto bei der Fahrt');
    assert.strictEqual(st().texts.tpFL, undefined);
});
check('Kombi: Zusatzanzeigen nur mit Karte (Standard), Tempo höchstens alle 100 ms ohne Flackern, Balken je Pixel', () => {
    const clk = { t: 7e6 };
    const x = { speed: 87, oil: 95, coolant: 90, info: { media: { title: 'Song', artist: 'Band', playing: true, elapsed: 60000, total: 240000 } } };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'auto', wPlate: 'glass' };
    const { k, run } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const by = (op) => cr.msgs.filter((m) => m.op === op);
    // drei Schriften der Zusatzanzeigen, dazu (seit 1.9.1) die der Skalenziffern für das Wunschtempo am Tacho
    assert.strictEqual(by('font').length, 4, 'Schriften: ' + by('font').length);
    by('font').forEach((m) => { assert.strictEqual(m.o.target, 'panel'); assert(Buffer.isBuffer(m.o.pixels) && m.o.pixels.length === m.o.w * m.o.h); assert(m.o.line > 0 && m.o.glyphs); });
    // 7 Zeilen und Tempo, seit 1.8.7 dazu "LIM" des Tempomaten, seit 1.9.0 Skala, 0 und Einheiten der Leistung, das
    // Wunschtempo seit 1.9.1 am Tacho statt neben dem Auto
    assert.strictEqual(by('text').length, 19, 'Textebenen: ' + by('text').length);
    assert(by('text').every((m) => m.o.visible === false), 'Text sichtbar, bevor die Karte da ist');
    const textRef = (name) => { const s = k.wg.el[name]; return s && s.ref; };
    assert.strictEqual(k.widgetState().on, false, 'ohne Karte an');
    // Karte da: Tempo, Musik mit Spielzeit und Balken; kein eigener Gang mehr (zeigt BMW unten)
    cr.emit('hosting', 'map', { state: 'live' });
    let st = k.widgetState();
    assert.strictEqual(st.on, true, 'mit Karte nicht an');
    assert.strictEqual(st.texts.speed, '87'); assert.strictEqual(st.texts.unit, 'km/h'); assert.strictEqual(st.texts.main, 'Song'); assert.strictEqual(st.card, 'media');
    assert.strictEqual(st.texts.foot, '-3:00'); assert(!('gear' in st.texts) && !k.wg.el.gear, 'eigener Gang');
    assert.strictEqual(st.texts.head, undefined, 'Kopf über der Musik');
    // Platte des Tempos für zwei Ziffern; die Karte bleibt ihr festes Rechteck, die Musik mittig darin
    const L = Wg.layout(k.opts()), lastSet = (ref) => by('set').filter((m) => m.ref === ref && m.o.y !== undefined).pop();
    assert.strictEqual(k.wg.fx.plateS.r.x, Wg.plateFor(L, 2).x, 'Platte nicht auf zwei Ziffern');
    const shM = Wg.shape(Wg.card('media', x)), pk = k.wg.fx.plateK.r;
    assert.deepStrictEqual([pk.y, pk.h], [L.plateK.y, Wg.BOX.h], 'Platte nicht fest');
    assert(!lastSet(k.wg.fx.plateK.ref) || lastSet(k.wg.fx.plateK.ref).o.h === Wg.BOX.h, 'Platte mit der Musik verkleinert');
    assert.strictEqual(k.wg.el.foot.r.y, pk.y + Math.round((pk.h - shM.h) / 2) + shM.rows.foot, 'Spielzeit nicht an ihrer Zeile (Inhalt mittig)');
    // Balken: u_prog (keine Dauer-Animation im Renderer), neu nur je Pixel; nie u_p (auf iDrive 7 eine Matrix des Renderers)
    const bars = () => by('uniform').filter((m) => m.name === Wg.U_PROG && m.ref === k.wg.fx.bar.ref);
    assert.strictEqual(by('animate').filter((m) => m.o.name === Wg.U_PROG).length, 0, 'Balken als Dauer-Animation');
    assert.strictEqual(by('uniform').filter((m) => Wg.RESERVED.indexOf(m.name) >= 0).length, 0, 'Uniform mit einem Namen des Renderers');
    assert.strictEqual(bars().pop().v[0], 0.25);
    // Tempo: viele Meldungen -> höchstens eine neue Zahl je 100 ms
    const spTexts = () => by('setText').filter((m) => m.ref === textRef('speed'));
    const n0 = spTexts().length;
    for (let i = 0; i < 20; i++) { clk.t += 10; k.update({ speed: 88 + i, rpm: 2000 }, 'live'); }
    const n1 = spTexts().length;
    assert(n1 - n0 >= 1 && n1 - n0 <= 3, 'Tempo ' + (n1 - n0) + 'x in 200 ms geschrieben');
    // über 100 km/h: Platte für drei Ziffern
    clk.t += 150; k.update({ speed: 123, rpm: 3000 }, 'live');
    assert.strictEqual(k.widgetState().texts.speed, '123'); assert.strictEqual(k.wg.fx.plateS.r.x, Wg.plateFor(Wg.layout(k.opts()), 3).x);
    // an der Grenze x,5 kein Hin und Her: 60,4 -> 60; 60,55 bleibt 60; erst 60,65 -> 61
    const sp = (v) => { clk.t += 150; k.update({ speed: v, rpm: 2000 }, 'live'); return k.widgetState().texts.speed; };
    assert.strictEqual(sp(60.4), '60'); assert.strictEqual(sp(60.55), '60', 'flackert an der Grenze'); assert.strictEqual(sp(60.45), '60'); assert.strictEqual(sp(60.65), '61');
    // Takt: gleicher Text und Balken auf demselben Pixel -> nichts Neues; ein Pixel weiter -> ein u_p
    const before = cr.msgs.length, nb = bars().length;
    x.info.media.elapsed = 60300; run(1500);
    assert.strictEqual(bars().length, nb, 'Balken ohne neues Pixel neu gesetzt');
    assert(cr.msgs.slice(before).filter((m) => m.op === 'setText' && m.ref !== textRef('speed')).length === 0, 'unveränderte Texte neu geschickt');
    x.info.media.elapsed = 64000; run(500);
    assert.strictEqual(bars().length, nb + 1, 'Balken bleibt stehen');
    assert.strictEqual(k.widgetState().texts.foot, '-2:56');
    // Pause (Karte fest auf Musik; "automatisch" zeigt dann die Fahrt)
    wo.wRight = 'media'; x.info.media.playing = false; run(500);
    assert.strictEqual(k.widgetState().texts.foot, 'Pause   -2:56');
    wo.wRight = 'auto'; run(500);
    assert.strictEqual(k.widgetState().card, 'temps', 'automatisch in der Pause: nicht weg von der Musik');
    assert.strictEqual(k.widgetState().bar, null, 'Balken ohne Musik');
    assert.strictEqual(k.widgetState().texts.foot, undefined, 'Spielzeit ohne Musik');
    // Karte weg: Zusatzanzeigen aus
    cr.emit('hosting', 'map', { state: 'waiting', reason: 'no picture' });
    assert.strictEqual(k.widgetState().on, false, 'ohne Karte weiter an');
    assert(by('set').filter((m) => m.ref === textRef('speed')).pop().o.visible === false);
    // Einstellung "immer": auch ohne Karte in der M-Anzeige, dann aber ohne eigenes Tempo (BMW zeigt seins an derselben
    // Stelle) und mit fast deckender Platte; kommt die Karte, gleich mit Tempo
    const wa = { map: 'full', widgets: 'always', wPlate: 'glass' };
    const k2 = kombiWith(wa, { t: 1 }, { extra: () => x }).k; k2.show(true);
    const c2 = ClientMod.ClusterRender.last; c2.hello(Object.assign({ hostLayers: true }, HELLO));
    const fillK = () => c2.msgs.filter((m) => m.op === 'uniform' && m.name === 'u_fill' && m.ref === k2.wg.fx.plateK.ref).pop().v[3];
    assert.strictEqual(k2.widgetState().on, true, '"immer" ohne Karte aus');
    assert.strictEqual(k2.widgetState().texts.speed, undefined, 'eigenes Tempo ohne Karte (doppelt zu BMWs)');
    assert.strictEqual(fillK(), 1, 'Platte ohne Karte durchscheinend');
    // auch mit Einstellung "kein Hintergrund": ohne Karte deckt die Platte BMWs Inhalt darunter ab
    wa.wPlate = 'none'; k2.reconfigure(); k2.wg.tick(x, k2.opts());
    assert.strictEqual(k2.wg.vis.plateK, true, 'ohne Karte und ohne Hintergrund: BMWs Inhalt scheint durch'); assert.strictEqual(fillK(), 1);
    wa.wPlate = 'glass'; k2.reconfigure();
    c2.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(k2.widgetState().texts.speed, '87', 'Tempo kommt mit der Karte nicht'); assert(fillK() < 0.8);
    const k3 = kombiWith({ map: 'full', widgets: 'off' }, { t: 1 }).k; k3.show(true);
    const cr3 = ClientMod.ClusterRender.last; cr3.hello(HELLO);
    // aus: keine Zusatzanzeigen, nur (seit 1.9.1) das Wunschtempo am Tacho
    assert.strictEqual(cr3.msgs.filter((m) => m.op === 'text' || m.op === 'font').length, 2, '"aus" legt Text an');
    assert(k3.wg === null && k3.accNumState(), 'aus: Zusatzanzeigen da oder Wunschtempo fehlt');
    // Renderer ohne Text: keine Zusatzanzeigen, kein Fehler
    const k4 = kombiWith({ map: 'full', widgets: 'map' }, { t: 1 }).k; k4.show(true);
    ClientMod.ClusterRender.last.hello(Object.assign({}, HELLO, { texts: false }));
    assert.strictEqual(k4.widgetState(), null); assert.notStrictEqual(k4.status().kind, 'error');
});
/* ---------- Albumcover (seit 1.7.2): eigener JPEG-Leser, PNG, Vorschaubild ---------- */
const Jpeg = require(path.join(APP, 'jpeg'));
const Png = require(path.join(APP, 'png'));
const Cov = require(path.join(APP, 'cover'));
const COVERS = path.join(ROOT, 'kit', 'tools', 'm_cluster_covers');
const coverFile = (f) => fs.readFileSync(path.join(COVERS, f));
/** Farbe in der Mitte eines Viertels (q 0 oben links, 1 oben rechts, 2 unten links, 3 unten rechts), gemittelt über 5 x 5
 * (in kleinen Bildern, etwa nur aus Gleichanteilen, der eine Pixel in der Mitte) */
const quadAt = (img, q) => {
    const ch = img.ch || 4, cx = Math.floor(img.w * (q % 2 ? 0.75 : 0.25)), cy = Math.floor(img.h * (q < 2 ? 0.25 : 0.75)), s = [0, 0, 0];
    const r = Math.min(img.w, img.h) >= 40 ? 2 : 0;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) for (let c = 0; c < 3; c++) s[c] += img.pixels[(y * img.w + x) * ch + c];
    return s.map((v) => v / ((2 * r + 1) * (2 * r + 1)));
};
const QUAD = [[230, 40, 40], [40, 200, 60], [40, 60, 220], [235, 235, 235]], GRAY = [20, 90, 160, 235];
const near = (a, b, tol, what) => a.forEach((v, i) => assert(Math.abs(v - b[i]) <= tol, what + ': ' + a.map(Math.round) + ' statt ' + b));
check('Albumcover lesen (jpeg.js, png.js): Baseline, Progressive, Unterabtastung, Restart-Marken, Graustufen, PNG-Arten', () => {
    // vier einfarbige Viertel: ganz gelesen und (Bild >= 8 x so groß wie gebraucht) nur aus den Gleichanteilen
    ['quad_base420.jpg', 'quad_base444.jpg', 'quad_422_rst.jpg', 'quad_prog444.jpg', 'quad_prog420_rst.jpg', 'quad_gray.jpg', 'quad_gray_prog.jpg'].forEach((f) => {
        const buf = coverFile(f), sz = Jpeg.size(buf), gray = /gray/.test(f);
        assert(sz && sz.w > 0 && sz.progressive === /prog/.test(f), f + ': Kopf ' + JSON.stringify(sz));
        const full = Jpeg.decode(buf), dc = Jpeg.decode(buf, Math.floor(Math.min(sz.w, sz.h) / 8));
        assert.deepStrictEqual([full.w, full.h, full.pixels.length], [sz.w, sz.h, sz.w * sz.h * 3], f + ': Größe');
        assert.deepStrictEqual([dc.w, dc.h], [Math.ceil(sz.w / 8), Math.ceil(sz.h / 8)], f + ': nur Gleichanteile, aber nicht 1/8');
        for (let q = 0; q < 4; q++) {
            const want = gray ? [GRAY[q], GRAY[q], GRAY[q]] : QUAD[q];
            near(quadAt(full, q), want, 8, f + ' Viertel ' + q);
            near(quadAt(dc, q), want, /420|422/.test(f) ? 30 : 10, f + ' Viertel ' + q + ' (Gleichanteile)');
        }
    });
    // wie ein Foto (Rauschen, alle Frequenzen): Gleichanteile = Mittel der 8 x 8 Pixel des ganz gelesenen Bilds
    const ph = coverFile('photo_prog444_rst.jpg'), pf = Jpeg.decode(ph), pd = Jpeg.decode(ph, 8);
    let diff = 0, n = 0;
    for (let by = 0; by < Math.floor(pf.h / 8); by++) for (let bx = 0; bx < Math.floor(pf.w / 8); bx++) for (let c = 0; c < 3; c++) {
        let a = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) a += pf.pixels[((by * 8 + y) * pf.w + bx * 8 + x) * 3 + c];
        diff += Math.abs(a / 64 - pd.pixels[(by * pd.w + bx) * 3 + c]); n++;
    }
    assert(diff / n < 2, 'Gleichanteile passen nicht zum ganzen Bild: ' + (diff / n).toFixed(2));
    // in Häppchen: ein Bild, das ganz gelesen wird, gibt oft ab (cover.js verteilt das auf Zeitscheiben)
    let yields = 0; const g = Jpeg.decoder(coverFile('cover_3.jpg'), 64); let r = g.next(); while (!r.done) { yields++; r = g.next(); }
    assert(yields > 100 && r.value.w === 400, 'gibt zu selten ab: ' + yields);
    // groß: nur Gleichanteile (Progressive: die Wechselanteile ungelesen übersprungen)
    [['cover_1.jpg', 75], ['cover_2.jpg', 80]].forEach((t) => assert.strictEqual(Jpeg.decode(coverFile(t[0]), 64).w, t[1], t[0]));
    // was nicht geht, wirft (cover.js fängt es ab); abgeschnitten hängt nicht
    assert.throws(() => Jpeg.decode(Buffer.from('kein jpeg, nur text')), /kein JPEG/);
    const sof = (m, prec) => Buffer.from([0xFF, 0xD8, 0xFF, m, 0, 17, prec, 0, 16, 0, 16, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xFF, 0xD9]);
    assert.throws(() => Jpeg.decode(sof(0xC9, 8)), /nicht unterstützt/, 'arithmetischer Code');
    assert.throws(() => Jpeg.decode(sof(0xC1, 12)), /8 Bit/, '12 Bit');
    // abgeschnitten in den Bilddaten: liest, was da ist (der Rest grau); in den Köpfen: wirft
    const cut = coverFile('photo_base420.jpg');
    assert.strictEqual(Jpeg.decode(cut.slice(0, Math.floor(cut.length * 0.8))).w, 160, 'abgeschnittenes Bild');
    assert.throws(() => Jpeg.decode(cut.slice(0, 200)), /JPEG/);
    // PNG: Palette (2 Bit), Graustufen, Graustufen + Alpha, RGB
    ['quad_pal.png', 'quad_gray.png', 'quad_ga.png'].forEach((f) => {
        const im = Png.decode(coverFile(f));
        for (let q = 0; q < 4; q++) near(quadAt(im, q), /gray|ga/.test(f) ? [GRAY[q], GRAY[q], GRAY[q]] : QUAD[q], 2, f + ' Viertel ' + q);
        assert.strictEqual(im.pixels[3], 255, f + ': Alpha');
    });
    assert.strictEqual(Png.decode(coverFile('cover_4.png')).w, 300);
    // Vorschaubild: die Mitte als Quadrat (128 x 96 -> 96 x 96 ab x 16), 64 px, runde Ecken
    const t = Cov.thumb(Jpeg.decode(coverFile('quad_base444.jpg')), 64, 8);
    assert.deepStrictEqual([t.w, t.h, t.pixels.length], [64, 64, 64 * 64 * 4]);
    const at = (x, y) => Array.from(t.pixels.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4));
    near(at(16, 16).slice(0, 3), QUAD[0], 8, 'oben links'); near(at(48, 16).slice(0, 3), QUAD[1], 8, 'oben rechts');
    near(at(16, 48).slice(0, 3), QUAD[2], 8, 'unten links'); near(at(48, 48).slice(0, 3), QUAD[3], 8, 'unten rechts');
    assert.strictEqual(at(0, 0)[3], 0, 'Ecke nicht rund'); assert.strictEqual(at(63, 63)[3], 0); assert.strictEqual(at(32, 0)[3], 255); assert.strictEqual(at(0, 32)[3], 255);
    assert(at(2, 2)[3] > 0 && at(2, 2)[3] < 255, 'Ecke ohne weichen Rand');
    assert.strictEqual(Cov.bytesOf([1, 2, 3]).length, 3); assert.strictEqual(Cov.bytesOf(null), null);
});
check('BC-Taste, CarPlay-Spielzeit und Cover in den Zusatzwerten (info.js)', () => {
    // BC-Taste: Bit 0x40 des Blinkerhebels; nicht, solange der Fernlichtassistent gedrückt ist
    assert.strictEqual(Info.bcOf({ operationColumnStalks: 0x40 }), true); assert.strictEqual(Info.bcOf({ operationColumnStalks: 0x41 }), true);
    assert.strictEqual(Info.bcOf({ operationColumnStalks: 1 }), false); assert.strictEqual(Info.bcOf(0x40), true);
    assert.strictEqual(Info.bcOf({ operationColumnStalks: 255 }), null); assert.strictEqual(Info.bcOf({}), null);
    assert.strictEqual(Info.bcOf({ operationColumnStalks: 0x40, statusPushButtonMainBeamAssistant: 1 }), null);
    assert.strictEqual(Info.bcOf({ operationColumnStalks: 0x40, statusPushButtonMainBeamAssistant: 'GEDRUECKT' }), null);
    assert.strictEqual(Info.bcOf({ operationColumnStalks: 0x40, statusPushButtonMainBeamAssistant: 'NICHT_GEDRUECKT' }), true);
    const h = {}, inst = {}, clk = { t: 5e6 };
    const signals = { watch: (iface, i, hs) => { h[iface] = hs; inst[iface] = i; return Promise.resolve({ available: true }); } };
    const info = new Info.Info({ log: { info() {}, warn() {} }, signals, clock: () => clk.t });
    let urgent = 0; info.onUrgent = () => { urgent++; };
    info.start();
    assert.strictEqual(inst[Info.IF.light], '1', 'Blinkerhebel nicht abonniert');
    assert(h[Info.IF.hmi].coverArt && h[Info.IF.cp].currentItemTime, 'Cover / Spielzeit von CarPlay nicht abonniert');
    const L = h[Info.IF.light], press = (field, ms) => { L[field]({ operationColumnStalks: 0x40 }); clk.t += ms; L[field]({ operationColumnStalks: 0 }); clk.t += 500; };
    L.IndicatorSteeringColumn({ operationColumnStalks: 0 }); L.IndicatorSteeringColumnComplete({ operationColumnStalks: 0 });
    press('IndicatorSteeringColumn', 200);
    assert.strictEqual(info.data().bc, 1, 'kurzer Druck nicht gezählt'); assert.strictEqual(urgent, 1, 'Druck wartet auf den Takt');
    press('IndicatorSteeringColumn', Info.BC_TAP_MS + 300);
    assert.strictEqual(info.data().bc, 1, 'langer Druck (BMW: Bordcomputer zurücksetzen) gezählt');
    // beide Felder melden denselben Druck: einmal
    L.IndicatorSteeringColumn({ operationColumnStalks: 0x40 }); L.IndicatorSteeringColumnComplete({ operationColumnStalks: 0x40 }); clk.t += 150;
    L.IndicatorSteeringColumn({ operationColumnStalks: 0 }); clk.t += 20; L.IndicatorSteeringColumnComplete({ operationColumnStalks: 0 }); clk.t += 500;
    assert.strictEqual(info.data().bc, 2, 'ein Druck doppelt gezählt');
    // Fernlichtassistent dazwischen: kein Druck; Blinker allein: kein Druck
    L.IndicatorSteeringColumn({ operationColumnStalks: 0x40 }); clk.t += 100; L.IndicatorSteeringColumn({ operationColumnStalks: 0x40, statusPushButtonMainBeamAssistant: 1 }); clk.t += 100; L.IndicatorSteeringColumn({ operationColumnStalks: 0 }); clk.t += 500;
    L.IndicatorSteeringColumn({ operationColumnStalks: 1 }); clk.t += 100; L.IndicatorSteeringColumn({ operationColumnStalks: 0 }); clk.t += 500;
    assert.strictEqual(info.data().bc, 2, 'Fernlichtassistent / Blinker als BC-Taste gezählt');
    // Spielzeit von CarPlay: nur für den Titel von CarPlay und nur ohne BMWs eigene
    h[Info.IF.cp].currentItemMetadata([{ key: 3, value: 'Song CP' }, { key: 5, value: 'Band' }]);
    h[Info.IF.cp].currentItemTime({ elapsed: 30, total: 180 });
    assert.strictEqual(info.data().media.total, 180000, 'Spielzeit von CarPlay fehlt');
    h[Info.IF.hmi].playerMetadata({ firstLineText: 'Radio 1', firstLineType: 3 });
    h[Info.IF.cp].currentItemTime({ elapsed: 40, total: 180 });
    assert.strictEqual(info.data().media.total, null, 'Spielzeit von CarPlay beim Radio');
    // Cover gehört zur Musik: ohne Titel keins
    info.cover.current = { id: 'x', w: 64, h: 64, pixels: Buffer.alloc(64 * 64 * 4) };
    assert.strictEqual(info.data().media.cover.id, 'x');
    info.m.title = ''; assert.strictEqual(info.data().media.cover, null, 'Cover ohne Musik');
    info.cover.stop();
});
check('Infokarte mit Cover und Blättern mit der BC-Taste (widgets.js)', () => {
    const C = Wg.COVER, img = { id: 'c1', w: C, h: C, pixels: Buffer.alloc(C * C * 4, 200) };
    const x = { oil: 92, coolant: 88, info: { bc: 0, range: 410, consumption: 6.3, avgSpeed: 54, outside: 12.5, tyres: { fl: 2.4, fr: 2.4, rl: 2.3, rr: 2.3 },
        media: { title: 'Song', artist: 'Band', playing: true, elapsed: 60000, total: 240000, src: 'cp', cover: img } } };
    // Karte mit Cover (seit 1.7.4): Cover groß mittig oben, darunter Titel, Interpret, Restzeit und Balken; kein Kopf
    const c = Wg.card('auto', x);
    assert.deepStrictEqual([c.head, c.foot, c.l3, c.cover.id, c.center], ['', '-3:00', '', 'c1', true]);
    const sh = Wg.shape(c), L0 = Wg.layout({ fit: { scale: 116, x: 0, y: 0 } });
    assert(sh.h <= L0.plateK.h, 'Karte mit Cover höher als ihr Platz: ' + sh.h);
    assert(C >= 80, 'Cover zu klein: ' + C);
    assert.strictEqual(sh.rows.cover, 12); assert(sh.rows.main >= 12 + C + 4, 'Titel unter dem Cover zu knapp');
    assert(sh.rows.sub >= sh.rows.main + Wg.PX.main && sh.rows.foot >= sh.rows.sub + Wg.PX.sub && sh.rows.bar >= sh.rows.foot + Wg.PX.foot && sh.rows.bar + Wg.BAR_H <= sh.h - 12, 'Zeilen mit Cover: ' + JSON.stringify(sh));
    // im Kombi: Bildebene C x C mittig über der Karte, Pixel nur bei neuem Bild; Titel und Interpret mittig, Restzeit rechts
    const clk = { t: 9e6 }, wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'auto', wPlate: 'glass', wBc: 'on' };
    const { k, run } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    const by = (op) => cr.msgs.filter((m) => m.op === op), ref = k.wg.fx.cover.ref;
    const im = by('image').filter((m) => m.ref === ref)[0].o;
    assert.deepStrictEqual([im.w, im.h, im.iw, im.ih], [C, C, C, C]);
    assert.strictEqual(by('pixels').filter((m) => m.ref === ref).length, 1, 'Cover nicht geschickt');
    assert.strictEqual(k.widgetState().cover, true); assert.strictEqual(k.widgetState().texts.head, undefined);
    const K = k.wg.fx.plateK.r;
    assert.strictEqual(k.wg.fx.cover.r.x, K.x + Math.round((K.w - C) / 2), 'Cover nicht mittig');
    const shC = Wg.shape(Wg.card('media', x));
    assert.strictEqual(k.wg.fx.cover.r.y, K.y + Math.round((K.h - shC.h) / 2) + 12, 'Cover nicht oben im Inhalt');
    const aligns = (name) => by('textStyle').filter((m) => m.ref === k.wg.el[name].ref && m.o.align).map((m) => m.o.align).pop();
    assert.deepStrictEqual([aligns('main'), aligns('sub'), aligns('foot')], ['center', 'center', 'right']);
    run(1500); assert.strictEqual(by('pixels').filter((m) => m.ref === ref).length, 1, 'Cover je Takt neu geschickt');
    x.info.media.cover = null; run(500);
    assert.strictEqual(k.widgetState().cover, false, 'Cover bleibt ohne Bild');
    assert.strictEqual(k.widgetState().texts.main, 'Song'); assert.strictEqual(k.widgetState().texts.sub2, undefined);
    // BC-Taste: im Kreis Musik -> Fahrt -> Motor -> Reifen -> (wieder wie eingestellt) Musik
    const kinds = [];
    for (let i = 0; i < 5; i++) { x.info.bc++; run(500); kinds.push(k.widgetState().card); }
    assert.deepStrictEqual(kinds, ['trip', 'temps', 'tpms', 'media', 'trip']);
    assert.deepStrictEqual([aligns('main'), aligns('foot')], ['left', 'left'], 'andere Karten nicht wieder linksbündig');
    assert.strictEqual(k.widgetState().pick, 'trip');
    x.info.bc++; x.info.bc++; x.info.bc++; run(500);
    assert.strictEqual(k.widgetState().card, 'media'); assert.strictEqual(k.widgetState().pick, null, 'zurück bei der Einstellung, aber nicht "automatisch"');
    // Musik in Pause: automatisch Fahrt; die BC-Taste erreicht trotzdem alle Karten
    x.info.media.playing = false; run(500);
    const k2 = [];
    for (let i = 0; i < 4; i++) { x.info.bc++; run(500); k2.push(k.widgetState().card); }
    assert.deepStrictEqual(k2, ['temps', 'tpms', 'media', 'trip']); assert.strictEqual(k.widgetState().pick, null);
    // Einstellung "aus": die Taste tut nichts; Drücke, während die Anzeigen weg sind, zählen nicht
    wo.wBc = 'off'; x.info.bc++; run(500); assert.strictEqual(k.widgetState().card, 'trip', 'BC-Taste trotz "aus"');
    wo.wBc = 'on';
    cr.emit('hosting', 'map', { state: 'waiting', reason: 'x' }); x.info.bc += 2; cr.emit('hosting', 'map', { state: 'live' }); run(500);
    assert.strictEqual(k.widgetState().card, 'trip', 'Drücke ohne Anzeigen gezählt');
});
check('Übergänge der Zusatzanzeigen (seit 1.7.3): weich einblenden, neue Karte blendet ein, Platten wachsen weich, ohne Dauer-Takt', () => {
    const clk = { t: 11e6 };
    const x = { speed: 9, oil: 92, coolant: 88, info: { bc: 0, range: 410, consumption: 6.3, avgSpeed: 54, outside: 12.5, media: { title: 'Song', artist: 'Band', playing: true, elapsed: 60000, total: 240000 } } };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'auto', wPlate: 'glass', wBc: 'on', smooth: 'anim' };
    const { k, run, q } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const opas = (ref) => cr.msgs.filter((m) => m.op === 'set' && m.ref === ref && m.o.opacity !== undefined).map((m) => m.o.opacity);
    const mark = cr.msgs.length;
    cr.emit('hosting', 'map', { state: 'live' });
    const W = k.wg, main = W.el.main.ref;
    // opacity nie in derselben Meldung wie visible (ein Renderer ohne opacity verwirft höchstens die eigene Meldung)
    assert(cr.msgs.every((m) => m.op !== 'set' || m.o.opacity === undefined || m.o.visible === undefined), 'opacity zusammen mit visible');
    // 0 vor dem Sichtbarwerden, dann in Schritten bis 1
    const firstVis = cr.msgs.findIndex((m, i) => i >= mark && m.op === 'set' && m.ref === main && m.o.visible === true);
    const firstOpa = cr.msgs.findIndex((m, i) => i >= mark && m.op === 'set' && m.ref === main && m.o.opacity !== undefined);
    assert(firstOpa >= 0 && firstOpa < firstVis && cr.msgs[firstOpa].o.opacity === 0, 'erscheint erst voll, dann dunkel');
    run(Wg.SHOW_MS + 100);
    let o = opas(main);
    assert(o.length >= 5 && o.length <= 14 && o[o.length - 1] === 1, 'Einblenden: ' + o.join(' '));
    for (let i = 1; i < o.length; i++) assert(o[i] >= o[i - 1], 'Einblenden nicht stetig: ' + o.join(' '));
    assert.strictEqual(k.widgetState().moving, 0, 'Übergang endet nicht');
    assert(!q.some((t) => t.every === Wg.STEP_MS), 'Takt der Übergänge läuft weiter');
    // neue Karte (BC-Taste): Inhalt ab SWAP_FROM; die Platte bleibt (seit 1.9.0 ein festes Rechteck)
    const pk = W.fx.plateK, n0 = opas(main).length, hs0 = cr.msgs.filter((m) => m.op === 'set' && m.ref === pk.ref && m.o.h !== undefined).length;
    x.info.bc++; run(Wg.TICK_MS);
    assert.strictEqual(k.widgetState().card, 'trip'); assert.strictEqual(pk.r.h, Wg.BOX.h, 'Platte nicht fest');
    run(Wg.SWAP_MS + 100);
    o = opas(main).slice(n0);
    assert(o[0] === Wg.SWAP_FROM && o[o.length - 1] === 1 && o.length >= 4, 'neue Karte blendet nicht ein: ' + o.join(' '));
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'set' && m.ref === pk.ref && m.o.h !== undefined).length, hs0, 'Platte ändert die Höhe');
    const box = cr.msgs.filter((m) => m.op === 'uniform' && m.ref === pk.ref && m.name === 'u_box').pop().v;
    assert.deepStrictEqual(box.slice(0, 2), [pk.r.w, Wg.BOX.h], 'Rand der Platte passt nicht zur Höhe');
    // Werte, die sich ändern (Reichweite): kein Einblenden
    const n1 = opas(main).length; x.info.range = 405; run(Wg.TICK_MS + 300);
    assert.strictEqual(opas(main).length, n1, 'neue Zahl blendet ein');
    // Tempo 9 -> 10: Platte wird in Schritten breiter
    const ps = W.fx.plateS, w0 = ps.d.w;
    x.speed = 10; clk.t += 200; k.update({ speed: 10, rpm: 1500 }, 'live'); run(Wg.GROW_MS + 100);
    const ws = cr.msgs.filter((m) => m.op === 'set' && m.ref === ps.ref && m.o.w !== undefined).map((m) => m.o.w);
    assert(ws.filter((ww) => ww > w0 && ww < ps.r.w).length >= 2 && ws[ws.length - 1] === ps.r.w, 'Platte des Tempos springt: ' + ws.join(' '));
    // Karte weg: sofort aus, kein Übergang offen
    cr.emit('hosting', 'map', { state: 'waiting', reason: 'x' });
    assert.strictEqual(k.widgetState().moving, 0); assert.strictEqual(W.vis.main, false);
    // "Zeigerbewegung direkt": ohne Übergänge
    const k2 = kombiWith(Object.assign({}, wo, { smooth: 'direct' }), { t: 1 }, { extra: () => x }).k; k2.show(true);
    const c2 = ClientMod.ClusterRender.last; c2.hello(Object.assign({ hostLayers: true }, HELLO)); c2.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(c2.msgs.filter((m) => m.op === 'set' && m.o.opacity !== undefined).length, 0, 'Übergänge trotz "direkt"');
    assert.strictEqual(Wg.ease(0), 0); assert.strictEqual(Wg.ease(1), 1); assert(Wg.ease(0.5) > 0.5, 'nicht ausklingend');
});
check('Shader der App (seit 1.7.4): keine Namen, die der Renderer selbst belegt (u_p & Co.), weicher Schatten als Standard', () => {
    // der Renderer (iDrive 7, RAMSES) gibt jedem Wort u_mvp, u_mv, u_m, u_v, u_p, u_normal in einem Shader die Bedeutung
    // einer Matrix; ein float u_p ließ bis 1.7.3 den Balken im Auto nicht kompilieren ("effect did not compile")
    const word = (src, w) => new RegExp('(^|[^A-Za-z0-9_])' + w + '(?![A-Za-z0-9_])').test(src);
    const shaders = { plate: Wg.FS_PLATE, bar: Wg.FS_BAR, L: Sh.fragment('L', {}), R: Sh.fragment('R', {}), shift: Sh.shiftFragment({}) };
    Object.keys(shaders).forEach((n) => Wg.RESERVED.forEach((w) => assert(!word(shaders[n], w), n + ' benutzt ' + w)));
    assert(word(Wg.FS_BAR, Wg.U_PROG) && Wg.RESERVED.indexOf(Wg.U_PROG) < 0);
    // weicher Schatten: Standard; über der Karte weich, ohne Karte scharf und deckend
    const x = { speed: 50, info: { media: { title: 'Song', artist: 'Band', playing: true, elapsed: 1000, total: 200000 } } };
    const { k } = kombiWith({ map: 'full', widgets: 'always', wSpeed: 'on', wRight: 'media' }, { t: 3e6 }, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const soft = () => cr.msgs.filter((m) => m.op === 'uniform' && m.name === 'u_soft' && m.ref === k.wg.fx.plateK.ref).pop().v[0];
    assert.strictEqual(soft(), 0, 'ohne Karte weich (BMWs Inhalt schiene am Rand durch)');
    cr.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(soft(), Wg.PLATE.soft.soft, 'über der Karte nicht weich');
    const line = cr.msgs.filter((m) => m.op === 'uniform' && m.name === 'u_line' && m.ref === k.wg.fx.plateK.ref).pop().v;
    assert.strictEqual(line[3], 0, 'weicher Schatten mit Rand');
});
check('Suche nach dem Abstandstempomaten (seit 1.8.4, schärfer seit 1.8.5): Namensräume, Assistenz mit Feldern, strenge Treffer, Format; wirft nie', () => {
    const A = require(path.join(APP, 'accscan'));
    ['ACCStatus', 'statusAcc', 'accState', 'statusACC_Active', 'ACC_STATE', 'CruiseControl', 'speedDesired', 'GapVehicleDrivingAhead', 'statusSpeedLimiter', 'LDM_Status'].forEach((w) => assert(A.hit(w), 'nicht gefunden: ' + w));
    // Fehltreffer aus dem Auto (1.8.4) und andere
    ['access', 'accept', 'account', 'AccumulatedEnergy', 'statusShowTimeDate', 'targetTemperature', 'ACCESS', 'DISK_ACCESS_OK', 'REQUESTACCEPTED', 'STEUERUNG_VISIONACCESS_IDG',
        'AccelerationLongitudinalLateralProvision', 'vehicleAccelerationLongitudinalEstimated', 'ControlFunctionFollowMeHome', 'DTC_MGU_KDS_MEMORY_ACCESS_FAILURE'].forEach((w) => assert(!A.hit(w), 'fälschlich gefunden: ' + w));
    // Katalog im Format aus dem Auto: datatypes, instanceIDs, interfaces, version
    const cat = { version: 3, instanceIDs: {}, datatypes: {
        'de.bmw.dass.DassTypes.AccStateEnum': { values: ['OFF', 'ACTIVE', 'INTERRUPTED'] },
        'de.bmw.bodytypes.BodyTypes.SmartAccessVersion': { values: ['SMARTACCESS_KML_BT'] } },
        interfaces: {
        'de.bmw.dass.GapVehicleAhead': { GapVehicleAhead: { GapVehicleDrivingAhead: { outputs: { frontVehicleGapX: { dataRef: 'u16' }, cRC: {} }, selective: 1 }, DataFrontVehicle: {} } },
        'de.bmw.dass.SpeedInfo': { SpeedInfo: { statusSpeed: {} } },
        'de.bmw.infotainment.KombiIF': { KombiIF: { statusDisplayCruiseControl: { outputs: { speedDesired: {}, statusAccActive: {} } }, statusShowTimeDate: {} } },
        'de.bmw.chassis.AccelerationLongitudinalLateralProvision': { AccelerationLongitudinalLateralProvision: { accelerationLateralCog: { outputs: { cRC: {} } } } },
        'de.bmw.body.Access': { Access: { accessCode: {} } } } };
    const L = A.scan(JSON.stringify(cat)), all = L.join(' | ');
    assert(/5 Schnittstellen, 2 Datentypen, oben: version, instanceIDs, datatypes, interfaces/.test(L[0]), L[0]);
    assert(L.some((l) => /^Namensräume: de\.bmw\.body 1, de\.bmw\.chassis 1, de\.bmw\.dass 2, de\.bmw\.infotainment 1$/.test(l)), all);
    assert(L.some((l) => /^Assistenz de\.bmw\.dass\.GapVehicleAhead: GapVehicleDrivingAhead, GapVehicleDrivingAhead\.frontVehicleGapX, DataFrontVehicle$/.test(l)), 'Felder der Assistenz: ' + all);
    assert(L.some((l) => /^Assistenz de\.bmw\.dass\.SpeedInfo: statusSpeed$/.test(l)), all);
    assert(L.some((l) => /^de\.bmw\.infotainment\.KombiIF: statusDisplayCruiseControl, statusDisplayCruiseControl\.speedDesired, statusDisplayCruiseControl\.statusAccActive$/.test(l)), all);
    assert(L.some((l) => /^Typ de\.bmw\.dass\.DassTypes\.AccStateEnum: OFF, ACTIVE, INTERRUPTED$/.test(l)), 'Datentyp: ' + all);
    assert(!/Access|Acceleration|SMARTACCESS|statusShowTimeDate/.test(all.replace(/^Namensräume.*$/m, '').replace(/Namensräume[^|]*/, '')), 'Fehltreffer: ' + all);
    assert(L.some((l) => /^Format de\.bmw\.dass\.GapVehicleAhead: \{"GapVehicleAhead"/.test(l)), 'Format: ' + all);
    assert.deepStrictEqual(A.scan('{"x":1}'), ['Katalog: 0 kB, 0 Schnittstellen, 0 Datentypen, oben: x', 'Namensräume: (keine)', 'nichts gefunden']);
    assert(/kein JSON/.test(A.scan('kaputt')[0]));
    // lange Listen umgebrochen, höchstens 120 Zeilen
    const many = { interfaces: {} };
    for (let i = 0; i < 300; i++) many.interfaces['de.bmw.x' + i + '.Cruise' + i] = { fields: [{ name: 'cruiseSetSpeedValueWithAVeryLongName' + i }] };
    const M = A.scan(JSON.stringify(many));
    assert(M.length <= 120 && /Zeilen mehr/.test(M[M.length - 1]) && M.every((l) => l.length <= 260), M.length);
    assert(M.filter((l) => /Namensräume/.test(l)).length === 2 && M.some((l) => /Zeilen Namensräume mehr/.test(l)), 'Namensräume nicht begrenzt');
    // Datei fehlt: eine Zeile, kein Fehler
    const lines = [], lg = { info: (m) => lines.push(m), warn: (m) => lines.push('W ' + m) };
    A.run(lg, { file: '/x.json', readFile: (f, enc, cb) => { const e = new Error('nope'); e.code = 'EACCES'; cb(e); } });
    assert(lines.length === 1 && /nicht lesbar \(\/x\.json\): EACCES/.test(lines[0]), lines.join(' | '));
    lines.length = 0; A.run(lg, { mode: 'scan', readFile: (f, enc, cb) => cb(null, JSON.stringify(cat)) });
    assert(lines.length === L.length && lines.every((l) => l.indexOf('acc-suche: ') === 0), lines.join(' | '));
    lines.length = 0; A.run(lg, { readFile: () => { throw new Error('kaputt'); } });
    assert(lines.length === 1 && /^W acc-suche/.test(lines[0]), 'wirft');
});
check('Einzelheiten zum Abstandstempomaten (seit 1.8.6): Rohtext von FASuS und GapVehicleAhead, Instanzen, verwiesene Datentypen in zwei Stufen', () => {
    const A = require(path.join(APP, 'accscan'));
    const T = 'de.bmw.infotainment.fasustypes.FASuSTypes.';
    const cat = { version: 3,
        instanceIDs: { 'de.bmw.infotainment.fasus.FASuS': ['1'] },
        datatypes: {},
        interfaces: {
            'de.bmw.infotainment.fasus.FASuS': { fields: [{ name: 'displayDriverAssistenceSystemLongitudinalGuidance', dataRef: T + 'DisplayDriverAssistenceSystemLongitudinalGuidanceWrapper' }] },
            'de.bmw.dass.GapVehicleAhead': { GapVehicleAhead: { GapVehicleDrivingAhead: { dataRef: 'GapVehicleDrivingAheadWrapper' } } },
            'de.bmw.body.Other': { x: { dataRef: T + 'Unused' } } } };
    cat.datatypes[T + 'DisplayDriverAssistenceSystemLongitudinalGuidanceWrapper'] = { members: [{ name: 'displayXCC', dataRef: 'FASuSTypes.DisplayXCC' }, { name: 'valueRequestSpeed', dataRef: 'uint16' }, { name: 'activeFunctionDriverAssistenceSystemLDM', dataRef: 'ActiveFunctionDriverAssistenceSystemLDM' }] };
    cat.datatypes[T + 'DisplayXCC'] = { values: ['ACC_AKTIV', 'ACC_AUS'] };
    cat.datatypes[T + 'ActiveFunctionDriverAssistenceSystemLDM'] = { values: ['XCC_AKTIV', 'SLD_AKTIV'] };
    cat.datatypes[T + 'Unused'] = { values: ['NIE'] };
    cat.datatypes['de.bmw.dasstypes.DASSTypes.GapVehicleDrivingAheadWrapper'] = { members: [{ name: 'gapVehicleDrivingAhead' }] };
    const L = A.detail(JSON.stringify(cat)), all = L.join(' | ');
    assert(/^Einzelheiten: 3 Schnittstellen, 5 Datentypen$/.test(L[0]), L[0]);
    assert(L.some((l) => /^Roh de\.bmw\.infotainment\.fasus\.FASuS: \{"fields"/.test(l)), all);
    assert(L.some((l) => /^Instanzen de\.bmw\.infotainment\.fasus\.FASuS: \["1"\]$/.test(l)), all);
    assert(L.some((l) => /^Typ .*LongitudinalGuidanceWrapper: \{"members"/.test(l)), 'Hülle: ' + all);
    assert(L.some((l) => /^Typ .*FASuSTypes\.DisplayXCC: \{"values":\["ACC_AKTIV","ACC_AUS"\]\}$/.test(l)), 'Teil mit Pfad: ' + all);
    assert(L.some((l) => /^Typ .*ActiveFunctionDriverAssistenceSystemLDM: .*XCC_AKTIV/.test(l)), 'Teil mit Kurznamen: ' + all);
    assert(L.some((l) => /^Typ de\.bmw\.dasstypes\.DASSTypes\.GapVehicleDrivingAheadWrapper/.test(l)), 'GapVehicleAhead: ' + all);
    assert(!/Unused|NIE/.test(all), 'nicht verwiesener Typ gelistet: ' + all);
    // lange Rohtexte gekürzt, fehlende Schnittstelle genannt, höchstens 110 Zeilen
    cat.interfaces['de.bmw.infotainment.fasus.FASuS'].big = 'x'.repeat(5000);
    const B = A.detail(JSON.stringify(cat));
    assert(B.some((l) => /Zeichen mehr/.test(l)) && B.every((l) => l.length <= 260), 'nicht gekürzt');
    delete cat.interfaces['de.bmw.dass.GapVehicleAhead'];
    assert(A.detail(JSON.stringify(cat)).some((l) => l === 'de.bmw.dass.GapVehicleAhead: nicht im Katalog'));
    assert(/kein JSON/.test(A.detail('kaputt')[0]));
    // run schreibt seit 1.8.6 die Einzelheiten
    const lines = [], lg = { info: (m) => lines.push(m), warn: (m) => lines.push('W ' + m) };
    A.run(lg, { readFile: (f, enc, cb) => cb(null, JSON.stringify(cat)) });
    assert(/^acc-suche: Einzelheiten/.test(lines[0]), lines[0]);
    // seit 1.9.0 kurz: je Datentyp Kurzname und Werte (so steht im QR-Log, was displayXCC usw. sein kann)
    cat.interfaces['de.bmw.dass.GapVehicleAhead'] = { GapVehicleAhead: { GapVehicleDrivingAhead: { dataRef: 'GapVehicleDrivingAheadWrapper' } } };
    delete cat.interfaces['de.bmw.infotainment.fasus.FASuS'].big;
    const V = A.values(JSON.stringify(cat)), vall = V.join(' | ');
    assert(V.some((l) => /^DisplayDriverAssistenceSystemLongitudinalGuidanceWrapper: displayXCC, valueRequestSpeed, activeFunctionDriverAssistenceSystemLDM$/.test(l)), vall);
    assert(V.some((l) => l === 'DisplayXCC: ACC_AKTIV, ACC_AUS'), 'Werte der Aufzählung: ' + vall);
    assert(V.some((l) => l === 'ActiveFunctionDriverAssistenceSystemLDM: XCC_AKTIV, SLD_AKTIV'), vall);
    assert(V.some((l) => /^GapVehicleDrivingAheadWrapper: gapVehicleDrivingAhead$/.test(l)), vall);
    assert(!/Unused|\{/.test(vall) && V.length <= 40, 'kein Rohtext, kurz: ' + vall);
    // run 'search': einmal gelesen, seit 1.9.7 erst vorne-suche, dann eine Zeile reifen-suche, dann telefon-suche (bis
    // 1.9.6 acc-werte)
    const sl = [], reads = [];
    A.run({ info: (m) => sl.push(m), warn: (m) => sl.push('W ' + m) }, { mode: 'search', readFile: (f, enc, cb) => { reads.push(f); cb(null, JSON.stringify(cat)); } });
    assert.strictEqual(reads.length, 1, 'Katalog mehrmals gelesen');
    const firstR = sl.findIndex((l) => /^reifen-suche: /.test(l));
    assert(firstR > 0 && sl.slice(0, firstR).every((l) => /^vorne-suche: /.test(l)) && sl.slice(firstR + 1).length >= 1 && sl.slice(firstR + 1).every((l) => /^telefon-suche: /.test(l)), sl.join(' | '));
    const bad = []; A.run({ info: (m) => bad.push(m), warn: (m) => bad.push('W ' + m) }, { mode: 'search', readFile: (f, enc, cb) => cb(null, 'kaputt') });
    assert(bad.length === 1 && /kein JSON/.test(bad[0]), bad.join(' | '));
});
check('Suche nach dem Fahrzeug davor (seit 1.9.7): Werte von displayGapInformation, GapVehicleAhead mit Typen und Werten, Träger der Symbole, kurz', () => {
    const A = require(path.join(APP, 'accscan'));
    const F = 'de.bmw.infotainment.fasustypes.FASuSTypes.', D = 'de.bmw.dasstypes.DASSTypes.', DD = 'de.bmw.infotainment.displaydatatypes.DisplayDataTypes.';
    const ifc = (o) => ({ fields: o });
    const cat = { instanceIDs: { 'de.bmw.dass.GapVehicleAhead': ['1'] }, datatypes: {}, interfaces: {
        'de.bmw.infotainment.fasus.FASuS': ifc({ displayDriverAssistenceSystemLongitudinalGuidance: { dataRef: F + 'Wrapper', getter: { id: 1 }, notifier: { id: 2 } } }),
        // wie im Auto: Felder als Objekt, nur Benachrichtigung
        'de.bmw.dass.GapVehicleAhead': ifc({ GapVehicleDrivingAhead: { dataRef: D + 'GapVehicleDrivingAheadWrapper', notifier: { id: 3 } },
            DataFrontVehicle: { dataRef: D + 'DataFrontVehicleWrapper', notifier: { id: 4 } } }),
        'de.bmw.infotainment.displaydataserver.DisplayDataServer': ifc({ ldmDisplay: { dataRef: 'de.bmw.infotainment.displaydataservertypes.DisplayDataServerTypes.DisplayLDM', notifier: { id: 5 } }, other: { dataRef: 'UInt8', getter: { id: 6 } } }),
        'de.bmw.infotainment.vehicle.TPMS': ifc({ statusTyrePressure: { dataRef: 'de.bmw.infotainment.vehicletypes.VehicleTypes.TyrePressureWrapper', getter: { id: 7 } }, statusTargetTyrePressure: { dataRef: 'de.bmw.infotainment.vehicletypes.VehicleTypes.TargetTyrePressureWrapper', getter: { id: 8 }, notifier: { id: 9 } } }),
    } };
    const dt = cat.datatypes;
    dt[F + 'Wrapper'] = { members: [{ name: 'cRCx', dataRef: 'UInt8' }, { name: 'displayGapInformation', dataRef: 'FASuSTypes.DisplayGapInformation' }] };
    dt[F + 'DisplayGapInformation'] = { values: ['ANZEIGE_DER_AI', 'KEINE_ANZEIGE_DER_AI', 'SIGNAL_UNBEFUELLT'] };
    dt[D + 'GapVehicleDrivingAheadWrapper'] = { members: [{ name: 'statusMeasurementVehicleDrivingAhead', dataRef: D + 'StatusMeasurementVehicleDrivingAhead' }, { name: 'gapVehicleDrivingAhead', dataRef: 'UInt8' }] };
    dt[D + 'StatusMeasurementVehicleDrivingAhead'] = { values: ['GEMESSEN', 'NICHT_GEMESSEN'] };
    dt[D + 'DataFrontVehicleWrapper'] = { members: [{ name: 'qualifierEventDataFunctionFrontVehicle', dataRef: D + 'QualifierEventDataFunctionFrontVehicle' }, { name: 'frontVehicleGapX', dataRef: 'UInt16' }] };
    dt[D + 'QualifierEventDataFunctionFrontVehicle'] = { values: ['EVENT_DATA_AVAILABLE', 'EVENT_DATA_NOT_AVAILABLE'] };
    dt[DD + 'LDMIconId'] = { values: ['ACC_WITHOUT_TARGET_OBJECT', 'ACC_WITH_TARGET_OBJECT', 'OFF'] };
    dt['de.bmw.infotainment.displaydataservertypes.DisplayDataServerTypes.DisplayLDM'] = { members: [{ name: 'iconId', dataRef: DD + 'LDMIconId' }] };
    dt['de.bmw.infotainment.vehicletypes.VehicleTypes.TargetTyrePressureWrapper'] = { members: [{ name: 'targetPressureTyreFLH', dataRef: 'UInt16' }] };
    const L = A.ahead(JSON.stringify(cat)), all = L.join(' | ');
    assert(/^displayGapInformation DisplayGapInformation: ANZEIGE_DER_AI, KEINE_ANZEIGE_DER_AI, SIGNAL_UNBEFUELLT$/.test(L[0]), 'zuerst die Werte: ' + all);
    assert.strictEqual(L[1], 'GapVehicleAhead (Instanz ["1"]): GapVehicleDrivingAhead:GapVehicleDrivingAheadWrapper s, DataFrontVehicle:DataFrontVehicleWrapper s', all);
    assert(L.indexOf('GapVehicleDrivingAheadWrapper: statusMeasurementVehicleDrivingAhead:StatusMeasurementVehicleDrivingAhead, gapVehicleDrivingAhead:UInt8') > 1, all);
    assert(L.indexOf('  statusMeasurementVehicleDrivingAhead: GEMESSEN, NICHT_GEMESSEN') > 1, 'Werte der Teile: ' + all);
    assert(L.indexOf('  qualifierEventDataFunctionFrontVehicle: EVENT_DATA_AVAILABLE, EVENT_DATA_NOT_AVAILABLE') > 1, all);
    assert(L.indexOf('Träger de.bmw.infotainment.displaydataserver.DisplayDataServer.ldmDisplay s: DisplayLDM → LDMIconId') > 1, 'Träger: ' + all);
    assert(L.some((l) => /^LDMIconId: .*ACC_WITH_TARGET_OBJECT/.test(l)), all);
    assert(!/other|cRCx|TyrePressure/.test(all) && L.length <= 40 && L.every((l) => l.length <= 250), all);
    // Reihenfolge: Werte, GapVehicleAhead, Träger, Typen
    const at = (re) => L.findIndex((l) => re.test(l));
    assert(at(/^displayGap/) < at(/^GapVehicleAhead/) && at(/^GapVehicleAhead/) < at(/^Träger/) && at(/^Träger/) < at(/^LDMIconId/), all);
    // viele Träger: höchstens zwölf und die Zahl der übrigen; lange Liste gekürzt
    for (let i = 0; i < 20; i++) cat.interfaces['de.bmw.x.Display' + (i < 10 ? '0' : '') + i] = ifc({ ldm: { dataRef: 'de.bmw.infotainment.displaydataservertypes.DisplayDataServerTypes.DisplayLDM', notifier: {} } });
    const M = A.ahead(JSON.stringify(cat));
    assert.strictEqual(M.filter((l) => /^Träger /.test(l)).length, 12, M.join(' | '));
    assert(M.indexOf('… 9 Träger mehr') > 0 && M.length <= 40, M.join(' | '));
    // fehlt etwas, steht es da
    delete cat.interfaces['de.bmw.dass.GapVehicleAhead']; delete dt[F + 'DisplayGapInformation'];
    const N = A.ahead(JSON.stringify(cat));
    assert(/^displayGapInformation: Typ nicht gefunden/.test(N[0]) && N[1] === 'GapVehicleAhead: nicht im Katalog', N.join(' | '));
    // searchLines: vorne-suche, dann das Feld des Solldrucks, dann das Telefon (seit 1.9.7)
    cat.interfaces = { 'de.bmw.infotainment.vehicle.TPMS': cat.interfaces['de.bmw.infotainment.vehicle.TPMS'] };
    const S = A.searchLines(JSON.stringify(cat)), sr = S.findIndex((l) => /^reifen-suche: /.test(l));
    assert.strictEqual(S[sr], 'reifen-suche: Solldruck: TPMS.statusTargetTyrePressure TargetTyrePressureWrapper rs', S.join(' | '));
    assert(S.slice(0, sr).every((l) => /^vorne-suche: /.test(l)) && /FASuS nicht im Katalog/.test(S[0]), S.join(' | '));
    assert.deepStrictEqual(S.slice(sr + 1), ['telefon-suche: ConnectivityAggregator: nicht im Katalog', 'telefon-suche: andere Schnittstellen der Telefonie: keine'], S.join(' | '));
    assert.deepStrictEqual(A.searchLines('kaputt').length, 1);
    // die Suche hat eine neue Fassung: läuft im Auto einmal neu
    assert(/^[0-9a-f]{8,}$/.test(A.PRINT), A.PRINT);
});
check('Fahrzeug davor (seit 1.9.8, ahead.js): Werte aus den QR-Logs vom 16. und 18.12.2026 gedeutet, Platz nach Abstand in Sekunden, kurz gehalten, Protokoll kurz und je Fahrt', () => {
    const Ah = require(path.join(APP, 'ahead'));
    const b = Ah.brief({ cRCDataFrontVehicle: 3, aLIVDataFrontVehicle: 4, frontVehicleObjectID: 7, frontVehicleGapX: 250, qualifierEventDataFunctionFrontVehicle: 'EVENT_DATA_AVAILABLE' });
    assert.deepStrictEqual(b, { id: 7, x: 250, q: 'EVENT_DATA_AVAILABLE' });
    // genau so im Auto: kein Fahrzeug; Fahrzeug 24,7 m; Fahrzeug weiter, als gap zählt
    const G0 = { mess: 'KEIN_ELEMENT_GEMESSEN', gap: 253, typ: 'SIGNAL_UNGUELTIG' }, F0 = { id: 253, x: 4093 }, G = (gap) => ({ mess: 'ELEMENT__GEMESSEN', gap });
    const M = (g, f) => { const m = Ah.measure(g, f); return [m.on, m.d === null ? null : Math.round(m.d * 10) / 10, m.far]; };
    assert.deepStrictEqual(M(G0, F0), [false, null, false]);
    assert.deepStrictEqual(M(G(124), { id: 27, x: 247 }), [true, 24.7, false]);
    assert.deepStrictEqual(M(G(124), null), [true, 24.8, false], 'ohne x nicht aus gap');
    assert.deepStrictEqual(M(G(252), { id: 16, x: 832 }), [true, 83.2, false], 'x jenseits von 50 m nicht genommen');
    assert.deepStrictEqual(M(G(252), { id: 16, x: 504 }), [true, 50.4, true], 'x am Anschlag als genauer Abstand');
    assert.deepStrictEqual(M(G(252), F0), [true, 50.4, true]);
    assert.deepStrictEqual(M(G(253), F0), [true, null, false], 'erfasst, ohne Abstand');
    assert.deepStrictEqual(M(G0, { id: 27, x: 247 }), [false, null, false], 'die Messung gilt zuerst');
    assert.deepStrictEqual(M(null, { id: 27, x: 247 }), [true, 24.7, false]); assert.deepStrictEqual(M(null, F0), [false, null, false]);
    assert.deepStrictEqual(M({ mess: 1, gap: 100 }, null), [true, 20, false], 'Messung als Zahl'); assert.deepStrictEqual(M({ mess: 0, gap: 253 }, null), [false, null, false]);
    // Platz: je Stufe genau ihr Abstand, näher kleiner, weiter größer, ohne Sprung, begrenzt
    [0, 20, 33, 60, 100, 130].forEach((v) => {
        const D = Ah.GAP_S.map((t) => Ah.GAP_0 + t * Math.max(2, v / 3.6));
        D.forEach((d, i) => assert(Math.abs(Ah.placeOf(d, v) - (i + 1)) < 1e-9, 'Stufe ' + (i + 1) + ' bei ' + v + ' km/h: ' + Ah.placeOf(d, v)));
        let last = Ah.PLACE_MIN;
        for (let d = 0.5; d < 250; d += 0.25) { const q = Ah.placeOf(d, v); assert(q >= last && q - last < 0.35 && q >= Ah.PLACE_MIN && q <= Ah.PLACE_MAX, 'Platz bei ' + [d, v] + ': ' + last + ' -> ' + q); last = q; }
        assert.strictEqual(last, Ah.PLACE_MAX);
    });
    // im Auto mit ACC auf Stufe 3 (14 Werte, Auto davor 9 m/s): das Auto steht dann im Mittel am Ende der 3 Streifen
    const q3 = [247, 226, 212, 217, 222, 224, 217, 202, 201, 217, 216, 208, 220, 207].map((x) => Ah.placeOf(x / 10, 33)).reduce((s1, x) => s1 + x, 0) / 14;
    assert(q3 > 2.8 && q3 < 3.3, 'Stufe 3 aus dem Log: ' + q3);
    // 18.12.2026 auf der Autobahn, ACC Stufe 3, gleichmäßig hinter einem Auto (17:44 bis 17:46, x weiter als 50 m): seit 1.9.9
    // auch dort am Ende der 3 Streifen (1.9.8: im Mittel 2,8)
    const hw = [[613, 111], [588, 110], [600, 109], [599, 110], [599, 109], [596, 109], [625, 109], [604, 109], [605, 111]];
    const q3h = hw.map((x) => Ah.placeOf(x[0] / 10, x[1])).reduce((s1, x) => s1 + x, 0) / hw.length;
    assert(q3h > 2.9 && q3h < 3.1, 'Stufe 3 auf der Autobahn: ' + q3h);
    assert.deepStrictEqual([Ah.GAP_0, Ah.GAP_S], [5, [0.9, 1.35, 1.8, 2.25]]);
    // Klasse: abonniert, Zustand, kurz gehalten, veraltet
    const logs = [], clk = { t: 1000 }, w = {}, places = [];
    let accSt = null, kmh = 33;
    const acc = { state: () => accSt };
    const signals = { watch: (iface, inst, h) => { w.iface = iface; w.inst = inst; w.h = h; return Promise.resolve({ available: true }); } };
    const A3 = { mode: 'acc', active: true, speed: 38, bars: 3, target: true };
    const a = new Ah.Ahead({ log: { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) }, signals, acc, speed: () => kmh, clock: () => clk.t });
    a.onPlace = (q) => places.push(q);
    a.start();
    assert.strictEqual(w.iface, 'de.bmw.dass.GapVehicleAhead'); assert.strictEqual(w.inst, '1');
    assert.deepStrictEqual(Object.keys(w.h).sort(), ['DataFrontVehicle', 'DataFrontVehicleExtended', 'GapVehicleDrivingAhead']);
    // noch kein Wert: FASuS entscheidet (Bit 4), das Auto dann am Ende des Teppichs; Begrenzer und aus bleiben
    assert.strictEqual(a.state(), null);
    assert.strictEqual(a.add(A3).car, 3); assert.strictEqual(a.add(Object.assign({}, A3, { target: false })).car, null);
    assert.strictEqual(a.add(null), null); assert.strictEqual(a.add({ mode: 'lim', active: true, speed: 80, bars: 0, target: false }).car, undefined);
    const send = (d, ms) => {
        clk.t += ms === undefined ? 60 : ms;
        w.h.DataFrontVehicle({ cRCDataFrontVehicle: clk.t % 256, frontVehicleObjectID: d ? 27 : 253, frontVehicleGapX: d ? Math.round(d * 10) : 4093 });
        w.h.GapVehicleDrivingAhead({ statusMeasurementVehicleDrivingAhead: d ? 'ELEMENT__GEMESSEN' : 'KEIN_ELEMENT_GEMESSEN', gapVehicleDrivingAhead: d ? Math.min(252, Math.round(d * 5)) : 253 });
    };
    send(0); assert.strictEqual(a.state().on, false); assert.strictEqual(a.add(A3).car, null, 'Schnittstelle sagt keins, FASuS zählt nicht');
    send(24.7); assert(Math.abs(a.add(A3).car - Ah.placeOf(24.7, 33)) < 1e-9 && a.add(A3).car > 3.5, String(a.add(A3).car)); assert.strictEqual(A3.car, undefined, 'Zustand von acc.js verändert');
    send(0, 100); assert(a.add(A3).car > 3, 'kurz verloren: schon weg'); send(0, Ah.HOLD_MS + 50); assert.strictEqual(a.add(A3).car, null, 'zu lange gehalten');
    send(20); clk.t += Ah.FRESH_MS + 1; assert.strictEqual(a.state(), null, 'veraltet'); assert.strictEqual(a.add(A3).car, 3);
    // "weiter als 50 m" auf der Autobahn: nie näher als das Ende des Teppichs
    kmh = 108; clk.t += 60; w.h.GapVehicleDrivingAhead({ statusMeasurementVehicleDrivingAhead: 'ELEMENT__GEMESSEN', gapVehicleDrivingAhead: 252 });
    assert(Ah.placeOf(50.4, 108) < 2.5); assert.strictEqual(a.add(A3).car, 3);
    // Protokoll: ohne Tempomat nur der erste Wert jedes Felds
    w.h.DataFrontVehicleExtended({ frontVehicleExtendedObjectID: 27, frontVehicleExtendedWidth: 16 });
    assert.deepStrictEqual(logs.map((l) => l.replace(/\{.*/, '')), ['vorne: erstes front ', 'vorne: erstes gap ', 'vorne: erstes ext '], logs.join(' | ')); assert.strictEqual(places.length, 0, 'Bild ohne Tempomat');
    // mit Tempomat: kommt, geht, sonst höchstens alle SAMPLE_MS; der Platz fürs Bild öfter, aber nicht jede Meldung
    accSt = A3; kmh = 35; logs.length = 0;
    for (let i = 0; i < 50; i++) send(24.7);
    assert.strictEqual(logs.length, 1, logs.join(' | ')); assert.strictEqual(logs[0], 'vorne: 24,7 m, Platz 3,5 (gap 124, x 247) | ACC an, 3 Striche, Ziel ja, 35 km/h');
    assert(places.length >= 15 && places.length <= 20, 'Platz ' + places.length + ' mal in 3 s');
    for (let t = 0; t < Ah.SAMPLE_MS; t += 500) send(30, 500);
    assert.strictEqual(logs.length, 2); for (let i = 0; i < 4; i++) send(0, 300);
    assert.strictEqual(logs[2], 'vorne: kein Fahrzeug (gap 253, x 4093) | ACC an, 3 Striche, Ziel ja, 35 km/h'); assert.strictEqual(places[places.length - 1], null);
    for (let i = 0; i < 400; i++) send(i % 2 ? 40 : 0, 1000);
    assert(a.lines === Ah.MAX_LOG && logs.length === Ah.MAX_LOG - 3, 'nicht begrenzt: ' + logs.length);
    // neue Fahrt (seit 1.9.9): wieder Zeilen, gleich die erste Messung; die ersten Werte der Felder nicht noch einmal
    a.newDrive(); send(40, 1000); assert.strictEqual(logs.length, Ah.MAX_LOG - 2); assert(/^vorne: 40,0 m, Platz /.test(logs[logs.length - 1]), logs[logs.length - 1]);
    for (let i = 0; i < 400; i++) send(i % 2 ? 40 : 0, 1000);
    assert.strictEqual(logs.length, 2 * Ah.MAX_LOG - 3); assert.strictEqual(logs.filter((l) => /erstes/.test(l)).length, 0, 'erste Werte noch einmal');
    assert(logs.every((l) => /^vorne: /.test(l) && l.length <= 120), logs.filter((l) => l.length > 120).join(' | '));
    // kaputte Werte, kein Tempomat-Objekt: wirft nicht
    const l2 = [], b2 = new Ah.Ahead({ log: { info: (m) => l2.push(m), warn: (m) => l2.push('W ' + m) }, signals, acc: null });
    b2.start(); w.h.DataFrontVehicle(null); w.h.GapVehicleDrivingAhead(5); w.h.GapVehicleDrivingAhead({ big: 'x'.repeat(1000) });
    assert.deepStrictEqual(l2, ['vorne: erstes front null', 'vorne: erstes gap 5']);
    // app.json: optional, drei Felder nur mit Benachrichtigung; main.js gibt den Platz an die Zusatzanzeigen
    const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), sg = app.signals['de.bmw.dass.GapVehicleAhead'];
    assert(sg && sg._optional && sg.GapVehicleDrivingAhead === 's' && sg.DataFrontVehicle === 's' && sg.DataFrontVehicleExtended === 's', JSON.stringify(sg));
    const ms = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert(/acc\.newDrive\(\); ahead\.newDrive\(\)/.test(ms) && /c === 10 && condWas !== null && condWas !== 10/.test(ms) && /driveCheck\(\); decide\(\)/.test(ms) && /acc: ahead\.add\(acc\.state\(\)\)/.test(ms) && /ahead\.onPlace = \(place\) => kombi\.carNow\(place\)/.test(ms) && /ahead\.start\(\)/.test(ms), 'main.js reicht es nicht weiter');
});
check('Telefon im Katalog (seit 1.9.7): Felder von ConnectivityAggregator mit Typen, Werten und Teilen, andere Schnittstellen der Telefonie, kurz', () => {
    const A = require(path.join(APP, 'accscan'));
    const T = 'de.bmw.infotainment.connectivity.telephonytypes.TelephonyTypes.', ifc = (o) => ({ fields: o });
    const cat = { instanceIDs: { [A.PHONE_IF]: ['1'] }, datatypes: {}, interfaces: {
        [A.PHONE_IF]: ifc({ aggregatedCallState: { dataRef: T + 'AggregatedCallState', getter: {}, notifier: {} }, activeCalls: { dataRef: T + 'CallList', notifier: {} }, signalLevel: { dataRef: 'UInt8', notifier: {} } }),
        'de.bmw.infotainment.connectivity.telephony.Telephony': ifc({ callInfo: { dataRef: T + 'CallInfo', notifier: {} }, battery: { dataRef: 'UInt8', getter: {} } }),
        'de.bmw.infotainment.vehicle.TPMS': ifc({ statusTyrePressure: { dataRef: 'UInt8', getter: {} } }),
    } };
    const dt = cat.datatypes;
    dt[T + 'AggregatedCallState'] = { values: ['CALL_STATE_IDLE', 'CALL_STATE_INCOMING', 'CALL_STATE_ACTIVE'] };
    dt[T + 'CallList'] = { members: [{ name: 'callerName', dataRef: 'String' }, { name: 'info', dataRef: T + 'CallInfo' }] };
    dt[T + 'CallInfo'] = { members: [{ name: 'number', dataRef: 'String' }] };
    const L = A.phone(JSON.stringify(cat)), all = L.join(' | ');
    assert.strictEqual(L[0], 'ConnectivityAggregator (Instanz ["1"]): aggregatedCallState:AggregatedCallState rs, activeCalls:CallList s, signalLevel:UInt8 s', all);
    assert.strictEqual(L[1], 'AggregatedCallState: CALL_STATE_IDLE, CALL_STATE_INCOMING, CALL_STATE_ACTIVE', 'zuerst die Werte des Anrufs: ' + all);
    assert(L.indexOf('CallList: callerName:String, info:CallInfo') > 1 && L.indexOf('  info CallInfo: number:String') > 1, 'Teile: ' + all);
    // andere Schnittstellen nur mit Feldern, die nach Anruf, Name oder Nummer klingen; nichts außerhalb der Telefonie
    assert(L.indexOf('de.bmw.infotainment.connectivity.telephony.Telephony: callInfo:CallInfo s') > 1 && !/battery|TPMS/.test(all), all);
    assert(L.length <= 30 && L.every((l) => l.length <= 250), all);
    // viele Schnittstellen: höchstens acht und die Zahl der übrigen
    for (let i = 0; i < 12; i++) cat.interfaces['de.bmw.x.telephony.T' + (i < 10 ? '0' : '') + i] = ifc({ callerName: { dataRef: 'String', notifier: {} } });
    const M = A.phone(JSON.stringify(cat));
    assert(M.indexOf('… 5 Schnittstellen der Telefonie mehr') > 0 && M.length <= 30, M.join(' | '));
    delete cat.interfaces[A.PHONE_IF];
    assert.strictEqual(A.phone(JSON.stringify(cat))[0], 'ConnectivityAggregator: nicht im Katalog');
    assert.deepStrictEqual(A.phone('kaputt').length, 1);
});
check('Anruf (seit 1.9.7, info.js): aggregatedCallState abonniert, als Zahl oder Name gedeutet, Name und Nummer, Dauer ab dem Gespräch, beendet kurz, hängengeblieben weg', () => {
    const Info = require(path.join(APP, 'info'));
    [[0, 'idle'], [1, 'ringing'], [2, 'active'], [3, 'dialing'], [4, 'held'], ['2', 'active'], ['INCOMING', 'ringing'], ['CALL_STATE_DISCONNECTED', 'idle'], ['INACTIVE', 'idle'],
        ['ACTIVE', 'active'], ['ON_HOLD', 'held'], ['OUTGOING_CALL', 'dialing'], ['ringing', 'ringing'], [{ aggregatedCallState: 1 }, 'ringing'], [{ callState: { value: 'TALKING' } }, 'active']]
        .forEach((q) => assert.strictEqual((Info.callOf(q[0]) || {}).state, q[1], JSON.stringify(q[0])));
    [5, -1, 1.5, 'x', '', null, undefined, {}, { foo: 1 }].forEach((v) => assert.strictEqual(Info.callOf(v), null, JSON.stringify(v)));
    assert.deepStrictEqual(Info.callOf({ aggregatedCallState: 'INCOMING', callerName: ' Anna\u0000 Schmidt ', phoneNumber: '+49 170 1' }), { state: 'ringing', name: 'Anna Schmidt', number: '+49 170 1' });
    assert.deepStrictEqual(Info.callOf({ state: 2, nameState: 'X', callType: 'Y' }), { state: 'active', name: '', number: '' });
    // abonniert mit start() (Instanz 1); erst nach dem ersten Klingeln ein Anruf
    const h = {}, inst = {}, clk = { t: 5e6 }, il = [];
    const voice = {};
    const signals = { watch: (iface, i, hs) => { if (iface === Info.IF.voice) voice[i] = hs; else { h[iface] = hs; inst[iface] = i; } return Promise.resolve({ available: true }); } };
    const info = new Info.Info({ log: { info: (m) => il.push(m), warn: (m) => il.push('WARN ' + m) }, signals, clock: () => clk.t });
    let urgent = 0; info.onUrgent = () => urgent++;
    info.start();
    assert.strictEqual(inst[Info.IF.tel], '1');
    const feed = h[Info.IF.tel].aggregatedCallState, call = () => info.data().call;
    assert.strictEqual(typeof feed, 'function', 'aggregatedCallState nicht abonniert');
    feed(0);
    assert.strictEqual(call(), null); assert.strictEqual(urgent, 0, 'kein Anruf: nichts eilig');
    assert(il.some((l) => /^zusatz: erstes ConnectivityAggregator\.aggregatedCallState 0$/.test(l)), 'erste Meldung nicht im Protokoll: ' + il.join(' | '));
    feed(1);
    assert.deepStrictEqual(call(), { state: 'ringing', name: '', number: '', ms: null }); assert.strictEqual(urgent, 1, 'Klingeln nicht eilig');
    assert.strictEqual(il[il.length - 1], 'telefon: klingelt');
    // Gespräch: die Dauer zählt ab hier, auch über "gehalten" hinweg; dieselbe Meldung noch einmal ändert nichts
    clk.t += 8000; feed(2); clk.t += 65000;
    assert.deepStrictEqual(call(), { state: 'active', name: '', number: '', ms: 65000 });
    const n = il.length, r = info.rev; feed(2); assert(il.length === n && info.rev === r, 'gleicher Zustand neu gemeldet');
    feed(4); clk.t += 5000; assert.deepStrictEqual(call(), { state: 'held', name: '', number: '', ms: 70000 });
    feed('ACTIVE'); clk.t += 1000; assert.strictEqual(call().ms, 71000, 'Dauer nach dem Halten neu');
    // aufgelegt: CALL_END_MS lang "beendet" mit der Dauer, dann nichts
    feed(0);
    assert.deepStrictEqual(call(), { state: 'ended', name: '', number: '', ms: 71000 });
    assert.strictEqual(il[il.length - 1], 'telefon: kein Anruf, Gespräch 71 s, VoiceCall 0 Meldungen, Karte ohne Name und Nummer', 'wie am 18.12.2026');
    clk.t += Info.CALL_END_MS - 10; assert(call() && call().state === 'ended');
    clk.t += 20; assert.strictEqual(call(), null, 'beendet zu lange');
    // neuer Anruf mit Name, die Nummer kommt nach: neu gezählt; im Protokoll nur, dass es einen Namen gibt
    feed({ aggregatedCallState: 'INCOMING', callerName: 'Anna Schmidt' });
    assert.deepStrictEqual(call(), { state: 'ringing', name: 'Anna Schmidt', number: '', ms: null });
    assert.strictEqual(il[il.length - 1], 'telefon: klingelt (mit Name)');
    const u = urgent; feed({ aggregatedCallState: 'INCOMING', callerName: 'Anna Schmidt', number: '0171 2' });
    assert.strictEqual(call().number, '0171 2'); assert.strictEqual(urgent, u + 1, 'Nummer nicht eilig');
    // nicht angenommen: gleich weg (kein "beendet" ohne Gespräch)
    feed(0); assert.strictEqual(call(), null, 'verpasster Anruf als beendet'); assert.strictEqual(il[il.length - 1], 'telefon: kein Anruf, VoiceCall 0 Meldungen, Karte mit Name und Nummer');
    // klingelt ohne Ende (eine Meldung fehlt): nach CALL_STALE_MS kein Anruf mehr; danach zählt "Gespräch" als neuer
    feed({ aggregatedCallState: 1, callerName: 'Bernd' }); clk.t += Info.CALL_STALE_MS - 1; assert.strictEqual(call().state, 'ringing');
    clk.t += 2; assert.strictEqual(call(), null, 'hängt');
    feed(2); assert.deepStrictEqual(call(), { state: 'active', name: '', number: '', ms: 0 });
    // im Gespräch klingelt nichts mehr hängen: ein langes Gespräch bleibt
    clk.t += 3 * Info.CALL_STALE_MS; assert.strictEqual(call().ms, 3 * Info.CALL_STALE_MS);
    // unlesbar: ins Protokoll, Zustand bleibt
    feed('Quatsch'); assert(/^zusatz: Anruf nicht lesbar: /.test(il[il.length - 1])); assert.strictEqual(call().state, 'active');
    feed('DISCONNECTED'); clk.t += 60000;
    // Name und Nummer aus VoiceCall (seit 1.9.8, Felder aus dem QR-Log vom 16.12.2026): Instanzen Call1..Call3
    assert.deepStrictEqual(Object.keys(voice), Info.VOICES); assert.deepStrictEqual(Object.keys(voice.Call1), ['name', 'number']);
    [['Anna', 'Anna'], [Buffer.from('Jörg', 'utf8'), 'Jörg'], [{ value: ' Eva\u0000 ' }, 'Eva'], [{ len: 3, data: { text: 'Max' } }, 'Max'], [7, ''], [null, ''], [undefined, ''], [{}, '']]
        .forEach((q) => assert.strictEqual(Info.textOf(q[0], 60), q[1], JSON.stringify(q[0])));
    // seit 1.9.9 einmal, dass VoiceCall überhaupt meldet (auch leer), nie der Inhalt
    const n1 = il.length; voice.Call1.name(''); voice.Call1.number('');
    assert.deepStrictEqual(il.slice(n1), ['telefon: erste Meldung von VoiceCall (Call1 name, leer)'], 'leere Felder im Protokoll'); assert.strictEqual(call(), null);
    // der Name kommt kurz nach dem Klingeln: gleich auf der Karte
    feed('INCOMING'); assert.deepStrictEqual(call(), { state: 'ringing', name: '', number: '', ms: null });
    let u2 = urgent; clk.t += 200; voice.Call1.number('+49 171 2345678'); assert.strictEqual(call().number, '+49 171 2345678');
    clk.t += 10; voice.Call1.name('Anna Schmidt'); assert.strictEqual(call().name, 'Anna Schmidt'); assert.strictEqual(urgent, u2 + 2, 'Anrufer nicht eilig');
    feed('CONNECTED'); clk.t += 5000;
    // ein zweiter klingelt an (andere Instanz), der Zustand bleibt "Gespräch": weiter der Gesprächspartner
    voice.Call2.name('Bernd'); assert.deepStrictEqual(call(), { state: 'active', name: 'Anna Schmidt', number: '+49 171 2345678', ms: 5000 });
    voice.Call2.name('');
    // BMW leert die Felder vor dem Auflegen: der Name bleibt bis zum Ende stehen
    voice.Call1.name(''); voice.Call1.number(''); assert.strictEqual(call().name, 'Anna Schmidt');
    feed('DISCONNECTED'); assert.deepStrictEqual([call().state, call().name], ['ended', 'Anna Schmidt']);
    // nach dem Anruf: wie viele Meldungen von VoiceCall seit dem letzten Anruf, ob die Karte Name und Nummer hatte
    assert.strictEqual(il[il.length - 1], 'telefon: kein Anruf, Gespräch 5 s, VoiceCall 8 Meldungen, Karte mit Name und Nummer');
    clk.t += 60000;
    // der Name ist schon da, wenn es klingelt; danach ein Anruf ohne Namen: nicht der alte
    voice.Call1.name('Clara'); feed('INCOMING'); assert.strictEqual(call().name, 'Clara'); feed('DISCONNECTED'); clk.t += 60000;
    feed('INCOMING'); clk.t += 100; voice.Call1.name(''); voice.Call1.number('0171 9'); assert.deepStrictEqual([call().name, call().number], ['', '0171 9'], 'alter Name bei neuem Anrufer');
    feed('DISCONNECTED');
    // im Protokoll nie Name oder Nummer, nur dass sie kommen
    assert.strictEqual(il[il.length - 1], 'telefon: kein Anruf, VoiceCall 2 Meldungen, Karte mit Name und Nummer');
    const vl = il.filter((l) => /VoiceCall [^0-9]/.test(l));
    assert.deepStrictEqual(vl, ['telefon: erste Meldung von VoiceCall (Call1 name, leer)', 'telefon: VoiceCall Call1 meldet eine Nummer (15 Zeichen, Text)', 'telefon: VoiceCall Call1 meldet einen Namen (12 Zeichen, Text)'], vl.join(' | '));
    assert(!il.some((l) => /Clara|Bernd|0171 9|2345678/.test(l)) && !il.some((l) => /^WARN/.test(l)), il.join(' | '));
    // im Manifest, optional
    const sg = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')).signals, mv = sg[Info.IF.voice], man = sg[Info.IF.tel];
    assert(mv && mv._optional && mv.name === 'rs' && mv.number === 'rs', 'app.json: ' + JSON.stringify(mv));
    assert(man && man._optional && man.aggregatedCallState === 'rs', 'app.json: ' + JSON.stringify(man));
});
check('Anrufkarte (seit 1.9.7): vor jeder Karte (auch vor der BC-Taste), Knopf mit Ring beim Klingeln, Name, Zustand, Dauer; danach zurück', () => {
    // Inhalt je Zustand
    const c = (k) => Wg.card('call', { info: { call: k } });
    assert.strictEqual(c(null), null); assert.strictEqual(Wg.card('call', {}), null); assert.strictEqual(c({ state: 'idle' }), null);
    const ring = c({ state: 'ringing', name: '', number: '', ms: null });
    assert.deepStrictEqual([ring.kind, ring.l1, ring.l2, ring.foot, ring.icon, ring.center], ['call', 'Eingehender Anruf', '', '', 'ringing', true]);
    const act = c({ state: 'active', name: 'Anna Schmidt', number: '0171', ms: 83400 });
    assert.deepStrictEqual([act.l1, act.l2, act.foot, act.footAlign], ['Anna Schmidt', 'Telefonat', '1:23', 'center']);
    assert.deepStrictEqual([c({ state: 'active', name: '', number: '0171 2', ms: 0 }).l1, c({ state: 'held', name: '', number: '', ms: 3723000 }).foot], ['0171 2', '1:02:03']);
    assert.strictEqual(c({ state: 'dialing', name: 'Bernd', number: '', ms: null }).l2, 'Ausgehender Anruf');
    assert.strictEqual(c({ state: 'ended', name: '', number: '', ms: 5000 }).l1, 'Anruf beendet');
    // Form: Knopf, Name, Zustand, Dauer passen in die Karte
    const sh = Wg.shape(act);
    assert(sh.rows.callIcon === 12 && sh.rows.main >= 12 + Wg.CALL.size && sh.rows.sub > sh.rows.main && sh.rows.foot > sh.rows.sub && sh.h <= Wg.BOX.h, JSON.stringify(sh));
    // Shader: eigene Uniforms, keine Namen des Renderers, keine reservierten Wörter von GLSL ES
    ['u_cs', 'u_cc', 'u_hc', 'u_rot', 'u_on', 'u_ring', 'gl_FragColor'].forEach((u) => assert(Wg.FS_CALL.indexOf(u) >= 0, 'ohne ' + u));
    Wg.RESERVED.forEach((u) => assert(!new RegExp('\\b' + u + '\\b').test(Wg.FS_CALL), 'Name des Renderers ' + u));
    assert(!/\b(half|active|input|output|long|short|double|fixed|unsigned|filter|sample)\b/.test(Wg.FS_CALL), 'reserviertes Wort');
    assert(!/undefined|NaN|\$\{|#version|\bfor\s*\(/.test(Wg.FS_CALL), 'JS-Rest im Shader');
    assert((Wg.FS_CALL.match(/\(/g) || []).length === (Wg.FS_CALL.match(/\)/g) || []).length, 'Klammern');
    // in der App: Musik spielt, mit der BC-Taste die Fahrt gewählt; ein Anruf geht vor
    const clk = { t: 9.1e6 };
    const x = { speed: 50, oil: 95, coolant: 90, info: { range: 420, media: { title: 'Song', artist: 'Band', playing: true, elapsed: 1000, total: 200000 }, bc: 0, call: null } };
    const { k, run } = kombiWith({ map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'auto', wPlate: 'soft' }, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    const st = () => k.widgetState(), ic = k.wg.fx.callIcon;
    assert(ic, 'kein Knopf angelegt');
    assert.strictEqual(st().card, 'media');
    x.info.bc = 1; run(600); x.info.bc = 2; run(600);
    assert.strictEqual(st().pick, 'temps'); assert.strictEqual(st().card, 'temps');
    const anims = () => cr.msgs.filter((m) => m.op === 'animate' && m.ref === ic.ref && m.o.name === 'u_ring');
    assert.strictEqual(cr.layers.get(ic.ref).o.visible, false, 'Knopf ohne Anruf zu sehen');
    // klingelt: Anrufkarte, Knopf grün, Ring läuft im Renderer im Kreis
    x.info.call = { state: 'ringing', name: '', number: '', ms: null }; run(600);
    assert.strictEqual(st().card, 'call'); assert.strictEqual(st().texts.main, 'Eingehender Anruf');
    assert.strictEqual(cr.layers.get(ic.ref).o.visible, true, 'Knopf nicht zu sehen');
    assert.deepStrictEqual(st().call, { icon: 'ringing', ring: true });
    assert(anims().length === 1 && anims()[0].o.loop === true && anims()[0].o.keys[1][0] === Wg.CALL.ring, 'Ring: ' + JSON.stringify(anims()));
    const K = k.wg.L.plateK, r = cr.layers.get(ic.ref).o;
    assert(Math.abs(r.x + r.w / 2 - (K.x + K.w / 2)) <= 0.5 && r.y >= K.y && r.y + r.h <= K.y + K.h, 'Knopf nicht mittig in der Karte: ' + JSON.stringify(r));
    const last = (u) => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === ic.ref && m.name === u).pop().v;
    assert.deepStrictEqual(last('u_cc'), Wg.CALL_COL.ringing); assert.deepStrictEqual(last('u_on'), [1]);
    // im Takt nichts neu am Knopf
    const n0 = cr.msgs.filter((m) => m.ref === ic.ref).length; run(1500); assert.strictEqual(cr.msgs.filter((m) => m.ref === ic.ref).length, n0, 'Knopf je Takt neu');
    // Gespräch: Name, Zustand, Dauer (mittig); der Ring steht
    x.info.call = { state: 'active', name: 'Anna Schmidt', number: '', ms: 42000 }; run(600);
    assert.deepStrictEqual([st().texts.main, st().texts.sub, st().texts.foot], ['Anna Schmidt', 'Telefonat', '0:42']);
    assert.strictEqual(k.wg.el.foot.align, 'center');
    assert.deepStrictEqual(st().call, { icon: 'active', ring: false }); assert.deepStrictEqual(last('u_on'), [0]);
    const stop = anims().pop(); assert(stop.o.anim && !stop.o.loop && stop.o.keys.length === 1, 'Ring nicht angehalten: ' + JSON.stringify(stop));
    x.info.call.ms = 43000; run(600); assert.strictEqual(st().texts.foot, '0:43');
    // BC-Taste im Gespräch: die Karte bleibt beim Anruf
    x.info.bc = 3; run(600); assert.strictEqual(st().card, 'call');
    // beendet: rot, liegender Hörer; danach die gewählte Karte wieder, Knopf weg
    x.info.call = { state: 'ended', name: 'Anna Schmidt', number: '', ms: 60000 }; run(600);
    assert.deepStrictEqual(last('u_cc'), Wg.CALL_COL.ended); assert.deepStrictEqual(last('u_rot'), [Wg.CALL.down]);
    x.info.call = null; run(600);
    assert.notStrictEqual(st().card, 'call'); assert.strictEqual(cr.layers.get(ic.ref).o.visible, false, 'Knopf nach dem Anruf');
    assert.strictEqual(st().call, null);
    // Einstellung "keine Karte": auch kein Anruf
    k.opts = ((o0) => () => Object.assign(o0(), { wRight: 'off' }))(k.opts);
    x.info.call = { state: 'ringing', name: '', number: '', ms: null }; run(600);
    assert.strictEqual(st().card, null);
    // Zusatzanzeigen weg, während es klingelt: der Ring hält an
    k.opts = ((o0) => () => Object.assign(o0(), { wRight: 'auto' }))(k.opts); run(600);
    assert.deepStrictEqual(st().call, { icon: 'ringing', ring: true });
    cr.emit('hosting', 'map', { state: 'lost' }); run(600);
    assert.strictEqual(k.wg.ringAnim, null, 'Ring läuft ohne Anzeigen weiter');
});
check('Suche nach Solldruck der Reifen (seit 1.9.0): ganze Schnittstelle TPMS mit Datentypen, andere Reifen-Treffer, run mit eigenem Präfix', () => {
    const A = require(path.join(APP, 'accscan'));
    const T = 'de.bmw.infotainment.tpmstypes.TPMSTypes.';
    const cat = { version: 3, instanceIDs: { 'de.bmw.infotainment.vehicle.TPMS': ['1'] }, datatypes: {},
        interfaces: {
            'de.bmw.infotainment.vehicle.TPMS': { fields: [{ name: 'statusTyrePressure', dataRef: T + 'StatusTyrePressure' }, { name: 'statusTyrePressureTarget', dataRef: T + 'StatusTyrePressureTarget' }] },
            'de.bmw.infotainment.vehicle.VehicleStatus': { fields: [{ name: 'statusRdcWarning', dataRef: 'uint8' }, { name: 'statusDoors', dataRef: 'uint8' }] },
            'de.bmw.infotainment.media.Player': { fields: [{ name: 'title' }] } } };
    cat.datatypes[T + 'StatusTyrePressure'] = { members: [{ name: 'actualValuePressureTyreFLH', dataRef: 'uint8' }] };
    cat.datatypes[T + 'StatusTyrePressureTarget'] = { members: [{ name: 'targetValuePressureTyreFLH', dataRef: 'uint8' }, { name: 'state', dataRef: T + 'TyreState' }] };
    cat.datatypes[T + 'TyreState'] = { values: ['OK', 'WARNUNG', 'PANNE'] };
    cat.datatypes['de.bmw.other.Types.TireInflationMode'] = { values: ['RESET'] };
    cat.datatypes['de.bmw.other.Types.Unrelated'] = { values: ['X'] };
    const L = A.tyres(JSON.stringify(cat)), all = L.join(' | ');
    assert(/^Reifen: 3 Schnittstellen, 5 Datentypen$/.test(L[0]), L[0]);
    assert(L.some((l) => /^Roh de\.bmw\.infotainment\.vehicle\.TPMS: \{"fields"/.test(l)), all);
    assert(L.some((l) => /^Instanzen de\.bmw\.infotainment\.vehicle\.TPMS: \["1"\]$/.test(l)), all);
    assert(L.some((l) => /^Typ .*StatusTyrePressureTarget: .*targetValuePressureTyreFLH/.test(l)), 'Datentyp des Solldrucks: ' + all);
    assert(L.some((l) => /^Typ .*TyreState: .*PANNE/.test(l)), 'Zustände (zweite Stufe): ' + all);
    assert(L.some((l) => /^Felder de\.bmw\.infotainment\.vehicle\.TPMS: .*statusTyrePressureTarget/.test(l)), 'Felder: ' + all);
    assert(L.some((l) => /^de\.bmw\.infotainment\.vehicle\.VehicleStatus: statusRdcWarning$/.test(l)), 'Treffer in anderer Schnittstelle: ' + all);
    assert(L.some((l) => /^Typ TireInflationMode: RESET$/.test(l)), 'passender Datentyp: ' + all);
    // seit 1.9.1 zuerst, wer die Reifen-Typen trägt: Schnittstelle.Feld: Typ (Instanz)
    assert.strictEqual(L[1], 'de.bmw.infotainment.vehicle.TPMS.statusTyrePressure: StatusTyrePressure (Instanz ["1"])');
    assert.strictEqual(L[2], 'de.bmw.infotainment.vehicle.TPMS.statusTyrePressureTarget: StatusTyrePressureTarget (Instanz ["1"])');
    assert(L.indexOf('Typ StatusTyrePressureTarget: targetValuePressureTyreFLH:uint8, state:TyreState') > 0 &&
        L.indexOf('Typ StatusTyrePressureTarget: targetValuePressureTyreFLH:uint8, state:TyreState') < L.findIndex((l) => /^Roh /.test(l)), 'Typen nicht vor dem Rohtext: ' + all);
    assert(!/Player|statusDoors|Unrelated/.test(all), 'Fehltreffer: ' + all);
    assert(L.length <= 40 && L.every((l) => l.length <= 260), 'zu lang fürs QR-Log: ' + L.length);
    // der Solldruck aus dem Auto (QR-Log 1.9.0): der Träger von TyreParkSupervisionWrapper steht vorn
    const W = 'de.bmw.infotainment.vehicletypes.VehicleTypes.TyreParkSupervisionWrapper';
    const c2 = JSON.parse(JSON.stringify(cat));
    c2.interfaces['de.bmw.infotainment.vehicle.ParkData'] = { fields: [{ name: 'supervision', dataRef: W }, { name: 'doors', dataRef: 'UInt8' }] };
    c2.instanceIDs['de.bmw.infotainment.vehicle.ParkData'] = ['7'];
    c2.datatypes[W] = { members: [{ dataRef: 'UInt8', defaultValue: 255, name: 'relRecommendedColdInflationPressureFrontAxle' }, { dataRef: 'UInt8', defaultValue: 255, name: 'relRecommendedColdInflationPressureRearAxle' }] };
    const L2 = A.tyres(JSON.stringify(c2));
    assert.strictEqual(L2[1], 'de.bmw.infotainment.vehicle.ParkData.supervision: TyreParkSupervisionWrapper (Instanz ["7"])', L2.join(' | '));
    assert(L2.indexOf('Typ TyreParkSupervisionWrapper: relRecommendedColdInflationPressureFrontAxle:UInt8, relRecommendedColdInflationPressureRearAxle:UInt8') > 0, L2.join(' | '));
    delete cat.interfaces['de.bmw.infotainment.vehicle.TPMS'];
    assert(A.tyres(JSON.stringify(cat)).some((l) => l === 'de.bmw.infotainment.vehicle.TPMS: nicht im Katalog'));
    assert(/kein JSON/.test(A.tyres('kaputt')[0]));
    const lines = [], lg = { info: (m) => lines.push(m), warn: (m) => lines.push('W ' + m) };
    A.run(lg, { mode: 'tyres', readFile: (f, enc, cb) => cb(null, JSON.stringify(cat)) });
    assert(lines.length && lines.every((l) => l.indexOf('reifen-suche: ') === 0), lines.join(' | '));
    // seit 1.9.8 sucht die App nicht mehr (alles gefunden, die Zeilen füllten das QR-Log); accscan.js bleibt für die nächste Frage
    const mainSrc = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert(!/require\('\.\/accscan'\)/.test(mainSrc) && !/AccScan\.(run|searchOnce)\([^)]*\)[;,]/.test(mainSrc.replace(/\/\/.*/g, '')), 'main.js sucht noch im Katalog');
    assert.strictEqual(A.SEARCH_MS, 30 * 60 * 1000);
});
check('Katalog nur einmal durchsucht (seit 1.9.5): Ergebnis im Datenordner, gültig für denselben Katalog, nur im Stand', () => {
    const A = require(path.join(APP, 'accscan'));
    const cat = { interfaces: { 'de.bmw.infotainment.vehicle.TPMS': { fields: [{ name: 'statusTyrePressure', dataRef: 'X' }] } }, instanceIDs: {}, datatypes: {} };
    const text = JSON.stringify(cat), store = path.join(TMP, 'katalog_suche.json');
    let reads = 0, size = text.length, standing = true, written = null;
    const o = {
        store, readyMs: 60000,
        stat: (f, cb) => cb(null, { size, mtime: new Date(1700000000000) }),
        readFile: (f, enc, cb) => { reads++; cb(null, text); },
        writeFile: (f, data, cb) => { written = data; fs.writeFileSync(f, data); cb(); },
        ready: () => standing,
    };
    const run = () => { const logs = []; let got = null; A.searchOnce({ info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) }, o, (l) => { got = l; }); return { logs, got }; };
    const a = run();
    assert.strictEqual(reads, 1);
    assert.deepStrictEqual(a.logs.slice(0, -1), A.searchLines(text), 'andere Zeilen als die Suche: ' + a.logs.join(' | '));
    assert(/^katalog: 0\.0 MB in \d+ ms durchsucht/.test(a.logs[a.logs.length - 1]), a.logs[a.logs.length - 1]);
    assert.deepStrictEqual(a.got, a.logs, 'done bekommt nicht dieselben Zeilen');
    assert(written && JSON.parse(written).lines.length === a.logs.length, 'nicht gemerkt');
    // derselbe Katalog: die gemerkten Zeilen, ohne zu lesen (auch nicht im Stand gefragt)
    standing = false;
    const b = run();
    assert.strictEqual(reads, 1, 'noch einmal gelesen');
    assert.deepStrictEqual(b.logs, a.logs);
    // anderer Katalog (Update des Head Units) während der Fahrt: erst im Stand
    size++;
    const c = run();
    assert.strictEqual(reads, 1, 'während der Fahrt gelesen');
    assert.deepStrictEqual(c.logs, [], 'ohne Lauf protokolliert');
    standing = true;
    run();
    assert.strictEqual(reads, 2, 'neuer Katalog nicht gelesen');
    // kaputter Speicher oder kein Katalog: lesen bzw. ein klarer Satz, nie werfen
    fs.writeFileSync(store, 'kaputt');
    run();
    assert.strictEqual(reads, 3);
    const d = (() => { const logs = []; A.searchOnce({ info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) }, Object.assign({}, o, { stat: (f, cb) => cb(Object.assign(new Error('weg'), { code: 'ENOENT' })) })); return logs; })();
    assert(/^reifen-suche: Katalog nicht lesbar \(.*\): ENOENT$/.test(d[0]), d.join(' | '));
    assert.strictEqual(A.READY_MS, 10000);
});
check('Abstandstempomat (seit 1.8.6): FASuS immer abonniert, jede Änderung ohne Zähler ins Protokoll, höchstens 60', () => {
    const { Acc, IF, FIELD, compact } = require(path.join(APP, 'acc'));
    assert.strictEqual(IF, 'de.bmw.infotainment.fasus.FASuS');
    const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
    assert(app.signals[IF] && app.signals[IF]._optional && app.signals[IF][FIELD] === 'rs', 'nicht in app.json (optional)');
    const logs = [], log = { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) };
    let handlers = null, inst = null;
    const acc = new Acc({ log, signals: { watch: (i, n, h) => { inst = n; handlers = h; return Promise.resolve({ available: true }); } } });
    acc.start(); acc.start();
    assert(handlers && typeof handlers[FIELD] === 'function' && inst === '1', 'nicht abonniert');
    const v = (n, alive) => ({ cRCDisplayDriverAssistenceSystemLongitudinalGuidance: alive * 7, aliveDisplayDriverAssistenceSystemLongitudinalGuidance: alive, displayXCC: 'X', valueRequestSpeed: n });
    handlers[FIELD](v(120, 1)); handlers[FIELD](v(120, 2)); handlers[FIELD](v(130, 3));
    const a = logs.filter((l) => /^acc: \{/.test(l));
    assert.strictEqual(a.length, 2, 'nur der Zähler geändert, trotzdem protokolliert: ' + a.join(' | '));
    // seit 1.8.7 kurze Namen, das Wunschtempo vorn, gedeutet dahinter
    assert.strictEqual(a[0], 'acc: {"v":120,"xcc":"X"} = aus');
    assert.strictEqual(acc.rev, 2); assert.strictEqual(acc.v.valueRequestSpeed, 130);
    for (let i = 0; i < 100; i++) handlers[FIELD](v(i, i));
    assert.strictEqual(logs.filter((l) => /^acc: \{/.test(l)).length, 60, 'mehr als 60 Zeilen');
    assert(logs.some((l) => /nicht mehr im Protokoll/.test(l)));
    // seit 1.9.9 je Fahrt: newDrive gibt wieder 60 Zeilen (am 18.12.2026 war die zweite Fahrt stumm)
    acc.newDrive(); for (let i = 0; i < 100; i++) handlers[FIELD](v(200 + i, i));
    assert.strictEqual(logs.filter((l) => /^acc: \{/.test(l)).length, 120); assert.strictEqual(logs.filter((l) => /nicht mehr im Protokoll/.test(l)).length, 2);
    assert.strictEqual(acc.n, 202, 'Werte gezählt');
    assert.strictEqual(compact({ a: { counterX: 1, b: 2 } }), '{"a":{"b":2}}');
    // ohne signals: nichts, kein Fehler
    new Acc({ log }).start();
    assert(!logs.some((l) => /^W /.test(l)), logs.filter((l) => /^W /.test(l)).join(' | '));
});
check('Abstandstempomat (seit 1.8.7): Werte aus dem Auto gedeutet (QR-Logs 1.8.6 und 1.9.3), Protokollzeile kurz mit Wunschtempo vorn', () => {
    const A = require(path.join(APP, 'acc'));
    // so kam es im Auto (QR-Log 1.8.6, 7.12.2026), dazu ein Wunschtempo (120 km/h, wie das Auto es schickt: 2055)
    const car = (o) => Object.assign({ cRCDisplayDriverAssistenceSystemLongitudinalGuidance: 17, aliveDisplayDriverAssistenceSystemLongitudinalGuidance: 3,
        displayXCC: 56, activeFunctionDriverAssistenceSystemLDM: 'XCC_AKTIV', displaySLD: 0, statusISA2: 'ISA_NICHT_AKTIV', displayGapChoiceMode: 'SIGNAL_UNBEFUELLT',
        displayHDC: 'KEINE_HDC_MINUS_ANZEIGE', displayGapInformation: 'KEINE_ANZEIGE_DER_AI', displayGapChoice: 6, displayRequestSpeed: 10, valueRequestSpeed: 2055 }, o || {});
    assert.strictEqual(A.swapSpeed(120), 2055);
    assert.deepStrictEqual(A.decode(car()), { mode: 'acc', active: true, speed: 120, bars: 3, target: false });
    // Abstandstasten seit 1.9.4: Stufe mal 2, je Druck erst kurz + 1 (QR-Log 1.9.3, 11.12.2026, genau diese Folge); der
    // Zwischenwert zählt schon zur neuen Stufe, die Striche springen also nicht hin und her
    assert.deepStrictEqual([4, 3, 2, 3, 2, 5, 4, 7, 6, 5, 4, 7, 6, 5, 4].map((g) => A.decode(car({ displayGapChoice: g })).bars),
        [2, 1, 1, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3, 2, 2]);
    assert.deepStrictEqual([2, 4, 6, 8, 9].map(A.barsOf), [1, 2, 3, 4, 4]);
    assert.deepStrictEqual([0, 1, 10, null, 'x', 5.5, -2].map(A.barsOf), [0, 0, 0, 0, 0, 0, 0]);
    // 48 mit displayRequestSpeed 6: unterbrochen (grau); 2104 beim Setzen und 60 in Fahrt: regelt
    assert.strictEqual(A.decode(car({ displayXCC: 48, displayRequestSpeed: 6 })).active, false);
    assert.strictEqual(A.decode(car({ displayXCC: 2104, displayRequestSpeed: 11 })).active, true);
    assert.strictEqual(A.decode(car({ displayXCC: 60 })).active, true);
    // aus: keine Längsführung, oder ACC gemeldet, aber displayXCC 0
    assert.strictEqual(A.decode(car({ displayXCC: 0, activeFunctionDriverAssistenceSystemLDM: 'KEINE_LAENGSDYNAMIKFUNKTION_AKTIV', displayGapChoice: 0 })), null);
    assert.strictEqual(A.decode(car({ displayXCC: 2104, activeFunctionDriverAssistenceSystemLDM: 'KEINE_LAENGSDYNAMIKFUNKTION_AKTIV' })), null);
    assert.strictEqual(A.decode(car({ displayXCC: 0 })), null);
    assert.strictEqual(A.decode(null), null); assert.strictEqual(A.decode('x'), null);
    // Begrenzer
    assert.deepStrictEqual(A.decode(car({ displayXCC: 0, activeFunctionDriverAssistenceSystemLDM: 'SLD_AKTIV', displaySLD: 8, statusISA2: 'ISA_AKTIV_MANUELL', displayGapChoice: 0, valueRequestSpeed: A.swapSpeed(80) })),
        { mode: 'lim', active: true, speed: 80, bars: 0, target: false });
    // Wunschtempo seit 1.9.4 mit vertauschten Hälften, so kam es im Auto (QR-Log 1.9.3, 11.12.2026): ACC an bei 103,
    // 108; an bei 105, unterbrochen, gesetzt 87, Wippe +1 (88), zum Zehner (90), zurück (80); an bei 91, 108; an bei 112, 111
    assert.deepStrictEqual([1798, 3078, 2310, 1797, 2053, 2565, 5, 2821, 3078, 7, 3846].map((v) => A.decode(car({ valueRequestSpeed: v })).speed),
        [103, 108, 105, 87, 88, 90, 80, 91, 108, 112, 111]);
    [5, 30, 99, 160, 250].forEach((k) => assert.strictEqual(A.speedOf(A.swapSpeed(k)), k, 'hin und zurück ' + k));
    // nur, wenn es eins sein kann; sonst keine Zahl (und keine Marke): 0 (aus), unter 5 oder über 250 km/h, mehr als 12 Bit
    [0, 256, 0xFF0, 4096, 1798.5, -5, '', null, undefined, 'abc'].forEach((v) => assert.strictEqual(A.decode(car({ valueRequestSpeed: v })).speed, null, 'Wunschtempo aus ' + v));
    assert.strictEqual(A.decode(car({ valueRequestSpeed: '1798' })).speed, 103);
    // seit 1.9.1 auch als Struktur: ein Teil, der nach Tempo heißt, oder die einzige Zahl (ohne Zähler)
    assert.strictEqual(A.decode(car({ valueRequestSpeed: { value: A.swapSpeed(110), unit: 'KMH' } })).speed, 110);
    assert.strictEqual(A.decode(car({ valueRequestSpeed: { alive: 3, x: A.swapSpeed(90) } })).speed, 90);
    assert.strictEqual(A.decode(car({ valueRequestSpeed: { a: 90, b: 100 } })).speed, null);
    // Fahrzeug davor: Bit 4 in displayXCC (QR-Log 16.12.2026: 60 und 2108 hinter einem Auto, 56 und 2104 ohne); dazu weiter
    // displayGapInformation, jeder Wert außer KEINE…/SIGNAL_UNBEFUELLT/RESERVIERT… (im Auto noch nicht gesehen)
    assert.deepStrictEqual([56, 60, 2104, 2108, 48].map((x) => A.decode(car({ displayXCC: x })).target), [false, true, false, true, false]);
    assert.strictEqual(A.decode(car({ displayGapInformation: 'ANZEIGE_DER_AI' })).target, true);
    ['KEINE_ANZEIGE_DER_AI', 'SIGNAL_UNBEFUELLT', 'RESERVIERT_FEHLER', ''].forEach((g) => assert.strictEqual(A.decode(car({ displayGapInformation: g })).target, false, g));
    // Protokoll: kurze Namen, Wunschtempo vorn, gedeutet; passt ins QR-Log (300 Zeichen mit Uhrzeit)
    const logs = [], log = { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) };
    let h = null;
    const acc = new A.Acc({ log, signals: { watch: (i, n, hh) => { h = hh; return Promise.resolve({ available: true }); } } });
    const seen = [];
    acc.onChange = (st) => seen.push(st);
    acc.start();
    h[A.FIELD](car());
    const line = logs.filter((l) => /^acc: \{/.test(l))[0];
    assert(/^acc: \{"v":2055,"req":10,"xcc":56,"ldm":"XCC_AKTIV","gap":6,/.test(line), line);
    assert(/ = ACC aktiv 120, 3 Striche$/.test(line), line);
    assert(line.length <= A.LINE && ('18:24:50 ' + line).length <= 300, 'zu lang: ' + line.length);
    assert(!/cRC|alive/.test(line), 'Zähler im Protokoll');
    assert.deepStrictEqual(acc.state(), A.decode(car()));
    h[A.FIELD](car({ aliveDisplayDriverAssistenceSystemLongitudinalGuidance: 4 }));
    assert.strictEqual(seen.length, 1, 'nur der Zähler geändert, trotzdem gemeldet');
    h[A.FIELD](car({ displayXCC: 48, displayRequestSpeed: 6 }));
    assert(/ = ACC unterbrochen 120, 3 Striche$/.test(logs[logs.length - 1]), logs[logs.length - 1]);
    h[A.FIELD](car({ displayXCC: 0, activeFunctionDriverAssistenceSystemLDM: 'SLD_AKTIV', displaySLD: 8, displayGapChoice: 0, valueRequestSpeed: 5 }));
    assert(/ = Begrenzer 80$/.test(logs[logs.length - 1]), logs[logs.length - 1]);
    assert.strictEqual(seen.length, 3); assert.strictEqual(seen[2].mode, 'lim');
    // ein langer, unbekannter Wert wird gekürzt, die Deutung bleibt dran
    h[A.FIELD](car({ extra: 'x'.repeat(600) }));
    const last = logs[logs.length - 1];
    assert(last.length <= A.LINE && / = ACC aktiv 120, 3 Striche$/.test(last) && /…/.test(last), last);
    assert(!logs.some((l) => /^W /.test(l)), logs.join(' | '));
});
const Ahd = require(path.join(APP, 'ahead'));
check('Abstandstempomat wie BMW (seit 1.9.1, Auto nur bei erfasstem Fahrzeug seit 1.9.8): silbernes Auto, Teppich mit Streifen, Linie über dem Tempo, grau, LIM (das Wunschtempo am Tacho)', () => {
    const clk = { t: 9e6 };
    const ACC = { mode: 'acc', active: true, speed: 120, bars: 3, target: false, car: 3 };
    const x = { speed: 117, info: {}, acc: ACC };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'off', wPlate: 'soft', smooth: 'direct' };
    const { k } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const fxA = k.wg.fx.accIcon, fxL = k.wg.fx.accLine;
    assert(fxA && fxL && k.wg.el.accLim && !k.wg.el.accSpeed, 'Ebenen des Tempomaten');
    const uni = (nm, f) => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === (f || fxA).ref && m.name === nm).pop().v;
    // ohne Karte: nichts (BMW zeigt sein eigenes Tempo)
    assert.strictEqual(k.widgetState().on, false);
    cr.emit('hosting', 'map', { state: 'live' });
    let st = k.widgetState();
    assert(st.acc && st.acc.icon && k.wg.vis.accLine, 'kein Tempomat: ' + JSON.stringify(st));
    assert.strictEqual(st.texts.accLim, undefined);
    assert.strictEqual(uni('u_bars')[0], 3); assert.deepStrictEqual(uni('u_bc'), Wg.ACC_COL.bar); assert.deepStrictEqual(uni('u_pc'), Wg.ACC_COL.pad);
    assert.deepStrictEqual(uni('u_cc'), Wg.ACC_COL.car); assert.strictEqual(uni('u_cf')[0], 1); assert.strictEqual(uni('u_car')[0], 3); assert.strictEqual(uni('u_bg')[0], 0.7);
    assert.deepStrictEqual(uni('u_lc', fxL), Wg.ACC_COL.line);
    // Lage: Auto über den Ziffern, die Linie auf der Oberkante der Platte; die Platte wächst nicht mehr; nichts in Wazes Streifen, in freien Zonen oder außerhalb des Kartenfensters (alle Einpassungen)
    // seit 1.9.4 mit Tempomat das kleine Tempo (ohne ihn groß an BMWs Stelle)
    const P = k.wg.fx.plateS.r, L0 = Wg.layout(k.opts());
    assert.deepStrictEqual(P, Wg.plateFor(L0.small, 3), 'Platte nicht die kleine: ' + JSON.stringify(P));
    assert(k.widgetState().small && k.wg.el.speed.d.h === Wg.PX.speedAcc, 'Tempo nicht klein');
    const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    [{ scale: 116, x: 0, y: 0 }, { scale: 110, x: 12, y: -12 }, { scale: 122, x: -12, y: 12 }].forEach((fit) => {
        const L = Wg.layout({ fit }), win = Gm.mapWindow({ fit }), I = L.accIcon, S = L.small.plateS;
        assert(I.y + I.h <= S.y && I.y + I.h >= S.y - 8, 'Auto nicht direkt über der Platte ' + JSON.stringify(fit));
        assert(I.x + I.w > L.small.speed.x + 40 && I.x < L.small.speed.x + L.small.speed.w - 60, 'Auto nicht über den Ziffern ' + JSON.stringify(fit));
        assert(L.accLine.y <= S.y && L.accLine.y + L.accLine.h >= S.y && L.accLine.x >= S.x && L.accLine.x + L.accLine.w <= S.x + S.w, 'Linie');
        assert(Math.abs(I.x + I.w / 2 - (S.x + S.w / 2)) <= 6, 'Auto nicht mittig über der Platte ' + JSON.stringify(fit));
        assert(L.accSpeed === undefined, 'Wunschtempo noch neben dem Teppich');
        [I, L.accLine, L.accLim].forEach((r) => {
            Wg.WAZE_KEEP.forEach((z) => assert(!overlap(r, z), 'in Wazes Streifen ' + JSON.stringify(r) + ' ' + JSON.stringify(fit)));
            Gm.freeZones().forEach((z) => assert(!overlap(r, z), 'in Zone ' + z.name));
            if (r === I) return;
            [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].forEach((pt) => assert(inPoly(pt, win), 'außerhalb des Kartenfensters ' + JSON.stringify(r) + ' ' + JSON.stringify(fit)));
        });
        // das Bild: Dach, Spiegel, Räder und der breiteste Teppich (Maß ACC_DRAW, das Auto 1,2-fach um 60/26) im Fenster,
        // mit 4 px Rand; die Ecken des Rechtecks sind durchsichtig
        // (seit 1.9.8 steht das Auto an seinem eigenen Platz: alle von ganz nah bis ganz fern)
        const kx = I.w / Wg.ACC_DRAW.w, ky = I.h / Wg.ACC_DRAW.h, barTop = (i) => 53 + i * (10.5 + 0.5 * i);
        const pts = [[1, 103], [119, 103]];
        for (let q = Ahd.PLACE_MIN; q <= Ahd.PLACE_MAX + 1e-9; q += 0.05) {
            const P0 = Wg.carPose(q), m = 1.2 * P0.sc, car = (cx, cy) => [60 + (cx - 60) * m, P0.yb + (cy - 46.5) * m];
            [car(43, 7), car(77, 7), car(30.6, 14.9), car(89.4, 14.9), car(31, 46.5), car(89, 46.5)].forEach((c) => {
                assert(c[0] > 1 && c[0] < Wg.ACC_DRAW.w - 1 && c[1] > 1 && c[1] < Wg.ACC_DRAW.h - 1, 'Auto aus dem Bild bei Platz ' + q.toFixed(2) + ': ' + c); pts.push(c); });
        }
        // genau im gewählten Abstand: direkt über dem Teppich dieser Stufe, ohne ihn zu berühren
        [1, 2, 3, 4].forEach((n) => { const g = barTop(4 - n) - 2 - Wg.carPose(n).yb; assert(g > 1 && g < 3, 'Auto steht nicht über dem Teppich bei ' + n + ' Streifen: ' + g); });
        pts.forEach((q) => {
            const pt = [I.x + q[0] * kx, I.y + q[1] * ky];
            [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach((d) => assert(inPoly([pt[0] + d[0], pt[1] + d[1]], win), 'Bild außerhalb des Kartenfensters ' + pt.map(Math.round) + ' ' + JSON.stringify(fit)));
        });
    });
    // seit 1.9.8 das Auto nur, wenn eins erfasst ist: sonst der Teppich allein; es bleibt silbern
    x.acc = Object.assign({}, ACC, { car: null }); k.widgetsNow();
    assert.strictEqual(uni('u_cf')[0], 0, 'Auto ohne Fahrzeug davor'); assert.strictEqual(uni('u_bars')[0], 3); assert(k.widgetState().acc.icon && k.widgetState().acc.car === null, 'Teppich weg');
    x.acc = Object.assign({}, ACC, { car: 4.4 }); k.widgetsNow();
    assert.deepStrictEqual([uni('u_cf')[0], uni('u_car')[0], k.widgetState().acc.car], [1, 4.4, 4.4]); assert.deepStrictEqual(uni('u_cc'), Wg.ACC_COL.car);
    // Abstand umschalten: jede Stufe gleich als Streifen
    [1, 4, 2].forEach((b) => { x.acc = Object.assign({}, ACC, { bars: b }); k.widgetsNow(); assert.strictEqual(uni('u_bars')[0], b, 'Stufe ' + b); });
    // unterbrochen: alles grau
    x.acc = Object.assign({}, ACC, { active: false, bars: 1 }); k.widgetsNow();
    assert.deepStrictEqual(uni('u_bc'), Wg.ACC_COL.barOff); assert.deepStrictEqual(uni('u_pc'), Wg.ACC_COL.padOff); assert.deepStrictEqual(uni('u_cc'), Wg.ACC_COL.carOff);
    assert.strictEqual(uni('u_bars')[0], 1); assert.deepStrictEqual(uni('u_lc', fxL), Wg.ACC_COL.lineOff);
    // Begrenzer: LIM statt Auto (weiß, unterbrochen grau), Linie bleibt
    x.acc = { mode: 'lim', active: true, speed: 80, bars: 0, target: false }; k.widgetsNow();
    st = k.widgetState();
    assert.strictEqual(st.texts.accLim, 'LIM'); assert(!st.acc.icon && k.wg.vis.accLine, 'Auto beim Begrenzer');
    assert.deepStrictEqual(k.wg.el.accLim.color, Wg.ACC_COL.lim, 'LIM nicht weiß');
    x.acc = { mode: 'lim', active: false, speed: 80, bars: 0, target: false }; k.widgetsNow();
    assert.deepStrictEqual(k.wg.el.accLim.color, Wg.ACC_COL.off, 'LIM nicht grau');
    // Wunschtempo unbekannt: das Bild bleibt
    x.acc = Object.assign({}, ACC, { speed: null }); k.widgetsNow();
    st = k.widgetState();
    assert(st.acc.icon, JSON.stringify(st));
    // aus: weg, Platte unverändert
    x.acc = null; k.widgetsNow();
    st = k.widgetState();
    assert(!st.acc && !k.wg.vis.accIcon && !k.wg.vis.accLine && !k.wg.vis.accLim, 'Tempomat nicht weg');
    assert.deepStrictEqual(k.wg.fx.plateS.r, Wg.plateFor(L0, 3), 'Platte nicht wieder groß');
    assert(!st.small && k.wg.el.speed.d.h === Wg.PX.speed, 'Tempo nicht wieder groß');
    // Einstellung aus
    x.acc = ACC; k.opts = () => Object.assign({ rpmMax: 8, redline: 7, bg: false, emblem: true, fit: { scale: 116, x: 0, y: 0 } }, wo, { acc: 'off' }); k.widgetsNow();
    assert(!k.widgetState().acc, 'trotz Einstellung aus');
    // nach dem Aus- und Einblenden der Anzeigen gleich wieder die richtige Stufe; Platten aus: kein dunkler Grund
    k.opts = () => Object.assign({ rpmMax: 8, redline: 7, bg: false, emblem: true, fit: { scale: 116, x: 0, y: 0 } }, wo); k.widgetsNow();
    k.wg.show(false, k.opts()); x.acc = Object.assign({}, ACC, { bars: 4 }); k.wg.show(true, k.opts(), k._extra());
    assert.strictEqual(uni('u_bars')[0], 4, 'Stufe nach dem Einblenden');
    k.wg.style(Object.assign(k.opts(), { wPlate: 'none' })); assert.strictEqual(uni('u_bg')[0], 0);
    // Teppich von unten nach oben: unten fest, bei n Streifen die unteren n Plätze; das Auto rechnet wie carPose: größer, je
    // näher, nie ein Sprung (auch nicht zwischen den beiden Formeln bei 4)
    assert(/fi > k0 - 1\.0/.test(Wg.FS_ACC) && /bot = barTop\(3\.0\) \+ barH\(3\.0\)/.test(Wg.FS_ACC), 'Teppich nicht von unten');
    assert(/yb = barTop\(4\.0 - min\(u_car, 4\.0\)\) - 3\.6, sc = min\(\(36\.0 \+ \(yb - 51\.0\) \* 0\.45\) \/ 35\.28, 1\.45\)/.test(Wg.FS_ACC) && /sc = 5\.0 - u_car; yb = 3\.4 \+ 46\.0 \* sc/.test(Wg.FS_ACC), 'Shader rechnet anders als carPose');
    // ohne Auto davor kein dunkler Fleck über dem Teppich (seit 1.9.9): der Grund läuft über dem Teppich aus, mit dem Auto voll
    assert(/float keep = mix\(clamp\(\(p\.y - topY \+ 12\.0\) \/ 12\.0, 0\.0, 1\.0\), 1\.0, clamp\(u_cf, 0\.0, 1\.0\)\);/.test(Wg.FS_ACC) && /u_bg \* keep \*/.test(Wg.FS_ACC), 'Grund ohne Auto');
    for (let q = 0.5; q < 4.55; q += 0.01) { const p1 = Wg.carPose(q), p2 = Wg.carPose(q + 0.01); assert(p2.yb < p1.yb && p2.sc <= p1.sc && p1.yb - p2.yb < 0.6 && p1.sc - p2.sc < 0.02, 'Sprung bei ' + q.toFixed(2)); }
    assert(Math.abs(Wg.carPose(4).sc - 1) < 1e-9 && Math.abs(Wg.carPose(4.0001).yb - Wg.carPose(4).yb) < 0.01);
    // Shader: GLSL ES 1.00 ohne Reste, keine Namen des Renderers
    const word = (src, w) => new RegExp('(^|[^A-Za-z0-9_])' + w + '(?![A-Za-z0-9_])').test(src);
    [[Wg.FS_ACC, ['u_bars', 'u_bc', 'u_pc', 'u_cc', 'u_cf', 'u_bg', 'u_car']], [Wg.FS_ACCLINE, ['u_lwh', 'u_lc']]].forEach((t) => {
        const fs2 = t[0];
        assert(!/undefined|NaN|Infinity|\$\{|#version|pow\(/.test(fs2), 'JS-Rest oder pow');
        let d = 0; for (const ch of fs2) { if (ch === '{' || ch === '(') d++; if (ch === '}' || ch === ')') d--; assert(d >= 0, 'Klammer'); }
        assert.strictEqual(d, 0, 'Klammern');
        t[1].concat(['gl_FragColor', 'v_uv']).forEach((u) => assert(fs2.indexOf(u) >= 0, 'ohne ' + u));
        Wg.RESERVED.forEach((w) => assert(!word(fs2, w), 'benutzt ' + w));
    });
});
check('Tempo groß ohne Tempomat, klein mit ihm (seit 1.9.4): Ziffern, km/h und Platte gleiten hinüber, sofort beim Einblenden', () => {
    const clk = { t: 9e6 };
    const ACC = { mode: 'acc', active: true, speed: 120, bars: 3, target: false };
    const x = { speed: 117, info: {}, acc: null };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'off', wPlate: 'soft' };
    const { k, run } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    run(Wg.SHOW_MS + 200);
    const L = Wg.layout(k.opts()), e = k.wg.el.speed, u = k.wg.el.unit, ps = k.wg.fx.plateS;
    const sizes = (el) => cr.msgs.filter((m) => m.op === 'textStyle' && m.ref === el.ref && m.o.size !== undefined).map((m) => m.o.size);
    const near = (a, b) => ['x', 'y', 'w', 'h'].every((q) => Math.abs(a[q] - b[q]) <= 1);
    // ohne Tempomat: groß an BMWs Stelle, nie eine andere Größe geschickt
    assert(!k.widgetState().small && near(e.d, L.speed) && near(u.d, L.unit) && near(ps.d, Wg.plateFor(L, 3)), 'nicht groß: ' + JSON.stringify([e.d, ps.d]));
    assert.deepStrictEqual(sizes(e), []);
    // Tempomat an: das Tempo gleitet klein unter ihn (dazwischen eine Zwischengröße), am Ende genau die kleine Lage
    x.acc = ACC; k.widgetsNow();
    assert(k.widgetState().small && k.widgetState().moving >= 3, 'gleitet nicht: ' + JSON.stringify(k.widgetState()));
    run(Math.round(Wg.SIZE_MS / 2));
    const mid = e.d.h;
    assert(mid < Wg.PX.speed - 4 && mid > Wg.PX.speedAcc + 2, 'keine Zwischengröße: ' + mid);
    assert(ps.d.y > L.plateS.y && ps.d.y < L.small.plateS.y, 'Platte nicht dazwischen');
    // der Tempomat kommt erst, wenn das Tempo fast unten ist (sonst läge er kurz über den Ziffern)
    assert.strictEqual(k.wg.opa.accIcon, 0, 'Tempomat schon da: ' + k.wg.opa.accIcon);
    run(Wg.SIZE_MS);
    assert(k.wg.opa.accIcon > 0, 'Tempomat kommt nicht');
    assert(near(e.d, L.small.speed) && near(u.d, L.small.unit) && near(ps.d, Wg.plateFor(L.small, 3)), 'nicht klein: ' + JSON.stringify([e.d, u.d, ps.d]));
    let v = sizes(e);
    assert.strictEqual(v[v.length - 1], Wg.PX.speedAcc); assert(v.length >= 4, 'zu wenige Schritte: ' + v);
    for (let i = 1; i < v.length; i++) assert(v[i] < v[i - 1], 'nicht fallend ' + v);
    assert.strictEqual(sizes(u).pop(), Wg.PX.unitAcc);
    run(Wg.SHOW_MS);
    assert.strictEqual(k.wg.opa.accIcon, 1); assert.strictEqual(k.widgetState().moving, 0, 'läuft weiter');
    // neue Zahl der Ziffern (unter 100 km/h): die kleine Platte schrumpft mit
    x.speed = 80; k.widgetsNow(); run(Wg.GROW_MS + 100);
    assert(near(ps.d, Wg.plateFor(L.small, 2)), 'Platte nicht auf zwei Ziffern (klein)');
    // Begrenzer ohne Wunschtempo zeigt nichts: dann groß; Tempomat aus: zurück, wieder gleitend
    x.acc = null; k.widgetsNow();
    assert(!k.widgetState().small && k.widgetState().moving >= 3, 'gleitet nicht zurück');
    run(Wg.SIZE_MS + 100);
    assert(near(e.d, L.speed) && near(ps.d, Wg.plateFor(L, 2)), 'nicht wieder groß: ' + JSON.stringify([e.d, ps.d]));
    assert.strictEqual(sizes(e).pop(), Wg.PX.speed);
    x.acc = { mode: 'lim', active: true, speed: null, bars: 0, target: false }; k.widgetsNow();
    assert(!k.widgetState().small, 'Begrenzer ohne Tempo macht das Tempo klein');
    // Anzeigen weg, Tempomat an, wieder da: gleich klein, ohne Gleiten
    k.wg.show(false, k.opts()); x.acc = ACC; k.wg.show(true, k.opts(), k._extra());
    assert(k.widgetState().small && near(e.d, L.small.speed) && !k.wg.mo['t:speed'], 'nicht gleich klein nach dem Einblenden');
    // ohne Übergänge (Einstellung direkt): sofort
    const d = kombiWith(Object.assign({}, wo, { smooth: 'direct' }), clk, { extra: () => x });
    d.k.show(true);
    const cr2 = ClientMod.ClusterRender.last;
    cr2.hello(Object.assign({ hostLayers: true }, HELLO));
    cr2.emit('hosting', 'map', { state: 'live' });
    x.acc = null; d.k.widgetsNow(); x.acc = ACC; d.k.widgetsNow();
    assert(d.k.widgetState().small && near(d.k.wg.el.speed.d, L.small.speed) && d.k.widgetState().moving === 0, 'nicht sofort');
});
check('Abstandsstufe gleitet (seit 1.9.2): Teppich weich zur neuen Stufe, neues Ziel von dort, sofort wenn verborgen', () => {
    const clk = { t: 9e6 };
    const ACC = { mode: 'acc', active: true, speed: 120, bars: 3, target: false };
    const x = { speed: 117, info: {}, acc: ACC };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'off', wPlate: 'soft' };
    const { k, run } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    run(Wg.SHOW_MS + 200);
    const fxA = k.wg.fx.accIcon, bars = () => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === fxA.ref && m.name === 'u_bars').map((m) => m.v[0]);
    // die erste Stufe kommt sofort (vorher nur der Startwert der Ebene)
    assert.deepStrictEqual(bars().filter((b) => b !== 0), [3], JSON.stringify(bars())); assert.strictEqual(k.widgetState().acc.bars, 3);
    // 3 -> 1: dazwischen stufenlos fallend, am Ende genau 1
    x.acc = Object.assign({}, ACC, { bars: 1 }); k.widgetsNow();
    run(Math.round(Wg.GAP_MS / 2));
    let mid = k.widgetState().acc.bars;
    assert(mid > 1.05 && mid < 2.95, 'nicht dazwischen: ' + mid);
    run(Wg.GAP_MS);
    let v = bars();
    assert.strictEqual(v[v.length - 1], 1); assert(v.length >= 5, 'zu wenige Schritte: ' + v.length);
    for (let i = 2; i < v.length; i++) assert(v[i] <= v[i - 1], 'nicht fallend ' + v.join(','));
    assert.strictEqual(k.widgetState().moving, 0, 'läuft weiter');
    // mitten im Gleiten ein neues Ziel: von dort weiter, ohne Sprung
    x.acc = Object.assign({}, ACC, { bars: 4 }); k.widgetsNow();
    run(Math.round(Wg.GAP_MS / 3));
    mid = k.widgetState().acc.bars;
    x.acc = Object.assign({}, ACC, { bars: 2 }); k.widgetsNow();
    run(Wg.STEP_MS);
    v = bars();
    assert(Math.abs(v[v.length - 1] - mid) < 0.6, 'Sprung beim neuen Ziel: ' + mid + ' -> ' + v[v.length - 1]);
    run(Wg.GAP_MS + 100);
    v = bars(); assert.strictEqual(v[v.length - 1], 2);
    // gleiche Stufe noch einmal: nichts
    const n0 = bars().length; k.widgetsNow(); run(Wg.GAP_MS); assert.strictEqual(bars().length, n0, 'ohne Änderung gesendet');
    // Begrenzer dazwischen (Teppich verborgen): die neue Stufe sofort
    x.acc = { mode: 'lim', active: true, speed: 80, bars: 0, target: false }; k.widgetsNow(); run(100);
    x.acc = Object.assign({}, ACC, { bars: 4 }); k.widgetsNow();
    v = bars(); assert.strictEqual(v[v.length - 1], 4, 'nicht sofort nach LIM'); assert.strictEqual(k.widgetState().moving, 0);
    // Anzeigen aus mitten im Gleiten: gleich am Ziel
    x.acc = Object.assign({}, ACC, { bars: 1 }); k.widgetsNow(); run(Wg.STEP_MS * 2);
    k.wg.show(false, k.opts());
    v = bars(); assert.strictEqual(v[v.length - 1], 1, 'nicht am Ziel beim Ausblenden');
    // ohne Übergänge (Einstellung direkt): sofort
    const d = kombiWith(Object.assign({}, wo, { smooth: 'direct' }), clk, { extra: () => x });
    d.k.show(true); const cr2 = ClientMod.ClusterRender.last; cr2.hello(Object.assign({ hostLayers: true }, HELLO)); cr2.emit('hosting', 'map', { state: 'live' });
    x.acc = Object.assign({}, ACC, { bars: 3 }); d.k.widgetsNow();
    const b2 = () => cr2.msgs.filter((m) => m.op === 'uniform' && m.ref === d.k.wg.fx.accIcon.ref && m.name === 'u_bars').map((m) => m.v[0]);
    const before = b2().length;
    x.acc = Object.assign({}, ACC, { bars: 1 }); d.k.widgetsNow();
    assert.deepStrictEqual(b2().slice(before), [1], 'direkt nicht sofort');
});
check('Auto davor folgt seinem Abstand (seit 1.9.8): erscheint und geht weich, gleitet ohne Sprung, ruht ohne Änderung, sofort wenn verborgen', () => {
    const clk = { t: 9e6 };
    const ACC = { mode: 'acc', active: true, speed: 120, bars: 3, target: false, car: null };
    const x = { speed: 117, info: {}, acc: ACC };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'off', wPlate: 'soft' };
    const { k, run } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    cr.emit('hosting', 'map', { state: 'live' });
    run(Wg.SHOW_MS + 200);
    const all = (nm) => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === k.wg.fx.accIcon.ref && m.name === nm).map((m) => m.v[0]);
    const car = () => k.widgetState().acc.car, put = (q) => { x.acc = Object.assign({}, ACC, { car: q }); k.carNow(q); };
    assert.strictEqual(car(), null, 'Auto ohne Fahrzeug'); assert.deepStrictEqual(all('u_cf'), [0]);
    // erscheint gleich an seinem Platz (kein Hineinfahren), weich eingeblendet
    put(2.5); run(Wg.STEP_MS); assert.deepStrictEqual(all('u_car').slice(-1), [2.5]);
    run(Wg.CAR_IN_MS / 2); let f = all('u_cf').pop(); assert(f > 0.1 && f < 1, 'nicht weich: ' + f);
    run(Wg.CAR_IN_MS); assert.strictEqual(all('u_cf').pop(), 1); assert.strictEqual(k.widgetState().moving, 0, 'läuft weiter');
    // fährt weg: folgt ohne Sprung und ohne Überschwingen, auch wenn sich das Ziel laufend ändert
    let n0 = all('u_car').length;
    for (let i = 1; i <= 20; i++) { put(2.5 + i * 0.05); run(150); }
    run(Wg.CAR_TAU * 6);
    let v = all('u_car').slice(n0 - 1);
    for (let i = 1; i < v.length; i++) assert(v[i] > v[i - 1] && v[i] - v[i - 1] <= 0.06, 'Sprung: ' + v[i - 1] + ' -> ' + v[i]);
    assert.strictEqual(car(), 3.5); assert(v.length > 30, 'zu wenige Schritte: ' + v.length);
    // gleicher Abstand (oder kaum anders): nichts gesendet, kein Takt läuft
    n0 = cr.msgs.length; put(3.5); run(300); put(3.51); run(300); assert.strictEqual(cr.msgs.slice(n0).filter((m) => m.op === 'uniform' && m.ref === k.wg.fx.accIcon.ref).length, 0); assert.strictEqual(k.widgetState().moving, 0);
    // Abstandstaste: der Teppich ändert sich, das Auto bleibt, wo es fährt
    x.acc = Object.assign({}, ACC, { bars: 1, car: 3.5 }); k.widgetsNow(); run(Wg.GAP_MS + 100); assert.deepStrictEqual([k.widgetState().acc.bars, car()], [1, 3.5]);
    // geht: weich weg, bleibt dabei an seinem Platz; kommt es mittendrin wieder, gleitet es von dort
    put(null); run(Wg.CAR_OUT_MS / 2); f = all('u_cf').pop(); assert(f > 0 && f < 1, 'nicht weich weg: ' + f); assert.strictEqual(car(), 3.5);
    put(3); run(Wg.STEP_MS * 2); assert(car() > 3 && car() < 3.5, 'Sprung beim Wiederkommen: ' + car()); run(Wg.CAR_TAU * 6 + Wg.CAR_IN_MS); assert.deepStrictEqual([car(), all('u_cf').pop()], [3, 1]);
    put(null); run(Wg.CAR_OUT_MS + 100); assert.strictEqual(car(), null); assert.strictEqual(k.widgetState().moving, 0);
    // neues Fahrzeug nach dem alten: gleich an seinem Platz
    put(1); run(Wg.STEP_MS); assert.strictEqual(all('u_car').pop(), 1); run(500);
    // Begrenzer, aus: kein Auto; danach ohne altes Auto; kaputter Platz und Meldung ohne Tempomat: nichts
    x.acc = { mode: 'lim', active: true, speed: 80, bars: 0, target: false }; k.widgetsNow(); run(500); k.carNow(2); assert.strictEqual(all('u_cf').pop(), 0, 'Auto beim Begrenzer');
    x.acc = null; k.widgetsNow(); k.carNow(2); assert.strictEqual(all('u_cf').pop(), 0);
    x.acc = ACC; k.widgetsNow(); run(600); assert.strictEqual(car(), null, 'altes Auto wieder da'); k.carNow(NaN); run(300); assert.strictEqual(car(), null);
    // Anzeigen aus und wieder an: gleich am Platz
    x.acc = Object.assign({}, ACC, { car: 4.2 }); k.wg.show(false, k.opts()); k.carNow(3); k.wg.show(true, k.opts(), k._extra()); assert.strictEqual(car(), 4.2); assert.strictEqual(all('u_cf').pop(), 1);
});
check('Marke des Tempomaten am Tacho (seit 1.8.7): am Wunschtempo auf dem Ring, grün/grau/weiß, nur bei Änderung, Einstellung', () => {
    // Shader: nur der Tacho hat u_acc
    assert(/uniform vec4 u_acc;/.test(Sh.fragment('L', {})) && !/u_acc/.test(Sh.fragment('R', {})), 'u_acc');
    assert(Sh.fragment('L', {}).length < 20000, 'Shader zu lang');
    assert.deepStrictEqual(Sh.accMark(null, {}), [0, 0, 0, 0]);
    assert.deepStrictEqual(Sh.accMark({ mode: 'acc', active: true, speed: null }, {}), [0, 0, 0, 0]);
    // wie BMWs Tacho ('oem'): genau am Wunschtempo, auf der Innenlinie des Rings, Richtung nach innen zu C
    const m = Sh.accMark({ mode: 'acc', active: true, speed: 120 }, { speedShow: 'oem' }), a = Gm.angleOf(120 / Gm.SPEED_MAX, 'speed');
    const b = Gm.at(a, Gm.rc(a, 'L') - Gm.RIM, 'L');
    assert(Math.abs(m[0] - b[0]) < 0.02 && Math.abs(m[1] - b[1]) < 0.02, 'nicht am Ring bei 120: ' + m);
    const dir = Math.atan2(Gm.C[1] - b[1], Gm.C[0] - b[0]) * 180 / Math.PI;
    assert(Math.abs(m[2] - dir) < 0.02 && m[3] === 2, 'Richtung/Art: ' + m);
    // Zeiger zeigt das genaue Signal ('car'): die Marke steht dort, wo der Zeiger beim Halten des Tempos steht
    const mc = Sh.accMark({ mode: 'acc', active: true, speed: 120 }, { speedShow: 'car' });
    const sh = Wg.shownSpeed((120 - 1.5) / 1.025, 'oem');
    assert(Math.abs(sh - 120) < 1e-9, 'Umkehrung stimmt nicht');
    const ac = Gm.angleOf((120 - 1.5) / 1.025 / Gm.SPEED_MAX, 'speed'), bc = Gm.at(ac, Gm.rc(ac, 'L') - Gm.RIM, 'L');
    assert(Math.abs(mc[0] - bc[0]) < 0.02 && Math.abs(mc[1] - bc[1]) < 0.02, 'Marke nicht beim genauen Tempo');
    assert.strictEqual(Sh.accMark({ mode: 'acc', active: false, speed: 120 }, {})[3], 1, 'unterbrochen nicht grau');
    assert.strictEqual(Sh.accMark({ mode: 'lim', active: true, speed: 80 }, {})[3], 3, 'Begrenzer nicht weiß');
    // seit 1.9.1 ein Strich (vorher ein Dreieck): schmal und lang, rund abgeschlossen
    assert(Sh.ACC_MARK.half <= 3 && Sh.ACC_MARK.tip + Sh.ACC_MARK.out >= 20, 'kein Strich: ' + JSON.stringify(Sh.ACC_MARK));
    assert(/clamp\(ak, -4\.0, 20\.0\)/.test(Sh.fragment('L', {})), 'Strich nicht im Shader');
    // Marke in der Ebene des Tachos und im Band (nicht in der durchsichtigen Mitte): Fuß und Spitze in der Deckfläche
    const R = Gm.screenRect('L', {}).nat;
    [30, 50, 80, 120, 160, 210].forEach((v) => {
        const q = Sh.accMark({ mode: 'acc', active: true, speed: v }, { speedShow: 'oem' });
        const tip = [q[0] + Math.cos(q[2] * Math.PI / 180) * Sh.ACC_MARK.tip, q[1] + Math.sin(q[2] * Math.PI / 180) * Sh.ACC_MARK.tip];
        [q, tip].forEach((p) => assert(p[0] > R.x + 10 && p[0] < R.x + R.w - 10 && p[1] > R.y + 10 && p[1] < R.y + R.h - 10, v + ' außerhalb der Ebene'));
    });
    // Kombi: u_acc beim Anlegen und bei Änderung, nur bei Änderung; Einstellung aus: keine Marke
    let st = null;
    const clk = { t: 5e6 }, { k } = kombiWith({}, clk, { acc: () => st });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    const fxL = k.refs.fx.L, sent = () => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === fxL && m.name === 'u_acc');
    assert.deepStrictEqual(sent().pop().v, [0, 0, 0, 0], 'beim Anlegen');
    const n0 = sent().length;
    st = { mode: 'acc', active: true, speed: 130, bars: 2, target: false };
    k.accNow();
    assert.strictEqual(sent().length, n0 + 1); assert.strictEqual(sent().pop().v[3], 2);
    k.update({ speed: 100, rpm: 2000 }, 'slow'); k.accNow();
    assert.strictEqual(sent().length, n0 + 1, 'ohne Änderung nochmal gesendet');
    st = Object.assign({}, st, { active: false }); k.update({ speed: 100, rpm: 2000 }, 'slow');
    assert.strictEqual(sent().pop().v[3], 1, 'im Takt nicht nachgezogen');
    const o0 = k.opts;
    k.opts = () => Object.assign(o0(), { acc: 'off' }); k.accNow();
    assert.deepStrictEqual(sent().pop().v, [0, 0, 0, 0], 'trotz Einstellung aus');
    // die Einstellung steht in app.json
    const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
    const it = app.settings.filter((x) => x.key === 'acc')[0];
    k.opts = o0;
    assert(it && it.default === 'on' && it.options.map((o) => o[0]).join() === 'on,off', 'Einstellung acc');
});
check('Wunschtempo am Tacho wie BMW (seit 1.9.1): Zahl in der Schrift der Skalenziffern neben dem Strich, verdeckte Ziffern weg', () => {
    const MF = require(path.join(APP, 'mfont')), Art = require(path.join(APP, 'art'));
    const LH = Gm.LABELS.speed.h, st = MF.STYLES.scale, lab = Gm.labels('speed');
    assert.deepStrictEqual(Sh.accLabel(null, {}).hide, [[0, 0, 0, 0], [0, 0, 0, 0]]);
    assert.strictEqual(Sh.accLabel({ mode: 'acc', active: true, speed: null }, {}).kind, 0);
    // je Tempo: die Zahl auf dem Ring der Ziffern beim Winkel der Marke, so weit von C wie die Nachbarziffern; was sie
    // berühren würde, ist ausgeblendet, sonst bleibt jede Ziffer frei
    [30, 45, 60, 80, 100, 108, 120, 130, 140, 160, 180, 200, 250].forEach((v) => {
        ['oem', 'car'].forEach((sh) => {
            const a = { mode: 'acc', active: true, speed: v }, o = { speedShow: sh }, l = Sh.accLabel(a, o), m = Sh.accMark(a, o);
            assert.strictEqual(l.text, String(v)); assert.strictEqual(l.kind, 2);
            const pc = Gm.polar(l.c[0], l.c[1]), pm = Gm.polar(m[0], m[1]);
            assert(Math.abs(pc[0] - pm[0]) < 0.2, v + ': nicht beim Winkel der Marke ' + pc[0] + '/' + pm[0]);
            const rs = lab.map((x) => Gm.polar(x.c[0], x.c[1])[1]);
            assert(pc[1] >= Math.min.apply(null, rs) - 1 && pc[1] <= Math.max.apply(null, rs) + 1 && pc[1] < pm[1] - 20, v + ': nicht auf dem Ring der Ziffern');
            assert(Math.abs(l.box[0] - MF.width(String(v), LH, st) / 2) < 0.01 && l.box[1] === LH / 2, 'Maß');
            const hid = l.hide.filter((h) => h[2] > 0);
            lab.forEach((x) => {
                const w = MF.width(x.label, LH, st) / 2, near = Math.abs(x.c[0] - l.c[0]) < l.box[0] + w + Sh.ACC_NUM.gap && Math.abs(x.c[1] - l.c[1]) < l.box[1] + LH / 2 + Sh.ACC_NUM.gap;
                const h = hid.filter((q) => q[0] === Math.round(x.c[0] * 100) / 100 && q[1] === Math.round(x.c[1] * 100) / 100)[0];
                assert.strictEqual(!!h, near, v + ' ' + sh + ': Ziffer ' + x.label + (near ? ' nicht ausgeblendet' : ' unnötig ausgeblendet'));
                if (h) assert(h[2] >= w + 2 && h[3] >= LH / 2 + 2 && h[2] <= w + 5 && h[3] <= LH / 2 + 5, 'Kasten ' + h);
            });
            // je ausgeblendete Ziffer auch ihre Linie von der Kerbe (die Kerbe selbst bleibt): Ende im Kasten, Anfang knapp
            // hinter der Spitze der Kerbe
            l.hide.forEach((h, i) => {
                const ln = l.lines[i];
                if (h[2] === 0) { assert.deepStrictEqual(ln, [0, 0, 0, 0]); return; }
                const x = lab.filter((q) => Math.round(q.c[0] * 100) / 100 === h[0])[0], sg = Art.speedLine(x.label);
                if (!sg) { assert.deepStrictEqual(ln, [0, 0, 0, 0]); return; }
                assert(Math.abs(ln[2] - h[0]) <= h[2] + 0.5 && Math.abs(ln[3] - h[1]) <= h[3] + 0.5, v + ': Linie endet nicht im Kasten ' + ln);
                const d = Math.hypot(ln[0] - sg[0][0], ln[1] - sg[0][1]);
                assert(d > 1 && d < 2, v + ': Linie beginnt nicht hinter der Kerbe ' + d);
            });
        });
    });
    // die Linien wie art.js sie zeichnet: 0 und der Endwert ohne, sonst von der Kerbe bis vor die Ziffer
    assert.strictEqual(Art.speedLine('0'), null); assert.strictEqual(Art.speedLine('330'), null);
    lab.filter((x) => x.label !== '0' && x.label !== '330').forEach((x) => { const sg = Art.speedLine(x.label); if (sg) assert(Math.hypot(sg[1][0] - x.c[0], sg[1][1] - x.c[1]) < Math.hypot(sg[0][0] - x.c[0], sg[0][1] - x.c[1]), x.label); });
    // 120 (wie BMWs Tacho): genau an der Ziffer 120, die verschwindet; 108 passt zwischen 90 und 120, nichts verschwindet
    const l120 = Sh.accLabel({ mode: 'acc', active: true, speed: 120 }, { speedShow: 'oem' });
    assert.deepStrictEqual(l120.hide[0].slice(0, 2), lab.filter((x) => x.label === '120')[0].c.map((q) => Math.round(q * 100) / 100), '120: ' + JSON.stringify(l120));
    assert(Sh.accLabel({ mode: 'acc', active: true, speed: 108 }, {}).hide.every((h) => h[2] === 0), '108 verdeckt etwas');
    assert.strictEqual(Sh.accLabel({ mode: 'acc', active: false, speed: 120 }, {}).kind, 1);
    assert.strictEqual(Sh.accLabel({ mode: 'lim', active: true, speed: 80 }, {}).kind, 3);
    // Shader: Kästen nur links, ohne Reste und Namen des Renderers; Fläche daneben (auch ihre Deckkraft im Kartenmodus)
    const fl = Sh.fragment('L', {}), fr = Sh.fragment('R', {});
    assert(/uniform vec4 u_hd0;/.test(fl) && /uniform vec4 u_hd1;/.test(fl) && /uniform vec4 u_hl0;/.test(fl) && /uniform vec4 u_hl1;/.test(fl) && !/u_h[dl]/.test(fr), 'u_hd/u_hl');
    assert(/texture2D\(u_veil, huv\)/.test(fl) && /art = mix\(art, min\(sa, sb\), hv\)/.test(fl), 'Fläche daneben');
    assert(!/undefined|NaN|Infinity|pow\(/.test(fl), 'JS-Rest');
    Wg.RESERVED.forEach((w) => assert(!new RegExp('(^|[^A-Za-z0-9_])' + w + '(?![A-Za-z0-9_])').test(fl), 'benutzt ' + w));
    assert.deepStrictEqual(Sh.uniformsFor({ speed: 0, rpm: 0, acc: { mode: 'acc', active: true, speed: 120 } }, { speedShow: 'oem' }).L.u_hd0, l120.hide[0]);
    // Kombi: Textebene in der Schrift der Skalenziffern (so hoch wie sie), grün/grau/weiß wie die Marke, Mitte auf der
    // Zahl, nur bei Änderung; sichtbar mit der M-Anzeige
    let ac = null;
    const clk = { t: 6e6 }, { k } = kombiWith({}, clk, { acc: () => ac });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    const fxL = k.refs.fx.L, by = (op) => cr.msgs.filter((m) => m.op === op);
    const font = by('font')[0].o, s116 = Gm.place('L', k.opts()).s, A = MF.atlas(Math.round(LH * s116), st);
    assert.strictEqual(font.line, A.line); assert.strictEqual(font.glyphs, A.glyphs);
    const tr = k.refs.txt.acc, sets = () => cr.msgs.filter((m) => m.ref === tr && m.op !== 'text');
    const uni = (nm) => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === fxL && m.name === nm).pop().v;
    assert.strictEqual(k.accNumState().on, false);
    ac = { mode: 'acc', active: true, speed: 120, bars: 2, target: false }; k.accNow();
    let ns = k.accNumState();
    const want = Sh.accLabel(ac, k.opts()), c = Gm.fwd(want.c, 'L', k.opts());
    assert(ns.on && ns.text === '120' && ns.col === Sh.ACC_RGB[2].concat([1]).join(','), JSON.stringify(ns));
    assert(Math.abs(ns.x + ns.w / 2 - c[0]) <= 1 && Math.abs(ns.y + ns.h / 2 - c[1]) <= 1, 'Lage ' + JSON.stringify(ns) + ' ' + c);
    zonesNow().forEach((z) => assert(!overlap({ x: ns.x, y: ns.y, w: ns.w, h: ns.h }, z), 'in Zone ' + z.name));
    assert.deepStrictEqual(uni('u_hd0'), want.hide[0]); assert.deepStrictEqual(uni('u_hd1'), want.hide[1]);
    assert.deepStrictEqual(uni('u_hl0'), want.lines[0]); assert.deepStrictEqual(uni('u_hl1'), want.lines[1]);
    const n0 = sets().length;
    k.update({ speed: 100, rpm: 2000 }, 'slow'); k.accNow();
    assert.strictEqual(sets().length, n0, 'ohne Änderung gesendet');
    ac = Object.assign({}, ac, { active: false }); k.accNow();
    assert.strictEqual(k.accNumState().col, Sh.ACC_RGB[1].concat([1]).join(','), 'unterbrochen nicht grau');
    ac = { mode: 'lim', active: true, speed: 80, bars: 0, target: false }; k.accNow();
    ns = k.accNumState();
    assert(ns.text === '80' && ns.col === Sh.ACC_RGB[3].concat([1]).join(','), 'Begrenzer: ' + JSON.stringify(ns));
    // verborgen: die Zahl geht mit; wieder gezeigt: sie kommt mit
    k.show(false); assert.strictEqual(k.accNumState().on, false, 'Zahl bleibt beim Verbergen');
    k.show(true); assert.strictEqual(k.accNumState().on, true, 'Zahl fehlt nach dem Zeigen');
    // kein Wunschtempo: Zahl weg, alle Ziffern wieder da
    ac = null; k.accNow();
    assert.strictEqual(k.accNumState().on, false); assert.deepStrictEqual(uni('u_hd0'), [0, 0, 0, 0]); assert.deepStrictEqual(uni('u_hl0'), [0, 0, 0, 0]);
    // Renderer ohne Text: keine Zahl, dann verschwindet auch keine Ziffer
    const k2 = kombiWith({}, { t: 7e6 }, { acc: () => ({ mode: 'acc', active: true, speed: 120, bars: 2, target: false }) }).k;
    k2.show(true);
    const cr2 = ClientMod.ClusterRender.last;
    cr2.hello(Object.assign({}, HELLO, { text: false, texts: false }));
    if (!cr2.texts) {
        k2.accNow();
        assert.strictEqual(k2.accNumState(), null);
        const h0 = cr2.msgs.filter((m) => m.op === 'uniform' && m.ref === k2.refs.fx.L && m.name === 'u_hd0').pop().v;
        assert.deepStrictEqual(h0, [0, 0, 0, 0], 'Ziffer weg ohne Zahl');
    }
});
check('Wunschtempo gleitet (seit 1.9.3): Strich und Zahl am Tacho weich zum neuen Tempo, die Zahl gleich neu, sonst sofort', () => {
    let ac = null;
    const clk = { t: 8e6 }, { k, run } = kombiWith({}, clk, { acc: () => ac });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    run(2000);
    assert(k.fxOn, 'Instrumente nicht zu sehen');
    const fxL = k.refs.fx.L, tr = k.refs.txt.acc, G = Cl.ACC_GLIDE_MS;
    const ofU = (nm) => cr.msgs.filter((m) => m.op === 'uniform' && m.ref === fxL && m.name === nm).map((m) => m.v);
    const last = (nm) => ofU(nm).pop(), pos = () => cr.msgs.filter((m) => m.ref === tr && m.op === 'set' && m.o && m.o.x !== undefined).length;
    const mark = (sp, x) => Sh.accMark(Object.assign({}, x || ac, { speed: sp }), k.opts());
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    // das erste Wunschtempo sofort
    ac = { mode: 'acc', active: true, speed: 120, bars: 2, target: false }; k.accNow();
    assert.deepStrictEqual(last('u_acc'), mark(120)); assert.strictEqual(k.accGl, null);
    assert.deepStrictEqual(last('u_hd0'), Sh.accLabel(ac, k.opts()).hide[0]);
    // +10: die Zahl gleich "130", Strich und Zahl dazwischen stufenlos, ein Takt der Fahrt stört nicht; am Ende genau dort
    const n0 = ofU('u_acc').length, p0 = pos();
    ac = Object.assign({}, ac, { speed: 130 }); k.accNow();
    assert.strictEqual(k.accNumState().text, '130');
    assert.deepStrictEqual(last('u_acc'), mark(120), 'gleich gesprungen');
    run(Math.round(G / 2));
    k.update({ speed: 118, rpm: 2000 }, 'slow');
    const mid = last('u_acc');
    const ab = dist(mark(120), mark(130));
    assert(dist(mid, mark(120)) > 1 && dist(mid, mark(130)) > 1 && dist(mid, mark(120)) < ab && dist(mid, mark(130)) < ab, 'nicht dazwischen ' + mid);
    run(G + 100);
    assert.deepStrictEqual(last('u_acc'), mark(130)); assert.strictEqual(k.accGl, null, 'läuft weiter');
    const steps = ofU('u_acc').length - n0;
    assert(steps >= 5 && steps <= Math.ceil(G / Cl.ACC_STEP_MS) + 2, 'Schritte ' + steps);
    assert(pos() - p0 >= 4, 'Zahl springt: ' + (pos() - p0));
    const lab = Sh.accLabel(ac, k.opts()), c = Gm.fwd(lab.c, 'L', k.opts()), ns = k.accNumState();
    assert(Math.abs(ns.x + ns.w / 2 - c[0]) <= 1 && Math.abs(ns.y + ns.h / 2 - c[1]) <= 1, 'Zahl am Ende ' + JSON.stringify(ns));
    assert.deepStrictEqual(last('u_hd0'), lab.hide[0], 'Ziffer am Ende'); assert.deepStrictEqual(last('u_hl0'), lab.lines[0]);
    // unterbrochen (gleiches Tempo): nur die Farbe, kein Gleiten
    ac = Object.assign({}, ac, { active: false }); k.accNow();
    assert.strictEqual(k.accGl, null); assert.deepStrictEqual(last('u_acc'), mark(130));
    // neues Ziel mitten im Gleiten: von dort weiter, ohne Sprung
    ac = Object.assign({}, ac, { active: true, speed: 160 }); k.accNow(); run(Math.round(G / 3));
    const m1 = last('u_acc');
    ac = Object.assign({}, ac, { speed: 60 }); k.accNow(); run(Cl.ACC_STEP_MS);
    assert(dist(m1, mark(130)) > 1 && dist(last('u_acc'), m1) < 0.5 * dist(m1, mark(60)), 'Sprung beim neuen Ziel');
    run(G + 100); assert.deepStrictEqual(last('u_acc'), mark(60));
    // Begrenzer (andere Art): sofort
    ac = { mode: 'lim', active: true, speed: 80, bars: 0, target: false }; k.accNow();
    assert.deepStrictEqual(last('u_acc'), mark(80)); assert.strictEqual(k.accGl, null, 'Begrenzer gleitet');
    // aus mitten im Gleiten: sofort weg
    ac = Object.assign({}, ac, { speed: 120 }); k.accNow(); run(Cl.ACC_STEP_MS * 2);
    ac = null; k.accNow();
    assert.deepStrictEqual(last('u_acc'), [0, 0, 0, 0]); assert.strictEqual(k.accGl, null);
    run(G); assert.deepStrictEqual(last('u_acc'), [0, 0, 0, 0], 'nach dem Aus noch bewegt');
    // ohne Übergänge (Zeigerbewegung direkt): sofort
    let ad = { mode: 'acc', active: true, speed: 100, bars: 2, target: false };
    const d = kombiWith({ smooth: 'direct' }, { t: 9e6 }, { acc: () => ad });
    d.k.show(true); const cr2 = ClientMod.ClusterRender.last; cr2.hello(HELLO); d.run(2000); d.k.accNow();
    ad = Object.assign({}, ad, { speed: 110 }); d.k.accNow();
    const u2 = cr2.msgs.filter((m) => m.op === 'uniform' && m.ref === d.k.refs.fx.L && m.name === 'u_acc').pop().v;
    assert.deepStrictEqual(u2, Sh.accMark(ad, d.k.opts())); assert.strictEqual(d.k.accGl, null);
});
check('Karte in BMWs Anzeige (seit 1.8.3, Form seit 1.8.5/1.8.6/1.8.7, oben gerade seit 1.9.7, seit 1.9.8 bis an BMWs Flächen): Randlinie wie Cockpit+, seitlich langer Saum, keine gerade Kante an den Seiten, unten bis 606 ohne Aussparung', () => {
    const Art = require(path.join(APP, 'art')), o = { fit: { scale: 116, x: 0, y: 0 } }, m = Art.bmwMask(o), M = Gm.MAP_RECT;
    const at = (x, y) => { const i = Math.floor((x - M.x) / m.scale), j = Math.floor((y - M.y) / m.scale); return i < 0 || j < 0 || i >= m.w || j >= m.h ? 0 : m.pixels[j * m.w + i] / 255; };
    assert.strictEqual(m.w * m.h, Art.mapMask(o).w * Art.mapMask(o).h, 'anderes Raster als das Kartenfenster');
    // innen in beiden Instrumenten und in der Mitte deckend, weiter als das Kartenfenster der M-Anzeige
    [[515, 342], [960, 340], [1405, 342], [960, 140], [290, 360], [1630, 360], [400, 540]].forEach((p) => assert(at(p[0], p[1]) > 0.95, 'nicht deckend bei ' + p + ': ' + at(p[0], p[1]).toFixed(2)));
    const sum = (px) => px.reduce((t, v) => t + v, 0), big = sum(m.pixels) / sum(Art.mapMask(o).pixels);
    assert(big > 1.15, 'kaum größer als das Kartenfenster der M-Anzeige (' + big.toFixed(2) + ')');
    assert(at(960, 125) > 0.5 && Art.mapMask(o).pixels[Math.floor((125 - M.y) / 2) * m.w + Math.floor((960 - M.x) / 2)] === 0, 'oben in der Mitte nicht höher als das Kartenfenster');
    // seit 1.9.8 oben gerade bis an BMWs graue Flächen (seit 1.9.7 nur 200 px neben der Mitte): Beginn y 103, halb 113,
    // deckend 123, bis 375 px neben der Mitte
    const B = Art.BMW, cut = (x, f) => { for (let y = M.y; y < M.y + M.h; y += 0.25) if (Art.bmwAt(x, y) >= (f || 0.5)) return y; return -1; };
    const half0 = cut(960);
    assert.strictEqual(half0, 113);
    for (let d = 0; d <= 375; d += 5) [-1, 1].forEach((sg) => [0.05, 0.5, 0.95].forEach((f) => assert(Math.abs(cut(960 + sg * d, f) - cut(960, f)) <= 0.5, 'nicht gerade bei ' + sg * d + ' (' + f + '): ' + cut(960 + sg * d, f))));
    // BMWs Fläche (Comfort, aus den Fotos vom 8. und 16.12.2026 auf Bildschirmpunkte umgerechnet): ihre Unterkante liegt vom
    // Schnitt mit unserer Linie an unter der deckenden Karte, dort kann nichts mehr durchscheinen
    const EDGE = [[664, 106], [600, 112], [570, 117], [552, 122], [540, 130], [526, 147], [508, 173], [490, 205], [462, 242], [425, 305], [412, 340], [410, 365], [418, 409], [440, 452], [478, 540]];
    for (let i = 0; i + 1 < EDGE.length; i++) for (let k = 0; k < 1; k += 0.1) {
        const x = EDGE[i][0] + (EDGE[i + 1][0] - EDGE[i][0]) * k, y = EDGE[i][1] + (EDGE[i + 1][1] - EDGE[i][1]) * k;
        [x, 1920 - x].forEach((q) => { const c = Art.bmwAt(q, y); if (y >= 122 && y <= 540) assert(c > 0.9, 'BMWs Kante scheint durch bei ' + [Math.round(q), Math.round(y)] + ': ' + c.toFixed(2)); });
    }
    // der schwarze Spalt zwischen Fläche und Karte: über unserer halben Deckkraft nirgends höher als 8 px
    for (let x = 586; x <= 664; x += 2) { const e = 112 - (x - 600) * 6 / 64; assert(cut(x) - e <= 8, 'Spalt bei x ' + x + ': ' + (cut(x) - e).toFixed(1)); }
    // BMWs Ziffern und Symbole bleiben frei (unterste Zeile aus den Fotos): "260", "200", "6", "5"; das blaue Motorsymbol bis
    // auf seine Räder
    [[660, 722, 103, 0.05], [482, 545, 115, 0.25], [1212, 1240, 103, 0.05], [1392, 1414, 118, 0.25], [1217, 1267, 106, 0.1]].forEach((q) => {
        for (let x = q[0]; x <= q[1]; x += 2) for (let y = 84; y <= q[2]; y += 2) assert(Art.bmwAt(x, y) <= q[3], 'über BMWs Ziffer bei ' + [x, y] + ': ' + Art.bmwAt(x, y).toFixed(2));
    });
    // nach außen ohne Stufe in die Linie von bisher, gleich links und rechts; nirgends höher als die Mitte; ab round px
    // (Zeiger und Ziffern an den Ringen) und in der unteren Hälfte genau wie bis 1.9.6
    let lastCut = half0;
    for (let d = 0; d <= 560; d += 2) { const c = cut(960 - d); assert(c >= lastCut && c === cut(960 + d) && c - lastCut <= 1, 'oben nicht stetig bei ' + d + ': ' + lastCut + ' -> ' + c); lastCut = c; }
    const was = (x, y) => { const keep = { flat: B.flat, round: B.round, digit: B.digit }; Object.assign(B, { flat: -2, round: -1, digit: [0, 1, 2, 3, 0] }); const v = Art.bmwAt(x, y); Object.assign(B, keep); return v; };
    assert(Math.abs(was(960, 108) - 0.5) < 1e-9, 'Vergleich nicht die Form von 1.9.6');
    for (let y = M.y; y < M.y + M.h; y += 6) for (let x = 144; x < 960; x += 8) if (960 - x >= B.round || y >= 360) [x, 1920 - x].forEach((q) => assert(Math.abs(Art.bmwAt(q, y) - was(q, y)) < 1e-9, 'außen oder unten anders als bis 1.9.6 bei ' + [q, y]));
    // unter dem sichtbaren Teil des Emblems (Standard-Einpassung, „Emblem: Auch in BMWs Anzeige“) so gut wie keine Karte
    const Emblem = require(path.join(APP, 'emblem')), Em = Emblem.load(), eb = Emblem.box(o);
    for (let y = 0; y < Em.h; y++) for (let x = 0; x < Em.w; x += 2) if (Em.pixels[(y * Em.w + x) * 4 + 3] > 40) assert(Art.bmwAt(eb.x + x, eb.y + y) < 0.05, 'Karte unter dem Emblem bei ' + [eb.x + x, eb.y + y]);
    // keine gerade Kante: am Rand des Kartenrechtecks (links und rechts) überall nichts, die Karte endet vorher weich
    for (let y = M.y; y < M.y + M.h; y += 4) { assert.strictEqual(at(M.x + 4, y), 0, 'links am Rechteck bei y ' + y); assert.strictEqual(at(M.x + M.w - 4, y), 0, 'rechts am Rechteck bei y ' + y); }
    // Saum: beginnt wie bis 1.8.6 an der Randlinie (x 152 / 1768 auf halber Höhe), seit 1.8.7 aber über gut 120 px
    [[150, 1770, 0, 0.01], [170, 1750, 0.1, 0.4], [225, 1695, 0.55, 0.85], [250, 1670, 0.8, 0.96]].forEach((q) => [q[0], q[1]].forEach((x) => {
        const c = at(x, 360); assert(c >= q[2] && c <= q[3], 'Saum bei x ' + x + ': ' + c.toFixed(2) + ' statt ' + q[2] + '..' + q[3]);
    }));
    // auf BMWs Ring und 30 px innen daran nichts (dort seine Skala)
    ['L', 'R'].forEach((s) => Gm.inline(s).filter((p, i) => i % 10 === 0).forEach((q) => {
        const p = Gm.fwd(q, s, o);
        if (p[1] < M.y || p[1] > M.y + M.h) return;
        assert.strictEqual(at(p[0], p[1]), 0, s + ': auf dem Ring deckend bei ' + p.map(Math.round));
        const c = s === 'L' ? [515, 342] : [1405, 342], d = Math.hypot(c[0] - p[0], c[1] - p[1]), u = 30 / d, x = p[0] + (c[0] - p[0]) * u, y = p[1] + (c[1] - p[1]) * u;
        assert(at(x, y) < 0.05, s + ': 30 px innen am Ring deckend bei ' + [x, y].map(Math.round) + ': ' + at(x, y).toFixed(2));
    }));
    // Kontrollleuchten außen, ganz oben, unter 606 (Leiste, Verkehrszeichen): nichts; das Symbol des Tempomaten fast frei
    zonesNow().filter((z) => z.name !== 'Mitte').forEach((z) => { for (let y = M.y; y < M.y + M.h; y += 8) for (let x = z.x; x < z.x + z.w; x += 8) assert.strictEqual(at(x, y), 0, 'in ' + z.name); });
    for (let x = M.x; x < M.x + M.w; x += 8) { assert.strictEqual(at(x, 82), 0, 'oben bei ' + x); assert.strictEqual(at(x, 610), 0, 'unten bei ' + x); }
    assert(at(1266, 97) < 0.05, 'über dem Symbol des Tempomaten');
    // unten weiter als bis 1.8.4 (dort Schluss bei 566)
    assert(at(440, 575) > 0.5 && at(1480, 575) > 0.5, 'unten nicht weiter als bisher');
    // keine Aussparung unten in der Mitte mehr (1.8.5 hatte eine, seit 1.8.6 wie Cockpit+): dort wie daneben
    [[960, 560], [800, 570], [1120, 570]].forEach((p) => assert(at(p[0], p[1]) > 0.8, 'Aussparung bei ' + p + ': ' + at(p[0], p[1]).toFixed(2)));
    assert(Math.abs(at(960, 590) - at(500, 590)) < 0.15, 'unten in der Mitte anders als daneben');
    // seit 1.8.7: BMWs Zeiger von Tempo und Drehzahl (etwa 110-120 px vom Ring nach innen) scheinen durch: auf dem Weg
    // vom Ring zur Mitte des Instruments beginnt die Karte wie bisher (unter 10 % in den ersten 60 px), ist 105 px innen
    // höchstens halb deckend und erst ab 150 px ganz (bis 1.8.6 schon ab 100-125 px)
    [['L', 'speed', [30, 60, 90, 120, 150, 180, 210], Gm.SPEED_MAX], ['R', 'rpm', [1, 2, 3, 4, 5], 8]].forEach((t) => t[2].forEach((v) => {
        const a = Gm.angleOf(v / t[3], t[1]), r = Gm.rc(a, t[0]), p0 = Gm.fwd(Gm.at(a, r, t[0]), t[0], o);
        for (let d = 0; d <= 200; d += 1) {
            const p = Gm.fwd(Gm.at(a, r - d, t[0]), t[0], o), dd = Math.hypot(p[0] - p0[0], p[1] - p0[1]), c = Art.bmwAt(p[0], p[1]);
            const tag = t[0] + ' ' + v + ', ' + Math.round(dd) + ' px innen am Ring: ' + c.toFixed(2);
            if (dd <= 60) assert(c < 0.1, 'Karte früher als bisher, ' + tag);
            else if (dd >= 104 && dd <= 106) assert(c <= 0.6, 'über BMWs Zeiger zu deckend, ' + tag);
            else if (dd < 150) assert(c < 0.98, 'schon deckend, ' + tag);
        }
    }));
});
check('Emblem auch in BMWs Anzeige (seit 1.8.7, Einstellung emblem "always"): nur mit Karte dort, bleibt beim Wechsel stehen', () => {
    const clk = { t: 4e6 }, wo = { map: 'always', widgets: 'map', wSpeed: 'on', emblemMap: true, smooth: 'anim' };
    const { k, run } = kombiWith(wo, clk, { extra: () => ({}) });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const em = k.refs.img.emblem;
    assert(em, 'kein Emblem');
    const vis = () => { const s2 = cr.msgs.filter((m) => m.op === 'set' && m.ref === em && m.o.visible !== undefined).pop(); return s2 ? s2.o.visible : null; };
    cr.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(vis() === null ? true : vis(), true, 'in der M-Anzeige nicht zu sehen');
    // M-Anzeige weg (anderer Fahrmodus), Karte bleibt in BMWs Anzeige: das Emblem bleibt, auch nach dem Überblenden
    k.mapAlone(true); k.show(false, true);
    run(2000);
    assert.strictEqual(vis(), true, 'in BMWs Anzeige mit Karte verborgen');
    assert.strictEqual(k.emblemAlone, true);
    // Karte weg (kein Bild): Emblem weg; Karte wieder da: Emblem wieder da
    cr.emit('hosting', 'map', { state: 'idle' });
    run(200);
    assert.strictEqual(vis(), false, 'ohne Karte noch zu sehen');
    cr.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(vis(), true, 'mit Karte nicht zurück');
    // zurück in die M-Anzeige: bleibt zu sehen (kein Flackern)
    const n = cr.msgs.length;
    k.mapAlone(false); k.show(true, true); run(2000);
    assert(!cr.msgs.slice(n).some((m) => m.op === 'set' && m.ref === em && m.o.visible === false), 'beim Wechsel kurz verborgen');
    assert.strictEqual(k.emblemAlone, false);
    // Standard (nur M-Anzeige): in BMWs Anzeige mit Karte kein Emblem
    const k2 = kombiWith(Object.assign({}, wo, { emblemMap: false }), { t: 1 }, { extra: () => ({}) });
    k2.k.show(true);
    const c2 = ClientMod.ClusterRender.last; c2.hello(Object.assign({ hostLayers: true }, HELLO)); c2.emit('hosting', 'map', { state: 'live' });
    k2.k.mapAlone(true); k2.k.show(false, true); k2.run(2000);
    const e2 = k2.k.refs.img.emblem, v2 = c2.msgs.filter((m) => m.op === 'set' && m.ref === e2 && m.o.visible !== undefined).pop();
    assert(v2 && v2.o.visible === false, 'Emblem in BMWs Anzeige trotz Standard');
    // Einstellung und Kachel
    const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), it = app.settings.filter((x) => x.key === 'emblem')[0];
    assert.strictEqual(it.options.map((x) => x[0]).join(), 'on,always,off');
    const Ui2 = require(path.join(APP, 'ui')), tile = Ui2.TILES.filter((t) => t.key === 'emblem')[0];
    assert.strictEqual(tile.vals.map((x) => x[0]).join(), 'on,always,off');
});
(SHADER_READY ? check : pending)('Neu anlegen (seit 1.8.3): nichts bleibt im Renderer liegen, auch nicht die Maske der Unterlage (sonst voll, Schrift abgelehnt)', () => {
    const clk = { t: 1e6 }, o = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'media' };
    const { k } = kombiWith(o, clk, { extra: () => ({}) });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({}, HELLO, { hostLayers: true, hostMaskAsset: true }));
    assert(k.refs && k.refs.back, 'keine Unterlage');
    assert(k.wg, 'keine Zusatzanzeigen');
    const n = cr.layers.size;
    for (let i = 0; i < 4; i++) { cr.msgs.length = 0; o.rpmMax = i % 2 ? 8 : 7; k.reconfigure();
        assert.deepStrictEqual(cr.msgs.filter((m) => m.op === 'refused').map((m) => m.ref), [], 'Löschen abgelehnt (in use)');
        assert.strictEqual(cr.layers.size, n, 'Neuanlegen ' + (i + 1) + ': ' + (cr.layers.size - n) + ' Ebenen/Bilder liegen geblieben'); }
    k.close(); assert.strictEqual(cr.layers.size, 0, 'nach close liegt noch etwas');
});
(SHADER_READY ? check : pending)('Kartenbild (seit 1.8.2): ohne Bild vom Handy keine Zusatzanzeigen, Seitenfläche grau, BMWs Mitte frei, obwohl der Renderer "live" meldet', () => {
    // im Auto ohne Handy: hosting blieb "live" (unsere Einbindung steht), Digitaltempo und Infokarte kamen trotzdem. Ob
    // ein Bild kommt, steht in der Statusdatei von Maps on cluster ("showing"); hier gestellt
    let feed = 'idle', reads = 0;
    const clk = { t: 2e7 }, x = { speed: 77, info: { media: { title: 'Song', artist: 'Band', playing: true, elapsed: 1000, total: 200000 } } };
    const { k, run, logs } = kombiWith({ map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'media' }, clk, { extra: () => x, readFeed: (cb) => { reads++; cb(feed); } });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const back = cr.msgs.filter((m) => m.op === 'effect' && m.o.exclusive)[0], slot = cr.msgs.filter((m) => m.op === 'image' && m.o.target === 'map')[0];
    const vis = (m) => !!cr.layers.get(m.ref).o.visible, umap = () => { const u = cr.msgs.filter((m) => m.op === 'animate' && m.o.name === 'u_map').pop(); return u ? u.o.keys[1][1] : 0; };
    assert(reads >= 1, 'Statusdatei beim Hosten nicht gleich gelesen');
    cr.emit('target', 'panel', 'shown'); cr.emit('hosting', 'map', { state: 'live' }); run(1500);
    assert.strictEqual(k.widgetState().on, false, 'Zusatzanzeigen ohne Bild vom Handy');
    assert.strictEqual(umap(), 0, 'Seitenfläche im Kartenmodus ohne Bild');
    assert.strictEqual(vis(back), false, 'Unterlage ohne Bild (BMWs Mitte verdeckt)'); assert.strictEqual(vis(slot), false, 'Kartenplatz ohne Bild gehalten');
    assert(/kein Bild vom Handy/.test(k.status().text), k.status().text);
    // Handy verbunden: mit dem nächsten Lesen alles da
    feed = 'showing'; run(1000);
    assert.strictEqual(k.widgetState().on, true, 'Zusatzanzeigen mit Bild nicht da'); assert.strictEqual(k.widgetState().texts.speed, '77');
    assert.strictEqual(umap(), 1); assert.strictEqual(vis(back), true); assert.strictEqual(vis(slot), true);
    assert(/Waze-Karte im Kombi/.test(k.status().text), k.status().text);
    // kurz ohne Bild (Umschalten in Waze): bleibt; länger als PIC_LOSS_MS: Anzeigen weg, Seitenfläche grau
    feed = 'starting'; run(2000); assert.strictEqual(k.widgetState().on, true, 'Anzeigen bei kurzer Lücke weg');
    feed = 'showing'; run(1000); feed = 'idle'; run(Cl.PIC_LOSS_MS + 1000);
    assert.strictEqual(k.widgetState().on, false, 'Anzeigen bleiben ohne Bild'); assert.strictEqual(umap(), 0);
    // Unterlage und Kartenplatz wie bei "hosting waiting" erst nach 20 s frei
    assert.strictEqual(vis(back), true, 'Unterlage zu früh weg');
    run(20000); assert.strictEqual(vis(back), false, 'Unterlage nach 20 s ohne Bild'); assert.strictEqual(vis(slot), false);
    assert(logs.some((l) => /Kartenbild weg/.test(l)) && logs.some((l) => /Kartenbild da/.test(l)), 'nicht im Log');
    // ohne Statusdatei (älteres Maps on cluster): wie bisher, "live" genügt
    feed = null; run(1000);
    assert.strictEqual(k.widgetState().on, true, 'ohne Statusdatei keine Anzeigen'); assert.strictEqual(vis(back), true);
    // Karte freigegeben: kein Lesen mehr
    k.show(false); const r0 = reads; run(5000); assert.strictEqual(reads, r0, 'liest weiter ohne Karte');
    k.close();
});
(SHADER_READY ? check : pending)('BMWs Zielführung (seit 1.9.10): bmw_route in der Statusdatei gibt Fenster und Kartenplatz gleich frei, nach der Route kommt die Karte zurück', () => {
    // Maps on cluster 0.17 schaltet die Karte ab, solange BMWs eigene Navigation führt ("state": "off", "bmw_route": 1).
    // Bis 1.9.9 wartete die App 20 s (MAP_STALE_MS), so lange war das Fenster schwarz und BMWs Route nicht zu sehen
    assert.deepStrictEqual(Cl.feedOf('{"ev":"status","state":"off","bmw_route":1,"cluster":1}'), { state: 'off', bmwRoute: true });
    assert.deepStrictEqual(Cl.feedOf('{"state":"showing"}'), { state: 'showing', bmwRoute: false });
    assert.deepStrictEqual(Cl.feedOf('{"state":"off","bmw_route":"1"}'), { state: 'off', bmwRoute: false }, 'nur die Zahl 1 gilt');
    [null, '', 'kaputt', 'null', '[]', '7'].forEach((t) => assert.deepStrictEqual(Cl.feedOf(t), { state: null, bmwRoute: false }, JSON.stringify(t)));
    let feed = 'showing', route = false;
    const clk = { t: 2e7 }, x = { speed: 77, info: { media: { title: 'Song', artist: 'Band', playing: true, elapsed: 1000, total: 200000 } } };
    const { k, run, logs } = kombiWith({ map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'media' }, clk, { extra: () => x, readFeed: (cb) => cb(feed, route) });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const back = cr.msgs.filter((m) => m.op === 'effect' && m.o.exclusive)[0], slot = cr.msgs.filter((m) => m.op === 'image' && m.o.target === 'map')[0];
    const vis = (m) => !!cr.layers.get(m.ref).o.visible, umap = () => { const u = cr.msgs.filter((m) => m.op === 'animate' && m.o.name === 'u_map').pop(); return u ? u.o.keys[1][1] : 0; };
    cr.emit('target', 'panel', 'shown'); cr.emit('hosting', 'map', { state: 'live' }); run(1500);
    assert.strictEqual(vis(back), true, 'Unterlage mit Bild'); assert.strictEqual(vis(slot), true, 'Kartenplatz mit Bild'); assert.strictEqual(umap(), 1);
    // BMWs Navigation beginnt eine Route: mit dem nächsten Lesen (höchstens PIC_POLL_MS) alles frei, nicht erst nach 3 + 20 s
    feed = 'off'; route = true; run(Cl.PIC_POLL_MS + 10);
    assert.strictEqual(vis(back), false, 'Unterlage bleibt bei BMWs Zielführung'); assert.strictEqual(vis(slot), false, 'Kartenplatz bleibt gehalten');
    assert.strictEqual(umap(), 0, 'Seitenfläche bleibt durchsichtig'); assert.strictEqual(k.widgetState().on, false, 'Zusatzanzeigen "mit Karte" bleiben');
    assert(/BMWs Zielführung/.test(k.status().text), k.status().text);
    assert.strictEqual(logs.filter((l) => /BMWs Zielführung führt/.test(l)).length, 1, 'nicht (einmal) im Log');
    assert(logs.some((l) => /Kartenbild weg \(BMWs Zielführung\)/.test(l)), 'Kartenbild nicht im Log');
    // die Route dauert: nichts kommt wieder, keine neuen Zeilen
    const n = logs.length; run(60000);
    assert.strictEqual(vis(back), false); assert.strictEqual(vis(slot), false); assert.strictEqual(logs.length, n, 'Log läuft weiter: ' + logs.slice(n).join(' | '));
    // Route vorbei: erst ohne Bild bleibt alles frei, mit dem ersten Bild ist die Karte zurück
    route = false; run(Cl.PIC_POLL_MS + 10);
    assert(logs.some((l) => /BMWs Zielführung vorbei/.test(l)), 'Ende nicht im Log');
    assert.strictEqual(vis(back), false, 'Unterlage vor dem ersten Bild');
    assert(!/BMWs Zielführung/.test(k.status().text), k.status().text);
    feed = 'showing'; run(Cl.PIC_POLL_MS + 10);
    assert.strictEqual(vis(back), true, 'Unterlage nach der Route'); assert.strictEqual(vis(slot), true, 'Kartenplatz nach der Route'); assert.strictEqual(umap(), 1);
    assert.strictEqual(k.widgetState().on, true, 'Zusatzanzeigen nach der Route');
    // auch ohne vorheriges Bild (Route schon beim Hosten): nichts gehalten
    k.show(false); route = true; feed = 'off'; k.show(true); run(1500);
    assert.strictEqual(vis(back), false); assert.strictEqual(vis(slot), false);
    k.close();
});
check('Diagnose (seit 1.7.4): Zustände der Ebenen und erste Meldungen der Felder im Log, Endwert nach einer Animation', () => {
    // Endwert: nach dem weichen Zeigen setzt die App u_fade 1 noch einmal selbst (läuft die Animation im Renderer nicht,
    // blieben die Instrumente sonst unsichtbar, während die Bilder schon da sind: so im Auto mit 1.7.3 gesehen)
    const clk = { t: 4e6 }, { k, logs, run, q } = kombiWith({}, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(HELLO);
    const fxs = cr.msgs.filter((m) => m.op === 'effect').map((m) => m.ref);
    k.show(false, false); cr.msgs.length = 0; k.show(true, true);
    assert(cr.msgs.some((m) => m.op === 'animate' && m.o.name === 'u_fade'), 'nicht animiert');
    run(Cl.FADE_MS + Cl.END_MS + 10);
    fxs.forEach((r) => assert(cr.msgs.some((m) => m.op === 'uniform' && m.ref === r && m.name === 'u_fade' && m.v[0] === 1), 'Endwert u_fade nicht gesetzt'));
    // Zustände der Ebenen: Probleme mit Namen ins Log, "shown" danach auch (sonst nicht), höchstens einmal je Wechsel
    cr.emit('layer', fxs[0], 'stalled', 'an asset it samples has no pixels'); cr.emit('layer', fxs[0], 'stalled', 'an asset it samples has no pixels');
    cr.emit('layer', fxs[1], 'shown');
    cr.emit('layer', fxs[0], 'shown');
    const lay = logs.filter((l) => /Ebene /.test(l));
    assert.deepStrictEqual(lay, ['I kombi: Ebene Tacho (' + fxs[0] + ') stalled: an asset it samples has no pixels', 'I kombi: Ebene Tacho (' + fxs[0] + ') shown'], JSON.stringify(lay));
    // CHECK_MS nach dem Zeigen: eine Zeile mit dem Stand (beim nächsten update, ohne eigenen Zeitgeber)
    clk.t += Cl.CHECK_MS; k.update({ speed: 0, rpm: 800 }, 'live');
    const chk = logs.filter((l) => /Ebenen nach/.test(l));
    assert.strictEqual(chk.length, 1); assert(/Tacho shown, Drehzahl shown, Drehzahlbereich \?, Emblem \?, u_fade 1/.test(chk[0]), chk[0]);
    k.update({ speed: 0, rpm: 800 }, 'live'); assert.strictEqual(logs.filter((l) => /Ebenen nach/.test(l)).length, 1, 'Stand zweimal');
    k.close(); assert.strictEqual(q.length, 0, 'Zeitgeber nach close');
    // erste Meldung je Feld kurz ins Log (Bytes als Anzahl), danach nicht mehr
    const h = {}, il = [];
    const signals = { watch: (iface, i, hs) => { h[iface] = hs; return Promise.resolve({ available: true }); } };
    const info = new Info.Info({ log: { info: (m) => il.push(m), warn() {} }, signals, clock: () => 1 });
    info.start();
    h[Info.IF.hmi].coverArt({ coverArt: Buffer.alloc(8000), offset: 0, totalSize: 30000, coverArtId: 7, sink: 0 });
    h[Info.IF.hmi].coverArt({ coverArt: Buffer.alloc(8000), offset: 8000, totalSize: 30000, coverArtId: 7, sink: 0 });
    h[Info.IF.hmi].trackProgress({ elapsed: 12, total: 200, hasProgress: true });
    const first = il.filter((l) => /erstes/.test(l));
    assert.strictEqual(first.length, 2, JSON.stringify(first));
    assert(/HmiMediaState\.coverArt .*"coverArt":"<8000 Bytes>".*"totalSize":30000/.test(first[0]), first[0]);
    assert(/HmiMediaState\.trackProgress \{"elapsed":12,"total":200,"hasProgress":true\}/.test(first[1]), first[1]);
    info.stop && info.stop();
});
check('Lange Titel (seit 1.7.3): ohne Remaster-Zusatz, dann kleiner, erst dann gekürzt (an einer Wortgrenze)', () => {
    assert.strictEqual(Wg.tidy('Hey Jude - Remastered 2015'), 'Hey Jude');
    assert.strictEqual(Wg.tidy('Heroes (2017 Remaster)'), 'Heroes');
    assert.strictEqual(Wg.tidy('Africa [Remastered Version]'), 'Africa');
    assert.strictEqual(Wg.tidy('Layla – Digitally Remastered'), 'Layla');
    assert.strictEqual(Wg.tidy('Remastered'), 'Remastered', 'nur der Zusatz: bleibt');
    assert.strictEqual(Wg.tidy('Blue (Da Ba Dee)'), 'Blue (Da Ba Dee)');
    const p = Wg.pack(Wg.FONTS.label), f = Wg.fit(p, 'Alpha Beta Gamma Deltaepsilon', 22, Wg.width(p, 'Alpha Beta Gamma Del', 22));
    assert(/^Alpha Beta Gamma(…|\.\.\.)$/.test(f), 'nicht an der Wortgrenze: ' + f);
    const clk = { t: 12e6 };
    const x = { oil: 92, coolant: 88, info: { bc: 0, media: { title: 'Kurz', artist: 'Band', playing: true, elapsed: 1000, total: 200000 } } };
    const wo = { map: 'full', widgets: 'map', wSpeed: 'on', wRight: 'media', wPlate: 'glass', wBc: 'on' };
    const { k, run } = kombiWith(wo, clk, { extra: () => x });
    k.show(true);
    const cr = ClientMod.ClusterRender.last; cr.hello(Object.assign({ hostLayers: true }, HELLO)); cr.emit('hosting', 'map', { state: 'live' });
    const e = k.wg.el.main, sizes = () => cr.msgs.filter((m) => m.op === 'textStyle' && m.ref === e.ref && m.o.size !== undefined).map((m) => m.o.size);
    const ys = () => cr.msgs.filter((m) => m.op === 'set' && m.ref === e.ref && m.o.y !== undefined).map((m) => m.o.y);
    assert.strictEqual(k.widgetState().texts.main, 'Kurz'); assert.deepStrictEqual(sizes(), [], 'kurzer Titel kleiner');
    // passt ohne Zusatz in voller Größe
    x.info.media.title = 'Heroes - Remastered 2017'; run(500);
    assert.strictEqual(k.widgetState().texts.main, 'Heroes'); assert.deepStrictEqual(sizes(), [], 'T1 ' + JSON.stringify([sizes(), ys(), k.widgetState().texts.main]));
    // zu lang: kleiner, die Grundlinie bleibt (die Ebene rückt nach unten), passt dann ganz
    const fm = Wg.pack(Wg.FONTS.main);
    let long = 'Rain';
    for (const ch of ' of the Purple Night Show at the Metro Club Tour') { if (Wg.width(fm, long, Wg.PX.main) > e.r.w) break; long += ch; }
    long = long.trim();
    assert(Wg.width(fm, long, Wg.PX.main) > e.r.w && Wg.width(fm, long, Wg.PX.mainSmall) <= e.r.w, 'Testtitel passt nicht zum Fall');
    x.info.media.title = long; run(500);
    assert.strictEqual(k.widgetState().texts.main, long); assert.deepStrictEqual(sizes(), [Wg.PX.mainSmall], 'T2 ' + JSON.stringify([sizes(), ys(), k.widgetState().texts.main]));
    const dy = ys().pop() - e.r.y;
    assert.strictEqual(dy, Math.round(fm.ascent * (Wg.PX.main - Wg.PX.mainSmall) / fm.line)); assert(dy > 0 && dy < 8, 'Grundlinie verschoben: ' + dy);
    // noch länger: klein und gekürzt
    x.info.media.title = 'A Very Long Song Title That Never Ends In The Car'; run(500);
    assert(/(…|\.\.\.)$/.test(k.widgetState().texts.main), 'nicht gekürzt'); assert(Wg.width(fm, k.widgetState().texts.main, Wg.PX.mainSmall) <= e.r.w);
    // wieder kurz: volle Größe, alte Stelle; andere Karten immer voll
    x.info.media.title = 'Kurz'; run(500);
    assert.deepStrictEqual(sizes(), [Wg.PX.mainSmall, Wg.PX.main], 'T3 ' + JSON.stringify([sizes(), ys(), k.widgetState().texts.main])); assert.strictEqual(ys().pop(), e.r.y);
});
check('Kombi: Waze-Karte überall – auch in BMWs Anzeige (mit unsichtbarem Halter), sonst nur in der M-Anzeige', () => {
    const clk = { t: 9e6 }, { k } = kombiWith({ map: 'always' }, clk);
    k.prepare();
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true, hostMaskAsset: true }, HELLO));
    const hosts = () => cr.msgs.filter((m) => m.op === 'host'), unh = () => cr.msgs.filter((m) => m.op === 'unhost');
    const keep = cr.msgs.filter((m) => m.op === 'image' && m.o.w === 4)[0];
    assert(keep, 'kein Halter'); assert(overlap(keep.o, Gm.MAP_RECT), 'Halter nicht über dem Kartenrechteck');
    zonesNow().forEach((z) => assert(!overlap(keep.o, z), 'Halter in ' + z.name));
    assert.strictEqual(hosts().length, 0, 'ohne M-Anzeige und ohne "allein" gehostet');
    // BMWs Anzeige mit Karte: gehostet (mit Maske), Halter sichtbar, M-Anzeige verborgen
    k.mapAlone(true);
    assert.strictEqual(hosts().length, 1, 'in BMWs Anzeige nicht gehostet');
    assert(hosts()[0].o.mask, 'ohne Maske');
    // in BMWs Anzeige die große Form bis an die Ringe (seit 1.8.3), in der M-Anzeige das Kartenfenster: dasselbe Asset
    const maskPx = () => cr.layers.get(hosts()[0].o.mask).px, F = require(path.join(APP, 'fields')), o0 = { fit: { scale: 116, x: 0, y: 0 } };
    assert(maskPx().equals(F.bmwMask(o0).pixels), 'in BMWs Anzeige nicht die Form bis an die Ringe');
    const keepVis = () => { const s = cr.msgs.filter((m) => m.op === 'set' && m.ref === keep.ref).pop(); return !!(s && s.o.visible); };
    assert.strictEqual(keepVis(), true, 'Halter nicht sichtbar');
    assert(cr.msgs.filter((m) => m.op === 'effect').every((m) => m.o.visible === false), 'M-Anzeige sichtbar');
    cr.emit('target', 'panel', 'shown'); cr.emit('hosting', 'map', { state: 'live' });
    assert(/BMW-Anzeige · Waze-Karte im Kombi/.test(k.status().text), JSON.stringify(k.status()));
    // in die M-Anzeige: die Karte bleibt (kein neues Hosten), der Halter geht
    k.show(true);
    assert.strictEqual(hosts().length, 1, 'beim Wechsel neu gehostet'); assert.strictEqual(unh().length, 0);
    assert(maskPx().equals(F.mapMask(o0).pixels), 'in der M-Anzeige nicht das Kartenfenster');
    assert.strictEqual(keepVis(), false, 'Halter in der M-Anzeige sichtbar');
    // zurück in BMWs Anzeige (weicher Grund): Karte bleibt, Halter wieder
    k.show(false, true); assert.strictEqual(unh().length, 0); assert.strictEqual(keepVis(), true);
    assert(maskPx().equals(F.bmwMask(o0).pixels), 'zurück in BMWs Anzeige nicht die große Form');
    // Sicherheit (main.js nimmt "allein" weg): Karte zurück, Halter weg
    k.mapAlone(false); assert.strictEqual(unh().length, 1, 'Karte bleibt ohne "allein"'); assert.strictEqual(keepVis(), false);
    // "nur M-Anzeige": allein ändert nichts
    const k2 = kombiWith({ map: 'full' }, { t: 1 }).k; k2.prepare(); const c2 = ClientMod.ClusterRender.last;
    c2.hello(Object.assign({ hostLayers: true }, HELLO)); k2.mapAlone(true);
    assert.strictEqual(c2.msgs.filter((m) => m.op === 'host').length, 0, '"nur M-Anzeige" hostet in BMWs Anzeige');
    assert.strictEqual(c2.msgs.filter((m) => m.op === 'image' && m.o.w === 4).length, 0, 'Halter ohne "überall"');
});
check('Musik, wie das Auto sie meldet (seit 1.7.5): Titel von CarPlay, Interpret ohne " • Lossless", nie das Album, Zahlen als Text', () => {
    // Zusätze von Apple Music fallen weg, sonst bleibt der Name, wie er ist
    assert.strictEqual(Info.artistOf('Die Band • Lossless'), 'Die Band');
    assert.strictEqual(Info.artistOf('Die Band · Dolby Atmos'), 'Die Band');
    assert.strictEqual(Info.artistOf('Die Band • Hi-Res Lossless'), 'Die Band');
    assert.strictEqual(Info.artistOf('A • B'), 'A • B'); assert.strictEqual(Info.artistOf('Lossless'), 'Lossless');
    // HmiMediaState im Auto (CarPlay): Interpret und Album, keine Titelzeile; das Album nie
    const HMI = { uiType: 'TWO_LINES', firstLineText: 'Die Band • Lossless', firstLineType: 'ARTIST', secondLineText: 'Das Album', secondLineType: 'ALBUM' };
    assert.deepStrictEqual(Info.hmiMetaOf(HMI), { title: '', artist: 'Die Band' });
    assert.deepStrictEqual(Info.hmiMetaOf({ firstLineText: 'Ein Titel', firstLineType: 'TITLE', secondLineText: 'Das Album', secondLineType: 'ALBUM' }), { title: 'Ein Titel', artist: '' });
    // MediaPlayer.currentItemMetadata im Auto: Schlüssel als Namen, Werte als { stringValue }
    const CPM = (t) => [{ key: 'ARTIST', value: { stringValue: 'Die Band • Lossless' } }, { key: 'ALBUM', value: { stringValue: 'Das Album' } }, { key: 'TITLE', value: { stringValue: t } }, { key: 'COVER_FILE', value: { stringValue: '/tmp/media/cover_' + t.length + '.jpg' } }];
    assert.deepStrictEqual(Info.cpMetaOf(CPM('Erster Titel')), { title: 'Erster Titel', artist: 'Die Band', file: '/tmp/media/cover_12.jpg' });
    // Spielzeit als Text (s), CarPlay in ms; Zustand als Name ("PLAYER_STATE_PAUSE" ist keine Wiedergabe)
    assert.deepStrictEqual(Info.progressOf({ elapsed: '14', total: '134', hasProgress: true }), { elapsed: 14000, total: 134000 });
    assert.deepStrictEqual(Info.progressOf({ elapsed: 14826, total: 134862 }), { elapsed: 14826, total: 134862 });
    assert.strictEqual(Info.progressOf({ elapsed: '14', total: '134', hasProgress: 'false' }), null);
    assert.strictEqual(Info.progressOf({ elapsed: 'gleich', total: '134' }), null);
    assert.strictEqual(Info.cpPlayingOf('PLAYER_STATE_PLAY'), true); assert.strictEqual(Info.cpPlayingOf('PLAYER_STATE_PAUSE'), false);
    assert.strictEqual(Info.cpPlayingOf({ playerState: 'PLAYER_STATE_STOPPED' }), false); assert.strictEqual(Info.cpPlayingOf('SONSTWAS'), null);
    // Ablauf wie im Auto
    const h = {}, clk = { t: 2e6 };
    const signals = { watch: (iface, i, hs) => { h[iface] = hs; return Promise.resolve({ available: true }); } };
    const info = new Info.Info({ log: { info() {}, warn() {} }, signals, clock: () => clk.t });
    info.cover.file = () => {};
    info.start();
    const tm = () => { const m = info.data().media; return [m.title, m.artist]; };
    // BMW zuerst, CarPlay noch still: der Interpret allein (oben in der Karte), nicht das Album
    h[Info.IF.hmi].playerMetadata(HMI);
    assert.deepStrictEqual(tm(), ['Die Band', '']);
    // CarPlay mit Titel: Titel und Interpret
    clk.t += 200; h[Info.IF.cp].currentItemMetadata(CPM('Erster Titel'));
    assert.deepStrictEqual(tm(), ['Erster Titel', 'Die Band']);
    // BMW meldet wieder nur Interpret und Album (auch nach einer Pause): der Titel von CarPlay bleibt
    h[Info.IF.cp].playerState('PLAYER_STATE_PLAY'); assert.strictEqual(info.data().media.playing, true);
    clk.t += 1000; h[Info.IF.hmi].playerMetadata(HMI); assert.deepStrictEqual(tm(), ['Erster Titel', 'Die Band'], 'BMW ohne Titel ersetzt CarPlay');
    clk.t += Info.CP_HOLD_MS * 2; h[Info.IF.hmi].playerMetadata(Object.assign({}, HMI, { secondLineText: 'Anderes Album' }));
    assert.deepStrictEqual(tm(), ['Erster Titel', 'Die Band'], 'während CarPlay spielt, gilt BMW ohne Titel');
    h[Info.IF.cp].playerState('PLAYER_STATE_PAUSE'); assert.strictEqual(info.data().media.playing, false, 'Pause als Wiedergabe');
    // nächster Titel; die Spielzeit als Text
    h[Info.IF.cp].playerState('PLAYER_STATE_PLAY'); h[Info.IF.cp].currentItemMetadata(CPM('Zweiter Titel'));
    h[Info.IF.hmi].trackProgress({ elapsed: '14', total: '134', hasProgress: true });
    assert.deepStrictEqual(tm(), ['Zweiter Titel', 'Die Band']); assert.strictEqual(info.data().media.total, 134000);
    // lange kein CarPlay mehr und es spielt nicht: BMW ohne Titel zeigt den Interpreten
    h[Info.IF.cp].playerState('PLAYER_STATE_STOPPED'); clk.t += Info.CP_HOLD_MS + 1000;
    h[Info.IF.hmi].playerMetadata({ firstLineText: 'Andere Band', firstLineType: 'ARTIST', secondLineText: 'Album', secondLineType: 'ALBUM' });
    assert.deepStrictEqual(tm(), ['Andere Band', '']);
    info.cover.stop();
});
check('Unterlage der Karte (seit 1.7.5) und BMWs Kartenplatz (seit 1.7.6): schwarz, nur solange die Karte bei uns liegt und einmal lief', () => {
    const clk = { t: 7e6 }, { k, run, logs } = kombiWith({ map: 'full' }, clk);
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(Object.assign({ hostLayers: true }, HELLO));
    const backs = cr.msgs.filter((m) => m.op === 'effect' && m.o.exclusive);
    assert.strictEqual(backs.length, 1, 'keine oder mehrere Unterlagen');
    const b = backs[0], M = Gm.MAP_RECT;
    assert.deepStrictEqual([b.o.x, b.o.y, b.o.w, b.o.h], [M.x, M.y, M.w, M.h], 'nicht über dem Kartenrechteck');
    assert.strictEqual(b.o.target, Cl.TARGET);
    cr.msgs.filter((m) => (m.op === 'effect' || m.op === 'image') && m.ref !== b.ref).forEach((m) => assert((m.o.z || 0) > b.o.z, 'Unterlage nicht ganz unten (z ' + b.o.z + ' gegen ' + m.o.z + ')'));
    zonesNow().filter((z) => z.name !== 'Mitte').forEach((z) => assert(!overlap(b.o, z), 'Unterlage über ' + z.name));
    assert(/gl_FragColor = vec4\(0\.0, ?0\.0, ?0\.0, ?texture2D\(u_mask/.test(b.o.fs), 'nicht schwarz mit Maske: ' + b.o.fs);
    assert(cr.msgs.some((m) => m.op === 'bind' && m.ref === b.ref && m.s === 'u_mask'), 'Maske nicht gebunden');
    const vis = () => !!cr.layers.get(b.ref).o.visible;
    // BMWs Kartenplatz: schwarze 4x4-Bildebene auf "map", über das ganze Ziel, über allem dort, nimmt sich den Platz
    const slots = cr.msgs.filter((m) => m.op === 'image' && m.o.target === 'map');
    assert.strictEqual(slots.length, 1, 'kein (oder mehr als ein) Halter für BMWs Kartenplatz');
    const sl = slots[0], slot = () => !!cr.layers.get(sl.ref).o.visible;
    assert.deepStrictEqual([sl.o.x, sl.o.y, sl.o.w, sl.o.h, sl.o.klass, sl.o.contend], [0, 0, 1088, 480, 'overlay', true], JSON.stringify(sl.o));
    const spx = cr.layers.get(sl.ref).px;
    assert(spx && spx.length === 64 && [0, 1, 2].every((c) => spx[c] === 0) && spx[3] === 255 && spx[63] === 255, 'nicht schwarz und deckend');
    // angefordert, aber noch kein Bild (z. B. ohne Waze on Cluster): beides nicht da, BMWs Mitte bleibt wie sie war
    assert.strictEqual(vis(), false, 'Unterlage, bevor die Karte einmal lief'); assert.strictEqual(slot(), false, 'Kartenplatz gehalten, bevor die Karte lief');
    cr.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(vis(), true, 'Karte läuft, Unterlage nicht da'); assert.strictEqual(slot(), true, 'Karte läuft, Kartenplatz nicht gehalten');
    // kurz ohne Bild: beides bleibt (sonst käme BMWs Navigation zurück)
    cr.emit('hosting', 'map', { state: 'waiting', reason: 'no picture' });
    assert.strictEqual(vis(), true); assert.strictEqual(slot(), true, 'Kartenplatz ohne Bild frei');
    // lange ohne Bild (seit 1.7.7: Handy getrennt, Waze zu): nach 20 s beides frei, BMWs Mitte wieder zu sehen; mit dem
    // nächsten Bild zurück. Zwischendurch ein Bild: die Frist beginnt neu
    run(15000); cr.emit('hosting', 'map', { state: 'live' }); cr.emit('hosting', 'map', { state: 'waiting', reason: 'no picture' });
    run(15000); assert.strictEqual(vis(), true, 'Unterlage zu früh weg'); assert.strictEqual(slot(), true, 'Kartenplatz zu früh frei');
    run(6000); assert.strictEqual(vis(), false, 'Unterlage nach 20 s ohne Bild'); assert.strictEqual(slot(), false, 'Kartenplatz nach 20 s ohne Bild');
    assert(logs.some((l) => /20 s ohne Bild/.test(l)), 'nicht im Log');
    cr.emit('hosting', 'map', { state: 'live' }); assert.strictEqual(vis(), true, 'Unterlage mit dem nächsten Bild'); assert.strictEqual(slot(), true);
    // Check-Control: Karte weg, Unterlage und Kartenplatz auch (die Mitte ist dann frei für BMWs Meldung); der Platz geht
    // vor der Karte frei (sonst läge Schwarz über ihr, wenn sie zurückkommt)
    cr.msgs.length = 0;
    k.pauseMap(); assert.strictEqual(vis(), false, 'Unterlage in der Pause'); assert.strictEqual(slot(), false, 'Kartenplatz in der Pause');
    const iSet = cr.msgs.findIndex((m) => m.op === 'set' && m.ref === sl.ref && m.o.visible === false), iUn = cr.msgs.findIndex((m) => m.op === 'unhost');
    assert(iSet >= 0 && iUn > iSet, 'Kartenplatz nicht vor der Karte frei: ' + iSet + ' / ' + iUn);
    run(40000); assert.strictEqual(vis(), false, 'Unterlage vor dem ersten Bild nach der Pause');
    cr.emit('hosting', 'map', { state: 'live' }); assert.strictEqual(vis(), true, 'Unterlage nach der Pause nicht zurück'); assert.strictEqual(slot(), true);
    // BMWs Anzeige: weg; wieder M-Anzeige: da
    k.show(false); assert.strictEqual(vis(), false, 'Unterlage in BMWs Anzeige'); assert.strictEqual(slot(), false, 'Kartenplatz in BMWs Anzeige');
    k.show(true); cr.emit('hosting', 'map', { state: 'live' }); assert.strictEqual(vis(), true); assert.strictEqual(slot(), true);
    // BMWs Kartenplatz im Log (für den QR-Log)
    cr.emit('target', 'map', 'shown', 'us', '', false);
    // neu angelegt: der Halter geht weg, bevor die Karte freigegeben wird
    cr.msgs.length = 0; k._dropAll();
    const iDrop = cr.msgs.findIndex((m) => m.op === 'drop' && m.ref === sl.ref), iUn2 = cr.msgs.findIndex((m) => m.op === 'unhost');
    assert(iDrop >= 0 && iUn2 > iDrop, 'Halter nicht vor der Karte weg');
    // Einstellung "Durchsichtig": keine Unterlage
    const k2 = kombiWith({ map: 'full', mapBack: 'off' }, { t: 1 }).k; k2.show(true); const c2 = ClientMod.ClusterRender.last;
    c2.hello(Object.assign({ hostLayers: true }, HELLO));
    assert.strictEqual(c2.msgs.filter((m) => m.op === 'effect' && m.o.exclusive).length, 0, 'Unterlage trotz "Durchsichtig"');
    assert.strictEqual(c2.msgs.filter((m) => m.op === 'image' && m.o.target === 'map').length, 0, 'Kartenplatz trotz "Durchsichtig"');
    // ohne Ziel "map" im Renderer: kein Halter
    const k5 = kombiWith({ map: 'full' }, { t: 1 }).k; k5.show(true); const c5 = ClientMod.ClusterRender.last;
    c5.hello({ hostLayers: true, targets: 'panel:1920x720', cuts: true, texts: true });
    assert.strictEqual(c5.msgs.filter((m) => m.op === 'image' && m.o.target === 'map').length, 0, 'Halter ohne Ziel "map"');
    // ohne Karte keine; "Karte überall" in BMWs Anzeige: gehostet, Unterlage aber nicht zu sehen
    const k3 = kombiWith({ map: 'off' }, { t: 1 }).k; k3.show(true); const c3 = ClientMod.ClusterRender.last;
    c3.hello(Object.assign({ hostLayers: true }, HELLO));
    assert.strictEqual(c3.msgs.filter((m) => m.op === 'effect' && m.o.exclusive).length, 0, 'Unterlage ohne Karte');
    const k4 = kombiWith({ map: 'always' }, { t: 1 }).k; k4.prepare(); const c4 = ClientMod.ClusterRender.last;
    c4.hello(Object.assign({ hostLayers: true, hostMaskAsset: true }, HELLO)); k4.mapAlone(true);
    const b4 = c4.msgs.filter((m) => m.op === 'effect' && m.o.exclusive)[0];
    assert(b4 && c4.msgs.filter((m) => m.op === 'host').length === 1, 'Karte überall ohne Unterlage oder ohne Karte');
    c4.emit('hosting', 'map', { state: 'live' });
    assert.strictEqual(!!c4.layers.get(b4.ref).o.visible, false, 'Unterlage in BMWs Anzeige');
    // dort hält die App BMWs Kartenplatz aber auch (die Karte liegt bei uns)
    const s4 = c4.msgs.filter((m) => m.op === 'image' && m.o.target === 'map')[0];
    assert(s4 && c4.layers.get(s4.ref).o.visible === true, 'Kartenplatz bei "Karte überall" in BMWs Anzeige frei');
});
check('Kartenfenster (seit 1.7.6, unten größer seit 1.7.7): oben und unten gerade, außen Ovale, rund, Ziffern frei; Unterlage deckt, wo die Karte ist', () => {
    const o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true }, M = Gm.MAP_RECT, k = Art.MASK.scale, W = Gm.WIN;
    const win = Gm.mapWindow(o);
    // Ober- und Unterkante an der Stelle x: Schnitte des Fensters mit der Senkrechten
    const cuts = (x) => { const ys = []; for (let i = 0, j = win.length - 1; i < win.length; j = i++) { const a = win[i], b = win[j]; if ((a[0] > x) !== (b[0] > x)) ys.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return ys.sort((p, q) => p - q); };
    const edgeY = (x) => { const ys = cuts(x); return ys.length ? ys[ys.length - 1] : -1; };
    // wie in der Skizze aus dem Auto (Ovale um x 544 / 1376, y 356, 304 x 208), oben 3 % kleiner (y 154); unten seit 1.7.7
    // tiefer (y 563) und voller (Superellipse, Exponent nLow)
    assert.deepStrictEqual([W.cx, W.cy, W.a, W.b, W.bLow, W.nLow], [544, 356, 295, 202, 207, 2.35]);
    const yT = W.cy - W.b, yB = W.cy + W.bLow;
    for (let x = W.cx; x <= 1920 - W.cx; x += 16) { const ys = cuts(x); assert(ys.length === 2 && Math.abs(ys[0] - yT) < 0.01 && Math.abs(ys[1] - yB) < 0.01, 'nicht gerade bei x ' + x + ': ' + ys); }
    win.forEach((p) => {
        const c = p[0] < 960 ? W.cx : 1920 - W.cx, u = Math.abs(p[0] - c) / W.a;
        const e = p[1] <= W.cy ? Math.pow(u, 2) + Math.pow((W.cy - p[1]) / W.b, 2) : Math.pow(u, W.nLow) + Math.pow((p[1] - W.cy) / W.bLow, W.nLow);
        assert(Math.abs(p[0] - 960) <= 960 - W.cx + 1e-6 ? Math.abs(p[1] - yT) < 0.01 || Math.abs(p[1] - yB) < 0.01 : Math.abs(e - 1) < 1e-6, 'nicht auf dem Oval: ' + p);
    });
    // unten größer als 1.7.6 (Ellipse 295 x 202): tiefer und näher an "60" und "30"
    const old = (x) => W.cy + W.b * Math.sqrt(1 - Math.pow((W.cx - x) / W.a, 2));
    [300, 365, 430].forEach((x) => assert(edgeY(x) > old(x) + 4 && Math.abs(edgeY(x) - edgeY(1920 - x)) < 0.5, 'unten nicht größer bei x ' + x + ': ' + edgeY(x).toFixed(1) + ' statt ' + old(x).toFixed(1)));
    for (let d = 0; d <= 700; d += 20) assert(Math.abs(edgeY(960 - d) - edgeY(960 + d)) < 0.5, 'nicht gleich links und rechts bei ' + d);
    // keine Ziffer im Fenster: jede Ziffer aller Skalen (5 bis 8) mit ihrem ganzen Rechteck außerhalb, mindestens 2,5 px
    // vom Rand; ebenso "km/h", "1/min x1000" und BMWs Verkehrszeichen (unten gleich hinter km/h, x 480-600, gespiegelt)
    const inWin = (q) => { let c = false; for (let i = 0, j = win.length - 1; i < win.length; j = i++) { const a = win[i], b = win[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const distWin = (q) => { let m = Infinity; for (let i = 0; i < win.length; i++) { const a = win[i], b = win[(i + 1) % win.length], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1, tt = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / l2)); m = Math.min(m, Math.hypot(q[0] - a[0] - vx * tt, q[1] - a[1] - vy * tt)); } return m; };
    const free = (name, x0, y0, x1, y1, gap) => {
        for (let X = x0; X <= x1; X += 1) for (let Y = y0; Y <= y1; Y += 1) {
            assert(!inWin([X, Y]), name + ' im Kartenfenster bei ' + [Math.round(X), Math.round(Y)]);
            if (X - x0 < 1 || x1 - X < 1 || Y - y0 < 1 || y1 - Y < 1) assert(distWin([X, Y]) >= gap, name + ' zu nah am Kartenfenster (' + distWin([X, Y]).toFixed(1) + ' px) bei ' + [Math.round(X), Math.round(Y)]);
        }
    };
    ['L', 'R'].forEach((sd) => [5, 6, 7, 8].forEach((mk) => Gm.labels(sd === 'R' ? 'rpm' : 'speed', mk).forEach((l) => {
        const t = Gm.place(sd, o), LH = sd === 'R' ? Gm.LABELS.rpm.h : Gm.LABELS.speed.h, w = MF.width(l.label, LH, sd === 'R' ? MF.STYLES.rpm : MF.STYLES.scale);
        free(sd + ' Ziffer ' + l.label + ' (Skala ' + mk + ')', (l.c[0] - w / 2) * t.s + t.tx, (l.c[1] - LH / 2) * t.s + t.ty, (l.c[0] + w / 2) * t.s + t.tx, (l.c[1] + LH / 2) * t.s + t.ty, 2.5);
    })));
    const uL = Gm.POS.unitL, uR = Gm.POS.unitR, tL = Gm.place('L', o), tR = Gm.place('R', o);
    free('km/h', (uL.x - 1.1 * uL.size) * tL.s + tL.tx, (uL.base - 0.75 * uL.size) * tL.s + tL.ty, (uL.x + 1.1 * uL.size) * tL.s + tL.tx, uL.base * tL.s + tL.ty, 3);
    free('1/min x1000', (uR.right - 2.9 * uR.size) * tR.s + tR.tx, (uR.base[0] - 0.75 * uR.size) * tR.s + tR.ty, uR.right * tR.s + tR.tx, uR.base[1] * tR.s + tR.ty, 3);
    [[480, 600], [1320, 1440]].forEach((r) => free('Verkehrszeichen', r[0], 572, r[1], 610, 6));
    // mit der Einpassung verschoben und skaliert, weiter gleich links und rechts
    const w2 = Gm.mapWindow({ fit: { scale: 122, x: 10, y: -8 } }), top2 = Math.min.apply(null, w2.map((p) => p[1])), left2 = Math.min.apply(null, w2.map((p) => p[0])), right2 = Math.max.apply(null, w2.map((p) => p[0]));
    assert(Math.abs(left2 + right2 - 1920) < 1e-6 && left2 < W.cx - W.a - 10 && top2 < 148 - 8, 'Einpassung nicht übernommen: ' + [left2, right2, top2]);
    // Ecken rund: nirgends ein Knick über 15°
    win.forEach((b, i) => {
        const a = win[(i + win.length - 1) % win.length], c = win[(i + 1) % win.length];
        let d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]));
        if (d > Math.PI) d = 2 * Math.PI - d;
        assert(d < 15 * Math.PI / 180, 'Knick ' + (d * 180 / Math.PI).toFixed(1) + '° bei ' + b.map(Math.round));
    });
    // Unterlage: so groß wie die Maske der Karte, innen deckend, weit außen nichts, nie weniger als die Karte
    const mm = F.mapMask(o), bk = F.backMask(o), mid = edgeY(960);
    assert.deepStrictEqual([bk.w, bk.h, bk.scale], [mm.w, mm.h, mm.scale]);
    const at = (sx, sy) => bk.pixels[Math.floor((sy - M.y) / k) * bk.w + Math.floor((sx - M.x) / k)];
    assert.strictEqual(at(960, 300), 255); assert.strictEqual(at(960, mid - 6), 255);
    assert.strictEqual(at(M.x + 3, M.y + M.h - 3), 0); assert.strictEqual(at(960, mid + Art.BACK.soft + 2 * k + 1), 0);
    let under = 0; for (let i = 0; i < mm.pixels.length; i++) if (bk.pixels[i] < mm.pixels[i]) under++;
    assert.strictEqual(under, 0, under + ' Pixel: Karte ohne Unterlage');
    // Seitenfläche unter dem Fenster deckend (dort keine Karte; sonst sähe man BMWs Nadel in Ruhe); 254: schwarz
    ['L', 'R'].forEach((sd) => {
        const R = Gm.screenRect(sd, o).scr, v = F.veil(sd, o), av = (sx, sy) => v.pixels[(Math.round(sy) - R.y) * v.w + (Math.round(sx) - R.x)];
        let n = 0;
        for (let x = R.x + 1; x < R.x + R.w - 1; x += 5) {
            const ey = edgeY(x); if (ey < 0) continue;
            for (let y = Math.ceil(ey + 2 * k + 2); y < Math.min(M.y + M.h, R.y + R.h); y += 3) { n++; assert(av(x, y) >= 254, sd + ': unter dem Fenster durchsichtig (' + x + ', ' + y + ')'); }
        }
        assert(n > 500, sd + ': zu wenig geprüft (' + n + ')');
    });
});
check('Zeiger bei 0 senkrecht, Trend der Zeiger (seit 1.7.5): am Ziel so schnell wie zuletzt, vorher nie darüber, Auslauf zurück aufs Ziel', () => {
    const Mo = require(path.join(APP, 'motion'));
    const g = new Mo.Glide(0);
    g.go(0, 10, 100, 40, 0.05);
    assert(Math.abs(g.vel(99.999) - 0.05) < 1e-3, 'am Ziel nicht mit dem Trend: ' + g.vel(99.999));
    let last = 0;
    for (let t = 0; t <= 100; t++) { const p = g.pos(t); assert(p >= last - 1e-9 && p <= 10 + 1e-9, 'vor dem Ende über das Ziel oder zurück bei ' + t + ': ' + p); last = p; }
    assert.strictEqual(g.until, 100 + 8 * Mo.TAIL * 100);
    let peak = 0; for (let t = 100; t <= g.until; t++) peak = Math.max(peak, g.pos(t) - 10);
    assert(peak > 0 && peak <= Mo.TAIL / Math.E * 10 * Mo.TREND_MAX + 1e-9, 'Auslauf: ' + peak);
    assert(Math.abs(g.pos(g.until) - 10) < 0.01, 'nach dem Auslauf nicht am Ziel: ' + g.pos(g.until));
    // neues Ziel mitten drin: Stelle und Geschwindigkeit stetig
    const p = g.pos(50), v = g.vel(50); g.go(50, 12, 100, 40, 0.02);
    assert(Math.abs(g.pos(50) - p) < 1e-9 && Math.abs(g.vel(50) - v) < 1e-9, 'Sprung oder Knick beim neuen Ziel');
    // Trend begrenzt; gegen die Bewegung oder ohne Trend: am Ziel ruhig, ohne Auslauf (wie bis 1.7.4)
    const g2 = new Mo.Glide(0); g2.go(0, 10, 100, 40, 5); assert(Math.abs(g2.vel(99.999) - Mo.TREND_MAX * 0.1) < 1e-3);
    const g3 = new Mo.Glide(0); g3.go(0, 10, 100, 40, -0.05); assert(Math.abs(g3.vel(99.999)) < 1e-3); assert.strictEqual(g3.until, 100); assert.strictEqual(g3.pos(150), 10);
    const g4 = new Mo.Glide(0); g4.go(0, 10, 100, 40); assert.strictEqual(g4.until, 100);
    // bei 0 (seit 1.7.6) steil nach oben, leicht zur Skala hin wie im Auto eingezeichnet: links -66°, rechts gespiegelt
    // -114°; ab dort gleitet er ohne Sprung zum ersten großen Strich
    const o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true };
    const u0 = Sh.uniformsFor({ speed: 0, rpm: 0 }, o);
    assert(Math.abs(u0.L.u_nd[2] + 66) < 1e-6, 'links bei 0: ' + JSON.stringify(u0.L.u_nd));
    assert(Math.abs(u0.R.u_nd[2] + 114) < 1e-6, 'rechts bei 0 nicht gespiegelt: ' + JSON.stringify(u0.R.u_nd));
    ['L', 'R'].forEach((sd) => {
        let last = Sh.needle(sd, 0, 6).u_nd[2];
        for (let f = 0.005; f <= 0.08; f += 0.005) { const d = Sh.needle(sd, f, 6).u_nd[2]; assert(Math.abs(d - last) < 3, sd + ': Sprung bei ' + f.toFixed(3)); last = d; }
    });
});
check('Kern: Karte überall nur bei weichem Grund (Fahrmodus/Einstellung), nie bei Check-Control, Auto aus, ohne Daten', () => {
    const realNow = Date.now;
    let now = 6e12;
    Date.now = () => now;
    const handlers = {}, listeners = [];
    const vals = { mode: 'sportInd', engine: 'petrol', ccHold: 30, map: 'always', widgets: 'map', fitScale: 116, demo: 'off' };
    const host = {
        log: { info() {}, warn() {}, error() {}, debug() {} },
        settings: { get: (k) => vals[k], set: (k, v) => { vals[k] = v; listeners.forEach((f) => f(k, v)); }, onChange: (f) => listeners.push(f) },
        spec: { config: {} }, dataDir: path.join(TMP, 'nicht-da'),
        signals: { watch: (iface, inst, h) => { handlers[iface] = Object.assign(handlers[iface] || {}, h); return Promise.resolve({ available: true }); } },
    };
    try {
        const core = Main.makeCore(host);
        const alone = () => { core.decide(); return core.state.alone; };
        assert.strictEqual(alone(), false, 'ohne Daten allein');
        const CDS = handlers['de.bmw.infotainment.vehicle.CDS'], V2 = handlers['de.bmw.infotainment.vehicle.Vehicle2'];
        const rpm = (r) => CDS.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: r * 4 });
        rpm(850); V2.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 });
        // Fahrmodus noch nicht gemeldet (weicher Grund): M-Anzeige nicht, Karte in BMWs Anzeige schon
        assert.strictEqual(core.state.show, false); assert.strictEqual(alone(), true, 'Karte überall: nicht in BMWs Anzeige (' + core.state.why + ')');
        assert.strictEqual(core.kombi.alone, true);
        // Öl und Wasser für die Zusatzanzeigen; den Gang zeigt BMW (kein Abo dafür)
        CDS.statusEngineTemperature({ temperatureEngineDrive: 136, temperatureEngineOilDrive: 140 });
        const xx = core.extra(); assert.strictEqual(xx.oil, 92); assert.strictEqual(xx.coolant, 88);
        assert(!handlers['de.bmw.infrastructure.VehicleInformation'], 'Gang abonniert');
        // Auto aus: nicht
        handlers['de.bmw.infrastructure.VehicleCondition'].VehicleCondition({ statusConditionVehicle: 'PARKEN_BN_IO' });
        assert.strictEqual(alone(), false, 'Auto aus, Karte bleibt');
        handlers['de.bmw.infrastructure.VehicleCondition'].VehicleCondition({ statusConditionVehicle: 'FAHREN' });
        assert.strictEqual(alone(), true);
        // Check-Control-Pause (30 s eingestellt): nicht
        handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'].basicList({ list: [{ ccmId: 5, activeState: 'AKTIV' }] });
        assert.strictEqual(alone(), false, 'bei Check-Control-Pause Karte in BMWs Anzeige');
        now += 31000; rpm(860); assert.strictEqual(alone(), true);
        // Einstellung "nur M-Anzeige" oder "aus": nie allein
        host.settings.set('map', 'full'); assert.strictEqual(alone(), false);
        host.settings.set('map', 'off'); assert.strictEqual(alone(), false);
        // M-Anzeige zu sehen: nicht "allein" (die Karte liegt dann in der M-Anzeige)
        host.settings.set('map', 'always'); host.settings.set('mode', 'on'); now += 100; rpm(870);
        assert.strictEqual(alone(), false, 'mit M-Anzeige "allein"'); assert.strictEqual(core.state.show, true, core.state.why);
        // Zusatzanzeigen aus: keine Signale dafür
        const h2 = {};
        Main.makeCore(Object.assign({}, host, { settings: { get: (k) => (k === 'widgets' ? 'off' : vals[k]), set() {}, onChange() {} }, signals: { watch: (iface, inst, h) => { h2[iface] = h; return Promise.resolve({ available: true }); } } }));
        assert(!h2['de.bmw.infotainment.KombiIF'] && !h2[Info.IF.hmi] && !h2[Info.IF.tpms], 'Zusatzanzeigen aus, trotzdem abonniert');
    } finally { Date.now = realNow; }
});
check('Warmlauf wie BMW M (seit 1.9.0): bei kaltem Öl gelb/roter Bereich und Schaltanzeige früher, Stufen von 250, nur neue Pixel', () => {
    const W = require(path.join(APP, 'warm')), S = require(path.join(APP, 'shift'));
    // Grenze: Diesel 5000 -> kalt 3750, Benziner 7000 -> 5250; bis 30 °C ganz unten, ab "Öl gilt als kalt unter" ganz oben
    assert.strictEqual(W.coldest(5), 3.75); assert.strictEqual(W.coldest(7), 5.25); assert.strictEqual(W.coldest(8), 6);
    [[5, 10, 3.75], [5, 30, 3.75], [5, 75, 5], [5, 110, 5], [7, 0, 5.25], [7, 75, 7]].forEach((c) => assert.strictEqual(W.limit(c[0], c[1], 75), c[2], JSON.stringify(c)));
    // dazwischen in Vierteln, nie fallend; höheres coldOil: später warm; ohne Öltemperatur die volle Grenze
    let prev = 0;
    for (let t = -10; t <= 100; t += 0.5) {
        const l = W.limit(5, t, 75);
        assert(l * 4 === Math.round(l * 4) && l >= prev && l >= 3.75 && l <= 5, t + ' °C: ' + l);
        prev = l;
    }
    assert(W.limit(5, 70, 90) < W.limit(5, 70, 75), 'coldOil ohne Wirkung');
    assert.strictEqual(W.limit(5, null, 75), 5); assert.strictEqual(W.limit(5, NaN, 75), 5); assert.strictEqual(W.limit(5, 40, undefined), W.limit(5, 40, 75));
    // Hysterese: an einer Stufe (34,5 °C) kein Hin und Her, erst 1,5 °C Änderung zählt
    const w = new W.Warm(), o = { coldOil: 75 };
    assert.strictEqual(w.at(34.4, 5, o), 3.75); assert.strictEqual(w.at(34.6, 5, o), 3.75); assert.strictEqual(w.at(36, 5, o), 4);
    assert.strictEqual(w.at(34.6, 5, o), 4); assert.strictEqual(w.at(33, 5, o), 3.75);
    assert.strictEqual(w.at(20, 5, { warm: 'off' }), 5); assert.strictEqual(w.at(null, 5, o), 5);
    // Bild des Bereichs: immer so groß wie kalt, kalt mehr farbige Pixel; nie in einer freien Zone
    [[6, 5], [8, 7], [5, 4], [7, 6]].forEach((c) => {
        const oo = { rpmMax: c[0], redline: c[1], fit: { scale: 116, x: 0, y: 0 } }, hot = F.rpmZone(oo), cold = F.rpmZone(oo, W.coldest(c[1]));
        assert.deepStrictEqual(hot.box, cold.box, c + ': anderes Rechteck');
        const n = (z) => { let k = 0; for (let i = 3; i < z.pixels.length; i += 4) if (z.pixels[i] > 200) k++; return k; };
        assert(n(cold) > n(hot) * 1.4, c + ': kalt kaum mehr Farbe (' + n(cold) + ' / ' + n(hot) + ')');
        zonesNow().forEach((z) => assert(!overlap(z, cold.box), c + ': Bereich in Zone ' + z.name));
    });
    // Kombi: Diesel, Öl 20 °C -> Bild kalt beim Anlegen, Schaltanzeige ab 2250; warm geworden: neue Pixel, ab 3500
    let oil = 20;
    const clk = { t: 8e6 }, { k, logs } = kombiWith({ rpmMax: 6, redline: 5, shift: 'flash', coldOil: 75 }, clk, { oil: () => oil });
    k.show(true);
    const cr = ClientMod.ClusterRender.last;
    cr.hello(HELLO);
    const zone = k.refs.img.zone, zpx = () => cr.msgs.filter((m) => m.op === 'pixels' && m.ref === zone).length;
    const opaque = () => { const p = cr.layers.get(zone).px; let c = 0; for (let i = 3; i < p.length; i += 4) if (p[i] > 200) c++; return c; };
    const coldPx = opaque(), n0 = zpx(), lit = () => { const u = cr.msgs.filter((m) => m.op === 'uniform' && m.ref === k.refs.fx.S && m.name === 'u_lit'); return u.length ? u[u.length - 1].v[0] : 0; };
    assert.strictEqual(k.shift.lim, 3.75, 'kalt: Grenze ' + k.shift.lim);
    k.update({ speed: 40, rpm: 2600 }, 'live');
    assert(lit() > 1, 'kalt bei 2600 keine Schaltanzeige: ' + lit());
    k.update({ speed: 40, rpm: 2600 }, 'slow');
    assert.strictEqual(zpx(), n0, 'ohne neue Stufe neue Pixel');
    oil = 90; k.update({ speed: 40, rpm: 2600 }, 'slow');
    assert.strictEqual(k.shift.lim, 5); assert.strictEqual(zpx(), n0 + 1, 'warm: keine neuen Pixel');
    assert(opaque() < coldPx, 'warm nicht weniger Farbe');
    assert(lit() === 0, 'warm bei 2600 noch Schaltanzeige: ' + lit());
    assert(logs.some((l) => /Warmlauf vorbei: rot ab 5000 U\/min \(Öl 90 °C\)/.test(l)), logs.filter((l) => /Warmlauf/.test(l)).join(' | '));
    // gleiches Rechteck, kein neues Anlegen
    assert.strictEqual(cr.msgs.filter((m) => m.op === 'image').length, 2, 'Bildebenen neu angelegt');
    // Einstellung aus: volle Grenze auch kalt
    oil = 20; const o0 = k.opts; k.opts = () => Object.assign(o0(), { warm: 'off' }); k.update({ speed: 40, rpm: 2600 }, 'slow');
    assert.strictEqual(k.shift.lim, 5, 'trotz Einstellung aus');
    // ohne Öltemperatur (kein Signal): wie bisher
    const clk2 = { t: 9e6 }, r2 = kombiWith({ rpmMax: 6, redline: 5 }, clk2);
    r2.k.show(true); ClientMod.ClusterRender.last.hello(HELLO);
    assert.strictEqual(r2.k.shift.lim, 5);
    // Einstellungen in app.json: warm (an/aus) und coldOil auch ohne Zusatzanzeigen
    const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), it = (key) => app.settings.filter((x) => x.key === key)[0];
    assert(it('warm') && it('warm').default === 'on' && it('warm').options.map((x) => x[0]).join() === 'on,off', 'Einstellung warm');
    assert(it('coldOil') && !it('coldOil').when && it('coldOil').default === 75, 'coldOil nur mit Zusatzanzeigen');
    assert.strictEqual(S.state(2250, 3.75, 'flash', 0).lit, 0); assert(S.state(2400, 3.75, 'flash', 0).lit > 0.5);
});
check('Schaltanzeige (seit 1.8.0): Felder je Drehzahl und Einstellung, Lage unter dem Emblem, freie Mitte darunter', () => {
    const S = require(path.join(APP, 'shift')), E = require(path.join(APP, 'emblem'));
    const off = { lit: 0, red: 0, on: 1 };
    // Diesel (rot ab 5000): das erste Feld ab 3500, das fünfte ab 4500, Schaltpunkt 4750
    assert.deepStrictEqual(S.state(3400, 5, 'flash', 0), off);
    assert.strictEqual(S.state(3500, 5, 'flash', 0).lit, 0);
    assert.strictEqual(S.state(3625, 5, 'flash', 0).lit, 0.5);
    assert.strictEqual(S.state(4000, 5, 'flash', 0).lit, 2);
    assert.strictEqual(S.state(4500, 5, 'flash', 0).lit, 4);
    assert.deepStrictEqual(S.state(4749, 5, 'flash', 0), { lit: 4.996, red: 0, on: 1 });
    assert.deepStrictEqual(S.state(4750, 5, 'flash', 0), { lit: S.N, red: 1, on: 1 });
    assert.strictEqual(S.state(4800, 5, 'flash', 125).on, S.DIM); assert.strictEqual(S.state(4800, 5, 'flash', 250).on, 1);
    assert.deepStrictEqual(S.state(4800, 5, 'glow', 125), { lit: S.N, red: 1, on: 1 });
    assert.deepStrictEqual(S.state(5200, 5, 'off', 0), off);
    assert.deepStrictEqual(S.state(0, 5, 'flash', 0), off); assert.deepStrictEqual(S.state(4800, 0, 'flash', 0), off);
    // Benziner (rot ab 7000): ab 5500, Schaltpunkt 6750
    assert.strictEqual(S.state(5500, 7, 'flash', 0).lit, 0); assert.strictEqual(S.state(6750, 7, 'flash', 0).red, 1);
    // Hysterese: einmal rot, erst HYST darunter wieder aus
    assert.strictEqual(S.state(4700, 5, 'flash', 0, true).red, 1); assert.strictEqual(S.state(4700, 5, 'flash', 0, false).red, 0);
    assert.strictEqual(S.state(4649, 5, 'flash', 0, true).red, 0);
    assert.strictEqual(S.blinking(4800, 5, 'flash'), true); assert.strictEqual(S.blinking(4700, 5, 'flash'), false);
    assert.strictEqual(S.blinking(4700, 5, 'flash', true), true); assert.strictEqual(S.blinking(4800, 5, 'glow'), false); assert.strictEqual(S.blinking(4800, 5, 'off'), false);
    // Einblenden je Feld
    assert.strictEqual(S.litOf(2, 0), 1); assert.strictEqual(S.litOf(2, 1), 1); assert.strictEqual(S.litOf(2, 2), 0);
    assert(Math.abs(S.litOf(2 + S.FADE / 2, 2) - 0.5) < 1e-9);
    // Farben: außen orange, zur Mitte rot (Grün nimmt nach innen ab), am Schaltpunkt rot
    for (let i = 1; i < S.N; i++) assert(S.COLORS[i][1] < S.COLORS[i - 1][1], 'Farbe ' + i);
    assert(S.COLORS[0][1] > 0.55 && S.RED[1] < 0.25);
    // Lage für jede Einpassung: mittig, je Seite N gespiegelt (i 0 außen), zwischen Emblem und Kartenfenster, frei von
    // allen Ziffern, nicht in einer freien Zone; die freie Mitte beginnt darunter (mit und ohne Emblem)
    const e = E.load();
    let iy1 = -1;
    for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) if (e.pixels[(y * e.w + x) * 4 + 3] > 40) iy1 = Math.max(iy1, y);
    const fits = [{}];
    [110, 116, 122].forEach((scale) => [-12, 0, 12].forEach((x) => [-12, 0, 12].forEach((y) => fits.push({ fit: { scale, x, y } }))));
    fits.forEach((o) => {
        const b = S.bar(o), l = S.layer(o), segs = S.segments(o), tag = JSON.stringify(o);
        assert.strictEqual(b.x + b.w / 2, Gm.W / 2, tag + ': nicht mittig');
        assert.strictEqual(segs.length, 2 * S.N);
        segs.filter((g) => g.side === 'L').forEach((g) => {
            const r = segs.filter((h) => h.side === 'R' && h.i === g.i)[0];
            assert.strictEqual(r.x, Gm.W - g.x - g.w, tag + ': nicht gespiegelt');
            if (g.i === 0) assert.strictEqual(g.x, b.x, 'Feld 0 nicht außen');
            assert(g.x + g.w <= Gm.W / 2 - S.BAR.mid / 2, 'Feld über die Mitte');
        });
        const eb = E.box(o);
        assert(l.y >= eb.y + iy1 + 1 + 8, tag + ': zu nah am Emblem (' + l.y + ' / ' + (eb.y + iy1 + 1) + ')');
        const top = Math.min.apply(null, Gm.mapWindow(o).filter((p) => p[0] > l.x && p[0] < l.x + l.w).map((p) => p[1]));
        assert(l.y + l.h <= top, tag + ': über dem Kartenfenster (' + (l.y + l.h) + ' / ' + top + ')');
        ['L', 'R'].forEach((sd) => [5, 6, 7, 8].forEach((mk) => Gm.labels(sd === 'R' ? 'rpm' : 'speed', mk).forEach((lb) => {
            const t = Gm.place(sd, o), LH = sd === 'R' ? Gm.LABELS.rpm.h : Gm.LABELS.speed.h, w = MF.width(lb.label, LH, sd === 'R' ? MF.STYLES.rpm : MF.STYLES.scale);
            const r = { x: (lb.c[0] - w / 2) * t.s + t.tx - 20, y: (lb.c[1] - LH / 2) * t.s + t.ty - 20, w: w * t.s + 40, h: LH * t.s + 40 };
            assert(!overlap(r, l), tag + ': zu nah an der Ziffer ' + lb.label + ' (' + sd + ')');
        })));
        [true, false].forEach((em) => {
            const zs = E.zones(Object.assign({ emblem: em }, o)), m = zs.filter((z) => z.name === 'Mitte')[0];
            zs.forEach((z) => assert(!overlap(z, l), tag + ': Schaltanzeige in Zone ' + z.name));
            assert(m.y === l.y + l.h + 4 && m.y + m.h === Gm.H && m.x === 840 && m.w === 240, tag + ': Mitte ' + JSON.stringify(m));
            assert.deepStrictEqual(zs.filter((z) => z.name !== 'Mitte'), Gm.freeZones().filter((z) => z.name !== 'Mitte'));
        });
    });
    // Vorschau: nur leuchtende Felder, am Schaltpunkt rot
    const fills = [], P = { fill: (pts, c) => fills.push(c) };
    S.draw(P, {}, S.state(3000, 5, 'flash', 0)); assert.strictEqual(fills.length, 0, 'unter dem Anfang gezeichnet');
    S.draw(P, {}, S.state(4000, 5, 'flash', 0)); assert.strictEqual(fills.length, 4, 'Felder: ' + fills.length);
    fills.length = 0; S.draw(P, {}, S.state(4800, 5, 'glow', 0));
    assert.strictEqual(fills.length, 2 * S.N); assert(fills.every((c) => c[0] === 255 && c[1] === Math.round(255 * S.RED[1])), 'nicht rot');
});

/* ---------- Kern: Sicherheitsregeln ---------- */
check('Kern: nur echte Daten, Check-Control, Modus, eingefrorene Drehzahl, Auto aus', () => {
    const realNow = Date.now;
    let now = 5e12;
    Date.now = () => now;
    const handlers = {};
    const settingsVals = { mode: 'on', engine: 'petrol', rpmMax: 8, redline: 7, ccHold: 30, background: 'clear', fitScale: 116, fitX: 0, fitY: 0, smooth: 'anim', emblem: 'on', demo: 'off' };
    const listeners = [];
    const host = {
        log: { info() {}, warn() {}, error() {}, debug() {} },
        settings: { get: (k) => settingsVals[k], set: (k, v) => { settingsVals[k] = v; listeners.forEach((f) => f(k, v)); }, onChange: (f) => listeners.push(f) },
        spec: { config: {} },
        dataDir: path.join(TMP, 'nicht-da'),
        signals: { watch: (iface, inst, h) => { handlers[iface] = Object.assign(handlers[iface] || {}, h); return Promise.resolve({ available: true }); } },
    };
    try {
        const core = Main.makeCore(host);
        const shown = () => { core.decide(); return core.state.show; };
        // noch keine Daten
        assert.strictEqual(shown(), false, 'ohne Daten gezeigt');
        const CDS = handlers['de.bmw.infotainment.vehicle.CDS'], V2 = handlers['de.bmw.infotainment.vehicle.Vehicle2'];
        const rpm = (r) => CDS.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: r * 4 });
        rpm(850); V2.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 });
        assert.strictEqual(shown(), true, 'mit Daten nicht gezeigt: ' + core.state.why);
        // Standard "Nie" (ccHold 0): die Meldung erscheint in der freien Mitte, die M-Anzeige bleibt
        host.settings.set('ccHold', 0);
        handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'].basicList({ list: [{ ccmId: 55, activeState: 'AKTIV' }] });
        assert.strictEqual(shown(), true, 'bei "Nie" trotzdem zurückgetreten: ' + core.state.why);
        host.settings.set('ccHold', 30);
        // eingestellt (30 s): neue Check-Control-Meldung -> zurücktreten, nach der Haltezeit wieder
        handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'].basicList({ list: [{ ccmId: 77, activeState: 'AKTIV' }] });
        assert.strictEqual(shown(), false, 'bei Check-Control gezeigt');
        assert(/Check-Control/.test(core.state.why));
        now += 29000; rpm(860); assert.strictEqual(shown(), false);
        now += 2000; rpm(870); assert.strictEqual(shown(), true, 'nach der Haltezeit nicht zurück');
        // dieselbe Meldung noch aktiv: kein neues Zurücktreten; eine weitere: schon
        handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'].basicList({ list: [{ ccmId: 77, activeState: 'AKTIV' }] });
        assert.strictEqual(shown(), true);
        handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'].basicList({ list: [{ ccmId: 77, activeState: 'AKTIV' }, { ccmId: 12, activeState: 0 }] });
        assert.strictEqual(shown(), false);
        now += 31000; rpm(880);
        assert.strictEqual(shown(), true);
        // eingefrorene Drehzahl bei laufendem Motor
        now += 3000;
        assert.strictEqual(shown(), false, 'eingefrorene Drehzahl gezeigt');
        rpm(900); assert.strictEqual(shown(), true);
        // Fahrmodi: aus, alle Sport-Modi, nur Sport Individual (Standard), eigene Auswahl, Anlernen, an/aus
        const FES0 = handlers['de.bmw.infotainment.drivingexcitement.FES'].statusFESVehicleDynamicSwitchHMI;
        // ein neuer Fahrmodus gilt erst nach 1,2 s (Drehzahl kommt weiter, sonst greift "eingefroren")
        const FES = (v) => { FES0(v); now += 1300; rpm(900); };
        host.settings.set('mode', 'off'); assert.strictEqual(shown(), false);
        host.settings.set('mode', 'sport'); assert.strictEqual(shown(), false);
        assert(/noch nicht gemeldet/.test(core.state.why), core.state.why);
        FES0({ actualValueModeDrivingExperience: 'SIGNAL_UNBEFUELLT' });
        assert(/noch nicht gemeldet/.test(core.state.why), 'Platzhalter als Fahrmodus genommen: ' + core.state.why);
        FES0({ actualValueModeDrivingExperience: 'SPORT_DYNAMIC' });
        assert.strictEqual(shown(), true, 'erster Fahrmodus (Sport) nicht sofort gezeigt');
        host.settings.set('mode', 'sportInd'); assert.strictEqual(shown(), false, 'Sport statt Sport Individual gezeigt');
        assert(/nur in Sport Individual \(jetzt Sport\)/.test(core.state.why), core.state.why);
        // Durchschalten: kurz Sport Individual, dann gleich weiter -> das Kombi bleibt ruhig
        FES0({ actualValueModeDrivingExperience: 'SPORT_INDIVIDUAL' }); now += 600; rpm(900);
        assert.strictEqual(shown(), false, 'vor Ablauf der Wartezeit gezeigt');
        FES0({ actualValueModeDrivingExperience: 'SPORT_DYNAMIC' }); now += 800; rpm(900);
        assert.strictEqual(shown(), false, 'beim Durchschalten gezeigt');
        FES({ actualValueModeDrivingExperience: 'SPORT_INDIVIDUAL' });
        assert.strictEqual(shown(), true, 'in Sport Individual nicht gezeigt');
        // weich: Wechsel des Fahrmodus blendet über, Check-Control sofort
        const calls = [], show0 = core.kombi.show.bind(core.kombi);
        core.kombi.show = (on, fade) => { calls.push([on, !!fade]); show0(on, fade); };
        FES({ actualValueModeDrivingExperience: 'COMFORT' }); shown();
        assert.deepStrictEqual(calls[calls.length - 1], [false, true], 'Fahrmodus nicht überblendet');
        FES({ actualValueModeDrivingExperience: 'SPORT_INDIVIDUAL' }); shown();
        assert.deepStrictEqual(calls[calls.length - 1], [true, true]);
        handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'].basicList({ list: [{ ccmId: 99, activeState: 'AKTIV' }] });
        assert.deepStrictEqual(calls[calls.length - 1], [false, false], 'Check-Control nicht sofort');
        core.kombi.show = show0;
        now += 31000; rpm(900); assert.strictEqual(shown(), true, 'nach Check-Control nicht zurück');
        FES({ actualValueModeDrivingExperience: 'COMFORT' }); assert.strictEqual(shown(), false);
        // als Zahl: erst unbekannt welcher Sport-Modus, nach dem Anlernen Sport Individual; nochmal vergisst
        FES({ actualValueModeDrivingExperience: 2 }); assert.strictEqual(shown(), false);
        assert(/Wert 2 als Sport Individual/.test(core.learn().text)); assert.strictEqual(shown(), true, 'angelernt, nicht gezeigt');
        FES({ actualValueModeDrivingExperience: 6 }); assert.strictEqual(shown(), false);
        FES({ actualValueModeDrivingExperience: 2 }); assert.strictEqual(shown(), true);
        assert(/vergessen/.test(core.learn().text)); assert.strictEqual(shown(), false);
        // eigene Auswahl über die Chips: Comfort dazu -> eigene Auswahl; wieder weg -> zurück zu "nur Sport Individual"
        FES({ actualValueModeDrivingExperience: 'COMFORT' });
        assert.strictEqual(core.chooseMode('comfort'), true); assert.strictEqual(host.settings.get('mode'), 'custom');
        assert.strictEqual(shown(), true, 'Comfort gewählt, nicht gezeigt');
        assert.strictEqual(core.chooseMode('comfort'), false); assert.strictEqual(host.settings.get('mode'), 'sportInd');
        core.chooseMode('sportInd'); assert.strictEqual(host.settings.get('mode'), 'off', 'nichts gewählt ist aus');
        ['sport', 'sportInd', 'sportPlus'].forEach((k) => core.chooseMode(k)); assert.strictEqual(host.settings.get('mode'), 'sport');
        // Startanimation beim Erscheinen: im Stand mit Zeigerausschlag, in Fahrt nur Logo, abschaltbar
        const kinds = [], show1 = core.kombi.show.bind(core.kombi);
        core.kombi.show = (on, fade, intro) => { if (intro) kinds.push(intro); show1(on, fade, intro); };
        // (nur nach einer Pause von INTRO_AGAIN_MS: beim Hin- und Herschalten der Fahrmodi nur Überblenden)
        let rpmNow = 900;
        const again = () => { host.settings.set('mode', 'off'); shown(); now += 61000; rpm(rpmNow); host.settings.set('mode', 'on'); shown(); };
        again();
        V2.statusCarSpeed2({ speedVehicleCentreOfGravity: 60 / 0.015625 }); rpmNow = 1500; rpm(1500);
        again();
        host.settings.set('mode', 'off'); shown(); host.settings.set('mode', 'on'); shown();
        host.settings.set('intro', 'off'); again();
        assert.deepStrictEqual(kinds, ['full', 'logo'], 'Startanimationen: ' + JSON.stringify(kinds));
        core.kombi.show = show1; host.settings.set('intro', 'full'); host.settings.set('mode', 'sport');
        V2.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); rpm(900);
        // Kombi an/aus merkt sich die Auswahl
        core.toggle(); assert.strictEqual(host.settings.get('mode'), 'off'); core.toggle(); assert.strictEqual(host.settings.get('mode'), 'sport');
        host.settings.set('mode', 'on'); assert.strictEqual(shown(), true, 'Immer: in Comfort nicht gezeigt');
        // Auto aus
        handlers['de.bmw.infrastructure.VehicleCondition'].VehicleCondition({ statusConditionVehicle: 'PARKEN_BN_IO' });
        assert.strictEqual(shown(), false, 'Auto aus, trotzdem gezeigt');
        handlers['de.bmw.infrastructure.VehicleCondition'].VehicleCondition({ statusConditionVehicle: 'FAHREN' });
        assert.strictEqual(shown(), true);
        // Demo nie im Kombi
        host.settings.set('demo', 'on');
        now += 100;
        assert.strictEqual(shown(), false, 'Demo-Daten im Kombi');
        host.settings.set('demo', 'off');
        // Zeiger: nur Tempo und Drehzahl, dazu (seit 1.9.0) das Drehmoment für die Leistungsbalken; Öl, Reichweite usw. nur
        // für die Zusatzanzeigen (extra), nie die Navigation
        const s = core.snapshot();
        assert.deepStrictEqual(Object.keys(s).sort(), ['demo', 'rpm', 'speed', 'torque']);
        assert(!handlers['de.bmw.infotainment.navigation.guiding.Guidance'], 'unnötige Signale abonniert');
        assert(handlers['de.bmw.infotainment.KombiIF'] && handlers['de.bmw.infotainment.KombiIF'].statusRangeTankStatus, 'Zusatzanzeigen (Standard an): KombiIF nicht abonniert');
        assert.deepStrictEqual(core.opts().fit, { scale: 116, x: 0, y: 0 });
    } finally { Date.now = realNow; }
});
check('Drehzahlskala je Auto: Motor erkannt, gemerkt, Einstellungen gehen vor', () => {
    const vals = { mode: 'on', engine: 'auto', rpmMax: 0, redline: 0, ccHold: 30, background: 'clear', fitScale: 116, fitX: 0, fitY: 0, smooth: 'anim', emblem: 'on', demo: 'off' };
    const mk = () => {
        const handlers = {}, listeners = [];
        const host = {
            log: { info() {}, warn() {}, error() {}, debug() {} },
            settings: { get: (k) => vals[k], set: (k, v) => { vals[k] = v; listeners.forEach((f) => f(k, v)); }, onChange: (f) => listeners.push(f) },
            spec: { config: {} }, dataDir: TMP,
            signals: { watch: (iface, inst, h) => { handlers[iface] = Object.assign(handlers[iface] || {}, h); return Promise.resolve({ available: true }); } },
        };
        return { core: Main.makeCore(host), handlers, host };
    };
    try { fs.unlinkSync(path.join(TMP, 'engine.json')); } catch (e) { /* noch keine */ }
    const a = mk(), sc = () => [a.core.opts().rpmMax, a.core.opts().redline];
    // noch nichts erkannt: wie ein Benziner
    assert.deepStrictEqual(sc(), [8, 7]);
    assert(/nicht erkannt/.test(a.core.engineInfo()));
    let rebuilt = 0;
    a.core.kombi.reconfigure = () => { rebuilt++; };
    const V2 = a.handlers['de.bmw.infotainment.vehicle.Vehicle2'];
    assert(V2 && V2.statusVehiclePartType && V2.statusCarSpeed2, 'Motorart nicht über dieselbe Vehicle2-Anmeldung abonniert');
    V2.statusVehiclePartType({ typeEngine: 'DIESEL_DIREKTEINSPRITZUNG' });
    assert.deepStrictEqual(sc(), [6, 5], 'Diesel: Skala bis 6, rot ab 5');
    assert(rebuilt >= 1, 'Kombi nach dem Erkennen nicht neu eingestellt');
    assert(/Diesel erkannt/.test(a.core.engineInfo()), a.core.engineInfo());
    // "kein Wert" ändert nichts; beim nächsten Start sofort Diesel (gemerkt)
    V2.statusVehiclePartType({ typeEngine: 0 });
    assert.deepStrictEqual(sc(), [6, 5]);
    const b = mk();
    assert.deepStrictEqual([b.core.opts().rpmMax, b.core.opts().redline], [6, 5], 'Motorart nicht gemerkt');
    // Benziner als Zahl
    b.handlers['de.bmw.infotainment.vehicle.Vehicle2'].statusVehiclePartType({ typeEngine: 4 });
    assert.deepStrictEqual([b.core.opts().rpmMax, b.core.opts().redline], [8, 7]);
    // Einstellungen gehen vor: Motor, Skala, Rot
    a.host.settings.set('engine', 'diesel'); assert.deepStrictEqual(sc(), [6, 5]);
    a.host.settings.set('rpmMax', 5); assert.deepStrictEqual(sc(), [5, 4.75], 'Rot muss unter dem Skalenende bleiben');
    a.host.settings.set('redline', 4); assert.deepStrictEqual(sc(), [5, 4]);
    a.host.settings.set('rpmMax', 0); a.host.settings.set('redline', 0); a.host.settings.set('engine', 'petrol');
    assert.deepStrictEqual(sc(), [8, 7]);
    a.host.settings.set('redline', 5.5); assert.deepStrictEqual(sc(), [7, 5.5], 'Auto-Skala folgt dem Rot');
    a.host.settings.set('redline', 7.5); assert.deepStrictEqual(sc(), [8, 7.5], 'Skala höchstens bis 8');
    assert(/Einstellung/.test(a.core.engineInfo()));
});
check('Hilfen: Sport-Modus', () => {
    assert.strictEqual(Main.sportOf('SPORT_PLUS'), true); assert.strictEqual(Main.sportOf(5), false); assert.strictEqual(Main.sportOf(''), null);
});
check('Fahrmodi: Namen und Zahlen erkannt, Auswahl, Anlernen gemerkt', () => {
    const M = require(path.join(APP, 'modes'));
    const cases = { SPORT_INDIVIDUAL: 'sportInd', 'Sport Individual': 'sportInd', SPORT_PLUS: 'sportPlus', 'SPORT+': 'sportPlus', SPORT: 'sport', ECO_PRO: 'eco',
        COMFORT: 'comfort', ADAPTIV: 'comfort', 2: 'sport', 15: 'sport', 8: 'eco', 5: 'comfort', 19: 'comfort', 0: null, 99: null, '': null, WAS: null };
    Object.keys(cases).forEach((k) => assert.strictEqual(M.modeOf(k), cases[k], 'modeOf(' + k + ')'));
    assert.strictEqual(M.modeOf(2, { 2: 'sportInd' }), 'sportInd');
    const S = (o) => ({ get: (k) => o[k] });
    assert.deepStrictEqual(M.wanted(S({})), { modes: ['sportInd'] }, 'Standard: nur Sport Individual');
    assert.deepStrictEqual(M.wanted(S({ mode: 'sport' })), { modes: ['sport', 'sportInd', 'sportPlus'] });
    assert.deepStrictEqual(M.wanted(S({ mode: 'custom', modeEco: true, modeSport: true })), { modes: ['eco', 'sport'] });
    assert.strictEqual(M.wantedText(M.wanted(S({ mode: 'custom', modeEco: true, modeSport: true }))), 'in Eco Pro und Sport');
    assert(M.wanted(S({ mode: 'on' })).all && M.wanted(S({ mode: 'off' })).none);
    // anlernen: in data/drivemodes.json gemerkt, beim nächsten Start da
    try { fs.unlinkSync(path.join(TMP, 'drivemodes.json')); } catch (e) { /* noch keine */ }
    const a = new M.DriveMode({ dataDir: TMP });
    assert.strictEqual(a.learn().ok, false, 'ohne Wert angelernt');
    a.set(3); assert.strictEqual(a.mode, 'sport');
    assert(a.learn().changed); assert.strictEqual(a.mode, 'sportInd');
    const b = new M.DriveMode({ dataDir: TMP }); b.set('3'); assert.strictEqual(b.mode, 'sportInd', 'Anlernen nicht gemerkt');
    const c = new M.DriveMode({}); c.set('SPORT_INDIVIDUAL'); assert(/schon am Namen/.test(c.learn().text));
    // G42: Namen aus den Logs, Platzhalter sind kein Wert
    assert.strictEqual(M.modeOf('SPORT_DYNAMIC'), 'sport'); assert.strictEqual(M.modeOf('COMFORT'), 'comfort');
    ['SIGNAL_UNBEFUELLT', 'SIGNAL_UNGUELTIG', '', '  '].forEach((v) => assert.strictEqual(M.modeOf(v), null, v));
    const g = new M.DriveMode({}); assert.strictEqual(g.set('SIGNAL_UNBEFUELLT'), false); assert.strictEqual(g.raw, null, 'Platzhalter gemerkt');
    assert.strictEqual(g.learn('sport').ok, false, 'Platzhalter angelernt');
    // jeden Modus anlernen: Wert als Eco Pro, umlernen, vergessen; schon am Namen erkannt
    g.set('SPORT_DYNAMIC'); assert(/schon am Namen/.test(g.learn('sport').text));
    // ein Name, den die App erkennt, wird nicht umgebogen (G42-Log: COMFORT war aus Versehen Sport Individual)
    const gl = g.learn('sportInd'); assert(!gl.ok && !gl.changed && /SPORT_DYNAMIC ist Sport/.test(gl.text), gl.text); assert.strictEqual(g.mode, 'sport');
    g.set('COMFORT'); assert(/erst Sport Individual am Auto/.test(g.learn().text)); assert.strictEqual(g.mode, 'comfort');
    // unbekannte Namen und Zahlen: anlernen, umlernen, vergessen
    g.set('MY_MODE'); assert.strictEqual(g.mode, null);
    assert(/als Sport Individual gemerkt/.test(g.learn('sportInd').text)); assert.strictEqual(g.mode, 'sportInd');
    assert(/als Sport Plus gemerkt/.test(g.learn('sportPlus').text)); assert.strictEqual(g.mode, 'sportPlus');
    assert(/vergessen: jetzt unbekannt$/.test(g.learn('sportPlus').text)); assert.strictEqual(g.mode, null);
    // früher so Gemerktes (Name eines anderen Modus) vergisst die App beim Start
    fs.writeFileSync(path.join(TMP, 'drivemodes.json'), JSON.stringify({ COMFORT: 'sportInd', '3': 'sportInd' }));
    const h = new M.DriveMode({ dataDir: TMP }); h.set('COMFORT'); assert.strictEqual(h.mode, 'comfort', 'COMFORT bleibt Sport Individual');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(TMP, 'drivemodes.json'), 'utf8')), { '3': 'sportInd' });
    g.set(99); assert.strictEqual(g.mode, null); assert(/als Eco Pro gemerkt/.test(g.learn('eco').text)); assert.strictEqual(g.mode, 'eco');
    g.set(2); assert(/ist schon Sport/.test(g.learn('sport').text));
});
check('Bildschirm: 1600 x 520 wie Sound Drive, Status und Einstellungen, Chips und Kacheln antippbar (Canvas und Recorder)', () => {
    const Ui = require(path.join(APP, 'ui')), M = require(path.join(APP, 'modes'));
    const rec = require(path.join(ROOT, 'kit', 'runtime', 'record'));
    assert.deepStrictEqual([Ui.W, Ui.H], [1600, 520], 'Seite nicht wie im Kit (1600 x 520)');
    const dm = new M.DriveMode({}); dm.set('SPORT');
    const o = { rpmMax: 6, redline: 5, fit: { scale: 116, x: 0, y: 0 }, emblem: true };
    const set = { shift: 'flash', intro: 'full', emblem: 'on', ccHold: 0, engine: 'auto', smooth: 'anim' };
    const model = (extra) => Object.assign({ st: { speed: 74, rpm: 2100 }, o, show: false, why: 'nur in Sport Individual (jetzt Sport)', ks: { kind: 'off', text: 'Kombi: BMW-Anzeige' },
        drive: dm, wanted: { modes: ['sportInd'] }, scale: { sub: 'rot ab 5000 · Diesel erkannt' }, version: '1.4.0', toast: 'Hallo', get: (k) => set[k] }, extra || {});
    const cv = new Canvas(Ui.W, Ui.H);
    const r = Ui.draw(cv, model());
    const modes = r.targets.filter((q) => q.act === 'mode'), tiles = r.targets.filter((q) => q.act === 'tile');
    assert.strictEqual(modes.length, 5); assert.strictEqual(tiles.length, Ui.TILES.length);
    r.targets.forEach((q) => {
        assert.strictEqual(Ui.hit(r.targets, q.x + q.w / 2, q.y + q.h / 2), q);
        // im sichtbaren Teil (unter der Kopfzeile des Kits ab y 38, bis 520) und groß genug für die Fahrt
        assert(q.x >= 12 && q.x + q.w <= 1588 && q.y >= 46 && q.y + q.h <= 516, 'Ziel außerhalb: ' + q.key);
        assert(q.h >= 80 && q.w >= 150, 'Ziel zu klein: ' + q.key);
        r.targets.forEach((p) => { if (p !== q) assert(p.x >= q.x + q.w || q.x >= p.x + p.w || p.y >= q.y + q.h || q.y >= p.y + p.h, 'Ziele überlappen: ' + p.key + ' / ' + q.key); });
    });
    assert.strictEqual(Ui.hit(r.targets, 10, 10), null);
    // kein zweites Kombi mehr: keine Ziffern der Skala, kein roter Bereich; Status links, Kacheln rechts gezeichnet
    const lit = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (cv.d[(y * Ui.W + x) * 4] > 120) n++; return n; };
    assert(lit(28, 90, 500, 140) > 300, 'Status fehlt');
    assert(lit(540, 260, 1572, 480) > 1000, 'Kacheln fehlen');
    // Kacheln: Text des Werts; weiterschalten wie in app.json
    const sh = Ui.TILES.filter((t) => t.key === 'shift')[0];
    assert.strictEqual(Ui.tileText(sh, 'glow'), 'Ohne Blinken'); assert.strictEqual(sh.title, 'SCHALTANZEIGE'); assert.strictEqual(Ui.next(sh, 'off'), 'flash');
    const cc = Ui.TILES.filter((t) => t.key === 'ccHold')[0]; assert.strictEqual(Ui.next(cc, 0), 10); assert.strictEqual(Ui.tileText(cc, 0), 'Bleibt stehen');
    // lang drücken: Fortschrittsbalken unten im Chip
    const cvP = new Canvas(Ui.W, Ui.H), rP = Ui.draw(cvP, model({ press: { mode: 'eco', k: 1 }, toast: null }));
    const eco = rP.targets.filter((q) => q.arg === 'eco')[0], by = Math.round(eco.y + eco.h - 6);
    let bar = 0; for (let x = Math.round(eco.x + 8); x < eco.x + eco.w - 8; x++) { const i = (by * Ui.W + x) * 4; if (cvP.d[i + 2] > 150) bar++; }
    assert(bar > eco.w * 0.7, 'Fortschrittsbalken fehlt: ' + bar);
    // derselbe Bildschirm über den Recorder (GPU-Weg), alle Zustände
    [{ show: true, ks: { kind: 'on', text: 'Kombi: M-Anzeige aktiv' } }, { ks: { kind: 'error', text: 'Fehler' } }, { wanted: { none: true }, drive: new M.DriveMode({}), toast: null },
        { wanted: { all: true }, demo: true }].forEach((x) => {
        const R = new rec.Recorder(Ui.W, Ui.H);
        const rr = Ui.draw(R, model(x));
        assert.strictEqual(rr.targets.length, 5 + Ui.TILES.length);
        assert(R.words().length > 300);
    });
});
check('App-Symbol: 140 x 140, durchsichtiger Grund, drei Farbstreifen (Hellblau, Dunkelblau, Rot)', () => {
    const Png = require(path.join(APP, 'png'));
    const e = Png.decode(fs.readFileSync(path.join(APP, 'icon.png')));
    assert.deepStrictEqual([e.w, e.h], [140, 140]);
    const px = (x, y) => Array.prototype.slice.call(e.pixels, (y * e.w + x) * 4, (y * e.w + x) * 4 + 4);
    [[0, 0], [139, 0], [0, 139], [139, 139], [70, 135], [70, 5]].forEach((p) => assert.strictEqual(px(p[0], p[1])[3], 0, 'Rand nicht durchsichtig'));
    let light = 0, dark = 0, red = 0, other = 0;
    for (let i = 0; i < e.w * e.h; i++) {
        const r = e.pixels[i * 4], g = e.pixels[i * 4 + 1], b = e.pixels[i * 4 + 2], a = e.pixels[i * 4 + 3];
        if (a < 250) continue;
        if (b > 190 && r > 70 && r < 170) light++; else if (b > 60 && b < 170 && r < 50) dark++; else if (r > 180 && g < 90 && b < 90) red++; else other++;
    }
    assert(light > 1200 && dark > 1200 && red > 1200, 'Streifen: hellblau ' + light + ', dunkelblau ' + dark + ', rot ' + red);
    assert(other < 100, 'andere Farben im Symbol: ' + other);
});
check('app.json: Version, Einstellungen, Signale, Hinweis auf das Tool', () => {
    const j = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
    assert(/^\d+\.\d+\.\d+$/.test(j.version));
    assert(/Cluster-Renderer/.test(j.description), 'Beschreibung nennt das nötige Tool nicht');
    assert.deepStrictEqual(j.mguHmi, ['ID7']);
    const keys = j.settings.map((s) => s.key);
    ['mode', 'modeComfort', 'modeEco', 'modeSport', 'modeSportInd', 'modeSportPlus', 'engine', 'rpmMax', 'redline', 'ccHold', 'background', 'emblem', 'shift', 'intro', 'fitScale', 'fitX', 'fitY', 'smooth', 'demo'].forEach((k) => assert(keys.indexOf(k) >= 0, 'Einstellung ' + k));
    // Check-Control: Standard "Nie" (Meldungen in der freien Mitte), einmal auch für gespeicherte 30 s
    const cch = j.settings.filter((x) => x.key === 'ccHold')[0];
    assert.strictEqual(cch.default, 0); assert(cch.reset >= 1); assert(cch.steps.indexOf(0) >= 0 && cch.labels['0'], 'ccHold: "Nie" fehlt');
    // Standard: nur in Sport Individual, einmal auch für Autos mit der alten Einstellung ("reset")
    const mode = j.settings.filter((x) => x.key === 'mode')[0];
    assert.strictEqual(mode.default, 'sportInd'); assert(mode.reset >= 1, 'neuer Standard erreicht gespeicherte Einstellungen nicht');
    const opts = mode.options.map((o) => o[0]);
    ['sportInd', 'sport', 'custom', 'on', 'off'].forEach((k) => assert(opts.indexOf(k) >= 0, 'Modus ' + k));
    j.settings.filter((x) => /^mode[A-Z]/.test(x.key) && x.key !== 'modeLast').forEach((x) => { assert.strictEqual(x.type, 'bool'); assert.deepStrictEqual(x.when, { mode: 'custom' }); });
    assert(j.settings.filter((x) => x.key === 'modeLast')[0].hidden, 'modeLast nicht verborgen');
    const btns = j.screens[0].buttons.map((b) => b[0]);
    ['BTN_TOGGLE', 'BTN_TEST', 'BTN_INTRO', 'BTN_SETTINGS'].forEach((k) => assert(btns.indexOf(k) >= 0, 'Knopf ' + k));
    // "Fahrmodus anlernen" nicht mehr in der Leiste (zu leicht aus Versehen gedrückt); in den Settings und am Chip
    assert(btns.indexOf('BTN_LEARN') < 0, 'BTN_LEARN noch in der Leiste'); assert.strictEqual(j.screens[0].barEqual, true);
    // Kacheln des Bildschirms: nur Einstellungen und Werte, die es in app.json gibt
    require(path.join(APP, 'ui')).TILES.forEach((t) => {
        const it = j.settings.filter((x) => x.key === t.key)[0];
        assert(it, 'Kachel ohne Einstellung: ' + t.key);
        const vals = it.type === 'choice' ? it.options.map((o) => o[0]) : it.steps;
        assert.deepStrictEqual(t.vals.map((v) => v[0]), vals, 'Kachel ' + t.key + ': Werte wie in app.json');
    });
    ['tank', 'street', 'zoneLeft', 'zoneRight'].forEach((k) => assert(keys.indexOf(k) < 0, 'alte Einstellung ' + k));
    assert.strictEqual(j.settings.filter((x) => x.key === 'fitScale')[0].default, Math.round(Gm.FIT.s * 100), 'fitScale passt nicht zur Vermessung');
    j.settings.forEach((s) => { if (s.type === 'number') assert(s.steps.indexOf(s.default) >= 0, s.key + ': Standard nicht in den Stufen'); });
    assert(fs.existsSync(path.join(APP, 'icon.png')));
    const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert(main.indexOf("const VERSION = '" + j.version + "'") >= 0, 'VERSION in main.js passt nicht zu app.json');
});
check('Node 8: kein ?., ??, Objekt-Spread, catch ohne Variable', () => {
    fs.readdirSync(APP).filter((f) => /\.js$/.test(f)).forEach((f) => {
        const src = fs.readFileSync(path.join(APP, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
        assert(!/\?\.[a-zA-Z_(]/.test(src), f + ': ?.');
        assert(!/\?\?/.test(src), f + ': ??');
        assert(!/\{\s*\.\.\.|,\s*\.\.\.[a-zA-Z_]+\s*\}/.test(src), f + ': Objekt-Spread');
        assert(!/catch\s*\{/.test(src), f + ': catch ohne Variable');
    });
});

/* ---------- Prüfungen mit Zeit (Cover in Zeitscheiben, Fristen): nacheinander, am Ende ---------- */
const until = (fn, ms) => new Promise((ok, bad) => { const t0 = Date.now(); const loop = () => { if (fn()) ok(); else if (Date.now() - t0 > (ms || 3000)) bad(new Error('Zeit abgelaufen')); else setTimeout(loop, 5); }; loop(); });
const later = [
    ['Cover (cover.js): Stücke in anderer Reihenfolge ergeben dasselbe Bild, ein fehlendes Stück kein Bild', async () => {
        const jpg = coverFile('cover_1.jpg'), parts = [[0, 9000], [9000, 18000], [18000, jpg.length]];
        const run = async (order) => {
            const cv = new Cov.Cover({});
            order.forEach((i) => cv.feed({ coverArt: jpg.slice(parts[i][0], parts[i][1]), offset: parts[i][0], totalSize: jpg.length, coverArtId: 9, trackId: 2 }));
            await new Promise((ok) => setTimeout(ok, 400));
            cv.stop();
            return cv.current;
        };
        const ref = await run([0, 1, 2]);
        assert(ref, 'in Reihenfolge kein Bild');
        for (const order of [[2, 0, 1], [1, 2, 0], [2, 1, 0]]) {
            const c = await run(order);
            assert(c && c.pixels.equals(ref.pixels), 'Reihenfolge ' + order.join(',') + ': anderes oder kein Bild');
        }
        assert.strictEqual(await run([0, 2]), null, 'Bild mit Lücke gelesen');
        assert.deepStrictEqual(Cov.addRange([[0, 5], [8, 10]], 5, 8), [[0, 10]]);
    }],
    ['Cover (cover.js): Stücke zusammensetzen, in Zeitscheiben lesen, Vorrat, Fond und Fehler ignorieren, weg ohne Bild', async () => {
        let changes = 0;
        const logs = [];
        const cv = new Cov.Cover({ log: { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) }, onChange: () => { changes++; }, emptyMs: 60, staleMs: 80 });
        const jpg = coverFile('cover_1.jpg');
        // in drei Stücken, wie BMW sie schickt (offset, totalSize, coverArtId, trackId; Zahlenliste statt Buffer geht auch)
        const parts = [[0, 9000], [9000, 18000], [18000, jpg.length]];
        parts.forEach((pp, i) => cv.feed({ coverArt: i === 1 ? Array.from(jpg.slice(pp[0], pp[1])) : jpg.slice(pp[0], pp[1]), offset: pp[0], totalSize: jpg.length, coverArtId: 7, trackId: 1 }));
        assert.strictEqual(cv.current, null, 'synchron gelesen (blockiert die Zeiger)');
        await until(() => cv.current);
        assert.deepStrictEqual([cv.current.w, cv.current.h, cv.current.pixels.length, changes], [Cov.SIDE, Cov.SIDE, Cov.SIDE * Cov.SIDE * 4, 1]);
        const first = cv.current;
        // Fond: nicht für uns; ein PNG ganz in einer Meldung
        cv.feed({ coverArt: coverFile('cover_4.png'), offset: 0, totalSize: coverFile('cover_4.png').length, sink: 'FOND_LEFT' });
        await new Promise((ok) => setTimeout(ok, 30));
        assert.strictEqual(cv.current, first, 'Bild für den Fond angezeigt');
        cv.feed({ coverArt: coverFile('cover_4.png'), offset: 0, totalSize: coverFile('cover_4.png').length, coverArtId: 8 });
        await until(() => cv.current !== first);
        // dieselben Bytes wieder: sofort aus dem Vorrat
        cv.bytes(jpg);
        assert.strictEqual(cv.current, first, 'nicht aus dem Vorrat');
        // Unsinn: bleibt, wirft nicht
        cv.bytes(Buffer.from('dies ist kein bild, nur text, lang genug'));
        cv.bytes(Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xC9]), Buffer.alloc(40)]));
        await new Promise((ok) => setTimeout(ok, 30));
        assert.strictEqual(cv.current, first, 'kaputtes Bild hat das gute ersetzt');
        // BMW meldet kein Bild: nach der Frist weg; neuer Titel ohne neues Bild: auch
        cv.feed({ coverArt: [], totalSize: 0 });
        await until(() => cv.current === null, 1000);
        cv.bytes(jpg); assert.strictEqual(cv.current, first);
        cv.at = Date.now() - 5000; cv.trackChanged();
        await until(() => cv.current === null, 1000);
        // kam das Bild eben erst (vor dem Titel), bleibt es
        cv.bytes(jpg); cv.trackChanged();
        await new Promise((ok) => setTimeout(ok, 150));
        assert.strictEqual(cv.current, first, 'frisches Bild beim neuen Titel weg');
        assert(logs.some((m) => /Cover JPEG \d+ Bytes in \d+ ms/.test(m)), 'kein Eintrag im Protokoll');
        cv.stop();
    }],
    ['Cover aus der Datei von CarPlay (seit 1.7.5): auch als file://, noch einmal gelesen, wenn sie erst später da ist; BMWs leeres Cover löscht es nicht', async () => {
        const logs = [];
        const cv = new Cov.Cover({ log: { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) }, emptyMs: 60, staleMs: 80 });
        // Pfade wie im Auto (mit / vorn); unter Windows ohne Laufwerk (gilt dann für das aktuelle)
        const posix = (p) => p.replace(/^[A-Za-z]:/, '').split(path.sep).join('/');
        const f1 = path.join(TMP, 'cp cover 1.jpg'), f2 = path.join(TMP, 'cp_cover_2.png');
        fs.writeFileSync(f1, coverFile('cover_1.jpg'));
        cv.file('file://' + encodeURI(posix(f1)));
        await until(() => cv.current);
        const first = cv.current;
        // BMW meldet daneben immer "kein Bild" (coverArt leer): das Bild aus der Datei bleibt
        cv.feed({ coverArt: [], totalSize: 0 });
        await new Promise((ok) => setTimeout(ok, 150));
        assert.strictEqual(cv.current, first, 'leeres Cover von BMW löscht das aus der Datei');
        // Unsinn: nichts (und kein Absturz)
        cv.file('relativ/cover.jpg'); cv.file('/tmp/a' + String.fromCharCode(0) + 'b'); cv.file(42);
        // nächster Titel, seine Datei kommt erst kurz nach den Metadaten: beim zweiten Lesen da, einmal im Log
        cv.trackChanged();
        cv.file(posix(f2));
        await new Promise((ok) => setTimeout(ok, 100));
        fs.writeFileSync(f2, coverFile('cover_4.png'));
        await until(() => cv.current && cv.current !== first, Cov.FILE_RETRY_MS[0] + 1500);
        assert.strictEqual(logs.filter((m) => /Cover-Datei nicht lesbar \(ENOENT\)/.test(m)).length, 1, 'fehlende Datei nicht oder mehrfach im Log: ' + logs.join(' | '));
        cv.stop();
    }],
];
(async () => {
    for (const t of later) {
        try { await t[1](); console.log('ok   ' + t[0]); } catch (e) { failed++; console.log('FAIL ' + t[0] + '\n     ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n     ')); }
    }
    try { fs.readdirSync(TMP).forEach((f) => fs.unlinkSync(path.join(TMP, f))); fs.rmdirSync(TMP); } catch (e) { /* egal */ }
    console.log(failed ? failed + ' Fehler' : 'M Kombi: alles in Ordnung' + (open ? ' (' + open + ' Prüfungen offen: Kombi-Shader)' : ''));
    process.exit(failed ? 1 : 0);
})();
