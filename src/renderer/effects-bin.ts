import Gst from 'gi://Gst?version=1.0';
import type {ChainPlan, ChainStep, ShaderId} from '../common/effects.js';
import {loadShader} from './effects/shaders.js';
import {MissingElementError} from './sources/source.js';

const GL_CAPS = 'video/x-raw(memory:GLMemory),format=RGBA';

export type ElementFactory = (name: string) => Gst.Element | null;

interface Pass {
    /** The glshader of a shader step; null for a scale step. */
    shader: Gst.Element | null;
    filter: Gst.Element;
}

// GJS returns [structure, end] although the typings say Structure.
const structure = (text: string): unknown => {
    const parsed = Gst.Structure.from_string(text) as unknown;
    return Array.isArray(parsed) ? parsed[0] : parsed;
};

const capsFor = (size: [number, number] | null): Gst.Caps =>
    Gst.Caps.from_string(size ? `${GL_CAPS},width=${size[0]},height=${size[1]}` : GL_CAPS)!;

/**
 * The GL chain of the video effects, wrapped around the real video sink:
 * glupload ! glcolorconvert ! capsfilter ! (glcolorscale | glshader) ! capsfilter ... ! sink, one pass per step of
 * the plan. Capsfilters with an unknown size stay open (the video size passes through) and are fixed by `apply` once
 * the size is known; the pipeline must then go through READY to renegotiate (glupload refuses a live size change).
 */
export class EffectsBin {
    readonly bin: Gst.Bin;
    readonly structure: string;
    private readonly sink: Gst.Element;
    private readonly passes: Pass[] = [];

    private constructor(sink: Gst.Element, plan: ChainPlan, load: (id: ShaderId) => string, make: ElementFactory) {
        const need = (factory: string, name?: string): Gst.Element => {
            const element = make(factory);
            if (!element)
                throw new MissingElementError(factory);
            if (name)
                element.set_property('name', name);
            return element;
        };
        const chain: Gst.Element[] = [need('glupload'), need('glcolorconvert')];
        const open = need('capsfilter');
        open.set_property('caps', capsFor(null));
        chain.push(open);
        for (const step of plan.steps) {
            const filter = need('capsfilter');
            filter.set_property('caps', capsFor(null));
            if (step.kind === 'scale') {
                chain.push(need('glcolorscale'), filter);
                this.passes.push({shader: null, filter});
            } else {
                const shader = need('glshader', `mabel-${step.shader}`);
                shader.set_property('fragment', load(step.shader));
                chain.push(shader, filter);
                this.passes.push({shader, filter});
            }
        }
        chain.push(sink);

        this.bin = new Gst.Bin({name: 'mabel-effects-bin'});
        for (const element of chain)
            this.bin.add(element);
        for (let i = 0; i + 1 < chain.length; i++) {
            if (!chain[i].link(chain[i + 1]))
                throw new Error(`cannot link ${chain[i].get_name()} to ${chain[i + 1].get_name()}`);
        }
        this.bin.add_pad(Gst.GhostPad.new('sink', chain[0].get_static_pad('sink')!));
        this.sink = sink;
        this.structure = plan.structure;
        this.apply(plan);
    }

    /** Throws MissingElementError when a GL element is not installed. */
    static create(sink: Gst.Element, plan: ChainPlan, load: (id: ShaderId) => string = loadShader,
        make: ElementFactory = name => Gst.ElementFactory.make(name, null)): EffectsBin {
        return new EffectsBin(sink, plan, load, make);
    }

    /**
     * Sets every pass's size (null = open) and uniforms from a plan of the same structure (throws otherwise).
     * Returns true when any size changed: the caller must then go through READY. A uniform-only change returns false
     * and is live.
     */
    apply(plan: ChainPlan): boolean {
        if (plan.structure !== this.structure)
            throw new Error(`effects chain structure changed: ${this.structure} → ${plan.structure}`);
        let resized = false;
        plan.steps.forEach((step: ChainStep, i) => {
            const {shader, filter} = this.passes[i];
            if (this.differs(i, step)) {
                filter.set_property('caps', capsFor(step.size));
                resized = true;
            }
            if (shader && step.kind === 'shader')
                shader.set_property('uniforms', structure(step.uniforms));
        });
        return resized;
    }

    /**
     * Whether `apply(plan)` would change a size, without changing anything: the caller leaves a playing pipeline for
     * READY first, because a size changed under a playing pipeline fails to negotiate.
     */
    resizes(plan: ChainPlan): boolean {
        if (plan.structure !== this.structure)
            throw new Error(`effects chain structure changed: ${this.structure} → ${plan.structure}`);
        return plan.steps.some((step, i) => this.differs(i, step));
    }

    private differs(i: number, step: ChainStep): boolean {
        const now = (this.passes[i].filter as unknown as {caps: Gst.Caps | null}).caps?.to_string();
        return now !== capsFor(step.size).to_string();
    }

    /** Whether a bus message came from inside this chain. */
    contains(element: Gst.Object | null): boolean {
        for (let o: Gst.Object | null = element; o; o = o.get_parent())
            if (o === this.bin)
                return true;
        return false;
    }

    /** Takes the real sink back out of the chain (the bin must be out of the pipeline or in NULL/READY). */
    releaseSink(): Gst.Element {
        const pad = this.sink.get_static_pad('sink')!;
        pad.get_peer()?.unlink(pad);
        this.bin.remove(this.sink);
        return this.sink;
    }
}
