"""What the studio changes of ComfyUI's previews through `lighttaew2_1`.

A correction: ComfyUI gives that decoder the latents as the sampler holds them, while it reads them as the
VAE does, so the preview comes out dark and striped. Here they are scaled back first. This
reaches every such preview of ComfyUI, not only those of the studio. Once ComfyUI gives the
decoder a latent format of its own, this does nothing; a correction of the previewer itself
would have to take the correction away.

A saving: the page shows only every so many steps and says so with its run, and only those are
decoded. Runs that say nothing, so all that are not the studio's, are previewed as before.
"""

import functools
import logging

# The latents of Wan 2.1, which are those of Anima
CHANNELS = 16
# What the page puts beside a run: it shows every so many steps of it
EVERY = "anima_studio_preview_every"

# Set for the step that is not to be decoded
skip = {"step": False}


def corrected(decode, scale_back):
    """The method of the previewer, with `scale_back` done to what its decoder cannot read."""
    @functools.wraps(decode)
    def decode_latent_to_preview(self, x0):
        model = self.taesd.first_stage_model
        # Only the light decoder is loaded without a format; the other one scales by itself
        if getattr(model, "latent_format", "unknown") is None and getattr(model, "latent_channels", 0) == CHANNELS:
            x0 = scale_back(x0)
        return decode(self, x0)

    decode_latent_to_preview.anima_studio = True
    return decode_latent_to_preview


def every_running(queue):
    """How often the run being drawn wants its preview, 0 if it has not said."""
    for item in list(queue.currently_running.values()):
        try:
            return max(0, int(item[3].get(EVERY, 0)))
        except (AttributeError, IndexError, TypeError, ValueError):
            return 0
    return 0


def paced(prepare, every):
    """`prepare_callback` of ComfyUI, marking the steps the page will not show: those between
    every so many, and the last, whose preview would give way to the picture at once."""
    @functools.wraps(prepare)
    def prepare_callback(*args, **kwargs):
        callback = prepare(*args, **kwargs)
        interval = every()
        if not interval:
            return callback

        def step_callback(step, x0, x, total_steps):
            skip["step"] = step + 1 >= total_steps or (step + 1) % interval != 0
            try:
                return callback(step, x0, x, total_steps)
            finally:
                skip["step"] = False
        return step_callback

    prepare_callback.anima_studio = True
    return prepare_callback


def sparing(decode):
    """The method that makes the message of a preview, making none for a step not shown."""
    @functools.wraps(decode)
    def decode_latent_to_preview_image(self, preview_format, x0):
        return None if skip["step"] else decode(self, preview_format, x0)

    decode_latent_to_preview_image.anima_studio = True
    return decode_latent_to_preview_image


def running():
    from server import PromptServer
    return every_running(PromptServer.instance.prompt_queue)


def install():
    try:
        import comfy.latent_formats
        import latent_preview
        previewer = latent_preview.TAEHVPreviewerImpl

        decode = previewer.decode_latent_to_preview
        if not getattr(decode, "anima_studio", False):
            previewer.decode_latent_to_preview = corrected(decode, comfy.latent_formats.Wan21().process_out)
        # The samplers take both from the module at every run
        if not getattr(latent_preview.prepare_callback, "anima_studio", False):
            previewer.decode_latent_to_preview_image = sparing(previewer.decode_latent_to_preview_image)
            latent_preview.prepare_callback = paced(latent_preview.prepare_callback, running)
    except (ImportError, AttributeError) as error:
        # A ComfyUI built otherwise: the studio works, only the sharper preview may look wrong
        logging.info("Anima Studio: the preview is left as ComfyUI makes it (%s)", error)
