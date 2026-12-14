// The character reference of the generation: a picture of a character, or two of two,
// that draws them into new scenes. One of several nodes does it, each with weights of its
// own: the user chooses, and only what the chosen one lacks is offered.

import { $ } from '../core/dom.js';
import { ImageInput } from './image-input.js';
import { t } from '../i18n/index.js';

// Where the nodes come from, the component of the weights and how many characters are
// taken. The nodes of Role Ref are a folder among its weights, not a repository to clone
export const KINDS = {
    adapter: { repository: 'https://github.com/ElectronGirl/ComfyUI-Anima-Ref-Adapter', component: 'refAdapter', characters: 2 },
    snapref: { repository: 'https://github.com/ArcAnima/SnapRef', component: 'refSnap', characters: 2 },
    roleref: { repository: 'https://huggingface.co/AnticPan/Anima-Role-Ref-KV/tree/main/comfyui', component: 'refRole', characters: 1, folder: 'anima-role-ref-kv' },
};

// What the pipeline takes of the reference, null when it does not work
export const referenceOf = (values) => (values.refOn && values.refImage && values.refModel ? {
    kind: values.refKind,
    files: [values.refImage, values.refImage2].filter(Boolean).slice(0, KINDS[values.refKind].characters).map((image) => image.file),
    model: values.refModel,
    strength: values.refStrength,
    guidance: values.refGuidance,
    fidelity: values.refFidelity,
} : null);

export class ReferenceBlock {
    inputs = [];
    // What this ComfyUI has of each kind, known at start
    #found = {};
    // The kind the list of components was last drawn for
    #listed = null;

    constructor(studio) {
        this.studio = studio;
    }

    setup({ references }) {
        this.#found = references;
        this.#choose();
    }

    // The weights of the chosen kind, or none while something of it is missing: then the
    // reference cannot be switched on
    #choose() {
        const { fields, values } = this.studio;
        const { hasNode, weights } = this.#found[values.refKind] ?? {};
        values.refModel = hasNode ? weights : '';
        fields.refOn.disabled = !values.refModel;
        if (values.refModel) return;
        values.refOn = false;
        fields.refOn.checked = false;
    }

    mount() {
        const { studio } = this;
        const { fields, values } = studio;
        this.inputs = [['ref', 'refImage'], ['ref2', 'refImage2']].map(([prefix, key]) => new ImageInput(prefix, {
            currentResult: () => studio.currentResult(),
            get: () => values[key],
            set: (image) => {
                values[key] = image;
                // Choosing a picture means wanting to use it
                if (image && key === 'refImage' && !fields.refOn.disabled) fields.refOn.checked = true;
                studio.save();
            },
            onError: (text) => studio.status(text),
        }));
        $('refGet').addEventListener('click', () => studio.components.start(KINDS[values.refKind].component));
        // The block follows the downloads
        studio.components.watchers.push(() => this.#showMissing());
    }

    // What the chosen kind lacks: its nodes, installed by hand, and its weights
    #showMissing() {
        const { values, components } = this.studio;
        const kind = KINDS[values.refKind];
        const { hasNode, weights } = this.#found[values.refKind] ?? {};
        $('refSetup').hidden = Boolean(hasNode && weights);
        $('refNodes').hidden = Boolean(hasNode);
        $('refRepository').href = kind.repository;
        $('refRepository').textContent = kind.folder ? 'Hugging Face' : 'GitHub';
        $('refNodesHint').textContent = t(kind.folder ? 'ref.nodesFolder' : 'ref.nodes', { folder: kind.folder });
        $('refCommand').hidden = Boolean(kind.folder);
        $('refCommand').textContent = `git clone ${kind.repository}`;
        $('refWeights').hidden = Boolean(weights);
        if (weights) return;
        const file = components?.stateOf(kind.component);
        $('refWeightsState').textContent = file?.text ?? t('net.restart');
        $('refGet').hidden = !['missing', 'error'].includes(file?.state);
    }

    // A picture of the gallery becomes the character and the block is shown
    async take(url) {
        await this.inputs[0].takeUrl(url);
        $('referenceBlock').open = true;
        $('referenceBlock').scrollIntoView({ block: 'nearest' });
    }

    show() {
        for (const input of this.inputs) input.show();
    }

    refresh() {
        const { values } = this.studio;
        this.#choose();
        // The list of the settings offers the weights of the chosen kind only
        if (this.#listed !== values.refKind) {
            this.#listed = values.refKind;
            this.studio.components?.redraw();
        }
        this.#showMissing();
        for (const each of document.querySelectorAll('#referenceBlock [data-kind]')) each.hidden = !each.dataset.kind.split(' ').includes(values.refKind);
        $('refFidelityValue').textContent = values.refFidelity;
        $('refNote').textContent = values.refImage ? '' : t('control.noSample');
        $('refStrengthValue').textContent = values.refStrength;
        $('refGuidanceValue').textContent = values.refGuidance;
    }
}
