/* ---------- "What's new": a short swipeable tour of the newest features ----------
   Shown once per account (cam_seen) and once per device for visitors, keyed by WN_VER: bump it for the next update's tour.
   Always reachable from your profile ⋯ → What's new. The race announcement's "Next" leads straight into it (streaks.js). */
const WN_VER = "wn-202612";
const WN = { auto: false };

const WN_CARDS = [
  { id: "dailies", title: "Dailies", lines: ["Share a loop for 24 hours. Dailies sit in a row at the top of Following, then move to your archive."],
    tryLabel: "Shoot a Daily", run: () => { if (typeof DAILY === "object") DAILY.cam = true; go("camera"); if (typeof camDailyUI === "function") setTimeout(camDailyUI, 60); } },
  { id: "streaks", title: "Streaks", lines: ["Post on days in a row and your streak counts up.", "The first person to reach a 21-day streak gets a one-of-a-kind badge."],
    tryLabel: "See the leaderboard", run: () => go("race") },
  { id: "sound", title: "Sound", lines: ["Turn on the mic in the camera to record up to 6 seconds while you shoot. It loops with your frames.", "Feeds start muted. Tap the speaker to listen."],
    tryLabel: "Shoot with sound", run: () => { if (typeof SND === "object") SND.want = true; go("camera"); } },
  { id: "shots", title: "Shot lists", lines: ["Every so often there's a list of 3 to 7 shots. Press Shoot it and your 21 photos are shared between them, with a title card for each."],
    tryLabel: "See the shot list", run: () => go("shots") },
  { id: "sets", title: "Sets", lines: ["Make a set with up to 21 people. Everyone adds posts and Dailies, and they all show in one grid."],
    tryLabel: "Make a set", run: async () => { if (await needMe("Pick a username to make a set.")) newSet(); } },
  { id: "premieres", title: "Premieres", lines: ["Choose Premiere later before you post. Followers see a blurred card with a countdown and can ask to be reminded."],
    tryLabel: "Shoot something", run: () => go("camera") },
];

/* the little looping pictures, one per card; still when motion is reduced */
function wnDemo(id){
  const d = el("div", "wn-demo wn-" + id); d.setAttribute("aria-hidden", "true");
  const sp = (cls, txt) => el("span", cls || "", txt || "");
  if (id === "dailies"){
    const r = sp("wn-ring"); r.appendChild(sp("wn-face")); d.append(r, sp("wn-bar"), sp("wn-cap", "24 hours"));
  } else if (id === "streaks"){
    const s = sp("wn-days"); for (let i = 0; i < 7; i++) s.appendChild(sp()); d.append(s, sp("wn-cap", "21 days in a row"));
  } else if (id === "sound"){
    const w = sp("wn-wave"); for (let i = 0; i < 9; i++) w.appendChild(sp()); d.append(w, sp("wn-cap", "6 seconds, looping"));
  } else if (id === "shots"){
    const s = sp("wn-shots"); ["1. Window", "2. Coffee", "3. Shoes"].forEach(t => { const f = sp("wn-shot"); f.appendChild(sp("wn-t", t)); s.appendChild(f); }); d.appendChild(s);
  } else if (id === "sets"){
    const g = sp("wn-grid"); for (let i = 0; i < 6; i++) g.appendChild(sp()); d.append(g, sp("wn-cap", "One grid, up to 21 people"));
  } else if (id === "premieres"){
    const t = sp("wn-blur"); t.appendChild(sp("wn-clock", "2:00:00")); d.appendChild(t);
  }
  return d;
}

function wnBlocked(){ return location.hash === "#camera" || location.hash.startsWith("#messages/"); }

/* opened by you (profile ⋯, the race announcement's Next) */
function whatsNewStart(){ WN.auto = true; whatsNewOpen(); }
/* opened by itself once: never twice in one visit, never over the camera, a chat or another sheet */
async function whatsNewMaybe(keys){
  if (WN.auto) return; WN.auto = true;
  if (wnBlocked() || document.querySelector("#sheetRoot .sheet")) return;
  if (await hasSeen(WN_VER, keys)) return;
  whatsNewOpen();
}
/* after the race announcement has had its turn (app.js) */
function wnBoot(){
  if (WN.auto || document.querySelector("#sheetRoot .sheet")) return;   // an announcement is up; its Next opens the tour
  whatsNewMaybe().catch(() => {});
}

