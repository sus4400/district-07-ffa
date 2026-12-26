// Two-handed first-person 3D weapon & BO3/BO4 Zombies Specialist viewmodels attached to the FPS camera.
// Features articulated 5-fingered gloved hands, beveled/lathed/sculpted hero weapon geometry,
// procedural PBR textures, holographic reflex sights, mechanical animations & 3D FragPunk card-breaking rig.
import * as THREE from 'three';
import { paintFullShardCard } from './cardart.js';
import {
  createWeaponMaterials,
  buildArticulatedHand,
  buildPulseRifle,
  buildScattergun,
  buildVectorSMG,
  buildRailgun,
  buildRocketLauncher,
  buildRagnarok,
  buildSkullOfNanSapwe,
  buildChakrams,
  buildHellfireCore,
} from './weaponmodels.js';

const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// Per-weapon left-hand forend grip anchor (in rig local space)
const LEFT_GRIP = {
  gun:      { pos: [-0.044, -0.056, -0.155], rot: [0.16, 0.42, -0.34] },
  shotgun:  { pos: [-0.044, -0.052, -0.215], rot: [0.14, 0.38, -0.28] },
  smg:      { pos: [-0.040, -0.068, -0.095], rot: [0.22, 0.46, -0.38] },
  rail:     { pos: [-0.048, -0.048, -0.225], rot: [0.14, 0.36, -0.32] },
  rocket:   { pos: [-0.030, -0.066, -0.165], rot: [0.16, 0.32, -0.22] },
  // BO3/BO4 Zombies Specialists:
  ragnarok: { pos: [-0.42, -0.055, -0.03], rot: [0.14, 0.14, -0.12] },  // left spike in left hand
  skull:    { pos: [-0.13, -0.085, -0.08], rot: [-0.36, 0.55, -0.65] }, // arcane channeling palm below skull
  chakram:  { pos: [-0.41, -0.042, -0.05], rot: [0.12, 0.22, -0.18] },  // dual-wield left chakram
  hellfire: { pos: [-0.054, -0.056, -0.20], rot: [0.16, 0.36, -0.32] }, // heavy 2-hand flamethrower grip
};

