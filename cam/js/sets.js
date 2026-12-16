/* 21 Cam: sets.js (plain script; files share one global scope, loaded in order by index.html)
   Group sets: a named set that up to 21 people fill with their posts and Dailies, shown as one grid, newest first.
   The owner names it, picks a cover, makes it public or members-only, and invites people by @username (they accept
   or decline from Activity or the set's page). Members add their own posts and Dailies and can leave. Public sets
   show in a Sets row on profiles and can be shared by link (#s/<id>). The database checks who can see and add what;
   members-only sets are invisible to everyone else. */
"use strict";

const SET_COLS = "id, name, visibility, item_count, member_count, owner_id, cover_post_id, created_at, updated_at, cover:cam_posts!cam_sets_cover_post_id_fkey(poster, path), owner:cam_profiles!cam_sets_owner_id_fkey(id, username, avatar, member_no, name_style)";
const setName = s => s.name + " · " + s.item_count + (s.item_count === 1 ? " post" : " posts");
function setFriendly(error, fallback){
  const m = (error && error.message) || "";
  return /^(You|A set|The cover|Only the set|There's no|Your account|Give)/.test(m) ? m : fallback;
}

/* ---------- loading: someone's sets (theirs and the ones they're in) ---------- */
async function loadSets(uid){
  const [{ data: own }, { data: inn }] = await Promise.all([
    sb.from("cam_sets").select(SET_COLS).eq("owner_id", uid).order("updated_at", { ascending: false }).limit(40),
    sb.from("cam_set_members").select("set:cam_sets!cam_set_members_set_id_fkey(" + SET_COLS + ")").eq("user_id", uid).eq("status", "member").limit(40)
  ]);
  const mine = me && me.id === uid;
  const all = (own || []).concat((inn || []).map(r => r.set).filter(Boolean));
  // on someone else's profile only public sets show (members-only ones stay on the set's own page)
  return all.filter((s, i) => all.findIndex(x => x.id === s.id) === i && (mine || s.visibility === "public"))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}
async function setCovers(list){   // a set without a cover shows its newest post
  const need = list.filter(s => !s.cover); if (!need.length) return list;
  const { data } = await sb.from("cam_set_items").select("set_id, created_at, post:cam_posts!cam_set_items_post_id_fkey(poster, path), daily:cam_dailies!cam_set_items_daily_id_fkey(poster)")
    .in("set_id", need.map(s => s.id)).order("created_at", { ascending: false }).limit(80);
  need.forEach(s => { const r = (data || []).find(x => x.set_id === s.id && (x.post || x.daily)); if (r) s.cover = r.post || r.daily; });
  return list;
}

/* ---------- the Sets row on a profile ---------- */
function setsRow(prof){
  const mine = !!(me && me.id === prof.id);
  const sec = el("section", "colls sets"); sec.hidden = true;
  const top = el("div", "colls-top"), h = el("h2", "", "Sets"); h.id = "setsH"; top.appendChild(h);
  sec.setAttribute("aria-labelledby", h.id); sec.appendChild(top);
  const ul = el("ul", "colls-row"); sec.appendChild(ul);
  loadSets(prof.id).then(setCovers).then(list => {
    if (!sec.isConnected || (!list.length && !mine)) return;
    list.forEach(s => {
      const li = el("li"), b = btn("coll", "", () => go("s/" + s.id), "Open set " + setName(s) + (s.visibility === "members" ? ", members only" : "") + (s.owner_id !== prof.id && s.owner ? ", made by @" + s.owner.username : ""));
      const f = el("span", "coll-cover");
      if (s.cover){ const im = el("img"); im.src = MEDIA + (s.cover.poster || s.cover.path); im.alt = ""; im.loading = "lazy"; f.appendChild(im); }
      if (s.visibility === "members"){ const k = el("span", "set-lock", "Members"); k.setAttribute("aria-hidden", "true"); f.appendChild(k); }
      b.append(f, el("span", "coll-name", s.name), el("span", "coll-n", String(s.item_count)));
      b.lastChild.setAttribute("aria-hidden", "true");
      li.appendChild(b); ul.appendChild(li);
    });
    if (mine){
      const li = el("li"), b = btn("coll coll-new", "", () => newSet(), "New set");
      const f = el("span", "coll-cover"); f.appendChild(icon('<path d="M12 6v12M6 12h12"/>'));
      b.append(f, el("span", "coll-name", "New set")); li.appendChild(b); ul.appendChild(li);
    }
    sec.hidden = false;
  });
  return sec;
}

/* ---------- making and editing ---------- */
function setSheet(title, s, yes, save){
  sheet(title, (card, close) => {
    const f = el("div", "field"), lab = el("label", "", "Name"), inp = el("input"); inp.id = "setNameIn"; lab.htmlFor = inp.id;
    inp.maxLength = 40; inp.value = s ? s.name : ""; inp.autocomplete = "off"; inp.placeholder = "Summer with friends";
    f.append(lab, inp); card.appendChild(f);
    let vis = s ? s.visibility : "public";
    const vh = el("p", "opt-h", "Who can see it"); vh.id = "setVisH";
    const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", vh.id);
    const note = el("p", "rv-note");
    const sync = () => { seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === vis)));
      note.textContent = vis === "public" ? "Anyone can see it. It shows on your profile and can be shared by link." : "Only the people in it can see it."; };
    [["public", "Public"], ["members", "Members only"]].forEach(([v, t]) => { const b = btn("", t, () => { vis = v; sync(); }); b.dataset.v = v; seg.appendChild(b); });
    sync(); card.append(vh, seg, note);
    const err = el("p", "err"); err.setAttribute("role", "alert"); card.appendChild(err);
    const row = el("div", "twobtn"), go2 = btn("btn solid", yes);
    const submit = async () => {
      const name = inp.value.trim().replace(/\s+/g, " ");
      if (!name){ err.textContent = "Give the set a name."; inp.focus(); return; }
      go2.disabled = true; const msg = await save(name, vis); go2.disabled = false;
      if (msg){ err.textContent = msg; return; }
      close();
    };
    go2.addEventListener("click", submit);
    inp.addEventListener("keydown", e => { if (e.key === "Enter"){ e.preventDefault(); submit(); } });
    row.append(btn("btn", "Cancel", close), go2); card.appendChild(row);
    setTimeout(() => inp.focus(), 60);
  });
}
async function newSet(){
  if (!(await needMe("Sign up to make sets."))) return;
  setSheet("New set", null, "Create", async (name, visibility) => {
    const { data, error } = await sb.from("cam_sets").insert({ name, visibility }).select("id").single();
    if (error) return setFriendly(error, "Couldn't make it. Try again.");
    hit("cam_set_create", visibility); toast("Made " + name); go("s/" + data.id); return null;
  });
}

