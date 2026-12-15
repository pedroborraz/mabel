import {ASCII_DEFAULTS, ASCII_HALVINGS, asciiBloomUniforms, asciiFrameTag, asciiGeometry, asciiScreenSize,
    asciiUniforms, normalizeAscii, type AsciiSettings} from './ascii.js';
import type {FitMode} from './fit-mode.js';

export const STYLE_IDS = ['none', 'ascii', 'pixel', 'halftone', 'crt', 'rain', 'led', 'oil', 'sketch', 'poster',
    'glitch'] as const;
export type StyleId = typeof STYLE_IDS[number];
export type ShaderId = 'ascii-bloom' | 'ascii' | 'pixel' | 'halftone' | 'crt' | 'rain' | 'led' | 'oil' | 'sketch' |
    'poster' | 'glitch' | 'blur-h' | 'blur-v' | 'adjust';
export type Rgb = [number, number, number];

export const PIXEL_PALETTES = ['pico8', 'gameboy', 'video'] as const;
export const HALFTONE_INKS = ['mono', 'cmyk'] as const;
export const RAIN_COLORS = ['green', 'amber', 'accent', 'video'] as const;
export const SKETCH_PAPERS = ['light', 'dark'] as const;

export interface EffectsSettings {
    style: StyleId;
    ascii: AsciiSettings;
    pixel: {block: number; palette: typeof PIXEL_PALETTES[number]; dither: boolean};
    halftone: {ink: typeof HALFTONE_INKS[number]; dot: number};
    crt: {curvature: number; scanlines: number};
    rain: {speed: number; color: typeof RAIN_COLORS[number]; cell: number};
    led: {size: number};
    oil: {brush: number};
    sketch: {hatching: number; paper: typeof SKETCH_PAPERS[number]};
    poster: {levels: number; outline: boolean};
    glitch: {frequency: number; intensity: number};
    blur: {on: boolean; radius: number};
    dim: {on: boolean; darken: number; desaturate: number};
    accent: {on: boolean; strength: number};
    vignette: {on: boolean; strength: number};
    accentRgb: Rgb;
}

const rgbFromHex = (hex: number): Rgb => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];

/** libadwaita accent colours by the nick of org.gnome.desktop.interface accent-color. */
export const ACCENT_COLORS: Record<string, Rgb> = {
    blue: rgbFromHex(0x3584e4), teal: rgbFromHex(0x2190a4), green: rgbFromHex(0x3a944a),
    yellow: rgbFromHex(0xc88800), orange: rgbFromHex(0xed5b00), red: rgbFromHex(0xe62d42),
    pink: rgbFromHex(0xd56199), purple: rgbFromHex(0x9141ac), slate: rgbFromHex(0x6f8396),
};

/** Moment (seconds) at which animated styles are frozen in a still frame. */
export const STILL_TIME_S = 7.3;

