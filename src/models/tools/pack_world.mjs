// Packs the gallery world for the site: everything lands in media/gallery/.
//   node pack_world.mjs            models, lightmaps, textures, fonts, then the code
//   node pack_world.mjs code       only the code (src/world/*.js -> media/gallery/js/world.js)
// Inputs: work/world/*.glb + lightmaps (build_world.py), work/polyhaven (fetch_textures.mjs), work/tex (build_fountain.py),
// work/jukebox/jukebox_clean.glb + work/tex/jukebox_*_clean_2048.png (build_jukebox.py, then clean_jukebox.py).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, weld, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { toKTX2 } from "./ktx2.mjs";
import { PNG } from "pngjs"; import jpeg from "jpeg-js";
import * as esbuild from "esbuild";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../..");
const WORK = path.resolve(HERE, "../work");
const OUT = path.join(REPO, "media/gallery");
const only = process.argv[2];
const mk = d => fs.mkdirSync(d, { recursive: true });
const kb = f => (fs.statSync(f).size / 1024).toFixed(0) + " KB";

async function code(){
  mk(path.join(OUT, "js/basis"));
  await esbuild.build({
    entryPoints: [path.join(REPO, "src/world/main.js")], bundle: true, format: "esm", minify: !process.env.DEV, sourcemap: process.env.DEV ? "inline" : false, target: "es2020",
    outfile: path.join(OUT, "js/world.js"), nodePaths: [path.join(HERE, "node_modules")], legalComments: "eof",
    logLevel: "warning"
  });
  for (const f of ["basis_transcoder.js", "basis_transcoder.wasm"])
    fs.copyFileSync(path.join(HERE, "node_modules/three/examples/jsm/libs/basis", f), path.join(OUT, "js/basis", f));
  fs.copyFileSync(path.join(REPO, "src/world/layout.json"), path.join(OUT, "layout.json"));
  fs.copyFileSync(path.join(REPO, "src/world/scrapbook.json"), path.join(OUT, "scrapbook.json"));
  console.log("code", kb(path.join(OUT, "js/world.js")));
}

// resize a PNG/JPG to n x n (box filter), written as PNG to a temp file for the encoder
function readImage(f){
  const b = fs.readFileSync(f);
  if (b[0] === 0x89){ const p = PNG.sync.read(b); return { w: p.width, h: p.height, d: p.data }; }
  const j = jpeg.decode(b, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 2048 }); return { w: j.width, h: j.height, d: j.data };
}
function resized(f, n, tmp){
  const im = readImage(f);
  if (im.w === n && im.h === n && f.endsWith(".png")) return f;
  const k = im.w / n, out = new PNG({ width: n, height: n });
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++){
    const acc = [0, 0, 0, 0]; let c = 0;
    for (let yy = Math.floor(y * k); yy < Math.floor((y + 1) * k); yy++) for (let xx = Math.floor(x * k); xx < Math.floor((x + 1) * k); xx++){
      const i = (yy * im.w + xx) * 4; acc[0] += im.d[i]; acc[1] += im.d[i + 1]; acc[2] += im.d[i + 2]; acc[3] += im.d[i + 3]; c++;
    }
    const o = (y * n + x) * 4; for (let q = 0; q < 4; q++) out.data[o + q] = Math.round(acc[q] / c);
  }
  fs.writeFileSync(tmp, PNG.sync.write(out)); return tmp;
}

async function models(){
  mk(path.join(OUT, "models"));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  await MeshoptEncoder.ready;
  for (const name of ["hall", "fountain", "theater", "visit", "legs", "jukebox"]){
    const src = name === "jukebox" ? path.join(WORK, "jukebox/jukebox_clean.glb") : name === "legs" ? path.join(WORK, name, name + ".glb") : path.join(WORK, "world", name + ".glb"); if (!fs.existsSync(src)){ console.log("missing", src); continue; }
    const doc = await io.read(src);
    await doc.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true }), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium", quantizeTexcoord: 14, quantizeNormal: 10 }));
    const out = path.join(OUT, "models", name + ".glb"); await io.write(out, doc);
    console.log("model", name, kb(src), "->", kb(out));
  }
}

async function lightmaps(){
  mk(path.join(OUT, "lm"));
  const man = JSON.parse(fs.readFileSync(path.join(WORK, "world/lightmaps.json"), "utf8"));
  for (const [name, m] of Object.entries(man)){
    m.sizes = m.sizes.filter(n => n <= 2048);          // the encoder stops at about 12 million pixels
    for (const n of m.sizes){
      const src = path.join(WORK, "world", `lm_${name}_${n}.png`), out = path.join(OUT, "lm", `${name}_${n}.ktx2`);
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(src).mtimeMs) continue;
      await toKTX2(src, out, { uastc: true, linear: false, rdo: 2.0 });
      console.log("lightmap", name, n, kb(out));
    }
  }
  fs.writeFileSync(path.join(OUT, "lm/lightmaps.json"), JSON.stringify(man, null, 1));
}

