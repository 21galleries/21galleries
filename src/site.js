/* ===== The page: tabs, the framed work, the print shop, the reel ===== */
/* ===== Visitors' rooms and the visitor wall: stored in Supabase, only approved items are readable ===== */
const SB_URL = "https://pkdktfsqtlunuskpdnov.supabase.co";
const SB_KEY = "sb_publishable_90vBwmQVAi1EyeSLVaafBg_zE7qmJwp";
const sbGet = path => fetch(SB_URL + "/rest/v1/" + path, { headers: { apikey: SB_KEY } })
  .then(r => r.ok ? r.json() : Promise.reject(r.status));
const photoUrl = p => SB_URL + "/storage/v1/object/public/gallery/" + encodeURIComponent(p.path);
const asWork = p => ({ type: "photo", visitor: true, title: p.title || "Untitled", line: p.owner, desc: p.caption || "", src: photoUrl(p) });
/* visitor stats: no cookies, nothing personal. Fire-and-forget. */
const STAT_SEEN = new Set();
window.g21track = function(e, d, once){
  try {
    if (/[?&]nostats/.test(location.search)) return;      // tests and previews count nothing
    if (once){ const k = e + "|" + (d || ""); if (STAT_SEEN.has(k)) return; STAT_SEEN.add(k); }
    const q = new URLSearchParams(location.search);
    const body = JSON.stringify({ e, d: d || "", r: e === "view" ? document.referrer : "", u: e === "view" ? (q.get("utm_source") || q.get("ref") || "") : "" });
    fetch(SB_URL + "/functions/v1/hit", { method: "POST", headers: { "Content-Type": "text/plain" }, body, keepalive: true }).catch(() => {});
  } catch (_){}
};
if (!/[?&]nostats/.test(location.search)) setTimeout(() => window.g21track("view", new URLSearchParams(location.search).get("room") ? "room" : "home"), 400);
window.G21 = {
  collectors: sbGet("collectors?select=name,place&show=eq.true&order=since.asc&limit=150").catch(() => []),
  wall: sbGet("photos?select=title,caption,owner,path&on_wall=eq.true&order=approved_at.asc&limit=60").then(list => list.map(asWork)).catch(() => []),
  room: (() => {
    const slug = new URLSearchParams(location.search).get("room");
    if (!slug || !/^[a-z0-9-]{3,48}$/.test(slug)) return Promise.resolve(null);
    return sbGet("rooms?select=id,title,owner&slug=eq." + slug).then(rs => {
      if (!rs.length) return null;
      return sbGet("photos?select=title,caption,owner,path&room_id=eq." + rs[0].id + "&order=position").then(ps => ps.length ? { title: rs[0].title, owner: rs[0].owner, works: ps.map(asWork) } : null);
    }).catch(() => null);
  })()
};

