/* 21 Cam: comments.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Who liked a post: the like count opens this list. The database leaves out banned people and anyone
   blocked either way, and only the author sees it when the like count is hidden.
   =================================================================== */
function canSeeLikes(p){ return !p.hide_likes || (me && me.id === p.user_id); }
function likesSheet(p){
  if (!canSeeLikes(p)) return;
  hit("cam_likes_list");
  peopleSheet("Likes", "No likes yet.", async (from, to) => {
    const { data, error } = await sb.rpc("cam_post_likers", { p_post: p.id, p_offset: from, p_limit: to - from + 1 });
    if (error) return { data: null, error };
    // the follow state comes with each person, so the list needs no second request
    (data || []).forEach(r => { if (r.following) following.add(r.id); else following.delete(r.id); });
    return { data: (data || []).map(r => ({ p: r })), error: null };
  }, { known: true });
}
/* the like count next to the heart: a button of its own that opens the list (hidden from others when the author hides it) */
function likeCountBtn(p, lc){
  const b = btn("act-n", "", () => likesSheet(p)); b.appendChild(lc);
  b._set = () => { const n = +lc.textContent || 0; b.hidden = !canSeeLikes(p);
    b.setAttribute("aria-label", (n === 1 ? "1 like" : n + " likes") + ". See who liked this"); };
  b._set(); return b;
}

/* ===================================================================
   Comments, in threads like Instagram: replies hang under the top-level comment they belong to,
   collapsed until "View 3 replies". Names, photos and @mentions open profiles; Back comes back to the
   same post with the same thread open and scrolled to the same place.
   =================================================================== */
