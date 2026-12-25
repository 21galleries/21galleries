/* 21 Cam: avatars.js (plain script; files share one global scope, loaded in order by index.html)
   Profile pictures that loop like a little 21 post: 2–21 photos packed side by side into one sprite sheet
   (400 px frames, and 96 px ones for small places), played with CSS steps (each photo holds, then jumps).
   `avatar` stays the still cover, used wherever a picture doesn't move. */
"use strict";

const AV_SPEEDS = [["slow", "Slow", 2.5], ["normal", "Normal", 4], ["fast", "Fast", 7]];
const AV_LOOP_NULL = { avatar_sprite: null, avatar_sprite_sm: null, avatar_frames: null, avatar_fps: null, avatar_bounce: false };
const isLoopAv = u => !!(u && u.avatar_sprite && u.avatar_frames > 1);
const avUrl = p => /^(blob|data):/.test(p) ? p : MEDIA + p;

/* the moving layer that sits on top of the still cover */
function avLoop(u, size, once){
  const n = u.avatar_frames, fps = +u.avatar_fps || 4, a = el("span", "avl" + (once ? " once run" : ""));
  a.style.backgroundImage = 'url("' + avUrl(size <= 48 && u.avatar_sprite_sm ? u.avatar_sprite_sm : u.avatar_sprite) + '")';
  a.style.backgroundSize = (n * 100) + "% 100%";
  a.style.animationDuration = (n / fps).toFixed(3) + "s";
  a.style.animationTimingFunction = "steps(" + n + ", jump-none)";
  if (u.avatar_bounce) a.style.animationDirection = "alternate";
  if (once) a.style.animationIterationCount = u.avatar_bounce ? "2" : "1";
  return once ? a : motionOn(a);
}

/* Tap a looping picture on a profile: it plays once, big */
function avViewer(u){
  sheet("@" + u.username, (card) => {
    const big = el("span", "av av-big"); big.setAttribute("role", "img"); big.setAttribute("aria-label", "@" + u.username + "'s profile picture, " + u.avatar_frames + " photos");
    const im = el("img"); im.alt = ""; im.src = avUrl(u.avatar); big.appendChild(im);
    const play = () => { const old = big.querySelector(".avl"); if (old) old.remove(); big.appendChild(avLoop(u, 280, true)); };
    play();
    const again = btn("btn", "Play again", play);
    card.append(big, again);
  });
}

/* ---------- making one ---------- */
const avBitmap = f => createImageBitmap(f).then(b => ({ img: b, w: b.width, h: b.height }), () => null);
async function avFiles(files){
  const list = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|gif)$/i.test(f.name));
  if (list.length > 21) toast("You picked " + list.length + " photos. Using the first 21.");
  const out = (await Promise.all(list.slice(0, 21).map(avBitmap))).filter(Boolean);
  if (out.length < list.slice(0, 21).length) toast("Some photos couldn't be opened. Try JPEG or PNG.");
  return out;
}

