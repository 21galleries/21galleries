// Convert PNG/JPG textures to KTX2 (Basis Universal) for the 3D gallery.
//   node ktx2.mjs <in> <out.ktx2> [--uastc] [--linear] [--normal] [--q 128]
// --uastc   high quality (normal maps, lightmaps, smooth gradients); default is ETC1S (small, for colour textures)
// --linear  data, not colour (normal, roughness, lightmap channels stored linear)
import fs from "node:fs";
import { encodeToKTX2 } from "ktx2-encoder";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";

export function decode(buf){
  if (buf[0] === 0x89 && buf[1] === 0x50){ const p = PNG.sync.read(buf); return { width: p.width, height: p.height, data: new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.length) }; }
  const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 2048 });
  return { width: j.width, height: j.height, data: j.data };
}

export async function toKTX2(inPath, outPath, o = {}){
  const src = fs.readFileSync(inPath);
  const out = await encodeToKTX2(src, {
    imageDecoder: async b => decode(b),
    isUASTC: !!o.uastc,
    isKTX2File: true,
    generateMipmap: true,
    isPerceptual: !o.linear,
    isSetKTX2SRGBTransferFunc: !o.linear,
    isNormalMap: !!o.normal,
    needSupercompression: !!o.uastc,
    enableRDO: !!o.uastc,
    rdoQualityLevel: o.rdo ?? 1.0,
    qualityLevel: o.q ?? 160,
    compressionLevel: 2,
    isYFlip: false
  });
  fs.writeFileSync(outPath, out);
  return out.length;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1].endsWith("ktx2.mjs")){
  const [inp, outp, ...flags] = process.argv.slice(2);
  if (inp && outp){
    const q = flags.indexOf("--q");
    const n = await toKTX2(inp, outp, { uastc: flags.includes("--uastc"), linear: flags.includes("--linear"), normal: flags.includes("--normal"), q: q >= 0 ? +flags[q + 1] : undefined });
    console.log(outp, (n / 1024).toFixed(0) + " KB");
  }
}
