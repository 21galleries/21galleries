/* 21 Cam: looks.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Which looks you can use right now: drops and early-member looks. Everything is free.
   The filters live in code (LOOKS and GRADES in core.js). The cam_looks table only says
   when and for whom; the database refuses a post with a look you can't use.
   =================================================================== */
const LK = { rows: {}, at: 0, who: null, p: null };

function loadLooks(force){
  const who = me ? me.id : null;
  if (!force && LK.at && LK.who === who && Date.now() - LK.at < 60000) return Promise.resolve();
  if (LK.p) return LK.p;
  LK.p = (async () => {
    const l = await sb.from("cam_looks").select("id, name, starts_at, ends_at, early_members_only, pack_id");
    if (!l.error){ LK.rows = {}; (l.data || []).forEach(r => { LK.rows[r.id] = r; }); LK.at = Date.now(); LK.who = who; }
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
  if (r.pack_id) return { show: false };   // nothing is sold in 21 Cam: a look left in a pack stays hidden
  if (r.ends_at) a.drop = Date.parse(r.ends_at);
  if (r.early_members_only){ a.early = true; if (!(me && me.member_no != null)) a.show = false; }
  return a;
}
function dropLeft(end){
  const h = (end - Date.now()) / 3600000;
  return h <= 24 ? "New · last day" : "New · " + Math.ceil(h / 24) + " days left";
}
/* The looks to show, in order: running drops first, then the classics, then early-member looks. */
function visibleLooks(){
  const rank = l => { const a = lookAccess(l.id); return a.drop ? 0 : a.early ? 2 : 1; };
  return LOOKS.filter(l => l.id === S.look || lookAccess(l.id).show).map((l, i) => [l, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(x => x[0]);
}
function visibleGrades(){ return GRADES.filter(g => g.id === S.grade || lookAccess(g.id).show); }
function lookChip(item, on, fn){
  const a = lookAccess(item.id), c = chip(item.name, on, fn); let say = item.name;
  if (a.early){ c.append(el("span", "chip-mark", "21")); say += ", for early members"; }
  if (a.drop){ const t = el("span", "chip-tag", dropLeft(a.drop)); c.append(t); say += ". " + t.textContent; }
  if (say !== item.name) c.setAttribute("aria-label", say);
  return c;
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
