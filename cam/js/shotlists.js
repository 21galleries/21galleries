/* 21 Cam: shotlists.js (plain script; files share one global scope, loaded in order by index.html)
   Shot lists: 21 writes a title and 3 to 7 shots ("Window", "Coffee", "Shoes"). Explore shows the running one.
   "Shoot it" opens the camera in shot list mode: the 21 photos are shared equally between the shots, and the
   camera waits before each new shot. The post gets a title card for each shot and ends with
   "Shot list by @21galleries". Entries carry shot_list_id; 21 picks favourites from the dashboard.
   Lists and picks are written only by the dashboard (through the moderate function). */
"use strict";

const SHOT_COLS = "id, title, shots, starts_at, ends_at";
const SHL = { cur: undefined, at: 0, list: null };   // cur: the running list (cached a minute); list: the one you're shooting
async function curShotList(force){
  if (!force && SHL.cur !== undefined && Date.now() - SHL.at < 60000) return SHL.cur;
  const { data, error } = await sb.from("cam_shot_lists").select(SHOT_COLS).gt("ends_at", new Date().toISOString())
    .order("starts_at", { ascending: false }).limit(1);
  if (error) return SHL.cur || null;
  SHL.cur = (data && data[0]) || null; SHL.at = Date.now();
  return SHL.cur;
}
const shotsOf = l => (Array.isArray(l && l.shots) ? l.shots : []).map(s => String(s));
/* how many photos each shot gets: 21 shared as equally as possible (3 shots: 7, 7, 7; 4 shots: 6, 5, 5, 5) */
function shotSizes(k, n){ n = n || N; const out = []; for (let j = 0; j < k; j++) out.push(Math.floor(n / k) + (j < n % k ? 1 : 0)); return out; }
function shotStarts(k, n){ const s = shotSizes(k, n), out = []; let a = 0; s.forEach(x => { out.push(a); a += x; }); return out; }

/* ---------- the camera: shot list mode ---------- */
function shootShotList(l){
  if (!l) return;
  SHL.list = l; hit("cam_shotlist_open", "shoot");
  go("camera"); setTimeout(shotCamUI, 60);
}
function shotActive(){ return !!SHL.list && !AVCAM && !SQ && !REMIX; }
function shotCamUI(){
  const bar = $("camShot"); if (!bar) return;
  if (!shotActive()){ bar.hidden = true; return; }
  if (SH.mode !== "auto" || SH.layout !== "single" || SH.pass){ SH.mode = "auto"; SH.layout = "single"; SH.pass = false; if (typeof syncOptsBtn === "function") syncOptsBtn(); if (typeof smUI === "function") smUI(); }
  const l = SHL.list, s = shotsOf(l);
  bar.replaceChildren(el("span", "shot-k", "Shot list"), el("b", "", l.title), el("span", "shot-n", s.length + " shots · " + shotSizes(s.length).join(", ") + " photos"));
  const x = btn("icon-btn", "", () => { SHL.list = null; shotCamUI(); announce("Shot list mode off"); }, "Leave shot list mode"); x.appendChild(icon(IC.close)); bar.appendChild(x);
  bar.hidden = false;
}
/* during the 21 photos: after the last photo of a shot, wait for the next one */
function shotBreak(i){ if (!shotActive()) return false; const st = shotStarts(shotsOf(SHL.list).length); return st.includes(i + 1); }
function shotFirst(){ if (!shotActive()) return; const s = shotsOf(SHL.list); announce("Shot 1 of " + s.length + ": " + s[0]); shotPill("Shot 1 of " + s.length + ": " + s[0]); }
function shotPill(t){ const p = $("camHint"); if (!p) return; p.textContent = t; p.hidden = false; }
function shotPause(run, i){
  const s = shotsOf(SHL.list), j = shotStarts(s.length).indexOf(i + 1);
  return new Promise(resolve => {
    const card = $("shotCard"); card.hidden = false;
    card.querySelector(".sc-n").textContent = "Shot " + (j + 1) + " of " + s.length;
    card.querySelector(".sc-t").textContent = s[j];
    const go_ = card.querySelector(".sc-go"), no = card.querySelector(".sc-no");
    let done = false;
    const end = ok => { if (done) return; done = true; card.hidden = true; go_.onclick = no.onclick = null; clearInterval(t); if (ok) shotPill("Shot " + (j + 1) + " of " + s.length + ": " + s[j]); resolve(ok); };
    go_.onclick = () => end(true); no.onclick = () => { run.cancel = true; run.why = "Cancelled. Nothing was kept."; end(false); };
    const t = setInterval(() => { if (run.cancel || $("cam").hidden) end(false); }, 200);
    announce("Next: shot " + (j + 1) + " of " + s.length + ", " + s[j] + ". Press Ready."); setTimeout(() => go_.focus(), 60);
  });
}

