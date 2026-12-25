---
title: District 07 FFA
emoji: 🎯
colorFrom: yellow
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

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

## Deploy on Hugging Face Spaces (Free Docker Space, No Card Required)
1. Create a new Space at https://huggingface.co/new-space with **SDK: Docker (Blank)** and **CPU basic (Free)**.
2. Push this repo to your Space:
   ```bash
   git remote add hf https://huggingface.co/spaces/<YOUR_HF_USERNAME>/district-07-ffa
   git push hf main --force
   ```
3. Wait ~45 seconds for Docker to build, then open your live `https://<YOUR_HF_USERNAME>-district-07-ffa.hf.space` URL!
