'use strict';
/**
 * M Kombi – die statischen Teile von Tacho und Drehzahlmesser, nachgezeichnet nach den Messwerten des Referenzfotos
 * (meas.js, geometry.js; Striche und Ziffern wie im G42): doppelte Kontur, innen grau schattiert, Kerben und Zähne
 * als Teilstriche, von jeder großen Kerbe eine feine Linie bis an ihre Ziffer, Skalenziffern an ihren gemessenen
 * Stellen (andere Drehzahlskalen dazwischen), Beschriftung. Je Seite auf BMWs eigene Bögen eingepasst
 * (geometry.place). Innen eine eigene dunkelgraue Seitenfläche (in jedem Fahrmodus gleich; sie deckt BMWs Fläche ab,
 * die je Fahrmodus anders gefärbt ist). Eigene Formen; das einzige Bild ist das austauschbare Emblem (emblem.js). Tank,
 * Öl und Infozeile zeichnet die App nicht: dort scheint BMWs Anzeige durch.
 *
 * Gezeichnet wird einmal (nie je Bild):
 *   - fürs Kombi als Graustufen-Maske je Seite (mask()); der Shader legt Farben, Zeiger, Band und Glühen darüber;
 *   - für Bildschirm und PC-Vorschau farbig in zwei Kit-Ebenen (part 'base' unter dem Glühen, 'top' darüber).
 *
 *   draw(cv, opts)   opts: k (Maßstab), ox, oy (Versatz), colour (farbige Bereiche), rpmMax, redline (x1000),
 *                    side ('L' | 'R' | beide), part ('base' | 'top' | beide)
 *   mask(side, opts) -> { w, h, pixels } r8 in der Größe von geometry.screenRect(side).scr
 */
const Gm = require('./geometry');
const MF = require('./mfont');
const Emblem = require('./emblem');
const { Canvas } = require('./kit/canvas');

const WHITE = '#f2f2f2';
const GREY = '#7a7a7a';
const RED = '#e8141c';
const YELLOW = '#f5c400';
const ORANGE = '#ff6a10';
const BLUE = '#2a62ff';

/** Ein Kit-Zeichenfeld (Canvas oder Recorder) mit Maßstab und Versatz: gezeichnet wird in Panel-px. */
function scaled(cv, k, ox, oy) {
    const P = (p) => [p[0] * k + ox, p[1] * k + oy];
    return {
        k: k,
        polyline(pts, w, c) { cv.polyline(pts.map(P), Math.max(0.5, w * k), c); },
        line(a, b, w, c) { const p = P(a), q = P(b); cv.line(p[0], p[1], q[0], q[1], Math.max(0.5, w * k), c); },
        fill(pts, c) { cv.fill(pts.map(P), c); },
        text(str, x, y, size, c, o) { return cv.text(str, x * k + ox, y * k + oy, size * k, c, Object.assign({ literal: true }, o || {})); },
        textWidth(str, size, o) { return cv.textWidth(str, size * k, Object.assign({ literal: true }, o || {})) / k; },
        mtext(str, x, y, h, c, o) { return MF.draw(cv, str, x * k + ox, y * k + oy, h * k, c, o) / k; },
        btext(str, x, y, h, c, style, align) { return MF.drawBlock(cv, str, x * k + ox, y * k + oy, h * k, c, style, align) / k; },
        rect(x, y, w, h, c) { cv.fillRect(x * k + ox, y * k + oy, w * k, h * k, c); },
    };
}
/*
 * In Stücken rechnen (seit 1.9.6): die teuren Bilder (mask, veil, Masken der Karte) sind Generatoren, die nach jeder
 * Zeile und jedem Zeichenschritt kurz anhalten (yield). cluster.js rechnet sie so nebenbei, in Zeitscheiben, statt die
 * App im Auto nach einem Update 5-10 s anzuhalten; run() rechnet einen am Stück (dieselben Pixel, wie bis 1.9.5).
 * later(cv): ein Zeichenfeld, das die Zeichenbefehle erst sammelt; replay führt sie einzeln aus, in derselben Folge.
 */
