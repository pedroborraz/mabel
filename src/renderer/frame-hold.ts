/** What FrameHold needs from the window and the main loop; generic so the logic is testable without GTK. */
export interface FrameHoldDeps<T> {
    /** The frame on screen now, or null when there is none worth holding. */
    image(): T | null;
    /** Non-null: show this image in place of the live video. Null: the live video again. */
    show(image: T | null): void;
    /** One-shot timer on the main loop; returns its cancel function. */
    after(ms: number, fn: () => void): () => void;
    log(message: string): void;
}

/** From begin() until the live video is back, whatever happens to the pipeline. */
const SAFETY_MS = 2000;
/** After ready(), the new frame may already be on screen with no further notification. */
const SETTLE_MS = 150;

/**
 * Keeps the last frame on screen while the video pipeline is rebuilt: the video sink drops its frame when it leaves
 * PAUSED, so without this the window shows black until the rebuilt pipeline prerolls and seeks back. The first frame
 * after the rebuild is the start of the clip (preroll before the seek), so only a frame after ready() releases the hold.
 */
export class FrameHold<T> {
    private holding = false;
    private isReady = false;
    private cancelSafety: (() => void) | null = null;
    private cancelSettle: (() => void) | null = null;
    private disposed = false;

    constructor(private readonly deps: FrameHoldDeps<T>) {}

    /** Before the pipeline leaves PAUSED/PLAYING for a rebuild. A second call keeps the image already held. */
    begin(): void {
        if (this.disposed)
            return;
        this.isReady = false;
        this.clearTimers();
        if (!this.holding) {
            const image = this.deps.image();
            if (image === null) {
                this.deps.log('no frame to hold during the rebuild');
                return;
            }
            this.holding = true;
            this.deps.show(image);
        }
        this.cancelSafety = this.deps.after(SAFETY_MS, () => {
            this.cancelSafety = null;
            this.deps.log(`held frame released after ${SAFETY_MS} ms without the rebuilt video`);
            this.release();
        });
    }

    /** The rebuilt pipeline reached its final position. */
    ready(): void {
        if (!this.holding || this.isReady)
            return;
        this.isReady = true;
        this.cancelSettle = this.deps.after(SETTLE_MS, () => {
            this.cancelSettle = null;
            this.release();
        });
    }

    /** The live paintable got a new, non-empty frame. */
    frameArrived(): void {
        if (this.holding && this.isReady)
            this.release();
    }

    dispose(): void {
        if (this.disposed)
            return;
        this.release();
        this.disposed = true;
    }

    private release(): void {
        this.clearTimers();
        this.isReady = false;
        if (!this.holding)
            return;
        this.holding = false;
        this.deps.show(null);
    }

    private clearTimers(): void {
        this.cancelSafety?.();
        this.cancelSafety = null;
        this.cancelSettle?.();
        this.cancelSettle = null;
    }
}
