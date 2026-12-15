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
function nameStylePicker(cur){
  let pick = nsOk(cur) ? cur : "plain";
  const box = el("div", "ep-ns"), h = el("h3", "", "Name style"), prev = el("div", "ns-prev"), grid = el("div", "ns-grid");
  h.id = "nsH"; grid.setAttribute("role", "group"); grid.setAttribute("aria-labelledby", "nsH");
  const say = el("p", "vh"); say.setAttribute("aria-live", "polite");
  const draw = () => {
    const t = el("b", "un-t" + nsCls(pick), "@" + me.username); nsMove(t, pick);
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
  return { el: box, get value(){ return pick; } };
}