function run(g) { let r = g.next(); while (!r.done) r = g.next(); return r.value; }
const DRAW_OPS = ['polyline', 'line', 'fillPolys', 'fillRect', 'text', 'convex', 'stroke', 'arc', 'circle', 'roundRect'];
const FILL_ROWS = 48;      // große Flächen in Streifen so vieler Zeilen (canvas.fillPolys rows: dieselben Pixel)
function later(cv) {
    const ops = [], p = { w: cv.w, h: cv.h, ops, textWidth: (s, z, o) => cv.textWidth(s, z, o) };
    DRAW_OPS.forEach((m) => { p[m] = function () { const a = arguments; ops.push(() => cv[m].apply(cv, a)); return p; }; });
    p.fill = (pts, c) => {
        let y0 = Infinity, y1 = -Infinity;
        (pts || []).forEach((q) => { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
        if (!(y1 - y0 > FILL_ROWS)) { ops.push(() => cv.fill(pts, c)); return p; }
        for (let y = Math.floor(y0); y < y1; y += FILL_ROWS) { const r = [y, y + FILL_ROWS]; ops.push(() => cv.fillPolys([pts], c, r)); }
        return p;
    };
    return p;
}
/** Rot-Kanal des Zeichenfelds als r8, zeilenweise (mit Pausen) */
function* redOf(cv) {
    const px = Buffer.alloc(cv.w * cv.h), d = cv.d;
    for (let y = 0; y < cv.h; y += 64) {
        for (let i = y * cv.w, e = Math.min(cv.h, y + 64) * cv.w; i < e; i++) px[i] = d[i * 4];
        yield;
    }
    return px;
}
function* replay(L) {
    for (let i = 0; i < L.ops.length; i++) { L.ops[i](); L.ops[i] = null; yield; }
    L.ops.length = 0;
}
function grey(v, a) { return [v, v, v, Math.round(255 * (a === undefined ? 1 : a))]; }
const add = (p, u, d) => [p[0] + u[0] * d, p[1] + u[1] * d];

/* ---------- Schattenband innen am Ring ----------
 * Im G42-Foto ist der Ring innen grau schattiert: an der Innenlinie etwa Grau 95, nach gut 30 px schwarz; oben (zur
 * Mitte hin) schwächer und schmaler. Das Band liegt nur im deckenden Teil (Ring und Rand der Zifferblattfläche): die
 * Fläche innen bleibt durchsichtig. Stufen von 3 px als Linienzüge gleicher Helligkeit. */
const SHADE = [[1.5, 95], [4.5, 98], [7.5, 92], [10.5, 80], [13.5, 68], [16.5, 55], [19.5, 42], [22.5, 30], [25.5, 21], [28.5, 15], [31.5, 10], [34.5, 6]];
/** Stärke je Winkel um C: an den Seiten voll, oben (zur Mitte) bis 40 %, entlang der geraden Unterkante keins
 * (dort ist das Foto gleich nach der Linie schwarz) */
const shadeK = (a) => (a < 145 ? Math.max(0.4, (a - 95) / 50) : a <= 232 ? 1 : Math.max(0, 1 - (a - 232) / 14));
function insidePoly(p, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
}
/** insidePoly für viele Punkte im selben Vieleck: die Kanten nach ganzen Zeilen vorsortiert, je Punkt nur die seiner
 * Zeile (dieselbe Prüfung, dasselbe Ergebnis; seit 1.9.5) */
function insideTest(poly) {
    const rows = {};
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if (a[1] === b[1]) continue;
        for (let r = Math.floor(Math.min(a[1], b[1])); r <= Math.floor(Math.max(a[1], b[1])); r++) (rows[r] || (rows[r] = [])).push(a, b);
    }
    return (p) => {
        const E = rows[Math.floor(p[1])];
        let c = false;
        if (E) for (let i = 0; i < E.length; i += 2) {
            const a = E[i], b = E[i + 1];
            if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
        }
        return c;
    };
}
function distLine(p, pts) {
    let m = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2));
        m = Math.min(m, Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t));
    }
    return m;
}
/** Linienzüge des Bands: [{ pts (Zeichenkoordinaten der Seite), v (Grau), w }] – einmal je Seite gerechnet */
const SHADES = {};
function shadeRuns(side) {
    if (SHADES[side]) return SHADES[side];
    const T = (p) => Gm.S(p, side);
    const base = Gm.offset(Gm.outlineM(side).slice(2), Gm.RIM);           // Innenlinie (gespiegelte Koordinaten)
    const face = Gm.facePoly(side).map(T), rim = [[860, 562]].concat(face.slice(1, -1)), cover = Gm.coverM(side);
    // sichtbar nur im deckenden Teil: in der Kontur und außerhalb der Fläche oder in ihrem Rand von FACE_INSET px
    const inCover = insideTest(cover), inFace = insideTest(face);
    const shown = (p) => inCover(p) && (!inFace(p) || distLine(p, rim) <= FACE_INSET - 1);
    const out = [];
    SHADE.forEach((st) => {
        let run = null, runV = -1;
        Gm.offset(base, st[0]).forEach((p) => {
            const a = Gm.polar(p[0], p[1])[0], k = shadeK(a);
            // oben auch schmaler: die Stufe rückt mit der Stärke zusammen
            const v = Math.round(lookup(st[0] / (0.5 + 0.5 * k)) * k / 4) * 4;
            if (!shown(p) || v < 3) { run = null; return; }
            if (!run || v !== runV) { if (run) run.push(p); run = [p]; runV = v; out.push({ pts: run, v }); } else run.push(p);
        });
    });
    out.forEach((r) => { r.pts = r.pts.map(T); });
    return (SHADES[side] = out.filter((r) => r.pts.length > 1));
}
/** Grau des Bands im Abstand d (px innen von der Innenlinie) */
function lookup(d) {
    if (d <= SHADE[0][0]) return SHADE[0][1];
    for (let i = 1; i < SHADE.length; i++) if (d <= SHADE[i][0]) { const a = SHADE[i - 1], b = SHADE[i]; return a[1] + (b[1] - a[1]) * (d - a[0]) / (b[0] - a[0]); }
    return 0;
}
function shade(S, side) { shadeRuns(side).forEach((r) => S.polyline(r.pts, 3.4, grey(r.v))); }

/* ---------- eigene Seitenfläche ----------
 * BMW legt innen in jedes Instrument eine Fläche, die je Fahrmodus anders aussieht (Sport grau mit Raster, Comfort grau
 * mit orangem Schein und BMWs Zeiger darauf); durch die durchsichtige Mitte sah man sie neben dem Ring. Die App deckt sie
 * mit einer eigenen ab (geometry.panel): dunkelgrau, nach unten etwas heller, zum Ring hin weich ins Schwarz des
 * Rings auslaufend, an der schrägen Kante zur Mitte eine hellere Fase wie bei BMW. In der Maske je Pixel gerechnet
 * (Graustufen mit leichtem Raster gegen Stufen), auf dem Bildschirm einfarbig mit Fase. */
const PANEL = { top: 16, bottom: 30, bevel: 40, bevelW: 8, rim0: 8, rim1: 32, max: 60 };      // rim0/rim1: FACE_INSET - 6 / + 18; max: hellster Wert in der Maske
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const DITHER = [-0.375, 0.125, 0.375, -0.125];
/** Grau der Seitenfläche bei p (Zeichenkoordinaten): dRim Abstand zum Ring, dEdge zur Kante zur Mitte */
function panelGrey(p, dRim, dEdge) {
    let v = PANEL.top + (PANEL.bottom - PANEL.top) * smooth(200, 550, p[1]);
    v += (PANEL.bevel - v) * (1 - smooth(PANEL.bevelW - 2, PANEL.bevelW + 1, dEdge));
    return 2 + (v - 2) * smooth(PANEL.rim0, PANEL.rim1, dRim);
}
/** Rand der Seitenfläche am Ring (dort läuft sie ins Schwarz aus): die Zifferblattfläche entlang bis oben rechts neben
 * den Endwert; und ihre Kante zur Mitte (mit Fase) ohne das waagrechte Stück oben */