export function createViewModel(camera, accentHex = 0x2f7df6, sleeveHex = 0x2c3b4f) {
  const anchor = new THREE.Group();
  anchor.position.set(0.19, -0.165, -0.44);
  camera.add(anchor);

  const rig = new THREE.Group();
  anchor.add(rig);

  // Dedicated camera-attached studio rim fill light so beveled gunmetal, gold chakrams & bone skull pop!
  const vmLight = new THREE.DirectionalLight(0xfff4e0, 0.95);
  vmLight.position.set(-0.6, 0.9, 0.8);
  camera.add(vmLight);

  const mats = createWeaponMaterials(accentHex, sleeveHex);

  // ---- Articulated 5-Fingered FPS Tactical Hands & Forearms ----
  const rightHand = buildArticulatedHand(false, mats);
  rightHand.position.set(0.012, -0.082, 0.082);
  rightHand.rotation.set(0.14, -0.14, 0.12);
  rig.add(rightHand);

  const leftHand = buildArticulatedHand(true, mats);
  leftHand.position.set(-0.044, -0.056, -0.155);
  leftHand.rotation.set(0.16, 0.42, -0.34);
  rig.add(leftHand);

  // Grapple wrist emitter point on the left hand (for accurate FPS cable origin)
  const leftGrapplePort = new THREE.Object3D();
  leftGrapplePort.position.set(0, 0.01, -0.055);
  leftHand.add(leftGrapplePort);

  // ---- In-Game 3D FragPunk Card-Breaking Rig (reusable 320x460 CanvasTexture + 2 card halves + 12 pooled 3D shards!) ----
  const cardCanvas = document.createElement('canvas');
  cardCanvas.width = 320; cardCanvas.height = 460;
  const cardCtx = cardCanvas.getContext('2d');
  const cardTex = new THREE.CanvasTexture(cardCanvas);
  cardTex.colorSpace = THREE.SRGBColorSpace;

  const halfGeoL = new THREE.BoxGeometry(0.115, 0.29, 0.009);
  const halfGeoR = new THREE.BoxGeometry(0.115, 0.29, 0.009);
  const uvL = halfGeoL.attributes.uv;
  const uvR = halfGeoR.attributes.uv;
  for (let i = 16; i < 20; i++) {
    uvL.setX(i, uvL.getX(i) * 0.5);
    uvR.setX(i, 0.5 + uvR.getX(i) * 0.5);
  }
  uvL.needsUpdate = true;
  uvR.needsUpdate = true;

  const cardFrontMat = new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.35, metalness: 0.15 });
  const cardEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe9f542, roughness: 0.3, metalness: 0.4, emissive: 0xe9f542, emissiveIntensity: 0.35 });
  const cardBackMat = new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.5, metalness: 0.25 });
  const cardMats = [cardEdgeMat, cardEdgeMat, cardEdgeMat, cardEdgeMat, cardFrontMat, cardBackMat];

  const cardRig = new THREE.Group();
  cardRig.position.set(0, -0.03, -0.44);
  cardRig.visible = false;
  camera.add(cardRig);

  const cardLeft = new THREE.Mesh(halfGeoL, cardMats);
  const cardRight = new THREE.Mesh(halfGeoR, cardMats);
  cardRig.add(cardLeft, cardRight);

  const crackMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const crackSeam = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), crackMat);
  crackSeam.scale.set(0.012, 0.295, 0.014);
  cardRig.add(crackSeam);

  const cardShards = [];
  const shardGeo = new THREE.BoxGeometry(0.042, 0.055, 0.008);
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xe9f542, roughness: 0.3, metalness: 0.35, emissive: 0xe9f542, emissiveIntensity: 0.4 });
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(shardGeo, shardMat);
    m.visible = false;
    cardRig.add(m);
    cardShards.push({ mesh: m, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0 });
  }

  function paintCardTexture(card) {
    const acc = card?.arena ? '#e9f542' : (card?.accent || '#e06d44');
    paintFullShardCard(cardCtx, card, 320, 460);
    cardTex.needsUpdate = true;

    cardEdgeMat.color.set(acc);
    cardEdgeMat.emissive.set(acc);
    shardMat.color.set(acc);
    shardMat.emissive.set(acc);
  }

  let cardBreakT = 0;
  const CARD_BREAK_DUR = 1.05;
  let cardSnapped = false;
  let cardSnapCb = null;

  function playCardBreak(card, onSnap = null) {
    paintCardTexture(card);
    cardBreakT = CARD_BREAK_DUR;
    cardSnapped = false;
    cardSnapCb = onSnap;
    cardRig.visible = true;
    cardLeft.visible = true;
    cardRight.visible = true;
    for (const sh of cardShards) sh.mesh.visible = false;
  }

  // ---- Mount All 9 Sculpted Hero Weapons & BO3/BO4 Zombies Specialists ----
  const models = {};
  const muzzles = {};
  const built = {
    gun: buildPulseRifle(mats),
    shotgun: buildScattergun(mats),
    smg: buildVectorSMG(mats),
    rail: buildRailgun(mats),
    rocket: buildRocketLauncher(mats),
    ragnarok: buildRagnarok(mats),
    skull: buildSkullOfNanSapwe(mats),
    chakram: buildChakrams(mats),
    hellfire: buildHellfireCore(mats),
  };

  for (const [k, b] of Object.entries(built)) {
    b.group.visible = k === 'gun';
    rig.add(b.group);
    models[k] = b.group;
    muzzles[k] = b.muzzle;
  }

  const pulseBolt = built.gun.anim.bolt;
  const shotgunPump = built.shotgun.anim.pump;
  const railPlasma = built.rail.anim.plasmaCore;
  const ragSpikes = built.ragnarok.anim.ragSpikes;
  const ragSpinners = built.ragnarok.anim.ragSpinners;
  const skullGroup = built.skull.anim.skullGroup;
  const skullJaw = built.skull.anim.skullJaw;
  const runeOuter = built.skull.anim.runeOuter;
  const runeInner = built.skull.anim.runeInner;
  const chakramSpinners = built.chakram.anim.chakramSpinners;
  const hellfirePilot = built.hellfire.anim.hellfirePilot;

  let curType = 'gun';
  let recoilZ = 0, recoilPitch = 0, swapDrop = 0;
  let swayX = 0, swayY = 0, bobPhase = 0, animClock = 0;
  let boltKick = 0;
  let slamTimer = 0;
  let skullPulse = 0;
  let chakramHand = 0;
  let chakramThrowR = 0, chakramThrowL = 0;
  let hellfireHeat = 0;
  let pumpTimer = 0;
  let meleeTimer = 0;
  let meleeParry = false;

  function playMelee(parried = false) {
    meleeTimer = 1.0;
    meleeParry = !!parried;
  }

  function setWeapon(type) {
    if (!models[type] || type === curType) return;
    models[curType].visible = false;
    curType = type;
    models[curType].visible = true;
    swapDrop = 1;
    slamTimer = 0; skullPulse = 0; chakramThrowR = 0; chakramThrowL = 0; pumpTimer = 0; boltKick = 0;
  }

  function setStyle(accentHex2, sleeveHex2) {
    mats.accent.color.setHex(accentHex2);
    if (sleeveHex2 !== undefined) mats.sleeve.color.setHex(sleeveHex2);
  }

  function kick(type) {
    if (type && models[type]) setWeapon(type);
    if (type === 'ragnarok') { slamTimer = 1.0; return; }
    if (type === 'skull') { skullPulse = 1.0; return; }
    if (type === 'chakram') {
      if (chakramHand === 0) chakramThrowR = 1.0;
      else chakramThrowL = 1.0;
      chakramHand = 1 - chakramHand;
      return;
    }
    if (type === 'hellfire') {
      hellfireHeat = Math.min(1.0, hellfireHeat + 0.35);
      recoilZ = Math.min(0.06, recoilZ + 0.018);
      return;
    }
    if (type === 'shotgun') pumpTimer = 1.0;
    if (type === 'gun') boltKick = 1.0;
    const strong = type === 'shotgun' || type === 'rail' || type === 'rocket';
    recoilZ = Math.min(0.11, recoilZ + (strong ? 0.085 : 0.032));
    recoilPitch = Math.min(0.28, recoilPitch + (strong ? 0.22 : 0.065));
  }

  function update(dt, {
    visible = true, speed = 0, grounded = true, wallSide = 0, sliding = false,
    lookDx = 0, lookDy = 0, grappling = false, reloading = false, reloadProg = 0, railCharge = 0,
  } = {}) {
    anchor.visible = visible;
    if (!visible) return;
    const d = Math.min(Math.max(dt, 0.001), 0.05);
    animClock += d;

    swayX = damp(swayX, Math.max(-0.034, Math.min(0.034, -lookDx * 0.00045)), 12, d);
    swayY = damp(swayY, Math.max(-0.026, Math.min(0.026, lookDy * 0.0004)), 12, d);

    const mv = Math.min(1, speed / 9.5);
    if ((grounded || wallSide !== 0) && !sliding && mv > 0.05) {
      bobPhase += d * (7.5 + speed * 0.55);
    }
    const bobAmp = (grounded || wallSide !== 0) && !sliding ? mv : 0;
    const bx = Math.cos(bobPhase) * 0.01 * bobAmp;
    const by = Math.abs(Math.sin(bobPhase)) * 0.011 * bobAmp;

    recoilZ = damp(recoilZ, 0, 18, d);
    recoilPitch = damp(recoilPitch, 0, 16, d);
    swapDrop = damp(swapDrop, 0, 14, d);
    boltKick = Math.max(0, boltKick - d * 12);

    slamTimer = Math.max(0, slamTimer - d * 1.45);
    skullPulse = Math.max(0, skullPulse - d * 3.8);
    chakramThrowR = Math.max(0, chakramThrowR - d * 3.4);
    chakramThrowL = Math.max(0, chakramThrowL - d * 3.4);
    hellfireHeat = Math.max(0, hellfireHeat - d * 1.6);
    pumpTimer = Math.max(0, pumpTimer - d * 2.1);
    meleeTimer = Math.max(0, meleeTimer - d * 3.6);

    // Pulse Rifle reciprocating bolt carrier
    if (pulseBolt) {
      pulseBolt.position.z = -0.015 + boltKick * 0.036;
    }

    // ---- Refined Specialist Mechanical Animations ----
    let specY = 0, specZ = 0, specPitch = 0;

    // 1. Ragnarok DG-4: spinning Tesla rings + dramatic 2-stage Raise -> Plunge Slam!
    if (curType === 'ragnarok') {
      const p = 1 - slamTimer;
      let sy = 0, sp = -0.32;
      if (slamTimer > 0) {
        if (p < 0.25) {
          const k = p / 0.25;
          sy = k * 0.14; sp = -0.32 + k * 0.55;
        } else if (p < 0.5) {
          const k = (p - 0.25) / 0.25;
          sy = 0.14 - k * 0.30; sp = 0.23 - k * 1.15;
        } else {
          const k = (p - 0.5) / 0.5;
          sy = -0.16 * (1 - k); sp = -0.92 + k * 0.6;
        }
      }
      specY = sy; specPitch = (sp + 0.32) * 0.45;
      mats.arcBlue.emissiveIntensity = 1.1 + (slamTimer > 0 ? 2.6 * Math.sin(p * Math.PI) : Math.sin(animClock * 6) * 0.3);
      for (let i = 0; i < ragSpikes.length; i++) {
        ragSpikes[i].rotation.x = sp;
        ragSpinners[i].rotation.y += d * (3.8 + (slamTimer > 0 ? 14 : 0)) * (i === 0 ? 1 : -1);
      }
    }

    // 2. Skull of Nan Sapwe: eldritch hover + counter-rotating Keeper-rune halos + rattling jaw!
    if (curType === 'skull' && skullGroup && skullJaw) {
      const hover = Math.sin(animClock * 3.2) * 0.014;
      const shakeS = skullPulse > 0.02 ? (Math.random() - 0.5) * 0.012 * skullPulse : 0;
      skullGroup.position.set(-0.04 + shakeS, 0.025 + hover + skullPulse * 0.018, -0.17 - skullPulse * 0.03);
      skullGroup.rotation.y = 2.55 + Math.sin(animClock * 1.9) * 0.08;
      skullJaw.position.y = -0.044 - skullPulse * 0.014 - Math.abs(Math.sin(animClock * 28)) * 0.007 * skullPulse;
      skullJaw.rotation.x = skullPulse * 0.28 + Math.abs(Math.sin(animClock * 28)) * 0.12 * skullPulse;
      runeOuter.rotation.y += d * (1.8 + skullPulse * 6.5);
      runeInner.rotation.y -= d * (2.6 + skullPulse * 8.0);
      mats.skullGlow.emissiveIntensity = 1.3 + skullPulse * 2.8 + Math.sin(animClock * 5) * 0.25;
    }

    // 3. Chakrams of Vengeance: high-RPM spinning Atlantean scythe rings + L/R whip throws!
    if (curType === 'chakram' && chakramSpinners.length === 2) {
      const thrR = Math.sin(chakramThrowR * Math.PI);
      const thrL = Math.sin(chakramThrowL * Math.PI);
      chakramSpinners[0].rotation.z += d * (11 + thrR * 24);
      chakramSpinners[1].rotation.z -= d * (11 + thrL * 24);
      chakramSpinners[0].position.set(0.01 - thrR * 0.08, -0.01 + thrR * 0.04, -0.15 - thrR * 0.26);
      chakramSpinners[1].position.set(-0.41 + thrL * 0.08, -0.01 + thrL * 0.04, -0.15 - thrL * 0.26);
      chakramSpinners[0].scale.setScalar(chakramThrowR > 0.35 && chakramThrowR < 0.78 ? 0.15 : 1);
      chakramSpinners[1].scale.setScalar(chakramThrowL > 0.35 && chakramThrowL < 0.78 ? 0.15 : 1);
    }

    // 4. Hellfire Flamethrower: dual-layer flickering pilot flame + glowing ember core + pressurized shudder!
    if (curType === 'hellfire' && hellfirePilot) {
      const flick = 0.85 + Math.sin(animClock * 38) * 0.22 + hellfireHeat * 0.85;
      hellfirePilot.scale.set(flick, flick + hellfireHeat * 0.65, flick);
      mats.flameOuter.emissiveIntensity = 1.4 + hellfireHeat * 2.4 + Math.sin(animClock * 30) * 0.35;
      mats.emberVent.emissiveIntensity = 0.7 + hellfireHeat * 2.2;
      specZ += hellfireHeat * 0.014;
    }

    // 5. Scattergun animated ribbed pump forend rack!
    let pumpBack = 0;
    if (curType === 'shotgun' && shotgunPump) {
      const pp = 1 - pumpTimer;
      pumpBack = pumpTimer > 0 && pp > 0.25 && pp < 0.85 ? Math.sin(((pp - 0.25) / 0.6) * Math.PI) * 0.085 : 0;
      shotgunPump.position.z = -0.21 + pumpBack;
    }

    // Railgun charge coil glow + plasma core thickening + tremor
    const ch = curType === 'rail' ? Math.max(0, Math.min(1, railCharge)) : 0;
    mats.coil.emissiveIntensity = 0.4 + ch * 2.8;
    if (railPlasma) {
      const pSc = 0.55 + ch * 1.45;
      railPlasma.scale.set(pSc, 1, pSc);
    }
    const hfVib = curType === 'hellfire' ? hellfireHeat * 0.005 : 0;
    const vibX = (ch > 0.05 || hfVib > 0) ? (Math.random() - 0.5) * (0.006 * ch + hfVib) : 0;
    const vibY = (ch > 0.05 || hfVib > 0) ? (Math.random() - 0.5) * (0.006 * ch + hfVib) : 0;

    const relBell = reloading ? Math.sin(Math.max(0, Math.min(1, reloadProg)) * Math.PI) : 0;
    const slideRoll = sliding ? 0.32 : 0;
    const wallRoll = wallSide * 0.14;
    const airDrop = (!grounded && wallSide === 0) ? -0.016 : 0;

    // ---- In-Game 3D Two-Handed FragPunk Card-Breaking Sequence! ----
    let cardDropWeapon = 0;
    if (cardBreakT > 0) {
      cardBreakT = Math.max(0, cardBreakT - d);
      const p = 1 - cardBreakT / CARD_BREAK_DUR;
      cardRig.visible = true;

      if (p < 0.22) {
        const k = p / 0.22;
        const ease = 1 - Math.pow(1 - k, 3);
        cardDropWeapon = ease;
        cardRig.position.set(0, -0.26 + ease * 0.24, -0.44);
        cardRig.rotation.set(0.25 * (1 - ease), 0, 0);
        cardLeft.position.set(-0.058, 0, 0); cardLeft.rotation.set(0, 0, 0);
        cardRight.position.set(0.058, 0, 0); cardRight.rotation.set(0, 0, 0);
        crackMat.opacity = 0;
      } else if (p < 0.48) {
        const k = (p - 0.22) / 0.26;
        cardDropWeapon = 1;
        const jitter = (Math.random() - 0.5) * 0.01 * k;
        cardRig.position.set(jitter, -0.02 + jitter, -0.42);
        cardRig.rotation.set(0, 0, 0);
        const bend = k * 0.48;
        cardLeft.position.set(-0.056 + k * 0.008, 0, k * 0.02);
        cardLeft.rotation.set(0, bend, k * 0.06);
        cardRight.position.set(0.056 - k * 0.008, 0, k * 0.02);
        cardRight.rotation.set(0, -bend, -k * 0.06);
        crackMat.opacity = k * 0.95;
        crackSeam.scale.set(0.008 + k * 0.012, 0.295, 0.018);
      } else {
        if (!cardSnapped) {
          cardSnapped = true;
          crackMat.opacity = 0;
          if (cardSnapCb) { cardSnapCb(); cardSnapCb = null; }
          for (let i = 0; i < cardShards.length; i++) {
            const sh = cardShards[i];
            sh.mesh.visible = true;
            sh.mesh.position.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.22, 0.02);
            sh.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
            const ang = (i / cardShards.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
            const spd = 0.65 + Math.random() * 0.95;
            sh.vx = Math.cos(ang) * spd;
            sh.vy = Math.sin(ang) * spd * 0.8 + 0.35;
            sh.vz = 0.15 + Math.random() * 0.35;
            sh.rx = (Math.random() - 0.5) * 16;
            sh.ry = (Math.random() - 0.5) * 16;
            sh.rz = (Math.random() - 0.5) * 16;
          }
        }
        const k = (p - 0.48) / 0.52;
        cardDropWeapon = Math.max(0, 1 - Math.max(0, (k - 0.35) / 0.65));
        cardLeft.position.set(-0.06 - k * 0.34, -k * k * 0.32, k * 0.08);
        cardLeft.rotation.set(k * 1.1, 0.5 + k * 1.4, k * 1.6);
        cardRight.position.set(0.06 + k * 0.34, -k * k * 0.32, k * 0.08);
        cardRight.rotation.set(k * 1.1, -0.5 - k * 1.4, -k * 1.6);
        for (const sh of cardShards) {
          if (!sh.mesh.visible) continue;
          sh.vy -= 2.8 * d;
          sh.mesh.position.x += sh.vx * d;
          sh.mesh.position.y += sh.vy * d;
          sh.mesh.position.z += sh.vz * d;
          sh.mesh.rotation.x += sh.rx * d;
          sh.mesh.rotation.y += sh.ry * d;
          sh.mesh.rotation.z += sh.rz * d;
          const sc = Math.max(0.01, 1 - k * 0.85);
          sh.mesh.scale.setScalar(sc);
        }
      }
      if (cardBreakT <= 0) {
        cardRig.visible = false;
        for (const sh of cardShards) sh.mesh.visible = false;
      }
    } else {
      cardRig.visible = false;
    }

    const activeWeaponMesh = models[curType];
    if (activeWeaponMesh) {
      activeWeaponMesh.position.y = -cardDropWeapon * 0.36;
      activeWeaponMesh.rotation.x = -cardDropWeapon * 0.55;
    }

    const meleeSwing = meleeTimer > 0 ? Math.sin(meleeTimer * Math.PI) : 0;
    const meleeArc = meleeTimer > 0 ? (0.5 - meleeTimer) * 2.0 : 0;

    rig.position.set(
      swayX + bx + vibX - relBell * 0.03 + meleeSwing * 0.05,
      swayY - by - swapDrop * 0.16 + airDrop + (sliding ? -0.032 : 0) - relBell * 0.11 + specY - meleeSwing * 0.04,
      recoilZ + ch * 0.022 + specZ - meleeSwing * 0.04
    );
    rig.rotation.set(
      recoilPitch - swapDrop * 0.48 - relBell * 0.32 + specPitch - meleeSwing * 0.16,
      swayX * 1.3 + relBell * 0.18 - meleeSwing * 0.22,
      damp(rig.rotation.z, slideRoll + wallRoll + relBell * 0.48 - swayX * 2.0 + meleeSwing * 0.25, 12, d)
    );

    if (cardDropWeapon > 0.05) {
      const p = 1 - cardBreakT / CARD_BREAK_DUR;
      const snapRecoil = p >= 0.48 ? Math.sin(Math.min(1, (p - 0.48) / 0.25) * Math.PI) * 0.14 : 0;
      const squeeze = p >= 0.22 && p < 0.48 ? ((p - 0.22) / 0.26) * 0.025 : 0;
      rightHand.position.set(
        damp(rightHand.position.x, -0.085 - squeeze + snapRecoil, 24, d),
        damp(rightHand.position.y, 0.14 - (1 - cardDropWeapon) * 0.18, 24, d),
        damp(rightHand.position.z, 0.02, 24, d)
      );
      rightHand.rotation.set(0.05, -0.45 - snapRecoil * 2.2, 0.22);
    } else {
      const rhWhip = curType === 'chakram' ? Math.sin(chakramThrowR * Math.PI) : 0;
      rightHand.position.set(
        damp(rightHand.position.x, 0.012 - rhWhip * 0.05, 22, d),
        damp(rightHand.position.y, -0.082 + rhWhip * 0.03, 22, d),
        damp(rightHand.position.z, 0.082 - rhWhip * 0.16, 22, d)
      );
      rightHand.rotation.set(0.14 - rhWhip * 0.45, -0.14 + rhWhip * 0.35, 0.12);
    }

    const grip = LEFT_GRIP[curType] || LEFT_GRIP.gun;
    let ltx = grip.pos[0], lty = grip.pos[1], ltz = grip.pos[2] + pumpBack;
    let lrx = grip.rot[0], lry = grip.rot[1], lrz = grip.rot[2];

    if (cardDropWeapon > 0.05) {
      const p = 1 - cardBreakT / CARD_BREAK_DUR;
      const snapRecoil = p >= 0.48 ? Math.sin(Math.min(1, (p - 0.48) / 0.25) * Math.PI) * 0.14 : 0;
      const squeeze = p >= 0.22 && p < 0.48 ? ((p - 0.22) / 0.26) * 0.025 : 0;
      ltx = -0.355 + squeeze - snapRecoil;
      lty = 0.14 - (1 - cardDropWeapon) * 0.18;
      ltz = 0.02;
      lrx = 0.05; lry = 0.45 + snapRecoil * 2.2; lrz = -0.22;
    } else if (meleeTimer > 0.01) {
      // Snappy diagonal kinetic parry / slash across the center of screen with left forearm!
      ltx = -0.34 + meleeSwing * 0.42 + meleeArc * 0.08;
      lty = -0.04 + meleeSwing * 0.14 - meleeArc * 0.07;
      ltz = -0.02 - meleeSwing * (meleeParry ? 0.30 : 0.24);
      lrx = -0.25 - meleeSwing * 0.55;
      lry = 0.28 - meleeArc * 0.9;
      lrz = -0.45 + meleeSwing * 0.9;
    } else if (grappling) {
      ltx = -0.44; lty = -0.02; ltz = -0.10;
      lrx = 0.05; lry = 0.08; lrz = 0.15;
    } else if (reloading) {
      ltx = grip.pos[0] - 0.03 * relBell;
      lty = grip.pos[1] - 0.14 * relBell;
      ltz = grip.pos[2] + 0.06 * relBell;
      lrx = grip.rot[0] + 0.35 * relBell;
    } else if (curType === 'chakram' && chakramThrowL > 0) {
      const lw = Math.sin(chakramThrowL * Math.PI);
      ltx += lw * 0.06; lty += lw * 0.04; ltz -= lw * 0.18;
      lrx -= lw * 0.5;
    } else if (curType === 'skull') {
      ltx += Math.cos(animClock * 4.5) * 0.012 * (0.4 + skullPulse);
      lty += Math.sin(animClock * 4.5) * 0.014 * (0.4 + skullPulse) + skullPulse * 0.025;
    }

    leftHand.position.set(
      damp(leftHand.position.x, ltx, 20, d),
      damp(leftHand.position.y, lty, 20, d),
      damp(leftHand.position.z, ltz, 20, d)
    );
    leftHand.rotation.set(
      damp(leftHand.rotation.x, lrx, 20, d),
      damp(leftHand.rotation.y, lry, 20, d),
      damp(leftHand.rotation.z, lrz, 20, d)
    );
  }

  function getMuzzleWorld(type, out) {
    const mz = muzzles[type] || muzzles[curType] || muzzles.gun;
    camera.updateMatrixWorld(true);
    return out.setFromMatrixPosition(mz.matrixWorld);
  }

  function getLeftGrappleWorld(out) {
    camera.updateMatrixWorld(true);
    return out.setFromMatrixPosition(leftGrapplePort.matrixWorld);
  }

  return {
    anchor, setWeapon, setStyle, setAccent: (h) => setStyle(h),
    kick, playMelee, playCardBreak, update, getMuzzleWorld, getLeftGrappleWorld,
  };
}
