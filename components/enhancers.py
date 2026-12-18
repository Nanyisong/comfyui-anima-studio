"""The folders of the small language models that enlarge a prompt."""

from pathlib import Path

import folder_paths

FILES = ("config.json", "model.safetensors", "tokenizer.model")


def enhancer_folders():
    """The models by name, looked for where the taggers are: beside every checkpoints folder too."""
    roots = [Path(folder_paths.models_dir)]
    roots += [Path(path).parent for path in folder_paths.get_folder_paths("checkpoints")]
    return {folder.name: folder
            for root in roots if (root / "prompt_enhancers").is_dir()
            for folder in sorted((root / "prompt_enhancers").iterdir())
            if all((folder / name).is_file() for name in FILES)}
