/* The 3D dental model. Every shape is built here in code, no model files. */
import * as THREE from "three";
import { mergeVertices, mergeGeometries } from "./vendor/BufferGeometryUtils.js";

const { smoothstep, lerp, clamp } = THREE.MathUtils;
const step = (x, a, b) => smoothstep(x, a, b);

// From the middle of the jaw to the back: width, depth, height.
const TEETH = [
  { kind: "incisor", w: 0.52, d: 0.56, h: 0.98 },
  { kind: "incisor", w: 0.56, d: 0.6, h: 0.95 },
  { kind: "canine", w: 0.64, d: 0.72, h: 1.02 },
  { kind: "premolar", w: 0.68, d: 0.82, h: 0.88 },
  { kind: "premolar", w: 0.72, d: 0.88, h: 0.82 },
  { kind: "molar", w: 1.02, d: 1.02, h: 0.8 },
  { kind: "molar", w: 0.98, d: 1.0, h: 0.74 },
];
const ROOT = 0.55; // how far a tooth reaches into the gum

const half = [[0.92, 2.42], [1.66, 1.78], [2.12, 0.82], [2.42, -0.38], [2.6, -1.62], [2.66, -2.6]];
const ARCH = new THREE.CatmullRomCurve3([
  ...half.map(([x, z]) => new THREE.Vector3(-x, 0, z)).reverse(),
  new THREE.Vector3(0, 0, 2.64),
  ...half.map(([x, z]) => new THREE.Vector3(x, 0, z)),
], false, "centripetal");
ARCH.arcLengthDivisions = 600;
const ARCH_LENGTH = ARCH.getLength();

function frameAt(distance) {
  const u = clamp(0.5 + distance / ARCH_LENGTH, 0, 1);
  const point = ARCH.getPointAt(u);
  const tangent = ARCH.getTangentAt(u);
  return { point, out: new THREE.Vector3(-tangent.z, 0, tangent.x).normalize() };
}

