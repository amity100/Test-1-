// The street trial's art direction, in one place: where the sun is and what colour, the haze, the brush, the grade at the end.
// (The game's own look - v5/js/render/look.js - sets the sun just over the horizon at the boulevard's far end, a little to the
// sea's side: the same here, so that what is learnt here goes back into the game as it is.)
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.13, 0.065, -1).normalize();
// (the light and the shadows from a sun a little higher than the disc drawn: one that low lays every shadow the length of the
// street - the game's round 8)
export const LIGHT_DIR = new THREE.Vector3(-0.05, 0.14, -1).normalize();

export const LOOK = {
  // (the owner's reference picture, 27.12: dusk - the sun on the horizon at the street's end, everything it does not reach deep
  // violet, the light in the windows, the lamps, the sky and the wet street. Measured on it: the whole picture 0.32 of white, the
  // buildings 0.21, the street 0.27 with its reflections up to 0.54 - the sky the brightest thing in it)
  sun: new THREE.Color().setRGB(1.0, 0.7, 0.42, THREE.SRGBColorSpace),
  sunK: 2.0,
  // the sky picture's own strength, and how much light it gives (the colour of every shadow comes from it)
  skyK: 1.0,
  envK: 0.45,
  // the haze: violet away from the sun, gold toward it; thinner higher up
  fogCool: new THREE.Color().setRGB(0.34, 0.3, 0.6, THREE.SRGBColorSpace),
  fogWarm: new THREE.Color().setRGB(1.0, 0.64, 0.4, THREE.SRGBColorSpace),
  fogK: 0.0016,
  fogH: 0.03,
  // the brush laid over every painted surface, and the warm edge where the sun is behind
  brushK: 0.45,
  rimK: 1.1,
  // the last pass
  exposure: 1.28,
  bloomK: 0.11,
  bloomThr: 1.0,
  sat: 1.05,
  contrast: 1.06,
  // (the reference's: every shadow violet-blue, the light gold - never red)
  shadowT: new THREE.Vector3(0.88, 0.9, 1.16),
  lightT: new THREE.Vector3(1.07, 1.0, 0.86),
  // (no brush filter over the picture: it smeared every edge into blots - the strokes are in the paint and the sky)
  paintK: 0.0,
  // the pencil over everything: its shading strokes, and its lines
  pencilK: 0.75,
  inkK: 0.72,
  // the lamps: warm, and the light of the street at dusk
  lamp: new THREE.Color().setRGB(1.0, 0.72, 0.42, THREE.SRGBColorSpace),
  lampK: 22.0,
  // the windows' rooms: how bright the lit ones are
  winK: 1.0,
  // the fill from below and above: deep violet from the sky, a dull warm from the street
  hemiSky: new THREE.Color().setRGB(0.42, 0.38, 0.9, THREE.SRGBColorSpace),
  hemiGround: new THREE.Color().setRGB(0.3, 0.24, 0.36, THREE.SRGBColorSpace),
  hemiK: 0.46,
};
