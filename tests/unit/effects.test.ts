import {test, assert, assertEqual} from '../harness.js';
import {ASCII_DEFAULTS, asciiFrameTag, asciiGeometry} from '../../src/common/ascii.js';
import {EFFECTS_DEFAULTS, effectsChain, effectsFrameTag, normalizeEffects, serializeEffects, type ChainStep,
    type EffectsSettings} from '../../src/common/effects.js';

const json = (v: unknown): string => JSON.stringify(v);
const target = {monitorW: 1920, monitorH: 1080, fit: 'fill' as const};
const withStyle = (style: EffectsSettings['style'], extra: Partial<EffectsSettings> = {}): EffectsSettings =>
    ({...EFFECTS_DEFAULTS, style, ...extra});
const shaderStep = (steps: ChainStep[], id: string): Extract<ChainStep, {kind: 'shader'}> => {
    const step = steps.find(s => s.kind === 'shader' && s.shader === id);
    assert(step && step.kind === 'shader', `no ${id} step`);
    return step;
};

test('normalize fills defaults and clamps', () => {
    assertEqual(normalizeEffects({}), EFFECTS_DEFAULTS);
    assertEqual(normalizeEffects({pixel: {block: 99}}).pixel.block, 32);
    assertEqual(normalizeEffects({style: 'bogus'}).style, 'none');
    assertEqual(normalizeEffects({crt: {curvature: NaN}}).crt.curvature, EFFECTS_DEFAULTS.crt.curvature);
    assertEqual(normalizeEffects('lixo'), EFFECTS_DEFAULTS);
    assertEqual(normalizeEffects(null), EFFECTS_DEFAULTS);
    assertEqual(normalizeEffects({rain: {color: 'pink'}}).rain.color, 'green');
    assertEqual(normalizeEffects({dim: {on: true, darken: 500}}).dim.darken, 90);
});

test('serialize round-trips', () => {
    const s = withStyle('halftone', {blur: {on: true, radius: 12}, accentRgb: [0.1, 0.2, 0.3]});
    assertEqual(normalizeEffects(JSON.parse(serializeEffects(s))), s);
});

test('nothing active gives an empty chain', () => {
    const plan = effectsChain(EFFECTS_DEFAULTS, [1920, 1080], target);
    assertEqual(plan.steps.length, 0);
    assertEqual(plan.structure, '');
});

test("ascii chain matches today's AsciiBin", () => {
    const plan = effectsChain(withStyle('ascii'), [3840, 2160], target);
    assertEqual(plan.structure, 'scale,scale,scale,scale,scale,ascii-bloom,ascii,adjust');
    const g = asciiGeometry('fill', 3840, 2160, 1920, 1080, ASCII_DEFAULTS.cellPx);
    assertEqual(plan.steps.map(s => s.size), [...g.stages, [g.gridW, g.gridH], [2 * g.gridW, g.gridH],
        [g.outW, g.outH], [g.outW, g.outH]]);
});

test('crt chain is one shader at screen size', () => {
    const plan = effectsChain(withStyle('crt'), [1280, 720], target);
    assertEqual(plan.structure, 'scale,crt,adjust');
    assertEqual(plan.steps.map(s => s.size), [[1920, 1080], [1920, 1080], [1920, 1080]]);
});

test('oil and blur run at half resolution', () => {
    const plan = effectsChain(withStyle('oil', {blur: {on: true, radius: 30}}), [1920, 1080], target);
    assertEqual(plan.structure, 'scale,oil,scale,scale,blur-h,blur-v,scale,adjust');
    assertEqual(plan.steps.map(s => s.size), [[960, 540], [960, 540], [1920, 1080], [960, 540], [960, 540], [960, 540],
        [1920, 1080], [1920, 1080]]);
    assert(shaderStep(plan.steps, 'oil').uniforms.includes('radius=(float)4'), shaderStep(plan.steps, 'oil').uniforms);
    assert(shaderStep(plan.steps, 'blur-h').uniforms.includes('radius=(float)15'),
        shaderStep(plan.steps, 'blur-h').uniforms);
});

