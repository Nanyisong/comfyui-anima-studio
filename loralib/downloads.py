"""Downloading a LoRA by its Civitai link: one at a time, with progress, checked by its hash."""

import asyncio
import hashlib
import itertools
import shutil

import aiohttp

from . import catalog, civitai, files, sidecar
from .catalog import Refused

KINDS = ("LORA", "LoCon", "DoRA")
# A large file may take long; only silence ends it
TIMEOUT = aiohttp.ClientTimeout(total=None, sock_connect=30, sock_read=120)
# id -> what the page is told of a download
jobs = {}
tasks = {}
numbers = itertools.count(1)
turn = None


def brief(version, have):
    file = civitai.main_file(version)
    return {
        "id": version.get("id"),
        "name": version.get("name") or "",
        "base": version.get("baseModel") or "",
        "words": version.get("trainedWords") or [],
        "file": file.get("name") if file else "",
        "size": round((file.get("sizeKB") or 0) * 1024) if file else 0,
        "installed": version.get("id") in have,
    }


async def resolve(url):
    """The versions behind a link, to choose from."""
    model_id, version_id = civitai.parse_link(url)
    async with civitai.session() as client:
        if not model_id:
            version = await civitai.ask(client, f"/model-versions/{version_id}")
            model_id = version.get("modelId") if version else None
        model = await civitai.ask(client, f"/models/{model_id}") if model_id else None
    if not model:
        raise Refused("server.noModel")
    if model.get("type") not in KINDS:
        raise Refused("server.notLoraType", type=model.get("type"))
    have = await asyncio.to_thread(civitai.installed)
    versions = [brief(version, have) for version in model.get("modelVersions") or []]
    versions = [version for version in versions if version["file"]]
    chosen = version_id if any(version["id"] == version_id for version in versions) else (versions[0]["id"] if versions else None)
    return {"title": model.get("name") or "", "versions": versions, "chosen": chosen}


async def start(version_id, root, folder):
    """Queues the download of a version into a folder of a LoRA root."""
    global turn
    async with civitai.session() as client:
        version = await civitai.ask(client, f"/model-versions/{int(version_id)}")
        if not version:
            raise Refused("server.noVersion")
        model = await civitai.ask(client, f"/models/{version['modelId']}")
    if not model or model.get("type") not in KINDS:
        raise Refused("server.notLora")
    file = civitai.main_file(version)
    if not file:
        raise Refused("server.noSafetensors")
    name = files.safe_name(file["name"].removesuffix(".safetensors")) + ".safetensors"
    target = files.folder_in(root, folder) / name
    if target.exists() or any(job["target"] == str(target) and job["state"] in ("waiting", "loading") for job in jobs.values()):
        raise Refused("server.fileExists", name=name)
    job_id = str(next(numbers))
    jobs[job_id] = {
        "id": job_id, "title": model.get("name") or name, "file": name, "target": str(target),
        "done": 0, "total": round((file.get("sizeKB") or 0) * 1024), "state": "waiting", "error": "", "errorParams": {},
    }
    turn = turn or asyncio.Lock()
    tasks[job_id] = asyncio.create_task(run(job_id, version, model, file, target))
    return job_id


async def receive(job, client, url, part):
    """Reads the file into `part` and returns its SHA256."""
    digest = hashlib.sha256()
    response = await civitai.open_download(client, url)
    async with response:
        if response.status in (401, 403):
            raise Refused("server.needApiKey")
        if response.status != 200:
            raise Refused("server.civitaiStatus", status=response.status)
        if "text/html" in response.headers.get("Content-Type", ""):
            raise Refused("server.pageInstead")
        job["total"] = response.content_length or job["total"]
        if job["total"] and shutil.disk_usage(part.parent).free < job["total"]:
            raise Refused("server.noSpace")
        with part.open("wb") as stream:
            async for block in response.content.iter_chunked(1 << 20):
                await asyncio.to_thread(stream.write, block)
                digest.update(block)
                job["done"] += len(block)
    return digest.hexdigest()


async def run(job_id, version, model, file, target):
    job = jobs[job_id]
    part = target.with_name(target.name + ".part")
    try:
        async with turn:
            job["state"] = "loading"
            target.parent.mkdir(parents=True, exist_ok=True)
            url = file.get("downloadUrl") or f"{civitai.SITE}/api/download/models/{version['id']}"
            async with civitai.session(TIMEOUT) as client:
                digest = await receive(job, client, url, part)
                expected = str((file.get("hashes") or {}).get("SHA256") or "").lower()
                if expected and expected != digest:
                    raise Refused("server.badHash")
                # A LoRA may have been renamed or moved to this name while the file came
                if target.exists():
                    raise Refused("server.fileExists", name=target.name)
                part.replace(target)

                def change(data):
                    data["sha256"] = digest
                    civitai.record(data, version, model)

                sidecar.update(target, change)
                await civitai.fetch_preview(client, target, version)
        job["state"] = "done"
    except asyncio.CancelledError:
        job["state"] = "cancelled"
    except Refused as error:
        job.update(state="error", error=error.code, errorParams=error.params)
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as error:
        job.update(state="error", error="server.failed", errorParams={"problem": str(error) or type(error).__name__})
    finally:
        part.unlink(missing_ok=True)
        tasks.pop(job_id, None)
        catalog.forget(target)


def state():
    return [{key: value for key, value in job.items() if key != "target"} for job in jobs.values()]


def cancel(job_id):
    """Stops a download; a finished one is taken off the list."""
    if job_id in tasks:
        tasks[job_id].cancel()
    else:
        jobs.pop(job_id, None)