function whatsNewOpen(){
  if (!seenLocal(WN_VER)) markSeen(WN_VER);
  hit("cam_whatsnew", "open");
  const calm = calmMotion(), n = WN_CARDS.length;
  let i = 0, timer = null;
  sheet("What's new", (card, close, onClose) => {
    card.classList.add("wn-card");
    const view = el("div", "wn"); view.setAttribute("role", "region"); view.setAttribute("aria-roledescription", "carousel"); view.setAttribute("aria-label", "What's new on 21 Cam");
    const slides = WN_CARDS.map((c, k) => {
      const s = el("div", "wn-slide"); s.setAttribute("role", "group"); s.setAttribute("aria-roledescription", "slide"); s.setAttribute("aria-label", (k + 1) + " of " + n + ": " + c.title);
      s.appendChild(wnDemo(c.id));
      s.appendChild(el("h3", "wn-h", c.title));
      c.lines.forEach(t => s.appendChild(el("p", "", t)));
      s.appendChild(btn("btn wn-try", c.tryLabel, () => { hit("cam_whatsnew", "try:" + c.id); close(); c.run(); }));
      view.appendChild(s); return s;
    });
    card.appendChild(view);
    const foot = el("div", "wn-foot");
    const skip = btn("btn wn-skip", "Skip", () => { hit("cam_whatsnew", "skip:" + (i + 1)); close(); });
    const dots = el("div", "wn-dots"); dots.setAttribute("role", "group"); dots.setAttribute("aria-label", "Cards");
    const dotB = WN_CARDS.map((c, k) => { const b = btn("wn-dot", "", () => show(k), "Card " + (k + 1) + " of " + n + ": " + c.title); dots.appendChild(b); return b; });
    const next = btn("btn solid wn-next", "Next", () => { if (i < n - 1) show(i + 1); else { hit("cam_whatsnew", "done"); close(); } });
    foot.append(skip, dots, next); card.appendChild(foot);

    // the premiere card's clock counts down while it's showing
    let sec = 7200;
    const tick = () => { const c = card.querySelector(".wn-clock"); if (!c) return; sec = sec <= 1 ? 7200 : sec - 1;
      c.textContent = Math.floor(sec / 3600) + ":" + String(Math.floor(sec / 60) % 60).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0"); };
    function show(k, from){
      const dir = k > i ? 1 : -1; i = Math.max(0, Math.min(n - 1, k));
      slides.forEach((s, j) => { s.hidden = j !== i; s.classList.remove("in-l", "in-r"); });
      if (!calm && from !== "first") slides[i].classList.add(dir > 0 ? "in-r" : "in-l");
      dotB.forEach((b, j) => { if (j === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
      next.textContent = i === n - 1 ? "Done" : "Next";
      skip.hidden = i === n - 1;
      clearInterval(timer); timer = null;
      if (WN_CARDS[i].id === "premieres" && !calm) timer = setInterval(tick, 1000);
      if (from !== "first") announce((i + 1) + " of " + n + ": " + WN_CARDS[i].title);
    }
    show(0, "first");

    // arrow keys and swipes move between cards
    card.addEventListener("keydown", e => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight" && i < n - 1){ e.preventDefault(); show(i + 1); }
      else if (e.key === "ArrowLeft" && i > 0){ e.preventDefault(); show(i - 1); }
    });
    let x0 = null, y0 = 0;
    view.addEventListener("pointerdown", e => { x0 = e.clientX; y0 = e.clientY; });
    view.addEventListener("pointerup", e => {
      if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5){ if (dx < 0 && i < n - 1) show(i + 1); else if (dx > 0 && i > 0) show(i - 1); }
    });
    view.addEventListener("pointercancel", () => { x0 = null; });
    onClose(() => clearInterval(timer));
    setTimeout(() => next.focus(), 60);
  });
}

/* profile ⋯ → What's new */
(window.MY_MENU_MORE = window.MY_MENU_MORE || []).push(["What's new", whatsNewStart]);
