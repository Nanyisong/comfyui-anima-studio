# Developing Anima Studio

The code
---

Plain ES modules, no build step. `web/app.js` starts the `Studio` (`web/studio.js`), which
holds what the pages share; `blocks/reports.js` hands finished runs to them.

| Folder | What is there |
| --- | --- |
| `pages/` | A class for each tab, over `Page`; `ReworkPage` is the base of upscale, detailer and inpaint |
| `pipelines/` | A class for each kind of ComfyUI graph; they know nothing of the settings |
| `blocks/` | Parts of the screen: the stage, picture input, ControlNet, grid, gallery, queue, painting and so on |
| `i18n/` | The texts of the page and the code that shows them in the language chosen |
| `lora/` | The LoRA catalogue, the LoRA and Turbo pickers; `loralib/` is its server side; `components/` is the server side of the files to download |
| `comfy/` | Every request to the server: the ComfyUI API, user files, the library, depth maps and the queued runs |
| `core/` | Settings, their binding to the form, small helpers |
| `data/` | Work on texts and pictures that needs no screen |

A page gathers the parameters of its pipeline out of the settings of a run, and the
pipeline built from them is queued by `comfy/runs.js`.

Tests
---

`node --test` runs the unit tests of the page in under a second and
`<ComfyUI>/.venv/Scripts/python -m unittest discover -s tests` those of `loralib/`, which need
the aiohttp and Pillow of ComfyUI; run them after every change.

Before merging a larger change, `tests/e2e/walk.mjs` walks every tab in a headless browser against a made-up ComfyUI (it
takes about three minutes and queues nothing). Record it before and after a change and
compare the two logs with `tests/e2e/compare.mjs`.

Languages
---

All the text of the page is in `web/i18n/<code>.json`: a flat map of keys to texts, and
`_name` for the name the language is offered under. To add a language, copy `en.json` to
`<code>.json` (for example `de.json`), translate the values and set `_name`. The page and the
server find it by the file; nothing else has to change. Keep the `{names}` in a text as they are:
they are filled in when it is shown. A text that depends on a number is an object with the forms
of the language (`one`, `few`, `many`, `other`, as `Intl.PluralRules` names them); `other` is
needed. A key that is missing falls back to English. `node --test` checks that every language has
the same keys and places as English.

In the code a text is `t('key', { name: value })`, called when it is shown and not when the
module is loaded. In the markup it is `data-i18n="key"`, or `data-i18n-title`, `-placeholder`,
`-label` for an attribute. The server refuses with `Refused("server.key", name=value)`; the
page translates it.

Components
---

`components/catalog.py` lists the files the studio cannot generate without and where they are
downloaded from (the official Anima repository). Only an id of that list is sent by the page.
