"""Regions: what is written for a rectangle is drawn in it.

The model reads one prompt: the common one, then a sentence for every region that tells where
it is and what is in it ("On the left: ..."). In cross-attention the places of a region hear
their own sentence louder and none of the others, and what no region covers hears none of
them. So the traits of one region do not settle on another, and its content has to appear
inside its rectangle. The model is called no more often than usual.
"""

import math

import torch
import torch.nn.functional as F

import comfy.patcher_extension
from comfy.ldm.modules.attention import AttentionTensorContainer, optimized_attention

WRAPPER_KEY = "anima_studio_regions"
MOST = 8
# How much louder the places of a region hear its own words, and what is left of them
# outside it; the logarithms bias the attention. Soft borders join the parts of the picture
# better, but hold sizes and places worse
STRICT = (4.0, 1e-4)
SOFT = (2.0, 0.1)
# A region of this part of the picture or more with another lying on it is the background of
# that one, and has no side
BACKGROUND = 0.6
# A rectangle with this part of it inside a larger one lies on it, as a thing on a background
INSIDE = 0.7
END_TOKEN = 1
ORDINALS = ("First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth")


def box_of(mask):
    """The rectangle around a mask as (x, y, w, h) in shares of the picture, None for an empty one."""
    ys, xs = (mask > 0.5).nonzero(as_tuple=True)
    if not len(ys):
        return None
    height, width = mask.shape
    left, top = int(xs.min()) / width, int(ys.min()) / height
    return left, top, (int(xs.max()) + 1) / width - left, (int(ys.max()) + 1) / height - top


def lies_in(a, b):
    """Whether the smaller of two rectangles mostly lies in the larger one."""
    (x, y, w, h), (ox, oy, ow, oh) = a, b
    common = max(0.0, min(x + w, ox + ow) - max(x, ox)) * max(0.0, min(y + h, oy + oh) - max(y, oy))
    return common >= INSIDE * min(w * h, ow * oh)


def divide(masks, boxes):
    """The masks without their overlaps.

    A rectangle lying inside another takes its place from it whole. Two that only reach into
    each other, as figures side by side, share the overlap: every place goes to the one it is
    deeper in.
    """
    height, width = masks[0].shape
    ys = (torch.arange(height, device=masks[0].device)[:, None] + 0.5) / height
    xs = (torch.arange(width, device=masks[0].device)[None, :] + 0.5) / width
    depth = [torch.maximum((xs - x - w / 2).abs() / (w / 2), (ys - y - h / 2).abs() / (h / 2)) for x, y, w, h in boxes]
    divided = []
    for i, (mask, (x, y, w, h)) in enumerate(zip(masks, boxes)):
        for j, (other, (ox, oy, ow, oh)) in enumerate(zip(masks, boxes)):
            if i == j:
                continue
            if lies_in((x, y, w, h), (ox, oy, ow, oh)):
                theirs = (ow * oh, j) < (w * h, i)
            else:
                theirs = (depth[j] < depth[i]) | ((depth[j] == depth[i]) & (j < i))
            mask = torch.where((other > 0.5) & torch.as_tensor(theirs, device=mask.device), 0.0, mask)
        divided.append(mask)
    return divided


def region_for(spot, regions):
    """The region most of a spot's mask [H, W] lies in, None if most of it lies in none.
    `regions` are dicts with x, y, w, h in shares of the picture."""
    if not regions:
        return None
    height, width = spot.shape
    boxes = [(each["x"], each["y"], each["w"], each["h"]) for each in regions]
    masks = []
    for x, y, w, h in boxes:
        mask = spot.new_zeros(height, width)
        mask[round(y * height):round((y + h) * height), round(x * width):round((x + w) * width)] = 1
        masks.append(mask)
    solid = spot > 0.5
    held = [float(mask[solid].sum()) for mask in divide(masks, boxes)]
    best = max(range(len(regions)), key=held.__getitem__, default=None)
    return regions[best] if best is not None and held[best] > 0.5 * float(solid.sum()) else None


