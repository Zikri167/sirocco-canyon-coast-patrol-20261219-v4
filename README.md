# sirocco-canyon-coast-patrol-20261219-v4

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Zikri167/sirocco-canyon-coast-patrol-20261219-v4/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Zikri167/sirocco-canyon-coast-patrol-20261219-v4/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**SIROCCO — Canyon & Coast Patrol** is a complete golden-hour flight game written from scratch in hand-rolled WebGL (no libraries, no network, fully offline). You fly a red-and-white patrol plane over a red strata canyon with a turquoise river, a white coastal town with lit windows and a harbour, a suspension bridge, a wind farm, and a beach runway — through five linked missions: a coastal ring run, a canyon slalom, a parachute supply drop to an anchored ship, a photo pass, and a precision landing on runway 09.

Features: chase / cockpit / orbit cameras with a lit six-gauge instrument panel, big airspeed and altitude tapes, compass and heading readout, mission card, score and combo, fuel/hull/throttle, labelled minimap, gear/flaps/stall annunciators, pitch/roll/throttle/stall flight model, keyboard + mouse-drag steering + wheel throttle, pause/help/restart, and synthesised WebAudio engine, wind and chimes (M to mute).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# then serve the game folder and open it in a desktop browser:
python3 -m http.server 8000 --directory game
# open http://localhost:8000
```

Controls: W/S or ↑/↓ pitch · A/D or ←/→ bank · Shift/Ctrl or mouse wheel throttle · drag mouse to steer · C camera · G gear · F flaps · Space drop supplies · P pause · H help · M mute · R restart.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