/* ---------- the review: a title card before each shot, and the credit at the end ---------- */
function shotEntryId(){ return ED && ED.shot ? ED.shot.id : null; }
function shotCards(i){   // the cards that go before photo i (and after the last one: the credit)
  const l = ED && ED.shot; if (!l) return [];
  const s = shotsOf(l), st = shotStarts(s.length, ED.items.length), j = st.indexOf(i), out = [];
  const card = text => ({ title: true, text, c: null, faces: [], hearts: [], when: ED.items[0] ? ED.items[0].f.when : new Date(), hold: 3 });
  if (i === 0) out.push(card(l.title));
  if (j >= 0 && i < ED.items.length) out.push(card((j + 1) + ". " + s[j]));
  if (i === ED.items.length) out.push(card("Shot list by @21galleries"));
  return out;
}
function shotReviewUI(){
  const box = $("rvShot"); if (!box) return;
  const l = ED && ED.shot; box.hidden = !l; if (!l) return;
  if (!ED.cover && typeof fillCover === "function"){ ED.cover = 1; fillCover(); }   // the cover is the first photo, not the title card
  box.replaceChildren(el("p", "", "Entry for the shot list "), el("b", "", l.title));
  box.firstChild.append(box.lastChild);
  box.appendChild(btn("link", "Don't enter", () => { ED.shot = null; if (ED.cover === 1) ED.cover = 0; edBuild(); shotReviewUI(); if (typeof destUI === "function") destUI(); if (typeof premUI === "function") premUI(); announce("Not entered. The title cards are gone."); }, "Don't enter the shot list: remove the title cards"));
}

/* ---------- a post's line: "Shot list: <title>" ---------- */
function shotLine(p){
  const l = Array.isArray(p.shot) ? p.shot[0] : p.shot; if (!l) return null;
  const line = el("div", "p-pick shot-line");
  line.appendChild(btn("link", "Shot list: " + l.title, () => go("shots/" + l.id), "Shot list: " + l.title + ". See the entries"));
  return line;
}

/* ---------- the banner on Explore ---------- */
function shotBanner(){
  const box = el("div", "pr-ban shot-ban"); box.hidden = true;
  curShotList().then(l => {
    if (!l || !document.contains(box)) return;
    const s = shotsOf(l);
    const t = btn("pr-ban-t", "", () => go("shots/" + l.id), "Shot list: " + l.title + ", " + s.length + " shots. Ends " + dayName(l.ends_at) + ". See the entries");
    t.append(el("span", "pr-ban-k", "Shot list"), el("span", "pr-ban-n", l.title), el("span", "pr-ban-e", s.length + " shots · ends " + dayName(l.ends_at)));
    box.append(t, btn("btn fbtn solid", "Shoot it", () => shootShotList(l), "Shoot it: " + l.title));
    box.hidden = false;
  });
  return box;
}

