import * as THREE from 'three';
import { LevelDef } from './levels';

export interface BuiltTrack {
  group: THREE.Group;
  checkpointFlags: THREE.Mesh[];
  dispose: () => void;
}

function createTrackTexture(baseHex: string, stripeHex: string, surface: 'dirt' | 'ramp' | 'asphalt' | 'metal', maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (surface === 'ramp') {
    // High-visibility steel launch plate with amber directional chevrons
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 4;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillRect(0, 234, 256, 22);

    ctx.strokeStyle = stripeHex;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 68);
    ctx.lineTo(158, 128);
    ctx.lineTo(64, 188);
    ctx.stroke();
  } else if (surface === 'metal') {
    // Industrial corrugated steel deck
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let x = 0; x < 256; x += 24) {
      ctx.fillRect(x, 0, 8, 256);
    }
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 0, 256, 14);
    ctx.fillRect(0, 242, 256, 14);
  } else if (surface === 'asphalt') {
    // Textured asphalt grain + center dashes
    for (let i = 0; i < 650; i++) {
      const alpha = Math.random() * 0.1;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(28, 122, 92, 12);
    ctx.fillRect(156, 122, 72, 12);
  } else {
    // Packed dirt tire ruts
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * 0.12;
      ctx.fillStyle = Math.random() > 0.45 ? `rgba(0,0,0,${a})` : `rgba(255,220,180,${a * 0.7})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 4, 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, 74, 256, 26);
    ctx.fillRect(0, 156, 256, 26);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCheckeredTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const size = 16;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#F8FAFC' : '#0F172A';
      ctx.fillRect(x * size, y * size, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function buildLevelTrack(level: LevelDef, maxAniso: number): BuiltTrack {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const checkpointFlags: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geometries.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { materials.push(m); return m; };
  const trackTex = <T extends THREE.Texture>(t: T): T => { textures.push(t); return t; };

  const dirtTex = trackTex(createTrackTexture(level.theme.groundColor, level.theme.rampStripeColor, 'dirt', maxAniso));
  const asphaltTex = trackTex(createTrackTexture('#28303D', level.theme.rampStripeColor, 'asphalt', maxAniso));
  const rampTex = trackTex(createTrackTexture(level.theme.rampColor, level.theme.rampStripeColor, 'ramp', maxAniso));
  const metalTex = trackTex(createTrackTexture('#374151', level.theme.rampStripeColor, 'metal', maxAniso));
  const checkTex = trackTex(createCheckeredTexture(maxAniso));

  const matMap = {
    dirt: trackMat(new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.92, metalness: 0.04 })),
    asphalt: trackMat(new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.85, metalness: 0.08 })),
    ramp: trackMat(new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.56, metalness: 0.35 })),
    metal: trackMat(new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.45, metalness: 0.62 })),
  };
  const sideMat = trackMat(new THREE.MeshStandardMaterial({ color: level.theme.sideGroundColor, roughness: 0.92, metalness: 0.08 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.78, roughness: 0.36 }));
  const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: level.theme.rampStripeColor, roughness: 0.4, metalness: 0.2 }));

  const trackWidth = 5.4;
  const deckDepth = 16;

  // Build every solid track segment with exact vertex alignment to physics!
  for (const seg of level.segments) {
    if (seg.isGap) continue;
    const dx = seg.x1 - seg.x0;
    const dy = seg.y1 - seg.y0;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.01) continue;

    // Top deck shape matching segment slope smoothly
    const topGeo = trackGeo(new THREE.BoxGeometry(segLen + 0.04, 0.28, trackWidth));
    const uScale = Math.max(1, segLen / 4);
    const uvAttr = topGeo.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setX(i, uvAttr.getX(i) * uScale);
    }

    const deck = new THREE.Mesh(topGeo, matMap[seg.surface]);
    const angle = Math.atan2(dy, dx);
    deck.position.set(
      (seg.x0 + seg.x1) * 0.5,
      (seg.y0 + seg.y1) * 0.5 - 0.14 * Math.cos(angle),
      0
    );
    deck.rotation.z = angle;
    deck.receiveShadow = true;
    deck.castShadow = true;
    group.add(deck);

    // Side structural skirt / dirt embankment down to -deckDepth
    const skirtShape = new THREE.Shape();
    const isBridge = seg.surface === 'metal' || seg.surface === 'ramp';
    const thickness = isBridge ? 1.15 : deckDepth;
    skirtShape.moveTo(seg.x0, seg.y0 - 0.16);
    skirtShape.lineTo(seg.x1, seg.y1 - 0.16);
    skirtShape.lineTo(seg.x1, isBridge ? seg.y1 - thickness : -deckDepth);
    skirtShape.lineTo(seg.x0, isBridge ? seg.y0 - thickness : -deckDepth);
    skirtShape.closePath();

    const skirtGeo = trackGeo(new THREE.ExtrudeGeometry(skirtShape, {
      depth: trackWidth - 0.16,
      bevelEnabled: false,
    }));
    skirtGeo.translate(0, 0, -(trackWidth - 0.16) * 0.5);
    const skirt = new THREE.Mesh(skirtGeo, isBridge ? steelMat : sideMat);
    skirt.receiveShadow = true;
    group.add(skirt);

    // Accent edge guardrail stripes on ramps & metal decks
    if (isBridge && dx > 0.6) {
      const railGeo = trackGeo(new THREE.BoxGeometry(segLen + 0.04, 0.1, 0.12));
      [-trackWidth * 0.5 + 0.06, trackWidth * 0.5 - 0.06].forEach((zOff) => {
        const rail = new THREE.Mesh(railGeo, stripeMat);
        rail.position.set((seg.x0 + seg.x1) * 0.5, (seg.y0 + seg.y1) * 0.5 + 0.02, zOff);
        rail.rotation.z = angle;
        group.add(rail);
      });
    }

    // Steel support pillars under elevated metal / ramp segments
    if (isBridge && seg.y0 > 0.8 && Math.floor(seg.x0) % 6 === 0) {
      const pillarH = Math.max(1, seg.y0 + 12);
      const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.24, pillarH, 8));
      [-1.9, 1.9].forEach((zOff) => {
        const pillar = new THREE.Mesh(pillarGeo, steelMat);
        pillar.position.set(seg.x0, seg.y0 - pillarH * 0.5 - 0.6, zOff);
        group.add(pillar);
      });
    }
  }

  // Ground floor basin far below gaps so outdoor arena feels anchored (never empty void)
  const basinGeo = trackGeo(new THREE.PlaneGeometry(level.length + 340, 260));
  basinGeo.rotateX(-Math.PI / 2);
  const basinColor =
    level.theme.sceneryType === 'harbor' ? 0x163148 :
    level.theme.sceneryType === 'volcano' ? 0x7c2d12 :
    level.theme.sideGroundColor;
  const basinMat = trackMat(new THREE.MeshStandardMaterial({
    color: basinColor,
    roughness: level.theme.sceneryType === 'harbor' ? 0.22 : 0.94,
    metalness: level.theme.sceneryType === 'harbor' ? 0.45 : 0.02,
    emissive: level.theme.sceneryType === 'volcano' ? 0x5c1a08 : 0x000000,
    emissiveIntensity: level.theme.sceneryType === 'volcano' ? 0.65 : 0,
  }));
  const basin = new THREE.Mesh(basinGeo, basinMat);
  basin.position.set(level.length * 0.5, -13.5, -15);
  basin.receiveShadow = true;
  group.add(basin);

  // --- Start & Finish Arches ---
  const createArch = (x: number, y: number, isFinish: boolean) => {
    const arch = new THREE.Group();
    const postGeo = trackGeo(new THREE.BoxGeometry(0.32, 6.2, 0.32));
    [-3.1, 3.1].forEach((zOff) => {
      const p = new THREE.Mesh(postGeo, steelMat);
      p.position.set(0, 3.1, zOff);
      p.castShadow = true;
      arch.add(p);
    });
    const bannerGeo = trackGeo(new THREE.BoxGeometry(0.28, 1.35, 6.6));
    const bannerMat = trackMat(new THREE.MeshStandardMaterial({
      map: isFinish ? checkTex : undefined,
      color: isFinish ? 0xffffff : 0xf59e0b,
      roughness: 0.4,
      metalness: 0.2,
    }));
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 5.7, 0);
    arch.add(banner);
    arch.position.set(x, y, 0);
    return arch;
  };
  group.add(createArch(2.2, 0, false));
  const lastSeg = level.segments[level.segments.length - 1];
  group.add(createArch(level.length, lastSeg.y0, true));

  // --- Checkpoints ---
  level.checkpoints.forEach((cpX) => {
    // Find approximate Y
    let cpY = 0;
    for (const seg of level.segments) {
      if (!seg.isGap && cpX >= seg.x0 && cpX <= seg.x1) {
        const t = (cpX - seg.x0) / Math.max(0.01, seg.x1 - seg.x0);
        cpY = seg.y0 + (seg.y1 - seg.y0) * t;
        break;
      }
    }
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8));
    const pole = new THREE.Mesh(poleGeo, steelMat);
    pole.position.set(cpX, cpY + 2.1, -2.9);
    group.add(pole);

    const flagGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.65, 0.08));
    const flagMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    }));
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(cpX + 0.55, cpY + 3.8, -2.9);
    group.add(flag);
    checkpointFlags.push(flag);
  });

  // --- Instanced Biome Scenery in Background (Parallax Depth!) ---
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  if (level.theme.sceneryType === 'desert' || level.theme.sceneryType === 'volcano') {
    const count = 48;
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
    const rockMat = trackMat(new THREE.MeshStandardMaterial({
      color: level.theme.sceneryType === 'volcano' ? 0x2b2121 : 0x9c5a34,
      roughness: 0.9,
      metalness: 0.05,
    }));
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
    for (let i = 0; i < count; i++) {
      const rx = -40 + (i / count) * (level.length + 120) + (Math.random() - 0.5) * 14;
      const rz = -14 - Math.random() * 58;
      const sx = 4 + Math.random() * 14;
      const sy = 6 + Math.random() * 24;
      const sz = 4 + Math.random() * 12;
      dummy.position.set(rx, -14 + sy * 0.45, rz);
      dummy.rotation.set(Math.random() * 0.2, Math.random() * Math.PI, Math.random() * 0.15);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      const shade = 0.8 + Math.random() * 0.35;
      colorTmp.setHex(level.theme.sceneryType === 'volcano' ? 0x3b2624 : 0xaa623a).multiplyScalar(shade);
      rocks.setColorAt(i, colorTmp);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    group.add(rocks);
  } else if (level.theme.sceneryType === 'harbor') {
    const count = 34;
    const contGeo = trackGeo(new THREE.BoxGeometry(7.2, 2.8, 3.0));
    const contMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.35 }));
    const containers = new THREE.InstancedMesh(contGeo, contMat, count);
    const palette = [0xb91c1c, 0x1d4ed8, 0xd97706, 0x0f766e, 0x334155];
    for (let i = 0; i < count; i++) {
      const cx = -15 + (i % 17) * 20 + (Math.random() - 0.5) * 5;
      const stack = Math.floor(i / 17);
      dummy.position.set(cx, -12 + stack * 2.85, -18 - Math.random() * 26);
      dummy.rotation.set(0, (Math.random() - 0.5) * 0.25, 0);
      dummy.scale.set(0.9 + Math.random() * 0.3, 1, 1);
      dummy.updateMatrix();
      containers.setMatrixAt(i, dummy.matrix);
      colorTmp.setHex(palette[i % palette.length]);
      containers.setColorAt(i, colorTmp);
    }
    containers.instanceMatrix.needsUpdate = true;
    if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
    containers.computeBoundingSphere();
    group.add(containers);
  } else if (level.theme.sceneryType === 'stadium') {
    // Floodlight towers
    const towerCount = 10;
    for (let i = 0; i < towerCount; i++) {
      const tx = 10 + i * ((level.length + 20) / towerCount);
      const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 28, 0.9)), steelMat);
      tower.position.set(tx, 2, -22);
      group.add(tower);

      const lamp = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(5.5, 2.2, 0.6)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }))
      );
      lamp.position.set(tx, 16, -21.2);
      lamp.rotation.x = 0.28;
      group.add(lamp);
    }
    // Bleacher terraces
    const standGeo = trackGeo(new THREE.BoxGeometry(level.length + 90, 9, 10));
    const stand = new THREE.Mesh(standGeo, trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2533, roughness: 0.85 })));
    stand.position.set(level.length * 0.5, -5, -34);
    group.add(stand);
  } else if (level.theme.sceneryType === 'alpine') {
    // Distant mountain peaks
    const peakCount = 22;
    const peakGeo = trackGeo(new THREE.ConeGeometry(16, 44, 6));
    const peakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x52657a, roughness: 0.92 }));
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    for (let i = 0; i < peakCount; i++) {
      dummy.position.set(-40 + i * 24, -10 + Math.random() * 14, -42 - Math.random() * 38);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      const sc = 0.8 + Math.random() * 0.95;
      dummy.scale.set(sc, sc * (0.9 + Math.random() * 0.5), sc);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    peaks.computeBoundingSphere();
    group.add(peaks);

    // Pine trees line
    const treeCount = 64;
    const treeGeo = trackGeo(new THREE.ConeGeometry(1.5, 6.2, 6));
    const treeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a2f, roughness: 0.88 }));
    const trees = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
    for (let i = 0; i < treeCount; i++) {
      dummy.position.set(-20 + Math.random() * (level.length + 70), -9 + Math.random() * 4, -10 - Math.random() * 24);
      const sc = 0.7 + Math.random() * 0.7;
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.updateMatrix();
      trees.setMatrixAt(i, dummy.matrix);
    }
    trees.instanceMatrix.needsUpdate = true;
    trees.computeBoundingSphere();
    group.add(trees);
  }

  return {
    group,
    checkpointFlags,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
