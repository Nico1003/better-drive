'use strict';
/**
 * M Kombi – Startanimation beim Erscheinen der M-Anzeige.
 *
 *   'full' (nur im Stand): beide Zeiger laufen einmal bis zum Skalenende und zurück auf den echten Wert (wie beim
 *          Motorstart der M-Modelle), oben blitzt das Drehzahlband rot (Schaltblitz); dazu das Logo.
 *   'logo': nur das Emblem oben in der Mitte zoomt auf, blendet ein, ein Lichtreflex läuft darüber.
 * Das Logo bleibt in seinem Rechteck (Emblem.box): die freie Mitte darunter wird nie berührt.
 *
 *   T                       Zeiten (ms)
 *   sweep(t, live)          -> Anteil der Skala 0..1 zur Zeit t (ms seit Start); live: echter Anteil, zu dem es zurückgeht;
 *                              null, wenn der Zeigerausschlag vorbei ist
 *   logoFrame(e, t)         -> RGBA-Puffer (e.w x e.h) des Emblems zur Zeit t; zum Schluss genau e.pixels
 *   logoFrames(e)           -> alle Bilder des Logos (je T.frame ms), einmal gerechnet
 *   logoFramesG(e)          dasselbe als Generator (seit 1.9.7): yield alle ROWS Zeilen, Ergebnis als return-Wert (danach
 *                           wie logoFrames im Speicher); cluster.js rechnet damit in Zeitscheiben
 *   logoReady(e)            -> die Bilder, wenn schon gerechnet, sonst null
 *
 * Node 8: nur Buffer.
 */
const T = { up: 620, hold: 160, down: 640, logo: 1300, frame: 50 };
T.sweep = T.up + T.hold + T.down;
T.total = Math.max(T.sweep, T.logo);

const clamp = (x) => Math.max(0, Math.min(1, x));
const inOut = (x) => { x = clamp(x); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
const outCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);

function sweep(t, live) {
    if (t >= T.sweep) return null;
    if (t < T.up) return inOut(t / T.up);
    if (t < T.up + T.hold) return 1;
    return 1 + ((live || 0) - 1) * inOut((t - T.up - T.hold) / T.down);
}

/**
 * Ein Bild des Logos: einblenden und von 82 % auf 100 % wachsen (bis 45 % der Zeit), dann ein schräger Lichtreflex
 * von links nach rechts (35 % bis 85 %); nur auf den sichtbaren Teilen des Logos.
 */
function logoFrame(e, t) {
    const g = logoFrameG(e, t);
    let r;
    do r = g.next(); while (!r.done);
    return r.value;
}
const ROWS = 8;     // so viele Zeilen je Stück (logoFrameG)
function* logoFrameG(e, t) {
    const u = t / T.logo;
    if (u >= 1) return e.pixels;
    const W = e.w, H = e.h, src = e.pixels, out = Buffer.alloc(W * H * 4);
    const a = outCubic(u / 0.45), s = 0.82 + 0.18 * outCubic(u / 0.45);
    const cx = W / 2, cy = H / 2;
    const sw = clamp((u - 0.35) / 0.5), shineX = -0.35 * W + sw * 1.7 * W, shineOn = u > 0.35 && u < 0.85;
    const at = (x, y, c) => src[(y * W + x) * 4 + c];
    for (let y = 0; y < H; y++) {
        if (y && y % ROWS === 0) yield;
        for (let x = 0; x < W; x++) {
            // Quelle (bilinear) zum skalierten Bild
            const sx = cx + (x + 0.5 - cx) / s - 0.5, sy = cy + (y + 0.5 - cy) / s - 0.5;
            const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
            let r = 0, g = 0, b = 0, al = 0;
            for (let k = 0; k < 4; k++) {
                const xx = x0 + (k & 1), yy = y0 + (k >> 1);
                if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
                const w = ((k & 1) ? fx : 1 - fx) * ((k >> 1) ? fy : 1 - fy), aa = at(xx, yy, 3) * w;
                r += at(xx, yy, 0) * aa; g += at(xx, yy, 1) * aa; b += at(xx, yy, 2) * aa; al += aa;
            }
            const i = (y * W + x) * 4;
            if (al <= 0) continue;
            r /= al; g /= al; b /= al;
            if (shineOn) {
                // schräger Streifen (Neigung wie die M-Streifen), weich, 14 px breit
                const d = Math.abs(x - shineX - (H - y) * 0.45), k = Math.max(0, 1 - d / 14) * 0.85;
                r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k;
            }
            out[i] = Math.round(r); out[i + 1] = Math.round(g); out[i + 2] = Math.round(b);
            out[i + 3] = Math.round(Math.min(255, al) * a);
        }
    }
    return out;
}

let cache = null;
function logoFrames(e) {
    const g = logoFramesG(e);
    let r;
    do r = g.next(); while (!r.done);
    return r.value;
}
function* logoFramesG(e) {
    if (cache && cache.e === e) return cache.list;
    const list = [];
    for (let t = 0; t < T.logo; t += T.frame) { list.push(yield* logoFrameG(e, t)); yield; }
    list.push(e.pixels);
    cache = { e, list };
    return list;
}
const logoReady = (e) => (cache && cache.e === e ? cache.list : null);

module.exports = { T, ROWS, sweep, logoFrame, logoFrameG, logoFrames, logoFramesG, logoReady };
