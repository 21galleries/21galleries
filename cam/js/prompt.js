/* 21 Cam: prompt.js (plain script; files share one global scope, loaded in order by index.html)
   The weekly prompt: the banner on Explore, "Picked by 21" posts at the top of Explore, entering from the
   review screen, the prompt pages (#prompt, #prompt/<id>) and the winner's print claim.
   Prompts, picks and winners are written only by the dashboard (through the moderate function); the database
   checks that an entry goes to the prompt that's running and that only the winner can claim the print. */
"use strict";

const PROMPT_COLS = "id, title, description, starts_at, ends_at, winner_post_id";
const PR = { cur: undefined, at: 0, join: 0 };   // the running prompt (null when there's none), cached for a minute; join = Join was pressed
async function curPrompt(force){
  if (!force && PR.cur !== undefined && Date.now() - PR.at < 60000) return PR.cur;
  const now = new Date().toISOString();
  const { data, error } = await sb.from("cam_prompts").select(PROMPT_COLS).lte("starts_at", now).gt("ends_at", now)
    .order("starts_at", { ascending: false }).limit(1);
  if (error) return PR.cur || null;
  PR.cur = (data && data[0]) || null; PR.at = Date.now();
  return PR.cur;
}
const promptRunning = p => !!p && new Date(p.starts_at).getTime() <= Date.now() && new Date(p.ends_at).getTime() > Date.now();
const dayName = ts => new Date(ts).toLocaleDateString([], { weekday: "long" });
const shortDate = ts => new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
function promptDates(p){
  const end = new Date(new Date(p.ends_at).getTime() - 1);   // a prompt that ends at midnight ends "the day before"
  return shortDate(p.starts_at) + " – " + shortDate(end);
}
function joinPrompt(p){ PR.join = p.id; hit("cam_prompt_join", "join"); go("camera"); }

/* ---------- the banner on Explore ---------- */
function promptBanner(){
  const box = el("div", "pr-ban"); box.hidden = true;
  curPrompt().then(p => {
    if (!p || !document.contains(box)) return;
    const t = btn("pr-ban-t", "", () => go("prompt/" + p.id), "This week's prompt: " + p.title + ". Ends " + dayName(p.ends_at) + ". See the entries");
    t.append(el("span", "pr-ban-k", "This week"), el("span", "pr-ban-n", p.title), el("span", "pr-ban-e", "ends " + dayName(p.ends_at)));
    box.append(t, btn("btn fbtn solid", "Join", () => joinPrompt(p), "Join this week's prompt: " + p.title));
    box.hidden = false;
  });
  return box;
}

/* ---------- picks: the dashboard's picks stay at the top of Explore until the prompt ends ---------- */
const pickOf = p => { const k = p && p.pick; return Array.isArray(k) ? k[0] || null : k || null; };
async function loadPicks(){
  const { data, error } = await sb.from("cam_picks").select("post_id, created_at").gt("until", new Date().toISOString())
    .order("created_at", { ascending: false }).limit(6);
  if (error || !data || !data.length) return [];
  const q = await sb.from("cam_posts").select(COLS).in("id", data.map(r => r.post_id)).eq("hidden", false);
  if (q.error) return [];
  const by = new Map((q.data || []).map(p => [p.id, p]));
  return data.map(r => by.get(r.post_id)).filter(Boolean);
}
/* "Picked by 21" and "Entry: <prompt>" over a post */
function promptLine(p){
  const pk = pickOf(p), pr = p.prompt && !Array.isArray(p.prompt) ? p.prompt : Array.isArray(p.prompt) ? p.prompt[0] : null;
  if (!pk && !pr) return null;
  const line = el("div", "p-pick");
  if (pk){ const m = el("span", "pick-mark"); m.append(el("b", "", "21"), document.createTextNode(" Picked by 21")); line.appendChild(m); }
  if (pr){
    if (pk) line.append(el("span", "", " · "));
    line.appendChild(btn("link", (p.id && pr.winner_post_id === p.id ? "Won " : "Entry: ") + pr.title, () => go("prompt/" + pr.id), "Weekly prompt: " + pr.title + ". See the entries"));
  }
  return line;
}

/* ---------- entering from the review screen ---------- */
function promptReviewUI(){
  const box = $("rvPrompt"); if (!box) return;
  box.hidden = true; box.dataset.id = ""; $("rvPromptIn").checked = false;
  const want = PR.join; PR.join = 0;
  curPrompt().then(p => {
    if (!p || $("review").hidden) return;
    box.dataset.id = p.id; $("rvPromptT").textContent = "Enter this week's prompt: " + p.title;
    $("rvPromptIn").checked = want === p.id; box.hidden = false;
  });
}
function promptEntryId(){
  const box = $("rvPrompt");
  return box && !box.hidden && $("rvPromptIn").checked && box.dataset.id ? +box.dataset.id : null;
}