export const EFFECTS_DEFAULTS: EffectsSettings = {
    style: 'none',
    ascii: {...ASCII_DEFAULTS},
    pixel: {block: 6, palette: 'pico8', dither: true},
    halftone: {ink: 'cmyk', dot: 9},
    crt: {curvature: 50, scanlines: 60},
    rain: {speed: 50, color: 'green', cell: 20},
    led: {size: 12},
    oil: {brush: 7},
    sketch: {hatching: 45, paper: 'light'},
    poster: {levels: 4, outline: true},
    glitch: {frequency: 30, intensity: 50},
    blur: {on: false, radius: 30},
    dim: {on: false, darken: 45, desaturate: 65},
    accent: {on: false, strength: 100},
    vignette: {on: false, strength: 60},
    accentRgb: [...ACCENT_COLORS.blue],
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Obj : {};
const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => typeof v === 'boolean' ? v : fallback;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
    (options as readonly unknown[]).includes(v) ? v as T : fallback;
const unit = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** Settings from untrusted values (gsettings, D-Bus JSON, argv): clamped, NaN or wrong types → defaults. */
export function normalizeEffects(raw: unknown): EffectsSettings {
    const d = EFFECTS_DEFAULTS;
    const r = obj(raw);
    const ascii = obj(r['ascii']);
    const pixel = obj(r['pixel']);
    const halftone = obj(r['halftone']);
    const crt = obj(r['crt']);
    const rain = obj(r['rain']);
    const led = obj(r['led']);
    const oil = obj(r['oil']);
    const sketch = obj(r['sketch']);
    const poster = obj(r['poster']);
    const glitch = obj(r['glitch']);
    const blur = obj(r['blur']);
    const dim = obj(r['dim']);
    const accent = obj(r['accent']);
    const vignette = obj(r['vignette']);
    const rgb = Array.isArray(r['accentRgb']) && r['accentRgb'].length === 3 ? r['accentRgb'] as unknown[] : [];
    return {
        style: pick(r['style'], STYLE_IDS, d.style),
        ascii: normalizeAscii(
            typeof ascii['cellPx'] === 'number' ? ascii['cellPx'] : d.ascii.cellPx,
            typeof ascii['glow'] === 'number' ? ascii['glow'] : d.ascii.glow,
            bool(ascii['darkCharacters'], d.ascii.darkCharacters)),
        pixel: {block: int(pixel['block'], 2, 32, d.pixel.block), palette: pick(pixel['palette'], PIXEL_PALETTES,
            d.pixel.palette), dither: bool(pixel['dither'], d.pixel.dither)},
        halftone: {ink: pick(halftone['ink'], HALFTONE_INKS, d.halftone.ink), dot: int(halftone['dot'], 4, 24,
            d.halftone.dot)},
        crt: {curvature: int(crt['curvature'], 0, 100, d.crt.curvature),
            scanlines: int(crt['scanlines'], 0, 100, d.crt.scanlines)},
        rain: {speed: int(rain['speed'], 0, 100, d.rain.speed), color: pick(rain['color'], RAIN_COLORS, d.rain.color),
            cell: int(rain['cell'], 10, 32, d.rain.cell)},
        led: {size: int(led['size'], 6, 32, d.led.size)},
        oil: {brush: int(oil['brush'], 2, 12, d.oil.brush)},
        sketch: {hatching: int(sketch['hatching'], 0, 100, d.sketch.hatching),
            paper: pick(sketch['paper'], SKETCH_PAPERS, d.sketch.paper)},
        poster: {levels: int(poster['levels'], 2, 8, d.poster.levels),
            outline: bool(poster['outline'], d.poster.outline)},
        glitch: {frequency: int(glitch['frequency'], 0, 100, d.glitch.frequency),
            intensity: int(glitch['intensity'], 0, 100, d.glitch.intensity)},
        blur: {on: bool(blur['on'], d.blur.on), radius: int(blur['radius'], 2, 64, d.blur.radius)},
        dim: {on: bool(dim['on'], d.dim.on), darken: int(dim['darken'], 0, 90, d.dim.darken),
            desaturate: int(dim['desaturate'], 0, 100, d.dim.desaturate)},
        accent: {on: bool(accent['on'], d.accent.on), strength: int(accent['strength'], 0, 100, d.accent.strength)},
        vignette: {on: bool(vignette['on'], d.vignette.on),
            strength: int(vignette['strength'], 0, 100, d.vignette.strength)},
        accentRgb: [unit(rgb[0], d.accentRgb[0]), unit(rgb[1], d.accentRgb[1]), unit(rgb[2], d.accentRgb[2])],
    };
}

/** One format for D-Bus and the helper's argv. */
export function serializeEffects(s: EffectsSettings): string {
    return JSON.stringify(s);
}

export function effectsActive(s: EffectsSettings): boolean {
    return s.style !== 'none' || s.blur.on || s.dim.on || s.accent.on || s.vignette.on;
}

/** Part of a still frame's cache name: '' without effects; only the ASCII keeps the pre-effects name. */
export function effectsFrameTag(s: EffectsSettings): string {
    if (!effectsActive(s))
        return '';
    if (s.style === 'ascii' && !s.blur.on && !s.dim.on && !s.accent.on && !s.vignette.on)
        return asciiFrameTag(s.ascii);
    const parts: Obj = {style: s.style};
    if (s.style !== 'none')
        parts[s.style] = s[s.style];
    for (const key of ['blur', 'dim', 'accent', 'vignette'] as const)
        if (s[key].on)
            parts[key] = s[key];
    if (s.accent.on || (s.style === 'rain' && s.rain.color === 'accent'))
        parts['accentRgb'] = s.accentRgb;
    return `effects ${JSON.stringify(parts)}`;
}

export type ChainStep =
    | {kind: 'scale'; size: [number, number] | null}
    | {kind: 'shader'; shader: ShaderId; size: [number, number] | null; uniforms: string};
export interface ChainPlan { structure: string; steps: ChainStep[] }
export interface ChainTarget { monitorW: number; monitorH: number; fit: FitMode }

/** A number as GstStructure text without binary noise (0.45, not 0.45000000000000007). */
const num = (n: number): string => String(Number(n.toFixed(6)));
const uniforms = (values: Record<string, number>): string =>
    `uniforms, ${Object.entries(values).map(([k, v]) => `${k}=(float)${num(v)}`).join(', ')}`;
const RAIN_RGB: Record<string, Rgb> = {green: [0.2, 1, 0.4], amber: [1, 0.7, 0.1]};

/**
 * The GL chain for the settings: scale and shader passes with their sizes (null = open, the video size isn't known
 * yet). `structure` names the passes only, so two plans with the same structure differ in sizes and uniforms alone
 * and can be applied to a live chain.
 */
export function effectsChain(s: EffectsSettings, video: [number, number] | null, t: ChainTarget,
    opts: {timeOffsetS?: number; still?: boolean} = {}): ChainPlan {
    const out: [number, number] | null = video ?
        asciiScreenSize(t.fit, video[0], video[1], t.monitorW, t.monitorH) : null;
    const half: [number, number] | null = out ? [Math.max(1, Math.floor(out[0] / 2)), Math.max(1, Math.floor(out[1] / 2))]
        : null;
    const steps: ChainStep[] = [];
    const scale = (size: [number, number] | null): void => void steps.push({kind: 'scale', size});
    const shader = (id: ShaderId, size: [number, number] | null, values: Record<string, number>): void =>
        void steps.push({kind: 'shader', shader: id, size, uniforms: uniforms(values)});
    const t0 = opts.still ? STILL_TIME_S : opts.timeOffsetS ?? 0;
    const still = opts.still ? 1 : 0;
    const adjustments = s.blur.on || s.dim.on || s.accent.on || s.vignette.on;

    switch (s.style) {
    case 'none':
        if (adjustments)
            scale(out);
        break;
    case 'ascii': {
        const g = video ? asciiGeometry(t.fit, video[0], video[1], t.monitorW, t.monitorH, s.ascii.cellPx) : null;
        for (let i = 0; i < ASCII_HALVINGS; i++)
            scale(g ? g.stages[i] : null);
        scale(g ? [g.gridW, g.gridH] : null);
        steps.push({kind: 'shader', shader: 'ascii-bloom', size: g ? [2 * g.gridW, g.gridH] : null,
            uniforms: asciiBloomUniforms(s.ascii)});
        steps.push({kind: 'shader', shader: 'ascii', size: out, uniforms: asciiUniforms(s.ascii)});
        break;
    }
    case 'pixel':
        scale(out);
        shader('pixel', out, {block: s.pixel.block, palette: PIXEL_PALETTES.indexOf(s.pixel.palette),
            dither: s.pixel.dither ? 1 : 0});
        break;
    case 'halftone':
        scale(out);
        shader('halftone', out, {dotsize: s.halftone.dot, cmyk: s.halftone.ink === 'cmyk' ? 1 : 0});
        break;
    case 'crt':
        scale(out);
        shader('crt', out, {curvature: s.crt.curvature * 9 / 10000, scanlines: s.crt.scanlines / 100});
        break;
    case 'rain': {
        const [r, g, b] = s.rain.color === 'accent' ? s.accentRgb : RAIN_RGB[s.rain.color] ?? [0, 0, 0];
        scale(out);
        shader('rain', out, {cellw: Math.round(0.6 * s.rain.cell), cellh: s.rain.cell, speed: s.rain.speed / 100,
            colr: r, colg: g, colb: b, fromvideo: s.rain.color === 'video' ? 1 : 0, timeoffset: t0, still});
        break;
    }
    case 'led':
        scale(out);
        shader('led', out, {size: s.led.size});
        break;
    case 'oil':
        scale(half);
        shader('oil', half, {radius: Math.max(1, Math.round(s.oil.brush / 2))});
        scale(out);
        break;
    case 'sketch':
        scale(out);
        shader('sketch', out, {hatching: s.sketch.hatching / 100, dark: s.sketch.paper === 'dark' ? 1 : 0});
        break;
    case 'poster':
        scale(out);
        shader('poster', out, {levels: s.poster.levels, outline: s.poster.outline ? 1 : 0});
        break;
    case 'glitch':
        scale(out);
        shader('glitch', out, {frequency: opts.still ? 0 : s.glitch.frequency / 100, intensity: s.glitch.intensity / 100,
            timeoffset: t0, still});
        break;
    }

    if (s.blur.on) {
        const radius = Math.max(1, Math.round(s.blur.radius / 2));
        scale(half);
        shader('blur-h', half, {radius});
        shader('blur-v', half, {radius});
        scale(out);
    }
    // The light adjustments are one pass that stays in every chain, neutral when off: switching them on or off only
    // changes uniforms, so the pipeline never has to be rebuilt for them.
    if (steps.length > 0) {
        shader('adjust', out, {
            darken: s.dim.on ? s.dim.darken / 100 : 0, desaturate: s.dim.on ? s.dim.desaturate / 100 : 0,
            accstrength: s.accent.on ? s.accent.strength / 100 : 0,
            accr: s.accentRgb[0], accg: s.accentRgb[1], accb: s.accentRgb[2],
            vigstrength: s.vignette.on ? s.vignette.strength / 100 : 0,
        });
    }

    return {structure: steps.map(step => step.kind === 'scale' ? 'scale' : step.shader).join(','), steps};
}
