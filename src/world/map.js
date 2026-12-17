// The map: the floor plan, where you are, and a list of places. Tap a place (or a spot on the plan) to walk there.
export function createMap(W){
  const { L, env } = W;
  const NS = "http://www.w3.org/2000/svg";
  const H = L.hall, T = L.theater, F = L.foyer, C = L.collectors, V = L.visit;
  const minX = V.x0 - 40, maxX = T.x1 + 0.5, minZ = H.z0 - 0.6, maxZ = H.z1 + 0.6;
  const box = document.createElement("div"); box.className = "g3d-map"; box.hidden = true;
  box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Map of the gallery");
  const head = document.createElement("div"); head.className = "map-head";
  const h = document.createElement("h2"); h.textContent = "Map"; const close = document.createElement("button"); close.type = "button"; close.className = "th-btn"; close.textContent = "Close";
  head.append(h, close);
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "map-svg"); svg.setAttribute("role", "img");
  const list = document.createElement("div"); list.className = "map-places"; list.setAttribute("role", "group"); list.setAttribute("aria-label", "Walk to");
  const credits = document.createElement("p"); credits.className = "map-credits";
  {
    const sb = document.createElement("a"); sb.href = "https://www.instagram.com/valerykarbia/"; sb.target = "_blank"; sb.rel = "noopener"; sb.textContent = "Valery Karbia";
    credits.append("Soundtrack by ", sb, ". 3D models: Wooden Ducks from Croatia by Schuetze2000 (Polycam), CC BY 4.0, smoothed and re-textured. Your legs: the MakeHuman base mesh (CC0). Textures from Poly Haven (CC0). Handwriting font: Caveat (OFL).");
  }
  box.append(head, svg, list, credits); env.root.appendChild(box);
  let you = null, visitEnd = V.x0 - 18, G = svg, turned = false;
  function rect(x0, z0, x1, z1, cls){ const r = document.createElementNS(NS, "rect"); r.setAttribute("x", x0); r.setAttribute("y", z0); r.setAttribute("width", x1 - x0); r.setAttribute("height", z1 - z0); r.setAttribute("class", cls); G.appendChild(r); return r; }
  function label(x, z, t, dark){ const e = document.createElementNS(NS, "text"); e.setAttribute("x", x); e.setAttribute("y", z); e.setAttribute("class", "map-label" + (dark ? " on-dark" : "")); e.textContent = t; if (turned) e.setAttribute("transform", `rotate(-90 ${x} ${z})`); G.appendChild(e); }
  function build(){
    svg.replaceChildren();
    visitEnd = W.visitEnd || (V.x0 - 18);
    const x0 = Math.min(visitEnd - 0.5, C.x0 - 0.5);
    // on a tall screen the plan is turned a quarter, so the long building runs down the screen
    turned = box.clientHeight > box.clientWidth * 1.15;
    G = document.createElementNS(NS, "g"); svg.appendChild(G);
    if (turned){ G.setAttribute("transform", "rotate(90)"); svg.setAttribute("viewBox", `${-maxZ} ${x0} ${maxZ - minZ} ${maxX - x0}`); }
    else svg.setAttribute("viewBox", `${x0} ${minZ} ${maxX - x0} ${maxZ - minZ}`);
    rect(H.x0, H.z0, H.x1, H.z1, "map-room"); rect(F.x0, F.z0, F.x1, F.z1, "map-room"); rect(T.x0, T.z0, T.x1, T.z1, "map-room map-dark");
    rect(C.x0, C.z0, C.x1, C.z1, "map-room"); rect(visitEnd, V.z0, V.x0, V.z1, "map-room");
    if (L.nook) rect(L.nook.x0 - 0.05, L.nook.z0, L.nook.x1, L.nook.z1, "map-room map-nook");
    for (const b of L.blockers){
      if (b.type === "hex"){
        const p = []; for (let k = 0; k < 6; k++){ const a = (b.offset_deg + 30) * Math.PI / 180 + k * Math.PI / 3, r = b.apothem / Math.cos(Math.PI / 6); p.push((b.x + r * Math.cos(a)).toFixed(2) + "," + (b.z + r * Math.sin(a)).toFixed(2)); }
        const pg = document.createElementNS(NS, "polygon"); pg.setAttribute("points", p.join(" ")); pg.setAttribute("class", "map-fountain"); G.appendChild(pg);
      } else rect(b.x0, b.z0, b.x1, b.z1, b.seats ? "map-seats" : b.jukebox ? "map-jukebox" : "map-bench");
    }
    rect(T.screen.x - 0.1, -T.screen.w / 2, T.screen.x + 0.15, T.screen.w / 2, "map-screen");
    if (!turned) label(0, -H.z1 * 0.55, "Gallery"); label(0, 2.9, "Fountain"); label((T.x0 + T.x1) / 2, T.z0 + 1.6, "Theater", true); label((F.x0 + F.x1) / 2, 0.5, "Foyer");
    label((C.x0 + C.x1) / 2, turned ? (C.z0 + C.z1) / 2 : C.z0 + 1.2, "Collectors"); label((visitEnd + V.x0) / 2, V.z1 - 0.9, "Visitor wall");
    if (L.nook) label(turned ? L.nook.x0 - 1.2 : L.nook.x0 - 1.6, turned ? (L.nook.z0 + L.nook.z1) / 2 : L.nook.z1 + 0.05, "Jukebox");
    label(0, -H.z1 + 1.3, "Films"); label(turned ? 2.4 : 0, turned ? H.z1 - 1.2 : H.z1 + 0.45, "Entrance");
    you = document.createElementNS(NS, "g"); you.setAttribute("class", "map-you");
    const c = document.createElementNS(NS, "circle"); c.setAttribute("r", "0.6"); const a = document.createElementNS(NS, "path"); a.setAttribute("d", "M0,-1.9 L0.75,-0.45 L-0.75,-0.45 Z");
    you.append(a, c); G.appendChild(you);
    list.replaceChildren();
    for (const p of L.places){
      const b = document.createElement("button"); b.type = "button"; b.className = "th-btn"; b.textContent = p.name;
      b.addEventListener("click", () => go(p)); list.appendChild(b);
    }
    svg.setAttribute("aria-label", "Floor plan. You are in the " + W.nav.area(W.cam.x, W.cam.z) + ".");
  }
  function go(p){
    hide();
    let x = p.x, z = p.z;
    if (p.name === "Visitor wall") x = Math.max(visitEnd + 2, p.x);
    env.track("map", p.name, false);
    W.player.routeTo(x, z, p.look ? Math.atan2(p.look[0] - x, -(p.look[1] - z)) : undefined);
  }
  svg.addEventListener("click", e => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(G.getScreenCTM().inverse());
    if (!W.nav.blocked(q.x, q.y)){ hide(); W.player.routeTo(q.x, q.y); }
  });
  function place(){
    if (!you) return;
    you.setAttribute("transform", `translate(${W.cam.x.toFixed(2)},${W.cam.z.toFixed(2)}) rotate(${(W.cam.yaw * 180 / Math.PI).toFixed(1)})`);
  }
  let timer = 0, back = null;
  function show(){
    if (api.open) return;
    if (W.scrapbook.seated || W.theater.locked()) return;
    back = document.activeElement;
    box.hidden = false; build(); place(); api.open = true; env.hint.classList.add("gone"); env.track("map", "opened", true);
    timer = setInterval(place, 200);
    setTimeout(() => list.querySelector("button") && list.querySelector("button").focus(), 30);
  }
  function hide(){ if (!api.open) return; box.hidden = true; api.open = false; clearInterval(timer); try { (back || env.canvas).focus({ preventScroll: true }); } catch (_){} }
  close.addEventListener("click", hide);
  const api = { open: false, show, close: hide, toggle(){ api.open ? hide() : show(); } };
  return api;
}