/* ---------- the prompt page: #prompt (this week's) and #prompt/<id> ---------- */
async function renderPrompt(id){
  const main = clearMain();
  main.appendChild(el("h1", "vh", "Weekly prompt"));
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); main.appendChild(ld);
  let p = null;
  if (id){ const { data } = await sb.from("cam_prompts").select(PROMPT_COLS).eq("id", id).maybeSingle(); p = data; }
  else {
    p = await curPrompt(true);
    if (!p){ const { data } = await sb.from("cam_prompts").select(PROMPT_COLS).order("starts_at", { ascending: false }).limit(1); p = data && data[0]; }
  }
  const { data: past } = await sb.from("cam_prompts").select(PROMPT_COLS).lt("ends_at", new Date().toISOString()).order("starts_at", { ascending: false }).limit(30);
  if (!main.contains(ld)) return;
  ld.remove();
  if (!p){
    const e = el("div", "empty"); e.append(el("h2", "", id ? "This prompt isn't here." : "No prompt right now"), el("p", "", "A new prompt starts soon. Each week, 21 picks favourites and one winner gets a print."));
    e.appendChild(btn("btn", "See the feed", () => go("feed"))); main.appendChild(e); return;
  }
  const running = promptRunning(p), ended = new Date(p.ends_at).getTime() <= Date.now();
  const head = el("section", "pr-head");
  head.append(el("p", "pr-k", running ? "This week's prompt" : ended ? "Weekly prompt" : "Coming up"), el("h1", "", p.title));
  if (p.description) head.appendChild(el("p", "pr-d", p.description));
  const when = el("p", "pr-when", promptDates(p) + (running ? " · ends " + dayName(p.ends_at) : ended ? " · ended" : ""));
  head.appendChild(when);
  if (running) head.appendChild(btn("btn solid", "Join", () => joinPrompt(p), "Join this prompt: " + p.title));
  main.appendChild(head);

  const [{ data: winner }, picks, { data: ents }] = await Promise.all([
    p.winner_post_id ? sb.from("cam_posts").select(COLS).eq("id", p.winner_post_id).eq("hidden", false).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("cam_picks").select("post_id, created_at").eq("prompt_id", p.id).order("created_at", { ascending: false }).limit(30)
      .then(async r => { const ids = (r.data || []).map(x => x.post_id); if (!ids.length) return [];
        const q = await sb.from("cam_posts").select(TILE_COLS).in("id", ids).eq("hidden", false); const by = new Map((q.data || []).map(x => [x.id, x]));
        return ids.map(i => by.get(i)).filter(Boolean); }),
    sb.from("cam_posts").select(TILE_COLS).eq("prompt_id", p.id).eq("hidden", false).order("created_at", { ascending: false }).limit(90)
  ]);
  if (!document.contains(head)) return;
  const sec = (title, idSfx) => { const s = el("section", "pr-sec"), h = el("h2", "", title); h.id = "prS" + idSfx; s.setAttribute("aria-labelledby", h.id); s.appendChild(h); main.appendChild(s); return s; };
  if (winner){
    const s = sec("Winner", "w");
    await Promise.all([markLiked([winner.id]), markFollowing([winner.user_id]), markReposted([winner.id])]);
    s.appendChild(postCard(winner, false));
    if (me && winner.user_id === me.id) claimButton(winner.id, s);
  }
  if (picks.length){ const s = sec("Picked by 21", "p"); s.appendChild(postGrid(picks)); }
  const s = sec(ents && ents.length ? "Entries · " + ents.length + (ents.length === 90 ? "+" : "") : "Entries", "e");
  if (ents && ents.length) s.appendChild(postGrid(ents));
  else s.appendChild(el("p", "pr-none", running ? "No entries yet. Press Join to be the first." : "No entries."));
  const older = (past || []).filter(x => x.id !== p.id);
  if (older.length){
    const ps = sec("Past prompts", "x"), ul = el("ul", "pr-past");
    older.forEach(x => { const li = el("li"); li.appendChild(btn("pr-past-b", "", () => go("prompt/" + x.id), x.title + ", " + promptDates(x)));
      li.lastChild.append(el("b", "", x.title), el("span", "", promptDates(x))); ul.appendChild(li); });
    ps.appendChild(ul);
  }
}

/* ---------- the winner's print: name and address, through the database's own two functions ---------- */
const COUNTRIES = [["US", "United States"], ["GB", "United Kingdom"], ["CA", "Canada"], ["AU", "Australia"], ["NZ", "New Zealand"], ["IE", "Ireland"],
  ["DE", "Germany"], ["FR", "France"], ["ES", "Spain"], ["IT", "Italy"], ["NL", "Netherlands"], ["BE", "Belgium"], ["CH", "Switzerland"], ["AT", "Austria"],
  ["SE", "Sweden"], ["NO", "Norway"], ["DK", "Denmark"], ["FI", "Finland"], ["PT", "Portugal"], ["PL", "Poland"], ["CZ", "Czechia"], ["GR", "Greece"],
  ["JP", "Japan"], ["KR", "South Korea"], ["SG", "Singapore"], ["HK", "Hong Kong"], ["AE", "United Arab Emirates"], ["IL", "Israel"], ["ZA", "South Africa"],
  ["MX", "Mexico"], ["BR", "Brazil"], ["AR", "Argentina"], ["CL", "Chile"], ["CO", "Colombia"], ["IN", "India"], ["PH", "Philippines"], ["NG", "Nigeria"]]
  .sort((a, b) => a[1].localeCompare(b[1]));
