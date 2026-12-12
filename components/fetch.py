"""Downloading the components: one at a time, with progress, each checked by its size."""

import asyncio
import itertools
import shutil
from pathlib import Path

import aiohttp

from ..loralib.catalog import Refused
from . import catalog

# A large file may take long; only silence ends it
TIMEOUT = aiohttp.ClientTimeout(total=None, sock_connect=30, sock_read=120)
# A broken connection is tried again from where it stopped
TRIES = 4
PAUSE = 3
# id of a component -> what the page is told of its download
jobs = {}
tasks = {}
numbers = itertools.count(1)
turn = None


def target_of(component, folders):
    """Where a file goes: the folder named after its kind, or else the first one ComfyUI reads.
    The first one of `diffusion_models` is the old `unet`."""
    paths = folders(component.folder)
    if not paths:
        raise Refused("server.noFolder", folder=component.folder)
    named = next((path for path in paths if Path(path).name == component.folder), paths[0])
    return Path(named) / component.file


async def receive(job, client, component, part):
    """Reads the file into `part`, going on from what an earlier try has left there."""
    have = part.stat().st_size if part.exists() else 0
    headers = {"Range": f"bytes={have}-"} if have else {}
    async with client.get(component.url, allow_redirects=True, headers=headers) as response:
        if response.status == 416 and have == component.size:
            return
        if response.status not in (200, 206):
            raise Refused("server.hubStatus", status=response.status)
        if "text/html" in response.headers.get("Content-Type", ""):
            raise Refused("server.pageInstead")
        # A server that sent the whole file again takes the file from its start
        if response.status == 200:
            have = 0
        job["total"] = have + (response.content_length or component.size - have)
        job["done"] = have
        if shutil.disk_usage(part.parent).free < job["total"] - have:
            raise Refused("server.noSpace")
        with part.open("ab" if have else "wb") as stream:
            async for block in response.content.iter_chunked(1 << 20):
                await asyncio.to_thread(stream.write, block)
                job["done"] += len(block)


async def run(component, target, session=aiohttp.ClientSession):
    job = jobs[component.id]
    part = target.with_name(target.name + ".part")
    # A broken connection leaves the part for the next try, or the next start
    keep = False
    try:
        async with turn:
            job["state"] = "loading"
            target.parent.mkdir(parents=True, exist_ok=True)
            async with session(timeout=TIMEOUT) as client:
                for attempt in range(TRIES):
                    try:
                        await receive(job, client, component, part)
                        break
                    except (aiohttp.ClientError, asyncio.TimeoutError, OSError):
                        keep = True
                        if attempt == TRIES - 1:
                            raise
                        await asyncio.sleep(PAUSE)
                keep = False
            if part.stat().st_size != component.size:
                raise Refused("server.badSize")
            part.replace(target)
        job["state"] = "done"
    except asyncio.CancelledError:
        keep = False
        job["state"] = "cancelled"
    except Refused as error:
        job.update(state="error", error=error.code, errorParams=error.params)
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as error:
        job.update(state="error", error="server.failed", errorParams={"problem": str(error) or type(error).__name__})
    finally:
        if not keep:
            part.unlink(missing_ok=True)
        tasks.pop(component.id, None)


def start(component_id, folders, listing, session=aiohttp.ClientSession):
    """Queues the download of a component of the list."""
    global turn
    component = catalog.by_id(component_id)
    if component is None:
        raise Refused("server.noSuchComponent")
    if catalog.has_file(component, listing):
        raise Refused("server.fileExists", name=component.file)
    if component_id in tasks:
        raise Refused("server.alreadyLoading")
    target = target_of(component, folders)
    jobs[component_id] = {"id": component_id, "number": next(numbers), "done": 0, "total": component.size,
                          "state": "waiting", "error": "", "errorParams": {}}
    turn = turn or asyncio.Lock()
    tasks[component_id] = asyncio.create_task(run(component, target, session))


def cancel(component_id):
    task = tasks.pop(component_id, None)
    if task:
        # A task cancelled before it began never gets to say so itself
        jobs[component_id]["state"] = "cancelled"
        task.cancel()
