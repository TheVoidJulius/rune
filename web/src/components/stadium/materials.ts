// Surface detail for the Blender model, generated in the browser.
// The .glb meshes have no UVs, so detail is projected in world space
// (planar for ground, triplanar for walls/steps) via onBeforeCompile.
import * as THREE from "three";

/** Tileable fractal value noise, greyscale in the red channel. */
export function noiseTexture(size = 512, seed = 1, octaves = 6): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const acc = new Float32Array(size * size);
  let rnd = seed * 9301 + 49297;
  const random = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = 4 << o;
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random();
    const step = size / cells;
    for (let y = 0; y < size; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy) % cells;
      const y1 = (y0 + 1) % cells;
      let fy = gy - Math.floor(gy);
      fy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx) % cells;
        const x1 = (x0 + 1) % cells;
        let fx = gx - Math.floor(gx);
        fx = fx * fx * (3 - 2 * fx);
        const a = lattice[y0 * cells + x0] + (lattice[y0 * cells + x1] - lattice[y0 * cells + x0]) * fx;
        const b = lattice[y1 * cells + x0] + (lattice[y1 * cells + x1] - lattice[y1 * cells + x0]) * fx;
        acc[y * size + x] += (a + (b - a) * fy) * amp;
      }
    }
    total += amp;
    amp *= 0.55;
  }
  for (let i = 0; i < acc.length; i++) {
    const v = Math.round((acc[i] / total) * 255);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface DetailOptions {
  tex: THREE.Texture;
  scale: number; // fine detail frequency (1/metres)
  scale2: number; // large blotches frequency
  strength: number; // 0..1 how much the colour varies
  roughVar?: number;
  triplanar?: boolean;
  /** grass: extra blade-level speckle and colour drift toward yellow-brown in patches */
  grass?: boolean;
}

export function applyWorldDetail(mat: THREE.MeshStandardMaterial, o: DetailOptions) {
  const key = `wd-${o.triplanar ? "tri" : "plan"}-${o.grass ? "g" : ""}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: o.tex };
    shader.uniforms.uScale = { value: o.scale };
    shader.uniforms.uScale2 = { value: o.scale2 };
    shader.uniforms.uStrength = { value: o.strength };
    shader.uniforms.uRoughVar = { value: o.roughVar ?? 0.25 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);",
      );
    const sample = o.triplanar
      ? `float detailAt(float s) {
          vec3 w = pow(abs(normalize(vWNrm)), vec3(4.0)); w /= (w.x + w.y + w.z);
          return texture2D(uDetail, vWPos.yz * s).r * w.x + texture2D(uDetail, vWPos.xz * s).r * w.y + texture2D(uDetail, vWPos.xy * s).r * w.z;
        }`
      : `float detailAt(float s) { return texture2D(uDetail, vWPos.xz * s).r; }`;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm;
        uniform sampler2D uDetail; uniform float uScale; uniform float uScale2; uniform float uStrength; uniform float uRoughVar;
        ${sample}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float dFine = detailAt(uScale);
        float dBig = detailAt(uScale2);
        float dMix = dFine * 0.55 + dBig * 0.45;
        diffuseColor.rgb *= mix(1.0 - uStrength, 1.0 + uStrength * 0.5, dMix);
        ${
          o.grass
            ? `float speck = detailAt(uScale * 7.3);
               diffuseColor.rgb *= mix(0.82, 1.12, speck);
               float wear = smoothstep(0.62, 0.8, dBig);
               diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.05, 0.62), wear * 0.55);`
            : ""
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(1.0 - uRoughVar, 1.0 + uRoughVar, dMix), 0.04, 1.0);",
      );
  };
  mat.needsUpdate = true;
}

/** Big-screen artwork for the current event. */
export function screenTexture(title: string, line2: string, colors: [string, string]) {
  const c = document.createElement("canvas");
  c.width = 1536;
  c.height = 586;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, c.width, c.height);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "rgba(0,0,0,0.25)";
  for (let y = 0; y < c.height; y += 4) g.fillRect(0, y, c.width, 1); // LED scanlines
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = "700 96px system-ui, sans-serif";
  g.fillText(title.toUpperCase(), c.width / 2, c.height / 2 - 10, c.width - 120);
  g.font = "500 52px system-ui, sans-serif";
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.fillText(line2, c.width / 2, c.height / 2 + 80, c.width - 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
