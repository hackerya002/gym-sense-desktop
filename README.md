# Just One More Shot

**English** | [简体中文](README.zh-CN.md)

A first-person 3D basketball game for the browser. Step onto a nostalgic schoolyard court, aim, hold to charge, and release to shoot. Make ten three-pointers to unlock a futuristic rooftop court set in 2077.

Built with **JavaScript, Three.js, and Blender**. This repository contains the desktop browser source, with shared mobile controls and assets retained. The in-game interface and voice feedback are currently in Chinese.

## Features

- Free movement and aiming, charge-and-release shooting, two- and three-point scoring.
- Ball collisions with the rim, backboard, frame, and ground, plus a reactive basketball net.
- Beginner guidance that unlocks the three-point line after three made shots.
- Timed combos: the window starts at 8 seconds, decreases by 0.25 seconds per make, and stops at 5 seconds. Milestones at 3, 6, 10, and 15 trigger banners and voice feedback.
- A prominent rooftop unlock celebration after ten made three-pointers, with animated court transitions.
- Custom court and ball names, saved scores, and remembered court selection.
- Shareable PNG scorecards with points, attempts, makes, best combo, and longest made shot.
- Progressive texture loading and a separate mobile texture budget.

## Run locally

Requires Node.js, npm, Python 3, and a browser with WebGL 2 support. Blender is only needed to edit or rebake the scene.

```sh
npm ci
npm start
```

Open [the desktop game](http://127.0.0.1:5173/?m=0). The [default entry](http://127.0.0.1:5173/) selects the layout automatically; `?m=1` forces mobile controls.

## Desktop controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Drag the scene or use arrow keys | Aim |
| Hold F or the shoot button, then release | Charge and shoot |
| R | Return to the starting position |
| 1 / 2 / 3 | Switch preset viewpoints |
| G | Toggle baked bounce lighting on the schoolyard court |

Clear scores and share results using the buttons beside the scoreboard. Court selection and naming are in the upper-right controls. Progress is stored locally in the browser and is not synced between devices.

## Project map

| File | Purpose |
| --- | --- |
| [index.html](index.html) | Entry point, interface, and import map |
| [court.js](court.js) | Scene loading, input, audio, and game loop |
| [ball.js](ball.js), [net.js](net.js), [net-physics.js](net-physics.js) | Ball and net rendering and physics |
| [score.js](score.js), [combo.js](combo.js), [combo.css](combo.css) | Scoring, saved records, and combo effects |
| [rooftop.js](rooftop.js) | Rooftop environment and transitions |
| [report.js](report.js), [wall-paint.js](wall-paint.js) | Scorecards and personalized textures |
| [assets/](assets/) | Runtime models, textures, fonts, and audio |
| [Court.blend](Court.blend), [source/](source/) | Editable scene and source art |
| [bake-rooftop.js](bake-rooftop.js), [bake.py](bake.py) | Lighting bake tools |

## Tests

```sh
npm test
```

For browser checks, keep `npm start` running and install Google Chrome. The scripts below use Playwright Core with the local Chrome installation:

```sh
node preview.test.js
node mobile.test.js
node tutorial.test.js
node combo.test.js
node rooftop.test.js
```

Browser checks write screenshots to `renders/`. Create that directory before running them if it does not exist.

## Repository scope

This is a source snapshot of the browser game. Production deployment configuration, backend services, local agent settings, and earlier Git history are excluded. It runs locally without the production backend.
