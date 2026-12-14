#!/usr/bin/env node
'use strict';
/**
 * Eigene Fassung der Kombi-Werkzeuge für die M Kombi (statt der Quelle von Cockpit+).
 *
 * Wendet unsere Änderungen auf einen Checkout von robertnisipeanu/idrive-apps an (Stand: pins.json), aus dem
 * native/build.sh dann die Werkzeuge baut:
 *
 *   cluster-render
 *     - Kartenbild bis 1632 x 720 (statt höchstens 1088 x 480): die Karte ist im Vollbild 1:1 scharf;
 *     - Maske für eine gehostete Karte: host(..., { mask: <Asset> }) mit einem r8-Asset der App auf derselben
 *       Fläche; es liegt über dem Rechteck des Hosts (gestreckt, bilinear) und ist die Deckkraft der Karte
 *       (0 = weg, 255 = ganz da). So schneidet die App die Karte genau auf ihr Innenfenster zu, mit weichem Rand,
 *       und außerhalb bleibt alles, wie es ist. Hello: host_mask_asset 1; der Client im Werkzeug setzt
 *       hostMaskAsset und reicht mask weiter.
 *       Die maskierten Shader entstehen zur Laufzeit aus den unveränderten (main umbenannt, neues main
 *       multipliziert die Deckkraft); die Original-Shader und ihre Prüfsummen bleiben, wie sie sind.
 *   waze-on-cluster
 *     - tex_size 1632 x 720; der Patch der CarPlay-Anzeige meldet dem Handy diese Größe (--res) und einen
 *       sicheren Bereich (--safe) in der Mitte unseres Kartenfensters.
 *
 * Aufruf: node native/patch_tools.js <idrive-apps-Checkout> [--version-only]
 * Wirft, wenn eine Stelle nicht (mehr) so aussieht wie erwartet: dann pins.json nicht ohne Prüfung erhöhen.
 * Mehrfach aufrufen ist ohne Wirkung (jede Stelle wird nur einmal geändert).
 */
const fs = require('fs');
const path = require('path');

const PINS = require('./pins.json');
const TAG = 'M_KOMBI_TOOLS';

