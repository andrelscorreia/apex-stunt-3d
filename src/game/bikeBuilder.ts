import * as THREE from 'three';
import { BikeConfig, BikeModelSpec } from './types';
import { BIKE_MODELS } from './storage';

export interface BikeRig {
  root: THREE.Group;
  chassis: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  frontForkLower: THREE.Group;
  rearSwingarm: THREE.Group;
  rearShockPivot: THREE.Group;
  rearShockSpring: THREE.Mesh;
  rearShockRestLen: number;
  rearShockMountTop: THREE.Vector3;
  rearShockMountSwing: THREE.Vector3;
  riderTorso: THREE.Group;
  riderHead: THREE.Group;
  flameRear: THREE.Mesh;
  flameGlow: THREE.Mesh;
  headlightBeam: THREE.Mesh;
  spec: BikeModelSpec;
  dispose: () => void;
}

function createPaintMaterial(hex: string, finish: BikeConfig['finish']): THREE.MeshPhysicalMaterial {
  if (finish === 'matte') {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      metalness: 0.15,
      roughness: 0.68,
      clearcoat: 0.08,
      clearcoatRoughness: 0.5,
    });
  }
  if (finish === 'chrome') {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      metalness: 0.96,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.35,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: hex,
    metalness: 0.62,
    roughness: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
  });
}

function buildWheel(
  radius: number,
  tireWidth: number,
  rimColor: string,
  knobby: boolean,
  rubberMat: THREE.MeshStandardMaterial,
  metalDarkMat: THREE.MeshStandardMaterial,
  discMat: THREE.MeshStandardMaterial,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] }
): THREE.Group {
  const wheel = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: 0.85,
    roughness: 0.24,
  });
  disposables.materials.push(rimMat);

  // Tire torus aligned in XY plane (axle along Z)
  const tireGeo = new THREE.TorusGeometry(radius * 0.81, radius * 0.19, 14, 32);
  const tire = new THREE.Mesh(tireGeo, rubberMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  tire.scale.set(1, 1, tireWidth / (radius * 0.38));
  wheel.add(tire);
  disposables.geometries.push(tireGeo);

  // Subtle tread knobs on dirt bike
  if (knobby) {
    const knobGeo = new THREE.BoxGeometry(0.055, 0.032, tireWidth * 0.85);
    disposables.geometries.push(knobGeo);
    const knobCount = 16;
    for (let i = 0; i < knobCount; i++) {
      const a = (i / knobCount) * Math.PI * 2;
      const knob = new THREE.Mesh(knobGeo, rubberMat);
      knob.position.set(Math.cos(a) * (radius * 0.97), Math.sin(a) * (radius * 0.97), 0);
      knob.rotation.z = a - Math.PI / 2;
      wheel.add(knob);
    }
  }

  // Rim ring
  const rimGeo = new THREE.TorusGeometry(radius * 0.62, 0.042, 10, 28);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.scale.set(1, 1, 1.35);
  wheel.add(rim);
  disposables.geometries.push(rimGeo);

  // Spokes / alloy blades
  const spokeCount = knobby ? 10 : 6;
  const spokeGeo = new THREE.CylinderGeometry(knobby ? 0.009 : 0.018, knobby ? 0.009 : 0.022, radius * 1.2, 6);
  disposables.geometries.push(spokeGeo);
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI;
    const spoke = new THREE.Mesh(spokeGeo, knobby ? discMat : rimMat);
    spoke.rotation.z = a;
    wheel.add(spoke);
  }

  // Hub
  const hubGeo = new THREE.CylinderGeometry(0.072, 0.072, tireWidth * 0.88, 12);
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, metalDarkMat);
  wheel.add(hub);
  disposables.geometries.push(hubGeo);

  // Brake rotor on +Z face
  const discGeo = new THREE.CylinderGeometry(radius * 0.44, radius * 0.44, 0.012, 20);
  discGeo.rotateX(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.z = tireWidth * 0.44;
  wheel.add(disc);
  disposables.geometries.push(discGeo);

  return wheel;
}

