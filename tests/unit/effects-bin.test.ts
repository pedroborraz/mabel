import Gio from 'gi://Gio';
import Gst from 'gi://Gst?version=1.0';
import {test, assert, assertEqual} from '../harness.js';
import {glAvailable, makeGlClip, settle} from '../fixtures/gl.js';
import {ASCII_DEFAULTS, type AsciiSettings} from '../../src/common/ascii.js';
import {EFFECTS_DEFAULTS, effectsChain, type ChainPlan, type EffectsSettings, type ShaderId}
    from '../../src/common/effects.js';
import {EffectsBin} from '../../src/renderer/effects-bin.js';
import {loadShader} from '../../src/renderer/effects/shaders.js';
import {MissingElementError} from '../../src/renderer/sources/source.js';

const ALL_SHADERS: ShaderId[] = ['ascii-bloom', 'ascii', 'pixel', 'halftone', 'crt', 'rain', 'led', 'oil', 'sketch',
    'poster', 'glitch', 'blur-h', 'blur-v', 'dim', 'accent', 'vignette'];

const clipUri = (pattern: string, w = 64, h = 48): string =>
    Gio.File.new_for_path(makeGlClip(`${pattern}-${w}x${h}.webm`, 30, w, h, pattern)).get_uri();

function sinkSize(sink: Gst.Element): string {
    const s = sink.get_static_pad('sink')!.get_current_caps()?.get_structure(0);
    return s ? `${s.get_int('width')[1]}x${s.get_int('height')[1]}` : 'none';
}

/** The plan for a w×h video on a monW×monH monitor, fit 'fill'. */
const planFor = (s: EffectsSettings, w: number, h: number, monW = w, monH = h): ChainPlan =>
    effectsChain(s, [w, h], {monitorW: monW, monitorH: monH, fit: 'fill'});
const ascii = (a: AsciiSettings = ASCII_DEFAULTS): EffectsSettings => ({...EFFECTS_DEFAULTS, style: 'ascii', ascii: a});

function playbinWith(uri: string, sink: Gst.Element, plan: ChainPlan, load = loadShader):
    {p: Gst.Element; fx: EffectsBin} {
    const fx = EffectsBin.create(sink, plan, load);
    const p = Gst.ElementFactory.make('playbin', null)!;
    p.set_property('uri', uri);
    p.set_property('flags', 0x1); // video only
    p.set_property('video-sink', fx.bin);
    return {p, fx};
}

/** The first frame of a w×h clip of `pattern` through the chain of `s` at the same size, as RGBA bytes. */
function renderRgba(pattern: string, w: number, h: number, s: EffectsSettings, load = loadShader): Uint8Array {
    const sink = Gst.parse_bin_from_description('gldownload ! appsink name=out caps=video/x-raw,format=RGBA', true);
    const {p} = playbinWith(clipUri(pattern, w, h), sink, planFor(s, w, h), load);
    try {
        p.set_state(Gst.State.PAUSED);
        assertEqual(settle(p), Gst.State.PAUSED);
        const appsink = sink.get_by_name('out')!;
        const sample = (appsink as unknown as {emit(signal: string): Gst.Sample | null}).emit('pull-preroll')!;
        const [ok, map] = sample.get_buffer()!.map(Gst.MapFlags.READ);
        assert(ok, 'map');
        const copy = new Uint8Array(map.data);
        sample.get_buffer()!.unmap(map);
        return copy;
    } finally {
        p.set_state(Gst.State.NULL);
    }
}

const lumaAt = (px: Uint8Array, w: number, x: number, y: number): number =>
    (px[(y * w + x) * 4] + px[(y * w + x) * 4 + 1] + px[(y * w + x) * 4 + 2]) / 3 / 255;

/** Counts of dark (< 0.1) and bright (> 0.6) pixels: letters on a background have many of both. */
function darkAndBright(px: Uint8Array, w: number, h: number): [number, number] {
    let dark = 0, bright = 0;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const l = lumaAt(px, w, x, y);
            if (l < 0.1)
                dark++;
            else if (l > 0.6)
                bright++;
        }
    }
    return [dark, bright];
}

