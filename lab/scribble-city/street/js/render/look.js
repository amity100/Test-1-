// The street trial's art direction, in one place: where the sun is and what colour, the haze, the brush, the grade at the end.
// (The game's own look - v5/js/render/look.js - sets the sun just over the horizon at the boulevard's far end, a little to the
// sea's side: the same here, so that what is learnt here goes back into the game as it is.)
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.13, 0.065, -1).normalize();
// (the light and the shadows from a sun a little higher than the disc drawn: one that low lays every shadow the length of the
// street - the game's round 8)
export const LIGHT_DIR = new THREE.Vector3(0.36, 0.2, -1).normalize();

export const LOOK = {
  sun: new THREE.Color().setRGB(1.0, 0.76, 0.54, THREE.SRGBColorSpace),
  sunK: 5.6,
  // the sky picture's own strength, and how much light it gives (the colour of every shadow comes from it)
  skyK: 0.86,
  envK: 0.95,
  // the haze: violet away from the sun, gold toward it; thinner higher up
  fogCool: new THREE.Color().setRGB(0.6, 0.38, 0.62, THREE.SRGBColorSpace),
  fogWarm: new THREE.Color().setRGB(1.0, 0.66, 0.42, THREE.SRGBColorSpace),
  fogK: 0.0017,
  fogH: 0.03,
  // the brush laid over every painted surface, and the warm edge where the sun is behind
  brushK: 0.3,
  rimK: 0.55,
  // the last pass
  exposure: 1.0,
  bloomK: 0.09,
  bloomThr: 1.4,
  sat: 1.16,
  contrast: 1.06,
  shadowT: new THREE.Vector3(0.98, 0.93, 1.05),
  lightT: new THREE.Vector3(1.06, 1.0, 0.92),
  paintK: 1.0,
  // the lamps: the owner's word on the look's rounds - warm and soft, never blinding (GRAPHICS_ROLLOUT.md)
  lamp: new THREE.Color().setRGB(1.0, 0.72, 0.42, THREE.SRGBColorSpace),
  lampK: 9.0,
  // the fill from below and above: the sunlit street's warmth bouncing up, the sky's softer violet down
  hemiSky: new THREE.Color().setRGB(0.62, 0.52, 0.78, THREE.SRGBColorSpace),
  hemiGround: new THREE.Color().setRGB(0.95, 0.62, 0.45, THREE.SRGBColorSpace),
  hemiK: 0.55,
};
