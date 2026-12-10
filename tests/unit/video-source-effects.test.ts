import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gst from 'gi://Gst?version=1.0';
import {test, assert, assertEqual, waitFor} from '../harness.js';
import {glAvailable, makeGlClip} from '../fixtures/gl.js';
import {EFFECTS_DEFAULTS, type EffectsSettings} from '../../src/common/effects.js';
import {EffectsBin} from '../../src/renderer/effects-bin.js';
import {VideoSource} from '../../src/renderer/sources/video.js';
import {MissingElementError, type EffectsTarget, type SourceEvents} from '../../src/renderer/sources/source.js';

const clipUri = Gio.File.new_for_path(makeGlClip('ascii-src.webm', 300, 64, 48, 'ball')).get_uri();
const ASCII_SHADER_NAME = 'mabel-ascii';
const withSettings = (settings: EffectsSettings, fit: 'stretch' | 'fill' = 'stretch'): EffectsTarget =>
    ({settings, monitorW: 128, monitorH: 96, fit});
const target = (glow = 50, cellPx = 8): EffectsTarget => withSettings(
    {...EFFECTS_DEFAULTS, style: 'ascii', ascii: {cellPx, glow, darkCharacters: true}});
const style = (id: EffectsSettings['style'], extra: Partial<EffectsSettings> = {}): EffectsTarget =>
    withSettings({...EFFECTS_DEFAULTS, style: id, ...extra});
const fakeSink = (): Gst.Element => {
    const sink = Gst.ElementFactory.make('fakesink', null)!;
    sink.set_property('sync', true);
    return sink;
};
// Not setTimeout: the rest of the test would run inside that timer's dispatch, where the next pipeline's bus watch
// is not dispatched (its messages only arrive after the test gives up).
const wait = (ms: number): Promise<void> => {
    const until = GLib.get_monotonic_time() + ms * 1000;
    return waitFor(() => GLib.get_monotonic_time() > until, ms + 3000);
};
const stateOf = (s: VideoSource): Gst.State => s.pipeline.get_state(0)[1] ?? Gst.State.VOID_PENDING;
const positionMs = (s: VideoSource): number => {
    const [ok, pos] = s.pipeline.query_position(Gst.Format.TIME);
    return ok ? pos / 1_000_000 : -1;
};
const sinkOf = (s: VideoSource): Gst.Element => (s.pipeline as unknown as {video_sink: Gst.Element}).video_sink;
const outSize = (s: VideoSource): string => {
    const sink = sinkOf(s);
    const real = sink instanceof Gst.Bin ? sink.iterate_sinks().next()[1] as Gst.Element : sink;
    const st = real.get_static_pad('sink')!.get_current_caps()?.get_structure(0);
    return st ? `${st.get_int('width')[1]}x${st.get_int('height')[1]}` : 'none';
};

interface Seen { prerolled: number; errors: string[]; effect: string[] }
function events(seen: Seen): SourceEvents {
    return {
        onError: c => seen.errors.push(c), onDecoder: () => {}, onAudioTrack: () => {}, onAudioLost: () => {},
        onPrerolled: () => seen.prerolled++, onEffectFailed: m => seen.effect.push(m),
    };
}
const fresh = (): Seen => ({prerolled: 0, errors: [], effect: []});

test('the first preroll applies the geometry once', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects(target());
    s.load(clipUri);
    await waitFor(() => seen.prerolled === 1 && outSize(s) === '128x96', 5000);
    await wait(300);
    assertEqual([seen.prerolled, seen.errors.length, seen.effect.length], [1, 0, 0]);
    s.dispose();
});

test('setEffects while paused stays paused at the same position', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.load(clipUri);
    s.play();
    await waitFor(() => positionMs(s) > 300, 5000);
    s.pause();
    await waitFor(() => stateOf(s) === Gst.State.PAUSED, 3000);
    const before = positionMs(s);
    s.setEffects(target());
    await waitFor(() => outSize(s) === '128x96', 5000);
    await wait(300);
    assertEqual(stateOf(s), Gst.State.PAUSED);
    assert(Math.abs(positionMs(s) - before) < 50, `position ${positionMs(s)} vs ${before}`);
    s.setEffects(null);
    await waitFor(() => outSize(s) === '64x48', 5000);
    await wait(300);
    assertEqual(stateOf(s), Gst.State.PAUSED);
    assert(Math.abs(positionMs(s) - before) < 50, `position after off ${positionMs(s)} vs ${before}`);
    s.dispose();
});

test('setEffects while playing keeps playing', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.load(clipUri);
    s.play();
    await waitFor(() => positionMs(s) > 200, 5000);
    s.setEffects(target());
    await waitFor(() => outSize(s) === '128x96' && stateOf(s) === Gst.State.PLAYING, 5000);
    const at = positionMs(s);
    await waitFor(() => positionMs(s) > at + 200, 3000);
    assertEqual(seen.effect.length, 0);
    s.dispose();
});

