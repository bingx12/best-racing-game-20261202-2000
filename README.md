# best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/bingx12/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/bingx12/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Ember Circuit — a top-down racing game. Three laps of the Cinder Loop against six rivals: pick one of three cars that drive differently, brake early for the hairpin, ride the cyan boost pads, drift the S-curves, and mind the gravel — off the asphalt you crawl. Countdown lights, lap timer and best lap, live positions, minimap, and a results table at the flag. All art is drawn in code and all sound is synthesised live with WebAudio; nothing is loaded from the network.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. Arrows or WASD to drive, Space to brake and drift, P to pause, M to mute, R to restart.

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library.

## Layout

- `game/index.html` — the page, one canvas
- `game/src/config.js` — constants, cars, track layout
- `game/src/track.js` — the Cinder Loop spline and racing-line queries
- `game/src/car.js` — car physics: throttle, steering, grip, drift, boost, laps
- `game/src/ai.js` — AI drivers: racing line, corner braking, rubber-banding
- `game/src/race.js` — race lifecycle: title, countdown, racing, pause, results
- `game/src/render.js` — canvas drawing: track, cars, particles, HUD, screens
- `game/src/audio.js` — synthesised engine, skids, boost and music (WebAudio)
- `game/src/input.js` — keyboard and mouse input
- `game/src/shots.js` — staged screenshot scenes (`?shot=start|race|drift|finish`)
- `game/src/main.js` — boot and frame loop
- `main.ts` — the hand-in program
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

---

<sub>Entered on [make.fun](https://make.fun/?ref=k6eq9xtw&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