/* ---------- the page: #shots (the running list) and #shots/<id> ---------- */
async function renderShotList(id){
  const main = clearMain();
  main.appendChild(el("h1", "vh", "Shot list"));
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); main.appendChild(ld);
  let l = null;
  if (id){ const { data } = await sb.from("cam_shot_lists").select(SHOT_COLS).eq("id", id).maybeSingle(); l = data; }
  else l = await curShotList(true);
  hit("cam_shotlist_open", "page");
  const { data: past } = await sb.from("cam_shot_lists").select(SHOT_COLS).lt("ends_at", new Date().toISOString()).order("starts_at", { ascending: false }).limit(20);
  if (!main.contains(ld)) return;
  ld.remove();
  if (!l){
    const e = el("div", "empty"); e.append(el("h2", "", id ? "This shot list isn't here." : "No shot list right now"), el("p", "", "21 posts a shot list now and then: a few shots to fill with your 21 photos."));
    e.appendChild(btn("btn", "See the feed", () => go("feed"))); main.appendChild(e); return;
  }
  const running = new Date(l.starts_at).getTime() <= Date.now() && new Date(l.ends_at).getTime() > Date.now();
  const head = el("section", "pr-head shot-head");
  head.append(el("p", "pr-k", running ? "Shot list" : "Shot list · ended"), el("h1", "", l.title), el("p", "shot-by", "Shot list by @21galleries"));
  const ol = el("ol", "shot-list"); const sz = shotSizes(shotsOf(l).length);
  shotsOf(l).forEach((s, j) => { const li = el("li"); li.append(el("span", "", s), el("span", "shot-ph", sz[j] + " photos")); ol.appendChild(li); });
  head.append(ol, el("p", "pr-when", promptDates(l) + (running ? " · ends " + dayName(l.ends_at) : " · ended")));
  if (running) head.appendChild(btn("btn solid", "Shoot it", () => shootShotList(l), "Shoot it: " + l.title));
  main.appendChild(head);
  const [{ data: pk }, { data: ents }] = await Promise.all([
    sb.from("cam_shot_picks").select("post_id, created_at").eq("shot_list_id", l.id).order("created_at", { ascending: false }).limit(30),
    sb.from("cam_posts").select(TILE_COLS).eq("shot_list_id", l.id).eq("hidden", false).order("created_at", { ascending: false }).limit(90)
  ]);
  if (!document.contains(head)) return;
  const sec = (title, sfx) => { const s = el("section", "pr-sec"), h = el("h2", "", title); h.id = "shS" + sfx; s.setAttribute("aria-labelledby", h.id); s.appendChild(h); main.appendChild(s); return s; };
  const pickIds = (pk || []).map(x => x.post_id), byId = new Map((ents || []).map(p => [p.id, p])), picks = pickIds.map(i => byId.get(i)).filter(Boolean);
  if (picks.length){ const s = sec("Picked by 21", "p"); s.appendChild(postGrid(picks)); }
  const s = sec(ents && ents.length ? "Entries · " + ents.length + (ents.length === 90 ? "+" : "") : "Entries", "e");
  if (ents && ents.length) s.appendChild(postGrid(ents));
  else s.appendChild(el("p", "pr-none", running ? "No entries yet. Press Shoot it to be the first." : "No entries."));
  const older = (past || []).filter(x => x.id !== l.id);
  if (older.length){
    const ps = sec("Past shot lists", "x"), ul = el("ul", "pr-past");
    older.forEach(x => { const li = el("li"); li.appendChild(btn("pr-past-b", "", () => go("shots/" + x.id), x.title + ", " + promptDates(x)));
      li.lastChild.append(el("b", "", x.title), el("span", "", promptDates(x))); ul.appendChild(li); });
    ps.appendChild(ul);
  }
}

/* ---------- set-up: the camera's shot list bar and "next shot" card, the review's entry line ---------- */
(function shotSetup(){
  const camEl = $("cam"), chips = camEl && camEl.querySelector(".s-chips");
  if (chips){
    const bar = el("div", "shot-bar"); bar.id = "camShot"; bar.hidden = true; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Shot list mode");
    chips.parentNode.insertBefore(bar, chips);
    const stage = $("stageIn");
    const card = el("div", "shot-card"); card.id = "shotCard"; card.hidden = true; card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Next shot");
    card.append(el("p", "sc-n"), el("p", "sc-t"), el("p", "sc-h", "Find the shot, then press Ready."));
    const r = el("div", "twobtn"), no = el("button", "btn sc-no", "Cancel"), go_ = el("button", "btn solid sc-go", "Ready"); no.type = go_.type = "button";
    r.append(no, go_); card.appendChild(r); stage.appendChild(card);
    new MutationObserver(() => { if (!camEl.hidden) shotCamUI(); }).observe(camEl, { attributes: true, attributeFilter: ["hidden"] });
    window.addEventListener("hashchange", () => { if (location.hash !== "#camera" && $("review").hidden) SHL.list = null; });
  }
  const panel = document.querySelector("#review .rv-panel"), capH = $("rvCapH");
  if (panel && capH){ const box = el("div", "rv-shot"); box.id = "rvShot"; box.hidden = true; panel.insertBefore(box, panel.firstChild); }
})();
