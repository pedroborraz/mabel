import Gst from 'gi://Gst?version=1.0';
import {test, assert, assertEqual} from '../harness.js';
import {glAvailable} from '../fixtures/gl.js';
import {EFFECTS_DEFAULTS, effectsChain, type EffectsSettings, type ShaderId} from '../../src/common/effects.js';
import {loadShader} from '../../src/renderer/effects/shaders.js';

const W = 64;
const H = 48;
const IDS: ShaderId[] = ['pixel', 'halftone', 'crt', 'rain', 'led', 'oil', 'sketch', 'poster', 'glitch', 'blur-h',
    'blur-v', 'adjust'];

/** Settings that put `id` in the chain, everything else at its default. */
function settingsFor(id: ShaderId): EffectsSettings {
    const on = (key: 'blur' | 'dim'): EffectsSettings =>
        ({...EFFECTS_DEFAULTS, [key]: {...EFFECTS_DEFAULTS[key], on: true}});
    if (id === 'blur-h' || id === 'blur-v')
        return on('blur');
    if (id === 'adjust')
        return on('dim');
    return {...EFFECTS_DEFAULTS, style: id as EffectsSettings['style']};
}

/** The first frame of a SMPTE test pattern through `fragment` (null = the pattern itself), as RGBA bytes. */
function render(fragment: string | null, uniforms: string): Uint8Array {
    const p = Gst.parse_launch(`videotestsrc num-buffers=1 pattern=smpte ! video/x-raw,width=${W},height=${H},format=RGBA ` +
        `${fragment ? '! glupload ! glcolorconvert ! glshader name=fx ! gldownload ' : ''}` +
        '! appsink name=out caps=video/x-raw,format=RGBA') as Gst.Pipeline;
    try {
        const fx = p.get_by_name('fx');
        if (fx && fragment) {
            fx.set_property('fragment', fragment);
            const parsed = Gst.Structure.from_string(uniforms) as unknown;
            fx.set_property('uniforms', Array.isArray(parsed) ? parsed[0] : parsed);
        }
        p.set_state(Gst.State.PAUSED);
        const msg = p.get_bus()!.timed_pop_filtered(10_000_000_000, Gst.MessageType.ASYNC_DONE | Gst.MessageType.ERROR);
        if (!msg || msg.type !== Gst.MessageType.ASYNC_DONE)
            throw new Error(`pipeline failed: ${msg ? msg.parse_error()[0]?.message : 'timeout'}`);
        const sample = (p.get_by_name('out') as unknown as {emit(signal: string): Gst.Sample}).emit('pull-preroll');
        const [ok, map] = sample.get_buffer()!.map(Gst.MapFlags.READ);
        assert(ok, 'map');
        const copy = new Uint8Array(map.data);
        sample.get_buffer()!.unmap(map);
        return copy;
    } finally {
        p.set_state(Gst.State.NULL);
    }
}

for (const id of IDS) {
    test(`${id} compiles and changes the image`, () => {
        if (!glAvailable())
            return;
        const plan = effectsChain(settingsFor(id), [W, H], {monitorW: W, monitorH: H, fit: 'fill'});
        const step = plan.steps.find(s => s.kind === 'shader' && s.shader === id);
        assert(step && step.kind === 'shader', `${id} in the plan`);
        const plain = render(null, '');
        const out = render(loadShader(id), step.uniforms);
        assertEqual(out.length, plain.length);
        assert(out.some(b => b !== 0), `${id} output is all zero`);
        assert(out.some((b, i) => b !== plain[i]), `${id} output equals the input`);
    });
}

test('adjust with everything off returns the input', () => {
    if (!glAvailable())
        return;
    const plan = effectsChain({...EFFECTS_DEFAULTS, style: 'crt'}, [W, H], {monitorW: W, monitorH: H, fit: 'fill'});
    const step = plan.steps.find(s => s.kind === 'shader' && s.shader === 'adjust');
    assert(step && step.kind === 'shader', 'adjust in the plan');
    const plain = render(null, '');
    const out = render(loadShader('adjust'), step.uniforms);
    assertEqual(out.length, plain.length);
    const worst = out.reduce((m, b, i) => Math.max(m, Math.abs(b - plain[i])), 0);
    assert(worst <= 1, `adjust off changes the image by up to ${worst}`);
});

test('glyph blocks are identical', () => {
    const block = (src: string): string => src.slice(src.indexOf('// BEGIN GLYPHS'),
        src.indexOf('// END GLYPHS'));
    const ascii = block(loadShader('ascii'));
    assert(ascii.length > 100, 'ascii glyph block present');
    assertEqual(block(loadShader('rain')), ascii);
});