/** The generated glyph functions of the shader, as {name: number[][]} (one array of floats per glyph). */
function glyphTables(src: string): Record<string, number[][]> {
    const tables: Record<string, number[][]> = {};
    for (const name of ['glyphSmall', 'glyphLarge']) {
        const start = src.indexOf(`float ${name}(`);
        assert(start >= 0, `${name} present`);
        const body = src.slice(start, src.indexOf('\n}', start));
        tables[name] = body.split('\n').filter(l => l.trim().startsWith('if (')).map(l =>
            [...l.replace(/^\s*if \([^)]*\)/, '').matchAll(/return (\d+)\.0;/g)].map(m => Number(m[1])));
    }
    return tables;
}

test('loadShader reads the shipped shaders', () => {
    for (const id of ALL_SHADERS) {
        const src = loadShader(id);
        assert(src.startsWith('#version 100'), `${id} is GLSL 100`);
        assert(src.includes('void main()'), `${id} has a main`);
    }
    assert(loadShader('ascii-bloom').includes('uniform float aspect;'), 'bloom pass aspect uniform');
    const src = loadShader('ascii');
    for (const u of ['cellw', 'cellh', 'bloom', 'dark'])
        assert(src.includes(`uniform float ${u};`), `${u} uniform`);
    assert(src.includes('floor(v_texcoord * res) + 0.5'), 'pixel-centre snap');
    assert(src.includes('// BEGIN GLYPHS') && src.includes('// END GLYPHS'), 'generated block markers');
});

test('glyph tables are well formed', () => {
    const tables = glyphTables(loadShader('ascii'));
    for (const [name, pixelsPerFloat, floats] of [['glyphSmall', 12, 5], ['glyphLarge', 12, 20]] as const) {
        const glyphs = tables[name];
        assertEqual(glyphs.length, 20, `${name} glyph count`);
        let previous = -1;
        glyphs.forEach((parts, i) => {
            assertEqual(parts.length, floats, `${name} glyph ${i} parts`);
            let ink = 0;
            for (const n of parts) {
                assert(Number.isInteger(n) && n >= 0 && n < 2 ** 24, `${name} glyph ${i}: ${n} fits 24 bits`);
                for (let k = 0; k < pixelsPerFloat; k++)
                    ink += Math.floor(n / 4 ** k) % 4;
            }
            if (i === 0)
                assertEqual(ink, 0, `${name} starts with an empty glyph`);
            assert(ink >= previous, `${name} glyph ${i} has no less ink than the one before`);
            previous = ink;
        });
    }
});

test('EffectsBin renders at the geometry size after a READY cycle', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const open = effectsChain(ascii(), null, {monitorW: 128, monitorH: 96, fit: 'fill'});
    const {p, fx} = playbinWith(clipUri('white'), sink, open);
    try {
        p.set_state(Gst.State.PAUSED);
        assertEqual(settle(p), Gst.State.PAUSED);
        assertEqual(sinkSize(sink), '64x48', 'open caps pass the video size through');
        assertEqual(fx.apply(planFor(ascii(), 64, 48, 128, 96)), true);
        p.set_state(Gst.State.READY);
        p.set_state(Gst.State.PAUSED);
        assertEqual(settle(p), Gst.State.PAUSED);
        assertEqual(sinkSize(sink), '128x96');
    } finally {
        p.set_state(Gst.State.NULL);
    }
});

test('EffectsBin output is characters, not the flat video', () => {
    if (!glAvailable())
        return;
    const [dark, bright] = darkAndBright(
        renderRgba('white', 64, 48, ascii({cellPx: 10, glow: 0, darkCharacters: true})), 64, 48);
    assert(dark > 64 && bright > 64, `glyphs on a background (dark=${dark}, bright=${bright})`);
});

