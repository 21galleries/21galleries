// Download the CC0 Poly Haven textures the gallery uses into ../work/polyhaven/ (see ../README.md).
//   node fetch_textures.mjs
import fs from "node:fs"; import path from "node:path";
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "../work/polyhaven");
export const TEXTURES = {
  laminate_floor_02:     { res: "2k", maps: ["Diffuse", "nor_gl", "Rough"] },   // the gallery's honey oak floor
  white_stucco:          { res: "1k", maps: ["nor_gl", "Rough"] },              // walls: only its surface, the colour is paint
  oak_veneer_01:         { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // theater and foyer panelling, benches
  brown_leather:         { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // bench cushions and recliners
  rough_linen:           { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // the scrapbook's cover
  poly_wool_herringbone: { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] }    // acoustic panels
};
fs.mkdirSync(OUT, { recursive: true });
for (const [id, t] of Object.entries(TEXTURES)){
  const files = await (await fetch("https://api.polyhaven.com/files/" + id, { headers: { "user-agent": "21g-asset-script" } })).json();
  for (const m of t.maps){
    const f = files[m] && files[m][t.res] && (files[m][t.res].jpg || files[m][t.res].png);
    if (!f){ console.log("missing", id, m, Object.keys(files)); continue; }
    const dest = path.join(OUT, `${id}_${m}_${t.res}.${f.url.split(".").pop()}`);
    if (fs.existsSync(dest)) continue;
    const r = await fetch(f.url, { headers: { "user-agent": "21g-asset-script" } });
    fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
    console.log(path.basename(dest), (fs.statSync(dest).size / 1024).toFixed(0) + " KB");
  }
}