/* The strip + one circle crop for all of them (drag and pinch), a nudge for each photo, speed, loop or bounce, cover. */
function loopEditor(srcs, opts){
  opts = opts || {};
  return new Promise(resolve => {
    let out = null;
    sheet("Profile picture", (card, close, onClose) => {
      let raf = 0; onClose(() => { cancelAnimationFrame(raf); resolve(out); });
      let uid = 0;
      const items = srcs.map(s => ({ s, dx: 0, dy: 0, id: ++uid }));
      const st = { u: .5, v: .5, z: 1, sel: 0, cover: items[0].id, fps: opts.fps || 4, bounce: !!opts.bounce, mode: "all" };
      const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
      const box = it => { const w = it.s.w, h = it.s.h, b = Math.min(w, h), hf = b / 2 / st.z;
        const x = clamp(st.u * w + it.dx * b, hf, w - hf), y = clamp(st.v * h + it.dy * b, hf, h - hf); return [x - hf, y - hf, hf * 2]; };
      const drawTo = (ctx, it, S) => { const [sx, sy, sw] = box(it); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, S, S); ctx.drawImage(it.s.img, sx, sy, sw, sw, 0, 0, S, S); };

      card.appendChild(el("p", "", "Drag to move, pinch or scroll to zoom. The circle crop applies to every photo; switch to “This photo” to line one up."));
      const S = 600, crop = el("div", "crop av-crop"), cv = canvas(S, S), cx = cv.getContext("2d");
      crop.tabIndex = 0; crop.setAttribute("role", "img"); crop.appendChild(cv);
      const pv = canvas(160, 160), px = pv.getContext("2d"), pvw = el("div", "av-pv"); pv.setAttribute("aria-hidden", "true"); pvw.append(pv, el("small", "", "Preview"));
      const top = el("div", "av-top"); top.append(crop, pvw); card.appendChild(top);

      const mh = el("p", "seg-l av-mh"), mseg = el("div", "seg"); mh.id = "avMoveH"; mh.textContent = "Move"; mseg.setAttribute("role", "group"); mseg.setAttribute("aria-labelledby", "avMoveH");
      [["all", "All photos"], ["one", "This photo"]].forEach(([k, l]) => { const b = btn("", l, () => { st.mode = k; sync(); }); b.dataset.v = k; mseg.appendChild(b); });
      const zr = el("div", "zoomrow"), zl = el("label", "", "Zoom"), zi = el("input"); zi.type = "range"; zi.min = "100"; zi.max = "500"; zi.value = "100"; zi.id = "avZoom"; zl.htmlFor = "avZoom";
      zr.append(zl, zi);
      card.append(mh, mseg, zr);

      const sh = el("p", "seg-l"), strip = el("ol", "av-strip"); sh.id = "avStripH";
      strip.setAttribute("aria-labelledby", "avStripH");
      const cnt = el("span"); sh.append(cnt, document.createTextNode(" · drag to reorder, × to remove"));
      const coverB = btn("btn", "Use this photo as the cover", () => { st.cover = items[st.sel].id; sync(); announce("Cover set to photo " + (st.sel + 1)); });
      coverB.id = "avCoverB";
      card.append(sh, strip, coverB);

      const seg = (id, label, list, get, set) => { const h = el("p", "seg-l", label), s = el("div", "seg"); h.id = id; s.setAttribute("role", "group"); s.setAttribute("aria-labelledby", id);
        list.forEach(([k, l]) => { const b = btn("", l, () => { set(k); sync(); }); b.dataset.v = k; s.appendChild(b); }); s._sync = () => s.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === get()))); card.append(h, s); return s; };
      const spd = seg("avSpdH", "Speed", AV_SPEEDS.map(x => [x[0], x[1]]), () => (AV_SPEEDS.find(x => x[2] === st.fps) || AV_SPEEDS[1])[0], k => { st.fps = AV_SPEEDS.find(x => x[0] === k)[2]; });
      const pb = seg("avPbH", "Playback", [["loop", "Loop"], ["bounce", "Bounce"]], () => st.bounce ? "bounce" : "loop", k => { st.bounce = k === "bounce"; });

      const err = el("div", "err"); err.setAttribute("role", "alert");
      const row = el("div", "twobtn"), use = btn("btn solid", "Use these photos", async () => {
        if (items.length < 2){ err.textContent = "Pick at least 2 photos for a moving picture."; return; }
        use.disabled = true; use.textContent = "Making it…";
        try { out = await avBake(items, drawTo, st); close(); }
        catch (_){ err.textContent = "Couldn't make the picture. Try fewer photos."; use.disabled = false; use.textContent = "Use these photos"; }
      });
      use.id = "avUse";
      row.append(btn("btn", "Cancel", close), use); card.append(err, row);

      const thumbs = () => {
        strip.replaceChildren();
        items.forEach((it, i) => {
          const li = el("li", "av-th" + (i === st.sel ? " on" : "") + (it.id === st.cover ? " av-iscov" : "")); li.dataset.id = it.id;
          const t = btn("av-tb", "", () => { if (strip._dragged) return; st.sel = i; sync(); }, "Photo " + (i + 1) + (it.id === st.cover ? ", the cover" : "") + ". Arrow keys with Alt move it.");
          t.setAttribute("aria-pressed", String(i === st.sel));
          const tc = canvas(112, 112); drawTo(tc.getContext("2d"), it, 112); t.appendChild(tc);
          if (it.id === st.cover) t.appendChild(el("span", "av-cov", "Cover"));
          t.addEventListener("keydown", e => { if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return; e.preventDefault();
            const j = i + (e.key === "ArrowLeft" ? -1 : 1); if (j < 0 || j >= items.length) return;
            items.splice(j, 0, items.splice(i, 1)[0]); st.sel = j; sync(); strip.querySelectorAll(".av-tb")[j].focus(); announce("Moved to position " + (j + 1)); });
          dragable(t, li);
          const x = btn("av-x", "×", () => {
            if (items.length <= 2 && !opts.allowOne){ toast("A moving picture needs at least 2 photos."); return; }
            const gone = items.splice(i, 1)[0]; if (gone.id === st.cover && items.length) st.cover = items[0].id;
            st.sel = Math.min(st.sel, items.length - 1); sync(); announce("Photo removed. " + items.length + " left.");
          }, "Remove photo " + (i + 1));
          li.append(t, x); strip.appendChild(li);
        });
      };
      /* drag a thumbnail sideways to reorder: it follows the pointer, and the strip reorders when it's let go
         (nothing moves in the page mid-drag, so the browser never sees a stray click on the backdrop) */
      const dragable = (t, li) => {
        let sx = 0, on = false, id = null, to = -1;
        const move = e => {
          if (id !== e.pointerId) return;
          if (!on && Math.abs(e.clientX - sx) > 8){ on = true; strip._dragged = true; li.classList.add("drag"); }
          if (!on) return;
          e.preventDefault();
          li.style.transform = "translateX(" + (e.clientX - sx) + "px)";
          const others = [...strip.children].filter(l => l !== li);
          to = others.findIndex(l => { const r = l.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; }); if (to < 0) to = others.length;
          others.forEach((l, k) => l.classList.toggle("drop", k === to));
        };
        const end = e => {
          if (id !== e.pointerId) return; id = null;
          document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end);
          if (!on) return;
          li.classList.remove("drag"); li.style.transform = "";
          const from = items.findIndex(x => x.id === +li.dataset.id);
          if (to >= 0 && to !== from){ items.splice(to, 0, items.splice(from, 1)[0]); announce("Moved to position " + (to + 1)); }
          st.sel = items.findIndex(x => x.id === +li.dataset.id); sync(); setTimeout(() => { strip._dragged = false; }, 0);
        };
        t.addEventListener("pointerdown", e => { sx = e.clientX; on = false; id = e.pointerId; to = -1; strip._dragged = false;
          document.addEventListener("pointermove", move, { passive: false }); document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end); });
      };
      const draw = () => { const it = items[st.sel]; if (it) drawTo(cx, it, S); };
      const sync = () => {
        mseg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === st.mode)));
        spd._sync(); pb._sync(); thumbs(); draw();
        cnt.textContent = items.length + (items.length === 1 ? " photo" : " photos") + " · photo " + (st.sel + 1) + " selected";
        crop.setAttribute("aria-label", "Photo " + (st.sel + 1) + " of " + items.length + ". Arrow keys move " + (st.mode === "all" ? "all photos" : "this photo") + ", plus and minus zoom.");
        coverB.disabled = items[st.sel] && items[st.sel].id === st.cover;
      };
      /* move / zoom */
      const setZ = v => { st.z = Math.min(5, Math.max(1, v)); zi.value = String(Math.round(st.z * 100)); draw(); };
      zi.addEventListener("input", () => setZ(+zi.value / 100));
      const shift = (dxPx, dyPx) => {   // screen pixels → photo units
        const it = items[st.sel]; if (!it) return; const b = Math.min(it.s.w, it.s.h), per = (b / st.z) / crop.getBoundingClientRect().width;
        if (st.mode === "all"){ st.u -= dxPx * per / it.s.w; st.v -= dyPx * per / it.s.h; st.u = clamp(st.u, 0, 1); st.v = clamp(st.v, 0, 1); }
        else { it.dx = clamp(it.dx - dxPx * per / b, -.5, .5); it.dy = clamp(it.dy - dyPx * per / b, -.5, .5); }
        draw();
      };
      const pts = new Map(); let last = null;
      const snap = () => { const a = [...pts.values()]; if (a.length === 1) return { x: a[0].x, y: a[0].y, d: 0 }; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; };
      crop.addEventListener("pointerdown", e => { crop.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = snap(); e.preventDefault(); });
      crop.addEventListener("pointermove", e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const now = snap(); shift(now.x - last.x, now.y - last.y); if (now.d && last.d) setZ(st.z * now.d / last.d); last = now; });
      const up = e => { pts.delete(e.pointerId); last = pts.size ? snap() : null; if (!pts.size) thumbs(); };
      crop.addEventListener("pointerup", up); crop.addEventListener("pointercancel", up);
      crop.addEventListener("wheel", e => { e.preventDefault(); setZ(st.z * Math.exp(-e.deltaY * .0015)); }, { passive: false });
      crop.addEventListener("keydown", e => {
        const mv = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
        if (mv){ e.preventDefault(); shift(mv[0], mv[1]); thumbs(); }
        else if (e.key === "+" || e.key === "="){ e.preventDefault(); setZ(st.z * 1.1); }
        else if (e.key === "-"){ e.preventDefault(); setZ(st.z / 1.1); }
      });
      /* the little preview plays the loop the way it will look */
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const t0 = performance.now();
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const n = items.length; if (!n) return;
        let k = 0;
        if (!reduce && n > 1){ const seq = st.bounce ? [...Array(n).keys()].concat([...Array(n).keys()].reverse().slice(1, -1)) : [...Array(n).keys()];
          k = seq[Math.floor((performance.now() - t0) / 1000 * st.fps) % seq.length]; }
        else k = Math.max(0, items.findIndex(x => x.id === st.cover));
        px.save(); px.beginPath(); px.arc(80, 80, 80, 0, Math.PI * 2); px.clip(); drawTo(px, items[k], 160); px.restore();
      };
      sync(); tick();
      setTimeout(() => crop.focus({ preventScroll: true }), 60);
    });
  });
}

