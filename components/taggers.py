"""The folders of the booru taggers."""

from pathlib import Path

import folder_paths


def tagger_folders():
    """The taggers by name. models/taggers is looked for beside every checkpoints folder too,
    so that a models directory set in extra_model_paths is found."""
    roots = [Path(folder_paths.models_dir)]
    roots += [Path(path).parent for path in folder_paths.get_folder_paths("checkpoints")]
    return {folder.name: folder
            for root in roots if (root / "taggers").is_dir()
            for folder in sorted((root / "taggers").iterdir())
            if (folder / "model.onnx").is_file() and (folder / "selected_tags.csv").is_file()}
