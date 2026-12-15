import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {test, assert, assertEqual, tmpDir} from '../harness.js';
import {desktopBackground, savedBackgroundStore} from '../../src/wallpaper/gsettings.js';

// tools/test.sh runs from the repository root, so src/schemas is reachable.
function mabelSettings(): Gio.Settings {
    const dir = tmpDir();
    const [ok, , err] = GLib.spawn_sync(null, ['glib-compile-schemas', `--targetdir=${dir}`, 'src/schemas'], null,
        GLib.SpawnFlags.SEARCH_PATH, null);
    assert(ok, `glib-compile-schemas failed: ${new TextDecoder().decode(err ?? new Uint8Array())}`);
    const source = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
    const schema = source.lookup('org.gnome.shell.extensions.mabel', false)!;
    return Gio.Settings.new_full(schema, Gio.memory_settings_backend_new(), null);
}

function backgroundSettings(backend: Gio.SettingsBackend = Gio.memory_settings_backend_new()): Gio.Settings {
    const schema = Gio.SettingsSchemaSource.get_default()!.lookup('org.gnome.desktop.background', true)!;
    return Gio.Settings.new_full(schema, backend, null);
}

/** The adapter plus a second Settings on the same backend: it sees only what reached the backend. */
function withObserver(): {bg: ReturnType<typeof desktopBackground>; observer: Gio.Settings} {
    const backend = Gio.memory_settings_backend_new();
    return {bg: desktopBackground(backgroundSettings(backend)), observer: backgroundSettings(backend)};
}

test('userValue is null at the default and the string once set', () => {
    const bg = desktopBackground(backgroundSettings());
    assertEqual(bg.userValue('picture-uri'), null);
    bg.set('picture-uri', 'file:///a.jpg');
    assertEqual(bg.userValue('picture-uri'), 'file:///a.jpg');
});

test('reset returns to null', () => {
    const bg = desktopBackground(backgroundSettings());
    bg.set('picture-uri-dark', 'file:///a.jpg');
    bg.reset('picture-uri-dark');
    assertEqual(bg.userValue('picture-uri-dark'), null);
});

test('watch reports only background keys and stops after disconnect', () => {
    const raw = backgroundSettings();
    const bg = desktopBackground(raw);
    const seen: string[] = [];
    const unwatch = bg.watch(k => seen.push(k));
    raw.set_string('primary-color', '#112233');
    bg.set('picture-uri', 'file:///a.jpg');
    assertEqual(seen, ['picture-uri']);
    unwatch();
    bg.set('picture-uri-dark', 'file:///b.jpg');
    assertEqual(seen, ['picture-uri']);
});

test('changed fires synchronously inside set and reset', () => {
    const bg = desktopBackground(backgroundSettings());
    const seen: string[] = [];
    bg.watch(k => seen.push(k));
    bg.set('picture-uri', 'file:///a.jpg');
    assertEqual(seen, ['picture-uri']);
    bg.reset('picture-uri');
    assertEqual(seen, ['picture-uri', 'picture-uri']);
});

test('writing the same value again: observed changed behaviour', () => {
    const bg = desktopBackground(backgroundSettings());
    bg.set('picture-options', 'zoom');
    let count = 0;
    bg.watch(() => count++);
    bg.set('picture-options', 'zoom');
    // Observed with the memory backend: in delay-apply mode GSettings emits changed even for an equal value, so the
    // keeper compares before writing (`apply twice with the same frame does not rewrite`).
    assertEqual(count, 1);
});

test('a write outside a transaction reaches the backend at once', () => {
    const {bg, observer} = withObserver();
    bg.set('picture-uri', 'file:///a.jpg');
    assertEqual(observer.get_string('picture-uri'), 'file:///a.jpg');
    bg.reset('picture-uri');
    assertEqual(observer.get_user_value('picture-uri'), null);
});

test('a transaction reaches the backend once, at its end', () => {
    const {bg, observer} = withObserver();
    const seenInside: string[] = [];
    bg.transaction(() => {
        bg.set('picture-uri', 'file:///a.jpg');
        bg.set('picture-uri-dark', 'file:///a.jpg');
        bg.set('picture-options', 'spanned');
        seenInside.push(observer.get_string('picture-uri'), observer.get_string('picture-options'));
        // The adapter still reads its own pending values.
        assertEqual(bg.userValue('picture-uri-dark'), 'file:///a.jpg');
    });
    assert(seenInside[0] !== 'file:///a.jpg' && seenInside[1] !== 'spanned', `backend saw ${seenInside.join(', ')} early`);
    assertEqual([observer.get_string('picture-uri'), observer.get_string('picture-uri-dark'),
        observer.get_string('picture-options')], ['file:///a.jpg', 'file:///a.jpg', 'spanned']);
});

test('changed fires synchronously inside set during a transaction', () => {
    const bg = desktopBackground(backgroundSettings());
    const seen: string[] = [];
    bg.watch(k => seen.push(k));
    bg.transaction(() => {
        bg.set('picture-uri', 'file:///a.jpg');
        assertEqual(seen, ['picture-uri']);
    });
    assertEqual(seen, ['picture-uri']);
});

test('a transaction that throws still applies what it wrote', () => {
    const {bg, observer} = withObserver();
    let threw = false;
    try {
        bg.transaction(() => {
            bg.set('picture-uri', 'file:///a.jpg');
            throw new Error('boom');
        });
    } catch {
        threw = true;
    }
    assert(threw, 'the error propagates');
    assertEqual(observer.get_string('picture-uri'), 'file:///a.jpg');
    bg.set('picture-uri-dark', 'file:///b.jpg');
    assertEqual(observer.get_string('picture-uri-dark'), 'file:///b.jpg');
});

test('the adapter still sees changes made by others', () => {
    const {bg, observer} = withObserver();
    const seen: string[] = [];
    bg.watch(k => seen.push(k));
    observer.set_string('picture-uri', 'file:///user.jpg');
    assertEqual(seen, ['picture-uri']);
    assertEqual(bg.userValue('picture-uri'), 'file:///user.jpg');
});

test('set accepts an enum value for picture-options', () => {
    const bg = desktopBackground(backgroundSettings());
    bg.set('picture-options', 'zoom');
    assertEqual(bg.userValue('picture-options'), 'zoom');
});

test('saved store round-trips, distinguishes empty from absent and clears', () => {
    const store = savedBackgroundStore(mabelSettings());
    assertEqual(store.load(), null);
    store.save({});
    assertEqual(store.load(), {});
    store.save({'picture-uri': 'file:///a.jpg', 'picture-options': 'centered'});
    assertEqual(store.load(), {'picture-uri': 'file:///a.jpg', 'picture-options': 'centered'});
    store.clear();
    assertEqual(store.load(), null);
});

test('tests never touch the real session', () => {
    const real = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
    const before = real.get_string('picture-options');
    desktopBackground(backgroundSettings()).set('picture-options', 'spanned');
    assertEqual(real.get_string('picture-options'), before);
});