function rd(root, rel) { return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'); }   // auch ein Checkout mit CRLF
function wr(root, rel, s) { fs.writeFileSync(path.join(root, rel), s, 'utf8'); }
/** genau eine Stelle ersetzen; schon geändert (Merker marker im Text): nichts tun */
function edit(root, rel, marker, pairs) {
    let s = rd(root, rel);
    if (s.indexOf(marker) >= 0) return false;
    pairs.forEach((p) => {
        const n = s.split(p[0]).length - 1;
        if (n !== 1) throw new Error(rel + ': erwartete Stelle ' + (n ? n + '-mal' : 'nicht') + ' gefunden: ' + JSON.stringify(p[0].slice(0, 90)));
        s = s.replace(p[0], () => p[1]);
    });
    wr(root, rel, s);
    return true;
}
const L = (a) => a.join('\n');

/* ---------------- cluster-render ---------------- */

function mapSize(root) {
    const cr = 'native/cluster-render/';
    edit(root, cr + 'kit/map_geometry.h', 'kMaxMapTexWidth', [[
        'constexpr uint32_t kMapAreaHeight = 480;',
        L(['constexpr uint32_t kMapAreaHeight = 480;',
            '/* ' + TAG + ': a map texture up to 1632x720 (the cluster\'s height, the width between the telltales), shown',
            ' * 1:1 by a host such as the M Kombi\'s full view; on its own the map area still fits it as before. */',
            'constexpr uint32_t kMaxMapTexWidth = 1632;',
            'constexpr uint32_t kMaxMapTexHeight = 720;'])]]);
    edit(root, cr + 'kit/map_geometry.cpp', 'kMaxMapTexWidth', [[
        '    if (tex_w > kMapAreaWidth || tex_h > kMapAreaHeight)\n        return "texture larger than the 1088x480 map area";',
        '    if (tex_w > kMaxMapTexWidth || tex_h > kMaxMapTexHeight)\n        return "texture larger than 1632x720";']]);
    edit(root, cr + 'test/map_upload_test.cpp', '1632x720', [[
        '    ok("larger than the map area is refused", texture_size_error(1090, 480) != nullptr);',
        L(['    ok("1632x720 is a valid texture (' + TAG + ')", texture_size_error(1632, 720) == nullptr);',
            '    ok("larger than 1632x720 is refused", texture_size_error(1636, 720) != nullptr && texture_size_error(1632, 724) != nullptr);'])]]);
}

function hostMask(root) {
    const cr = 'native/cluster-render/';
    // 1. VideoEdge trägt die Maske des Hosts: Asset, sein Puffer in der Szene, das Rechteck des Hosts
    edit(root, cr + 'src/video_layer.h', TAG, [
        [L(['struct VideoEdge {',
            '    uint32_t top = 0, bottom = 0, fade = 0, dim = 0, blur = 0;',
            '    bool on() const { return top || bottom; }',
            '    bool operator==(const VideoEdge &o) const',
            '    {',
            '        return top == o.top && bottom == o.bottom && fade == o.fade && dim == o.dim && blur == o.blur;',
            '    }']),
        L(['struct VideoEdge {',
            '    uint32_t top = 0, bottom = 0, fade = 0, dim = 0, blur = 0;',
            '    /* ' + TAG + ': the host\'s mask (host "mask"): an r8 asset over the host\'s rect, the picture\'s',
            '     * opacity there (outside the rect: none); mask_buf its buffer in the scene, 0: no mask. */',
            '    uint32_t mask = 0;',
            '    int mask_buf = 0;',
            '    Rect mask_rect;',
            '    bool on() const { return top || bottom; }',
            '    bool masked() const { return mask_buf != 0 && mask_rect.w && mask_rect.h; }',
            '    bool operator==(const VideoEdge &o) const',
            '    {',
            '        return top == o.top && bottom == o.bottom && fade == o.fade && dim == o.dim && blur == o.blur &&',
            '               mask == o.mask && mask_buf == o.mask_buf && mask_rect == o.mask_rect;',
            '    }'])],
        ['    bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect);',
            L(['    bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas = 0, int mask_block = 0);',
                '    /* ' + TAG + ': drawn through the mask effects (set_edge with a mask and both of them) */',
                '    bool masked() const { return masked_; }'])],
        ['    void make_edge_quads();\n    void drop_edge_quads();',
            L(['    void make_edge_quads();',
                '    void drop_edge_quads();',
                '    /* ' + TAG + ': the mask effects, and whether the picture\'s quads are made with them */',
                '    int mask_fx_[2] = {0, 0};',
                '    bool masked_ = false;',
                '    bool mask_quad(Graph *g, int q);',
                '    void mask_uniforms();',
                '    void remake_quads();'])]
    ]);

    // 2. VideoLayer: Quads mit den Masken-Effekten, Uniforms, neu anlegen beim Wechsel, nie verdeckend
    edit(root, cr + 'src/video_layer.cpp', TAG, [
        ['    if (g_ && s.drawn && opaque_ && s.opacity * s.fade >= 1.0f && !s.turned)',
            '    if (g_ && s.drawn && opaque_ && s.opacity * s.fade >= 1.0f && !s.turned && !masked_)   /* ' + TAG + ': masked, it covers nothing */'],
        [L(['    atlas_quad_ = g->quad(atlas_effect_, drawn_params().rect);',
            '    return atlas_quad_ && g->turn(atlas_quad_, drawn_params().turn()) && g->texture(atlas_quad_, "u_image", atlas_buf_) &&',
            '           g->uniform(atlas_quad_, "u_size", size, 2) && g->uniform(atlas_quad_, "u_opacity", &zero, 1) &&',
            '           g->show(atlas_quad_, false) && g->order(atlas_quad_, order_);']),
        L(['    atlas_quad_ = g->quad(masked_ ? mask_fx_[0] : atlas_effect_, drawn_params().rect);',
            '    return atlas_quad_ && g->turn(atlas_quad_, drawn_params().turn()) && g->texture(atlas_quad_, "u_image", atlas_buf_) &&',
            '           g->uniform(atlas_quad_, "u_size", size, 2) && g->uniform(atlas_quad_, "u_opacity", &zero, 1) &&',
            '           g->show(atlas_quad_, false) && g->order(atlas_quad_, order_) && mask_quad(g, atlas_quad_);'])],
        [L(['    block_quad_ = g->quad(block_effect_, drawn_params().rect);',
            '    return block_quad_ && g->turn(block_quad_, drawn_params().turn()) && g->texture(block_quad_, "u_image", block_buf_[0]) &&',
            '           (!dictionary_ || g->uniform(block_quad_, "u_indexed", &zero, 1)) &&',
            '           g->uniform(block_quad_, "u_size", size, 2) && g->uniform(block_quad_, "u_opacity", &zero, 1) &&',
            '           g->show(block_quad_, false) && g->order(block_quad_, order_ + 1);',
            '}']),
        L(['    block_quad_ = g->quad(masked_ ? mask_fx_[1] : block_effect_, drawn_params().rect);',
            '    return block_quad_ && g->turn(block_quad_, drawn_params().turn()) && g->texture(block_quad_, "u_image", block_buf_[0]) &&',
            '           (!dictionary_ || g->uniform(block_quad_, "u_indexed", &zero, 1)) &&',
            '           g->uniform(block_quad_, "u_size", size, 2) && g->uniform(block_quad_, "u_opacity", &zero, 1) &&',
            '           g->show(block_quad_, false) && g->order(block_quad_, order_ + 1) && mask_quad(g, block_quad_);',
            '}',
            '',
            '/* ' + TAG + ': a masked quad samples the mask at its place in the host\'s rect (u_mq: the quad\'s rect in',
            ' * the host\'s, as fractions of it: x, y, w, h). Unmasked: nothing to do. */',
            'bool VideoLayer::mask_quad(Graph *g, int q)',
            '{',
            '    if (!masked_)',
            '        return true;',
            '    const Rect &r = drawn_params().rect, &m = edge_.mask_rect;',
            '    const float mq[4] = {(float)(r.x - m.x) / m.w, (float)(r.y - m.y) / m.h, (float)r.w / m.w, (float)r.h / m.h};',
            '    return g->texture(q, "u_hmask", edge_.mask_buf) && g->uniform(q, "u_mq", mq, 4);',
            '}',
            '',
            'void VideoLayer::mask_uniforms()',
            '{',
            '    if (!g_ || !masked_)',
            '        return;',
            '    if (atlas_quad_) mask_quad(g_, atlas_quad_);',
            '    if (block_quad_) mask_quad(g_, block_quad_);',
            '}',
            '',
            '/* The picture\'s quads made again with the effects masked_ says (the buffers stay); a mask effect',
            ' * the renderer refuses: unmasked again. */',
            'void VideoLayer::remake_quads()',
            '{',
            '    if (!g_)',
            '        return;',
            '    const bool atlas = atlas_buf_ != 0, blocks = block_buf_[0] != 0;',
            '    if (atlas_quad_) g_->drop_quad(atlas_quad_);',
            '    if (block_quad_) g_->drop_quad(block_quad_);',
            '    atlas_quad_ = block_quad_ = 0;',
            '    bool good = (!atlas || make_atlas_quads(g_)) && (!blocks || make_block_quads(g_));',
            '    if (!good && masked_) {',
            '        masked_ = false;',
            '        if (atlas_quad_) g_->drop_quad(atlas_quad_);',
            '        if (block_quad_) g_->drop_quad(block_quad_);',
            '        atlas_quad_ = block_quad_ = 0;',
            '        good = (!atlas || make_atlas_quads(g_)) && (!blocks || make_block_quads(g_));',
            '    }',
            '    if (blocks && block_quad_ && block_bank_)',
            '        bank_quads(block_buf_[block_bank_]);',
            '    show_quads(blocks_shown_);',
            '    set_opacity();',
            '}'])],
        [L(['bool VideoLayer::set_edge(const VideoEdge &e, int atlas_effect, int block_effect)',
            '{',
            '    if (e == edge_ && (!e.on() || (atlas_effect == edge_fx_[0] && block_effect == edge_fx_[1])))',
            '        return false;',
            '    edge_ = e;',
            '    edge_fx_[0] = atlas_effect;',
            '    edge_fx_[1] = block_effect;',
            '    if (g_) {',
            '        drop_edge_quads();',
            '        make_edge_quads();',
            '    }',
            '    return true;',
            '}']),
        L(['bool VideoLayer::set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas, int mask_block)',
            '{',
            '    /* the indexed map blocks (upstream\'s 1088x480 map, map_upload.h) have no masked shader: unmasked */',
            '    const bool want = e.masked() && mask_atlas && mask_block && g_ && !dictionary_;',
            '    if (e == edge_ && want == masked_ && (!e.on() || (atlas_effect == edge_fx_[0] && block_effect == edge_fx_[1])))',
            '        return false;',
            '    const bool remask = want != masked_ || (want && (e.mask_buf != edge_.mask_buf || mask_atlas != mask_fx_[0] ||',
            '                                                     mask_block != mask_fx_[1]));',
            '    const bool edge_changed = e.top != edge_.top || e.bottom != edge_.bottom || e.fade != edge_.fade ||',
            '                              e.dim != edge_.dim || e.blur != edge_.blur || atlas_effect != edge_fx_[0] ||',
            '                              block_effect != edge_fx_[1];',
            '    edge_ = e;',
            '    edge_fx_[0] = atlas_effect;',
            '    edge_fx_[1] = block_effect;',
            '    mask_fx_[0] = mask_atlas;',
            '    mask_fx_[1] = mask_block;',
            '    if (g_) {',
            '        if (remask) {',
            '            masked_ = want;',
            '            remake_quads();',
            '        } else {',
            '            mask_uniforms();',
            '        }',
            '        if (edge_changed || remask) {',
            '            drop_edge_quads();',
            '            make_edge_quads();',
            '        }',
            '    }',
            '    return true;',
            '}'])],
        ['    blocks_shown_ = parked_ = false;\n    drawn_ = false;\n    refine_due_ms_ = -1;\n    staged_ = Staged();',
            L(['    blocks_shown_ = parked_ = false;',
                '    /* ' + TAG + ': the mask\'s buffer was the old scene\'s; arrange gives the new one */',
                '    masked_ = false;',
                '    edge_.mask_buf = 0;',
                '    drawn_ = false;',
                '    refine_due_ms_ = -1;',
                '    staged_ = Staged();'])],
        [L(['    if (edge_.on() && drawn_params().rect != edge_at_) {   /* the edge\'s quads and blur follow the rect */',
            '        drop_edge_quads();',
            '        make_edge_quads();',
            '    }',
            '    set_opacity();']),
        L(['    if (edge_.on() && drawn_params().rect != edge_at_) {   /* the edge\'s quads and blur follow the rect */',
            '        drop_edge_quads();',
            '        make_edge_quads();',
            '    }',
            '    mask_uniforms();   /* ' + TAG + ': the mask follows the rect */',
            '    set_opacity();'])]
    ]);

    // 3. Compositor: Masken-Effekte (einmal, bei der ersten Maske), Maske aus dem Asset des Hosts
    edit(root, cr + 'src/compositor.h', TAG, [
        ['    int edge_fx_[3] = {};   /* atlas, direct blocks, indexed blocks */\n    bool edge_tried_ = false;\n    bool edge_effects();',
            L(['    int edge_fx_[3] = {};   /* atlas, direct blocks, indexed blocks */',
                '    bool edge_tried_ = false;',
                '    bool edge_effects();',
                '    /* ' + TAG + ': the picture\'s shaders with a host\'s mask, made at the first mask a host asks for */',
                '    int mask_fx_[2] = {0, 0};',
                '    bool mask_tried_ = false;',
                '    bool mask_effects();'])],
        ['struct Host {\n    Rect rect, src;',
            L(['struct Host {',
                '    Rect rect, src;',
                '    /* ' + TAG + ': the host\'s mask, an asset id of the service (0: none) */',
                '    uint32_t mask = 0;'])]
    ]);
    edit(root, cr + 'src/compositor.cpp', TAG, [
        ['    for (int fx : edge_fx_)\n        if (fx) gpu_->drop_effect(fx);',
            L(['    for (int fx : edge_fx_)',
                '        if (fx) gpu_->drop_effect(fx);',
                '    for (int fx : mask_fx_)   /* ' + TAG + ' */',
                '        if (fx) gpu_->drop_effect(fx);'])],
        ['    return edge_fx_[0] != 0;\n}',
            L(['    return edge_fx_[0] != 0;',
                '}',
                '',
                '/* ' + TAG + ': a picture shader with a host\'s mask: its main() renamed, a new one multiplies the',
                ' * opacity it wrote by the mask (u_hmask over the host\'s rect, u_mq the quad\'s place in it; outside',
                ' * the rect 0). Both shaders write gl_FragColor once, unpremultiplied. */',
                'static std::string masked_shader(const char *fs)',
                '{',
                '    std::string s(fs);',
                '    const size_t at = s.find("void main()");',
                '    if (at == std::string::npos || s.find("void main()", at + 1) != std::string::npos)',
                '        return std::string();',
                '    s.replace(at, 11, "void crm_picture()");',
                '    /* the picture\'s colour into crm_col (gl_FragColor is only written, never read back) */',
                '    for (size_t p = s.find("gl_FragColor"); p != std::string::npos; p = s.find("gl_FragColor", p + 7))',
                '        s.replace(p, 12, "crm_col");',
                '    const size_t body = s.find("void crm_picture()");',
                '    s.insert(body, "vec4 crm_col;\\nuniform sampler2D u_hmask;\\nuniform vec4 u_mq;\\n");',
                '    s += "\\nvoid main() {\\n    crm_picture();\\n"',
                '         "    vec2 m = u_mq.xy + v_uv * u_mq.zw;\\n"',
                '         "    float k = (m.x < 0.0 || m.y < 0.0 || m.x > 1.0 || m.y > 1.0) ? 0.0 : texture2D(u_hmask, m).r;\\n"',
                '         "    gl_FragColor = vec4(crm_col.rgb, crm_col.a * k);\\n}\\n";',
                '    return s;',
                '}',
                '',
                'bool Compositor::mask_effects()',
                '{',
                '    if (!mask_tried_) {',
                '        mask_tried_ = true;',
                '        static const std::string atlas = masked_shader(crk::kAtlasFragmentShader);',
                '        static const std::string block = masked_shader(crk::kBlockFragmentShader);',
                '        std::string why = atlas.empty() || block.empty() ? "a picture shader without one main()" : "";',
                '        if (why.empty() && !(mask_fx_[0] = gpu_->effect(kQuadVertexShader, atlas.c_str(), &why)))',
                '            log_warn("compositor: no masks for hosts: %s", why.c_str());',
                '        else if (why.empty() && !(mask_fx_[1] = gpu_->effect(kQuadVertexShader, block.c_str(), &why)))',
                '            log_warn("compositor: no masks for hosts\' packed videos: %s", why.c_str());',
                '        else if (!why.empty())',
                '            log_warn("compositor: no masks for hosts: %s", why.c_str());',
                '    }',
                '    return mask_fx_[0] != 0 && mask_fx_[1] != 0;',
                '}'])],
        [L(['                VideoEdge ed = edge_for((int)ti, e);',
            '                if (ed.on() && !edge_effects())',
            '                    ed = VideoEdge();',
            '                auto *video = static_cast<VideoLayer *>(e.layer.get());',
            '                if (video->set_edge(ed, edge_fx_[0], edge_fx_[video->dictionary() ? 2 : 1])) {']),
        L(['                VideoEdge ed = edge_for((int)ti, e);',
            '                if (ed.on() && !edge_effects())',
            '                    ed.top = ed.bottom = 0;   /* ' + TAG + ': the mask stays */',
            '                const bool masks = ed.masked() && mask_effects();',
            '                auto *video = static_cast<VideoLayer *>(e.layer.get());',
            '                if (video->set_edge(ed, edge_fx_[0], edge_fx_[video->dictionary() ? 2 : 1],',
            '                                    masks ? mask_fx_[0] : 0, masks ? mask_fx_[1] : 0)) {'])],
        [L(['            if (!h.shown || !h.edge.on() || x0 < h.rect.x || y0 < h.rect.y || x1 > (int64_t)h.rect.x + h.rect.w ||',
            '                y1 > (int64_t)h.rect.y + h.rect.h)',
            '                continue;',
            '            return clamped(h.edge);',
            '        }',
            '    }',
            '    const LayerHost *lh = layer_hosts_.empty() ? nullptr : layer_host_of(ti, e);',
            '    return lh && lh->host.edge.on() ? clamped(lh->host.edge) : VideoEdge();']),
        L(['            if (!h.shown || !(h.edge.on() || h.mask) || x0 < h.rect.x || y0 < h.rect.y ||',
            '                x1 > (int64_t)h.rect.x + h.rect.w || y1 > (int64_t)h.rect.y + h.rect.h)',
            '                continue;',
            '            return with_mask(h.edge.on() ? clamped(h.edge) : VideoEdge(), h);',
            '        }',
            '    }',
            '    const LayerHost *lh = layer_hosts_.empty() ? nullptr : layer_host_of(ti, e);',
            '    if (!lh)',
            '        return VideoEdge();',
            '    return with_mask(lh->host.edge.on() ? clamped(lh->host.edge) : VideoEdge(), lh->host);'])],
        ['        v.fade = std::min(v.fade, r.h / 2);\n        return v;\n    };',
            L(['        v.fade = std::min(v.fade, r.h / 2);',
                '        return v;',
                '    };',
                '    /* ' + TAG + ': the host\'s mask, while its asset is on this target with a buffer */',
                '    auto with_mask = [&](VideoEdge v, const Host &h) {',
                '        if (!h.mask)',
                '            return v;',
                '        auto a = assets_.find(h.mask);',
                '        if (a == assets_.end() || a->second.asset->target() != ti || !a->second.asset->buffer() || !h.rect.w ||',
                '            !h.rect.h)',
                '            return v;',
                '        v.mask = h.mask;',
                '        v.mask_buf = a->second.asset->buffer();',
                '        v.mask_rect = h.rect;',
                '        return v;',
                '    };'])]
    ]);

    // 4. Server: Hello-Merker und das Feld mask (eine Asset-Referenz des Clients)
    edit(root, cr + 'src/server.cpp', TAG, [
        ['                                 {"host_edge", "1"},',
            '                                 {"host_edge", "1"},\n                                 {"host_mask_asset", "1"},   /* ' + TAG + ' */'],
        ['    h.edge.blur = (uint32_t)ev[4];\n',
            L(['    h.edge.blur = (uint32_t)ev[4];',
                '    /* ' + TAG + ': the host\'s mask, an asset of this client (PROTOCOL.md "host", mask) */',
                '    if (j.count("mask")) {',
                '        double mref = 0;',
                '        if (!num(j, "mask", 0, 4294967295.0, &mref, &err)) {',
                '            refuse(err);',
                '            return;',
                '        }',
                '        if (mref) {',
                '            auto ma = c.assets.find((uint32_t)mref);',
                '            if (ma == c.assets.end()) {',
                '                refuse("no such asset for mask");',
                '                return;',
                '            }',
                '            h.mask = ma->second;',
                '        }',
                '    }',
                ''])]
    ]);

    // 5. Client (js): Hello-Merker hostMaskAsset, mask im host-Auftrag
    edit(root, cr + 'js/cluster_render_client.js', TAG, [
        ['            this.hostEdge = ev.host_edge === 1;   /* takes a host\'s edge_* */',
            L(['            this.hostEdge = ev.host_edge === 1;   /* takes a host\'s edge_* */',
                '            this.hostMaskAsset = ev.host_mask_asset === 1;   /* ' + TAG + ': takes a host\'s mask (an r8 asset) */'])],
        ['        if (opts.edge_top || opts.edge_bottom)\n',
            L(['        if (opts.mask) m.mask = opts.mask;   /* ' + TAG + ' */',
                '        if (opts.edge_top || opts.edge_bottom)',
                ''])]
    ]);

    // 6. Doku
    edit(root, cr + 'PROTOCOL.md', TAG, [[
        'Send them only to a service whose hello has `host_edge` 1 (an older one\nignores them, and draws no edge).',
        L(['Send them only to a service whose hello has `host_edge` 1 (an older one',
            'ignores them, and draws no edge).',
            '',
            '<!-- ' + TAG + ' -->',
            '**Mask (M Kombi tools).** `mask`: an asset of the client (any size, r8',
            'best, sampled as it says) on the target the host draws in, stretched over',
            'the host\'s rect: the hosted picture\'s opacity there (0 none, 255 all);',
            'outside the rect the picture is not drawn. A masked picture covers',
            'nothing beneath it. Only to a service whose hello has `host_mask_asset` 1.'])]]);
}

/* ---------------- waze-on-cluster ---------------- */

function wazeOnCluster(root) {
    const w = 'native/waze-on-cluster/';
    let conf = rd(root, w + 'waze-on-cluster.conf');
    if (conf.indexOf(TAG) < 0) {
        if (!/^tex_size = 1088x480$/m.test(conf)) throw new Error(w + 'waze-on-cluster.conf: tex_size = 1088x480 nicht gefunden');
        conf = conf.replace(/^tex_size = 1088x480$/m, '# ' + TAG + ': 1632x720, the full view of the M Kombi 1:1 (the patch advertises it, --res)\ntex_size = ' + PINS.map.res);
        wr(root, w + 'waze-on-cluster.conf', conf);
    }
    edit(root, w + 'patch/patchd.js', TAG, [
        ['function planArgs(panel, mode) {\n    var args = [\'--panel\', panel];',
            L(['/* ' + TAG + ': the high panel advertises the M Kombi\'s map size and its safe area (the middle of',
                ' * the map window between the dials), as tex_size in waze-on-cluster.conf. */',
                'var MK_RES = ' + JSON.stringify(PINS.map.res) + ', MK_SAFE = ' + JSON.stringify(PINS.map.safe) + ';',
                'function mkArgs(args) {',
                '    if (!Array.isArray(args) || args.indexOf(\'high\') < 0) return args;',
                '    var out = [];',
                '    for (var i = 0; i < args.length; i++) {',
                '        if (args[i] === \'--res\' || args[i] === \'--safe\') { i++; continue; }',
                '        out.push(args[i]);',
                '    }',
                '    return out.concat([\'--res\', MK_RES, \'--safe\', MK_SAFE]);',
                '}',
                'function planArgs(panel, mode) {',
                '    var args = [\'--panel\', panel];',
                '    if (panel === \'high\') args.push(\'--res\', MK_RES, \'--safe\', MK_SAFE);'])],
        ['        var keep = rec && rec.enabled === true && Array.isArray(rec.args) && rec.args.length ? rec.args : null;',
            '        var keep = rec && rec.enabled === true && Array.isArray(rec.args) && rec.args.length ? mkArgs(rec.args) : null;   /* ' + TAG + ' */']
    ]);
}

/* ---------------- Versionen ---------------- */

/** unsere Version: die von upstream, Patch + 1000 (immer neuer als dieselbe upstream-Reihe) */
function ourVersion(v) {
    const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
    if (!m) throw new Error('Version ' + v);
    return m[1] + '.' + m[2] + '.' + (parseInt(m[3], 10) + 1000);
}

function apply(root) {
    if (!fs.existsSync(path.join(root, 'native/cluster-render/component.json'))) throw new Error(root + ': kein idrive-apps-Checkout');
    mapSize(root);
    hostMask(root);
    wazeOnCluster(root);
    return {
        'cluster-render': ourVersion(JSON.parse(rd(root, 'native/cluster-render/component.json')).version),
        'waze-on-cluster': ourVersion(JSON.parse(rd(root, 'native/waze-on-cluster/component.json')).version)
    };
}

module.exports = { apply, ourVersion, TAG };

if (require.main === module) {
    const root = process.argv[2];
    if (!root) { process.stderr.write('Aufruf: node native/patch_tools.js <idrive-apps-Checkout>\n'); process.exit(2); }
    try {
        process.stdout.write(JSON.stringify(apply(path.resolve(root))) + '\n');
    } catch (e) {
        process.stderr.write('patch_tools: ' + e.message + '\n');
        process.exit(1);
    }
}