(function(){
"use strict";
const $ = id => document.getElementById(id);

/* the cut-out letters of the logo */
function rng(seed){ let s = seed * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
function cut(el){
  const r = rng(+el.dataset.seed || 1), styles = ["a","b","a","c","d","b"];
  const root = document.createElement("span"); root.className = "cut";
  el.dataset.cut.split(" ").forEach(word => {
    const w = document.createElement("span"); w.className = "w";
    [...word].forEach(ch => {
      const l = document.createElement("span");
      l.className = "l " + styles[Math.floor(r() * styles.length)];
      l.textContent = ch;
      l.style.transform = `rotate(${((r() - .5) * 7).toFixed(1)}deg) translateY(${((r() - .5) * .08).toFixed(3)}em)`;
      l.style.fontSize = (0.9 + r() * 0.22).toFixed(2) + "em";
      w.appendChild(l);
    });
    root.appendChild(w);
  });
  el.setAttribute("aria-hidden", "true");
  el.textContent = ""; el.appendChild(root);
}
document.querySelectorAll("[data-cut]").forEach(cut);

/* full view of a piece */
const viewer = $("viewer"), stage = $("stage");
function openWork(w, opts){
  stage.replaceChildren();
  if (w.type === "video"){
    const v = document.createElement("video");
    v.src = w.src; v.poster = w.poster; v.controls = true; v.playsInline = true; v.autoplay = true;
    v.muted = !!(opts && opts.muted);      // opened from the 3D gallery with its sound off
    v.setAttribute("aria-label", w.title);
    stage.appendChild(v); viewer.showModal(); v.play().catch(() => {});
  } else {
    const img = document.createElement("img"); img.src = w.src; img.alt = w.alt || w.title;
    stage.appendChild(img); viewer.showModal();
  }
  $("vTitle").textContent = w.title; $("vLine").textContent = w.line || "";
  const d = $("vDesc"); d.textContent = w.desc || ""; d.hidden = !w.desc;
  if (w.descLink){ const a = document.createElement("a"); a.href = w.descLink.href; a.target = "_blank"; a.rel = "noopener"; a.textContent = w.descLink.text; d.appendChild(a); }
  const l = $("vLink");
  if (w.link){ l.href = w.link; l.textContent = w.linkText || "Watch the full video"; l.hidden = false; } else { l.hidden = true; l.removeAttribute("href"); }
  const b = $("vBuy"); b.hidden = !w.print; b.onclick = () => { closeViewer(); window.openPurchase(w); };
}
function closeViewer(){ const v = stage.querySelector("video"); if (v) v.pause(); viewer.close(); }
viewer.addEventListener("close", () => { const v = stage.querySelector("video"); if (v) v.pause(); stage.replaceChildren(); });
$("vClose").addEventListener("click", closeViewer);
viewer.addEventListener("click", e => { if (e.target === viewer) closeViewer(); });
window.openWork = openWork; window.closeViewer = closeViewer;

/* a framed piece with its placard */
function framed(w){
  const b = document.createElement("button"); b.type = "button"; b.className = "piece";
  b.setAttribute("aria-label", (w.type === "video" ? "Play " : "View ") + w.title);
  const frame = document.createElement("span"); frame.className = "frame";
  const pic = document.createElement("span"); pic.className = "pic";
  const img = document.createElement("img"); img.src = w.type === "video" ? w.poster : w.src; img.alt = ""; img.loading = "lazy"; img.decoding = "async";
  pic.appendChild(img);
  if (w.type === "video"){ const p = document.createElement("span"); p.className = "play"; p.textContent = "▶ Play"; pic.appendChild(p); }
  frame.appendChild(pic);
  const tag = document.createElement("span"); tag.className = "place";
  const t = document.createElement("b"); t.textContent = w.title;
  const s = document.createElement("span"); s.textContent = w.line || "";
  tag.append(t, s);
  b.append(frame, tag);
  b.addEventListener("click", () => openWork(w));
  return b;
}
const wall = $("wall"), shop = $("shopGrid");
let pair = null;
WORKS.filter(w => !w.print).forEach(w => {
  const f = framed(w);
  if (w.feature) f.classList.add("feature");
  if (w.full) f.classList.add("full");      // no black bars: the picture fills the frame, so show all of it
  if (!w.pair){ wall.appendChild(f); return; }
  if (!pair){ pair = document.createElement("div"); pair.className = "pair"; wall.appendChild(pair); }
  pair.appendChild(f);
});
/* the newest release, on the first screen: its links open the player */
document.querySelectorAll(".hero-line [data-film]").forEach(a => a.addEventListener("click", e => {
  const w = WORKS.find(w => w.id === a.dataset.film); if (!w || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); openWork(w);
}));
WORKS.filter(w => w.print).forEach(w => {
  const item = document.createElement("div"); item.className = "item"; item.setAttribute("role", "listitem");
  const piece = framed(w); piece.setAttribute("aria-label", "View " + w.title + " larger");
  const price = document.createElement("span"); price.className = "price";
  price.textContent = "From $" + Math.min(...PRINT_SIZES.map(s => s.price));
  piece.querySelector(".place").appendChild(price);
  const buy = document.createElement("button"); buy.type = "button"; buy.className = "b b-line b-small"; buy.textContent = "Buy print";
  buy.setAttribute("aria-label", "Buy a print of " + w.title);
  buy.addEventListener("click", () => window.openPurchase(w));
  item.append(piece, buy);
  shop.appendChild(item);
});

/* puzzles: every print photo, shown cut into pieces */
(function(){
  const grid = $("puzzleGrid"); if (!grid) return;
  WORKS.filter(w => w.print && w.print.links && w.print.links["252-puzzle"]).forEach(w => {
    const slug = w.print.slug;
    const pw = Object.assign({}, w, { src: "media/puzzles/" + slug + "_puzzle.jpg", alt: w.title + ", as a jigsaw puzzle",
      print: { slug, puzzle: true, sizes: PUZZLE_SIZES, note: PRINT_FINISH.puzzle.note, links: { "252": w.print.links["252-puzzle"], "520": w.print.links["520-puzzle"] } } });
    const item = document.createElement("div"); item.className = "item"; item.setAttribute("role", "listitem");
    const piece = framed(pw); piece.setAttribute("aria-label", "Buy " + w.title + " as a puzzle");
    piece.addEventListener("click", e => { e.preventDefault(); e.stopImmediatePropagation(); window.openPurchase(pw); }, true);
    const price = document.createElement("span"); price.className = "price"; price.textContent = "From $" + PUZZLE_SIZES[0].price;
    piece.querySelector(".place").appendChild(price);
    const buy = document.createElement("button"); buy.type = "button"; buy.className = "b b-line b-small"; buy.textContent = "Buy puzzle";
    buy.setAttribute("aria-label", "Buy " + w.title + " as a puzzle");
    buy.addEventListener("click", () => window.openPurchase(pw));
    item.append(piece, buy); grid.appendChild(item);
  });
})();

/* film stills: each film is its own collection */
const STILL_LINKS = {"wwh-01": "https://buy.stripe.com/3cI9AT0wwctqcsc4yr7bW0A", "wwh-02": "https://buy.stripe.com/5kQ14n0wwctq3VG5Cv7bW0B", "wwh-03": "https://buy.stripe.com/14A14na763WUeAk5Cv7bW0C", "wwh-04": "https://buy.stripe.com/dRm7sLgvu65263Oc0T7bW0D", "wwh-05": "https://buy.stripe.com/fZu00jdji796bo8e917bW0E", "wwh-06": "https://buy.stripe.com/fZu6oHdjifFCdwg0ib7bW0F", "wwh-07": "https://buy.stripe.com/00w5kD1AA0KIak4fd57bW0G", "wwh-08": "https://buy.stripe.com/28E5kD9321OMcsc4yr7bW0H", "wwh-09": "https://buy.stripe.com/6oUfZhdji0KI8bW8OH7bW0I", "wwh-10": "https://buy.stripe.com/8x28wP932dxu0Ju8OH7bW0J"};
const STILL_SIZE = [{ id: "11x14", label: "14 × 11 in", price: 35 }];
const STILL_NOTE = "Printed 14 × 11 in on matte paper, with the film's name and the moment it's from. Plus $5 shipping, US only.";
const FILMS_STILLS = [
  { film: "While We’re Here", year: "2026", watch: "While We", tag: "wwh",
    frames: [["01","00:00:01","Baker Beach under the storm, the Golden Gate in the distance"],["02","00:00:06","Her, the bridge, and the hill"],["03","00:00:08","The city from Twin Peaks"],["04","00:00:11","The road down into the city"],
             ["05","00:00:38","Alamo Square, the Painted Ladies behind them"],["06","00:01:21","Alone at the water's edge"],["07","00:01:31","The two of them, the Golden Gate behind"],["08","00:01:36","Grey water, nothing else"],
             ["09","00:01:38","The empty beach"],["10","00:01:46","Pointing out to sea"]] }
];
window.STILLS = [];
FILMS_STILLS.forEach(f => f.frames.forEach(([n, tc, alt]) => window.STILLS.push({
  type: "photo", still: true, film: f.film, tc, title: f.film + ", " + tc, line: alt,
  src: "media/stills/" + f.tag + "-" + n + "_print.jpg", thumb: "media/stills/" + f.tag + "-" + n + ".jpg", alt,
  print: { slug: f.tag + "-" + n, sizes: STILL_SIZE, note: STILL_NOTE, links: { "11x14": (STILL_LINKS[f.tag + "-" + n] || "") } }
})));
(function(){
  const box = $("stillSets"); if (!box) return;
  FILMS_STILLS.forEach(f => {
    const set = document.createElement("div"); set.className = "still-set";
    const head = document.createElement("div"); head.className = "still-head";
    const h = document.createElement("h4"); h.textContent = f.film;
    const meta = document.createElement("span"); meta.textContent = f.year + " · " + f.frames.length + " stills";
    const film = WORKS.find(w => w.type === "video" && w.title.indexOf(f.watch) === 0);
    const watch = document.createElement(film ? "button" : "a"); watch.className = "still-watch"; watch.textContent = "Watch the film";
    if (film){ watch.type = "button"; watch.addEventListener("click", () => openWork(film)); } else watch.href = "#gallery";
    head.append(h, meta, watch);
    const row = document.createElement("div"); row.className = "stills"; row.setAttribute("role", "list"); row.setAttribute("aria-label", f.film + " stills for sale");
    window.STILLS.filter(s => s.film === f.film).forEach(s => {
      const b = document.createElement("button"); b.type = "button"; b.className = "still"; b.setAttribute("role", "listitem");
      b.setAttribute("aria-label", "Buy a print of " + s.title);
      const img = document.createElement("img"); img.src = s.thumb; img.alt = s.alt; img.loading = "lazy"; img.width = 1280; img.height = 536;
      const cap = document.createElement("span"); cap.className = "still-cap";
      const tc = document.createElement("span"); tc.textContent = s.tc;
      const pr = document.createElement("span"); pr.textContent = "$" + STILL_SIZE[0].price;
      cap.append(tc, pr); b.append(img, cap);
      b.addEventListener("click", () => window.openPurchase(s));
      row.appendChild(b);
    });
    set.append(head, row); box.appendChild(set);
  });
})();

(function(){ const j = document.getElementById("clubJoin"); if (j) j.addEventListener("click", () => window.g21track && window.g21track("buy", "club: join clicked")); })();
/* tabs */
(function(){ const t = document.querySelector(".tabs"); if (!t) return;
  const f = () => t.classList.toggle("end", t.scrollLeft + t.clientWidth >= t.scrollWidth - 4);
  t.addEventListener("scroll", f, { passive: true }); addEventListener("resize", f); f(); })();
const tabs = [...document.querySelectorAll('[role="tab"]')];
const PANELS = tabs.map(t => t.getAttribute("aria-controls"));
function select(id, opts){
  opts = opts || {};
  if (!PANELS.includes(id)) return false;
  tabs.forEach(t => {
    const on = t.getAttribute("aria-controls") === id;
    t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !on;
  });
  if (opts.scroll !== false){
    const top = $("panels").getBoundingClientRect().top + window.scrollY - document.querySelector(".top").offsetHeight;
    if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  if (opts.focus){ const f = $(opts.focus); if (f) setTimeout(() => f.focus({ preventScroll: true }), 350); }
  else if (opts.focusPanel) $(id).focus({ preventScroll: true });
  window.g21track("tab", id, true);
  if (opts.push !== false && location.hash !== "#" + id){ try { history.replaceState(null, "", "#" + id); } catch (_){} }
  return true;
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => select(t.getAttribute("aria-controls")));
  t.addEventListener("keydown", e => {
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
    if (e.key === "ArrowLeft") n = (i - 1 + tabs.length) % tabs.length;
    if (e.key === "Home") n = 0;
    if (e.key === "End") n = tabs.length - 1;
    if (n < 0) return;
    e.preventDefault(); tabs[n].focus(); select(tabs[n].getAttribute("aria-controls"), { scroll: false });
  });
});
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a[data-tab]"); if (!a) return;
  e.preventDefault(); select(a.dataset.tab, { focus: a.dataset.focus, focusPanel: !a.dataset.focus });
});
document.querySelector(".logo").addEventListener("click", e => {
  e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" });
  try { history.replaceState(null, "", location.pathname + location.search); } catch (_){}
});
/* the 3D room calls this when someone steps outside to a part of the page */
const IN_SHOP = { prints: "s-prints", stills: "s-stills", puzzles: "s-puzzles", club: "club", "s-prints": "s-prints", "s-puzzles": "s-puzzles", "s-stills": "s-stills" };
function jump(id){
  select("shop", { scroll: false, push: false });
  try { history.replaceState(null, "", "#shop"); } catch (_){}
  setTimeout(() => { const el = $(id); if (el) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }, 60);
}
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a[data-jump]"); if (!a) return;
  e.preventDefault(); jump(a.dataset.jump);
});
window.showSection = function(id){
  if (id === "drops") return select("shop", { focus: "dropEmail" });
  if (IN_SHOP[id]) return jump(IN_SHOP[id]), true;
  if (PANELS.includes(id)) return select(id);
  window.scrollTo(0, 0); return true;
};
function fromHash(){
  const id = location.hash.slice(1);
  if (id === "drops") select("shop", { focus: "dropEmail", push: false });
  else if (IN_SHOP[id]) jump(IN_SHOP[id]);
  else if (PANELS.includes(id)) select(id, { push: false });
}
window.addEventListener("hashchange", fromHash);
if (location.hash && location.hash !== "#gallery") setTimeout(fromHash, 60);


