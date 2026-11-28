"use client";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl, Environment, Lightformer, PerformanceMonitor, Sky, Stars, useGLTF } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useBooking } from "@/lib/store";
import { CATEGORIES, CATEGORY_COLOR, type VenueConfig } from "@/lib/venue";
import { HELD, MAX_SEATS, SOLD } from "@/lib/booking";
import { formatEventDate, lightingFor } from "@/lib/events";
import { applyWorldDetail, noiseTexture, screenTexture } from "./materials";

type Lighting = "day" | "night";

function useScene(): { config: VenueConfig | null; lighting: Lighting } {
  const config = useBooking((s) => s.venue?.config ?? null);
  const event = useBooking((s) => s.event);
  return { config, lighting: event ? lightingFor(event) : "night" };
}

export default function Stadium3D() {
  const [hq, setHq] = useState(true);
  const pano = useBooking((s) => s.pano);
  const world = useRef<THREE.Group>(null);
  const { config, lighting } = useScene();
  if (!config) return null;
  const day = lighting === "day";
  return (
    <Canvas
      flat
      shadows
      dpr={hq ? [1, 1.75] : 1}
      camera={{ fov: 40, near: 0.3, far: 6000, position: [0, 1500, 260] }}
      gl={{ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: process.env.NODE_ENV !== "production" }}
      onPointerMissed={() => useBooking.getState().setHover(-1, -1, 0, 0)}
    >
      <PerformanceMonitor onDecline={() => setHq(false)} onIncline={() => setHq(true)} flipflops={3} />
      <fogExp2 attach="fog" args={day ? ["#c9d6e3", 0.00042] : ["#0b1322", 0.0011]} />
      <group ref={world}>
        {day ? (
          <Sky distance={4500} sunPosition={config.sunDir} turbidity={4.5} rayleigh={1.4} mieCoefficient={0.004} mieDirectionalG={0.86} />
        ) : (
          <>
            <Sky distance={4500} sunPosition={[-1, -0.035, -0.35]} turbidity={7} rayleigh={2.2} mieCoefficient={0.006} mieDirectionalG={0.82} />
            <Stars radius={1800} depth={400} count={2500} factor={18} saturation={0} fade speed={0.3} />
          </>
        )}
        {day ? <DayLighting config={config} /> : <NightLighting config={config} />}
        <Suspense fallback={null}>
          <StadiumModel config={config} />
          <Seats />
          {config.kind === "cricket" && <Crowd />}
          {config.trees && <ParkTrees url={config.trees} />}
          <SelectedPins />
        </Suspense>
      </group>
      <SeatPanorama world={world} />
      <CameraRig />
      <EffectComposer multisampling={0} enableNormalPass={false}>
        <N8AO halfRes aoRadius={1.8} intensity={pano ? 0 : day ? 3 : 2.4} distanceFalloff={0.5} quality={hq ? "medium" : "performance"} />
        <Bloom mipmapBlur luminanceThreshold={day ? 1.6 : 1.1} luminanceSmoothing={0.2} intensity={day ? 0.35 : 0.85} />
        {/* panoramas are already tone-mapped by Blender (AgX) */}
        <ToneMapping mode={pano ? ToneMappingMode.LINEAR : ToneMappingMode.ACES_FILMIC} />
        <SMAA />
        <Vignette offset={0.32} darkness={day ? 0.32 : 0.5} />
      </EffectComposer>
    </Canvas>
  );
}

function useShadowCamera(ref: React.RefObject<THREE.DirectionalLight | null>, extent: number) {
  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    Object.assign(cam, { left: -extent, right: extent, top: extent, bottom: -extent, near: 10, far: 900 });
    cam.updateProjectionMatrix();
  }, [ref, extent]);
}

