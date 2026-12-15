/* 21 Cam: together.js (plain script; files share one global scope, loaded in order by index.html)
   Making things with other people: remixes (your own take on someone's post, credited to them) and
   collaborators (pass the camera to a friend, or tag who you shot with). The database decides who may
   remix or tag whom (blocks, bans, remixes turned off) and makes the notifications; this file is the app side. */
"use strict";

/* ===================================================================
   Remix: open the camera with a post's look, sliders, layout and timing. The new post says "Remix of @user".
   =================================================================== */
let REMIX = null;   // { id, username } while you're making a remix
const remixOff = p => !!(p.remix_off || (p.cam_profiles && p.cam_profiles.remix_off));
const canRemix = p => !!p && ((me && me.id === p.user_id) || !remixOff(p));
async function remixPost(p){
  if (!(await needMe("Sign up to remix."))) return;
  if (!canRemix(p)) return toast("This post can't be remixed.");
  const user = (p.cam_profiles && p.cam_profiles.username) || "someone";
  const pr = p.preset && lookSig(p.preset.look, p.preset.grade, p.preset.settings) === lookSig(p.look, p.grade, p.adjust)
    ? Object.assign({}, p.preset, { username: p.preset.owner && p.preset.owner.username }) : null;
  applyLook(p.look, p.grade, p.adjust, pr);
  SH.mode = p.mode === "stopmotion" ? "stopmotion" : "auto";
  if (SHUTTER.includes(p.interval_ms)) SH.interval = p.interval_ms;
  SH.layout = LAYOUTS.some(l => l.id === p.layout) && !(SH.mode === "stopmotion" && p.layout === "split") ? p.layout : "single";
  if (SQ) sqStop(true);
  REMIX = { id: p.id, username: user };
  hit("cam_remix", p.look);
  if (location.hash === "#camera" && !$("cam").hidden){ syncOptsBtn(); smUI(); } else go("camera");
  remixUI();
  toast("Remixing @" + user + ": same look, layout and timing. Make it yours.");
}
function remixUI(){
  const on = !!REMIX, t = on ? "Remix of @" + REMIX.username : "";
  const tag = $("camRemix"); if (tag){ tag.hidden = !on; tag.firstChild.textContent = t; }
  const rv = $("rvRemix"); if (rv){ rv.hidden = !on; rv.firstChild.textContent = t; }
}
function dropRemix(){ if (!REMIX) return; const u = REMIX.username; REMIX = null; remixUI(); announce("Not a remix of @" + u + " anymore."); }
window.addEventListener("hashchange", () => { if (location.hash !== "#camera" && REMIX){ REMIX = null; remixUI(); } });

/* The remixes of a post */
function remixList(p){
  sheet("Remixes", (card, close) => {
    const ul = el("ul", "ulist rmx"); card.appendChild(ul);
    const st = el("p", "loading", "Loading…"); st.setAttribute("role", "status"); card.appendChild(st);
    (async () => {
      const { data, error } = await sb.from("cam_posts").select("id, poster, path, look, grade, created_at, user_id, cam_profiles!cam_posts_user_id_fkey(username, avatar, member_no, name_style)")
        .eq("remix_of", p.id).eq("hidden", false).order("created_at", { ascending: false }).limit(60);
      if (error){ st.textContent = "Couldn't load the remixes. "; st.appendChild(btn("link", "Try again", () => { close(); remixList(p); })); return; }
      const list = data || [];
      if (!list.length){ st.textContent = "No remixes yet."; return; }
      st.hidden = true;
      list.forEach(r => {
        const u = Object.assign({ id: r.user_id }, r.cam_profiles || { username: "someone" });
        const li = el("li"), b = btn("who", "", () => { close(); go("p/" + r.id); }, "Open @" + u.username + "'s remix, " + agoLong(r.created_at));
        const im = el("img", "act-thumb"); im.src = MEDIA + (r.poster || r.path); im.alt = ""; im.loading = "lazy";
        const t = el("span"); t.append(nameEl("span", u, { inBtn: true }), el("small", "", lookName(r.look, r.grade) + " · " + ago(r.created_at)));
        b.append(im, t); li.appendChild(b); ul.appendChild(li);
      });
    })();
  });
}
async function setPostRemix(p, off){
  const { error } = await sb.from("cam_posts").update({ remix_off: off }).eq("id", p.id);
  if (error) return toast("Couldn't change that.");
  p.remix_off = off; toast(off ? "Remixes are off for this post" : "People can remix this post");
}

/* ===================================================================
   Collaborators
   =================================================================== */
