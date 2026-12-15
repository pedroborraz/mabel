import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {test, assert, assertEqual, tmpDir} from '../harness.js';
import {ACCENT_COLORS, EFFECTS_DEFAULTS, HALFTONE_INKS, PIXEL_PALETTES, RAIN_COLORS, SKETCH_PAPERS, STYLE_IDS}
    from '../../src/common/effects.js';
import {EFFECT_KEYS, EFFECT_RESIZE_KEYS, migrateAsciiMode, readEffects} from '../../src/common/effects-settings.js';

// tools/test.sh runs from the repository root, so src/schemas is reachable. Always the compiled test schema in a
// memory backend: never the user's dconf.
function mabelSettings(): Gio.Settings {
    const dir = tmpDir();
    const [ok, , err] = GLib.spawn_sync(null, ['glib-compile-schemas', `--targetdir=${dir}`, 'src/schemas'], null,
        GLib.SpawnFlags.SEARCH_PATH, null);
    assert(ok, `glib-compile-schemas failed: ${new TextDecoder().decode(err ?? new Uint8Array())}`);
    const source = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
    const schema = source.lookup('org.gnome.shell.extensions.mabel', false)!;
    return Gio.Settings.new_full(schema, Gio.memory_settings_backend_new(), null);
}

test('readEffects of a fresh schema equals EFFECTS_DEFAULTS', () => {
    assertEqual(readEffects(mabelSettings(), 'blue'), EFFECTS_DEFAULTS);
});

test('readEffects maps keys', () => {
    const s = mabelSettings();
    s.set_string('effect-style', 'crt');
    s.set_int('crt-curvature', 10);
    s.set_boolean('effect-dim', true);
    s.set_int('ascii-cell-size', 14);
    const e = readEffects(s, 'blue');
    assertEqual(e.style, 'crt');
    assertEqual(e.crt.curvature, 10);
    assertEqual(e.dim.on, true);
    assertEqual(e.ascii.cellPx, 14);
});

const near = (got: number[], want: number[]): void =>
    assertEqual(got.map(v => v.toFixed(3)), want.map(v => v.toFixed(3)));

const rgb = (r: number, g: number, b: number): GLib.Variant => new GLib.Variant('(ddd)', [r, g, b]);

test('a custom accent color replaces the system one', () => {
    const s = mabelSettings();
    s.set_boolean('accent-custom', true);
    s.set_value('accent-custom-color', rgb(0.68685692548751831, 0.041744459420442581, 0.96333330869674683));
    assertEqual(readEffects(s, 'blue').accentRgb, [0.68685692548751831, 0.041744459420442581, 0.96333330869674683]);
});

test('the custom color is ignored while the system one is chosen', () => {
    const s = mabelSettings();
    s.set_value('accent-custom-color', rgb(1, 0.5, 0));
    assertEqual(readEffects(s, 'pink').accentRgb, ACCENT_COLORS.pink);
});

test('an invalid custom color falls back to the system one', () => {
    for (const bad of [rgb(1.5, 0, 0), rgb(-0.1, 0, 0), rgb(NaN, 0, 0)]) {
        const s = mabelSettings();
        s.set_boolean('accent-custom', true);
        s.set_value('accent-custom-color', bad);
        assertEqual(readEffects(s, 'blue').accentRgb, ACCENT_COLORS.blue);
    }
});

test('the default custom color is the GNOME blue', () => {
    const s = mabelSettings();
    s.set_boolean('accent-custom', true);
    near(readEffects(s, 'pink').accentRgb, [0x35 / 255, 0x84 / 255, 0xe4 / 255]);
});

test('the custom accent keys are effect keys', () => {
    assert(EFFECT_KEYS.includes('accent-custom') && EFFECT_KEYS.includes('accent-custom-color'), 'missing keys');
});

test('accent nick becomes rgb', () => {
    assertEqual(readEffects(mabelSettings(), 'pink').accentRgb, ACCENT_COLORS.pink);
    assertEqual(readEffects(mabelSettings(), 'unknown-colour').accentRgb, ACCENT_COLORS.blue);
});

test('migration', () => {
    const a = mabelSettings();
    a.set_boolean('ascii-mode', true);
    assertEqual(migrateAsciiMode(a), true);
    assertEqual(a.get_string('effect-style'), 'ascii');
    assertEqual(a.get_user_value('ascii-mode'), null);

    const b = mabelSettings();
    b.set_boolean('ascii-mode', true);
    b.set_string('effect-style', 'pixel');
    assertEqual(migrateAsciiMode(b), false);
    assertEqual(b.get_string('effect-style'), 'pixel');

    const c = mabelSettings();
    c.set_boolean('ascii-mode', false);
    assertEqual(migrateAsciiMode(c), false);
    assertEqual(c.get_user_value('effect-style'), null);
});

test('every EFFECT_KEYS key exists in the schema', () => {
    const s = mabelSettings();
    for (const key of EFFECT_KEYS)
        assert(s.settings_schema.has_key(key), `missing key ${key}`);
});

test('only the ASCII cell size is a resize key', () => {
    assertEqual([...EFFECT_RESIZE_KEYS], ['ascii-cell-size']);
    assert(EFFECT_KEYS.includes('ascii-cell-size'));
});

test('every enum nick parses', () => {
    const s = mabelSettings();
    for (const style of STYLE_IDS) {
        s.set_string('effect-style', style);
        assertEqual(readEffects(s, 'blue').style, style);
    }
    for (const palette of PIXEL_PALETTES) {
        s.set_string('pixel-palette', palette);
        assertEqual(readEffects(s, 'blue').pixel.palette, palette);
    }
    for (const ink of HALFTONE_INKS) {
        s.set_string('halftone-ink', ink);
        assertEqual(readEffects(s, 'blue').halftone.ink, ink);
    }
    for (const color of RAIN_COLORS) {
        s.set_string('rain-color', color);
        assertEqual(readEffects(s, 'blue').rain.color, color);
    }
    for (const paper of SKETCH_PAPERS) {
        s.set_string('sketch-paper', paper);
        assertEqual(readEffects(s, 'blue').sketch.paper, paper);
    }
});
