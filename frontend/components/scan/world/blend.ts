import * as THREE from "three";

// Additive light that leaves the canvas's own alpha alone. three's AdditiveBlending also adds to alpha, so over a transparent
// canvas every drawn pixel turned opaque and a nearly black film showed as a black disc on the page. With the destination alpha
// kept, the canvas (premultiplied) adds the light to whatever the page shows behind it.
export const ADD_LIGHT = {
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

/** The theme switch for a material that adds light on the dark theme and is drawn normally on the light one. */
export function blendFor(mat: THREE.Material, day: boolean) {
  if (day) mat.blending = THREE.NormalBlending;
  else Object.assign(mat, ADD_LIGHT);
  mat.needsUpdate = true;
}
