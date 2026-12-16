/* 21 Cam: premieres.js (plain script; files share one global scope, loaded in order by index.html)
   Premiere later: on the review screen you can pick a time up to 7 days ahead. The post's files wait in a private
   bucket; followers see a blurred card with a countdown and "Remind me". At the time, the cam-premiere function
   (run by the database's scheduler) moves the files to the public bucket and the post goes live at the top of
   feeds, and everyone who pressed Remind me gets a notification. You can change the time or cancel until then. */
"use strict";

const PREM = { on: false, at: null };
const PREM_MIN = 5 * 60000, PREM_MAX = 7 * 86400000;
function premAllowed(){ return !(ED && ED.sq) && !REMIX && !(typeof shotEntryId === "function" && shotEntryId()); }
function premAt(){ return PREM.on && PREM.at && premAllowed() && !$("rvPremBox").hidden ? PREM.at : null; }
function premBucket(){ return premAt() ? "cam-premiere" : "cam"; }
const pad2 = n => String(n).padStart(2, "0");
function localInput(d){ return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
function premWhen(ts){
  const d = new Date(ts), now = new Date(), tm = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const days = Math.round((new Date(d.toDateString()) - new Date(now.toDateString())) / 86400000);
  return days === 0 ? "today at " + tm : days === 1 ? "tomorrow at " + tm : d.toLocaleDateString([], { weekday: "long" }) + " at " + tm;
}
function premLeft(ts){
  const ms = new Date(ts).getTime() - Date.now();
  if (ms <= 0) return "Out now";
  const m = Math.ceil(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? "in " + d + " d " + (h % 24) + " h" : h ? "in " + h + " h " + (m % 60) + " min" : "in " + m + " min";
}

/* ---------- the review screen: Now or Premiere later ---------- */
function premUI(){
  const box = $("rvPremBox"); if (!box) return;
  const ok = premAllowed() && (typeof rvDest !== "function" || rvDest() === "post");
  box.hidden = !ok; if (!ok){ PREM.on = false; }
  const seg = $("rvPrem"); seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.v === "later") === PREM.on)));
  const row = $("rvPremRow"); row.hidden = !PREM.on;
  const inp = $("rvPremAt"), min = new Date(Date.now() + PREM_MIN + 60000), max = new Date(Date.now() + PREM_MAX);
  inp.min = localInput(min); inp.max = localInput(max);
  if (PREM.on && !PREM.at){ const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); if (d < min) d.setHours(d.getHours() + 1); PREM.at = d; }
  if (PREM.at) inp.value = localInput(PREM.at);
  $("rvPremNote").textContent = PREM.on && PREM.at ? "It goes out " + premWhen(PREM.at) + ". Until then, followers see a blurred preview and can ask to be reminded." : "";
  const pb = $("rvPost"); if (!pb.disabled && (typeof rvDest !== "function" || rvDest() === "post")) pb.textContent = PREM.on ? "Schedule" : "Post";
}
function premCheck(){
  if (!premAt()) return null;
  const t = PREM.at.getTime() - Date.now();
  if (t < PREM_MIN) return "Pick a time at least 5 minutes from now.";
  if (t > PREM_MAX) return "Pick a time within the next 7 days.";
  return null;
}
/* the blurred preview everyone sees until the premiere (public: it's only a blur) */
async function premRow(base, cover){
  const at = premAt(); if (!at) return {};
  const c = canvas(180, 225), x = c.getContext("2d");
  x.filter = "blur(10px) saturate(1.2)"; x.drawImage(cover, -20, -20, 220, 265); x.filter = "none";
  x.fillStyle = "rgba(0,0,0,.18)"; x.fillRect(0, 0, 180, 225);
  const blob = await toBlob(c, "image/jpeg", .7), path = base + "-blur.jpg";
  const { error } = await sb.storage.from("cam").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw new Error("Upload failed: " + error.message);
  PREM.blur = path;
  return { premiere_at: at.toISOString(), premiere_blur: path };
}
function premDrop(){ if (PREM.blur){ sb.storage.from("cam").remove([PREM.blur]); PREM.blur = null; } }
function premPosted(){
  const at = PREM.at; PREM.on = false; PREM.at = null; PREM.blur = null;
  hit("cam_premiere_set", "set");
  toast("Your premiere is set for " + premWhen(at));
}

