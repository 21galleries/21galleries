// Download the CC0 Poly Haven textures the gallery uses into ../work/polyhaven/ (see ../README.md).
//   node fetch_textures.mjs
import fs from "node:fs"; import path from "node:path";
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "../work/polyhaven");
export const TEXTURES = {
  white_stucco:          { res: "1k", maps: ["nor_gl", "Rough"] },              // walls: only its surface, the colour is paint
  oak_veneer_01:         { res: "2k", maps: ["Diffuse", "nor_gl", "Rough"] },   // floor planks, theater and foyer panelling, benches
  white_oak_veneer:      { res: "2k", maps: ["Diffuse", "nor_gl", "Rough"] },   // more floor planks, for variety
  brown_leather:         { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // bench cushions and recliners
  rough_linen:           { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // the scrapbook's cover
  poly_wool_herringbone: { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // acoustic panels
  plaster_grey_04:       { res: "2k", maps: ["Diffuse", "nor_gl", "Rough"] },   // the fountain's pale limestone (tinted warm)
  denim_fabric_04:       { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] },   // your jeans
  leather_white:         { res: "1k", maps: ["Diffuse", "nor_gl", "Rough"] }    // your sneakers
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