/* ===== Make a room ===== */
const mk = { form: $("makeForm"), files: $("mkFiles"), list: $("mkList"), drop: $("mkDrop"), msg: $("mkMsg"), send: $("mkSend") };
let picks = [];    // { file, url, title, caption }
let wallPick = 0;
function renderPicks(){
  mk.list.replaceChildren();
  picks.forEach((p, i) => {
    const li = document.createElement("li"); li.className = "mk-item";
    const img = document.createElement("img"); img.src = p.url; img.alt = "";
    const box = document.createElement("div"); box.className = "mk-fields";
    const t = document.createElement("input"); t.className = "f-in"; t.maxLength = 60; t.placeholder = "Title"; t.value = p.title; t.setAttribute("aria-label", "Title for photo " + (i + 1));
    t.addEventListener("input", () => { p.title = t.value; });
    const c = document.createElement("input"); c.className = "f-in"; c.maxLength = 200; c.placeholder = "A line about it (optional)"; c.value = p.caption; c.setAttribute("aria-label", "Caption for photo " + (i + 1));
    c.addEventListener("input", () => { p.caption = c.value; });
    const w = document.createElement("label"); w.className = "mk-wall";
    const r = document.createElement("input"); r.type = "radio"; r.name = "mkWall"; r.checked = i === wallPick; r.addEventListener("change", () => { wallPick = i; });
    w.append(r, document.createTextNode(" Hang this one on the visitor wall"));
    box.append(t, c, w);
    const x = document.createElement("button"); x.type = "button"; x.className = "mk-x"; x.textContent = "✕"; x.setAttribute("aria-label", "Remove photo " + (i + 1));
    x.addEventListener("click", () => { URL.revokeObjectURL(p.url); picks.splice(i, 1); if (wallPick >= picks.length) wallPick = 0; renderPicks(); });
    li.append(img, box, x); mk.list.appendChild(li);
  });
  $("mkCount").textContent = picks.length ? picks.length + " of 6 photos" : "Up to 6 photos. Location data is removed before upload.";
}
function addFiles(list){
  const room = 6 - picks.length; let skipped = 0;
  [...list].forEach(f => {
    if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { skipped++; return; }
    if (picks.length >= 6) { skipped++; return; }
    picks.push({ file: f, url: URL.createObjectURL(f), title: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 60), caption: "" });
  });
  mk.msg.textContent = skipped ? (room <= 0 || picks.length >= 6 ? "A room holds 6 photos." : "Some of those weren't photos.") : "";
  renderPicks();
}
mk.files.addEventListener("change", () => { addFiles(mk.files.files); mk.files.value = ""; });
["dragenter", "dragover"].forEach(ev => mk.drop.addEventListener(ev, e => { e.preventDefault(); mk.drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => mk.drop.addEventListener(ev, e => { e.preventDefault(); mk.drop.classList.remove("over"); }));
mk.drop.addEventListener("drop", e => { if (e.dataTransfer) addFiles(e.dataTransfer.files); });

/* shrink each photo on the visitor's own device: long side 1600 px, JPEG. Re-drawing it also drops GPS and other metadata. */
async function shrink(file){
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (_){
    src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight, k = Math.min(1, 1600 / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(src, 0, 0, w, h);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error("encode");
  return { blob, w, h };
}
mk.form.addEventListener("submit", async e => {
  e.preventDefault();
  const owner = $("mkOwner").value.trim(), title = $("mkTitle").value.trim();
  if (!owner){ mk.msg.textContent = "Add your name or @handle."; $("mkOwner").focus(); return; }
  if (!title){ mk.msg.textContent = "Give your room a name."; $("mkTitle").focus(); return; }
  if (!picks.length){ mk.msg.textContent = "Add at least one photo."; return; }
  if (!$("mkRights").checked){ mk.msg.textContent = "Please confirm the photos are yours."; $("mkRights").focus(); return; }
  mk.send.disabled = true; mk.msg.textContent = "Preparing your photos…";
  try {
    const fd = new FormData(); const meta = [];
    fd.append("kind", "room"); fd.append("owner", owner); fd.append("title", title); fd.append("rights", "yes");
    fd.append("_gotcha", mk.form.querySelector('[name="_gotcha"]').value);
    for (let i = 0; i < picks.length; i++){
      let out;
      try { out = await shrink(picks[i].file); }
      catch (_){ throw new Error("Photo " + (i + 1) + " couldn't be read. Try saving it as a JPG first."); }
      fd.append("f" + i, out.blob, "photo" + i + ".jpg");
      meta.push({ title: picks[i].title, caption: picks[i].caption, w: out.w, h: out.h, wall: i === wallPick });
    }
    fd.append("meta", JSON.stringify(meta));
    mk.msg.textContent = "Uploading…";
    const r = await fetch(SB_URL + "/functions/v1/submit", { method: "POST", headers: { apikey: SB_KEY }, body: fd });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error(out.error || "That didn't go through. Try again.");
    const link = location.origin + location.pathname.replace(/[^/]*$/, "") + "r/" + (out.slug || "") + "/";   // share page: shows a preview, then opens the room
    // let Ben know there's something to approve
    const n = new FormData();
    n.append("_subject", "New room to approve: " + title); n.append("type", "Visitor room");
    n.append("room", title); n.append("by", owner); n.append("photos", String(picks.length));
    n.append("approve here", location.origin + location.pathname + "admin.html");
    fetch("https://formspree.io/f/maeoovzq", { method: "POST", headers: { Accept: "application/json" }, body: n }).catch(() => {});
    try { const mine = JSON.parse(localStorage.getItem("21g-rooms") || "[]"); mine.push({ title, link, at: Date.now() }); localStorage.setItem("21g-rooms", JSON.stringify(mine.slice(-10))); } catch (_){}
    picks.forEach(p => URL.revokeObjectURL(p.url)); picks = []; wallPick = 0; renderPicks();
    mk.form.reset(); mk.msg.textContent = "";
    window.g21track("room_made", title);
    $("mkLink").value = link; mk.form.hidden = true; $("mkDone").hidden = false; $("mkDone").focus();
  } catch (err){
    mk.msg.textContent = err.message || "That didn't go through. Try again.";
  } finally { mk.send.disabled = false; }
});
$("mkCopy").addEventListener("click", async () => {
  window.g21track("share", "room link");
  const v = $("mkLink").value;
  try { await navigator.clipboard.writeText(v); $("mkCopy").textContent = "Copied"; } catch (_){ $("mkLink").select(); }
  setTimeout(() => { $("mkCopy").textContent = "Copy link"; }, 2000);
});
$("mkAgain").addEventListener("click", () => { $("mkDone").hidden = true; mk.form.hidden = false; $("mkOwner").focus(); });

/* the visitor wall, flat, for people who don't walk the gallery */
window.G21.wall.then(list => {
  if (!list.length) return;
  const g = $("wall2d"); g.replaceChildren();
  list.slice(0, 12).forEach(w => {
    const f = document.createElement("figure");
    const im = document.createElement("img"); im.src = w.src; im.alt = w.title + " by " + w.line; im.loading = "lazy";
    const cap = document.createElement("figcaption"); cap.textContent = w.line;
    f.append(im, cap); g.appendChild(f);
  });
});

/* the reel behind the top of the page */
const reel = $("reel"), toggle = $("reelToggle"), room = $("g3d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches || (navigator.connection && navigator.connection.saveData);
let paused = !!still;
reel.src = innerWidth > 700 ? "media/reel-1280.mp4" : "media/reel-854.mp4";
function sync(){
  const hidden = document.hidden || (room && !room.hidden);   // the reel sits behind the whole page, so it keeps playing as people scroll
  if (paused || hidden){ if (!reel.paused) reel.pause(); }
  else { reel.play().catch(() => {}); }
  toggle.textContent = paused ? "Play reel" : "Pause reel"; toggle.setAttribute("aria-pressed", String(paused));
}
toggle.addEventListener("click", () => { paused = !paused; sync(); });
document.addEventListener("visibilitychange", sync);
if (room) new MutationObserver(sync).observe(room, { attributes: true, attributeFilter: ["hidden"] });
if (still) reel.preload = "none"; else { reel.preload = "auto"; }
sync();

/* a light wash that follows the colour of the shot playing. The colours were measured from the reel
   ahead of time (four a second), so nothing is read from the video while it plays. */
const TINTS = [[94,101,115],[94,101,114],[94,100,114],[93,100,113],[93,100,113],[93,100,113],[94,100,113],[93,100,113],[93,100,113],[93,100,113],[93,100,113],[43,96,71],[46,100,74],[45,96,71],[44,96,71],[46,95,71],[44,95,71],[43,93,69],[42,89,67],[85,91,98],[85,91,98],[85,91,98],[85,91,98],[84,91,98],[84,91,98],[84,91,98],[84,91,98],[84,90,98],[84,90,97],[43,89,67],[44,94,70],[44,96,68],[46,98,72],[43,94,67],[52,115,82],[42,88,64],[2,0,3],[76,77,76],[108,111,110],[108,111,111],[109,112,112],[118,122,120],[119,122,121],[108,111,110],[108,111,110],[108,111,110],[14,23,16],[18,32,21],[37,84,50],[46,102,63],[56,125,80],[71,150,101],[84,171,120],[119,124,135],[118,124,135],[118,124,135],[118,124,135],[118,124,135],[118,124,135],[118,124,135],[118,124,135],[118,124,135],[117,123,135],[29,56,35],[18,36,21],[18,35,20],[18,34,19],[18,35,19],[18,34,18],[18,32,18],[21,39,19],[112,115,116],[113,116,116],[113,116,117],[113,116,117],[113,116,117],[113,116,117],[113,116,117],[113,116,117],[112,115,116],[88,90,94],[88,90,94],[88,90,94],[88,89,94],[88,89,93],[96,96,98],[96,96,98],[97,96,99],[45,94,70],[44,94,71],[40,88,65],[42,90,68],[44,93,69],[109,109,109],[95,94,95],[95,95,95],[95,95,95],[95,95,95],[95,95,96],[119,118,117],[119,118,117],[119,118,117],[93,95,99],[93,95,100],[91,93,98],[88,90,94],[87,89,93],[89,91,95],[90,92,96],[88,90,93],[85,86,90],[84,85,88]];
const tintEl = $("tint"), BASE = [214, 216, 219];
let last = "";
function tintNow(){
  if (reel.paused || document.hidden || !reel.duration) return;
  const c0 = TINTS[Math.min(TINTS.length - 1, Math.floor(reel.currentTime * 4))]; if (!c0) return;
  const m = (c0[0] + c0[1] + c0[2]) / 3;             // keep the hue of the shot, never its darkness
  const c = c0.map((v, i) => Math.round(Math.max(170, Math.min(236, BASE[i] + (v - m) * 0.8))));
  const css = `rgb(${c.join(",")})`;
  if (css !== last){ last = css; tintEl.style.backgroundColor = css; }
}
if (!still) setInterval(tintNow, 250);

/* the top bar fills in, and the reel softens, once the page scrolls over it */
const topBar = document.querySelector(".top");
let wasSolid = null, wasSoft = null;
function onScroll(){
  const y = window.scrollY, solid = y > 8, soft = y > innerHeight * 0.4;
  if (solid !== wasSolid){ topBar.classList.toggle("solid", solid); wasSolid = solid; }
  if (soft !== wasSoft){ reel.classList.toggle("soft", soft); wasSoft = soft; }
}
window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
})();