export function buildBikeRig(config: BikeConfig): BikeRig {
  const spec = BIKE_MODELS[config.model];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  // Shared PBR Materials
  const paintMat = trackMat(createPaintMaterial(config.primaryColor, config.finish));
  const darkFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e222a, metalness: 0.72, roughness: 0.34 }));
  const alloyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.22 }));
  const forkGoldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd99b26, metalness: 0.88, roughness: 0.22 }));
  const rubberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x181a1e, metalness: 0.05, roughness: 0.86 }));
  const seatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x14161b, metalness: 0.02, roughness: 0.82 }));
  const titaniumMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.92, roughness: 0.28 }));
  const helmetMat = trackMat(new THREE.MeshPhysicalMaterial({ color: config.helmetColor, metalness: 0.35, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.06 }));
  const visorMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x0b0e14, metalness: 0.85, roughness: 0.08, clearcoat: 1.0 }));
  const lightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3c4, emissiveIntensity: 2.2, roughness: 0.1 }));
  const tailLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.0, roughness: 0.2 }));

  const halfWB = spec.wheelbase * 0.5;
  const isCross = config.model === 'cross450';
  const isHyper = config.model === 'hyper1000';

  // --- Sculpted Tank & Fairing Silhouette (beveled ExtrudeGeometry) ---
  const tankShape = new THREE.Shape();
  if (isCross) {
    tankShape.moveTo(-0.32, 0.24);
    tankShape.lineTo(0.18, 0.38);
    tankShape.lineTo(0.46, 0.26);
    tankShape.lineTo(0.42, 0.12);
    tankShape.lineTo(0.10, 0.02);
    tankShape.lineTo(-0.34, 0.14);
  } else if (isHyper) {
    tankShape.moveTo(-0.24, 0.2);
    tankShape.lineTo(0.16, 0.38);
    tankShape.lineTo(0.56, 0.34);
    tankShape.lineTo(0.64, 0.14);
    tankShape.lineTo(0.48, -0.14);
    tankShape.lineTo(0.05, -0.14);
    tankShape.lineTo(-0.24, 0.08);
  } else {
    tankShape.moveTo(-0.28, 0.22);
    tankShape.lineTo(0.12, 0.38);
    tankShape.lineTo(0.44, 0.28);
    tankShape.lineTo(0.38, 0.08);
    tankShape.lineTo(0.04, -0.02);
    tankShape.lineTo(-0.28, 0.1);
  }
  tankShape.closePath();
  const tankGeo = trackGeo(new THREE.ExtrudeGeometry(tankShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  }));
  tankGeo.translate(0, 0, -0.14);
  const tank = new THREE.Mesh(tankGeo, paintMat);
  tank.position.set(0.02, 0.14, 0);
  tank.castShadow = true;
  tank.receiveShadow = true;
  chassis.add(tank);

  // Rear tail fairing
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.24, 0.2);
  tailShape.lineTo(-0.82, isCross ? 0.42 : 0.38);
  tailShape.lineTo(-0.88, isCross ? 0.34 : 0.3);
  tailShape.lineTo(-0.24, 0.08);
  tailShape.closePath();
  const tailGeo = trackGeo(new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  }));
  tailGeo.translate(0, 0, -0.09);
  const tail = new THREE.Mesh(tailGeo, paintMat);
  tail.position.set(0.0, 0.16, 0);
  tail.castShadow = true;
  chassis.add(tail);

  // Front fender / mudguard
  const fenderGeo = trackGeo(new THREE.BoxGeometry(isCross ? 0.56 : 0.38, 0.045, 0.14));
  const fender = new THREE.Mesh(fenderGeo, paintMat);
  fender.position.set(halfWB - 0.06, isCross ? 0.26 : 0.08, 0);
  fender.rotation.z = isCross ? 0.18 : 0.35;
  fender.castShadow = true;
  chassis.add(fender);

  // Engine block & cylinder head
  const engineGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.32, 0.26));
  const engine = new THREE.Mesh(engineGeo, darkFrameMat);
  engine.position.set(0.04, -0.04, 0);
  engine.castShadow = true;
  chassis.add(engine);

  const coverGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.31, 16));
  coverGeo.rotateX(Math.PI / 2);
  const cover = new THREE.Mesh(coverGeo, alloyMat);
  cover.position.set(0.02, -0.1, 0);
  chassis.add(cover);

  // Trellis frame tubes
  const tubeGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.62, 8));
  [-0.13, 0.13].forEach((zOff) => {
    const spar = new THREE.Mesh(tubeGeo, isCross ? alloyMat : darkFrameMat);
    spar.position.set(0.18, 0.14, zOff);
    spar.rotation.z = -1.0;
    chassis.add(spar);

    const sub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8)), darkFrameMat);
    sub.position.set(-0.34, 0.22, zOff * 0.72);
    sub.rotation.z = 1.18;
    chassis.add(sub);
  });

  // Saddle / seat
  const seatGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.08, 0.18));
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.set(-0.24, 0.38, 0);
  seat.rotation.z = -0.12;
  chassis.add(seat);

  // Steering head, triple clamps, inverted outer gold forks & dust seals
  const upperForkGeo = trackGeo(new THREE.CylinderGeometry(0.031, 0.029, 0.46, 12));
  const sealGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.034, 0.032, 12));
  [-0.11, 0.11].forEach((zOff) => {
    const upper = new THREE.Mesh(upperForkGeo, forkGoldMat);
    upper.position.set(halfWB - 0.19, 0.24, zOff);
    upper.rotation.z = 0.4;
    upper.castShadow = true;
    chassis.add(upper);

    // Rubber fork travel dust seal where inner chrome stanchion enters outer gold tube
    const seal = new THREE.Mesh(sealGeo, rubberMat);
    seal.position.set(halfWB - 0.105, 0.055, zOff);
    seal.rotation.z = 0.4;
    chassis.add(seal);
  });

  // Upper & lower CNC triple-clamp yokes
  const clampGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.036, 0.27));
  const clampTop = new THREE.Mesh(clampGeo, darkFrameMat);
  clampTop.position.set(halfWB - 0.255, 0.42, 0);
  clampTop.rotation.z = 0.4;
  chassis.add(clampTop);
  const clampBot = new THREE.Mesh(clampGeo, darkFrameMat);
  clampBot.position.set(halfWB - 0.195, 0.26, 0);
  clampBot.rotation.z = 0.4;
  chassis.add(clampBot);

  const barGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.66, 8));
  barGeo.rotateX(Math.PI / 2);
  const handlebar = new THREE.Mesh(barGeo, darkFrameMat);
  handlebar.position.set(halfWB - 0.26, 0.54, 0);
  chassis.add(handlebar);

  // Headlight cowling & LED lens
  const cowlGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.2, 0.22));
  const cowl = new THREE.Mesh(cowlGeo, darkFrameMat);
  cowl.position.set(halfWB - 0.12, 0.42, 0);
  cowl.rotation.z = -0.25;
  chassis.add(cowl);

  const lensGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.16));
  const lens = new THREE.Mesh(lensGeo, lightMat);
  lens.position.set(halfWB - 0.03, 0.42, 0);
  lens.rotation.z = -0.25;
  chassis.add(lens);

  // Subtle translucent headlight cone for night/arena atmosphere
  const beamGeo = trackGeo(new THREE.ConeGeometry(0.75, 2.8, 12, 1, true));
  beamGeo.rotateZ(-Math.PI / 2);
  const beamMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xfff5d6,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const headlightBeam = new THREE.Mesh(beamGeo, beamMat);
  headlightBeam.position.set(halfWB + 1.35, 0.3, 0);
  headlightBeam.rotation.z = -0.14;
  chassis.add(headlightBeam);

  // Taillight
  const tailLightGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.055, 0.13));
  const tailLight = new THREE.Mesh(tailLightGeo, tailLightMat);
  tailLight.position.set(-0.84, isCross ? 0.48 : 0.44, 0);
  chassis.add(tailLight);

  // Exhaust pipe (titanium curved TubeGeometry)
  const exhaustCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, -0.02, 0.16),
    new THREE.Vector3(0.18, -0.16, 0.19),
    new THREE.Vector3(-0.34, -0.08, 0.19),
    new THREE.Vector3(-0.82, 0.24, 0.18),
  ]);
  const exhaustGeo = trackGeo(new THREE.TubeGeometry(exhaustCurve, 20, 0.034, 8, false));
  const exhaust = new THREE.Mesh(exhaustGeo, titaniumMat);
  exhaust.castShadow = true;
  chassis.add(exhaust);

  const mufflerGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.048, 0.38, 12));
  mufflerGeo.rotateZ(Math.PI / 2 - 0.55);
  const muffler = new THREE.Mesh(mufflerGeo, darkFrameMat);
  muffler.position.set(-0.68, 0.17, 0.18);
  chassis.add(muffler);

  // Dynamic nitro exhaust flame
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.075, 0.68, 10));
  flameGeo.rotateZ(Math.PI / 2);
  const flameMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  }));
  const flameRear = new THREE.Mesh(flameGeo, flameMat);
  flameRear.position.set(-1.14, 0.35, 0.18);
  flameRear.rotation.z = -0.45;
  flameRear.visible = false;
  chassis.add(flameRear);

  const flameGlowGeo = trackGeo(new THREE.ConeGeometry(0.12, 0.42, 10));
  flameGlowGeo.rotateZ(Math.PI / 2);
  const flameGlowMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  }));
  const flameGlow = new THREE.Mesh(flameGlowGeo, flameGlowMat);
  flameGlow.position.set(-1.02, 0.31, 0.18);
  flameGlow.rotation.z = -0.45;
  flameGlow.visible = false;
  chassis.add(flameGlow);

  // --- Articulated Front Lower Fork (chrome stanchions sliding along exact rake angle) + Wheel ---
  const frontForkLower = new THREE.Group();
  frontForkLower.position.set(halfWB, -0.18, 0);
  chassis.add(frontForkLower);

  const lowerForkGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 12));
  const axleClampGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.085, 0.06));
  [-0.11, 0.11].forEach((zOff) => {
    const leg = new THREE.Mesh(lowerForkGeo, alloyMat);
    leg.position.set(-0.078, 0.17, zOff);
    leg.rotation.z = 0.4;
    leg.castShadow = true;
    frontForkLower.add(leg);

    const lug = new THREE.Mesh(axleClampGeo, darkFrameMat);
    lug.position.set(0, 0, zOff);
    frontForkLower.add(lug);
  });

  const wheelDisposables = { geometries, materials };
  const frontWheel = buildWheel(
    spec.wheelRadius,
    isCross ? 0.14 : 0.17,
    config.rimColor,
    isCross,
    rubberMat,
    darkFrameMat,
    alloyMat,
    wheelDisposables
  );
  frontForkLower.add(frontWheel);

  // --- Articulated Rear Swingarm + Real 3D Helical Monoshock Coil Spring ---
  const rearSwingarm = new THREE.Group();
  rearSwingarm.position.set(-0.18, -0.06, 0);
  chassis.add(rearSwingarm);

  const swingGeo = trackGeo(new THREE.BoxGeometry(halfWB - 0.14, 0.068, 0.048));
  [-0.12, 0.12].forEach((zOff) => {
    const arm = new THREE.Mesh(swingGeo, alloyMat);
    arm.position.set(-(halfWB - 0.18) * 0.5, -0.06, zOff);
    arm.rotation.z = 0.18;
    arm.castShadow = true;
    rearSwingarm.add(arm);
  });

  // Top & lower shock mount coordinates (top is on chassis frame, lower moves with swingarm!)
  const rearShockMountTop = new THREE.Vector3(-0.22, 0.23, 0);
  const rearShockMountSwing = new THREE.Vector3(-0.22, -0.04, 0); // local inside rearSwingarm
  const rearShockRestLen = 0.36;

  // Dynamic monoshock assembly attached to chassis at top tower, aimed straight at swingarm!
  const rearShockPivot = new THREE.Group();
  rearShockPivot.position.copy(rearShockMountTop);
  chassis.add(rearShockPivot);

  // Upper damper cylinder body & gas reservoir
  const damperBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12)),
    darkFrameMat
  );
  damperBody.position.y = -0.08;
  rearShockPivot.add(damperBody);

  const reservoir = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 10)),
    forkGoldMat
  );
  reservoir.position.set(-0.042, -0.06, 0.032);
  reservoir.rotation.z = 0.2;
  rearShockPivot.add(reservoir);

  // Chrome internal damper piston rod sliding deep inside the coil
  const pistonRod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 10)),
    alloyMat
  );
  pistonRod.position.y = -0.18;
  rearShockPivot.add(pistonRod);

  // Genuine 3D Helical Coil Spring (TubeGeometry along spiral CatmullRomCurve3!)
  const springPts: THREE.Vector3[] = [];
  const turns = 5.5;
  const springSegs = 60;
  const springRadius = 0.044;
  for (let i = 0; i <= springSegs; i++) {
    const t = i / springSegs;
    const ang = t * turns * Math.PI * 2;
    springPts.push(new THREE.Vector3(Math.cos(ang) * springRadius, -0.04 - t * 0.28, Math.sin(ang) * springRadius));
  }
  const springCurve = new THREE.CatmullRomCurve3(springPts);
  const springGeo = trackGeo(new THREE.TubeGeometry(springCurve, 64, 0.0115, 8, false));
  const springMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.45,
    roughness: 0.32,
  }));
  const rearShockSpring = new THREE.Mesh(springGeo, springMat);
  rearShockSpring.castShadow = true;
  rearShockPivot.add(rearShockSpring);

  // Spring retainer collar rings at top & bottom of coil
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 12));
  const topCollar = new THREE.Mesh(collarGeo, darkFrameMat);
  topCollar.position.y = -0.04;
  rearShockPivot.add(topCollar);

  const rearWheel = buildWheel(
    spec.wheelRadius,
    isCross ? 0.18 : 0.23,
    config.rimColor,
    isCross,
    rubberMat,
    darkFrameMat,
    alloyMat,
    wheelDisposables
  );
  rearWheel.position.set(-(halfWB - 0.18), -0.12, 0);
  rearSwingarm.add(rearWheel);

  // --- Articulated Stunt Rider (anchored lower body + dynamic upper torso matching reference) ---
  const pantsMat = trackMat(new THREE.MeshStandardMaterial({
    color: config.riderPantsColor || '#2563EB',
    metalness: 0.04,
    roughness: 0.78,
  }));
  const jacketMat = trackMat(new THREE.MeshStandardMaterial({
    color: config.riderSuitColor || '#DC2626',
    metalness: 0.05,
    roughness: 0.72,
  }));
  const bootMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    metalness: 0.14,
    roughness: 0.68,
  }));
  const soleMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x0b0c0f,
    metalness: 0.04,
    roughness: 0.92,
  }));
  const gloveMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    metalness: 0.08,
    roughness: 0.75,
  }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd9a07a,
    metalness: 0.02,
    roughness: 0.72,
  }));
  const goggleStrapMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.05,
    roughness: 0.65,
  }));
  const bootAccentMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.35,
    roughness: 0.45,
  }));

  // Helper to connect two 3D points with a seamless tapered limb + joint cap
  const addLimb = (
    parent: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    rFrom: number,
    rTo: number,
    mat: THREE.Material
  ) => {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
    const geo = trackGeo(new THREE.CylinderGeometry(rTo, rFrom, len, 10));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    parent.add(mesh);

    const jointGeo = trackGeo(new THREE.SphereGeometry(Math.max(rFrom, rTo) * 0.96, 10, 8));
    const jFrom = new THREE.Mesh(jointGeo, mat);
    jFrom.position.copy(from);
    parent.add(jFrom);
  };

  // Footpeg anchors mounted to chassis frame
  const pegGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 6));
  pegGeo.rotateX(Math.PI / 2);
  [-0.21, 0.21].forEach((zOff) => {
    const peg = new THREE.Mesh(pegGeo, alloyMat);
    peg.position.set(-0.04, -0.05, zOff);
    chassis.add(peg);
  });

  // Lower body anchored to chassis so feet stay locked on the footpegs during leans & wheelies!
  const hipWorldPos = new THREE.Vector3(-0.32, 0.48, 0);

  // Pelvis / jeans seat block
  const pelvisGeo = trackGeo(new THREE.CapsuleGeometry(0.115, 0.18, 6, 12));
  pelvisGeo.rotateX(Math.PI / 2);
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.position.set(hipWorldPos.x + 0.02, hipWorldPos.y - 0.03, 0);
  pelvis.castShadow = true;
  chassis.add(pelvis);

  // Left & Right Bent Jeans Legs + Chunky Motocross Boots
  [-0.145, 0.145].forEach((zOff) => {
    const side = Math.sign(zOff);
    const hipPt = new THREE.Vector3(hipWorldPos.x + 0.03, hipWorldPos.y - 0.03, zOff);
    const kneePt = new THREE.Vector3(0.12, 0.44, zOff + side * 0.055);
    const anklePt = new THREE.Vector3(-0.02, 0.06, zOff + side * 0.065);

    // Thigh hugging tank
    addLimb(chassis, hipPt, kneePt, 0.092, 0.072, pantsMat);
    // Knee pad highlight seam
    const kneeBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.072, 10, 8)), pantsMat);
    kneeBall.position.copy(kneePt);
    chassis.add(kneeBall);
    // Lower leg / jeans cuff
    addLimb(chassis, kneePt, anklePt, 0.068, 0.058, pantsMat);

    // White denim cuff/stripe accent down outer thigh & calf
    const stripeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hipPt.x + 0.02, hipPt.y + 0.02, hipPt.z + side * 0.082),
      new THREE.Vector3(kneePt.x + 0.01, kneePt.y + 0.01, kneePt.z + side * 0.068),
      new THREE.Vector3(anklePt.x + 0.01, anklePt.y + 0.02, anklePt.z + side * 0.056),
    ]);
    const jeanStripe = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(stripeCurve, 12, 0.012, 6, false)),
      goggleStrapMat
    );
    chassis.add(jeanStripe);

    // Chunky Motocross Boot firmly planted on footpeg
    const bootGroup = new THREE.Group();
    bootGroup.position.set(anklePt.x + 0.02, -0.02, anklePt.z);
    bootGroup.rotation.z = -0.08;
    chassis.add(bootGroup);

    const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.066, 0.062, 0.2, 10)), bootMat);
    shaft.position.set(-0.02, 0.08, 0);
    shaft.castShadow = true;
    bootGroup.add(shaft);

    const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.025, 0.13)), bootAccentMat);
    buckle.position.set(-0.01, 0.11, 0);
    bootGroup.add(buckle);

    const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.095, 0.115)), bootMat);
    foot.position.set(0.06, 0.0, 0);
    foot.castShadow = true;
    bootGroup.add(foot);

    const toeCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.052, 8, 8)), bootMat);
    toeCap.scale.set(1.2, 0.85, 1.05);
    toeCap.position.set(0.17, -0.005, 0);
    bootGroup.add(toeCap);

    const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.028, 0.125)), soleMat);
    sole.position.set(0.065, -0.052, 0);
    bootGroup.add(sole);
  });

  // Dynamic Upper Body (pivots naturally from hips)
  const riderTorso = new THREE.Group();
  riderTorso.position.copy(hipWorldPos);
  chassis.add(riderTorso);

  // Waistband cuff separating hoodie and jeans
  const waistGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.148, 0.075, 14));
  waistGeo.scale(0.95, 1, 1.2);
  const waist = new THREE.Mesh(waistGeo, jacketMat);
  waist.position.set(0.02, 0.08, 0);
  waist.rotation.z = -0.35;
  riderTorso.add(waist);

  // Hunched athletic hoodie torso (slightly curved back profile like reference!)
  const torsoLower = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.155, 0.22, 8, 14)), jacketMat);
  torsoLower.scale.set(1.05, 1.0, 1.18);
  torsoLower.position.set(0.07, 0.25, 0);
  torsoLower.rotation.z = -0.44;
  torsoLower.castShadow = true;
  riderTorso.add(torsoLower);

  const chestUpper = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.175, 14, 12)), jacketMat);
  chestUpper.scale.set(1.02, 0.92, 1.26);
  chestUpper.position.set(0.18, 0.42, 0);
  chestUpper.castShadow = true;
  riderTorso.add(chestUpper);

  // Soft hood bunched at base of neck/back
  const hoodGeo = trackGeo(new THREE.TorusGeometry(0.105, 0.048, 8, 16, Math.PI * 1.45));
  const hood = new THREE.Mesh(hoodGeo, jacketMat);
  hood.position.set(0.16, 0.54, 0);
  hood.rotation.set(Math.PI * 0.42, -0.35, -0.2);
  riderTorso.add(hood);

  // Neck peeking cleanly between hoodie and helmet
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.072, 0.13, 10)), skinMat);
  neck.position.set(0.24, 0.57, 0);
  neck.rotation.z = -0.18;
  riderTorso.add(neck);

  // Arms reaching forward from broad shoulders right to the handlebar grips!
  const barLocalX = halfWB - 0.26 - hipWorldPos.x;
  const barLocalY = 0.54 - hipWorldPos.y;
  [-0.22, 0.22].forEach((zOff) => {
    const side = Math.sign(zOff);
    const shoulderPt = new THREE.Vector3(0.2, 0.47, zOff);
    const elbowPt = new THREE.Vector3(0.45, 0.34, zOff + side * 0.065);
    const wristPt = new THREE.Vector3(barLocalX - 0.04, barLocalY + 0.02, zOff + side * 0.06);

    addLimb(riderTorso, shoulderPt, elbowPt, 0.068, 0.056, jacketMat);
    addLimb(riderTorso, elbowPt, wristPt, 0.054, 0.044, jacketMat);

    // Wrist cuff
    const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.042, 0.04, 10)), darkFrameMat);
    cuff.position.copy(wristPt);
    cuff.rotation.z = -1.3;
    riderTorso.add(cuff);

    // Gloved hand gripping handlebar
    const glove = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.052, 10, 8)), gloveMat);
    glove.scale.set(1.25, 0.9, 1.05);
    glove.position.set(barLocalX, barLocalY + 0.015, zOff + side * 0.06);
    riderTorso.add(glove);
  });

  // --- Sculpted Motocross Helmet with Chin Guard, Goggles & Prominent Peak Visor ---
  const riderHead = new THREE.Group();
  riderHead.position.set(0.27, 0.68, 0);
  riderHead.rotation.z = -0.06;
  riderTorso.add(riderHead);

  // Main helmet shell
  const shellGeo = trackGeo(new THREE.SphereGeometry(0.158, 20, 16));
  shellGeo.scale(1.16, 1.02, 0.95);
  const shell = new THREE.Mesh(shellGeo, helmetMat);
  shell.castShadow = true;
  riderHead.add(shell);

  // White/dark racing stripe band around helmet back
  const bandGeo = trackGeo(new THREE.TorusGeometry(0.154, 0.022, 8, 22, Math.PI * 1.2));
  const band = new THREE.Mesh(bandGeo, goggleStrapMat);
  band.rotation.set(Math.PI / 2, 0, Math.PI * 0.4);
  band.position.set(-0.02, 0.02, 0);
  riderHead.add(band);

  // Angled sharp MX chin bar
  const chinShape = new THREE.Shape();
  chinShape.moveTo(0.02, -0.02);
  chinShape.lineTo(0.23, -0.06);
  chinShape.lineTo(0.21, -0.145);
  chinShape.lineTo(0.0, -0.135);
  chinShape.closePath();
  const chinGeo = trackGeo(new THREE.ExtrudeGeometry(chinShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  }));
  chinGeo.translate(0, 0, -0.08);
  const chinBar = new THREE.Mesh(chinGeo, helmetMat);
  chinBar.castShadow = true;
  riderHead.add(chinBar);

  // Dark mouth vent grille on chin bar
  const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.055, 0.1)), visorMat);
  vent.position.set(0.225, -0.095, 0);
  vent.rotation.z = -0.18;
  riderHead.add(vent);

  // Recessed dark reflective goggles lens
  const goggleLensGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.088, 0.235));
  const goggleLens = new THREE.Mesh(goggleLensGeo, visorMat);
  goggleLens.position.set(0.135, 0.015, 0);
  goggleLens.rotation.z = -0.08;
  riderHead.add(goggleLens);

  // Goggle frame rim
  const goggleRim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.105, 0.25)), darkFrameMat);
  goggleRim.position.set(0.125, 0.015, 0);
  goggleRim.rotation.z = -0.08;
  riderHead.add(goggleRim);

  // Long angled MX sun peak visor
  const peakShape = new THREE.Shape();
  peakShape.moveTo(0.0, 0.0);
  peakShape.lineTo(0.24, 0.025);
  peakShape.lineTo(0.22, -0.008);
  peakShape.lineTo(0.0, -0.02);
  peakShape.closePath();
  const peakGeo = trackGeo(new THREE.ExtrudeGeometry(peakShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
  }));
  peakGeo.translate(0, 0, -0.1);
  const peak = new THREE.Mesh(peakGeo, helmetMat);
  peak.position.set(0.08, 0.125, 0);
  peak.rotation.z = 0.08;
  peak.castShadow = true;
  riderHead.add(peak);

  return {
    root,
    chassis,
    frontWheel,
    rearWheel,
    frontForkLower,
    rearSwingarm,
    rearShockPivot,
    rearShockSpring,
    rearShockRestLen,
    rearShockMountTop,
    rearShockMountSwing,
    riderTorso,
    riderHead,
    flameRear,
    flameGlow,
    headlightBeam,
    spec,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