/* ---------- the card: a blurred preview with a countdown ---------- */
const premTimers = new Set();
setInterval(() => premTimers.forEach(f => { if (!f()) premTimers.delete(f); }), 20000);
function premCard(r){
  const u = { id: r.user_id, username: r.username, avatar: r.avatar, member_no: r.member_no, name_style: r.name_style };
  const mine = me && me.id === r.user_id;
  const art = el("article", "post prem"); art.dataset.id = r.id;
  const head = el("div", "p-head");
  const ub = btn("p-user", "", () => go("u/" + u.username)); ub.append(avatarEl(u, 32), nameEl("span", u, { inBtn: true }));
  head.append(ub, el("span", "prem-k", "Premiere"));
  const media = el("div", "p-media prem-media");
  if (r.premiere_blur){ const im = el("img"); im.src = MEDIA + r.premiere_blur; im.alt = ""; media.appendChild(im); }
  const over = el("div", "prem-over"), left = el("p", "prem-left"), when = el("p", "prem-when");
  over.append(left, when); media.appendChild(over);
  const acts = el("div", "prem-acts");
  const say = () => {
    if (!document.contains(art) && art.isConnected === false && art._shown) return false;
    const out = new Date(r.premiere_at).getTime() <= Date.now();
    left.textContent = out ? "Out now" : premLeft(r.premiere_at);
    when.textContent = out ? "Going live…" : premWhen(r.premiere_at);
    art.setAttribute("aria-label", "Premiere by @" + u.username + ", " + (out ? "out now" : premWhen(r.premiere_at) + ", " + premLeft(r.premiere_at)));
    if (out && !art._out){ art._out = true; acts.replaceChildren(btn("btn fbtn solid", "Watch", () => go("p/" + r.id), "Watch @" + u.username + "'s premiere")); }
    return true;
  };
  if (mine){
    acts.append(btn("btn fbtn", "Change time", () => premEdit(r, () => { say(); }), "Change the time of your premiere"),
      btn("btn fbtn", "Cancel premiere", () => premCancel(r, () => art.remove()), "Cancel your premiere: the post is deleted"));
  } else if (me){
    const b = btn("btn fbtn" + (r.reminded ? "" : " solid"), "", async () => {
      b.disabled = true;
      const on = !r.reminded;
      const { error } = on ? await sb.from("cam_premiere_reminders").insert({ post_id: r.id }) : await sb.from("cam_premiere_reminders").delete().eq("post_id", r.id);
      b.disabled = false;
      if (error && !/duplicate/i.test(error.message || "")){ toast("Couldn't do that. Try again."); return; }
      r.reminded = on; sync(); announce(on ? "We'll let you know when it's out" : "Reminder off");
      if (on) hit("cam_premiere_set", "remind");
    });
    const sync = () => { b.textContent = r.reminded ? "Reminder set" : "Remind me"; b.classList.toggle("solid", !r.reminded); b.setAttribute("aria-pressed", String(!!r.reminded));
      b.setAttribute("aria-label", r.reminded ? "Reminder set for @" + u.username + "'s premiere. Turn it off" : "Remind me when @" + u.username + "'s premiere is out"); };
    sync(); acts.appendChild(b);
  } else acts.appendChild(btn("btn fbtn solid", "Remind me", async () => { if (await authSheet("Sign up to get a reminder.")) route(); }, "Sign up to be reminded when this premiere is out"));
  art.append(head, media, acts);
  say(); art._shown = true; premTimers.add(() => art.isConnected && say());
  return art;
}
/* a premiere of your own that comes up in a list of posts */
function premCardFromPost(p){
  const u = p.cam_profiles || {};
  return premCard({ id: p.id, user_id: p.user_id, username: u.username || (me && me.username), avatar: u.avatar, member_no: u.member_no, name_style: u.name_style, premiere_at: p.premiere_at, premiere_blur: p.premiere_blur, reminded: false });
}
/* the strip of upcoming premieres: at the top of Following (people you follow) or on a profile */
function premStrip(uid){
  const box = el("section", "prem-strip"); box.hidden = true;
  const h = el("h2", "vh", "Premieres"); h.id = "premH" + (uid ? "u" : "f"); box.setAttribute("aria-labelledby", h.id); box.appendChild(h);
  (async () => {
    if (!uid && !me) return;
    const { data, error } = await sb.rpc("cam_premieres", uid ? { p_user: uid } : {});
    if (error || !data || !data.length || !box.isConnected) return;
    data.slice(0, 5).forEach(r => box.appendChild(premCard(r)));
    box.hidden = false;
  })();
  return box;
}