test('a uniform-only change does not reload', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects(target(50));
    s.load(clipUri);
    await waitFor(() => seen.prerolled === 1 && outSize(s) === '128x96', 5000);
    let changes = 0;
    const id = s.pipeline.get_bus()!.connect('message::state-changed', (_b: Gst.Bus, m: Gst.Message) => {
        if (m.src === s.pipeline)
            changes++;
    });
    s.setEffects(target(100));
    await wait(300);
    s.pipeline.get_bus()!.disconnect(id);
    assertEqual(changes, 0, 'no state change');
    const shader = (sinkOf(s) as Gst.Bin).get_by_name(ASCII_SHADER_NAME)!;
    const uniforms = (shader as unknown as {uniforms: Gst.Structure}).uniforms;
    const bloom = Number(/bloom=\(float\)([0-9.]+)/.exec(uniforms.to_string())?.[1]);
    assert(Math.abs(bloom - 0.9) < 1e-6, uniforms.to_string());
    s.dispose();
});

test('a uniform-only change of another style does not reload either', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects(style('crt'));
    s.load(clipUri);
    await waitFor(() => seen.prerolled === 1 && outSize(s) === '128x96', 5000);
    let changes = 0;
    const id = s.pipeline.get_bus()!.connect('message::state-changed', (_b: Gst.Bus, m: Gst.Message) => {
        if (m.src === s.pipeline)
            changes++;
    });
    s.setEffects(style('crt', {crt: {curvature: 10, scanlines: 60}}));
    await wait(300);
    s.pipeline.get_bus()!.disconnect(id);
    assertEqual(changes, 0, 'no state change');
    const uniforms = ((sinkOf(s) as Gst.Bin).get_by_name('mabel-crt')! as unknown as {uniforms: Gst.Structure})
        .uniforms.to_string();
    assert(Math.abs(Number(/curvature=\(float\)([0-9.]+)/.exec(uniforms)?.[1]) - 0.009) < 1e-6, uniforms);
    s.dispose();
});

test('cell size change while playing reloads at the same position and keeps playing', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects(target());
    s.load(clipUri);
    s.play();
    await waitFor(() => outSize(s) === '128x96' && positionMs(s) > 300, 5000);
    const bigger = target(50, 16);
    await wait(400); // the position fallback must not be a stale query from before this point
    const atChange = positionMs(s);
    s.setEffects(bigger);
    await waitFor(() => stateOf(s) === Gst.State.PLAYING && positionMs(s) >= 0, 5000);
    assert(positionMs(s) >= atChange - 50, `resumed at ${positionMs(s)}, was at ${atChange}`);
    await waitFor(() => positionMs(s) > atChange + 200, 5000);
    const grid = (sinkOf(s) as Gst.Bin).get_by_name(ASCII_SHADER_NAME)!.get_static_pad('sink')!.get_current_caps()!
        .get_structure(0);
    // Cells of 10x16 on 128x96: 12 x 6, so the bloom pass gives 24 x 6.
    assertEqual(`${grid.get_int('width')[1]}x${grid.get_int('height')[1]}`, '24x6');
    assertEqual([seen.errors.length, seen.effect.length], [0, 0]);
    s.dispose();
});

test('a broken shader falls back to plain video', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink, undefined, undefined,
        (sink, plan) => EffectsBin.create(sink, plan, () => 'void main() { this is not glsl }'));
    s.setEffects(target());
    s.load(clipUri);
    s.play();
    await waitFor(() => seen.effect.length === 1, 5000);
    await waitFor(() => positionMs(s) > 300, 5000);
    await wait(200);
    assertEqual([seen.effect.length, seen.errors.length], [1, 0]);
    assert(!(sinkOf(s) instanceof Gst.Bin), 'back to the plain sink');
    // The same target is not retried.
    s.setEffects(target());
    await wait(300);
    assertEqual(seen.effect.length, 1);
    s.dispose();
});

test('a missing GL element falls back at once', async () => {
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink, undefined, undefined,
        () => { throw new MissingElementError('glshader'); });
    s.load(clipUri);
    s.setEffects(target());
    assertEqual(seen.effect.length, 1);
    assert(seen.effect[0].includes('glshader'), seen.effect[0]);
    assert(!(sinkOf(s) instanceof Gst.Bin), 'plain sink');
    s.play();
    await waitFor(() => positionMs(s) > 200, 5000);
    s.dispose();
});

test('setEffects keeps the paintable', async () => {
    if (!glAvailable() || !Gst.ElementFactory.find('gtk4paintablesink'))
        return;
    let s: VideoSource;
    try {
        s = new VideoSource(events(fresh()));
    } catch (e) {
        print(`# SKIP setEffects keeps the paintable: ${e instanceof Error ? e.message : String(e)}`);
        return;
    }
    const before = s.paintable;
    assert(before !== null, 'gtk4paintablesink has a paintable');
    s.load(clipUri);
    s.setEffects(target());
    await wait(500);
    assert(s.paintable === before, 'same paintable after on');
    s.setEffects(null);
    await wait(500);
    assert(s.paintable === before, 'same paintable after off');
    s.dispose();
});