function panelRim(side) { const face = Gm.facePoly(side); return [Gm.S([860, 562], side)].concat(face.slice(1, -1), [Gm.S([900, face[face.length - 1][1]], side)]); }
function panelBevel(side) { return Gm.panelEdge(side).slice(1); }
/** in die Maske (Canvas in Bildschirmpixeln, Rechteck R); zeilenweise: Innen aus den Schnittpunkten der Zeile, Abstände
 * nur zu den Kanten, die der Zeile nahe genug kommen (sonst zählt nur, dass sie weit weg sind). Je Kante steht ihre
 * Richtung und waagrechte Ausdehnung schon bereit (x0..x1): liegt ein Punkt waagrecht weiter als far daneben, ist sie
 * weiter weg als far und zählt nicht (seit 1.9.5; so rechnet jedes Pixel nur die Kanten in seiner Nähe, im Auto waren
 * es nach einem Update 10-12 s für alle Bilder) */
function seg(a, b, reach) {
    const vx = b[0] - a[0], vy = b[1] - a[1];
    return { a, b, vx, vy, l2: vx * vx + vy * vy || 1, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]) - reach, y1: Math.max(a[1], b[1]) + reach };
}
function segs(pts, reach) {
    const out = [];
    for (let i = 0; i + 1 < pts.length; i++) out.push(seg(pts[i], pts[i + 1], reach));
    return out;
}
/** kleinster Abstand von (x, y) zu den Kanten list, höchstens far (Quadrate verglichen, eine Wurzel am Ende: Math.hypot
 * ist in Node 8 langsam) */
function distAt(x, y, list, far) {
    const f2 = far * far;
    let m2 = f2;
    for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (x < s.x0 - far || x > s.x1 + far) continue;
        const ax = x - s.a[0], ay = y - s.a[1];
        const t = Math.max(0, Math.min(1, (ax * s.vx + ay * s.vy) / s.l2));
        const dx = ax - s.vx * t, dy = ay - s.vy * t, d2 = dx * dx + dy * dy;
        if (d2 < m2) m2 = d2;
    }
    return m2 < f2 ? Math.sqrt(m2) : far;
}
function distSegs(p, list, far) { return distAt(p[0], p[1], list, far); }
function* panelMaskG(cv, side, o, R) {
    const t = Gm.place(side, o), poly = Gm.panel(side);
    const rimS = segs(panelRim(side), PANEL.rim1 + 1), edgeS = segs(panelBevel(side), PANEL.bevelW + 2);
    const sy = poly.map((p) => p[1] * t.s + t.ty - R.y);
    const y0 = Math.max(0, Math.floor(Math.min.apply(null, sy))), y1 = Math.min(R.h - 1, Math.ceil(Math.max.apply(null, sy)));
    for (let y = y0; y <= y1; y++) {
        const py = (y + R.y + 0.5 - t.ty) / t.s;
        // Schnittpunkte der Zeile mit dem Vieleck (Zeichenkoordinaten), paarweise innen
        const xs = [];
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const a = poly[i], b = poly[j];
            if ((a[1] > py) !== (b[1] > py)) xs.push(a[0] + (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]));
        }
        xs.sort((a, b) => a - b);
        const rimRow = rimS.filter((q) => py >= q.y0 && py <= q.y1), edgeRow = edgeS.filter((q) => py >= q.y0 && py <= q.y1);
        for (let k = 0; k + 1 < xs.length; k += 2) {
            const xa = Math.max(0, Math.ceil(xs[k] * t.s + t.tx - R.x - 0.5)), xb = Math.min(R.w - 1, Math.floor(xs[k + 1] * t.s + t.tx - R.x - 0.5));
            for (let x = xa; x <= xb; x++) {
                const p = [(x + R.x + 0.5 - t.tx) / t.s, py];
                const g = panelGrey(p, distSegs(p, rimRow, 99), distSegs(p, edgeRow, 99));
                const v = Math.max(2, Math.min(PANEL.max, Math.round(g + DITHER[(y & 1) * 2 + (x & 1)]))), i = (y * R.w + x) * 4;
                cv.d[i] = v; cv.d[i + 1] = v; cv.d[i + 2] = v; cv.d[i + 3] = 255;
            }
        }
        yield;
    }
}
/** auf den Bildschirm (Kit-Zeichenfeld): einfarbig, Fase an der Kante */
function panelDraw(S, side) {
    const poly = Gm.panel(side), yb = Gm.facePoly(side)[0][1];
    S.fill(poly, grey(20));
    // Fase innen an der Kante, nur so weit die Fläche reicht (darunter auf dem Bildschirm nur Schwarz)
    const e = panelBevel(side).filter((p) => p[1] < yb - 2);
    let off = Gm.offset(e, PANEL.bevelW / 2);
    if (!insidePoly(off[off.length >> 1], poly)) off = Gm.offset(e, -PANEL.bevelW / 2);
    S.polyline(off, PANEL.bevelW, grey(PANEL.bevel));
}