const COLLAB_COLS = "id, status, user_id, who:cam_profiles!cam_collabs_user_id_fkey(id, username, avatar, member_no, name_style)";
/* collaborators who accepted, then the people tagged in the post */
const withOf = p => { const l = (p.collabs || []).filter(c => c.status === "accepted" && c.who).map(c => Object.assign({ id: c.user_id }, c.who));
  (p.tags || []).forEach(t => { if (t.who && !l.some(u => u.id === t.user_id)) l.push(Object.assign({ id: t.user_id, tag: true }, t.who)); }); return l; };
const myInvite = p => me && (p.collabs || []).find(c => c.user_id === me.id && c.status === "pending");

/* "Remix of @a · with @b and @c" under a post's name */
function postSub(p){
  const bits = [];
  const q = sqSub(p); if (q) bits.push(q);
  if (p.remix_of){
    const s = el("span", "p-src");
    if (p.src && p.src.cam_profiles){ const u = p.src.cam_profiles.username; s.append("Remix of "); s.appendChild(btn("link", "@" + u, () => go("p/" + p.src.id), "Remix of @" + u + "'s post. Open it")); }
    else s.append("Remix");
    bits.push(s);
  }
  const ws = withOf(p);
  if (ws.length){
    const s = el("span", "p-with"); s.append("with ");
    ws.forEach((u, i) => { if (i) s.append(", "); s.appendChild(btn("link", "@" + u.username, () => go("u/" + u.username), "With @" + u.username)); });
    bits.push(s);
  }
  if (!bits.length) return null;
  const line = el("div", "p-sub");
  bits.forEach((b, i) => { if (i) line.append(el("span", "", " · ")); line.appendChild(b); });
  return line;
}
/* On a post you were tagged in: accept or decline right there */
function inviteBar(p, onDone){
  const inv = myInvite(p); if (!inv) return null;
  const by = (p.cam_profiles && p.cam_profiles.username) || "someone";
  const bar = el("div", "inv-bar"); bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Collaborator invite");
  bar.append(el("span", "", "@" + by + " wants to add you as a collaborator."));
  const yes = btn("btn fbtn solid", "Accept", () => answerInvite(p.id, "accepted", () => { inv.status = "accepted"; bar.remove(); onDone && onDone(); }), "Accept: show this post on your profile too");
  const no = btn("btn fbtn", "Decline", () => answerInvite(p.id, "declined", () => { inv.status = "declined"; bar.remove(); }));
  const r = el("div", "twobtn"); r.append(no, yes); bar.appendChild(r);
  return bar;
}
async function answerInvite(postId, status, then){
  if (!me) return;
  const { error } = await sb.from("cam_collabs").update({ status }).eq("post_id", postId).eq("user_id", me.id);
  if (error) return toast("Couldn't save that. Try again.");
  toast(status === "accepted" ? "You're a collaborator. It's on your profile too." : status === "declined" ? "Declined" : "Done");
  refreshActivity(true);
  if (then) then();
}
/* The author's list of collaborators on a post: who's in, who's invited, tag someone */
function collabSheet(p){
  sheet("Collaborators", (card, close) => {
    card.appendChild(el("p", "", "People you tag are asked first. Once they accept, the post shows on their profile too."));
    const ul = el("ul", "ulist"); card.appendChild(ul);
    const st = el("p", "loading", "Loading…"); st.setAttribute("role", "status"); card.appendChild(st);
    const add = btn("btn solid block", "Tag someone", () => pickPerson("Tag a collaborator", async u => {
      const { error } = await sb.from("cam_collabs").insert({ post_id: p.id, user_id: u.id });
      if (error) return toast(/duplicate/i.test(error.message) ? "@" + u.username + " is already tagged." : collabErr(error.message));
      hit("cam_collab", "tag"); toast("Asked @" + u.username + " to join this post"); load();
    }));
    card.appendChild(add);
    const load = async () => {
      const { data, error } = await sb.from("cam_collabs").select(COLLAB_COLS).eq("post_id", p.id).order("created_at", { ascending: true });
      ul.replaceChildren();
      if (error){ st.hidden = false; st.textContent = "Couldn't load collaborators."; return; }
      const list = (data || []).filter(c => c.who);
      st.hidden = !!list.length; if (!list.length) st.textContent = "No one tagged yet.";
      add.hidden = list.length >= 5;
      list.forEach(c => {
        const u = Object.assign({ id: c.user_id }, c.who), li = el("li"), w = el("span", "who"), t = el("span");
        t.append(nameEl("span", u), el("small", "", c.status === "accepted" ? "Collaborator" : c.status === "pending" ? "Invited, hasn't answered" : "Declined"));
        w.append(avatarEl(u, 44), t); li.appendChild(w);
        if (c.status !== "declined") li.appendChild(btn("btn fbtn", "Remove", async () => {
          const { error: e2 } = await sb.from("cam_collabs").delete().eq("id", c.id);
          if (e2) return toast("Couldn't remove them."); li.remove(); p.collabs = (p.collabs || []).filter(x => x.user_id !== c.user_id); toast("Removed @" + u.username);
        }, "Remove @" + u.username));
        ul.appendChild(li);
      });
    };
    load(); void close;
  });
}
function collabErr(m){
  return /tag yourself|own posts|up to 5|20 people an hour|can't tag this person|isn't available/i.test(m) ? m : "Couldn't tag them. Try again.";
}

