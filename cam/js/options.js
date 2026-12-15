/* 21 Cam: options.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   "More options" when posting: cover frame, playback, border, tagged people, place, comments and likes, alt text.
   All optional; left alone, a post is exactly what it was before. Authors change everything but the border later
   from the post's ⋯ menu, "Edit post".
   =================================================================== */
const BORDERS = [["none", "None"], ["print", "White print border"], ["film", "Black film border"]];
const PLAYS = [["loop", "Loop", "Loop: plays forward, then starts over"], ["bounce", "Bounce", "Bounce: plays forward, then backward"], ["once", "Play once", "Play once: stops on the last photo; tap to play it again"]];
const TAG_MAX = 5;
function playOf(){ return P.once ? "once" : P.bounce ? "bounce" : "loop"; }
function setPlay(v){ P.bounce = v === "bounce"; P.once = v === "once"; }

/* The border is drawn into every frame, so it's in the sprite sheet, the cover and the saved video too. */
function drawBorder(ctx, kind, n, dx, dy){
  if (!kind || kind === "none") return;
  ctx.save(); ctx.translate(dx || 0, dy || 0);
  if (kind === "print"){   // a thin white mat, a little deeper at the bottom, like a print
    const s = 22, b = 52; ctx.fillStyle = "#f3f3f1";
    ctx.fillRect(0, 0, W, s); ctx.fillRect(0, H - b, W, b); ctx.fillRect(0, 0, s, H); ctx.fillRect(W - s, 0, s, H);
    ctx.fillStyle = "rgba(0,0,0,.08)"; ctx.fillRect(s, s, W - 2 * s, 1); ctx.fillRect(s, s, 1, H - s - b);
  } else {                 // a thin black film frame with tiny frame numbers in the corners
    const s = 16, t = 30; ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, t); ctx.fillRect(0, H - t, W, t); ctx.fillRect(0, 0, s, H); ctx.fillRect(W - s, 0, s, H);
    const no = String(n).padStart(2, "0");
    ctx.fillStyle = "#9a9a9a"; ctx.font = "600 15px Inter, sans-serif"; ctx.textBaseline = "middle";
    ctx.textAlign = "left"; ctx.fillText("▸ " + no, s + 6, H - t / 2);
    ctx.textAlign = "right"; ctx.fillText(no + "A", W - s - 6, H - t / 2); ctx.fillText("21", W - s - 6, t / 2);
  }
  ctx.restore();
}

