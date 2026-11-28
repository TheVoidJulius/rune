"use client";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl, Environment, Lightformer, PerformanceMonitor, Sky, Stars, useGLTF } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useBooking } from "@/lib/store";
import { CATEGORIES, CATEGORY_COLOR } from "@/lib/venue";
import { HELD, MAX_SEATS, SOLD } from "@/lib/booking";
import { formatEventDate } from "@/lib/events";
import { applyWorldDetail, noiseTexture, screenTexture } from "./materials";

const MODEL_URL = "/models/stadium.glb";
useGLTF.preload(MODEL_URL);

// floodlight towers, mirrored from blender/build_stadium.py (ell(50, t), head at 58 m)
const TOWERS = [35, 90, 145, 215, 270, 325].map((deg) => {
  const t = (deg * Math.PI) / 180;
  return new THREE.Vector3(124 * Math.cos(t), 58, -116 * Math.sin(t));
});

export default function Stadium3D() {
  const [hq, setHq] = useState(true);
  const pano = useBooking((s) => s.pano);
  const world = useRef<THREE.Group>(null);
  return (
    <Canvas
      flat
      shadows
      dpr={hq ? [1, 1.75] : 1}
      camera={{ fov: 40, near: 0.3, far: 6000, position: [-380, 45, 430] }}
      gl={{ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: process.env.NODE_ENV !== "production" }}
      onPointerMissed={() => useBooking.getState().setHover(-1, -1, 0, 0)}
    >
      <PerformanceMonitor onDecline={() => setHq(false)} onIncline={() => setHq(true)} flipflops={3} />
      <fogExp2 attach="fog" args={["#0b1322", 0.0011]} />
      <group ref={world}>
        <Sky distance={4500} sunPosition={[-1, -0.035, -0.35]} turbidity={7} rayleigh={2.2} mieCoefficient={0.006} mieDirectionalG={0.82} />
        <Stars radius={1800} depth={400} count={2500} factor={18} saturation={0} fade speed={0.3} />
        <Lighting />
        <Suspense fallback={null}>
          <StadiumModel />
          <Seats />
          <Crowd />
          <SelectedPins />
        </Suspense>
      </group>
      <SeatPanorama world={world} />
      <CameraRig />
      <EffectComposer multisampling={0} enableNormalPass={false}>
        <N8AO halfRes aoRadius={1.8} intensity={pano ? 0 : 2.4} distanceFalloff={0.5} quality={hq ? "medium" : "performance"} />
        <Bloom mipmapBlur luminanceThreshold={1.1} luminanceSmoothing={0.2} intensity={0.85} />
        {/* panoramas are already tone-mapped by Blender (AgX) */}
        <ToneMapping mode={pano ? ToneMappingMode.LINEAR : ToneMappingMode.ACES_FILMIC} />
        <SMAA />
        <Vignette offset={0.32} darkness={0.5} />
      </EffectComposer>
    </Canvas>
  );
}

function Lighting() {
  const key = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = key.current;
    if (!l) return;
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    Object.assign(cam, { left: -150, right: 150, top: 150, bottom: -150, near: 10, far: 420 });
    cam.updateProjectionMatrix();
  }, []);
  return (
    <>
      <hemisphereLight args={["#7d94c4", "#0b0f16", 0.35]} />
      {/* stand fill, standing in for the roof-edge downlights used in the Cycles renders */}
      <ambientLight intensity={0.18} color="#ffe9cf" />
      <directionalLight
        ref={key}
        castShadow
        position={TOWERS[2].clone().multiplyScalar(1.6)}
        intensity={2.6}
        color="#fff3e0"
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.35}
      />
      {TOWERS.filter((_, i) => i !== 2).map((p, i) => (
        <directionalLight key={i} position={p.clone().multiplyScalar(1.6)} intensity={0.55} color="#fff1dc" />
      ))}
      <Environment resolution={256} frames={1} environmentIntensity={0.45}>
        <color attach="background" args={["#0b1322"]} />
        {TOWERS.map((p, i) => (
          <Lightformer key={i} form="rect" intensity={6} position={p.clone().multiplyScalar(0.8)} scale={[14, 8, 1]} color="#fff4e0" target={[0, 0, 0]} />
        ))}
        <Lightformer form="ring" intensity={0.6} position={[0, 200, 0]} scale={300} color="#4a6aa8" target={[0, 0, 0]} />
      </Environment>
      {TOWERS.map((p, i) => (
        <LightCone key={i} from={p} />
      ))}
    </>
  );
}

