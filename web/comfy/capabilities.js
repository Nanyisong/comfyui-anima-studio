import { MAX_BLOCKS } from '../data/layout.js';

// What this ComfyUI can do: the models and nodes it has. A missing one is an empty
// list or name, and the page that needs it says so.

// The number after the `v` of a file name, 0 without one
const version = (name) => Number(/_v(\d+)/i.exec(name)?.[1] ?? 0);

export async function discover(api) {
    const offered = (nodeClass, input) => api.options(nodeClass, input).catch(() => []);
    const has = (nodeClass, input) => api.options(nodeClass, input).then(() => true, () => false);

    // Without these the studio cannot work at all
    const [models, loraFiles, samplers, schedulers] = await Promise.all([
        api.options('UNETLoader', 'unet_name'),
        api.options('LoraLoaderModelOnly', 'lora_name'),
        api.options('KSampler', 'sampler_name'),
        api.options('KSampler', 'scheduler'),
    ]);

    const lllite = (await offered('AnimaLLLiteApply_sdscripts', 'lllite_name')).filter((name) => /anima/i.test(name));
    // LLLite and VACE weights need different addons, either of which may be missing.
    // Inpainting ones would need a mask
    const controlWeights = [
        ...lllite.filter((name) => /anima.*lllite/i.test(name) && !/inpaint|regional/i.test(name)),
        ...(await offered('ACN_ControlNetLoaderAdvanced', 'cnet')).filter((name) => /anima.*vace/i.test(name)),
    ];
    // Told apart by the name; the newest comes last
    const inpaintWeights = lllite.filter((name) => /anima.*inpaint/i.test(name)).sort().pop() ?? '';

    // Its newest inputs: a ComfyUI not restarted since an update has a node that would leave
    // further regions or the close contact out without a word
    const hasRegionsNode = await has('AnimaStudioRegions', `text_${MAX_BLOCKS}`)
        && await has('AnimaStudioRegions', 'close_contact');

    const vaeFiles = await offered('VAELoader', 'vae_name');
    const [tagger = ''] = await offered('AnimaStudioTagger', 'model');
    const encoders = await offered('CLIPLoader', 'clip_name');
    // The smaller one first: it fits beside the other models
    const describer = await has('TextGenerate', 'sampling_mode')
        ? encoders.find((name) => /qwen3vl_4b/i.test(name)) ?? encoders.find((name) => /qwen3\.5/i.test(name)) ?? ''
        : '';

    const hasStudioNode = await has('AnimaStudioDetail', 'sampler_name');
    const finder = hasStudioNode
        ? (await offered('CheckpointLoaderSimple', 'ckpt_name')).find((name) => /sam3/i.test(name)) ?? ''
        : '';
    const depthModels = await offered('LoadDA3Model', 'model_name');

    return {
        models,
        clipFiles: await offered('CLIPLoader', 'clip_name'),
        vaeFiles,
        loraFiles,
        samplers,
        schedulers,
        controlWeights,
        // The character adapter of ComfyUI-Anima-Ref-Adapter, the newest version
        refWeights: (await offered('AnimaRefAdapter', 'lora_name'))
            .filter((name) => /anima_ref_adapter/i.test(name) && loraFiles.includes(name)).sort((a, b) => version(a) - version(b)).pop() ?? '',
        inpaintWeights,
        hasRegionsNode,
        tagger,
        describer,
        hasStudioNode,
        hasLllite: await has('AnimaLLLiteApply_sdscripts', 'lllite_name'),
        finder,
        depthModel: depthModels.find((name) => /mono/i.test(name)) ?? depthModels[0] ?? '',
        upscaleModels: await offered('UpscaleModelLoader', 'model_name'),
    };
}
