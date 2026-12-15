import Gio from 'gi://Gio';
import type {ShaderId} from '../../common/effects.js';

/** The shipped fragment shader of one effect pass, read from the file next to this module. */
export function loadShader(id: ShaderId): string {
    const [, bytes] = Gio.File.new_for_uri(import.meta.url).get_parent()!.get_child(`${id}.frag`).load_contents(null);
    return new TextDecoder().decode(bytes);
}
