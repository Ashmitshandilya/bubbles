// A studio built in code (plan 3.11): a dark room with two soft boxes, a cyan neon strip, a blue strip, a rose strip and a small pink sign,
// all plain planes. Rendered once into a cube map (sharp reflections for the film) and once through PMREMGenerator (for the steel).
// No HDR file is downloaded. The faint gothic tint is only colour: one rose strip, a wine-violet corner, tonight's moon.
import * as THREE from "three";

export type Studio = { cube: THREE.CubeTexture; pmrem: THREE.Texture; dispose: () => void };

function panel(room: THREE.Scene, w: number, h: number, color: string, intensity: number, pos: [number, number, number]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
  m.position.set(...pos);
  m.lookAt(0, 0, 0);
  room.add(m);
}

export function buildStudio(renderer: THREE.WebGLRenderer, size = 256): Studio {
  const room = new THREE.Scene();
  room.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(50, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: "varying vec3 p; void main(){ float h = p.y*.5+.5; vec3 c = mix(vec3(.004,.012,.03), vec3(.03,.07,.13), h); gl_FragColor = vec4(c,1.); }",
      }),
    ),
  );
  panel(room, 16, 9, "#FFF4EC", 2.2, [-12, 14, 14]);
  panel(room, 6, 4, "#ffffff", 1.4, [14, 8, 10]);
  panel(room, 30, 1.2, "#5CF3FF", 3.0, [0, -7, 18]);
  panel(room, 1.2, 22, "#3D8BFF", 2.6, [20, 0, -6]);
  panel(room, 1.0, 14, "#FF6FA8", 2.2, [-20, -2, -4]);
  panel(room, 5, 1, "#FFC4E1", 2.4, [-16, -4, -12]);
  const pm = new THREE.PMREMGenerator(renderer);
  const target = pm.fromScene(room, 0.02);
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(0.1, 100, rt).update(renderer, room);
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  pm.dispose();
  return { cube: rt.texture as THREE.CubeTexture, pmrem: target.texture, dispose: () => (rt.dispose(), target.dispose()) };
}
