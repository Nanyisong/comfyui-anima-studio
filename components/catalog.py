"""What the studio needs from the folders of models: the list, and what of it is there.

Only files of the list can be asked for, so the page never sends an address.
"""

import re
from dataclasses import asdict, dataclass

HUB = "https://huggingface.co/circlestone-labs/Anima/resolve/main/split_files"


@dataclass(frozen=True)
class Component:
    id: str
    # The folder of ComfyUI it belongs in, by the name folder_paths knows
    folder: str
    file: str
    url: str
    size: int
    # Without a required one nothing can be generated
    required: bool
    # What the page says of it: "model", "encoder", "vae"
    role: str
    # Another file whose name matches is as good: whoever has some Anima model needs no more
    like: str = ""


CATALOG = (
    Component("model", "diffusion_models", "anima-aesthetic-v1.1.safetensors",
              f"{HUB}/diffusion_models/anima-aesthetic-v1.1.safetensors", 4182230656, True, "model", like="anima"),
    Component("encoder", "text_encoders", "qwen_3_06b_base.safetensors",
              f"{HUB}/text_encoders/qwen_3_06b_base.safetensors", 1192135096, True, "encoder"),
    Component("vae", "vae", "qwen_image_vae.safetensors",
              f"{HUB}/vae/qwen_image_vae.safetensors", 253806246, True, "vae"),
    Component("turbo", "diffusion_models", "anima-turbo-v1.2.safetensors",
              f"{HUB}/diffusion_models/anima-turbo-v1.2.safetensors", 4182230656, False, "turbo", like="turbo"),
)


def by_id(component_id):
    return next((each for each in CATALOG if each.id == component_id), None)


def basename(name):
    return str(name).replace("\\", "/").rsplit("/", 1)[-1]


def has_file(component, listing):
    """Whether ComfyUI lists this very file, in whatever subfolder; `listing(folder)` gives its names."""
    return any(basename(name) == component.file for name in listing(component.folder))


def is_present(component, listing):
    """Whether the studio has what it needs of this kind: the file, or one like it."""
    names = [basename(name) for name in listing(component.folder)]
    return component.file in names or bool(component.like and any(re.search(component.like, name, re.I) for name in names))


def overview(listing):
    """Every component as the page sees it, with whether it is already in place."""
    return [{**asdict(each), "url": None, "present": is_present(each, listing)} for each in CATALOG]
