// (R31) the same moment drawn twice - the game not moved on in between (renderFrame alone): tier 2, tier 3, and tier 2 again (the noise)
export async function tierPics(pg, out) {
  const shoot = async (deep, tag) => {
    await pg.evaluate(async (deep) => { const m = await import('/v5/js/render/materials.js'); m.tier.deep = deep; window.__game.renderFrame(); }, deep);
    return pg.screenshot({ path: `${out}_${tag}.png` });
  };
  await pg.evaluate(() => window.__frame(1));
  await shoot(false, 't2');
  await shoot(true, 't3');
  await shoot(false, 't2b');
}
