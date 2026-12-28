// The street's buildings and everything on it: the hotels from Blender (models/street.glb, lots.json), the palms, the lamps,
// the cafes' tables, the flowers, the cars, the people.
import { adopt, PALETTES } from './kit.js';
import { WALK_X0 } from './layout.js';
import { buildPalms } from './plants.js';
import { buildProps } from './props.js';
import { buildCars } from './cars.js';
import { buildSkyline } from './skyline.js';
import { buildCrowd } from './crowd.js';
import { buildSigns } from './signs.js';

export function buildStreet(scene, models, tex, ctx) {
  const colliders = [];
  const lots = ctx.lots || [];
  const palettes = (i) => PALETTES[(lots[i] && lots[i].pal) || 'mint'] || PALETTES.mint;
  if (models.street) {
    // (built in Blender with the fronts at x = 0: here they stand where the game has them)
    models.street.scene.position.x = WALK_X0;
    adopt(models.street.scene, tex, palettes);
    scene.add(models.street.scene);
  }
  const palms = buildPalms(scene, models.palms, ctx.palmInfo || [], tex, colliders);
  const props = buildProps(scene, models.props, tex, lots, colliders, ctx.Q);
  const cars = buildCars(scene, models.cars, ctx.carInfo, colliders, ctx.Q, tex);
  const skyline = buildSkyline(scene);
  const crowd = buildCrowd(scene, models.crowd, props.seats, colliders, ctx.Q, models.crowdLo);
  const signs = buildSigns(scene, tex, lots, colliders, ctx.Q);
  const parts = [palms, props, cars, skyline, crowd, signs];
  return {
    colliders,
    palms,
    update(dt, t, cam, player) {
      for (const p of parts) p.update(dt, t, cam, player);
    },
  };
}
