# District 07 — Ricochet Arena FPS

Multiplayer browser FPS built with Three.js + Node.js/WebSockets (`ws`):
- **5 Ricochet Weapons**: Pulse Rifle, 7-pellet Scattergun, Vector SMG, Charge Railgun, Rocket Launcher
- **Parkour & Movement**: Double jump, wall-running, crouch-sliding, pneumatic jump pads, rigid-cable grapple (walls & ground)
- **FragPunk-Style Shard Cards**: 14 Personal Trade-Off Cards + 4 Global Arena Mutator Cards with custom artwork & 3D two-handed in-game card snapping
- **BO3/BO4 Zombies Specialists**: Ragnarok DG-4, Skull of Nan Sapwe, Chakrams of Vengeance, Hellfire (randomized map pedestals)
- **Moving Control Zone (King of the Hill)** & **Directional Damage Indicators**
- **Real-Time WebGL2 Path Tracing + SVGF Ray Reconstruction** (`[P]` to cycle `ON` / `SPLIT` / `RAW` / `OFF`)

## Run Locally
```bash
npm install
npm start
# Open http://localhost:3000
```

## Deploy Online
- **Render (Free, no credit card required — Singapore region):**
  [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sus4400/district-07-ffa)
- **Fly.io (Global low-latency edge):**
  ```bash
  fly launch --copy-config
  ```
- **Railway:** Create a new project from this GitHub repo (uses `Dockerfile` / `node server.js` automatically).