// faint beam of light from each floodlight head (haze)
function LightCone({ from }: { from: THREE.Vector3 }) {
  const { geometry, quaternion, position } = useMemo(() => {
    const target = new THREE.Vector3(from.x * 0.1, 0, from.z * 0.1);
    const dir = target.clone().sub(from);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(4, 60, len, 32, 1, true).translate(0, -len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    return { geometry: g, quaternion: q, position: from };
  }, [from]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color("#ffe9c4") } },
        vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
          void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vV;
          void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); gl_FragColor = vec4(uColor, pow(vY, 2.2) * edge * 0.045); }`,
      }),
    [],
  );
  return <mesh geometry={geometry} material={material} quaternion={quaternion} position={position} raycast={() => null} renderOrder={5} />;
}

function StadiumModel() {
  const { scene } = useGLTF(MODEL_URL);
  const event = useBooking((s) => s.event);
  const screen = useRef<{ pos: THREE.Vector3; w: number; h: number } | null>(null);

  useMemo(() => {
    const fine = noiseTexture(512, 3);
    const coarse = noiseTexture(256, 11, 4);
    const done = new Set<THREE.Material>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const big = /Tier|Roof|Facade|Concourse|Field|Ground|Plaza|Ring_Road|Pitch|Aisle|Sightscreen|City|Trees/.test(m.name);
      m.castShadow = big && !/Field|Ground|Plaza|Ring_Road|Pitch/.test(m.name);
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (done.has(mat)) continue;
        done.add(mat);
        const n = mat.name;
        if (n.startsWith("Grass")) {
          mat.color.multiplyScalar(0.78);
          mat.roughness = 0.92;
          mat.envMapIntensity = 0.25;
          applyWorldDetail(mat, { tex: fine, scale: 0.9, scale2: 0.035, strength: 0.28, roughVar: 0.1, grass: true });
        } else if (n === "Pitch") {
          applyWorldDetail(mat, { tex: fine, scale: 1.6, scale2: 0.25, strength: 0.45, roughVar: 0.15 });
        } else if (n.startsWith("Concrete") || n === "Aisle_Steps") {
          mat.roughness = 0.9;
          applyWorldDetail(mat, { tex: coarse, scale: 0.6, scale2: 0.05, strength: 0.38, roughVar: 0.2, triplanar: true });
        } else if (n === "Plaza" || n === "Road" || n === "Ground_Grass") {
          applyWorldDetail(mat, { tex: coarse, scale: 0.3, scale2: 0.012, strength: 0.45, roughVar: 0.2 });
        } else if (n === "Roof_Membrane") {
          mat.transparent = true;
          mat.opacity = 0.85;
          mat.depthWrite = false;
          mat.roughness = 0.5;
        } else if (n === "Facade") {
          applyWorldDetail(mat, { tex: coarse, scale: 0.4, scale2: 0.03, strength: 0.25, triplanar: true });
        } else if (n === "Steel") {
          mat.roughness = 0.4;
          mat.envMapIntensity = 0.8;
        } else if (n === "Tree_Leaves") {
          applyWorldDetail(mat, { tex: fine, scale: 0.8, scale2: 0.1, strength: 0.4, triplanar: true });
        }
      }
      if (m.name === "BigScreen") {
        const box = new THREE.Box3().setFromObject(m);
        screen.current = {
          pos: new THREE.Vector3(box.max.x + 0.05, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2),
          w: box.max.z - box.min.z,
          h: box.max.y - box.min.y,
        };
      }
    });
  }, [scene]);

  const screenMat = useMemo(() => {
    if (!event) return null;
    const d = formatEventDate(event.date);
    const map = screenTexture(event.title, `${d.weekday} ${d.day} ${d.month} · ${d.time} · ${event.venue}`, event.gradient);
    return new THREE.MeshBasicMaterial({ map, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  }, [event]);

  return (
    <>
      <primitive object={scene} />
      {screen.current && screenMat && (
        <mesh position={screen.current.pos} rotation-y={Math.PI / 2} material={screenMat} raycast={() => null}>
          <planeGeometry args={[screen.current.w, screen.current.h]} />
        </mesh>
      )}
    </>
  );
}

// ---------------------------------------------------------------- seats

function chairGeometry() {
  // side profile of a moulded stadium seat: forward = +x, up = +y (before rotation)
  const s = new THREE.Shape();
  s.moveTo(0.2, 0.395);
  s.lineTo(0.205, 0.44);
  s.quadraticCurveTo(0.02, 0.465, -0.14, 0.45);
  s.quadraticCurveTo(-0.21, 0.47, -0.23, 0.6);
  s.lineTo(-0.25, 0.84);
  s.lineTo(-0.215, 0.85);
  s.lineTo(-0.195, 0.61);
  s.quadraticCurveTo(-0.18, 0.5, -0.12, 0.415);
  s.quadraticCurveTo(0.02, 0.425, 0.2, 0.395);
  const shell = new THREE.ExtrudeGeometry(s, { depth: 0.44, bevelEnabled: false, curveSegments: 4 });
  shell.deleteAttribute("uv");
  shell.rotateY(-Math.PI / 2).translate(0.22, 0, 0);
  const post = new THREE.BoxGeometry(0.05, 0.4, 0.05).toNonIndexed().translate(0, 0.2, -0.06);
  post.deleteAttribute("uv");
  return mergeGeometries([shell, post])!;
}

const C_SOLD = new THREE.Color("#1c2029");
const C_HELD = new THREE.Color("#4a4650");
// your seats glow floodlight white: no price category uses it
const C_SELECTED = new THREE.Color(1.6, 1.6, 1.7);
const C_WHITE = new THREE.Color("#ffffff");
// moulded-plastic versions of the UI category colours: a little deeper and less saturated
const CAT_COLORS = CATEGORIES.map((c) => {
  const col = new THREE.Color(CATEGORY_COLOR[c]);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  return col.setHSL(hsl.h, hsl.s * 0.78, hsl.l * 0.82);
});

function Seats() {
  const venue = useBooking((s) => s.venue);
  const statusVersion = useBooking((s) => s.statusVersion);
  const selected = useBooking((s) => s.selected);
  const hoverSeat = useBooking((s) => s.hoverSeat);
  const hoverSection = useBooking((s) => s.hoverSection);
  const filter = useBooking((s) => s.filter);
  const mode = useBooking((s) => s.mode);
  const focusSection = useBooking((s) => s.focusSection);
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(chairGeometry, []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0, envMapIntensity: 0.9 }), []);

  // matrices + fast picking (ray vs. seat spheres instead of 40k triangle tests)
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh || !venue) return;
    const o = new THREE.Object3D();
    const p = venue.positions;
    for (let i = 0; i < venue.count; i++) {
      o.position.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      o.rotation.set(0, venue.yaw[i], 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(venue.count * 3), 3);
    mesh.computeBoundingSphere();

    const r2 = 0.34 * 0.34;
    mesh.raycast = (raycaster, hits) => {
      const { origin: or, direction: d } = raycaster.ray;
      let best = -1;
      let bestT = Infinity;
      for (let i = 0; i < venue.count; i++) {
        const ox = p[i * 3] - or.x;
        const oy = p[i * 3 + 1] + 0.5 - or.y;
        const oz = p[i * 3 + 2] - or.z;
        const t = ox * d.x + oy * d.y + oz * d.z;
        if (t < 0 || t >= bestT) continue;
        if (ox * ox + oy * oy + oz * oz - t * t < r2) {
          best = i;
          bestT = t;
        }
      }
      if (best >= 0) {
        hits.push({ distance: bestT, point: raycaster.ray.at(bestT, new THREE.Vector3()), object: mesh, instanceId: best });
      }
    };
  }, [venue]);

  useEffect(() => {
    const mesh = ref.current;
    const v = venue;
    if (!mesh || !v || !mesh.instanceColor) return;
    const { statuses } = useBooking.getState();
    const arr = mesh.instanceColor.array as Float32Array;
    const sel = new Uint8Array(v.count);
    for (const i of selected) sel[i] = 1;
    const filterIdx = filter ? CATEGORIES.indexOf(filter) : -1;
    const catIdx = v.sections.map((s) => CATEGORIES.indexOf(s.category));
    const c = new THREE.Color();
    for (let i = 0; i < v.count; i++) {
      const si = v.sectionOf[i];
      const st = statuses[i];
      if (sel[i]) c.copy(C_SELECTED);
      else if (st === SOLD) c.copy(C_SOLD);
      else if (st === HELD) c.copy(C_HELD);
      else {
        c.copy(CAT_COLORS[catIdx[si]]);
        if (filterIdx >= 0 && catIdx[si] !== filterIdx) c.lerp(C_SOLD, 0.8);
        if (mode === "overview" && si === hoverSection) c.lerp(C_WHITE, 0.55);
        if (mode !== "overview" && i === hoverSeat) c.lerp(C_WHITE, 0.5);
      }
      if (mode === "section" && si !== focusSection && !sel[i]) c.multiplyScalar(0.55);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    mesh.instanceColor.needsUpdate = true;
  }, [venue, statusVersion, selected, hoverSeat, hoverSection, filter, mode, focusSection]);

  if (!venue) return null;

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const i = e.instanceId;
    if (i === undefined) return;
    const s = useBooking.getState();
    if (s.mode === "seat") return;
    s.setHover(s.mode === "overview" ? -1 : i, venue.sectionOf[i], e.nativeEvent.clientX, e.nativeEvent.clientY);
    if (s.mode === "overview") useBooking.setState({ pointer: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } });
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 5 || e.instanceId === undefined) return;
    const s = useBooking.getState();
    if (s.mode === "overview") s.focus(venue.sectionOf[e.instanceId]);
    else if (s.mode === "section") s.toggleSeat(e.instanceId);
  };

  return (
    <instancedMesh
      key={venue.count}
      ref={ref}
      args={[geometry, material, venue.count]}
      receiveShadow
      onPointerMove={onMove}
      onPointerOut={() => useBooking.getState().setHover(-1, -1, 0, 0)}
      onClick={onClick}
    />
  );
}

// ---------------------------------------------------------------- crowd on sold seats

const SHIRTS = ["#1d2b53", "#7a1f2b", "#e8e6e1", "#2f3542", "#0f4c5c", "#c2410c", "#1e40af", "#3f3f46", "#14532d", "#f2c94c", "#5b2a86", "#111827"].map((c) => new THREE.Color(c));
const PANTS = ["#1f2937", "#111827", "#3b3f4a", "#2b3a55", "#4b3b2a"].map((c) => new THREE.Color(c));
const SKIN = ["#8d5524", "#c68642", "#e0ac69", "#f1c27d", "#ffdbac", "#5c3a21"].map((c) => new THREE.Color(c));

function hash(i: number, k: number) {
  let h = Math.imul(i ^ 0x27d4eb2d, 0x165667b1) + k * 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function Crowd() {
  const venue = useBooking((s) => s.venue);
  const statusVersion = useBooking((s) => s.statusVersion);
  const torso = useRef<THREE.InstancedMesh>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);

  const geo = useMemo(() => {
    const t = new THREE.CapsuleGeometry(0.155, 0.3, 3, 8).scale(1, 1, 0.72).rotateX(-0.12).translate(0, 0.74, -0.06);
    const arms = new THREE.CapsuleGeometry(0.05, 0.3, 2, 6).rotateX(0.9).translate(0.2, 0.68, 0.04);
    const arms2 = arms.clone().translate(-0.4, 0, 0);
    const torsoGeo = mergeGeometries([t.toNonIndexed(), arms.toNonIndexed(), arms2.toNonIndexed()])!;
    const thigh = new THREE.BoxGeometry(0.14, 0.12, 0.42).translate(0.09, 0.5, 0.12);
    const shin = new THREE.BoxGeometry(0.12, 0.42, 0.12).translate(0.09, 0.24, 0.32);
    const legGeo = mergeGeometries([thigh, shin, thigh.clone().translate(-0.18, 0, 0), shin.clone().translate(-0.18, 0, 0)])!;
    const head = new THREE.SphereGeometry(0.1, 10, 8).scale(0.92, 1.08, 1).translate(0, 1.12, -0.03);
    return { torsoGeo, legGeo, head };
  }, []);
  const mats = useMemo(
    () => ({
      cloth: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      skin: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    }),
    [],
  );

  // per-seat pose and colours, fixed so a fan keeps their look between updates
  const fans = useMemo(() => {
    if (!venue) return null;
    const n = venue.count;
    const m = new Float32Array(n * 16);
    const cols = new Float32Array(n * 9);
    const o = new THREE.Object3D();
    const p = venue.positions;
    for (let i = 0; i < n; i++) {
      const sc = 0.9 + hash(i, 1) * 0.18;
      o.position.set(p[i * 3] + (hash(i, 2) - 0.5) * 0.06, p[i * 3 + 1], p[i * 3 + 2]);
      o.rotation.set((hash(i, 3) - 0.5) * 0.12, venue.yaw[i] + (hash(i, 4) - 0.5) * 0.5, (hash(i, 5) - 0.5) * 0.1);
      o.scale.setScalar(sc);
      o.updateMatrix();
      o.matrix.toArray(m, i * 16);
      SHIRTS[Math.floor(hash(i, 6) * SHIRTS.length)].toArray(cols, i * 9);
      PANTS[Math.floor(hash(i, 7) * PANTS.length)].toArray(cols, i * 9 + 3);
      SKIN[Math.floor(hash(i, 8) * SKIN.length)].toArray(cols, i * 9 + 6);
    }
    return { m, cols };
  }, [venue]);

  useLayoutEffect(() => {
    if (!venue || !fans) return;
    const meshes = [torso.current, legs.current, heads.current];
    if (meshes.some((x) => !x)) return;
    const { statuses } = useBooking.getState();
    for (const mesh of meshes) {
      if (!mesh!.instanceColor) mesh!.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(venue.count * 3), 3);
    }
    let k = 0;
    for (let i = 0; i < venue.count; i++) {
      if (statuses[i] !== SOLD) continue;
      meshes.forEach((mesh, j) => {
        (mesh!.instanceMatrix.array as Float32Array).set(fans.m.subarray(i * 16, i * 16 + 16), k * 16);
        (mesh!.instanceColor!.array as Float32Array).set(fans.cols.subarray(i * 9 + j * 3, i * 9 + j * 3 + 3), k * 3);
      });
      k++;
    }
    for (const mesh of meshes) {
      mesh!.count = k;
      mesh!.instanceMatrix.needsUpdate = true;
      mesh!.instanceColor!.needsUpdate = true;
      mesh!.computeBoundingSphere();
    }
  }, [venue, fans, statusVersion]);

  if (!venue) return null;
  return (
    <group>
      <instancedMesh ref={torso} args={[geo.torsoGeo, mats.cloth, venue.count]} receiveShadow raycast={() => null} />
      <instancedMesh ref={legs} args={[geo.legGeo, mats.cloth, venue.count]} receiveShadow raycast={() => null} />
      <instancedMesh ref={heads} args={[geo.head, mats.skin, venue.count]} receiveShadow raycast={() => null} />
    </group>
  );
}

function SelectedPins() {
  const venue = useBooking((s) => s.venue);
  const selected = useBooking((s) => s.selected);
  const mode = useBooking((s) => s.mode);
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.ConeGeometry(0.28, 0.6, 16).rotateX(Math.PI), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.55, 0.25), toneMapped: false }), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh || !venue) return;
    const p = venue.positions;
    const scale = mode === "overview" ? 5 : mode === "seat" ? 0.6 : 1.6;
    selected.forEach((i, k) => {
      const bob = Math.sin(clock.elapsedTime * 3 + k) * 0.15 * scale;
      dummy.position.set(p[i * 3], p[i * 3 + 1] + 1.6 * scale + bob, p[i * 3 + 2]);
      dummy.scale.setScalar(scale);
      dummy.rotation.y = clock.elapsedTime * 1.5;
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);
    });
    mesh.count = selected.length;
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (!venue) return null;
  return <instancedMesh ref={ref} args={[geometry, material, MAX_SEATS]} frustumCulled={false} raycast={() => null} />;
}

// ---------------------------------------------------------------- photoreal seat view

// Blender's equirect centre column vs three's (+X at u = 0.5): measured offset
const PANO_YAW_OFFSET = -Math.PI;

interface PanoInfo {
  row: string;
  seat: number;
  heading: [number, number, number];
  v?: number;
}

/** Swaps the real-time scene for a Cycles-rendered 360° panorama of the seat's block. */
function SeatPanorama({ world }: { world: React.RefObject<THREE.Group | null> }) {
  const venue = useBooking((s) => s.venue);
  const mode = useBooking((s) => s.mode);
  const viewSeat = useBooking((s) => s.viewSeat);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const [index, setIndex] = useState<Record<string, PanoInfo> | null>(null);
  const panoYaw = useRef<number | null>(null);

  // drei's <Environment> rewrites backgroundRotation on re-render, so re-apply every frame
  useFrame(() => {
    if (panoYaw.current !== null && scene.background) scene.backgroundRotation.set(0, panoYaw.current, 0);
  });

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __three: { scene, camera } });
    fetch("/views/index.json")
      .then((r) => (r.ok ? r.json() : {}))
      .then(setIndex)
      .catch(() => setIndex({}));
  }, []);

  useEffect(() => {
    const { setPano } = useBooking.getState();
    const restore = () => {
      panoYaw.current = null;
      scene.background = null;
      scene.backgroundRotation.set(0, 0, 0);
      if (world.current) world.current.visible = true;
      camera.fov = 40;
      camera.updateProjectionMatrix();
      setPano(null);
    };
    if (mode !== "seat" || viewSeat < 0 || !venue || !index) {
      restore();
      return;
    }
    const block = venue.sections[venue.sectionOf[viewSeat]].id;
    const info = index[block];
    if (!info) {
      restore();
      return;
    }
    let cancelled = false;
    let tex: THREE.Texture | null = null;
    // let the camera fly to the seat first, then cut to the photoreal view
    const timer = setTimeout(() => {
      new THREE.TextureLoader().load(`/views/${block}.jpg?v=${info.v ?? 1}`, (t) => {
        if (cancelled) return t.dispose();
        tex = t;
        t.mapping = THREE.EquirectangularReflectionMapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        scene.background = t;
        // the panorama's centre column looks along `heading`; three samples +X at u = 0.5
        const [hx, , hz] = info.heading;
        panoYaw.current = Math.atan2(hz, hx) + PANO_YAW_OFFSET;
        if (world.current) world.current.visible = false;
        camera.fov = 72;
        camera.updateProjectionMatrix();
        setPano({ block, row: info.row, seat: info.seat });
      });
    }, 1100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      restore();
      tex?.dispose();
    };
  }, [mode, viewSeat, venue, index, scene, camera, world]);

  return null;
}

// ---------------------------------------------------------------- camera

const OVERVIEW: [number, number, number, number, number, number] = [150, 120, 200, 0, 0, 0];

function CameraRig() {
  const ref = useRef<CameraControlsImpl>(null);
  const venue = useBooking((s) => s.venue);
  const mode = useBooking((s) => s.mode);
  const focusSection = useBooking((s) => s.focusSection);
  const viewSeat = useBooking((s) => s.viewSeat);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const c = ref.current;
    if (!c || !venue) return;
    const A = CameraControlsImpl.ACTION;
    const free = () => {
      c.mouseButtons.wheel = A.DOLLY;
      c.mouseButtons.right = A.TRUCK;
      c.touches.two = A.TOUCH_DOLLY_TRUCK;
      c.minDistance = 8;
      c.maxDistance = 520;
      c.minPolarAngle = 0.1;
      c.maxPolarAngle = Math.PI * 0.47;
    };

    if (mode === "overview") {
      free();
      c.smoothTime = 1.1;
      c.setLookAt(...OVERVIEW, true).then(() => (c.smoothTime = 0.7));
    } else if (mode === "section" && focusSection >= 0) {
      free();
      const [x, y, z] = venue.sections[focusSection].center;
      const len = Math.hypot(x, z);
      const dx = x / len;
      const dz = z / len;
      c.setLookAt(x - dx * 58, y + 18, z - dz * 58, x, y - 2, z, true);
    } else if (mode === "seat" && viewSeat >= 0) {
      const p = venue.positions;
      const ex = p[viewSeat * 3];
      const ey = p[viewSeat * 3 + 1] + 1.15;
      const ez = p[viewSeat * 3 + 2];
      const dir = new THREE.Vector3(-ex, -ey * 0.6, -ez).normalize();
      c.mouseButtons.wheel = A.NONE;
      c.mouseButtons.right = A.NONE;
      c.touches.two = A.NONE;
      c.minDistance = 0.01;
      c.minPolarAngle = 0.2;
      c.maxPolarAngle = Math.PI - 0.2;
      // lock the eye to the seat once the fly-in has finished, so dragging only looks around
      c.setLookAt(ex, ey, ez, ex + dir.x * 0.5, ey + dir.y * 0.5, ez + dir.z * 0.5, true).then(() => {
        if (useBooking.getState().viewSeat === viewSeat) c.maxDistance = 1;
      });
    }
    invalidate();
  }, [venue, mode, focusSection, viewSeat, invalidate]);

  return <CameraControls ref={ref} makeDefault smoothTime={0.7} draggingSmoothTime={0.12} />;
}