test('large cells use the large glyph table and still draw characters', () => {
    if (!glAvailable())
        return;
    const [dark, bright] = darkAndBright(
        renderRgba('white', 128, 96, ascii({cellPx: 24, glow: 0, darkCharacters: true})), 128, 96);
    assert(dark > 256 && bright > 256, `glyphs on a background (dark=${dark}, bright=${bright})`);
});

test('bloom lights the dark around a bright area', () => {
    if (!glAvailable())
        return;
    // pattern=bar: a white bar about 20 px wide on the left, black elsewhere.
    const w = 256, h = 96;
    const mean = (px: Uint8Array, x0: number, x1: number): number => {
        let sum = 0;
        for (let y = 0; y < h; y++)
            for (let x = x0; x < x1; x++)
                sum += lumaAt(px, w, x, y);
        return sum / ((x1 - x0) * h);
    };
    const withBloom = renderRgba('bar', w, h, ascii({cellPx: 10, glow: 100, darkCharacters: false}));
    const without = renderRgba('bar', w, h, ascii({cellPx: 10, glow: 0, darkCharacters: false}));
    const nearWith = mean(withBloom, 30, 48), nearWithout = mean(without, 30, 48);
    assert(nearWith > nearWithout + 0.01, `halo next to the bar (${nearWith} vs ${nearWithout})`);
    const farWith = mean(withBloom, 120, 256), farWithout = mean(without, 120, 256);
    assert(farWith < 0.02 && farWithout < 0.02, `black far from the bar (${farWith}, ${farWithout})`);
});

test('the shader reads the right grid texel when the size divides exactly into cells', () => {
    if (!glAvailable())
        return;
    // 1920/6 and 1080/10 are exact: a GPU may compute width / cellw through an approximate reciprocal and get
    // 319.99998, so a floor() there would see 319 cells and sample the wrong texels. The same shader with the
    // values compiled in as constants is the reference.
    const s = ascii({cellPx: 10, glow: 50, darkCharacters: false});
    const constants = (id: ShaderId): string => id !== 'ascii' ? loadShader(id) : loadShader(id)
        .replace('uniform float cellw;', '#define cellw 6.0').replace('uniform float cellh;', '#define cellh 10.0')
        .replace('uniform float bloom;', '#define bloom 0.45').replace('uniform float dark;', '#define dark 0.0');
    const viaUniforms = renderRgba('smpte', 1920, 1080, s);
    const reference = renderRgba('smpte', 1920, 1080, s, constants);
    let differing = 0;
    for (let i = 0; i < viaUniforms.length; i += 4) {
        if (Math.abs(viaUniforms[i] - reference[i]) + Math.abs(viaUniforms[i + 1] - reference[i + 1]) +
            Math.abs(viaUniforms[i + 2] - reference[i + 2]) > 24)
            differing++;
    }
    assert(differing < 1920 * 1080 / 1000, `${differing} pixels differ from the constant-compiled shader`);
});

test('EffectsBin.create throws MissingElementError for a missing GL element', () => {
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    let err: unknown = null;
    try {
        EffectsBin.create(sink, planFor(ascii(), 64, 48), () => 'void main() {}',
            (name: string) => (name === 'glshader' ? null : Gst.ElementFactory.make(name, null)));
    } catch (e) {
        err = e;
    }
    assert(err instanceof MissingElementError, String(err));
    assertEqual((err as MissingElementError).element, 'glshader');
});

test('EffectsBin names its shader elements', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const a = EffectsBin.create(sink, planFor(ascii(), 64, 48));
    assert(a.bin.get_by_name('mabel-ascii') !== null);
    assert(a.bin.get_by_name('mabel-ascii-bloom') !== null);
    const b = EffectsBin.create(Gst.ElementFactory.make('fakesink', null)!,
        planFor({...EFFECTS_DEFAULTS, style: 'oil', blur: {on: true, radius: 30}}, 64, 48));
    for (const id of ['mabel-oil', 'mabel-blur-h', 'mabel-blur-v'])
        assert(b.bin.get_by_name(id) !== null, id);
    assertEqual(b.structure, 'scale,oil,scale,scale,blur-h,blur-v,scale');
});