const COM_COLS = "id, body, created_at, user_id, parent_id, reply_to, deleted, cam_profiles!cam_comments_user_id_fkey(username, avatar, member_no, name_style)";
function comments(p, countEl, opts){
  if (!opts || typeof opts !== "object") opts = { hl: +opts || 0 };
  const bump = d => { if (!countEl) return; countEl.textContent = String(Math.max(0, (+countEl.textContent || 0) + d)); if (countEl._set) countEl._set(); };
  sheet("Comments", (card, close) => {
    const ul = el("ul", "coms"); card.appendChild(ul);
    const open = new Set(opts.open || []);   // threads that are expanded
    const mineP = !!(me && me.id === p.user_id);
    // leaving for a profile: remember where we were, so Back reopens this
    const goProfile = name => {
      history.replaceState(Object.assign({}, history.state, { com: { post: p.id, open: [...open], scroll: card.scrollTop, hash: location.hash } }), "");
      close(); go("u/" + name);
    };
    ul.addEventListener("click", e => { const a = e.target.closest && e.target.closest("a.mention"); if (!a) return; e.preventDefault(); goProfile(decodeURIComponent(a.getAttribute("href").replace(/^#u\//, ""))); });

    const replyBar = el("div", "reply-bar"); replyBar.hidden = true; card.appendChild(replyBar);
    const off = el("p", "com-off", "Comments are turned off for this post."); off.hidden = !p.comments_off; card.appendChild(off);
    const form = el("form", "com-form"); const inp = el("input"); inp.maxLength = 300; inp.placeholder = "Add a comment"; inp.setAttribute("aria-label", "Add a comment"); inp.autocomplete = "off";
    const send = el("button", "btn solid", "Post"); send.type = "submit"; form.append(inp, send, mentionAuto(inp, "up")); card.appendChild(form);
    form.hidden = !!p.comments_off;
    let replyTo = null;
    const setReply = c => {
      const was = replyTo; replyTo = c; replyBar.hidden = !c; replyBar.replaceChildren();
      if (was && was.prefix && inp.value.startsWith(was.prefix)) inp.value = inp.value.slice(was.prefix.length);
      if (c){
        const x = btn("rb-x", "", () => { setReply(null); inp.focus(); }, "Cancel reply"); x.appendChild(icon(IC.close));
        replyBar.append(el("span", "", "Replying to @" + c.username), x);
        // replying to a reply: it joins the same thread and starts with their name
        if (c.nested){ c.prefix = "@" + c.username + " "; if (!inp.value.startsWith(c.prefix)) inp.value = (c.prefix + inp.value).slice(0, 300); }
        inp.setAttribute("aria-label", "Reply to @" + c.username); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
      } else inp.setAttribute("aria-label", "Add a comment");
    };

    const who = c => ({ id: c.user_id, username: (c.cam_profiles && c.cam_profiles.username) || "someone", avatar: (c.cam_profiles || {}).avatar, member_no: (c.cam_profiles || {}).member_no, name_style: (c.cam_profiles || {}).name_style });
    const del = c => confirmSheet(c.parent_id ? "Delete this reply?" : "Delete this comment?", c.user_id === (me && me.id) ? "It's gone for good." : "It's gone for good. You can delete any comment on your own post.", "Delete", async () => {
      const { data, error } = await sb.rpc("cam_delete_comment", { p_id: c.id });
      if (error) return toast(/only delete/.test(error.message) ? error.message : "Couldn't delete it.");
      if (data !== "gone") bump(-1);
      announce("Comment deleted"); load();
    });
    const row = (c, top) => {
      const li = el("li", c.parent_id ? "c-reply" : "c-top"); li.dataset.cid = c.id;
      if (c.deleted || c.gone){ li.classList.add("gone"); li.appendChild(el("span", "body gone-t", c.gone ? "Comment unavailable" : "Comment deleted")); return li; }
      const u = who(c);
      const av = btn("com-av", "", () => goProfile(u.username), "Open @" + u.username + "'s profile"); av.appendChild(avatarEl(u, c.parent_id ? 26 : 32));
      const body = el("div", "body");
      // the name is a button to the profile; the early-member badge beside it stays its own button, as everywhere
      const nb = el("span", "uname"), nbb = btn("com-name", "", () => goProfile(u.username), "@" + u.username + ". Open profile"); nbb.appendChild(el("b", "un-t" + nsCls(u.name_style), "@" + u.username)); nb.appendChild(nbb);
      const bdg = badgeEl(u); if (bdg) nb.appendChild(bdg);
      body.append(nb, " ", richText(c.body, true), el("span", "when", ago(c.created_at)));
      const acts = el("div", "acts");
      if (!p.comments_off) acts.appendChild(btn("x", "Reply", async () => { if (!(await needMe("Sign up to reply."))) return; setReply({ id: c.id, top: top.id, username: u.username, nested: !!c.parent_id }); }, "Reply to @" + u.username));
      const canDel = !!(me && (me.id === c.user_id || mineP));
      acts.appendChild(btn("x", canDel ? "Delete" : "Report", () => canDel ? del(c) : report({ comment_id: c.id }, "comment"), (canDel ? "Delete" : "Report") + " this " + (c.parent_id ? "reply" : "comment") + " by @" + u.username));
      li.append(av, body, acts);
      return li;
    };

    let firstLoad = true, myLoad = 0;
    const load = async focusId => {
      const n = ++myLoad;
      const { data, error } = await sb.from("cam_comments").select(COM_COLS).eq("post_id", p.id).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(500);
      if (n !== myLoad) return;
      ul.replaceChildren();
      if (error){ const li = el("li"); li.append(el("span", "body", "Couldn't load the comments. "), btn("link", "Try again", () => load())); ul.appendChild(li); return; }
      const all = data || [], byId = new Map(all.map(c => [c.id, c])), tops = [], kids = new Map();
      all.forEach(c => {
        if (!c.parent_id){ tops.push(c); return; }
        if (!byId.has(c.parent_id)){ const ph = { id: c.parent_id, gone: true, created_at: c.created_at }; byId.set(ph.id, ph); tops.push(ph); }   // its comment was hidden
        if (!kids.has(c.parent_id)) kids.set(c.parent_id, []); kids.get(c.parent_id).push(c);
      });
      const shown = tops.filter(t => !(t.deleted || t.gone) || (kids.get(t.id) || []).length);
      const target = +(focusId || (firstLoad ? opts.hl : 0)) || 0, tc = target && byId.get(target);
      if (tc && tc.parent_id) open.add(tc.parent_id);   // a reply from a notification: its thread opens
      if (!shown.length){ const li = el("li"); const s = el("span", "body", p.comments_off ? "No comments." : "No comments yet."); s.style.color = "var(--g1)"; li.appendChild(s); ul.appendChild(li); }
      shown.forEach(t => {
        ul.appendChild(row(t, t));
        const rs = kids.get(t.id) || []; if (!rs.length) return;
        const box = el("li", "thread"), sub = el("ul", "coms replies"); sub.id = "thr" + t.id;
        const tg = btn("com-more", "", () => { setOpen(!open.has(t.id)); if (open.has(t.id) && sub.firstElementChild) sub.firstElementChild.scrollIntoView({ block: "nearest" }); });
        tg.setAttribute("aria-controls", sub.id);
        const setOpen = v => { if (v) open.add(t.id); else open.delete(t.id); sub.hidden = !v; tg.setAttribute("aria-expanded", String(v));
          tg.textContent = v ? "Hide replies" : "View " + rs.length + (rs.length === 1 ? " reply" : " replies"); };
        rs.forEach(r => sub.appendChild(row(r, t)));
        box.append(tg, sub); ul.appendChild(box); setOpen(open.has(t.id));
      });
      if (firstLoad && opts.scroll != null) card.scrollTop = opts.scroll;
      if (target){ const hl = ul.querySelector('li[data-cid="' + target + '"]'); if (hl){ hl.classList.add("hl"); hl.scrollIntoView({ block: focusId ? "nearest" : "center" }); }
        if (focusId && !(tc && tc.parent_id)) card.scrollTop = card.scrollHeight; }   // your new comment is the last one
      firstLoad = false;
    };
    form.addEventListener("submit", async e => {
      e.preventDefault(); let body = inp.value.trim(); if (!body) return;
      if (!(await needMe("Sign up to comment."))) return;
      send.disabled = true;
      const r = { post_id: p.id, user_id: me.id, body };
      if (replyTo) r.parent_id = replyTo.id;   // the database hangs it under the top-level comment
      const { data, error } = await sb.from("cam_comments").insert(r).select("id, parent_id").single();
      send.disabled = false;
      if (error) return toast(/Slow down/.test(error.message) ? "Slow down a little. Try again later." : /Comments are off|isn't there anymore/.test(error.message) ? error.message : "Couldn't post that.");
      inp.value = ""; setReply(null); bump(1);
      if (data && data.parent_id) open.add(data.parent_id);
      load(data && data.id);
    });
    load();
  });
}
/* Back from a profile opened in the comments: the same post, comments open, same threads, same place */
function restoreComments(){
  const st = history.state && history.state.com;
  if (!st || st.hash !== location.hash) return;
  history.replaceState(Object.assign({}, history.state, { com: null }), "");
  const o = { open: st.open || [], scroll: st.scroll };
  const art = document.querySelector('#main article.post[data-id="' + st.post + '"]');
  if (art && art._comments){ art.scrollIntoView({ block: "start" }); art._comments(o); return; }
  sb.from("cam_posts").select(COLS).eq("id", st.post).maybeSingle().then(({ data }) => { if (data) comments(data, null, o); });
}
