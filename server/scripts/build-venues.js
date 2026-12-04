// Makes data/venues.json from the Blender seat layouts in web/public/models.
// The API only needs each block's name, category and rows, not 3D positions.
// Rerun after changing a stadium:  node scripts/build-venues.js
import { readFileSync, writeFileSync } from "node:fs";

const SOURCES = [
  { id: "riverside-oval", city: "Pune", file: "stadium-layout.json" },
  { id: "harbour-park", city: "Mumbai", file: "football-layout.json" },
];

const venues = SOURCES.map(({ id, city, file }) => {
  const layout = JSON.parse(readFileSync(new URL(`../../web/public/models/${file}`, import.meta.url), "utf8"));
  return {
    id,
    name: layout.venue,
    city,
    sections: layout.sections.map((s) => ({ id: s.id, block: s.block, stand: s.stand, category: s.category, kind: s.kind ?? "block", rows: s.rows })),
  };
});
writeFileSync(new URL("../data/venues.json", import.meta.url), JSON.stringify(venues));
for (const v of venues) console.log(v.id, v.name, v.sections.length, "blocks");
