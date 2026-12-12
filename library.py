"""The gallery: the pictures of the studio as they lie in the output folder.

Favorites are a list in the user folder; a deleted picture is moved to a folder
of its own, so that it can be brought back.
"""

import asyncio
import hashlib
import json
import os
from pathlib import Path

from aiohttp import web
from PIL import Image, ImageOps

import folder_paths
from server import PromptServer

PREFIX = "AnimaStudio"
TRASH = "_anima_trash"
THUMBNAIL = 320
# The texts of a picture by its name, read again only when the file changes
read_before = {}


def output():
    return Path(folder_paths.get_output_directory()).resolve()


def picture(name):
    """The file of a picture of the studio; anything else is refused."""
    root = output()
    path = (root / name).resolve()
    if not (path.is_relative_to(root) and path.name.startswith(PREFIX) and path.suffix == ".png" and path.is_file()):
        raise web.HTTPNotFound()
    return path


def searchable(texts):
    """The prompts of a picture as one lowercase line."""
    try:
        if "anima_studio" in texts:
            return str(json.loads(texts["anima_studio"]).get("prompt", "")).lower()
        graph = json.loads(texts.get("prompt", "{}"))
        return " ".join(node["inputs"]["text"] for node in graph.values()
                        if isinstance(node["inputs"].get("text"), str)).lower()
    except (ValueError, KeyError, TypeError, AttributeError):
        return ""


def describe(path, name):
    """(mtime, texts, searchable line) of a picture."""
    mtime = path.stat().st_mtime
    known = read_before.get(name)
    if known and known[0] == mtime:
        return known
    try:
        with Image.open(path) as image:
            info = image.info
    except OSError:
        info = {}
    texts = {key: info[key] for key in ("anima_studio", "prompt") if isinstance(info.get(key), str)}
    # The graph is large, and not needed beside the settings of the studio
    line = searchable(texts)
    if "anima_studio" in texts:
        texts.pop("prompt", None)
    read_before[name] = (mtime, texts, line)
    return read_before[name]


def favorites_file():
    return Path(folder_paths.get_user_directory()) / "anima-studio-favorites.json"


def favorites():
    try:
        return set(json.loads(favorites_file().read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return set()


def mark(name, on):
    path = favorites_file()
    try:
        marked = set(json.loads(path.read_text(encoding="utf-8")))
    except FileNotFoundError:
        marked = set()
    except ValueError:
        # Kept aside to be mended by hand, instead of being written over
        os.replace(path, path.with_suffix(".damaged.json"))
        marked = set()
    marked.add(name) if on else marked.discard(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    # Written beside and put in place, so that a crash does not leave half a file
    fresh = path.with_suffix(".new")
    fresh.write_text(json.dumps(sorted(marked)), encoding="utf-8")
    os.replace(fresh, path)


def uses(texts, lora):
    """Whether a picture of the studio was made with a LoRA, named with or without its folder."""
    try:
        settings = json.loads(texts["anima_studio"])
        names = [item["name"] for item in settings.get("loras") or [] if item.get("active", True)] if settings.get("lorasOn", True) else []
        return any(lora == name or lora.rsplit("/", 1)[-1] == name for name in names)
    except (ValueError, KeyError, TypeError, AttributeError):
        return False


def listing(offset, limit, query, only_favorites, lora=""):
    root = output()
    marked = favorites()
    files = []
    for path in root.rglob(f"{PREFIX}*.png"):
        name = path.relative_to(root).as_posix()
        if name.startswith(TRASH + "/") or (only_favorites and name not in marked):
            continue
        files.append((path.stat().st_mtime, name, path))
    files.sort(reverse=True)
    words = query.lower().split()
    if words:
        files = [item for item in files if all(word in describe(item[2], item[1])[2] for word in words)]
    if lora:
        files = [item for item in files if uses(describe(item[2], item[1])[1], lora)]
    items = [{"name": name, "mtime": mtime, "favorite": name in marked, "texts": describe(path, name)[1]}
             for mtime, name, path in files[offset:offset + limit]]
    return {"total": len(files), "items": items}


def trash(name):
    path = picture(name)
    target = output() / TRASH / name
    target.parent.mkdir(parents=True, exist_ok=True)
    number = 1
    while target.exists():
        target = target.with_name(f"{path.stem}-{number}{path.suffix}")
        number += 1
    path.rename(target)
    mark(name, False)
    read_before.pop(name, None)


def thumbnail(name):
    path = picture(name)
    key = hashlib.sha1(f"{path}|{path.stat().st_mtime}".encode()).hexdigest()
    small = Path(folder_paths.get_temp_directory()) / "anima-studio-thumbs" / f"{key}.webp"
    if not small.is_file():
        small.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(path) as image:
            ImageOps.contain(image.convert("RGB"), (THUMBNAIL, THUMBNAIL)).save(small, quality=82)
    return small


@PromptServer.instance.routes.get("/anima-studio/library")
async def library_list(request):
    query = request.query
    try:
        offset, limit = max(0, int(query.get("offset", 0))), min(200, max(1, int(query.get("limit", 30))))
    except ValueError:
        raise web.HTTPBadRequest()
    return web.json_response(await asyncio.to_thread(
        listing, offset, limit, query.get("query", ""), query.get("favorites") == "1", query.get("lora", "")))


@PromptServer.instance.routes.get("/anima-studio/library/thumb")
async def library_thumb(request):
    path = await asyncio.to_thread(thumbnail, request.query.get("name", ""))
    return web.FileResponse(path, headers={"Cache-Control": "max-age=86400"})


@PromptServer.instance.routes.post("/anima-studio/library/favorite")
async def library_favorite(request):
    body = await request.json()
    picture(body["name"])
    mark(body["name"], bool(body["on"]))
    return web.json_response({})


@PromptServer.instance.routes.post("/anima-studio/library/delete")
async def library_delete(request):
    trash((await request.json())["name"])
    return web.json_response({})
