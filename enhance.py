"""More of a prompt from a few tags, by TIPO (KBlueLeaf): a small model made for this.

A model is a folder in models/prompt_enhancers. It is read from the disk only, and no code of
it is run. It waits in the memory of the computer and is on the graphics card only while it
writes. It is asked outside the queue of ComfyUI: a run of another graph would make ComfyUI
drop the image model, and the next picture would wait for it to be loaded again. The requests
are built as KGen builds them.
"""

import functools

import torch

RATINGS = ("safe", "sensitive", "nsfw", "explicit")


@functools.lru_cache(maxsize=1)
def load(folder):
    from transformers import AutoModelForCausalLM, AutoTokenizer

    options = {"local_files_only": True, "trust_remote_code": False}
    tokenizer = AutoTokenizer.from_pretrained(folder, **options)
    model = AutoModelForCausalLM.from_pretrained(folder, use_safetensors=True, dtype=torch.float32, **options)
    return tokenizer, model.eval()


QUALITY = "masterpiece, best quality"


def head(rating, about=None):
    """The fields before the request, in the order KGen writes them; `about` may name the
    artist, characters, copyrights and quality."""
    about = about or {}
    # A field is one line: a line of its own would be read as another field
    given = {key: " ".join(str(about.get(key, "")).split())[:300]
             for key in ("artist", "characters", "copyrights", "quality")}
    fields = [("rating", rating), *((key, given[key]) for key in ("artist", "characters", "copyrights")),
              ("quality", given["quality"] or QUALITY)]
    return "".join(f"{key}: {value}\n" for key, value in fields if value)


def tags_request(idea, length, rating, about=None):
    return f"{head(rating, about)}target: <|{length}|>\ntag: {idea}"


def text_request(tags, length, rating, about=None):
    return f"{head(rating, about)}target: <|{length}|> <|tag_to_long|>\ntag: {tags}\nlong:"


def pick(logits, generator):
    """The next token: temperature 0.35, then the 60 likeliest, 95% of them, none under a tenth of the first."""
    chances, tokens = torch.softmax(logits / 0.35, dim=-1).topk(min(60, logits.shape[-1]))
    before = chances.cumsum(0) - chances
    kept = (before < 0.95 * chances.sum()) & (chances >= 0.1 * chances[0])
    return int(tokens[kept][torch.multinomial(chances[kept], 1, generator=generator)])


def write(tokenizer, model, device, request, seed):
    """What the model adds to the line the request ends with.

    Its own generator: the one of torch belongs to whatever picture is being drawn meanwhile.
    """
    generator = torch.Generator().manual_seed(seed)
    step = tokenizer(request, return_tensors="pt").input_ids.to(device)
    made, past = [], None
    with torch.no_grad():
        for _ in range(384):
            out = model(step, past_key_values=past, use_cache=True)
            past = out.past_key_values
            token = pick(out.logits[0, -1].float().cpu(), generator)
            if token == tokenizer.eos_token_id:
                break
            made.append(token)
            if "\n" in tokenizer.decode(made):
                break
            step = torch.tensor([[token]], device=device)
    return tokenizer.decode(made, skip_special_tokens=True).split("\n")[0].strip()


def enlarge(write_line, idea, length, sentences, rating="safe", about=None):
    """{"tags": the added ones, "text": sentences about the whole}; `write_line(request, step)`."""
    tags = write_line(tags_request(idea, length, rating, about), 0).strip(" ,")
    text = write_line(text_request(f"{idea}, {tags}".strip(" ,"), length, rating, about), 1) if sentences else ""
    return {"tags": tags, "text": text}


def run(folder, idea, length, sentences, seed, rating, about, device):
    """`enlarge` with the model of `folder` on `device`, which it leaves when it is done."""
    tokenizer, network = load(folder)
    # Half precision on the card; the processor is slow at it
    if device.type != "cpu":
        network.to(device=device, dtype=torch.float16)

    def write_line(request, step):
        return write(tokenizer, network, device, request, (seed + step) % 2 ** 63)

    try:
        return enlarge(write_line, idea, length, sentences, rating, about)
    finally:
        network.to(device="cpu", dtype=torch.float32)
