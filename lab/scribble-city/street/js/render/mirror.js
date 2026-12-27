// The city upside down in the water on the street: the scene seen again from below the ground, by a camera that is the real
// one's reflection in y = 0, into a smaller picture with its mip levels (the street samples it blurred as much as the stone is
// rough: render/mats.js). Only what is on layer 1 is drawn in it - the buildings, the palms, the lamps, the cars, the people,
// the sky - never the ground itself. (three.js's Reflector, the same way: an oblique near plane cuts what is under the ground.)
import * as THREE from 'three';
import { U } from './mats.js';

export const MIRROR_LAYER = 1;

const _n = new THREE.Vector3(0, 1, 0);
const _cam = new THREE.Vector3();
const _look = new THREE.Vector3();
const _target = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const _plane = new THREE.Plane();
const _clip = new THREE.Vector4();
const _q = new THREE.Vector4();

export class Mirror {
  constructor(renderer, scale) {
    this.r = renderer;
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    this.rt.texture.name = 'mirror';
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(MIRROR_LAYER);
    U.uMirror.value = this.rt.texture;
    this.on = true;
  }

  setSize(w, h) {
    this.rt.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
    U.uMirrorLod.value = 4.0 + Math.log2(Math.max(1, this.rt.width / 640));
  }

  render(scene, camera) {
    if (!this.on) {
      U.uMirrorOn.value = 0;
      return;
    }
    const vc = this.cam;
    _cam.setFromMatrixPosition(camera.matrixWorld);
    // the camera's position and its target, reflected in the plane
    vc.position.set(_cam.x, -_cam.y, _cam.z);
    _rot.extractRotation(camera.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_cam);
    _target.set(_look.x, -_look.y, _look.z);
    vc.up.set(0, 1, 0).applyMatrix4(_rot);
    vc.up.y = -vc.up.y;
    vc.lookAt(_target);
    vc.far = Math.min(camera.far, 320); // (what is further off than that shows in the wet street only as a blur of the sky)
    vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    // the picture's place on the ground: world -> the mirror's uv
    const tm = U.uMirrorMat.value;
    tm.set(0.5, 0.0, 0.0, 0.5, 0.0, 0.5, 0.0, 0.5, 0.0, 0.0, 0.5, 0.5, 0.0, 0.0, 0.0, 1.0);
    tm.multiply(vc.projectionMatrix);
    tm.multiply(vc.matrixWorldInverse);
    // the oblique near plane: the plane itself, in the mirror camera's view
    _plane.setFromNormalAndCoplanarPoint(_n, new THREE.Vector3(0, 0.02, 0));
    _plane.applyMatrix4(vc.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const pm = vc.projectionMatrix.elements;
    _q.x = (Math.sign(_clip.x) + pm[8]) / pm[0];
    _q.y = (Math.sign(_clip.y) + pm[9]) / pm[5];
    _q.z = -1.0;
    _q.w = (1.0 + pm[10]) / pm[14];
    _clip.multiplyScalar(2.0 / _clip.dot(_q));
    pm[2] = _clip.x;
    pm[6] = _clip.y;
    pm[10] = _clip.z + 1.0;
    pm[14] = _clip.w;
    vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();

    U.uMirrorOn.value = 0;
    const r = this.r;
    const prevRT = r.getRenderTarget();
    const prevShadow = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, vc);
    r.setRenderTarget(prevRT);
    r.shadowMap.autoUpdate = prevShadow;
    U.uMirrorOn.value = 1;
  }
}
