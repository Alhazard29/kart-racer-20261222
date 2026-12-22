# Turbo Tiki Kart Grand Prix

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Alhazard29/kart-racer-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Alhazard29/kart-racer-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

Entry for the make.fun bounty **"Make the best kart racer game"**:
https://make.fun/bounty/best-kart-racer-game-20261222-1600

A top-down kart racer in plain canvas + WebAudio — no libraries, no network.
Race 7 AI rivals (Mango, Pepper, Coco, Ziggy, Ruby, Bolt, Fern) over 3 laps on
3 tracks: **Palm Bay Circuit** (sunset beach), **Neon Harbor** (night docks),
and **Cactus Canyon** (desert sweeps), at Rookie / Pro / Legend difficulty.

## Features

- Real kart handling: acceleration, braking/reverse, grip and sliding, off-road slowdown, soft barriers
- **Drift-boost**: hold Shift through a corner, release for a turbo burst
- **Items** from `?` boxes (trailing racers draw better ones): Turbo », Banana ◐, invincible Star ★
- Blue chevron boost pads, banana spin-outs, kart-vs-kart bumps, rubber-banded AI with racing lines and corner braking
- Countdown start, live position/lap/clock HUD, full standings, minimap, speedometer, drift meter, wrong-way warning
- Title screen with live demo race, track/difficulty select, pause, help, results podium with times and best lap
- Synthesised engine + sound effects (WebAudio, M to mute), touch controls on coarse pointers

## Controls

| Key | Action |
|---|---|
| Arrows / WASD | drive & steer |
| Shift (hold + steer) | drift, release for boost |
| Space | use item |
| P / Esc | pause · R restart · T title · H help · M mute |
| Enter | start / race again |

## Run

```sh
node serve.ts          # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the make.fun dossier
```

Screenshots are staged deterministically with `?shot=start|play|drift|end` (see `shots.json`);
`?test=1` runs a full autopilot race headlessly and reports the result.

Built for [make.fun](https://make.fun) — referral code `4zhb3zrh`. MIT licensed.