test('adjustments follow the fixed order', () => {
    const s = withStyle('none', {blur: {on: true, radius: 30}, dim: {on: true, darken: 45, desaturate: 65},
        accent: {on: true, strength: 100}, vignette: {on: true, strength: 60}});
    assertEqual(effectsChain(s, [1920, 1080], target).structure, 'scale,scale,blur-h,blur-v,scale,adjust');
});

test('light adjustments do not change the structure', () => {
    const structures = new Set<string>();
    for (let bits = 0; bits < 8; bits++) {
        const s = withStyle('crt', {dim: {on: !!(bits & 1), darken: 45, desaturate: 65},
            accent: {on: !!(bits & 2), strength: 100}, vignette: {on: !!(bits & 4), strength: 60}});
        structures.add(effectsChain(s, [1920, 1080], target).structure);
    }
    assertEqual([...structures], ['scale,crt,adjust']);
});

test('adjust is neutral when the light adjustments are off', () => {
    const s = withStyle('crt', {dim: {on: false, darken: 45, desaturate: 65}, accent: {on: false, strength: 100},
        vignette: {on: false, strength: 60}});
    const u = shaderStep(effectsChain(s, [1920, 1080], target).steps, 'adjust').uniforms;
    for (const name of ['darken', 'desaturate', 'accstrength', 'vigstrength'])
        assert(new RegExp(`\\b${name}=\\(float\\)0(,|$)`).test(u), `${name} not neutral: ${u}`);
});

test('style none with only dim keeps a chain', () => {
    const s = withStyle('none', {dim: {on: true, darken: 45, desaturate: 65}});
    assertEqual(effectsChain(s, [1920, 1080], target).structure, 'scale,adjust');
});

test('unknown video size leaves sizes open', () => {
    const s = withStyle('oil', {blur: {on: true, radius: 30}});
    const plan = effectsChain(s, null, target);
    assert(plan.steps.every(step => step.size === null), json(plan.steps));
    assertEqual(plan.structure, effectsChain(s, [1920, 1080], target).structure);
});

test('time offset reaches only the animated shaders', () => {
    const rain = effectsChain(withStyle('rain'), [1920, 1080], target, {timeOffsetS: 12.5});
    assert(shaderStep(rain.steps, 'rain').uniforms.includes('timeoffset=(float)12.5'),
        shaderStep(rain.steps, 'rain').uniforms);
    const crt = effectsChain(withStyle('crt'), [1920, 1080], target, {timeOffsetS: 12.5});
    assert(!shaderStep(crt.steps, 'crt').uniforms.includes('timeoffset'), shaderStep(crt.steps, 'crt').uniforms);
});

test('still freezes animation and tears', () => {
    const plan = effectsChain(withStyle('glitch'), [1920, 1080], target, {still: true});
    const u = shaderStep(plan.steps, 'glitch').uniforms;
    assert(u.includes('still=(float)1') && u.includes('frequency=(float)0') && u.includes('timeoffset=(float)7.3'), u);
});

test('uniform numbers carry no binary noise', () => {
    const s = withStyle('none', {dim: {on: true, darken: 45, desaturate: 65}});
    const u = shaderStep(effectsChain(s, [1920, 1080], target).steps, 'adjust').uniforms;
    assert(u.includes('darken=(float)0.45') && u.includes('desaturate=(float)0.65'), u);
});

test('frame tag keeps the ASCII name', () => {
    assertEqual(effectsFrameTag(withStyle('ascii')), asciiFrameTag(ASCII_DEFAULTS));
    assertEqual(effectsFrameTag(EFFECTS_DEFAULTS), '');
    const pixel = effectsFrameTag(withStyle('pixel'));
    assert(pixel.startsWith('effects '), pixel);
    assertEqual(effectsFrameTag(withStyle('pixel', {crt: {curvature: 5, scanlines: 5}})), pixel);
    assertEqual(effectsFrameTag(withStyle('pixel', {accentRgb: [1, 0, 0]})), pixel);
    const dimTag = effectsFrameTag(withStyle('pixel', {accent: {on: true, strength: 100}}));
    assert(dimTag !== effectsFrameTag(withStyle('pixel', {accent: {on: true, strength: 100}, accentRgb: [1, 0, 0]})));
});