/* ---------- the review screen ---------- */
function moreReset(){
  ED.cover = 0; ED.border = "none"; ED.tags = []; ED.loc = ""; ED.comOff = false; ED.hideLikes = false; ED.alt = "";
  if (!ED.sq) P.once = false;
  const t = $("rvMoreT"); if (t){ t.setAttribute("aria-expanded", "false"); $("rvMore").hidden = true; }
  ["rvLoc", "rvAlt"].forEach(id => { const i = $(id); if (i) i.value = ""; });
  ["rvComOff", "rvHideLikes"].forEach(id => { const i = $(id); if (i) i.checked = false; });
  moreUI();
}
function moreUI(){
  if (!$("rvMore")) return;
  const sq = !!ED.sq;   // a 21² plays and is framed like the original
  $("rvCoverBox").hidden = sq; $("rvBorderBox").hidden = sq; $("rvModeBox").hidden = sq;
  fillCover(); fillBorder(); fillTags();
}
function fillCover(){
  const row = $("rvCover"); if (!row || !rv.frames) return;
  const n = rv.frames.length; if (ED.cover >= n) ED.cover = 0;
  row.replaceChildren(...rv.frames.map((f, i) => {
    const c = canvas(48, 60), x = c.getContext("2d");
    if (f.c) x.drawImage(f.c, 0, 0, W, H, 0, 0, 48, 60); else { x.fillStyle = "#000"; x.fillRect(0, 0, 48, 60); }
    const b = btn("cov", "", () => { ED.cover = i; fillCover(); announce("Cover: photo " + (i + 1)); }, "Photo " + (i + 1) + " as the cover");
    b.setAttribute("aria-pressed", String(ED.cover === i)); b.append(c, el("span", "", String(i + 1).padStart(2, "0")));
    return b;
  }));
}
function fillBorder(){
  const seg = $("rvBorder"); if (!seg) return;
  seg.replaceChildren(...BORDERS.map(([k, name]) => { const b = btn("", name, () => { ED.border = k; fillBorder(); edTouch(); });
    b.setAttribute("aria-pressed", String(ED.border === k)); return b; }));
}
function fillTags(){
  const box = $("rvTags"); if (!box) return;
  box.replaceChildren(...ED.tags.map(u => { const c = btn("chip tagc", "@" + u.username + " ×", () => { ED.tags = ED.tags.filter(x => x.id !== u.id); fillTags(); announce("Untagged @" + u.username); }, "Remove @" + u.username);
    return c; }));
  if (ED.tags.length < TAG_MAX) box.appendChild(btn("chip", ED.tags.length ? "Tag someone else" : "Tag people", async () => { if (!(await needMe("Sign up to tag people."))) return; pickPerson("Tag someone", u => {
    if (ED.tags.some(x => x.id === u.id) || (me && u.id === me.id)) return;
    ED.tags.push({ id: u.id, username: u.username }); fillTags(); announce("Tagged @" + u.username);
  }); }));
  $("rvTagsN").textContent = ED.tags.length ? ED.tags.length + " of " + TAG_MAX : "Up to " + TAG_MAX + ". They get a notification and can remove themselves.";
}
/* what the post insert adds (the database tidies and checks it again) */
function moreRow(n){
  const sq = !!ED.sq;
  return { cover_frame: sq ? null : Math.min(ED.cover || 0, n - 1), playback: sq ? undefined : playOf(), border: sq ? "none" : ED.border,
    location: ($("rvLoc").value || "").trim().slice(0, 40) || null, comments_off: $("rvComOff").checked, hide_likes: $("rvHideLikes").checked,
    alt_text: ($("rvAlt").value || "").trim().slice(0, 300) || null };
}
async function tagsAfterPost(postId){
  if (!ED.tags.length) return;
  const { error } = await sb.from("cam_post_tags").insert(ED.tags.map(u => ({ post_id: postId, user_id: u.id })));
  if (error) toast(/up to/.test(error.message) ? error.message : "Posted, but couldn't tag everyone.");
}
(function moreSetup(){
  const panel = document.querySelector("#review .rv-panel"), cap = panel && panel.querySelector(".rv-cap"); if (!cap) return;
  const t = btn("rv-more-t", "More options", () => { const on = t.getAttribute("aria-expanded") !== "true"; t.setAttribute("aria-expanded", String(on)); box.hidden = !on; if (on) moreUI(); });
  t.id = "rvMoreT"; t.setAttribute("aria-expanded", "false"); t.setAttribute("aria-controls", "rvMore");
  const box = el("div", "rv-more"); box.id = "rvMore"; box.hidden = true;
  const sec = (id, title, ...kids) => { const d = el("div", "rv-opt"); d.id = id + "Box"; const h = el("h3", "", title); h.id = id + "H"; d.append(h, ...kids); return d; };
  const cov = el("div", "cov-row"); cov.id = "rvCover"; cov.setAttribute("role", "group"); cov.setAttribute("aria-labelledby", "rvCoverH");
  const covBox = sec("rvCover", "Cover frame", el("p", "rv-note", "The still shown in profile grids and previews."), cov);
  // Playback moves here from beside Speed, and gains "Play once"
  const mode = $("rvMode"), modeOld = mode.parentNode; mode.setAttribute("aria-labelledby", "rvModeBoxH"); const modeBox = sec("rvModeBox", "Playback", mode); modeBox.id = "rvModeBox"; modeOld.remove();
  const bd = el("div", "seg"); bd.id = "rvBorder"; bd.setAttribute("role", "group"); bd.setAttribute("aria-labelledby", "rvBorderH");
  const bdBox = sec("rvBorder", "Border", bd, el("p", "rv-note", "Drawn into every photo, so it shows everywhere, in the saved video too. It can't be changed after posting."));
  const tg = el("div", "chips tag-row"); tg.id = "rvTags"; const tn = el("p", "rv-note"); tn.id = "rvTagsN";
  const tgBox = sec("rvTagsS", "Tag people", tg, tn);
  const loc = el("input"); loc.id = "rvLoc"; loc.maxLength = 40; loc.placeholder = "Add a place (optional)"; loc.autocomplete = "off"; loc.setAttribute("aria-labelledby", "rvLocBoxH");
  const locBox = sec("rvLocBox", "Location", loc, el("p", "rv-note", "Just the name you type, e.g. Venice Beach. Never your GPS location."));
  const ck = (id, text) => { const w = el("label", "check"), i = el("input"); i.type = "checkbox"; i.id = id; w.append(i, el("span", "", text)); return w; };
  const clBox = sec("rvCl", "Comments and likes", ck("rvComOff", "Turn off comments"), ck("rvHideLikes", "Hide the like count from others (you still see it, and who liked it)"));
  const alt = el("textarea"); alt.id = "rvAlt"; alt.maxLength = 300; alt.placeholder = "Describe the post for people using screen readers (optional)"; alt.setAttribute("aria-labelledby", "rvAltBoxH");
  const altBox = sec("rvAltBox", "Alt text", alt);
  box.append(covBox, modeBox, bdBox, tgBox, locBox, clBox, altBox);
  cap.after(t, box);
})();

