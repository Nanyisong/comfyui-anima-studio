// What every run that draws is made of: the model, the texts and the sampler. The
// settings of the generation tab, which the other tabs draw with too.

export const runOf = (values, prompt = values.prompt) => ({
    model: values.model,
    clip: values.clipModel,
    vae: values.vaeModel,
    loras: values.loras,
    turbo: values.turbo ? { file: values.turboLora, strength: values.turboStrength } : null,
    prompt,
    negative: values.negative,
    seed: values.seed,
    steps: values.steps,
    cfg: values.cfg,
    sampler: values.sampler,
    scheduler: values.scheduler,
});
