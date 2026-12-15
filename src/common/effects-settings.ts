import type Gio from 'gi://Gio';
import {ACCENT_COLORS, normalizeEffects, type EffectsSettings, type Rgb} from './effects.js';

/** Every key that makes up EffectsSettings (a change in any of them means new effects). */
export const EFFECT_KEYS: readonly string[] = [
    'effect-style', 'ascii-cell-size', 'ascii-glow', 'ascii-dark-characters',
    'pixel-block-size', 'pixel-palette', 'pixel-dither', 'halftone-ink', 'halftone-dot-size',
    'crt-curvature', 'crt-scanlines', 'rain-speed', 'rain-color', 'rain-cell-size', 'led-size', 'oil-brush',
    'sketch-hatching', 'sketch-paper', 'poster-levels', 'poster-outline', 'glitch-frequency', 'glitch-intensity',
    'effect-blur', 'blur-radius', 'effect-dim', 'dim-darken', 'dim-desaturate', 'effect-accent', 'accent-strength',
    'effect-vignette', 'vignette-strength', 'accent-custom', 'accent-custom-color',
];

/** Keys that change the sizes of the GL chain (the slider drag is debounced before they are applied). */
export const EFFECT_RESIZE_KEYS: readonly string[] = ['ascii-cell-size'];

/** The custom accent colour, or null when any component is outside 0..1 (e.g. edited by hand). */
function customAccent(settings: Gio.Settings): Rgb | null {
    const rgb = settings.get_value('accent-custom-color').deepUnpack() as [number, number, number];
    return rgb.every(c => Number.isFinite(c) && c >= 0 && c <= 1) ? [rgb[0], rgb[1], rgb[2]] : null;
}

/**
 * The effects the settings describe; `accentNick` is the GNOME accent-color (unknown → blue), used unless a valid
 * custom accent colour is chosen.
 */
export function readEffects(settings: Gio.Settings, accentNick: string): EffectsSettings {
    const i = (key: string): number => settings.get_int(key);
    const b = (key: string): boolean => settings.get_boolean(key);
    const s = (key: string): string => settings.get_string(key);
    return normalizeEffects({
        style: s('effect-style'),
        ascii: {cellPx: i('ascii-cell-size'), glow: i('ascii-glow'), darkCharacters: b('ascii-dark-characters')},
        pixel: {block: i('pixel-block-size'), palette: s('pixel-palette'), dither: b('pixel-dither')},
        halftone: {ink: s('halftone-ink'), dot: i('halftone-dot-size')},
        crt: {curvature: i('crt-curvature'), scanlines: i('crt-scanlines')},
        rain: {speed: i('rain-speed'), color: s('rain-color'), cell: i('rain-cell-size')},
        led: {size: i('led-size')},
        oil: {brush: i('oil-brush')},
        sketch: {hatching: i('sketch-hatching'), paper: s('sketch-paper')},
        poster: {levels: i('poster-levels'), outline: b('poster-outline')},
        glitch: {frequency: i('glitch-frequency'), intensity: i('glitch-intensity')},
        blur: {on: b('effect-blur'), radius: i('blur-radius')},
        dim: {on: b('effect-dim'), darken: i('dim-darken'), desaturate: i('dim-desaturate')},
        accent: {on: b('effect-accent'), strength: i('accent-strength')},
        vignette: {on: b('effect-vignette'), strength: i('vignette-strength')},
        accentRgb: (b('accent-custom') ? customAccent(settings) : null)
            ?? ACCENT_COLORS[accentNick] ?? ACCENT_COLORS['blue'],
    });
}

/**
 * Settings of the 1.3 ASCII mode: `ascii-mode=true` without a user value for `effect-style` becomes style 'ascii' and
 * the old key is reset. Returns true when it migrated.
 */
export function migrateAsciiMode(settings: Gio.Settings): boolean {
    if (!settings.get_boolean('ascii-mode') || settings.get_user_value('effect-style') !== null)
        return false;
    settings.set_string('effect-style', 'ascii');
    settings.reset('ascii-mode');
    return true;
}