/* ---------- Kartenmodus (seit 1.5.1, Fenster und Maske seit 1.6.0) ----------
 * Liegt die Waze-Karte hinter den Instrumenten, ist sie nur im Kartenfenster zu sehen (Gm.mapWindow: seit 1.7.6 oben
 * und unten gerade, außen je ein halbes Oval). Zwei Bilder machen den Übergang:
 *   mapMask  r8 über dem Kartenrechteck (halbe Auflösung): Deckkraft der Karte, an allen Kanten derselbe weiche
 *            Verlauf wie der Schatten der Seitenfläche (1 - veilAt): die Karte läuft ins Schwarz darunter bzw. in
 *            unsere Seitenfläche aus, ohne Stufe; außerhalb des Fensters 0. Der Renderer (unsere Fassung, host mask)
 *            schneidet die Karte damit zu. Bis 1.7.5 lag das Fenster an den Ziffern, dort war der Schnitt hart.
 *   veil     r8 je Seite: Deckkraft unserer Seitenfläche im Kartenmodus. Am Rand an den Ziffern VEIL.hold px voll
 *            deckend (der Schnitt der Karte liegt darunter), dann eine deutliche Stufe auf VEIL.peak und ein kurzer
 *            Schatten über VEIL.fade px, der zur Mitte hin quadratisch ausläuft: wie eine Karte unter Glas hinter dem
 *            Ring. Ring, Striche, Ziffern und Band bleiben deckend. (Shader: u_veil, nur mit u_map.) Seit 1.7.5 bleibt
 *            die Fläche außerhalb des Kartenfensters deckend (1 - mapMask): unten zwischen Fenster und Ring schien sonst
 *            BMWs Anzeige durch (im Auto BMWs eigener Zeiger in Ruhestellung neben der 0).
 *            Seit 1.7.7 ist die Seitenfläche im Kartenmodus schwarz statt grau (im Auto schien das Grau zwischen Fenster
 *            und Ring hervor). Dafür trägt veil eine Marke: 0..254 = Deckkraft (Wert / 254) einer Stelle der Seitenfläche,
 *            die der Shader schwarz macht (nur, wo die Maske dort höchstens das Grau der Fläche hat, PANEL.max; Ziffern
 *            und Linien darauf bleiben); 255 = deckend wie gezeichnet (Ring, Ziffern, und am Rand zum Ring, wo das
 *            Schattenband liegt, FACE_INSET px). Wo das Kartenfenster unten über die Seitenfläche hinaus in die Deckfläche
 *            reicht, gilt dort dasselbe (durchsichtig nach der Maske der Karte, schwarz).
 *   backMask r8 wie mapMask (seit 1.7.5): die schwarze Unterlage unter der Karte, im ganzen Fenster deckend und außen
 *            über BACK.soft px auslaufend. Sie deckt BMWs Anzeige darunter ab (graue Kartenfläche, Abbiegebox,
 *            Fahrerassistenz), wenn die Karte am Rand ausläuft oder gerade kein Bild hat (cluster.js, refs.back).
 * Längen in Zeichenkoordinaten (veil) bzw. Bildschirmpixeln (mapMask, backMask). */
const VEIL = { hold: 4, peak: 0.72, fade: 18 };
const MASK = { scale: 2 };
const BACK = { soft: 4 };
function veilAt(d) {
    if (d <= VEIL.hold) return 1;
    const u = Math.min(1, (d - VEIL.hold) / VEIL.fade);
    return VEIL.peak * (1 - u) * (1 - u);
}
function veil(side, opts) { return run(veilG(side, opts)); }
function* veilG(side, opts) {
    const o = Object.assign({}, opts), R = Gm.screenRect(side, o).scr, t = Gm.place(side, o), poly = Gm.panel(side), mm = (yield* mapMasksG(o)).map;
    const reach = VEIL.hold + VEIL.fade + 2;
    const px = Buffer.alloc(R.w * R.h, 255), rimS = segs(panelRim(side), reach), inPanel = Buffer.alloc(R.w * R.h);
    const sy = poly.map((p) => p[1] * t.s + t.ty - R.y);
    const y0 = Math.max(0, Math.floor(Math.min.apply(null, sy))), y1 = Math.min(R.h - 1, Math.ceil(Math.max.apply(null, sy)));
    for (let y = y0; y <= y1; y++) {
        const py = (y + R.y + 0.5 - t.ty) / t.s;
        const xs = [];
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const a = poly[i], b = poly[j];
            if ((a[1] > py) !== (b[1] > py)) xs.push(a[0] + (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]));
        }
        xs.sort((a, b) => a - b);
        const rimRow = rimS.filter((q) => py >= q.y0 && py <= q.y1);
        for (let k = 0; k + 1 < xs.length; k += 2) {
            const xa = Math.max(0, Math.ceil(xs[k] * t.s + t.tx - R.x - 0.5)), xb = Math.min(R.w - 1, Math.floor(xs[k + 1] * t.s + t.tx - R.x - 0.5));
            for (let x = xa; x <= xb; x++) {
                // vier Unterabtastungen quer: die Stufe bei hold kantengeglättet. Liegen sie alle sicher hinter dem Schatten
                // (oder alle in hold), reicht der Abstand der Mitte: keine weicht um mehr als 1,5 h von ihm ab
                const xc = (x + R.x + 0.5 - t.tx) / t.s, h = 0.25 / t.s, dc = distAt(xc, py, rimRow, reach);
                let v = 0;
                if (dc - 1.5 * h >= VEIL.hold + VEIL.fade) v = 0;
                else if (dc + 1.5 * h <= VEIL.hold) v = 4;
                else for (let q = -1.5; q <= 1.5; q += 1) v += veilAt(distAt(xc + q * h, py, rimRow, reach));
                // außerhalb des Kartenfensters deckend (dort ist keine Karte, nur BMW darunter)
                const op = Math.max(v / 4, 1 - mapCover(mm, x + R.x + 0.5, y + R.y + 0.5));
                // schwarz (0..254), außer deckend am Rand zum Ring, wo das Schattenband liegt (255: wie gezeichnet)
                px[y * R.w + x] = op >= 1 && dc < FACE_INSET ? 255 : Math.min(254, Math.round(254 * op));
                inPanel[y * R.w + x] = 1;
            }
        }
        yield;
    }
    // Deckfläche außerhalb der Seitenfläche, die im Kartenfenster liegt (seit 1.7.7 reicht es unten unter die Fläche bis
    // an BMWs Unterkante): dort ebenso durchsichtig, wo die Karte ist, und schwarz (sonst deckte sie die Karte mit Kante)
    const W = mapEdges(o).win, wx = W.map((q) => q[0]), wy = W.map((q) => q[1]);
    const bx0 = Math.max(0, Math.floor(Math.min.apply(null, wx)) - R.x), bx1 = Math.min(R.w - 1, Math.ceil(Math.max.apply(null, wx)) - R.x);
    const by0 = Math.max(0, Math.floor(Math.min.apply(null, wy)) - R.y), by1 = Math.min(R.h - 1, Math.ceil(Math.max.apply(null, wy)) - R.y);
    for (let y = by0; y <= by1; y++) {
        for (let x = bx0; x <= bx1; x++) {
            const i = y * R.w + x;
            if (inPanel[i]) continue;
            const cov = mapCover(mm, x + R.x + 0.5, y + R.y + 0.5);
            if (cov > 0) px[i] = Math.min(254, Math.round(254 * (1 - cov)));
        }
        yield;
    }
    return { w: R.w, h: R.h, pixels: px };
}

