/* 21 Cam: looks.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Which looks you can use right now: drops, early-member looks and look packs.
   The filters live in code (LOOKS and GRADES in core.js). The cam_looks table only says
   when and for whom; the database refuses a post with a look you can't use.
   =================================================================== */
const LK = { rows: {}, packs: {}, mine: new Set(), at: 0, who: null, p: null, pending: null, pollUntil: 0, pollT: 0, viewed: new Set() };
IC.lock = '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>';

function loadLooks(force){
  const who = me ? me.id : null;
  if (!force && LK.at && LK.who === who && Date.now() - LK.at < 60000) return Promise.resolve();
  if (LK.p) return LK.p;
  LK.p = (async () => {
    const [l, pk, un] = await Promise.all([
      sb.from("cam_looks").select("id, name, starts_at, ends_at, early_members_only, pack_id"),
      sb.from("cam_packs").select("id, name, description, price, link, sort").order("sort"),
      who ? sb.from("cam_unlocks").select("pack_id") : Promise.resolve({ data: [] })
    ]);
    if (!l.error){ LK.rows = {}; (l.data || []).forEach(r => { LK.rows[r.id] = r; }); }
    if (!pk.error){ LK.packs = {}; (pk.data || []).forEach(p => { LK.packs[p.id] = p; }); }
    if (!un.error) LK.mine = new Set((un.data || []).map(u => u.pack_id));
    if (!l.error && !pk.error && !un.error){ LK.at = Date.now(); LK.who = who; }
  })().catch(() => {}).finally(() => { LK.p = null; });
  return LK.p;
}

