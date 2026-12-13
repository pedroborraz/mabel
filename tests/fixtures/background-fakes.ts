import {BACKGROUND_KEYS} from '../../src/core/background.js';
import type {BackgroundKey, BackgroundSettings, SavedBackground, SavedBackgroundStore} from '../../src/core/background.js';

export interface WriteLogEntry {op: 'set' | 'reset'; key: BackgroundKey; value?: string}

/** In-memory BackgroundSettings: synchronous watch callbacks and a log of the keeper's own writes. */
export class FakeBackgroundSettings implements BackgroundSettings {
    readonly values = new Map<BackgroundKey, string>();
    readonly writes: WriteLogEntry[] = [];
    /** Keeper writes grouped by transaction; a write outside any transaction is a group of its own. */
    readonly commits: WriteLogEntry[][] = [];
    private pending: WriteLogEntry[] | null = null;
    private readonly callbacks = new Set<(key: BackgroundKey) => void>();

    constructor(initial: Partial<Record<BackgroundKey, string>> = {}) {
        for (const key of BACKGROUND_KEYS) {
            const v = initial[key];
            if (v !== undefined)
                this.values.set(key, v);
        }
    }

    get watcherCount(): number {
        return this.callbacks.size;
    }

    userValue(key: BackgroundKey): string | null {
        return this.values.get(key) ?? null;
    }

    set(key: BackgroundKey, value: string): void {
        this.log({op: 'set', key, value});
        this.values.set(key, value);
        this.fire(key);
    }

    reset(key: BackgroundKey): void {
        this.log({op: 'reset', key});
        this.values.delete(key);
        this.fire(key);
    }

    transaction(fn: () => void): void {
        if (this.pending !== null) {
            fn();
            return;
        }
        this.pending = [];
        try {
            fn();
        } finally {
            if (this.pending.length > 0)
                this.commits.push(this.pending);
            this.pending = null;
        }
    }

    watch(cb: (key: BackgroundKey) => void): () => void {
        this.callbacks.add(cb);
        return () => { this.callbacks.delete(cb); };
    }

    /** Simulates a change made by the user (not logged as a keeper write). */
    userSet(key: BackgroundKey, value: string): void {
        this.values.set(key, value);
        this.fire(key);
    }

    /** Simulates the user resetting a key to its default. */
    userReset(key: BackgroundKey): void {
        this.values.delete(key);
        this.fire(key);
    }

    private log(entry: WriteLogEntry): void {
        this.writes.push(entry);
        if (this.pending !== null)
            this.pending.push(entry);
        else
            this.commits.push([entry]);
    }

    private fire(key: BackgroundKey): void {
        for (const cb of [...this.callbacks])
            cb(key);
    }
}

export class FakeSavedBackgroundStore implements SavedBackgroundStore {
    saved: SavedBackground | null;

    constructor(initial: SavedBackground | null = null) {
        this.saved = initial;
    }

    load(): SavedBackground | null {
        return this.saved === null ? null : {...this.saved};
    }

    save(saved: SavedBackground): void {
        this.saved = {...saved};
    }

    clear(): void {
        this.saved = null;
    }
}