def places_of(boxes):
    """Where each rectangle lies, in words; counted from the left when two would share them.
    Empty for one large rectangle: it is the picture, and words of a place make a second figure
    or cut the picture in two."""
    if len(boxes) == 1 and boxes[0][2] * boxes[0][3] >= BACKGROUND:
        return [""]
    found = []
    for number, (x, y, w, h) in enumerate(boxes):
        column = 0 if x + w / 2 < 1 / 3 else 2 if x + w / 2 > 2 / 3 else 1
        row = 0 if y + h / 2 < 1 / 3 else 2 if y + h / 2 > 2 / 3 else 1
        # A large rectangle with nothing on it holds a figure: called the background, that
        # figure would be drawn a second time behind itself
        if w * h >= BACKGROUND and any(other != number and ow * oh < w * h and lies_in((x, y, w, h), (ox, oy, ow, oh))
                                       for other, (ox, oy, ow, oh) in enumerate(boxes)):
            found.append("In the background")
        elif row == 1:
            found.append(("On the left", "In the middle", "On the right")[column])
        else:
            edge = "At the top" if row == 0 else "At the bottom"
            found.append(edge if column == 1 else f"{edge} {'left' if column == 0 else 'right'}")
    if len(set(found)) < len(found):
        order = sorted(range(len(boxes)), key=lambda i: boxes[i][0] + boxes[i][2] / 2)
        found = [f"{ORDINALS[order.index(i)]} from the left" for i in range(len(boxes))]
    return found


def from_left(boxes):
    """The order the sentences stand in; of two one above the other the first given goes first."""
    return sorted(range(len(boxes)), key=lambda i: boxes[i][0] + boxes[i][2] / 2)


def compose(prompt, boxes, texts, placed=True):
    """The prompt of the whole picture and the sentence of every region in it. Without `placed`
    the sentences do not say where: "on the left" keeps figures apart, and they cannot embrace."""
    sentences = [f"{text.strip().rstrip(' ,.')}." for text in texts]
    if placed:
        sentences = [f"{place}: {sentence}" if place else sentence for place, sentence in zip(places_of(boxes), sentences)]
    head = prompt.strip().rstrip(" ,")
    if head and head[-1] not in ".!?":
        head += "."
    return " ".join(part for part in [head, *(sentences[i] for i in from_left(boxes))] if part), sentences


def span_of(whole, piece, before=None):
    """The indices the tokens of `piece` have in `whole`, the last time it stands before `before`;
    the end token of `piece` is left out."""
    if piece and piece[-1] == END_TOKEN:
        piece = piece[:-1]
    for start in range((len(whole) if before is None else before) - len(piece), -1, -1):
        if whole[start:start + len(piece)] == piece:
            return list(range(start, start + len(piece)))
    raise ValueError("Anima Studio: the text of a region was not found in the composed prompt")


def spans_of(ids, composed, sentences, boxes):
    """The indices of every region's sentence in the composed prompt; `ids` gives the tokens of a text."""
    # From the last sentence back, so that two regions with the same words get one each
    whole, spans, before = ids(composed), [None] * len(sentences), None
    for number in reversed(from_left(boxes)):
        spans[number] = span_of(whole, ids(sentences[number]), before)
        before = spans[number][0]
    return spans


def shares(masks, height, width):
    """Masks of the regions on the grid of the tokens, never adding up to more than one."""
    stack = torch.stack([F.interpolate(mask[None, None], (height, width), mode="area")[0, 0] for mask in masks])
    return (stack / stack.sum(0).clamp(min=1.0)).flatten(1)


def attend(q, k, v, bias=None):
    """Attention of tensors [B, S, H, D]; `bias` is added to the score of every key."""
    heads, head = q.shape[2], q.shape[3]
    q, k, v = (tensor.transpose(1, 2) for tensor in (q, k, v))
    mask = None if bias is None else bias[None, None, None, :].to(q.dtype)
    return optimized_attention(q, k, v, heads, mask=mask, skip_reshape=True).reshape(q.shape[0], -1, heads * head)


class Routing:
    """Who hears which words during one call of the model."""

    def __init__(self, share, spans, rows, loudness):
        self.boost, self.outside = loudness
        self.spans = spans          # the keys of the sentence of each region
        self.rows = rows            # the rows of the batch that are the positive prompt
        covered = share.sum(0)
        groups = [(number, (row > 0.5).nonzero().flatten()) for number, row in enumerate(share)]
        groups.append((None, (covered <= 0.5).nonzero().flatten()))
        self.groups = [(number, places) for number, places in groups if len(places)]

    def bias(self, like, keys, number):
        bias = like.new_zeros(keys)
        for other, span in enumerate(self.spans):
            bias[span] = math.log(self.boost if other == number else self.outside)
        return bias

    def cross(self, q, k, v, **kwargs):
        if isinstance(q, AttentionTensorContainer):
            q, k, v = q.take(), k.take(), v.take()
        out = attend(q, k, v)
        rows = torch.tensor(self.rows, device=out.device)
        for number, places in self.groups:
            own = attend(q[self.rows][:, places], k[self.rows], v[self.rows], self.bias(q, k.shape[1], number))
            piece = out.index_select(0, rows).index_copy(1, places, own.to(out.dtype))
            out = out.index_copy(0, rows, piece)
        return out