/* ---------- a set's page: #s/<id> ---------- */
async function renderSet(id){
  const main = clearMain();
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); main.appendChild(ld);
  const [{ data: s }, { data: mem }] = await Promise.all([
    sb.from("cam_sets").select(SET_COLS).eq("id", id).maybeSingle(),
    sb.from("cam_set_members").select("user_id, status, who:cam_profiles!cam_set_members_user_id_fkey(id, username, avatar, member_no, name_style)").eq("set_id", id).limit(30)
  ]);
  if (!main.contains(ld)) return;
  ld.remove();
  if (!s || !s.owner){ const e = el("div", "empty"); e.append(el("h2", "", "This set isn't here."), el("p", "", "It may be members-only, or it was deleted.")); e.appendChild(btn("btn", "See the feed", () => go("feed"))); main.appendChild(e); return; }
  hit("cam_set_open", s.visibility);
  const members = (mem || []).filter(m => m.who), myRow = me ? members.find(m => m.user_id === me.id) : null;
  const role = me && me.id === s.owner_id ? "owner" : myRow ? myRow.status : null;
  const head = el("section", "coll-head set-head"), back = el("a", "coll-by");
  back.href = "#u/" + encodeURIComponent(s.owner.username); back.append(icon(IC.back), document.createTextNode("@" + s.owner.username));
  back.setAttribute("aria-label", "Back to @" + s.owner.username + "'s profile");
  const t = el("div", "coll-title"), h = el("h1", "", s.name);
  const people = [s.owner].concat(members.filter(m => m.status === "member").map(m => m.who));
  const sub = el("p", "coll-count", s.item_count + (s.item_count === 1 ? " post" : " posts") + " · " + people.length + (people.length === 1 ? " person" : " people") + (s.visibility === "members" ? " · members only" : ""));
  t.append(h);
  const more = btn("icon-btn", "", () => setMenu(s, role, members), "Options for " + s.name); more.appendChild(icon(IC.dots)); t.appendChild(more);
  head.append(back, t, sub);
  const avs = el("div", "set-people"); people.slice(0, 8).forEach(u => { const a = btn("set-av", "", () => go("u/" + u.username), "@" + u.username); a.appendChild(avatarEl(u, 28)); avs.appendChild(a); });
  head.appendChild(avs);
  const acts = el("div", "acts");
  if (role === "invited"){
    acts.append(el("p", "set-inv", "@" + s.owner.username + " invited you to this set."),
      btn("btn", "Decline", () => setAnswer(s, false), "Decline the invite to " + s.name), btn("btn solid", "Accept", () => setAnswer(s, true), "Accept the invite to " + s.name));
  } else if (role === "owner" || role === "member"){
    acts.appendChild(btn("btn solid", "Add", () => setAdd(s), "Add your posts or Dailies to " + s.name));
    if (role === "owner") acts.appendChild(btn("btn", "Invite", () => setInvite(s, members), "Invite people to " + s.name));
  }
  if (s.visibility === "public") acts.appendChild(btn("btn", "Share", () => setShare(s), "Share a link to " + s.name));
  if (acts.children.length) head.appendChild(acts);
  main.appendChild(head);
  const body = el("div"); main.appendChild(body);
  const { data: items, error } = await sb.from("cam_set_items").select("id, added_by, created_at, post:cam_posts!cam_set_items_post_id_fkey(" + TILE_COLS + "), daily:cam_dailies!cam_set_items_daily_id_fkey(id, path, poster, fps, bounce, frames, timing, look, grade, user_id, created_at, playback)")
    .eq("set_id", s.id).order("created_at", { ascending: false }).limit(200);
  if (!main.contains(body)) return;
  if (error){ const e = el("p", "loading", "Couldn't load this set. "); e.appendChild(btn("link", "Try again", () => route())); body.appendChild(e); return; }
  const rows = (items || []).map(r => r.post ? Object.assign(r.post, { set_item: r.id }) : r.daily ? Object.assign({}, r.daily, { kind: "loop", daily: true, set_item: r.id, id: "d" + r.daily.id }) : null).filter(Boolean);
  if (!rows.length){ const e = el("div", "empty"); e.appendChild(el("p", "", role === "owner" || role === "member" ? "Nothing here yet. Press Add to put your posts or Dailies in it." : "Nothing here yet.")); body.appendChild(e); return; }
  body.appendChild(postGrid(rows));
}
async function setAnswer(s, yes){
  const { data, error } = await sb.rpc("cam_set_answer", { p_set: s.id, p_accept: yes });
  if (error){ toast(setFriendly(error, "Couldn't do that. Try again.")); return; }
  if (!data){ toast("That invite isn't there anymore."); }
  else toast(yes ? "You're in " + s.name : "Declined");
  refreshActivity(true);
  if (yes) route(); else go(current === "activity" ? "activity" : "feed");
}
function setShare(s){
  const url = location.href.split("#")[0] + "#s/" + s.id;
  if (navigator.share) navigator.share({ title: s.name + " on 21 Cam", url }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Link copied"), () => toast(url));
  else toast(url);
}
/* add your own posts and (live) Dailies */
async function setAdd(s){
  const [{ data: posts }, { data: dl }, { data: have }] = await Promise.all([
    sb.from("cam_posts").select("id, poster, path, look, grade, caption, created_at").eq("user_id", me.id).eq("hidden", false).eq("live", true).order("created_at", { ascending: false }).limit(60),
    sb.rpc("cam_daily_list", { p_user: me.id, p_archive: false }),
    sb.from("cam_set_items").select("post_id, daily_id").eq("set_id", s.id).eq("added_by", me.id).limit(500)
  ]);
  const got = new Set((have || []).map(r => r.post_id ? "p" + r.post_id : "d" + r.daily_id));
  const opts = (dl || []).map(d => ({ k: "d" + d.id, img: d.poster, label: "Daily · " + agoLong(d.created_at) })).concat((posts || []).map(p => ({ k: "p" + p.id, img: p.poster || p.path, label: p.caption ? p.caption.slice(0, 40) : lookName(p.look, p.grade) + " · " + agoLong(p.created_at) })))
    .filter(o => !got.has(o.k));
  sheet("Add to " + s.name, (card, close) => {
    if (!opts.length){ card.appendChild(el("p", "", "Everything you've posted is already in this set, or you haven't posted yet.")); card.appendChild(btn("btn block", "Close", close)); return; }
    const ul = el("ul", "set-pick"); const pick = new Set();
    opts.forEach(o => {
      const li = el("li"), id = "sp-" + o.k, cb = el("input"), l = el("label"); cb.type = "checkbox"; cb.id = id; l.htmlFor = id;
      const im = el("img"); im.src = MEDIA + o.img; im.alt = ""; im.loading = "lazy";
      l.append(im, el("span", "", o.label));
      cb.addEventListener("change", () => { cb.checked ? pick.add(o.k) : pick.delete(o.k); go2.textContent = pick.size ? "Add " + pick.size : "Add"; });
      li.append(cb, l); ul.appendChild(li);
    });
    const err = el("p", "err"); err.setAttribute("role", "alert");
    const row = el("div", "twobtn"), go2 = btn("btn solid", "Add", async () => {
      if (!pick.size){ err.textContent = "Choose at least one."; return; }
      go2.disabled = true;
      const rows = [...pick].map(k => k[0] === "p" ? { set_id: s.id, post_id: +k.slice(1) } : { set_id: s.id, daily_id: +k.slice(1) });
      const { error } = await sb.from("cam_set_items").insert(rows);
      go2.disabled = false;
      if (error){ err.textContent = setFriendly(error, "Couldn't add them. Try again."); return; }
      close(); toast(rows.length === 1 ? "Added 1" : "Added " + rows.length); route();
    });
    card.append(ul, err); row.append(btn("btn", "Cancel", close), go2); card.appendChild(row);
  });
}
/* invite by @username; the list shows who's in, who's invited, and (for the owner) Remove */
function setInvite(s, members){
  sheet("Invite to " + s.name, (card, close) => {
    card.appendChild(el("p", "", "Up to 21 people, you included. They'll be asked to accept."));
    const f = el("div", "field"), lab = el("label", "", "Username"), inp = el("input"); inp.id = "setInvIn"; lab.htmlFor = inp.id;
    inp.autocomplete = "off"; inp.placeholder = "@username"; inp.maxLength = 31; inp.autocapitalize = "none"; f.append(lab, inp);
    const err = el("p", "err"); err.setAttribute("role", "alert");
    const send = btn("btn solid", "Invite", async () => {
      const u = inp.value.trim(); if (!u){ err.textContent = "Type a username."; inp.focus(); return; }
      send.disabled = true; err.textContent = "";
      const { data, error } = await sb.rpc("cam_set_invite", { p_set: s.id, p_username: u });
      send.disabled = false;
      if (error){ err.textContent = setFriendly(error, "Couldn't invite them. Try again."); return; }
      const name = "@" + u.replace(/^@/, "").toLowerCase();
      toast(data === "already" ? name + " is already invited" : "Invited " + name); inp.value = ""; inp.focus();
      announce(data === "already" ? name + " is already invited" : "Invited " + name);
    });
    inp.addEventListener("keydown", e => { if (e.key === "Enter"){ e.preventDefault(); send.click(); } });
    card.append(f, err, send);
    if (members.length){
      card.appendChild(el("p", "opt-h", "People"));
      const ul = el("ul", "ulist set-mem");
      members.forEach(m => {
        const li = el("li"); li.append(avatarEl(m.who, 32), el("span", "", "@" + m.who.username + (m.status === "invited" ? " · invited" : "")));
        li.appendChild(btn("btn fbtn", "Remove", () => confirmSheet("Remove @" + m.who.username + "?", "Their posts and Dailies come out of this set too.", "Remove", async () => {
          const { error } = await sb.from("cam_set_members").delete().eq("set_id", s.id).eq("user_id", m.user_id);
          if (error){ toast("Couldn't remove them."); return; }
          toast("Removed @" + m.who.username); li.remove(); route();
        }), "Remove @" + m.who.username + " from the set"));
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    card.appendChild(btn("btn block", "Done", () => { close(); route(); }));
    setTimeout(() => inp.focus(), 60);
  });
}
function setMenu(s, role, members){
  sheet(s.name, (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
    if (role === "owner"){
      add("Rename or change who can see it", () => setSheet("Edit set", s, "Save", async (name, visibility) => {
        const { error } = await sb.from("cam_sets").update({ name, visibility }).eq("id", s.id);
        if (error) return setFriendly(error, "Couldn't save it. Try again.");
        toast("Saved"); route(); return null;
      }));
      add("Choose the cover", () => setCoverPick(s));
      add("Invite people", () => setInvite(s, members));
      add("Remove posts", () => setRemove(s, true));
      add("Delete set", () => confirmSheet("Delete " + s.name + "?", "The posts and Dailies stay where they are. Only the set goes.", "Delete", async () => {
        const { error } = await sb.from("cam_sets").delete().eq("id", s.id);
        if (error) return toast("Couldn't delete it.");
        toast("Deleted " + s.name); go("u/" + me.username);
      }));
    } else if (role === "member"){
      add("Remove my posts", () => setRemove(s, false));
      add("Leave set", () => confirmSheet("Leave " + s.name + "?", "Your posts and Dailies come out of the set.", "Leave", async () => {
        const { error } = await sb.from("cam_set_members").delete().eq("set_id", s.id).eq("user_id", me.id);
        if (error) return toast("Couldn't leave it.");
        toast("You left " + s.name); go("u/" + me.username);
      }));
    }
    if (s.visibility === "public") add("Share", () => setShare(s));
    add("Cancel", () => {});
  });
}
async function setCoverPick(s){
  const { data } = await sb.from("cam_set_items").select("post:cam_posts!cam_set_items_post_id_fkey(id, poster, path, caption, look, grade)").eq("set_id", s.id).not("post_id", "is", null).order("created_at", { ascending: false }).limit(60);
  const list = (data || []).map(r => r.post).filter(Boolean);
  if (!list.length){ toast("Add a post first. Dailies can't be the cover."); return; }
  sheet("Choose the cover", (card, close) => {
    const ul = el("ul", "set-pick cover");
    list.forEach(p => { const li = el("li"), b = btn("set-cov", "", async () => {
      const { error } = await sb.from("cam_sets").update({ cover_post_id: p.id }).eq("id", s.id);
      if (error){ toast(setFriendly(error, "Couldn't change the cover.")); return; }
      close(); toast("Cover changed"); route();
    }, "Use this as the cover" + (p.caption ? ": " + p.caption : "") + (s.cover_post_id === p.id ? ", the cover now" : ""));
      const im = el("img"); im.src = MEDIA + (p.poster || p.path); im.alt = ""; b.appendChild(im); if (s.cover_post_id === p.id) b.setAttribute("aria-current", "true"); li.appendChild(b); ul.appendChild(li); });
    card.append(ul, btn("btn block", "Cancel", close));
  });
}
async function setRemove(s, all){
  let q = sb.from("cam_set_items").select("id, added_by, post:cam_posts!cam_set_items_post_id_fkey(id, poster, path, caption, look, grade), daily:cam_dailies!cam_set_items_daily_id_fkey(id, poster)").eq("set_id", s.id);
  if (!all) q = q.eq("added_by", me.id);
  const { data } = await q.order("created_at", { ascending: false }).limit(200);
  const list = (data || []).filter(r => r.post || r.daily);
  if (!list.length){ toast("Nothing to remove."); return; }
  arrangeSheet(all ? "Remove posts" : "Remove my posts", list.map((r, k) => ({ id: r.id, label: r.daily ? "Daily" : r.post.caption ? r.post.caption.slice(0, 40) : "Post " + (k + 1) + " · " + lookName(r.post.look, r.post.grade), img: MEDIA + (r.daily ? r.daily.poster : r.post.poster || r.post.path) })), { remove: true, noMove: true }, async (ids, removed) => {
    if (removed.length){ const { error } = await sb.from("cam_set_items").delete().eq("set_id", s.id).in("id", removed); if (error) return "Couldn't remove those. Try again."; }
    toast(removed.length ? "Removed " + removed.length : "No changes"); route(); return null;
  });
}

/* "Add to a set" from a post's menu: the sets you own or are in */
async function addToSet(item){
  const all = await loadSets(me.id);
  sheet("Add to a set", (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    all.forEach(s => m.appendChild(btn("", s.name + (s.visibility === "members" ? " · members only" : ""), async () => {
      const { error } = await sb.from("cam_set_items").insert(Object.assign({ set_id: s.id }, item));
      if (error){ toast(/duplicate/i.test(error.message || "") ? "It's already in " + s.name : setFriendly(error, "Couldn't add it. Try again.")); return; }
      close(); toast("Added to " + s.name);
    }, "Add to " + setName(s))));
    m.appendChild(btn("", "New set", () => { close(); newSet(); }));
    m.appendChild(btn("", "Cancel", close));
  });
}