/** Kanten des Kartenfensters (Bildschirm): { win, edges: [{ a, b }] } */
function mapEdges(o) {
    const win = Gm.mapWindow(o), out = [];
    for (let i = 0; i < win.length; i++) {
        const a = win[i], b = win[(i + 1) % win.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 1e-6) out.push({ a, b });
    }
    return { win, edges: out };
}
/**
 * Maske der Karte und Unterlage über Gm.MAP_RECT, MASK.scale-fach verkleinert: { map, back } je { w, h, pixels, scale }.
 * Zeilenweise: innen aus den Schnittpunkten der Zeile mit dem Fenster, Abstände nur zu den Kanten, die der Zeile nahe
 * genug kommen (weiter weg zählt nur innen oder außen). Die letzte Rechnung bleibt (veil braucht sie je Seite).
 */
const MM = { key: null, v: null };
function mapMasks(opts) { return run(mapMasksG(opts)); }
function* mapMasksG(opts) {
    const o = Object.assign({}, opts), key = JSON.stringify(o.fit || null);
    if (MM.key === key) return MM.v;
    const M = Gm.MAP_RECT, k = MASK.scale, W = Math.ceil(M.w / k), H = Math.ceil(M.h / k);
    const E = mapEdges(o), ds = Gm.place('L', o).s;   // Bildschirm -> Zeichenkoordinaten
    const far = (VEIL.hold + VEIL.fade) * ds + BACK.soft + 3;
    const list = E.edges.map((e) => seg(e.a, e.b, far));
    const map = Buffer.alloc(W * H), back = Buffer.alloc(W * H), win = E.win;
    for (let j = 0; j < H; j++) {
        const sy = M.y + (j + 0.5) * k, row = list.filter((e) => sy >= e.y0 && sy <= e.y1), xs = [];
        for (let i = 0, n = win.length - 1; i < win.length; n = i++) {
            const a = win[i], b = win[n];
            if ((a[1] > sy) !== (b[1] > sy)) xs.push(a[0] + (b[0] - a[0]) * (sy - a[1]) / (b[1] - a[1]));
        }
        xs.sort((a, b) => a - b);
        let c = 0;
        for (let i = 0; i < W; i++) {
            const px = M.x + (i + 0.5) * k;
            while (c < xs.length && xs[c] <= px) c++;
            const inside = (c & 1) === 1, d = distAt(px, sy, row, far);
            map[j * W + i] = inside ? Math.round(255 * (1 - veilAt(d / ds))) : 0;
            back[j * W + i] = inside ? 255 : Math.round(255 * Math.max(0, 1 - d / BACK.soft));
        }
        yield;
    }
    MM.key = key;
    MM.v = { map: { w: W, h: H, pixels: map, scale: k }, back: { w: W, h: H, pixels: back, scale: k } };
    return MM.v;
}
/** Maske der Karte über Gm.MAP_RECT, MASK.scale-fach verkleinert: { w, h, pixels, scale } */
function mapMask(opts) { return mapMasks(opts).map; }
/** Unterlage unter der Karte (seit 1.7.5), ebenso */
function backMask(opts) { return mapMasks(opts).back; }