def regional_wrapper(masks, spans, loudness):
    def wrapper(executor, x, timesteps, context, *args, **kwargs):
        kinds = kwargs.get("transformer_options", {}).get("cond_or_uncond")
        if not kinds:
            return executor(x, timesteps, context, *args, **kwargs)
        per = x.shape[0] // len(kinds)
        rows = [i * per + j for i, kind in enumerate(kinds) if kind == 0 for j in range(per)]
        if not rows:
            return executor(x, timesteps, context, *args, **kwargs)
        dm = executor.class_obj
        height, width = (math.ceil(side / dm.patch_spatial) for side in x.shape[-2:])
        share = shares([mask.to(context.device) for mask in masks], height, width)
        routing = Routing(share, spans, rows, loudness)
        replaced = []
        try:
            for block in dm.blocks:
                replaced.append((block.cross_attn, block.cross_attn.attn_op))
                block.cross_attn.attn_op = routing.cross
            return executor(x, timesteps, context, *args, **kwargs)
        finally:
            for attention, op in replaced:
                attention.attn_op = op

    return wrapper


class AnimaStudioRegions:
    DESCRIPTION = ("Draws in each rectangle what is written for it. Write the scene and the number of "
                   "figures in the prompt, the details in the texts of the regions. Sample with the "
                   "conditioning this node returns.")

    @classmethod
    def INPUT_TYPES(cls):
        optional = {}
        for number in range(2, MOST + 1):
            optional[f"mask_{number}"] = ("MASK",)
            optional[f"text_{number}"] = ("STRING", {"multiline": True, "default": ""})
        optional["soft_borders"] = ("BOOLEAN", {"default": False, "tooltip": "for a picture that falls apart into "
                                               "panels; sizes and places are held worse"})
        optional["close_contact"] = ("BOOLEAN", {"default": False, "tooltip": "for figures that embrace or lean on "
                                                "each other; extra figures come up more often"})
        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "prompt": ("STRING", {"multiline": True, "default": ""}),
                "mask_1": ("MASK",),
                "text_1": ("STRING", {"multiline": True, "default": ""}),
            },
            "optional": optional,
        }

    RETURN_TYPES = ("MODEL", "CONDITIONING")
    RETURN_NAMES = ("model", "positive")
    FUNCTION = "apply"
    CATEGORY = "Anima Studio"

    def apply(self, model, clip, prompt, soft_borders=False, close_contact=False, **inputs):
        regions = []
        for number in range(1, MOST + 1):
            mask, text = inputs.get(f"mask_{number}"), inputs.get(f"text_{number}", "")
            if mask is None or not text.strip():
                continue
            mask = mask.reshape(-1, *mask.shape[-2:])[0].float()
            box = box_of(mask)
            if box:
                regions.append((mask, box, text))
        if not regions:
            return (model, clip.encode_from_tokens_scheduled(clip.tokenize(prompt)))
        masks, boxes, texts = zip(*regions)
        composed, sentences = compose(prompt, boxes, texts, not close_contact)
        tokens = clip.tokenize(composed)
        if "t5xxl" not in tokens:
            raise ValueError("Anima Studio: regions need the text encoder of Anima")
        ids = lambda text: [token[0] for token in clip.tokenize(text)["t5xxl"][0]]
        spans = spans_of(ids, composed, sentences, boxes)
        patched = model.clone()
        masks = divide(masks, boxes)
        patched.add_wrapper_with_key(comfy.patcher_extension.WrappersMP.DIFFUSION_MODEL, WRAPPER_KEY,
                                     regional_wrapper(masks, spans, SOFT if soft_borders else STRICT))
        return (patched, clip.encode_from_tokens_scheduled(tokens))


NODE_CLASS_MAPPINGS = {"AnimaStudioRegions": AnimaStudioRegions}