/* ---------- Edit post (⋯ menu): everything but the border ---------- */
function editPost(p, art){
  sheet("Edit post", (card, close) => {
    const st = { cover: p.cover_frame == null ? 0 : p.cover_frame, play: p.playback || (p.bounce ? "bounce" : "loop"), tags: (p.tags || []).filter(t => t.who).map(t => ({ id: t.user_id, username: t.who.username })) };
    const sq = isSq(p), loop = p.kind === "loop";
    const h = (t, id) => { const x = el("h3", "ed-h", t); if (id) x.id = id; return x; };
    if (loop && !sq){
      card.appendChild(h("Cover frame", "epCovH"));
      const row = el("div", "cov-row"); row.setAttribute("role", "group"); row.setAttribute("aria-labelledby", "epCovH"); card.appendChild(row);
      const im = new Image(); im.crossOrigin = "anonymous";
      const fill = () => row.replaceChildren(...[...Array(p.frames || N).keys()].map(i => {
        const c = canvas(48, 60); if (im.complete && im.naturalWidth) c.getContext("2d").drawImage(im, (i % SX) * W, Math.floor(i / SX) * H, W, H, 0, 0, 48, 60);
        const b = btn("cov", "", () => { st.cover = i; fill(); }, "Photo " + (i + 1) + " as the cover"); b.setAttribute("aria-pressed", String(st.cover === i)); b.append(c, el("span", "", String(i + 1).padStart(2, "0"))); return b; }));
      im.onload = fill; im.src = MEDIA + p.path; fill();
      card.appendChild(h("Playback", "epPlH"));
      const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", "epPlH"); card.appendChild(seg);
      const fillP = () => seg.replaceChildren(...PLAYS.map(([k, name, say]) => { const b = btn("", name, () => { st.play = k; fillP(); }, say); b.setAttribute("aria-pressed", String(st.play === k)); return b; }));
      fillP();
    }
    card.appendChild(h("Tag people"));
    const tg = el("div", "chips tag-row"); card.appendChild(tg);
    const fillT = () => { tg.replaceChildren(...st.tags.map(u => btn("chip tagc", "@" + u.username + " ×", () => { st.tags = st.tags.filter(x => x.id !== u.id); fillT(); }, "Remove @" + u.username)));
      if (st.tags.length < TAG_MAX) tg.appendChild(btn("chip", "Tag people", () => pickPerson("Tag someone", u => { if (!st.tags.some(x => x.id === u.id) && u.id !== p.user_id){ st.tags.push({ id: u.id, username: u.username }); fillT(); } }))); };
    fillT();
    const fld = (label, node) => { const f = el("div", "field"), l = el("label", "", label); node.id = "ep" + Math.random().toString(36).slice(2, 7); l.htmlFor = node.id; f.append(l, node); card.appendChild(f); return node; };
    const loc = fld("Location", el("input")); loc.maxLength = 40; loc.value = p.location || ""; loc.placeholder = "e.g. Venice Beach";
    const cks = (text, on) => { const w = el("label", "check"), i = el("input"); i.type = "checkbox"; i.checked = !!on; w.append(i, el("span", "", text)); card.appendChild(w); return i; };
    const co = cks("Turn off comments", p.comments_off), hl = cks("Hide the like count from others", p.hide_likes);
    const alt = fld("Alt text", el("textarea")); alt.maxLength = 300; alt.value = p.alt_text || ""; alt.placeholder = "Describe the post for people using screen readers";
    const err = el("p", "err"); err.setAttribute("role", "alert"); card.appendChild(err);
    const row = el("div", "twobtn"); const save = btn("btn solid", "Save"); row.append(btn("btn", "Cancel", close), save); card.appendChild(row);
    save.addEventListener("click", async () => {
      save.disabled = true; err.textContent = "";
      try {
        const up = { location: loc.value.trim().slice(0, 40) || null, comments_off: co.checked, hide_likes: hl.checked, alt_text: alt.value.trim().slice(0, 300) || null };
        let oldPoster = null;
        if (loop && !sq){
          up.playback = st.play;
          if (st.cover !== (p.cover_frame == null ? 0 : p.cover_frame)){
            // a new cover: drawn from the post's own photos and saved as a new file
            up.cover_frame = st.cover;
            const im = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't load the photos.")); i.src = MEDIA + p.path; });
            const c = canvas(W, H); c.getContext("2d").drawImage(im, (st.cover % SX) * W, Math.floor(st.cover / SX) * H, W, H, 0, 0, W, H);
            const path = me.id + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + "-cover.jpg";
            const { error } = await sb.storage.from("cam").upload(path, await toBlob(c, "image/jpeg", .88), { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
            if (error) throw new Error("Couldn't save the cover.");
            up.poster = path; oldPoster = p.poster;
          }
        }
        const { error } = await sb.from("cam_posts").update(up).eq("id", p.id);
        if (error){ if (up.poster) sb.storage.from("cam").remove([up.poster]); throw new Error(error.message); }
        if (oldPoster && oldPoster.startsWith(me.id + "/")) sb.storage.from("cam").remove([oldPoster]);
        const had = (p.tags || []).map(t => t.user_id), want = st.tags.map(u => u.id);
        const add = want.filter(id => !had.includes(id)), drop = had.filter(id => !want.includes(id));
        if (drop.length) await sb.from("cam_post_tags").delete().eq("post_id", p.id).in("user_id", drop);
        if (add.length){ const { error: te } = await sb.from("cam_post_tags").insert(add.map(id => ({ post_id: p.id, user_id: id }))); if (te) toast(/up to/.test(te.message) ? te.message : "Couldn't tag everyone."); }
        Object.assign(p, up, { bounce: up.playback ? up.playback === "bounce" : p.bounce,
          tags: st.tags.map(u => ({ user_id: u.id, who: Object.assign({ username: u.username }, ((p.tags || []).find(t => t.user_id === u.id) || {}).who) })) });
        close(); toast("Saved");
        if (art && art.isConnected){ const n = postCard(p, art._single); art.replaceWith(n); }
      } catch (e){ err.textContent = e.message || "Couldn't save."; save.disabled = false; }
    });
  });
}
async function untagMe(p, art){
  const { error } = await sb.from("cam_post_tags").delete().eq("post_id", p.id).eq("user_id", me.id);
  if (error) return toast("Couldn't remove your tag.");
  p.tags = (p.tags || []).filter(t => t.user_id !== me.id); toast("Your tag is removed");
  if (art && art.isConnected) art.replaceWith(postCard(p, art._single));
}

/* ---------- places: tapping a post's place shows the posts with the same place ---------- */
function placeLine(p){
  const d = el("div", "p-loc");
  d.appendChild(btn("link", p.location, () => go("place/" + encodeURIComponent(p.location)), "Place: " + p.location + ". See posts from here"));
  return d;
}
async function renderPlace(name){
  const main = clearMain();
  const head = el("div", "dm-head"); head.appendChild(el("h1", "", name)); main.appendChild(head);
  main.appendChild(el("p", "lede", "Posts from this place"));
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); main.appendChild(ld);
  const pat = name.replace(/[\\%_]/g, c => "\\" + c);
  const { data, error } = await sb.from("cam_posts").select(COLS).ilike("location", pat).eq("hidden", false).order("created_at", { ascending: false }).limit(60);
  if (!main.contains(ld)) return;
  if (error){ ld.textContent = "Couldn't load these posts."; return; }
  ld.remove();
  if (!data.length){ const e = el("div", "empty"); e.appendChild(el("p", "", "No posts from here yet.")); main.appendChild(e); return; }
  await Promise.all([markLiked(data.map(d => d.id)), markFollowing(data.map(d => d.user_id)), markReposted(data.map(d => d.id))]);
  data.forEach(p => main.appendChild(postCard(p)));
}

/* ---------- Top today: the database picks it; Explore pins it first ---------- */
async function loadTop(idOnly){
  const { data, error } = await sb.rpc("cam_top_today");
  const r = !error && data && data[0]; if (!r) return idOnly ? null : [];
  if (idOnly) return { id: r.post_id, top_day: r.day };
  const { data: p } = await sb.from("cam_posts").select(COLS).eq("id", r.post_id).maybeSingle();
  return p ? [Object.assign(p, { top_day: r.day })] : [];
}
function topDay(d){ return new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }); }
function topLine(p, single){
  const d = el("div", "p-top"), m = el("span", "top-mark", "Top today");
  d.appendChild(m); if (single) d.append(" · " + topDay(p.top_day));
  d.setAttribute("aria-label", "Top today on 21 Cam" + (single ? ", " + topDay(p.top_day) : ""));
  return d;
}