// colour = ETC1S sRGB; normal = UASTC linear; rough = ETC1S linear
const TEX = [
  // name, source, kind, sizes
  ["floor_col", "tex/floor_color_2048.png", "col", [2048, 1024]],      // wide oak planks (make_floor.py)
  ["floor_nor", "tex/floor_normal_2048.png", "nor", [1024]],
  ["floor_rough", "tex/floor_rough_1024.png", "rough", [1024]],
  ["wall_nor", "polyhaven/white_stucco_nor_gl_1k.jpg", "nor", [1024, 512]],
  ["wall_rough", "polyhaven/white_stucco_Rough_1k.jpg", "rough", [512]],
  ["oak_col", "polyhaven/oak_veneer_01_Diffuse_2k.jpg", "col", [1024]],
  ["oak_nor", "polyhaven/oak_veneer_01_nor_gl_2k.jpg", "nor", [512]],
  ["leather_col", "polyhaven/brown_leather_Diffuse_1k.jpg", "col", [1024]],
  ["leather_nor", "polyhaven/brown_leather_nor_gl_1k.jpg", "nor", [512]],
  ["linen_col", "polyhaven/rough_linen_Diffuse_1k.jpg", "col", [512]],
  ["linen_nor", "polyhaven/rough_linen_nor_gl_1k.jpg", "nor", [512]],
  ["wool_col", "polyhaven/poly_wool_herringbone_Diffuse_1k.jpg", "col", [512]],
  ["wool_nor", "polyhaven/poly_wool_herringbone_nor_gl_1k.jpg", "nor", [512]],
  ["fountain_col", "tex/fountain_color_2048.png", "col", [2048, 1024]],
  ["fountain_nor", "tex/fountain_normal_2048.png", "nor", [2048, 1024]],
  ["ducks_col", "tex/ducks_color_2048.png", "col", [2048, 1024]],
  ["ducks_nor", "tex/ducks_normal_2048.png", "nor", [2048, 1024]],
  ["fountain_rough", "tex/fountain_rough_1024.png", "rough", [1024]],
  ["ducks_rough", "tex/ducks_rough_1024.png", "rough", [1024]],
  ["legs_col", "tex/legs_color_1024.png", "col", [1024, 512]],         // your legs (build_legs.py)
  ["legs_nor", "tex/legs_normal_1024.png", "nor", [1024, 512]],
  ["legs_rough", "tex/legs_rough_1024.png", "rough", [512]],
  ["jukebox_col", "tex/jukebox_color_clean_2048.png", "col", [2048, 1024]],   // the jukebox (build_jukebox.py, then clean_jukebox.py)
  ["jukebox_nor", "tex/jukebox_normal_clean_2048.png", "nor", [2048, 1024]],
  ["jukebox_mask", "tex/jukebox_mask_clean_2048.png", "rough", [1024]],      // R lit tube, G metal trim, B screen glass
];
async function textures(){
  mk(path.join(OUT, "tex")); const tmp = path.join(WORK, "_tex_tmp.png");
  for (const [name, src, kind, sizes] of TEX){
    for (const n of sizes){
      const out = path.join(OUT, "tex", `${name}_${n}.ktx2`);
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(path.join(WORK, src)).mtimeMs) continue;
      const f = resized(path.join(WORK, src), n, tmp);
      await toKTX2(f, out, kind === "col" ? { q: 200 } : kind === "nor" ? { uastc: true, linear: true, normal: true, rdo: 3.0 } : { linear: true, q: 128 });
      console.log("texture", name, n, kb(out));
    }
  }
  if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
}

function manifest(){
  const list = {};
  const walk = d => { for (const f of fs.readdirSync(d)){ const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else list[path.relative(OUT, p).replace(/\\/g, "/")] = fs.statSync(p).size; } };
  walk(OUT); fs.writeFileSync(path.join(OUT, "files.json"), JSON.stringify(list));
  const total = Object.values(list).reduce((a, b) => a + b, 0);
  console.log("media/gallery:", Object.keys(list).length, "files,", (total / 1048576).toFixed(1), "MB");
}

if (only === "code"){ await code(); manifest(); }
else if (only === "assets"){ await models(); await lightmaps(); await textures(); manifest(); }
else if (only === "models"){ await models(); manifest(); }
else if (only === "maps"){ await lightmaps(); await textures(); manifest(); }
else { await models(); await lightmaps(); await textures(); await code(); manifest(); }