/* ===================================================================
   Pass the camera: halfway through the 21 photos (or between the two takes of a split) the camera
   waits for the other person. Then the review asks who you shot with.
   =================================================================== */
function passPause(run){
  return new Promise(resolve => {
    const card = $("passCard"); card.hidden = false;
    const go_ = card.querySelector(".pc-go"), no = card.querySelector(".pc-no");
    let done = false;
    const end = ok => { if (done) return; done = true; card.hidden = true; go_.onclick = no.onclick = null; clearInterval(t); resolve(ok); };
    go_.onclick = () => end(true); no.onclick = () => { run.cancel = true; run.why = "Cancelled. Nothing was kept."; end(false); };
    const t = setInterval(() => { if (run.cancel || $("cam").hidden) end(false); }, 200);
    announce("Pass the camera. When your friend is ready, they press Ready."); setTimeout(() => go_.focus(), 60);
  });
}

/* The review screen's "With" section */
function fillWith(){
  const box = $("rvWith"); if (!box) return;
  box.replaceChildren();
  if (ED.pass) box.appendChild(el("p", "seg-l", "You passed the camera. Tag who shot with you: they'll be asked to accept."));
  const ul = el("ul", "with-list");
  (ED.collabs || []).forEach(u => {
    const li = el("li", "with-chip"); li.append(avatarEl(u, 24), el("span", "", "@" + u.username));
    li.appendChild(btn("icon-btn", "", () => { ED.collabs = ED.collabs.filter(x => x.id !== u.id); fillWith(); announce("Removed @" + u.username); $("rvWithAdd") && $("rvWithAdd").focus(); }, "Remove @" + u.username));
    li.lastChild.appendChild(icon(IC.close)); ul.appendChild(li);
  });
  if (ul.children.length) box.appendChild(ul);
  if ((ED.collabs || []).length < 4){
    const b = btn("btn", (ED.collabs || []).length ? "Tag someone else" : "Tag who you shot with", async () => {
      if (!(await needMe("Sign up to tag people."))) return;
      pickPerson("Who did you shoot with?", u => {
        if (me && u.id === me.id) return toast("That's you.");
        if (!ED.collabs.some(x => x.id === u.id)) ED.collabs.push(u);
        fillWith(); announce("Tagged @" + u.username + ". They'll be asked when you post.");
      });
    });
    b.id = "rvWithAdd"; box.appendChild(b);
  }
}
async function tagAfterPost(postId){
  const list = ED.collabs || []; if (!list.length) return;
  const { error } = await sb.from("cam_collabs").insert(list.map(u => ({ post_id: postId, user_id: u.id })));
  if (error) toast("Posted, but " + collabErr(error.message).replace(/^./, c => c.toLowerCase()));
  else hit("cam_collab", ED.pass ? "pass" : "tag");
}

/* ===================================================================
   Set-up
   =================================================================== */
(() => {
  const stage = $("stageIn");
  const tag = el("div", "remix-tag"); tag.id = "camRemix"; tag.hidden = true;
  tag.append(el("span", "", ""), btn("icon-btn", "", dropRemix, "Not a remix: remove the credit")); tag.lastChild.appendChild(icon(IC.close));
  stage.appendChild(tag);
  const pc = el("div", "pass-card"); pc.id = "passCard"; pc.hidden = true; pc.setAttribute("role", "dialog"); pc.setAttribute("aria-labelledby", "passH");
  const h = el("h3", "", "Pass the camera"); h.id = "passH";
  pc.append(h, el("p", "", "Hand the phone to your friend. They shoot the other half."), btn("btn solid pc-go", "Ready"), btn("btn pc-no", "Cancel"));
  stage.appendChild(pc);

  const panel = $("review").querySelector(".rv-panel"), row = panel.querySelector(".rv-row");
  const rr = el("div", "rv-remix"); rr.id = "rvRemix"; rr.hidden = true;
  rr.append(el("span", "", ""), btn("link", "Not a remix", dropRemix, "Not a remix: remove the credit"));
  const hw = el("h3", "", "With"); hw.id = "rvWithH";
  const wb = el("div", "rv-with"); wb.id = "rvWith"; wb.setAttribute("role", "group"); wb.setAttribute("aria-labelledby", "rvWithH");
  [rr, hw, wb].forEach(x => panel.insertBefore(x, row));
})();