/* ---------- Karte in BMWs Anzeige (seit 1.8.3, Form seit 1.8.5/1.8.6/1.8.7, Einstellung "überall") ----------
 * Ist die M-Anzeige verborgen (anderer Fahrmodus), liegt die Karte in BMWs eigener Anzeige. Seit 1.8.5 mit der Form, die
 * Cockpit+ dort benutzt (sein Renderer, mask_mode 1; nur die Zahlen übernommen, die Rechnung ist eigen): eine Randlinie,
 * die innen an BMWs Ringen entlang läuft (halbe Breite je Höhe als Polynom um y 360, etwa 60 px innen am Ring, so
 * dass sie das Kartenrechteck nie berührt: keine gerade Kante mehr links und rechts), oben leicht gebogen ab y 86,
 * unten bis y 606 (außen 598). Ab dieser Linie blendet die Karte nach innen ein: oben und unten über BMW.vfeather px
 * (smoothstep, wie bis 1.8.6), seitlich seit 1.8.7 über BMW.feather = 130 px statt 52 und ausklingend
 * (1 - (1 - t)^BMW.ease): sie beginnt an derselben Stelle wie bisher, wird aber erst viel weiter innen deckend. Im
 * Auto deckte sie in BMWs Comfort-Anzeige sonst das innere Ende der Zeiger von Tempo und Drehzahl ab (die Zeiger sind
 * etwa 110-120 px lang; bis 1.8.6 war die Karte 100-125 px innen am Ring schon deckend, jetzt erst 150-195 px innen,
 * dazwischen scheinen BMWs Zeiger und Ziffern durch). Die drei Säume werden multipliziert (weiche Ecken; bis 1.8.6 ein
 * glattes Maximum der Abstände).
 * Wie bei Cockpit+ ohne Aussparung für Meldungen: BMWs Kasten der Check-Control-Meldungen liegt unter y 606 (die
 * Tasche unten in der Mitte von 1.8.5 ist seit 1.8.6 wieder weg, im Auto gewünscht). Feste Bildschirmkoordinaten: BMWs Anzeige bewegt sich nicht mit unserer Feinjustage. Gleiches
 * Raster wie mapMask (über Gm.MAP_RECT, MASK.scale-fach verkleinert): der Renderer bekommt es in dasselbe Asset,
 * wenn die Ansicht wechselt.
 * Oben gerade (seit 1.9.7 in der Mitte, seit 1.9.8 bis an BMWs Flächen): bis 1.9.6 lief die obere Linie als flache
 * Kuppel über die ganze Breite (BMW.top + BMW.topRise * (Abstand zur Mitte / span)^2, Saum BMW.vfeather). Im Auto
 * (Comfort, Foto 16.12.2026, auf Bildschirmpunkte umgerechnet) blieben damit neben der Mitte Fehler: BMWs graue Fläche
 * innen an jedem Ring endet oben schräg bei x 670 / 1250 (y 88-106), ihre Unterkante fällt bis x 550 / 1370 auf y 122
 * und knickt dort steil nach unten; darunter ist BMWs Anzeige schwarz. Diese Kante lag genau in unserem langen Saum
 * (oben 44 px, seitlich 130 px) und schien durch: grauer Stummel, schwarzer Spalt, Schatten. Jetzt bis BMW.flat px von
 * der Mitte waagrecht (Beginn y 103, halb y 113, deckend y 123, gleich unter dem Ende der Fläche) und seitlich dort
 * schon nach BMW.featherTop px deckend, so dass die Kante der Fläche unter der Karte liegt; der Saum fällt in BMWs
 * Schwarz (Mitte) bzw. ganz in die gleichmäßig graue Fläche (außen). Von flat bis BMW.round geht es weich (smoothstep)
 * in Linie und Saum von bisher über; ab round (Zeiger und Ziffern an den Ringen) ist alles wie bis 1.9.6. Höher darf
 * die Linie nicht: "260", "200", "6" und "5" reichen bis y 104 / 117 / 104 / 120, BMWs blaues Motorsymbol (x 1217-1267)
 * bis y 115, das Emblem bis y 94. Dafür deckt die Karte dort etwas mehr vom inneren Ende der Zeiger (etwa ab 180 km/h). */
const BMW = { mid: 960, feather: 130, ease: 1.6, vfeather: 44, top: 86, topRise: 26, bottom: 606, bottomFall: 8, span: 560,
    flat: 400, round: 520, flatTop: 103, flatFeather: 20, featherTop: 60, digit: [385, 415, 480, 520, 10] };
