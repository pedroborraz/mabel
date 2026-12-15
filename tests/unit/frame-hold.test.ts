import {test, assertEqual} from '../harness.js';
import {FrameHold} from '../../src/renderer/frame-hold.js';

/** Fake clock: timers fire when `advance` passes their deadline. */
class Rig {
    now = 0;
    timers: {at: number; fn: () => void}[] = [];
    shown: (string | null)[] = [];
    logs: string[] = [];
    image: string | null = 'A';
    readonly hold = new FrameHold<string>({
        image: () => this.image,
        show: img => this.shown.push(img),
        after: (ms, fn) => {
            const t = {at: this.now + ms, fn};
            this.timers.push(t);
            return () => { this.timers = this.timers.filter(x => x !== t); };
        },
        log: m => this.logs.push(m),
    });

    advance(ms: number): void {
        this.now += ms;
        for (const t of this.timers.filter(x => x.at <= this.now)) {
            this.timers = this.timers.filter(x => x !== t);
            t.fn();
        }
    }
}

test('begin shows the current image', () => {
    const r = new Rig();
    r.hold.begin();
    assertEqual(r.shown, ['A']);
});

test('a frame before ready does not release', () => {
    const r = new Rig();
    r.hold.begin();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A']);
});

test('the first frame after ready releases', () => {
    const r = new Rig();
    r.hold.begin();
    r.hold.ready();
    r.hold.frameArrived();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A', null]);
    assertEqual(r.timers.length, 0);
});

test('ready without a frame releases after 150 ms', () => {
    const r = new Rig();
    r.hold.begin();
    r.hold.ready();
    r.advance(149);
    assertEqual(r.shown, ['A']);
    r.advance(1);
    assertEqual(r.shown, ['A', null]);
    assertEqual(r.timers.length, 0);
});

test('the safety timeout releases after 2000 ms', () => {
    const r = new Rig();
    r.hold.begin();
    r.advance(1999);
    assertEqual(r.shown, ['A']);
    r.advance(1);
    assertEqual(r.shown, ['A', null]);
    assertEqual(r.logs.length, 1);
    r.hold.ready();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A', null]);
});

test('no image means no hold', () => {
    const r = new Rig();
    r.image = null;
    r.hold.begin();
    r.hold.ready();
    r.hold.frameArrived();
    r.advance(3000);
    assertEqual(r.shown, []);
    assertEqual(r.logs.length, 1);
});

test('begin twice keeps one hold and one timer', () => {
    const r = new Rig();
    r.hold.begin();
    r.image = 'B';
    r.advance(1000);
    r.hold.begin();
    assertEqual(r.shown, ['A']);
    assertEqual(r.timers.length, 1);
    r.advance(1500); // 2500 ms after the first begin, 1500 after the second: still held
    assertEqual(r.shown, ['A']);
    r.hold.ready();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A', null]);
});

test('begin after ready holds again until the next ready', () => {
    const r = new Rig();
    r.hold.begin();
    r.hold.ready();
    r.hold.begin();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A']);
    r.hold.ready();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A', null]);
});

test('dispose cancels the timer and never shows again', () => {
    const r = new Rig();
    r.hold.begin();
    r.hold.dispose();
    assertEqual(r.shown, ['A', null]);
    assertEqual(r.timers.length, 0);
    r.hold.begin();
    r.hold.ready();
    r.hold.frameArrived();
    assertEqual(r.shown, ['A', null]);
});