/* What the chip for this look (or Cinematic grade) should say. No row: classic looks are free, new ones stay hidden. */
function lookAccess(id){
  const code = LOOKS.find(l => l.id === id) || GRADES.find(g => g.id === id), r = LK.rows[id], now = Date.now();
  if (!r) return { show: !(code && code.gated) };
  if (r.starts_at && Date.parse(r.starts_at) > now) return { show: false };
  if (r.ends_at && Date.parse(r.ends_at) <= now) return { show: false, ended: true, row: r };
  const a = { show: true, row: r, name: r.name };
  if (r.ends_at && !r.pack_id) a.drop = Date.parse(r.ends_at);
  if (r.early_members_only){ a.early = true; if (!(me && me.member_no != null)) a.show = false; }
  if (r.pack_id){
    a.pack = LK.packs[r.pack_id] || null; a.locked = !LK.mine.has(r.pack_id);
    if (a.locked && !a.pack) a.show = false;   // a pack that's off sale: only people who bought it still see its looks
  }
  return a;
}
function dropLeft(end){
  const h = (end - Date.now()) / 3600000;
  return h <= 24 ? "New · last day" : "New · " + Math.ceil(h / 24) + " days left";
}
/* The looks to show, in order: running drops first, then the classics, then early-member looks, then packs. */
function visibleLooks(){
  const rank = l => { const a = lookAccess(l.id); return a.drop ? 0 : a.row && a.row.pack_id ? 3 : a.early ? 2 : 1; };
  return LOOKS.filter(l => l.id === S.look || lookAccess(l.id).show).map((l, i) => [l, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(x => x[0]);
}
function visibleGrades(){ return GRADES.filter(g => g.id === S.grade || lookAccess(g.id).show); }
function lookChip(item, on, fn){
  const a = lookAccess(item.id), c = chip(item.name, on, fn); let say = item.name;
  if (a.locked){ c.classList.add("locked"); c.prepend(icon(IC.lock)); say += ", locked. In the " + a.pack.name + " pack"; }
  if (a.early){ c.append(el("span", "chip-mark", "21")); say += ", for early members"; }
  if (a.drop){ const t = el("span", "chip-tag", dropLeft(a.drop)); c.append(t); say += ". " + t.textContent; }
  if (say !== item.name) c.setAttribute("aria-label", say);
  return c;
}
/* The look you have now, if it's locked: { name, pack } */
function lockedNow(){
  for (const id of [S.look, S.look === "cinematic" ? S.grade : null]){
    if (!id) continue; const a = lookAccess(id);
    if (a.locked) return { name: a.name, pack: a.pack };
  }
  return null;
}

/* The bar under the chips: "Bridge is in the While We're Here pack · Unlock $2.99" */
function syncLock(){
  const lk = lockedNow();
  for (const [id, after] of [["camLock", "camSub"], ["rvLock", "rvSub"]]){
    let bar = $(id);
    if (!lk){ if (bar) bar.hidden = true; continue; }
    if (!bar){ bar = el("div", "lk-bar"); bar.id = id; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Locked look"); $(after).after(bar); }
    const p = lk.pack, t = el("p", null);
    t.append(el("strong", null, lk.name), " is in the " + p.name + " pack. ", el("span", "lk-sub", id === "camLock" ? "This is a preview. Unlock it to post with it." : "Unlock it to post with it, or pick another look."));
    const b = btn("btn solid lk-btn", "Unlock" + (p.price ? " · " + p.price : ""), () => unlockPack(p), "Unlock the " + p.name + " pack" + (p.price ? " for " + p.price : ""));
    bar.replaceChildren(t, b); bar.hidden = false;
    if (!LK.viewed.has(p.id)){ LK.viewed.add(p.id); hit("cam_pack_view", p.id); }
  }
}

/* Buying: a Stripe Payment Link opened with client_reference_id=<user id>:<pack id>. The order function adds the unlock. */
async function unlockPack(p){
  if (!(await needMe("Sign up to unlock looks."))) return;
  await loadLooks(true);
  if (LK.mine.has(p.id)){ toast(p.name + " is already yours."); refreshChips(); return; }
  if (!p.link){ toast("This pack isn't on sale right now."); return; }
  hit("cam_pack_buy", p.id);
  const url = p.link + "?client_reference_id=" + encodeURIComponent(me.id + ":" + p.id);
  waitForUnlock(p.id);
  const w = window.open(url, "_blank");
  if (w) w.opener = null; else location.href = url;
}
/* After checkout: check again whenever you come back, and every few seconds for a few minutes. */
function waitForUnlock(packId){
  LK.pending = packId; LK.pollUntil = Date.now() + 5 * 60000;
  clearTimeout(LK.pollT); LK.pollT = setTimeout(pollUnlock, 4000);
}
async function pollUnlock(){
  clearTimeout(LK.pollT);
  const id = LK.pending; if (!id || !me) return;
  if (!document.hidden){
    await loadLooks(true);
    if (LK.mine.has(id)){
      LK.pending = null; const p = LK.packs[id];
      toast("Unlocked: " + (p ? p.name : "your pack") + ". The looks are yours."); refreshChips(); return;
    }
  }
  if (Date.now() < LK.pollUntil) LK.pollT = setTimeout(pollUnlock, 4000);
  else LK.pending = null;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && LK.pending) pollUnlock(); });
/* Stripe sends people back to #unlocked/<pack id> */
function unlockedReturn(packId){
  history.replaceState(null, "", "#camera");
  if (/^[a-z0-9]{2,20}$/.test(packId)){ toast("Thanks. Unlocking your looks…"); waitForUnlock(packId); setTimeout(pollUnlock, 300); }
  route();
}

/* The camera: load the looks, then show the drop banner the first time you open it during a drop */
function lookOpen(){
  loadLooks().then(() => { if ($("cam").hidden) return; refreshChips(); dropBanner(); });
}
function dropBanner(){
  const old = $("dropBan"); if (old) old.remove();
  const d = LOOKS.map(l => [l, lookAccess(l.id)]).find(([, a]) => a.show && a.drop);
  if (!d) return;
  const [l, a] = d, key = "21cam-drop-" + l.id + "-" + (a.row.starts_at || "") + "-" + a.row.ends_at;
  try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch (e){ return; }
  const ban = el("div", "drop-ban"); ban.id = "dropBan"; ban.setAttribute("role", "status");
  const t = el("p", null); t.append(el("strong", null, "New look: " + a.name), el("span", null, dropLeft(a.drop).replace("New · ", "")));
  const go1 = btn("btn solid", "Try it", () => { ban.remove(); setLook(l.id); announce("Look: " + a.name); });
  const x = btn("icon-btn", "", () => ban.remove(), "Close"); x.append(icon(IC.close));
  ban.append(t, go1, x);
  $("stageIn").append(ban);
}