/** halbe Breite der Randlinie und Faktor waagrechter -> senkrechter Abstand je Bildschirmhöhe (Zahlen von Cockpit+) */
function bmwEdge(y) {
    if (y <= 360) {
        const u = Math.max(0, Math.min(1.4, (360 - y) / 237));
        return [808 + u * (-42.11 + u * (-230.84 + u * (172.68 - 157.64 * u))), Math.max(0.25, Math.min(1, 0.9935 + u * (-0.4654 - 0.1617 * u)))];
    }
    const v = Math.max(0, Math.min(1.4, (y - 360) / 239));
    return [808 + v * (-30.44 + v * (-144.06 + 18.44 * v)), Math.max(0.6, Math.min(1, 1.0045 + v * (-0.3488 + 0.0061 * v)))];
}
/** Deckkraft der Karte in BMWs Anzeige (0..1) am Bildschirmpunkt sx, sy */
function bmwAt(sx, sy) {
    const ax = Math.abs(sx - BMW.mid), e = bmwEdge(sy), fv = BMW.vfeather;
    const tt = Math.min(ax / BMW.span, 1.4), tb = Math.min(ax / BMW.span, 1);
    // oben: innen (w 0) die gerade Linie mit kurzem Saum, außen (w 1) die gebogene mit langem
    const w = smooth(BMW.flat, BMW.round, ax), mix = (a, b) => a + (b - a) * w;
    // unter "200" und "5" (385 bis 520 px neben der Mitte) beginnt sie tiefer, die Ziffern bleiben ganz
    const dg = BMW.digit, low = dg[4] * smooth(dg[0], dg[1], ax) * (1 - smooth(dg[2], dg[3], ax));
    const y0 = mix(BMW.flatTop, BMW.top + BMW.topRise * tt * tt) + low, y1 = mix(BMW.flatTop + BMW.flatFeather, BMW.top + BMW.topRise * tt * tt + fv);
    // seitlich: Anteil des Saums innen an der Randlinie (senkrecht zu ihr gemessen), ausklingend; in der unteren Hälfte
    // überall der lange Saum
    const ts = Math.max(0, Math.min(1, (e[0] - ax) * e[1] / (sy < 360 ? mix(BMW.featherTop, BMW.feather) : BMW.feather))), side = 1 - Math.pow(1 - ts, BMW.ease);
    const top = smooth(y0, y1, sy), bot = smooth(0, fv, BMW.bottom - BMW.bottomFall * tb * tb - sy);
    const c = side * top * bot;
    return c <= 0.002 ? 0 : c;
}
const BM = { v: null };
function bmwMask() { return run(bmwMaskG()); }
function* bmwMaskG() {
    if (BM.v) return BM.v;
    const M = Gm.MAP_RECT, k = MASK.scale, W = Math.ceil(M.w / k), H = Math.ceil(M.h / k);
    const px = Buffer.alloc(W * H);
    for (let j = 0; j < H; j++) {
        const sy = M.y + (j + 0.5) * k;
        for (let i = 0; i < W; i++) px[j * W + i] = Math.round(255 * bmwAt(M.x + (i + 0.5) * k, sy));
        yield;
    }
    BM.v = { w: W, h: H, pixels: px, scale: k };
    return BM.v;
}
/** Deckkraft der Karte (0..1) am Bildschirmpunkt sx, sy (bilinear aus der verkleinerten Maske) */
function mapCover(mm, sx, sy) {
    const M = Gm.MAP_RECT, k = mm.scale, fx = (sx - M.x) / k - 0.5, fy = (sy - M.y) / k - 0.5;
    if (fx < -1 || fy < -1 || fx > mm.w || fy > mm.h) return 0;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
    const at = (x, y) => (x < 0 || y < 0 || x >= mm.w || y >= mm.h ? 0 : mm.pixels[y * mm.w + x]);
    return ((at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v) / 255;
}

/* ---------- große Striche: Kerbe und Linie zur Ziffer ----------
 * Im G42-Foto läuft von der Kerbe in der Innenlinie eine feine hellgraue Linie bis an die Ziffer (hell an der Kerbe,
 * zur Ziffer hin etwas dunkler). */
/** die Linie von der Spitze der Kerbe (tip) zur Ziffer lab: [Anfang, Ende] oder null (Kerbe schon an der Ziffer) */
function lineSeg(tip, lab, h, st) {
    const w = MF.width(lab.label, h, st) / 2 + 4, hh = h / 2 + 4, c = lab.c;
    const dx = c[0] - tip[0], dy = c[1] - tip[1];
    if (Math.abs(dx) <= w && Math.abs(dy) <= hh) return null;
    // Eintritt in das (um 4 px vergrößerte) Ziffernrechteck: dort endet die Linie
    const t = Math.max(Math.abs(dx) > w ? 1 - w / Math.abs(dx) : 0, Math.abs(dy) > hh ? 1 - hh / Math.abs(dy) : 0);
    return [tip, [tip[0] + dx * t, tip[1] + dy * t]];
}
/** Linie zur Ziffer label der Tempo-Skala (Zeichenkoordinaten, wie gauge sie zeichnet) oder null (0, Endwert, keine
 * Linie); shader.accLabel blendet sie mit ihrer Ziffer aus */
function speedLine(label) {
    const t = Gm.speedTicks().filter((x) => x.label === label)[0], l = Gm.labels('speed').filter((x) => x.label === label)[0];
    if (!t || !l || label === '0' || t.f >= 1 - 1e-9) return null;
    const a = Gm.angleOf(t.f, 'speed'), p = Gm.at(a, Gm.rc(a, 'L') - Gm.RIM, 'L'), u = Gm.toPivot(p, 'L');
    return lineSeg(add(p, u, 6.5), l, Gm.LABELS.speed.h, MF.STYLES.scale);
}
function tickLine(S, tip, lab, h, st) {
    const sg = lineSeg(tip, lab, h, st);
    if (!sg) return;                                                      // Kerbe schon an der Ziffer
    const n = 6, end = sg[1];
    for (let i = 0; i < n; i++) {
        const a = [tip[0] + (end[0] - tip[0]) * i / n, tip[1] + (end[1] - tip[1]) * i / n];
        const b = [tip[0] + (end[0] - tip[0]) * (i + 1) / n, tip[1] + (end[1] - tip[1]) * (i + 1) / n];
        S.line(a, b, 2.1, grey(Math.round(205 - 75 * (i + 0.5) / n)));
    }
}

/* ---------- ein großes Instrument ---------- */
function gauge(S, side, o) {
    const right = side === 'R', scale = right ? 'rpm' : 'speed';
    if (o.part !== 'top') shade(S, side);
    if (o.part === 'base') return;
    S.polyline(Gm.outline(side), 2.6, WHITE);
    S.polyline(Gm.inline(side), 1.6, grey(232));
    // Endhaken beim Endwert: von der Außenlinie über die Innenlinie hinaus
    const pE = Gm.at(Gm.A1, Gm.rc(Gm.A1, side), side), uE = Gm.toPivot(pE, side);
    S.line(pE, add(pE, uE, Gm.RIM + 6), 2.6, WHITE);

    const ticks = right ? Gm.rpmTicks(o.rpmMax) : Gm.speedTicks();
    const lab = Gm.labels(scale, o.rpmMax), byLabel = {}, LH = right ? Gm.LABELS.rpm.h : Gm.LABELS.speed.h;
    const st = right ? MF.STYLES.rpm : MF.STYLES.scale;
    lab.forEach((l) => { byLabel[l.label] = l; });
    ticks.forEach((t) => {
        if (t.f >= 1 - 1e-9) return;                         // das Ende hat den Haken
        const a = Gm.angleOf(t.f, scale), p = Gm.at(a, Gm.rc(a, side) - Gm.RIM, side), u = Gm.toPivot(p, side);
        if (t.major) {
            // Kerbe: kleines Dreieck an der Innenlinie, Spitze nach innen; dazu der graue Streifen
            const n = [-u[1], u[0]], tip = add(p, u, 6.5);
            S.fill([add(p, n, 4.2), add(p, n, -4.2), tip], WHITE);
            // zur 0 keine Linie: dort ruht der Zeiger (und rechts stünde sie im "1/min x1000")
            if (byLabel[t.label] && t.label !== '0') tickLine(S, tip, byLabel[t.label], LH, st);
        } else {
            S.line(add(p, u, -0.5), add(p, u, 6.5), 2.2, WHITE);
        }
    });
    // Skalenziffern an den gemessenen Stellen (andere Drehzahlskalen: dazwischen eingeschoben, Gm.labels)
    lab.forEach((l) => S.mtext(l.label, l.c[0], l.c[1] + LH / 2, LH, '#ffffff', Object.assign({ align: 'center' }, st)));
    if (right && o.colour) rpmZone(S, o);
}
/** gelber / roter Bereich der Drehzahl zwischen Außen- und Innenlinie, in Viertel-Segmenten */
function zoneSegs(o) {
    const side = 'R', out = [];
    for (let q = Math.round((o.redline - 0.25) * 4); q < o.rpmMax * 4; q++) {
        const v0 = q / 4, v1 = v0 + 0.25, col = v0 < o.redline - 0.24 ? YELLOW : v0 < o.redline ? ORANGE : RED;
        const a0 = Gm.angleOf(v0 / o.rpmMax, 'rpm') - 0.35, a1 = Gm.angleOf(v1 / o.rpmMax, 'rpm') + 0.35, pts = [];
        for (let a = a0; a >= a1; a -= 0.25) pts.push(Gm.at(a, Gm.rc(a, side) - Gm.RIM / 2 - 0.3, side));
        out.push({ pts, col });
    }
    return out;
}
function rpmZone(S, o) { zoneSegs(o).forEach((z) => S.polyline(z.pts, 4.6, z.col)); }
/** alle Punkte des Bereichs (Zeichenkoordinaten, für das Rechteck der Bildebene) */
function rpmZonePts(o) { return [].concat.apply([], zoneSegs(o).map((z) => z.pts)); }

/* ---------- Symbole ---------- */
/* ---------- alles Statische ---------- */
/** Zeichenfeld einer Seite, auf BMWs Bögen eingepasst (geometry.place) */
function sideS(cv, side, o) {
    const t = Gm.place(side, o);
    return scaled(cv, o.k * t.s, o.ox + o.k * t.tx, o.oy + o.k * t.ty);
}
function draw(cv, opts) {
    const o = Object.assign({ k: 1, ox: 0, oy: 0, colour: true, rpmMax: 8, redline: 7, side: 'both' }, opts || {});
    const P = Gm.POS;
    if (o.side !== 'R') {
        const S = sideS(cv, 'L', o);
        if (o.colour && o.part !== 'top') panelDraw(S, 'L');
        gauge(S, 'L', o);
        if (o.part !== 'base') S.text('km/h', P.unitL.x, P.unitL.base, P.unitL.size, GREY, { font: 'label', align: 'center' });
    }
    if (o.side !== 'L') {
        const S = sideS(cv, 'R', o);
        if (o.colour && o.part !== 'top') panelDraw(S, 'R');
        gauge(S, 'R', o);
        // zweizeilig unter der 0 (einzeilig reichte es bis in die freie Mitte)
        if (o.part !== 'base') P.unitR.lines.forEach((t, i) => S.text(t, P.unitR.right, P.unitR.base[i], P.unitR.size, GREY, { font: 'label', align: 'right' }));
    }
    // Emblem (Bildschirmkoordinaten, 1:1): nur wenn gewünscht, in der oberen Ebene
    if (o.emblem && o.part !== 'base' && o.side === 'both') Emblem.draw(scaled(cv, o.k, o.ox, o.oy), o);
}

/**
 * Deckfläche einer Seite (Zeichenkoordinaten): Ring und eigene Seitenfläche bis an BMWs schräge Kante (geometry.coverM).
 * Dort ist die App im Kombi deckend (BMWs eigene Skala, Fläche und Zeiger darunter verschwinden), überall sonst
 * durchsichtig: Digitaltempo, Verkehrszeichen, Tank, Öl, Reichweite, Uhrzeit, Temperatur und alles andere zeigt BMW
 * selbst. FACE_INSET: so breit läuft die Seitenfläche am Ring ins Schwarz aus (dort liegen Ziffern und Zeigerspitzen).
 */
const FACE_INSET = 14;
function coverPolys(side) {
    const T = side === 'R' ? (p) => Gm.mirror(p) : (p) => p;
    // dazu der Keil über BMWs Ruhenadel neben der 0 (seit 1.8.3, geometry.needleM)
    return [Gm.coverM(side).map(T), Gm.needleM().map(T)];
}

/** Graustufen-Maske einer Seite für das Kombi (r8, Größe des Bildschirmrechtecks screenRect): die Deckfläche als
 * Wert 2, die Seitenfläche als Verlauf (bis 60), darüber die statische Zeichnung. Der Shader macht alles ab Wert 1 deckend. */
function mask(side, opts) { return run(maskG(side, opts)); }
function* maskG(side, opts) {
    const o = Object.assign({}, opts);
    const R = Gm.screenRect(side, o).scr;
    const cv = new Canvas(R.w, R.h);
    cv.clear([0, 0, 0, 255]);
    yield;
    const so = Object.assign({}, o, { k: 1, ox: -R.x, oy: -R.y });
    const L = later(cv), S = sideS(L, side, so);
    coverPolys(side).forEach((poly) => S.fill(poly, [2, 2, 2, 255]));
    yield* replay(L);
    yield* panelMaskG(cv, side, o, R);
    draw(L, Object.assign({}, so, { colour: false, side: side }));
    yield* replay(L);
    return { w: R.w, h: R.h, pixels: yield* redOf(cv) };
}

module.exports = { run, later, replay, redOf, maskG, veilG, mapMasksG, bmwMaskG, distAt, segs, insidePoly, insideTest, draw, mask, veil, speedLine, VEIL, PANEL, mapMask, backMask, bmwMask, bmwAt, BMW, mapMasks, mapCover, BACK, mapEdges, MASK, scaled, sideS, rpmZone, rpmZonePts, coverPolys, FACE_INSET, WHITE, GREY, RED, YELLOW, BLUE };
