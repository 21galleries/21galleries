/* Look and feel only: screen-change motion, counts that tick, camera grid lines and readouts.
   This file changes only how things look; every feature behaves as before. */
(function(){
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const mainEl = document.getElementById("main");

  /* screens: a short, crisp fade-up on every route change */
  const enter = () => { if (reduce.matches || !mainEl) return; mainEl.classList.remove("enter"); void mainEl.offsetWidth; mainEl.classList.add("enter"); };
  addEventListener("hashchange", enter);
  if (mainEl) mainEl.addEventListener("animationend", e => { if (e.target === mainEl) mainEl.classList.remove("enter"); });

  /* counts: when a number on screen changes, it ticks in dot by dot */
  const COUNT = ".act-n,.act > span,.stat,.stk-chip,.counter,.coll-n";
  const tick = n => { if (reduce.matches) return; n.classList.remove("tick"); void n.offsetWidth; n.classList.add("tick"); };
  new MutationObserver(ms => {
    for (const m of ms){
      const t = m.type === "characterData" ? m.target.parentElement : m.target;
      if (!t || !t.matches || !t.matches(COUNT) || !t.isConnected) continue;
      const num = t.matches(".stat,.stk-chip") ? t.querySelector("b") : t;
      if (num && num !== t.closest(".counter")) tick(num);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });

  /* camera: grid lines (a toggle, remembered) and live readouts */
  const camEl = document.getElementById("cam"), right = camEl && camEl.querySelector(".s-top .right"), stage = document.getElementById("stageIn");
  if (!camEl || !right || !stage) return;
  let gridOn = false; try { gridOn = localStorage.getItem("21cam-grid") === "1"; } catch (_){}
  const g = document.createElement("button"); g.type = "button"; g.className = "icon-btn"; g.id = "camGrid"; g.setAttribute("aria-label", "Grid lines");
  g.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/></svg>';
  const syncGrid = () => { g.setAttribute("aria-pressed", String(gridOn)); camEl.classList.toggle("grid-on", gridOn); };
  g.addEventListener("click", () => { gridOn = !gridOn; try { localStorage.setItem("21cam-grid", gridOn ? "1" : "0"); } catch (_){} syncGrid(); });
  right.insertBefore(g, right.firstChild); syncGrid();

  const read = document.createElement("div"); read.className = "cam-read"; read.setAttribute("aria-hidden", "true");
  const look = document.createElement("span"), speed = document.createElement("span"); read.append(look, speed);
  const counter = document.getElementById("counter"); stage.insertBefore(read, counter ? counter.nextSibling : null);
  const sync = () => {
    const on = document.querySelector('#camLooks [aria-pressed="true"]'), ob = document.getElementById("camOptsBtn");
    look.textContent = on ? "Look · " + on.textContent.trim() : ""; look.hidden = !on;
    const sp = ob ? ob.textContent.trim().replace(/\s+/g, "") : ""; speed.textContent = sp ? "Shutter " + sp : ""; speed.hidden = !sp;
  };
  const watch = new MutationObserver(sync);
  ["camLooks", "camOptsBtn"].forEach(id => { const n = document.getElementById(id); if (n) watch.observe(n, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-pressed"] }); });
  if (!document.getElementById("camOptsBtn")){ const late = new MutationObserver(() => { const n = document.getElementById("camOptsBtn"); if (n){ late.disconnect(); watch.observe(n, { subtree: true, childList: true, characterData: true }); sync(); } }); late.observe(camEl, { subtree: true, childList: true }); }
  sync();
})();