/* Pack the frames: 400 px sprite, 96 px sprite, and the cover at both sizes */
async function avBake(items, drawTo, st){
  const n = items.length, big = canvas(400 * n, 400), bx = big.getContext("2d"), sm = canvas(96 * n, 96), sx = sm.getContext("2d");
  const f = canvas(400, 400), fx = f.getContext("2d"); fx.imageSmoothingQuality = "high"; sx.imageSmoothingQuality = "high";
  items.forEach((it, i) => { drawTo(fx, it, 400); bx.drawImage(f, i * 400, 0); sx.drawImage(f, 0, 0, 400, 400, i * 96, 0, 96, 96); });
  const ci = Math.max(0, items.findIndex(x => x.id === st.cover)), cov = canvas(400, 400), covS = canvas(96, 96);
  cov.getContext("2d").drawImage(big, ci * 400, 0, 400, 400, 0, 0, 400, 400);
  const cs = covS.getContext("2d"); cs.imageSmoothingQuality = "high"; cs.drawImage(cov, 0, 0, 96, 96);
  const [sprite, spriteSm, cover, coverSm] = await Promise.all([toBlob(big, "image/jpeg", .84), toBlob(sm, "image/jpeg", .86), toBlob(cov, "image/jpeg", .9), toBlob(covS, "image/jpeg", .86)]);
  return { kind: "loop", sprite, spriteSm, cover, coverSm, n, fps: st.fps, bounce: st.bounce, url: URL.createObjectURL(sprite), coverUrl: URL.createObjectURL(cover) };
}
const avRevoke = p => { if (p && typeof p === "object"){ if (p.url) URL.revokeObjectURL(p.url); if (p.coverUrl) URL.revokeObjectURL(p.coverUrl); } };

