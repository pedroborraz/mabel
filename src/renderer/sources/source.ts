import type Gdk from 'gi://Gdk?version=4.0';
import type {ChainTarget, EffectsSettings} from '../../common/effects.js';

/** What the effects need to size themselves: the settings and the physical size of the monitor and fit mode. */
export interface EffectsTarget extends ChainTarget { settings: EffectsSettings }

export interface SourceEvents {
    onError(code: string, message: string): void;
    /** Once per load(): the video decoder element found in the pipeline and whether it is hardware. */
    onDecoder(factory: string, hardware: boolean): void;
    /** Once per load(): the first preroll is done and the position is final (after the start/middle seek, if any). */
    onPrerolled(): void;
    /** Once per load(), at the first preroll (with onDecoder): whether the clip has an audio track, even with audio off. */
    onAudioTrack(present: boolean): void;
    /** Once per failure: the audio sink failed; the source fell back to a silent sink and keeps playing video. */
    onAudioLost(message: string): void;
    /** The video effects failed (missing GL element, shader error); the source is already back to the plain video. */
    onEffectFailed(message: string): void;
    /**
     * While the pipeline is rebuilt for the effects: an image to show in place of the live video (the sink has no
     * frame then), and null when the live video is back. Optional: sources without a paintable never hold.
     */
    onHeldFrame?(image: Gdk.Paintable | null): void;
}

export interface Source {
    readonly paintable: Gdk.Paintable | null;
    /** Prepares the source and goes to PAUSED. Without a play() before the first preroll, shows the middle frame, or `startNs` when given. */
    load(uri: string, startNs?: number): void;
    /** Back to the start of the clip (loop restart), keeping the play state. */
    seekStart(): void;
    /** Current position in ns, or null when unknown (before the first preroll). */
    position(): number | null;
    /** PLAYING. */
    play(): void;
    /** PAUSED (stops decoding, not just display). */
    pause(): void;
    /** Turns the audio track on or off live, without reloading. Stays off after an audio failure until the next load(). */
    setAudio(enabled: boolean): void;
    /** Linear volume handed to the pipeline (the caller applies any perceptual curve). */
    setVolume(linear: number): void;
    /** Effects on (with what they need to size themselves) or off (null, or nothing active). Keeps position and play state. */
    setEffects(target: EffectsTarget | null): void;
    /** NULL, removes the bus watch. Idempotent. */
    dispose(): void;
}

export class MissingElementError extends Error {
    constructor(readonly element: string) {
        super(`Required GStreamer element not available: ${element}`);
        this.name = 'MissingElementError';
    }
}