/** Golden-hour sun: warm, low, long hard shadows (matches the Cycles day renders). */
function DayLighting({ config }: { config: VenueConfig }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  useShadowCamera(sun, config.shadowExtent);
  const pos = useMemo(() => new THREE.Vector3(...config.sunDir).multiplyScalar(420), [config]);
  return (
    <>
      <hemisphereLight args={["#bcd3f2", "#4d5a30", 0.42]} />
      <directionalLight
        ref={sun}
        castShadow
        position={pos}
        intensity={5.2}
        color="#ffcf96"
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.4}
      />
      <Environment resolution={256} frames={1} environmentIntensity={0.38}>
        <color attach="background" args={["#9fb8d6"]} />
        <Lightformer form="circle" intensity={14} position={pos.clone().normalize().multiplyScalar(300)} scale={60} color="#ffcf94" target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={1.2} position={[0, 300, 0]} scale={500} color="#a9c4ea" target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.8} position={[0, -40, 0]} rotation-x={Math.PI / 2} scale={[600, 600, 1]} color="#6f8a3e" />
      </Environment>
    </>
  );
}

function NightLighting({ config }: { config: VenueConfig }) {
  const key = useRef<THREE.DirectionalLight>(null);
  useShadowCamera(key, config.shadowExtent);
  const heads = useMemo(() => config.floodlights.map((p) => new THREE.Vector3(...p)), [config]);
  const keyIdx = Math.min(2, heads.length - 1);
  return (
    <>
      <hemisphereLight args={["#7d94c4", "#0b0f16", 0.35]} />
      {/* stand fill, standing in for the roof-edge downlights used in the Cycles renders */}
      <ambientLight intensity={0.18} color="#ffe9cf" />
      <directionalLight
        ref={key}
        castShadow
        position={heads[keyIdx].clone().multiplyScalar(1.6)}
        intensity={2.6}
        color="#fff3e0"
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.35}
      />
      {heads
        .filter((_, i) => i !== keyIdx)
        .map((p, i) => (
          <directionalLight key={i} position={p.clone().multiplyScalar(1.6)} intensity={0.55 * (6 / heads.length)} color="#fff1dc" />
        ))}
      <Environment resolution={256} frames={1} environmentIntensity={0.45}>
        <color attach="background" args={["#0b1322"]} />
        {heads.map((p, i) => (
          <Lightformer key={i} form="rect" intensity={6} position={p.clone().multiplyScalar(0.8)} scale={[14, 8, 1]} color="#fff4e0" target={[0, 0, 0]} />
        ))}
        <Lightformer form="ring" intensity={0.6} position={[0, 200, 0]} scale={300} color="#4a6aa8" target={[0, 0, 0]} />
      </Environment>
      {config.kind === "cricket" && heads.map((p, i) => <LightCone key={i} from={p} />)}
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

function StadiumModel({ config }: { config: VenueConfig }) {
  const { scene } = useGLTF(config.model);
  const event = useBooking((s) => s.event);
  const screen = useRef<{ pos: THREE.Vector3; w: number; h: number } | null>(null);

  useMemo(() => {
    const fine = noiseTexture(512, 3);
    const coarse = noiseTexture(256, 11, 4);
    const done = new Set<THREE.Material>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const big = /Tier|Roof|Facade|Concourse|Field|Ground|Plaza|Ring_Road|Pitch|Aisle|Sightscreen|City|Trees|Skybox|Fascia|Big_Screens|Goals|Flood/.test(m.name);
      m.castShadow = big && !/Field|Ground|Plaza|Ring_Road|Pitch|Park|Turf|Glass/.test(m.name);
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (done.has(mat)) continue;
        done.add(mat);
        const n = mat.name.replace(/^MAT_/, "");
        if (n === "Park_Grass") {
          mat.roughness = 0.95;
          mat.envMapIntensity = 0.3;
          applyWorldDetail(mat, { tex: coarse, scale: 0.15, scale2: 0.006, strength: 0.42, roughVar: 0.1, grass: true });
        } else if (n.startsWith("Turf")) {
          mat.roughness = 0.9;
          mat.envMapIntensity = 0.25;
          applyWorldDetail(mat, { tex: fine, scale: 0.9, scale2: 0.035, strength: 0.22, roughVar: 0.1, grass: true });
        } else if (n === "Path") {
          applyWorldDetail(mat, { tex: coarse, scale: 0.5, scale2: 0.02, strength: 0.3, roughVar: 0.15 });
        } else if (n === "Cladding_White") {
          mat.roughness = 0.4;
          applyWorldDetail(mat, { tex: coarse, scale: 0.5, scale2: 0.04, strength: 0.12, triplanar: true });
        } else if (n === "Skybox_Glass") {
          mat.transparent = true;
          mat.opacity = 0.32;
          mat.depthWrite = false;
          mat.roughness = 0.03;
          mat.metalness = 0.2;
          mat.envMapIntensity = 1.6;
        } else if (n.startsWith("Grass")) {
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
  }, [scene, config]);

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

function chairProfile() {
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
  return s;
}

function chairGeometry() {
  const shell = new THREE.ExtrudeGeometry(chairProfile(), { depth: 0.44, bevelEnabled: false, curveSegments: 4 });
  shell.deleteAttribute("uv");
  shell.rotateY(-Math.PI / 2).translate(0.22, 0, 0);
  const post = new THREE.BoxGeometry(0.05, 0.4, 0.05).toNonIndexed().translate(0, 0.2, -0.06);
  post.deleteAttribute("uv");
  return mergeGeometries([shell, post])!;
}

/** Close-up seat: bevelled moulded shell, armrests and a round pedestal (used near the camera). */
function detailChairGeometry() {
  const shell = new THREE.ExtrudeGeometry(chairProfile(), {
    depth: 0.4,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 12,
  });
  shell.deleteAttribute("uv");
  shell.rotateY(-Math.PI / 2).translate(0.2, 0, 0);
  const parts: THREE.BufferGeometry[] = [shell.toNonIndexed()];
  const post = new THREE.CylinderGeometry(0.03, 0.04, 0.4, 12).translate(0, 0.2, -0.06).toNonIndexed();
  const foot = new THREE.CylinderGeometry(0.09, 0.1, 0.02, 16).translate(0, 0.01, -0.06).toNonIndexed();
  parts.push(post, foot);
  for (const x of [-0.245, 0.245]) {
    parts.push(new THREE.BoxGeometry(0.035, 0.035, 0.3).translate(x, 0.6, -0.02).toNonIndexed());
    parts.push(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8).translate(x, 0.5, 0.08).toNonIndexed());
  }
  for (const g of parts) if (g.getAttribute("uv")) g.deleteAttribute("uv");
  const merged = mergeGeometries(parts)!;
  merged.computeVertexNormals();
  return merged;
}

// Physical seat colours (football): red plastic, taken seats in the navy the
// reference uses, hover/stand highlight in orange.
const F_SEAT = new THREE.Color("#c8261c");
const F_TAKEN = new THREE.Color("#243a7a");
const F_HELD = new THREE.Color("#4d63a3");
const F_HOVER = new THREE.Color("#ff8a1f");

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

const DETAIL_RADIUS = 14; // metres around the close-up seat that get the detailed mesh

function Seats() {
  const venue = useBooking((s) => s.venue);
  const statusVersion = useBooking((s) => s.statusVersion);
  const selected = useBooking((s) => s.selected);
  const hoverSeat = useBooking((s) => s.hoverSeat);
  const hoverSection = useBooking((s) => s.hoverSection);
  const filter = useBooking((s) => s.filter);
  const mode = useBooking((s) => s.mode);
  const focusSection = useBooking((s) => s.focusSection);
  const focusStand = useBooking((s) => s.focusStand);
  const closeSeat = useBooking((s) => s.closeSeat);
  const viewSeat = useBooking((s) => s.viewSeat);
  const ref = useRef<THREE.InstancedMesh>(null);
  const detailRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(chairGeometry, []);
  const detailGeometry = useMemo(detailChairGeometry, []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0, envMapIntensity: 0.9 }), []);
  const detailMaterial = useMemo(() => new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 1 }), []);
  const baseMatrices = useRef<Float32Array | null>(null);

  // seats near the close-up / seat-view camera get the detailed mesh
  const anchor = mode === "closeup" ? closeSeat : mode === "seat" ? viewSeat : -1;
  const detail = useMemo(() => {
    if (!venue || anchor < 0) return [] as number[];
    const p = venue.positions;
    const ax = p[anchor * 3];
    const ay = p[anchor * 3 + 1];
    const az = p[anchor * 3 + 2];
    const out: number[] = [];
    const r2 = DETAIL_RADIUS * DETAIL_RADIUS;
    for (let i = 0; i < venue.count; i++) {
      if (venue.sections[venue.sectionOf[i]].kind === "skybox") continue;
      const dx = p[i * 3] - ax;
      const dy = p[i * 3 + 1] - ay;
      const dz = p[i * 3 + 2] - az;
      if (dx * dx + dy * dy + dz * dz < r2) out.push(i);
    }
    return out;
  }, [venue, anchor]);

  // matrices + fast picking (ray vs. seat spheres instead of 50k triangle tests)
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh || !venue) return;
    const o = new THREE.Object3D();
    const p = venue.positions;
    for (let i = 0; i < venue.count; i++) {
      o.position.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      o.rotation.set(0, venue.yaw[i], 0);
      // skybox seats are the leather chairs in the model; keep them pickable but don't draw plastic ones
      o.scale.setScalar(venue.sections[venue.sectionOf[i]].kind === "skybox" ? 0.0001 : 1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    baseMatrices.current = (mesh.instanceMatrix.array as Float32Array).slice();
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

  // swap low-poly seats for detailed ones around the camera
  useLayoutEffect(() => {
    const mesh = ref.current;
    const dm = detailRef.current;
    const base = baseMatrices.current;
    if (!mesh || !base) return;
    const arr = mesh.instanceMatrix.array as Float32Array;
    arr.set(base);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0).elements;
    for (const i of detail) arr.set(zero, i * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (dm) {
      detail.forEach((i, k) => (dm.instanceMatrix.array as Float32Array).set(base.subarray(i * 16, i * 16 + 16), k * 16));
      dm.count = detail.length;
      dm.instanceMatrix.needsUpdate = true;
      dm.computeBoundingSphere();
    }
  }, [detail]);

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
    const physical = v.config.kind === "football";
    const hoverStand = mode === "overview" && hoverSection >= 0 ? v.sections[hoverSection].stand : null;
    const hoverBlock = mode === "stand" ? hoverSection : -1;
    const highlight = physical ? F_HOVER : C_WHITE;
    const c = new THREE.Color();
    for (let i = 0; i < v.count; i++) {
      const si = v.sectionOf[i];
      const sec = v.sections[si];
      const st = statuses[i];
      if (sel[i]) c.copy(C_SELECTED);
      else if (st === SOLD) c.copy(physical ? F_TAKEN : C_SOLD);
      else if (st === HELD) c.copy(physical ? F_HELD : C_HELD);
      else {
        if (physical) c.copy(F_SEAT).multiplyScalar(0.9 + ((i * 2654435761) % 1000) / 5000);
        else c.copy(CAT_COLORS[catIdx[si]]);
        if (filterIdx >= 0 && catIdx[si] !== filterIdx) c.lerp(C_SOLD, physical ? 0.75 : 0.8);
        if (sec.stand === hoverStand || si === hoverBlock) c.lerp(highlight, physical ? 0.85 : 0.55);
        if ((mode === "section" || mode === "closeup") && i === hoverSeat) c.lerp(C_WHITE, physical ? 0.6 : 0.5);
      }
      if (sel[i]) {
        // keep selected seats bright
      } else if (mode === "stand" && sec.stand !== focusStand) c.multiplyScalar(0.55);
      else if ((mode === "section" || mode === "closeup") && si !== focusSection) c.multiplyScalar(physical ? 0.62 : 0.55);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    mesh.instanceColor.needsUpdate = true;
    const dm = detailRef.current;
    if (dm) {
      if (!dm.instanceColor) dm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(v.count * 3), 3);
      const da = dm.instanceColor.array as Float32Array;
      detail.forEach((i, k) => {
        da[k * 3] = arr[i * 3];
        da[k * 3 + 1] = arr[i * 3 + 1];
        da[k * 3 + 2] = arr[i * 3 + 2];
      });
      dm.instanceColor.needsUpdate = true;
    }
  }, [venue, statusVersion, selected, hoverSeat, hoverSection, filter, mode, focusSection, focusStand, detail]);

  if (!venue) return null;

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const i = e.instanceId;
    if (i === undefined) return;
    const s = useBooking.getState();
    if (s.mode === "seat") return;
    const blockLevel = s.mode === "overview" || s.mode === "stand";
    s.setHover(blockLevel ? -1 : i, venue.sectionOf[i], e.nativeEvent.clientX, e.nativeEvent.clientY);
    if (blockLevel) useBooking.setState({ pointer: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } });
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 5 || e.instanceId === undefined) return;
    const i = e.instanceId;
    const s = useBooking.getState();
    const sec = venue.sections[venue.sectionOf[i]];
    if (s.mode === "overview") s.focusStandAt(sec.stand);
    else if (s.mode === "stand") s.focus(sec.index);
    else if (s.mode === "section" || s.mode === "closeup") {
      const had = s.selected.includes(i);
      s.toggleSeat(i);
      // dive down to a seat you just picked, like the reference's seat close-up
      if (!had && useBooking.getState().selected.includes(i)) s.closeup(i);
    }
  };

  return (
    <>
      <instancedMesh
        key={venue.count}
        ref={ref}
        args={[geometry, material, venue.count]}
        receiveShadow
        onPointerMove={onMove}
        onPointerOut={() => useBooking.getState().setHover(-1, -1, 0, 0)}
        onClick={onClick}
      />
      <instancedMesh
        key={`detail-${venue.count}`}
        ref={detailRef}
        args={[detailGeometry, detailMaterial, 4000]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={() => null}
      />
    </>
  );
}

