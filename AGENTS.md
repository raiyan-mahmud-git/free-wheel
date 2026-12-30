# FREEWHEEL: project rules

Save this file as `AGENTS.md` (or `CLAUDE.md`) in the project root. Every step prompt assumes you have read it.

## What the project is
FREEWHEEL is a first-person open-world cycling game that runs in the browser: WebGL2, Web Audio and plain JavaScript. It started as one file, `freewheel.html` (about 4000 lines), with no libraries and no asset files. The world is generated from noise functions.

## Who you are working with
The owner is a computer science student who is learning Python and web development through projects. Write readable code. In your reports, explain the important decisions in simple language.

## Hard rules
1. Vanilla JavaScript (ES modules), HTML and CSS. No framework, no game engine, no build step. If you think a library is truly needed, ask first.
2. No external models, textures or audio files. Keep everything procedural. If you want to change this, ask first.
3. The world must stay deterministic: the same coordinates always produce the same terrain, roads and props.
4. Keep what already works: the look and colour palette, all keyboard controls, the HUD, the map, touch controls and time of day.
5. Do only the current step. If you notice something for a later step, add it to `NOTES.md` and leave the code alone.
6. Read the relevant code before changing it. Do not rewrite a whole system when a targeted change will do.

## Working method for every step
1. Restate the goal and list your plan (files to touch, order of work) before editing.
2. Work on a branch named `step-N-short-name`.
3. Make one commit per task, with a clear message.
4. After each task, run the game through a local server (`python -m http.server 8000`) and check that there are no console errors.
5. Run the tests (`node --test`) before every commit, once they exist.
6. If you can control a browser, verify visually with screenshots. If you cannot, say so and give me a short manual test checklist. Never say something works if you did not check it.

## Report at the end of every step
- What changed, task by task
- How you verified each acceptance criterion (pass, fail or not checked)
- Anything you were unsure about
- What I should test by hand

Then stop. Wait for my approval before the next step.