test('the bloom pass outputs twice the grid width: the grid, then the halo', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const plan = planFor(ascii(), 128, 96);
    const {p, fx} = playbinWith(clipUri('white', 128, 96), sink, plan);
    try {
        p.set_state(Gst.State.PAUSED);
        assertEqual(settle(p), Gst.State.PAUSED);
        const caps = fx.bin.get_by_name('mabel-ascii-bloom')!.get_static_pad('src')!.get_current_caps()!
            .get_structure(0);
        const bloom = plan.steps.find(s => s.kind === 'shader' && s.shader === 'ascii-bloom')!.size!;
        assertEqual(`${caps.get_int('width')[1]}x${caps.get_int('height')[1]}`, `${bloom[0]}x${bloom[1]}`);
        assertEqual(sinkSize(sink), '128x96');
    } finally {
        p.set_state(Gst.State.NULL);
    }
});

test('structure mismatch throws on apply', () => {
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const fx = EffectsBin.create(sink, planFor({...EFFECTS_DEFAULTS, style: 'crt'}, 64, 48));
    let threw = false;
    try {
        fx.apply(planFor({...EFFECTS_DEFAULTS, style: 'pixel'}, 64, 48));
    } catch {
        threw = true;
    }
    assert(threw, 'a different structure must be rebuilt, not applied');
});

test('apply reports size changes only', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const crt = (curvature: number): EffectsSettings => ({...EFFECTS_DEFAULTS, style: 'crt',
        crt: {curvature, scanlines: 60}});
    const fx = EffectsBin.create(sink, planFor(crt(50), 64, 48));
    assertEqual(fx.apply(planFor(crt(10), 64, 48)), false, 'uniform only');
    assertEqual(fx.apply(planFor(crt(10), 64, 48, 128, 96)), true, 'new monitor size');
});

test('half-resolution chain outputs screen size', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const plan = planFor({...EFFECTS_DEFAULTS, style: 'oil', blur: {on: true, radius: 30}}, 128, 96);
    const {p, fx} = playbinWith(clipUri('smpte', 128, 96), sink, plan);
    try {
        p.set_state(Gst.State.PAUSED);
        assertEqual(settle(p), Gst.State.PAUSED);
        assertEqual(sinkSize(sink), '128x96');
        const caps = fx.bin.get_by_name('mabel-oil')!.get_static_pad('src')!.get_current_caps()!.get_structure(0);
        assertEqual(`${caps.get_int('width')[1]}x${caps.get_int('height')[1]}`, '64x48');
    } finally {
        p.set_state(Gst.State.NULL);
    }
});

test('an empty plan links the sink directly', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const plan = planFor(EFFECTS_DEFAULTS, 64, 48);
    assertEqual(plan.steps.length, 0);
    const {p} = playbinWith(clipUri('white'), sink, plan);
    try {
        p.set_state(Gst.State.PAUSED);
        assertEqual(settle(p), Gst.State.PAUSED);
        assertEqual(sinkSize(sink), '64x48');
    } finally {
        p.set_state(Gst.State.NULL);
    }
});

test('resizes tells in advance whether apply would change a size, and changes nothing', () => {
    if (!glAvailable())
        return;
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    const fx = EffectsBin.create(sink, planFor({...EFFECTS_DEFAULTS, style: 'crt'}, 64, 48));
    const bigger = planFor({...EFFECTS_DEFAULTS, style: 'crt'}, 64, 48, 128, 96);
    assertEqual(fx.resizes(bigger), true);
    assertEqual(fx.resizes(bigger), true, 'asking twice changes nothing');
    assertEqual(fx.apply(bigger), true);
    assertEqual(fx.resizes(bigger), false);
});