// ---------------------------------------------------------------- park trees

interface TreeFile {
  trees: [number, number, number, number][]; // x, z, height, rotation
}

/** Park trees from Blender's scatter, drawn as two instanced meshes (trunks + canopies). */
function ParkTrees({ url }: { url: string }) {
  const [trees, setTrees] = useState<TreeFile["trees"] | null>(null);
  const trunk = useRef<THREE.InstancedMesh>(null);
  const canopy = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    let alive = true;
    fetch(url)
      .then((r) => r.json() as Promise<TreeFile>)
      .then((f) => alive && setTrees(f.trees))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);

  const geo = useMemo(() => {
    // unit tree, 1 m tall: matches the Blender prototype (scaled by tree height)
    const t = new THREE.CylinderGeometry(0.018, 0.024, 0.42, 6).translate(0, 0.21, 0);
    const blobs = [
      [0, 0.62, 0, 0.3],
      [0.16, 0.5, -0.08, 0.22],
      [-0.14, 0.52, 0.1, 0.22],
      [0.02, 0.78, 0.15, 0.18],
    ].map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
    return { trunk: t, canopy: mergeGeometries(blobs)! };
  }, []);
  const mats = useMemo(
    () => ({
      bark: new THREE.MeshStandardMaterial({ color: "#4a3626", roughness: 0.95 }),
      leaves: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, flatShading: true }),
    }),
    [],
  );

  useLayoutEffect(() => {
    if (!trees || !trunk.current || !canopy.current) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    canopy.current.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 3), 3);
    trees.forEach(([x, z, h, r], i) => {
      o.position.set(x, 0, z);
      o.rotation.set(0, r, 0);
      o.scale.set(h * (0.9 + (i % 7) * 0.03), h, h * (0.9 + (i % 5) * 0.04));
      o.updateMatrix();
      trunk.current!.setMatrixAt(i, o.matrix);
      canopy.current!.setMatrixAt(i, o.matrix);
      // deep summer greens with a little variety, like the reference's groves
      col.setHSL(0.27 + (i % 11) * 0.006, 0.5 + (i % 5) * 0.04, 0.16 + (i % 9) * 0.012);
      canopy.current!.setColorAt(i, col);
    });
    for (const m of [trunk.current, canopy.current]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    canopy.current.instanceColor!.needsUpdate = true;
  }, [trees]);

  if (!trees) return null;
  return (
    <group>
      <instancedMesh ref={trunk} args={[geo.trunk, mats.bark, trees.length]} castShadow receiveShadow raycast={() => null} />
      <instancedMesh ref={canopy} args={[geo.canopy, mats.leaves, trees.length]} castShadow receiveShadow raycast={() => null} />
    </group>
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
    const scale = mode === "overview" ? 6 : mode === "stand" ? 3 : mode === "seat" ? 0 : mode === "closeup" ? 0.5 : 1.6;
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
  const { config, lighting } = useScene();
  const base = config ? config.views[lighting] : null;

  // drei's <Environment> rewrites backgroundRotation on re-render, so re-apply every frame
  useFrame(() => {
    if (panoYaw.current !== null && scene.background) scene.backgroundRotation.set(0, panoYaw.current, 0);
  });

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __three: { scene, camera } });
    if (!base) return;
    setIndex(null);
    // a missing index just means this venue/lighting has no renders yet: stay in 3D
    fetch(`${base}/index.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .then(setIndex)
      .catch(() => setIndex({}));
  }, [base, scene, camera]);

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
      new THREE.TextureLoader().load(`${base}/${block}.jpg?v=${info.v ?? 1}`, (t) => {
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
  }, [mode, viewSeat, venue, index, scene, camera, world, base]);

  return null;
}

// ---------------------------------------------------------------- camera

function CameraRig() {
  const ref = useRef<CameraControlsImpl>(null);
  const venue = useBooking((s) => s.venue);
  const mode = useBooking((s) => s.mode);
  const focusSection = useBooking((s) => s.focusSection);
  const focusStand = useBooking((s) => s.focusStand);
  const closeSeat = useBooking((s) => s.closeSeat);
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
      c.minPolarAngle = 0.02;
      c.maxPolarAngle = Math.PI * 0.47;
    };

    if (mode === "overview") {
      // straight down over the park, like the reference's opening shot
      free();
      c.smoothTime = 1.1;
      c.setLookAt(...venue.config.aerial, true).then(() => (c.smoothTime = 0.7));
    } else if (mode === "stand" && focusStand) {
      // high over the pitch, looking across at the whole stand
      free();
      const secs = venue.sections.filter((s) => s.stand === focusStand && s.kind === "block");
      let x = 0, y = 0, z = 0, fx = 0, fz = 0, n = 0;
      for (const s of secs) {
        x += s.center[0] * s.count;
        y += s.center[1] * s.count;
        z += s.center[2] * s.count;
        fx += s.facing[0] * s.count;
        fz += s.facing[1] * s.count;
        n += s.count;
      }
      x /= n;
      y /= n;
      z /= n;
      const fl = Math.hypot(fx, fz) || 1;
      c.setLookAt(x + (fx / fl) * 85, y + 62, z + (fz / fl) * 85, x, y, z, true);
    } else if (mode === "closeup" && closeSeat >= 0) {
      // drop down in front of the seat: you see it and its neighbours up close
      free();
      const p = venue.positions;
      const sx = p[closeSeat * 3];
      const sy = p[closeSeat * 3 + 1];
      const sz = p[closeSeat * 3 + 2];
      const fx = Math.sin(venue.yaw[closeSeat]);
      const fz = Math.cos(venue.yaw[closeSeat]);
      c.smoothTime = 0.9;
      c.setLookAt(sx + fx * 3.4, sy + 2.9, sz + fz * 3.4, sx, sy + 0.45, sz, true).then(() => (c.smoothTime = 0.7));
    } else if (mode === "section" && focusSection >= 0) {
      free();
      // stand in front of the block, square-on to the way its seats face
      const sec = venue.sections[focusSection];
      const [x, y, z] = sec.center;
      const [fx, fz] = sec.facing;
      const dist = sec.kind === "skybox" ? 26 : 58;
      c.setLookAt(x + fx * dist, y + (sec.kind === "skybox" ? 6 : 18), z + fz * dist, x, y - 2, z, true);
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
  }, [venue, mode, focusSection, focusStand, closeSeat, viewSeat, invalidate]);

  return <CameraControls ref={ref} makeDefault smoothTime={0.7} draggingSmoothTime={0.12} />;
}