const CLAIM_SAY = { open: "Claim your print", claimed: "Change your address", sending: "Your print is being made", sent: "Your print is on its way", "needs you": "Ben will be in touch about your print" };
/* A button (or a line, once the print is on its way) that follows the claim's status */
function claimButton(postId, into){
  const slot = el("div", "claim-slot"); into.appendChild(slot);
  const fill = async () => {
    const { data: st, error } = await sb.rpc("cam_claim_status", { p_post: postId });
    if (error || !st || !document.contains(slot)){ slot.remove(); return; }
    slot.replaceChildren(st === "open" || st === "claimed"
      ? btn("btn fbtn" + (st === "open" ? " solid" : ""), CLAIM_SAY[st], () => claimSheet(postId, fill), st === "open" ? "Claim your print: add the address to send it to" : "Change the address for your print")
      : el("span", "act-said", CLAIM_SAY[st] || ""));
  };
  fill();
  return slot;
}
function claimSheet(postId, then){
  sheet("Claim your print", (card, close) => {
    card.appendChild(el("p", "", "Your post won, so 21 is sending you a print of it. Where should it go? Only Ben sees this, and only to send your print."));
    const form = el("form", "claim"); card.appendChild(form);
    const mk = (id, label, attrs) => { const f = el("div", "field"), l = el("label", "", label), i = el("input"); l.htmlFor = id; i.id = id; i.type = "text"; Object.assign(i, attrs); f.append(l, i); form.appendChild(f); return i; };
    const iN = mk("clN", "Full name", { autocomplete: "name", maxLength: 80, required: true });
    const i1 = mk("cl1", "Street address", { autocomplete: "address-line1", maxLength: 120, required: true });
    const i2 = mk("cl2", "Apartment, suite… (optional)", { autocomplete: "address-line2", maxLength: 120 });
    const iC = mk("clC", "City", { autocomplete: "address-level2", maxLength: 60, required: true });
    const row = el("div", "claim-row"); form.appendChild(row);
    const iS = mk("clS", "State or region", { autocomplete: "address-level1", maxLength: 40 });
    const iZ = mk("clZ", "Postal code", { autocomplete: "postal-code", maxLength: 20, required: true });
    row.append(iS.parentNode, iZ.parentNode);
    const fC = el("div", "field"), lC = el("label", "", "Country"), sC = el("select"); lC.htmlFor = sC.id = "clK"; sC.autocomplete = "country";
    const guess = ((navigator.language || "").split("-")[1] || "US").toUpperCase();
    COUNTRIES.forEach(([k, n]) => { const o = el("option", "", n); o.value = k; if (k === guess) o.selected = true; sC.appendChild(o); });
    if (!COUNTRIES.some(c => c[0] === guess)) sC.value = "US";
    fC.append(lC, sC); form.appendChild(fC);
    const err = el("div", "err"); err.setAttribute("role", "alert");
    const send = el("button", "btn solid block", "Send it here"); send.type = "submit";
    form.append(err, send);
    form.addEventListener("submit", async e => {
      e.preventDefault(); err.textContent = ""; send.disabled = true;
      const { error } = await sb.rpc("cam_claim_prize", { p_post: postId, p_name: iN.value, p_line1: i1.value, p_line2: i2.value, p_city: iC.value, p_state: iS.value, p_zip: iZ.value, p_country: sC.value });
      send.disabled = false;
      if (error){ err.textContent = /Failed to fetch|NetworkError|Load failed/i.test(error.message || "") ? "Couldn't reach 21 Cam. Check your connection and try again." : error.message || "Couldn't save that. Try again."; return; }
      hit("cam_prompt_join", "claim"); close(); toast("Thanks. Your print is on the list."); if (then) then();
    });
  });
}

/* ---------- set-up: the checkbox on the review screen ---------- */
(() => {
  const panel = $("review").querySelector(".rv-panel"), cap = $("rvCapH");
  const box = el("div", "rv-prompt check"); box.id = "rvPrompt"; box.hidden = true;
  const cb = el("input"); cb.type = "checkbox"; cb.id = "rvPromptIn";
  const l = el("label", ""); l.htmlFor = "rvPromptIn"; l.id = "rvPromptT";
  box.append(cb, l);
  panel.insertBefore(box, cap);
})();
