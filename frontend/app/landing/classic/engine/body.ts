// The x-ray body (plan 4 and Landing v2): the app's own model, drawn as an edge-lit neon wireframe with a pastel pink rim, steered by the scroll.
// A simplified, quantised copy of body.glb (public/models/body-scan.glb, 1.9 MB, about 1.3 MB gzipped; body.glb stays the source and the body
// map's model) is loaded as plain glTF: a meshopt or Draco decoder is WebAssembly, which the page's closed Content-Security-Policy does not
// allow. The male groin patch is left out of the skin by the same rule the body map uses.
import * as THREE from "three";
import { ADD_LIGHT, blendFor } from "../../../../components/scan/world/blend";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { protrudes } from "../../../../components/anatomy/groin";
import { PINK_ORGANS } from "../data";

const MODEL_URL = "/models/body-scan.glb";
const ORGANS = ["brain", "thyroid", "heart", "lungs", "liver", "stomach", "pancreas", "intestines", "kidneys", "bladder", "uterus", "ovaries"] as const;

const VERTEX =
  "varying vec3 vN;varying vec3 vV;varying float vY;void main(){vec4 w=modelMatrix*vec4(position,1.);vY=w.y;vec4 mv=viewMatrix*w;vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}";
const FRAGMENT = `uniform vec3 uColor;uniform vec3 uPink;uniform float uBase;uniform float uScan;uniform float uGlow;uniform float uDay;uniform float uAlpha;uniform vec2 uLens;uniform float uLensR;uniform float uKind;varying vec3 vN;varying vec3 vV;varying float vY;
void main(){float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.);float band=exp(-pow((vY-uScan)*7.,2.));
float d=distance(gl_FragCoord.xy,uLens);float inL=uLensR>1.?1.-smoothstep(uLensR*.82,uLensR,d):0.;
float lm=uKind<.5?(1.-.92*inL):(1.+2.6*inL);
float a=(uBase*f+band*(1.15*f+.13)+uGlow*(.45*f+.07))*lm;
a*=.9+.1*sin(gl_FragCoord.y*1.3);
vec3 c=mix(uColor,uPink,smoothstep(.6,1.,f)*.4*(1.-uDay));c*=1.+band*.9+uGlow;
if(uDay>.5){gl_FragColor=vec4(uColor,min(a*1.5,.9)*uAlpha);}else{gl_FragColor=vec4(c,a*uAlpha);}}`;

type Kind = 0 | 1 | 2;
function material(color: string, base: number, kind: Kind): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    ...ADD_LIGHT,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uPink: { value: new THREE.Color("#FFC4E1") },
      uBase: { value: base },
      uScan: { value: -9 },
      uGlow: { value: 0 },
      uDay: { value: 0 },
      uAlpha: { value: 1 },
      uLens: { value: new THREE.Vector2(-999, -999) },
      uLensR: { value: 0 },
      uKind: { value: kind },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
}

/** Drop every skin triangle that uses a vertex of the male groin patch (the same rule as components/anatomy/groin.ts). */
function dropGroin(skin: THREE.Mesh) {
  const g = skin.geometry;
  const pos = g.getAttribute("position");
  const pt = new THREE.Vector3();
  const out = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    pt.fromBufferAttribute(pos, i).applyMatrix4(skin.matrixWorld);
    out[i] = protrudes(pt.x, pt.y, pt.z) ? 1 : 0;
  }
  const idx = g.getIndex();
  const n = idx ? idx.count : pos.count;
  const kept: number[] = [];
  for (let t = 0; t + 2 < n; t += 3) {
    const a = idx ? idx.getX(t) : t;
    const b = idx ? idx.getX(t + 1) : t + 1;
    const c = idx ? idx.getX(t + 2) : t + 2;
    if (!out[a] && !out[b] && !out[c]) kept.push(a, b, c);
  }
  g.setIndex(kept);
}

export type Body = {
  group: THREE.Group;
  materials: THREE.ShaderMaterial[];
  organs: THREE.Mesh[];
  /** organ centre in the world, with the body at its resting pose */
  centre: Map<string, THREE.Vector3>;
  mesh: Map<string, THREE.Mesh>;
  setDay: (day: boolean) => void;
  dispose: () => void;
};

/** Fetch and build the body. `onProgress` gets 0 to 1. */
export async function loadBody(onProgress?: (p: number) => void): Promise<Body> {
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`body model ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 760_000;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(Math.min(0.99, got / total));
  }
  const bytes = await new Blob(parts as BlobPart[]).arrayBuffer();
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(bytes, "");
  const model = gltf.scene;
  const materials: THREE.ShaderMaterial[] = [];
  const organs: THREE.Mesh[] = [];
  const mesh = new Map<string, THREE.Mesh>();
  const track = (m: THREE.ShaderMaterial) => (materials.push(m), m);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    const n = o.name.toLowerCase();
    if (n.includes("skin")) o.material = track(material("#5CF3FF", 0.5, 0));
    else if (n.includes("skeleton")) o.material = track(material("#A6E6FF", 0.2, 1));
    else if (n.startsWith("eye")) o.material = track(material("#5CF3FF", 0.35, 0));
    else {
      const k = ORGANS.find((name) => n.includes(name));
      o.material = track(material(k && PINK_ORGANS.includes(k) ? "#FFC4E1" : "#5CF3FF", 0.3, 2));
      if (k) {
        o.userData.k = k;
        organs.push(o);
        mesh.set(k, o);
      }
    }
  });
  model.updateMatrixWorld(true);
  const skin = model.getObjectByName("skin");
  if (skin instanceof THREE.Mesh) dropGroin(skin);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const s = 2.4 / size.y;
  model.scale.setScalar(s);
  model.position.copy(centre.multiplyScalar(-s));
  const group = new THREE.Group();
  group.add(model);
  group.updateMatrixWorld(true);
  const where = new Map<string, THREE.Vector3>();
  for (const o of organs) {
    o.geometry.computeBoundingBox();
    const c = (o.geometry.boundingBox as THREE.Box3).getCenter(new THREE.Vector3());
    o.userData.c = c;
    const k = o.userData.k as string;
    if (!where.has(k)) where.set(k, o.localToWorld(c.clone()));
  }
  const setDay = (day: boolean) => {
    for (const m of materials) {
      m.uniforms.uDay.value = day ? 1 : 0;
      blendFor(m, day);
    }
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const k = o.userData.k as string | undefined;
      const skeleton = o.name.toLowerCase().includes("skeleton");
      const pink = k && PINK_ORGANS.includes(k);
      (o.material as THREE.ShaderMaterial).uniforms.uColor.value.set(pink ? (day ? "#C2477F" : "#FFC4E1") : day ? "#00678C" : skeleton ? "#A6E6FF" : "#5CF3FF");
    });
  };
  const dispose = () => {
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of materials) m.dispose();
    group.removeFromParent();
  };
  onProgress?.(1);
  return { group, materials, organs, centre: where, mesh, setDay, dispose };
}
