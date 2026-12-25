/* 21 Cam: names.js (plain script; files share one global scope, loaded in order by index.html)
   Username styles. The style is a class on the @name only (never on the early-member badge next to it).
   Colour shows everywhere; motion only where a name is shown with { motion: true } (profile header, post headers),
   only while it's on screen, and never with "reduce motion" on (cam.css). */
"use strict";

const NAME_STYLES = [
  ["plain", "Plain"], ["silver", "Silver"], ["gold", "Gold"], ["rec", "REC red"], ["phosphor", "Phosphor green"], ["ice", "Ice blue"], ["pink", "Pink"],
  ["pixel", "Pixel"], ["nightvision", "Nightvision"], ["vhs", "VHS"], ["shimmer", "Shimmer"], ["cycle", "Cycle"]
];
const NAME_MOVES = new Set(["nightvision", "vhs", "shimmer", "cycle"]);   // the ones that animate
const nsOk = s => NAME_STYLES.some(x => x[0] === s);
function nsCls(style){ return style && style !== "plain" && nsOk(style) ? " ns ns-" + style : ""; }
function nsName(style){ const s = NAME_STYLES.find(x => x[0] === style); return s ? s[1] : "Plain"; }

/* One observer for everything that moves (styled names, looping profile pictures): it runs only while on screen. */
const motionIO = hasIO ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle("run", e.isIntersecting)), { rootMargin: "80px" }) : null;
function motionOn(n){ if (motionIO) motionIO.observe(n); else n.classList.add("run"); return n; }
function motionOff(root){ if (motionIO) root.querySelectorAll(".nsm, .avl").forEach(n => motionIO.unobserve(n)); }
function nsMove(t, style){ if (NAME_MOVES.has(style)){ t.classList.add("nsm"); motionOn(t); } return t; }

/* Edit profile → Name style: a live preview and the choices, each drawn in its own style */
/* Can this name be used? "ok", "taken", "reserved" or "invalid"; null when it couldn't be checked */
async function nameStatus(u){ const { data, error } = await sb.rpc("cam_username_status", { u }); return error ? null : data; }
function nameSay(u, s){
  return s === "ok" ? "@" + u + " is free" : s === "taken" ? "@" + u + " is taken" : s === "reserved" ? "@" + u + " isn't allowed"
    : s === "invalid" ? "Use 3 to 20 letters, numbers, _ or ." : "Couldn't check this name right now. You can still try.";
}
/* Edit profile → Username. onName(name) runs while typing, so the preview below shows it in their own style. Nothing changes until Save. */
function usernameField(onName){
  const box = el("div", "field ep-un"), lb = el("label", "", "Username"), inp = el("input"), hint = el("span", "hint"), rule = "You can change it once every 14 days.";
  inp.id = "unIn"; inp.type = "text"; inp.maxLength = 20; inp.value = me.username; inp.autocomplete = "off"; inp.spellcheck = false; inp.setAttribute("autocapitalize", "none");
  lb.htmlFor = "unIn"; hint.id = "unHint"; hint.setAttribute("aria-live", "polite"); inp.setAttribute("aria-describedby", "unHint");
  const back = btn("link", ""); back.hidden = true; hint.textContent = rule; box.append(lb, inp, hint, back);
  let tmr = 0, n = 0, status = "ok", undo = null, next = null;
  const rest = () => next ? "You can change it again on " + new Date(next).toLocaleDateString("en-US", { month: "long", day: "numeric" }) + "." : rule;
  const typed = () => {
    const v = inp.value, my = ++n; clearTimeout(tmr); onName(v || me.username); status = "ok";
    if (v === me.username || v === undo){ hint.textContent = v === undo ? "Press Save to go back to @" + undo + "." : rest(); return; }
    if (v.length < 3 && v !== "21"){ status = "invalid"; hint.textContent = nameSay(v, status); return; }
    hint.textContent = "Checking…";
    tmr = setTimeout(async () => { const s = await nameStatus(v); if (my !== n) return; status = s; hint.textContent = nameSay(v, s) + (s === "ok" ? ". " + rule : ""); }, 300);
  };
  inp.addEventListener("input", () => { inp.value = inp.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""); typed(); });
  sb.rpc("cam_my_name").then(({ data }) => {
    const s = data && data[0]; if (!s || !s.next_at) return;
    next = s.next_at; undo = s.undo_to; inp.readOnly = true; if (inp.value === me.username) hint.textContent = rest();
    if (undo){ back.textContent = "Go back to @" + undo; back.hidden = false; back.addEventListener("click", () => { inp.value = undo; back.hidden = true; typed(); }); }
  });
  return { el: box,
    /* save the new name, if there is one. Throws with what to say when it can't. */
    async commit(){
      const v = inp.value; if (v === me.username) return;
      if (status && status !== "ok"){ inp.focus(); throw new Error(nameSay(v, status) + (status === "invalid" ? "" : ". Try another.")); }
      const { data, error } = await sb.rpc("cam_change_username", { p_username: v });
      if (error){ inp.focus(); throw new Error(error.code === "P0001" ? error.message : "Couldn't change your name. Check your connection and try again."); }
      const was = me.username; me.username = data; inp.value = data; hit("cam_rename");
      sb.auth.refreshSession().catch(() => {});   // the login remembers the name too
      if (current === "u/" + was){ current = "u/" + data; history.replaceState(null, "", "#" + current); }
    } };
}
function nameStylePicker(cur){
  let pick = nsOk(cur) ? cur : "plain", name = me.username;
  const box = el("div", "ep-ns"), h = el("h3", "", "Name style"), prev = el("div", "ns-prev"), grid = el("div", "ns-grid");
  h.id = "nsH"; grid.setAttribute("role", "group"); grid.setAttribute("aria-labelledby", "nsH");
  const say = el("p", "vh"); say.setAttribute("aria-live", "polite");
  const draw = () => {
    const t = el("b", "un-t" + nsCls(pick), "@" + name); nsMove(t, pick);
    const w = el("span", "uname lg"); w.appendChild(t); const bd = badgeEl(me, { inBtn: true, size: "lg" }); if (bd) w.appendChild(bd);
    motionOff(prev); prev.replaceChildren(w);
    grid.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.ns === pick)));
  };
  NAME_STYLES.forEach(([id, label]) => {
    const b = btn("ns-opt", "", () => { pick = id; draw(); say.textContent = label + " selected"; }, label);
    b.dataset.ns = id; b.append(el("b", "un-t" + nsCls(id), "@" + me.username), el("small", "", label + (NAME_MOVES.has(id) ? " · moves" : "")));
    grid.appendChild(b);
  });
  box.append(h, prev, grid, say, el("p", "seg-l", "Your badge stays as it is. Moving styles play on your profile and posts, and stay still if your device is set to reduce motion."));
  draw();
  return { el: box, get value(){ return pick; }, setName(v){ name = v; draw(); grid.querySelectorAll(".un-t").forEach(t => { t.textContent = "@" + v; }); } };
}