test('loading a video of another shape resizes the chain instead of stretching it', async () => {
    if (!glAvailable())
        return;
    const wide = Gio.File.new_for_path(makeGlClip('ascii-wide.webm', 60, 96, 48, 'ball')).get_uri();
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects({...target(), fit: 'fill'});
    s.load(clipUri);
    await waitFor(() => seen.prerolled === 1 && outSize(s) === '128x96', 5000);
    // 96x48 covering 128x96 keeps its 2:1 shape: 192x96 (the old 128x96 would squash it).
    s.load(wide);
    await waitFor(() => seen.prerolled === 2, 5000);
    await wait(300);
    assertEqual(outSize(s), '192x96');
    assertEqual([seen.errors.length, seen.effect.length], [0, 0]);
    s.dispose();
});

test('two cell size changes in a row size the chain for the last one', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects(target());
    s.load(clipUri);
    s.play();
    await waitFor(() => outSize(s) === '128x96' && positionMs(s) > 200, 5000);
    s.setEffects(target(50, 16));
    s.setEffects(target(50, 12));
    await waitFor(() => stateOf(s) === Gst.State.PLAYING && positionMs(s) >= 0, 5000);
    await wait(500);
    const grid = (sinkOf(s) as Gst.Bin).get_by_name(ASCII_SHADER_NAME)!.get_static_pad('sink')!.get_current_caps()!
        .get_structure(0);
    // Cells of 7x12 on 128x96: 18 x 8, so the bloom pass gives 36 x 8.
    assertEqual(`${grid.get_int('width')[1]}x${grid.get_int('height')[1]}`, '36x8');
    assertEqual([seen.errors.length, seen.effect.length], [0, 0]);
    s.dispose();
});

test('switching structure keeps position and play state', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.load(clipUri);
    s.play();
    await waitFor(() => positionMs(s) > 400, 5000);
    for (const [next, size] of [[target(), '128x96'], [style('crt'), '128x96'], [null, '64x48']] as const) {
        await wait(300);
        const at = positionMs(s);
        s.setEffects(next);
        // Position within 300 ms of where it was (the chain is rebuilt and the clip prepared again at that position).
        await waitFor(() => outSize(s) === size && stateOf(s) === Gst.State.PLAYING && positionMs(s) >= at - 300, 5000);
        assert(positionMs(s) < at + 2000, `position ${positionMs(s)} after a switch at ${at}`);
        const now = positionMs(s);
        await waitFor(() => positionMs(s) > now + 150, 3000);
    }
    assertEqual([seen.errors.length, seen.effect.length], [0, 0]);
    s.dispose();
});

test('loop restart advances the time offset', async () => {
    if (!glAvailable())
        return;
    const shortClip = Gio.File.new_for_path(makeGlClip('effects-loop.webm', 30, 64, 48, 'ball')).get_uri();
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.setEffects(style('rain'));
    s.load(shortClip);
    s.play();
    await waitFor(() => outSize(s) === '128x96' && s.loops >= 1, 8000);
    await wait(200);
    const uniforms = ((sinkOf(s) as Gst.Bin).get_by_name('mabel-rain')! as unknown as {uniforms: Gst.Structure})
        .uniforms.to_string();
    const offset = Number(/timeoffset=\(float\)([0-9.]+)/.exec(uniforms)?.[1]);
    assert(offset >= 0.9, `time offset after a loop: ${uniforms}`);
    s.dispose();
});

test('a failing shader falls back and a new style recovers', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    let glitchBuilds = 0;
    const s = new VideoSource(events(seen), fakeSink, undefined, undefined, (sink, plan) => {
        if (plan.structure.includes('glitch')) {
            glitchBuilds++;
            throw new MissingElementError('glshader');
        }
        return EffectsBin.create(sink, plan);
    });
    s.load(clipUri);
    s.setEffects(style('glitch'));
    assertEqual([seen.effect.length, glitchBuilds], [1, 1]);
    assert(!(sinkOf(s) instanceof Gst.Bin), 'plain sink');
    s.setEffects(style('glitch'));
    assertEqual([seen.effect.length, glitchBuilds], [1, 1], 'the same target is not retried');
    s.setEffects(style('crt'));
    assert(sinkOf(s) instanceof Gst.Bin, 'a new style builds its chain');
    s.play();
    await waitFor(() => outSize(s) === '128x96' && positionMs(s) > 200, 5000);
    assertEqual([seen.effect.length, seen.errors.length], [1, 0]);
    s.dispose();
});

test('nothing active uses the plain sink', async () => {
    if (!glAvailable())
        return;
    const seen = fresh();
    const s = new VideoSource(events(seen), fakeSink);
    s.load(clipUri);
    s.setEffects(style('none'));
    assert(!(sinkOf(s) instanceof Gst.Bin), 'plain sink with nothing active');
    s.setEffects(style('crt'));
    assert(sinkOf(s) instanceof Gst.Bin, 'chain on');
    s.setEffects(style('none'));
    assert(!(sinkOf(s) instanceof Gst.Bin), 'plain sink again');
    s.play();
    await waitFor(() => outSize(s) === '64x48' && positionMs(s) > 200, 5000);
    s.dispose();
});
