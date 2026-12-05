// Writes public/models/<venue>-map.json: each block's name, stand, tier,
// category and direction from the pitch, for the stadium plan on the home page.
// Rerun after changing a stadium in Blender:  node scripts/build-maps.mjs
import { readFileSync, writeFileSync } from "node:fs";

for (const [layout, out] of [
  ["stadium-layout.json", "stadium-map.json"],
  ["football-layout.json", "football-map.json"],
]) {
  const raw = JSON.parse(readFileSync(new URL(`../public/models/${layout}`, import.meta.url), "utf8"));
  const blocks = raw.sections.map((s) => {
    const [x, , z] = s.center;
    return {
      id: s.id,
      block: s.block,
      stand: s.stand,
      tier: s.tier,
      category: s.category,
      kind: s.kind ?? "block",
      // degrees, 0 = east, 90 = north (three.js: -z is north)
      angle: Math.round(((Math.atan2(-z, x) * 180) / Math.PI) * 10) / 10,
      distance: Math.round(Math.hypot(x, z) * 10) / 10,
    };
  });
  writeFileSync(new URL(`../public/models/${out}`, import.meta.url), JSON.stringify({ venue: raw.venue, blocks }));
  console.log(out, blocks.length, "blocks", [...new Set(blocks.map((b) => b.tier))]);
}