function toothGeometry({ kind, w, d, h }) {
  const n = 28, power = kind === "molar" || kind === "premolar" ? 3.4 : 3;
  const box = new THREE.BoxGeometry(2, 2, 2, n, n, n);
  box.deleteAttribute("uv");
  box.deleteAttribute("normal");
  const geometry = mergeVertices(box, 1e-4);
  const position = geometry.attributes.position;
  const base = new Float32Array(position.count);
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    p.multiplyScalar((Math.abs(p.x) ** power + Math.abs(p.y) ** power + Math.abs(p.z) ** power) ** (-1 / power));
    const t = (p.y + 1) / 2;
    let kx = lerp(0.82, 1, step(t, 0.25, 0.85)), kz = lerp(0.9, 1, step(t, 0, 0.35)), lift = 0;
    if (kind === "incisor") {
      kz *= lerp(1, 0.4, t ** 1.4);
    } else if (kind === "canine") {
      kx *= lerp(1, 0.72, step(t, 0.62, 1));
      kz *= lerp(1, 0.55, t ** 1.5);
      lift = 0.15 * (1 - Math.abs(p.x)) * step(t, 0.6, 1);
    } else {
      const cusps = kind === "molar" ? [[-0.46, -0.48], [0.46, -0.48], [-0.46, 0.48], [0.46, 0.48]] : [[0, -0.5], [0, 0.52]];
      for (const [cx, cz] of cusps) lift += 0.17 * Math.exp(-((p.x - cx) ** 2 + (p.z - cz) ** 2) / 0.13);
      lift = (lift - 0.07) * step(t, 0.72, 0.98);
      kz *= lerp(1, 0.9, step(t, 0.5, 1));
    }
    const y = -ROOT + t * (h + ROOT) + lift;
    position.setXYZ(i, p.x * kx * w * 0.5, y, p.z * kz * d * 0.5);
    base[i] = y / h;
  }
  geometry.setAttribute("aBase", new THREE.BufferAttribute(base, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function gumGeometry(teeth) {
  const along = 420, around = 44;
  const last = teeth[teeth.length - 1];
  const end = last.at + last.w / 2 + 0.42;
  const positions = [], index = [];
  for (let i = 0; i <= along; i++) {
    const s = lerp(-end, end, i / along);
    const { point, out } = frameAt(s);
    const near = teeth.reduce((a, b) => (Math.abs(b.at - s) / b.w < Math.abs(a.at - s) / a.w ? b : a));
    const v = Math.min(1, Math.abs(s - near.at) / (near.w / 2));
    const cap = Math.sqrt(Math.max(0, 1 - clamp((Math.abs(s) - (end - 0.5)) / 0.5, 0, 1) ** 2));
    const width = lerp(0.5, 0.74, step(Math.abs(s), 0.6, 3.6)) * (1 + 0.04 * (1 + Math.cos(Math.PI * v))) * lerp(0.35, 1, cap);
    const scallop = lerp(0.13, 0.36, 0.5 - 0.5 * Math.cos(Math.PI * v)) * lerp(1, 0.4, step(Math.abs(s), end - 0.5, end - 0.2));
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const x = Math.sign(c) * Math.abs(c) ** 0.62 * width;
      let y = Math.sign(sn) * Math.abs(sn) ** 0.62;
      y = y > 0 ? -0.5 + y * (0.56 + scallop) * cap : -0.5 + y * 0.62;
      positions.push(point.x + out.x * x, y, point.z + out.z * x);
    }
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
    const a = i * around + j, b = i * around + ((j + 1) % around), c = a + around, d = b + around;
    index.push(a, c, b, b, c, d);
  }
  // Close both ends.
  for (const ring of [0, along]) {
    const center = positions.length / 3, start = ring * around;
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < around; j++) { x += positions[(start + j) * 3]; y += positions[(start + j) * 3 + 1]; z += positions[(start + j) * 3 + 2]; }
    positions.push(x / around, y / around, z / around);
    for (let j = 0; j < around; j++) {
      const a = start + j, b = start + ((j + 1) % around);
      ring ? index.push(b, a, center) : index.push(a, b, center);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A bright photo studio, seen only as reflections: pale walls and three softboxes. */
function studio() {
  const set = new THREE.Scene();
  const add = (geometry, color, strength, x = 0, y = 0, z = 0, side = THREE.DoubleSide) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    set.add(mesh);
  };
  add(new THREE.SphereGeometry(20, 32, 16), "#f1f7fa", 1.15, 0, 0, 0, THREE.BackSide);
  add(new THREE.PlaneGeometry(9, 6), "#ffffff", 7, -7, 11, 6);
  add(new THREE.PlaneGeometry(4, 9), "#ffffff", 4, 13, 5, 3);
  add(new THREE.PlaneGeometry(12, 3), "#fff1e6", 3, 0, 4, 14);
  return set;
}

export function createModel(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const room = new THREE.PMREMGenerator(renderer);
  scene.environment = room.fromScene(studio(), 0.03).texture;
  scene.environmentIntensity = 0.5;
  room.dispose();

  const sun = new THREE.DirectionalLight("#fff4ea", 2.6);
  sun.position.set(-4.5, 8, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 7;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 22 });
  scene.add(sun);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: "#1d4d66", opacity: 0.26 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.13;
  floor.receiveShadow = true;
  scene.add(floor);

  const jaw = new THREE.Group();
  scene.add(jaw);

  // Shared by all teeth. The tint is wiped off from left to right.
  const shared = {
    uTint: { value: new THREE.Color("#d9b56b") }, uAmount: { value: 0 }, uNeck: { value: 1 }, uWipe: { value: -4 },
  };
  function enamel(extra = {}) {
    const own = { uCavity: { value: 0 }, uFilled: { value: 0 }, uCut: { value: -9 } };
    const material = new THREE.MeshPhysicalMaterial({
      color: "#fffdf8", roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.1, ...extra,
    });
    material.userData.uniforms = own;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, own);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aBase; varying float vBase; varying float vWorldX; varying vec3 vLocal;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBase = aBase; vLocal = position; vWorldX = (modelMatrix * vec4(position, 1.0)).x;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform vec3 uTint; uniform float uAmount, uNeck, uWipe, uCavity, uFilled, uCut;
          varying float vBase, vWorldX; varying vec3 vLocal;
          float wave(vec2 p) { return sin(p.x * 9.0 + sin(p.y * 7.0)) * 0.5 + sin(p.y * 13.0 + p.x * 5.0) * 0.5; }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          if (vBase < uCut) discard;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.83, 0.66), 0.4 * (1.0 - smoothstep(0.1, 0.62, vBase)));
          float todo = smoothstep(uWipe - 0.1, uWipe + 0.1, vWorldX);
          float low = 1.0 - smoothstep(0.32, 0.74, vBase + wave(vLocal.xy * 1.6) * 0.07);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTint, uAmount * todo * mix(1.0, low, uNeck));
          float spot = length(vLocal.xz * vec2(1.0, 1.15)) + sin(atan(vLocal.z, vLocal.x) * 3.0 + 0.6) * 0.022;
          float hole = uCavity * (1.0 - smoothstep(0.2, 0.235, spot)) * step(0.6, vBase);
          vec3 inside = mix(vec3(0.05, 0.018, 0.012), vec3(0.24, 0.11, 0.06), smoothstep(0.05, 0.22, spot));
          inside = mix(inside, vec3(1.0, 0.93, 0.82), 1.0 - smoothstep(uFilled * 0.3 - 0.04, uFilled * 0.3, spot));
          diffuseColor.rgb = mix(diffuseColor.rgb, inside, hole);`);
    };
    return material;
  }

  const enamelMaterial = enamel();
  const teeth = [];
  for (const side of [-1, 1]) {
    let edge = 0.012;
    TEETH.forEach((spec, order) => {
      const at = side * (edge + spec.w / 2);
      edge += spec.w + 0.018;
      const { point, out } = frameAt(at);
      const mesh = new THREE.Mesh(toothGeometry(spec), enamelMaterial);
      mesh.castShadow = mesh.receiveShadow = true;
      const holder = new THREE.Group();
      holder.position.copy(point);
      holder.rotation.y = Math.atan2(out.x, out.z);
      holder.add(mesh);
      jaw.add(holder);
      const tooth = { ...spec, side, order, at, holder, mesh, out, home: point.clone(), lift: 0, drop: 0, id: `${side < 0 ? "l" : "r"}${order}` };
      mesh.userData.tooth = tooth;
      teeth.push(tooth);
    });
  }
  teeth.sort((a, b) => a.at - b.at);
  const get = (id) => teeth.find((t) => t.id === id);

  const gum = new THREE.Mesh(gumGeometry(teeth), new THREE.MeshPhysicalMaterial({
    color: "#f07f80", roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.22,
  }));
  gum.castShadow = gum.receiveShadow = true;
  jaw.add(gum);

  // Filling: one molar gets a cavity, then a drop of composite.
  const filled = get("r5");
  filled.mesh.material = enamel();
  const composite = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 20), new THREE.MeshPhysicalMaterial({ color: "#fff6e6", roughness: 0.16, clearcoat: 1 }));
  composite.castShadow = true;
  filled.holder.add(composite);

  // Crown: one tooth is shaped down, then covered.
  const crowned = get("l4");
  const crown = new THREE.Mesh(crowned.mesh.geometry, enamel({ color: "#ffffff", roughness: 0.1, clearcoatRoughness: 0.03, side: THREE.DoubleSide }));
  crown.material.userData.uniforms.uCut.value = 0.16; // open at the bottom, like a real crown
  crown.castShadow = true;
  crowned.holder.add(crown);
  crowned.mesh.material = enamel({ color: "#f3dfbd", roughness: 0.55, clearcoat: 0.1 });
  const healthy = new THREE.Color("#fffdf8"), shaped = new THREE.Color("#eed3a4");

  // Aligner: a clear shell a little larger than the teeth.
  const shell = new THREE.Mesh(mergeGeometries(teeth.filter((t) => t.order < 6).map((t) => {
    const g = t.mesh.geometry.clone();
    g.translate(0, -0.1, 0).scale(1.1, 1.07, 1.13).translate(0, 0.12, 0);
    return g.applyMatrix4(new THREE.Matrix4().makeRotationY(t.holder.rotation.y).setPosition(t.home));
  })), new THREE.MeshPhysicalMaterial({
    color: "#c9ecfb", transparent: true, opacity: 0.36, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2 }));
  jaw.add(shell);

  const CROOKED = { l2: [0.34, 0.05, 0.1], l1: [-0.42, -0.13, -0.05], l0: [0.3, 0.12, 0.06], r0: [-0.2, -0.08, 0.02], r1: [0.46, 0.14, 0.05], r2: [-0.3, -0.06, 0.12] };

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  // Everything the scroll timeline can change.
  const state = {
    camX: 0, camY: 5.4, camZ: 10.2, atX: 0, atY: 0, atZ: 0.3, shiftX: 0, shiftY: 0,
    yaw: 0, pitch: 0, tint: 0, neck: 1, wipe: -4, cavity: 0, fill: 0, shadow: 0.26, stub: 0, crown: 0, crooked: 0, shell: 0,
  };
  const TINTS = { plaque: new THREE.Color("#d8ad57"), shade: new THREE.Color("#ecd19a") };

  function apply() {
    shared.uAmount.value = state.tint;
    shared.uNeck.value = state.neck;
    shared.uWipe.value = state.wipe;
    shared.uTint.value.lerpColors(TINTS.shade, TINTS.plaque, state.neck);
    filled.mesh.material.userData.uniforms.uCavity.value = state.cavity;
    filled.mesh.material.userData.uniforms.uFilled.value = step(state.fill, 0.55, 1);
    floor.material.opacity = state.shadow;

    for (const t of teeth) {
      const c = CROOKED[t.id], k = c ? state.crooked : 0;
      t.holder.position.copy(t.home);
      if (k) t.holder.position.addScaledVector(t.out, c[1] * k);
      t.holder.position.y = t.lift * 0.42 + t.drop * 2.6;
      t.holder.rotation.y = Math.atan2(t.out.x, t.out.z) + (k ? c[0] * k : 0);
      t.holder.rotation.z = k ? c[2] * k : 0;
      t.holder.visible = t.drop < 0.999;
    }

    // A drop of composite lands in the cavity and spreads until it is level.
    composite.visible = state.fill > 0.001 && state.fill < 0.97;
    const flat = step(state.fill, 0.55, 0.95);
    composite.position.set(0, lerp(2.3, 0.78, step(state.fill, 0, 0.6)) - flat * 0.12, 0);
    composite.scale.set(lerp(1, 1.25, flat), lerp(1.15, 0.2, flat), lerp(1, 1.15, flat));

    const s = state.stub;
    crowned.mesh.scale.set(lerp(1, 0.68, s), lerp(1, 0.78, s), lerp(1, 0.68, s));
    crowned.mesh.material.color.lerpColors(healthy, shaped, s);
    crown.visible = state.crown > 0.001;
    const seated = state.crown;
    crown.position.y = lerp(1.75, 0.0, seated);
    crown.rotation.y = (1 - seated) * 1.6;
    crown.scale.setScalar(1.012);

    shell.visible = state.shell > 0.001;
    shell.position.y = lerp(2.6, 0, state.shell);
    shell.material.opacity = 0.36 * step(state.shell, 0, 0.25);

    jaw.rotation.set(state.pitch, state.yaw, 0);
    camera.position.set(state.camX, state.camY, state.camZ);
    camera.lookAt(state.atX, state.atY, state.atZ);
    camera.setViewOffset(size.w, size.h, -state.shiftX * size.w, -state.shiftY * size.h, size.w, size.h);
  }

  const size = { w: 1, h: 1 };
  function resize() {
    size.w = canvas.clientWidth || 1;
    size.h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h;
    // Keep the whole model in view on narrow screens.
    camera.fov = camera.aspect < 1 ? clamp(32 / camera.aspect ** 0.72, 32, 54) : 32;
    camera.updateProjectionMatrix();
  }

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), top = new THREE.Vector3();
  return {
    state, teeth, get, resize,
    render() { apply(); renderer.render(scene, camera); },
    pick(x, y) {
      pointer.set((x / size.w) * 2 - 1, 1 - (y / size.h) * 2);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects([gum, ...teeth.map((t) => t.mesh)], false)[0];
      return hit ? hit.object.userData.tooth || null : null;
    },
    /** Screen position just above a tooth. */
    above(tooth) {
      top.set(0, tooth.h + 0.12, 0);
      tooth.holder.updateWorldMatrix(true, false);
      tooth.holder.localToWorld(top).project(camera);
      return { x: (top.x + 1) / 2 * size.w, y: (1 - top.y) / 2 * size.h };
    },
  };
}
