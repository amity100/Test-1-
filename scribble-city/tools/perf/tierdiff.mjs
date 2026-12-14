// (R31) the phone's tier 3 (no cross-strokes) against tier 2 at one and the same moment: two pictures and how many pixels differ
import { open } from './lib.mjs';
import { tierPics } from './tierpics.mjs';
const { pg, where, close } = await open();
await tierPics(pg, process.env.OUT);
await close();