/* ---------- Shoot with 21 Cam: the normal camera in a profile-picture mode ---------- */
let AVCAM = null;
function shootAvatar(){
  return new Promise(resolve => {
    AVCAM = { resolve, back: location.hash || "#me" };
    cam.facing = "user";
    if (location.hash === "#camera") route(); else go("camera");
  });
}
function avCamUI(){ $("cam").classList.toggle("avmode", !!AVCAM); const h = $("avGuide"); if (h) h.hidden = !AVCAM; }
/* called by shoot() when the 21 photos are in: put the look on them, then hand them to the editor */
async function avCamDone(frames){
  const job = AVCAM; AVCAM = null;
  const out = frames.map((f, i) => { const c = canvas(W, H); render(c.getContext("2d"), f.c, S, frameOpts(i, f, S)); return { img: c, w: W, h: H }; });
  cam.busy = false; closeCam(); avCamUI();
  history.back();
  job.resolve(out);
}
function avCamCancel(){ if (!AVCAM) return; const job = AVCAM; AVCAM = null; avCamUI(); job.resolve(null); }

/* ---------- Edit profile → Profile picture ---------- */
function avatarSection(setup, close, reopen, start){
  let pend = start || null;   // { kind: "one", blob, url } | { kind: "loop", ... } | "remove"
  const wrap = el("div", "ep-av"), slot = el("span"), opts = el("div", "opts av-opts");
  const many = el("input"), one = el("input");
  many.type = one.type = "file"; many.accept = one.accept = "image/*"; many.multiple = true; many.hidden = one.hidden = true; many.id = "avMany"; one.id = "avOne";
  const setPend = p => { if (pend && pend !== "remove") { avRevoke(pend); if (pend.url && pend.kind === "one") URL.revokeObjectURL(pend.url); } pend = p; show(); };
  many.addEventListener("change", async () => {
    const files = many.files ? [...many.files] : []; many.value = "";
    if (!files.length) return;
    if (files.length === 1){ const blob = await cropPhoto(files[0]); if (blob) setPend({ kind: "one", blob, url: URL.createObjectURL(blob) }); return; }
    const srcs = await avFiles(files); if (srcs.length < 2) return;
    const r = await loopEditor(srcs); if (r) setPend(r);
  });
  one.addEventListener("change", async () => { const f = one.files && one.files[0]; one.value = ""; const blob = await cropPhoto(f); if (blob) setPend({ kind: "one", blob, url: URL.createObjectURL(blob) }); });
  const bMany = btn("link", "Pick photos", () => many.click(), "Pick photos: choose 2 to 21 to make a moving picture");
  const bShoot = btn("link", "Shoot with the camera", async () => {
    close();   // the camera takes the whole screen; Edit profile comes back afterwards with the result
    const frames = await shootAvatar();
    const r = frames ? await loopEditor(frames) : null;
    reopen(r);
  });
  const bOne = btn("link", "One photo", () => one.click()), bRm = btn("link", "Remove photo", () => setPend("remove"));
  opts.append(bMany, bShoot, bOne, bRm);
  wrap.append(el("h3", "", "Profile picture"), slot, opts, many, one);
  const show = () => {
    const has = pend === "remove" ? false : !!(pend || me.avatar);
    let av;
    if (pend && pend.kind === "one"){ av = el("span", "av"); av.style.width = av.style.height = "88px"; const im = el("img"); im.src = pend.url; im.alt = ""; av.appendChild(im); }
    else if (pend && pend.kind === "loop") av = avatarEl({ username: me.username, avatar: pend.coverUrl, avatar_sprite: pend.url, avatar_sprite_sm: pend.url, avatar_frames: pend.n, avatar_fps: pend.fps, avatar_bounce: pend.bounce }, 88, { anim: true });
    else av = avatarEl(pend === "remove" ? { username: me.username } : me, 88, { anim: true });
    av.id = "epAv"; slot.replaceChildren(av); bRm.hidden = !has;
    const what = pend && pend.kind === "loop" ? "Moving picture, " + pend.n + " photos (not saved yet)" : isLoopAv(me) && !pend ? "Moving picture, " + me.avatar_frames + " photos" : "";
    slot.title = what; av.setAttribute("aria-hidden", "false"); av.setAttribute("role", "img"); av.setAttribute("aria-label", what || (has ? "Your profile photo" + (pend ? " (not saved yet)" : "") : "No profile photo"));
  };
  show();
  return {
    el: wrap,
    get pend(){ return pend; },
    cleanup(){ if (pend && pend !== "remove"){ avRevoke(pend); if (pend.kind === "one" && pend.url) URL.revokeObjectURL(pend.url); } motionOff(wrap); },
    /* upload the new files and fill in the row; `put` collects uploaded paths so they can be removed if saving fails */
    async commit(row, put){
      if (!pend) return;
      if (pend === "remove"){ Object.assign(row, { avatar: null }, AV_LOOP_NULL); return; }
      const base = me.id + "/avatar-" + Date.now().toString(36);
      const up = async (p, b) => { const { error } = await sb.storage.from("cam").upload(p, b, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
        if (error) throw new Error("Couldn't upload the photo. " + error.message); put.push(p); };
      if (pend.kind === "one"){
        await up(base + ".jpg", pend.blob); await up(smallAv(base + ".jpg"), await smallCopy(pend.blob));
        Object.assign(row, { avatar: base + ".jpg" }, AV_LOOP_NULL); return;
      }
      await up(base + ".jpg", pend.cover); await up(smallAv(base + ".jpg"), pend.coverSm);
      await up(base + "-sprite.jpg", pend.sprite); await up(base + "-sprite-s.jpg", pend.spriteSm);
      Object.assign(row, { avatar: base + ".jpg", avatar_sprite: base + "-sprite.jpg", avatar_sprite_sm: base + "-sprite-s.jpg", avatar_frames: pend.n, avatar_fps: pend.fps, avatar_bounce: pend.bounce });
    },
    /* the files of the picture being replaced or removed */
    oldFiles(){ return pend ? [me.avatar, me.avatar && smallAv(me.avatar), me.avatar_sprite, me.avatar_sprite_sm].filter(Boolean) : []; }
  };
}
