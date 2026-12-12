"""What lies beside a LoRA: `name.metadata.json` in the format of Lora Manager, and the preview.

Fields the studio does not know are kept as they are.
"""

import hashlib
import json
import os
from pathlib import Path

PICTURES = (".png", ".jpeg", ".jpg", ".webp", ".gif")
VIDEOS = (".mp4", ".webm")
PREVIEWS = tuple(prefix + suffix for suffix in PICTURES + VIDEOS for prefix in (".preview", ""))
# The files that belong to a LoRA besides itself, by what follows its name
COMPANIONS = (".metadata.json", ".civitai.info", ".json", ".yaml", ".txt") + PREVIEWS


def beside(path, ending):
    """A companion of `path`; the name may have dots of its own, so nothing of it is cut."""
    return path.parent / (path.stem + ending)


def metadata_file(path):
    return beside(path, ".metadata.json")


def read(path):
    """What is written beside a LoRA; nothing for a missing or broken file."""
    try:
        data = json.loads(metadata_file(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def fresh(path):
    """The metadata of a LoRA nothing is known about, with every field Lora Manager asks for."""
    stat = path.stat()
    return {
        "file_name": path.stem, "model_name": path.stem, "file_path": path.as_posix(), "size": stat.st_size,
        "modified": stat.st_mtime, "sha256": "", "base_model": "Unknown", "preview_url": "",
        "preview_nsfw_level": 0, "notes": "", "from_civitai": False, "civitai": {}, "tags": [],
        "modelDescription": "", "usage_tips": "{}",
    }


def replace(target, text):
    """Written beside and put in place, so that a crash does not leave half a file."""
    new = target.with_name(target.name + ".new")
    new.write_text(text, encoding="utf-8")
    os.replace(new, target)


def write(path, data):
    target = metadata_file(path)
    if target.is_file():
        try:
            json.loads(target.read_text(encoding="utf-8"))
        except ValueError:
            # Kept aside to be mended by hand, instead of being written over
            os.replace(target, target.with_name(target.name + ".damaged"))
    replace(target, json.dumps(data, ensure_ascii=False, indent=2))


def update(path, change):
    """Applies `change` to the metadata of a LoRA, making it first if there is none."""
    data = read(path) or fresh(path)
    change(data)
    write(path, data)
    return data


def preview(path, written=None):
    """The preview of a LoRA: the one its metadata names, if it lies beside it, else by name."""
    written = read(path).get("preview_url") if written is None else written
    if written:
        named = Path(written)
        if named.parent == path.parent and named.suffix.lower() in PICTURES + VIDEOS and named.is_file():
            return named
    for ending in PREVIEWS:
        found = beside(path, ending)
        if found.is_file():
            return found
    return None


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while block := stream.read(1 << 22):
            digest.update(block)
    return digest.hexdigest()


def known_hash(path):
    """The SHA256 of a LoRA, from its metadata if it is written there, else counted."""
    return (read(path).get("sha256") or sha256(path)).lower()
