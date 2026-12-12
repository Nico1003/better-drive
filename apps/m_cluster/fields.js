'use strict';
/**
 * M Kombi – die vorberechneten Bilder für das Kombi (einmal beim Anlegen, nie je Bild). Gezeichnet mit denselben
 * Bausteinen wie die Vorschau (art.js, view.js), schon auf BMWs Bögen eingepasst und in Bildschirmauflösung, damit das
 * Kombi genau so aussieht:
 *
 *   mask(side, o)        r8: statische Zeichnung, Deckfläche als Wert 2 (art.mask)
 *   band(side, o)        r8: das graue Band in voller Länge, gleichmäßig hell (der Shader gibt es bis zum Zeiger frei
 *                        und rechnet den Anstieg zum Zeiger hin selbst)
 *   veil(side, o)        r8: Deckkraft der Seitenfläche, wenn die Waze-Karte dahinter liegt (art.veil, Shader u_veil)
 *   mapMask(o)           r8: Deckkraft der Karte über Gm.MAP_RECT, halbe Auflösung (art.mapMask, für den Renderer)
 *   backMask(o)          r8: schwarze Unterlage unter der Karte, ebenso (art.backMask, seit 1.7.5)
 *   bmwMask()            r8: Deckkraft der Karte in BMWs Anzeige, ebenso (art.bmwMask, seit 1.8.3, Form seit 1.8.5)
 *   rpmZone(o, lim)      rgba: gelb/roter Bereich der Drehzahl, { w, h, pixels, box } (box = Bildschirm); seit 1.9.0
 *                        immer so groß wie bei kaltem Öl (warm.coldest), gezeichnet ab der Grenze lim (x1000, Warmlauf;
 *                        ohne: o.redline): so kommen beim Warmwerden nur neue Pixel, kein neues Rechteck
 * Die r8-Bilder je Seite haben die Größe von geometry.screenRect(side).scr.
 * make(kind, side, o) (seit 1.9.6): dasselbe als Generator, der nach jeder Zeile oder jedem Zeichenschritt anhält
 * (art.run), für cluster.js zum Rechnen in Zeitscheiben; kind wie im Zwischenspeicher: mask, band, veil, mapmask,
 * backmask, bmwmask. Die Funktionen oben rechnen am Stück, mit denselben Pixeln.
 */
const Gm = require('./geometry');
const Art = require('./art');
const Warm = require('./warm');
const View = require('./view');
const { Canvas } = require('./kit/canvas');

function* r8G(side, o, draw) {
    const R = Gm.screenRect(side, o).scr, cv = new Canvas(R.w, R.h), L = Art.later(cv);
    cv.clear([0, 0, 0, 255]);
    yield;
    draw(Art.sideS(L, side, Object.assign({}, o, { k: 1, ox: -R.x, oy: -R.y })));
    yield* Art.replay(L);
    return { w: R.w, h: R.h, pixels: yield* Art.redOf(cv) };
}
const scaleOf = (side) => (side === 'R' ? 'rpm' : 'speed');

const plain = (m) => ({ w: m.w, h: m.h, pixels: m.pixels });
function* make(kind, side, o) {
    if (kind === 'mask') return yield* Art.maskG(side, o);
    if (kind === 'veil') return yield* Art.veilG(side, o);
    if (kind === 'mapmask') return plain((yield* Art.mapMasksG(o)).map);
    if (kind === 'backmask') return plain((yield* Art.mapMasksG(o)).back);
    if (kind === 'bmwmask') return plain(yield* Art.bmwMaskG());
    if (kind === 'band') return yield* r8G(side, o, (S) => View.band(S, side, Gm.A1, scaleOf(side), true));
    throw new Error('unbekanntes Bild ' + kind);
}
function mask(side, o) { return Art.run(make('mask', side, o)); }
function veil(side, o) { return Art.run(make('veil', side, o)); }
function mapMask(o) { return Art.run(make('mapmask', 'C', o)); }
function backMask(o) { return Art.run(make('backmask', 'C', o)); }
function bmwMask() { return Art.run(make('bmwmask', 'C', {})); }
function band(side, o) { return Art.run(make('band', side, o)); }

/** kleines farbiges Bild: box in Zeichenkoordinaten, gezeichnet eingepasst; box der Rückgabe = Bildschirm */
function rgba(side, box, o, draw) {
    const b = Gm.boxOn(box, side, o), cv = new Canvas(b.w, b.h);
    cv.clear([0, 0, 0, 0]);
    draw(Art.sideS(cv, side, Object.assign({}, o, { k: 1, ox: -b.x, oy: -b.y })));
    return { w: b.w, h: b.h, box: { x: b.x, y: b.y, w: b.w, h: b.h }, pixels: Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length) };
}
/** Rechteck des gelb/roten Bereichs (Zeichenkoordinaten, rechts ungespiegelt) für jede Skala, mit Rand */
function zoneBox(o) {
    const z = Object.assign({ rpmMax: 8, redline: 7 }, o), pts = Art.rpmZonePts(z), M = 5;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.floor(Math.min.apply(null, xs) - M), y0 = Math.floor(Math.min.apply(null, ys) - M);
    return { x: x0, y: y0, w: Math.ceil(Math.max.apply(null, xs) + M) - x0, h: Math.ceil(Math.max.apply(null, ys) + M) - y0 };
}
function rpmZone(o, lim) {
    const z = Object.assign({ rpmMax: 8, redline: 7 }, o), box = zoneBox(Object.assign({}, z, { redline: Warm.coldest(z.redline) }));
    const red = typeof lim === 'number' && lim > 0 ? Math.min(z.redline, lim) : z.redline;
    return rgba('R', box, o, (S) => Art.rpmZone(S, Object.assign({}, z, { redline: red })));
}

module.exports = { make, mask, band, veil, mapMask, backMask, bmwMask, rpmZone, zoneBox };