/* ---------- yours: change the time, or cancel ---------- */
function premEdit(r, then){
  sheet("Change the time", (card, close) => {
    const f = el("div", "field"), l = el("label", "", "Goes out"), i = el("input"); i.type = "datetime-local"; i.id = "premEditAt"; l.htmlFor = i.id;
    i.min = localInput(new Date(Date.now() + PREM_MIN + 60000)); i.max = localInput(new Date(Date.now() + PREM_MAX)); i.value = localInput(new Date(r.premiere_at));
    const err = el("p", "err"); err.setAttribute("role", "alert");
    f.append(l, i); card.append(f, err);
    const row = el("div", "twobtn"), save = btn("btn solid", "Save", async () => {
      const d = new Date(i.value); if (isNaN(d.getTime())){ err.textContent = "Pick a date and time."; return; }
      save.disabled = true;
      const { error } = await sb.from("cam_posts").update({ premiere_at: d.toISOString() }).eq("id", r.id);
      save.disabled = false;
      if (error){ err.textContent = /premiere/i.test(error.message || "") ? error.message : "Couldn't change it. Try again."; return; }
      r.premiere_at = d.toISOString(); close(); toast("Moved to " + premWhen(d)); if (then) then();
    });
    row.append(btn("btn", "Cancel", close), save); card.appendChild(row);
  });
}
function premCancel(r, then){
  confirmSheet("Cancel this premiere?", "The post is deleted and won't go out.", "Cancel premiere", async () => {
    const { data: p } = await sb.from("cam_posts").select("path, poster, clip, sound, premiere_blur, orig").eq("id", r.id).maybeSingle();
    const { error } = await sb.from("cam_posts").delete().eq("id", r.id);
    if (error){ toast("Couldn't cancel it. Try again."); return; }
    if (p){
      const files = [p.path, p.poster, p.clip, p.sound].filter(Boolean); if (files.length) sb.storage.from("cam-premiere").remove(files);
      if (p.premiere_blur) sb.storage.from("cam").remove([p.premiere_blur]);
      const o = p.orig; if (o && o.base && o.pages) sb.storage.from("cam-originals").remove([...Array(Math.min(+o.pages, 8)).keys()].map(k => o.base + "-orig-" + k + ".jpg"));
    }
    toast("Premiere cancelled"); if (then) then();
  });
}

/* ---------- set-up: the review screen's When section ---------- */
(function premSetup(){
  const panel = document.querySelector("#review .rv-panel"), capH = $("rvCapH"); if (!panel || !capH) return;
  const box = el("div", "rv-prem"); box.id = "rvPremBox"; box.hidden = true;
  const h = el("h3", "", "When"); h.id = "rvPremH";
  const seg = el("div", "seg"); seg.id = "rvPrem"; seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", "rvPremH");
  [["now", "Now"], ["later", "Premiere later"]].forEach(([v, t]) => {
    const b = btn("", t, () => { PREM.on = v === "later"; premUI(); announce(PREM.on ? "Premiere later: pick a time up to 7 days ahead" : "Post now"); if (PREM.on) setTimeout(() => $("rvPremAt").focus(), 30); });
    b.dataset.v = v; seg.appendChild(b);
  });
  const row = el("div", "field prem-row"); row.id = "rvPremRow"; row.hidden = true;
  const l = el("label", "", "Goes out"), i = el("input"); i.type = "datetime-local"; i.id = "rvPremAt"; l.htmlFor = i.id;
  i.addEventListener("change", () => { const d = new Date(i.value); if (!isNaN(d.getTime())) PREM.at = d; premUI(); });
  row.append(l, i);
  const note = el("p", "rv-note"); note.id = "rvPremNote"; note.setAttribute("aria-live", "polite");
  box.append(h, seg, row, note);
  const dest = $("rvDestBox"); panel.insertBefore(box, dest ? dest.nextSibling : capH);
  new MutationObserver(() => { if (!$("review").hidden){ PREM.on = false; PREM.at = null; premUI(); } }).observe($("review"), { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("click", e => { if (e.target && e.target.closest && e.target.closest("#rvDest")) setTimeout(premUI, 0); });
})();
