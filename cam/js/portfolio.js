/* 21 Cam: portfolio.js (plain script; files share one global scope, loaded in order by index.html)
   Pinned posts (up to 3, top of your profile grid) and collections (named albums of your posts and reposts). */
"use strict";

const PIN_MAX = 3;
const TILE_COLS = "id, kind, path, poster, fps, bounce, frames, timing, look, grade, caption, like_count, created_at, user_id, live";
const COLL_COLS = "id, name, item_count, position, user_id, items:cam_collection_items(position, post:cam_posts!cam_collection_items_post_id_fkey(id, poster, path))";

/* ---------- pins ---------- */
function myPins(){ return (me && Array.isArray(me.pins)) ? me.pins : []; }
function isPinned(p){ return myPins().includes(p.id); }
async function setPin(p, on){
  if (!me || p.user_id !== me.id) return;
  let pins = myPins().filter(id => id !== p.id);
  if (on){
    if (pins.length >= PIN_MAX){ toast("You can pin up to 3 posts. Unpin one first."); return; }
    pins = [p.id].concat(pins);
  }
  const { data, error } = await sb.from("cam_profiles").update({ pins }).eq("id", me.id).select("pins").single();
  if (error){ toast(/pin/i.test(error.message || "") ? error.message : "Couldn't change your pins. Try again."); return; }
  me.pins = data.pins || [];
  toast(on ? "Pinned to your profile" : "Unpinned");
  if (current === "me" || current === "u/" + me.username) route();
}

/* ---------- loading ---------- */
async function loadCollections(uid){
  const { data, error } = await sb.from("cam_collections").select(COLL_COLS).eq("user_id", uid)
    .order("position", { ascending: true }).order("position", { referencedTable: "items", ascending: true }).limit(4, { referencedTable: "items" });
  if (error) return null;
  return (data || []).map(c => Object.assign(c, { cover: ((c.items || []).find(i => i.post) || {}).post || null }));
}
function collName(c){ return c.name + " · " + c.item_count + (c.item_count === 1 ? " post" : " posts"); }

/* ---------- the row of covers on a profile ---------- */
function collectionRow(prof, list, mine){
  const sec = el("section", "colls"), hid = "collH";
  const top = el("div", "colls-top"), h = el("h2", "", "Collections"); h.id = hid;
  top.appendChild(h);
  if (mine && list.length > 1) top.appendChild(btn("link colls-arr", "Arrange", () => arrangeCollections(list), "Arrange your collections"));
  sec.setAttribute("aria-labelledby", hid);
  sec.appendChild(top);
  const ul = el("ul", "colls-row");
  list.forEach(c => {
    const li = el("li"), b = btn("coll", "", () => go("c/" + c.id), "Open collection " + collName(c));
    const f = el("span", "coll-cover");
    if (c.cover){ const im = el("img"); im.src = MEDIA + (c.cover.poster || c.cover.path); im.alt = ""; im.loading = "lazy"; f.appendChild(im); }
    b.append(f, el("span", "coll-name", c.name), el("span", "coll-n", String(c.item_count)));
    b.lastChild.setAttribute("aria-hidden", "true");
    li.appendChild(b); ul.appendChild(li);
  });
  if (mine){
    const li = el("li"), b = btn("coll coll-new", "", () => newCollection(() => route()), "New collection");
    const f = el("span", "coll-cover"); f.appendChild(icon('<path d="M12 6v12M6 12h12"/>'));
    b.append(f, el("span", "coll-name", "New")); li.appendChild(b); ul.appendChild(li);
  }
  sec.appendChild(ul);
  return sec;
}

/* ---------- making and naming ---------- */
function nameSheet(title, value, yes, save){
  sheet(title, (card, close) => {
    const f = el("div", "field"), lab = el("label", "", "Name"), inp = el("input"), id = "collNameIn";
    lab.htmlFor = id; inp.id = id; inp.maxLength = 40; inp.value = value || ""; inp.autocomplete = "off"; inp.placeholder = "Night walks";
    const err = el("p", "err"); err.setAttribute("role", "alert"); err.id = "collNameErr"; inp.setAttribute("aria-describedby", err.id);
    f.append(lab, inp); card.append(f, err);
    const row = el("div", "twobtn"), go2 = btn("btn solid", yes);
    const submit = async () => {
      const name = inp.value.trim().replace(/\s+/g, " ");
      if (!name){ err.textContent = "Give the collection a name."; inp.focus(); return; }
      go2.disabled = true;
      const msg = await save(name);
      go2.disabled = false;
      if (msg){ err.textContent = msg; inp.focus(); return; }
      close();
    };
    go2.addEventListener("click", submit);
    inp.addEventListener("keydown", e => { if (e.key === "Enter"){ e.preventDefault(); submit(); } });
    row.append(btn("btn", "Cancel", close), go2); card.appendChild(row);
  });
}
function friendly(error, fallback){
  const m = (error && error.message) || "";
  return /^(You |A collection |Give |Sign in)/.test(m) ? m : fallback;
}
function newCollection(then){
  nameSheet("New collection", "", "Create", async name => {
    const { data, error } = await sb.from("cam_collections").insert({ name }).select("id, name").single();
    if (error) return friendly(error, "Couldn't make it. Try again.");
    toast("Made " + data.name); if (then) then(data); return null;
  });
}

/* ---------- add a post to collections (from the post's ⋯ menu) ---------- */
function canCollect(p){
  if (!me || !p) return false;
  return p.user_id === me.id || reposted.has(p.id) || (p.collabs || []).some(c => c.user_id === me.id && c.status === "accepted");
}
async function addToCollection(p){
  if (!(await needMe("Sign up to make collections."))) return;
  sheet("Add to collection", (card, close) => {
    const st = el("p", "loading", "Loading…"); st.setAttribute("role", "status"); card.appendChild(st);
    const ul = el("ul", "ulist pick-coll"); card.appendChild(ul);
    const load = async () => {
      const { data, error } = await sb.from("cam_collections").select("id, name, item_count, has:cam_collection_items(post_id)")
        .eq("user_id", me.id).eq("has.post_id", p.id).order("position", { ascending: true });
      if (error){ st.textContent = "Couldn't load your collections."; return; }
      st.remove(); ul.replaceChildren();
      if (!data.length) ul.appendChild(el("li", "pick-none", "You don't have any collections yet."));
      data.forEach(c => {
        let inIt = (c.has || []).length > 0, n = c.item_count;
        const li = el("li"), b = btn("pick-row", "");
        const name = el("span", "pick-name", c.name), cnt = el("small", "", ""), tick = el("span", "pick-tick");
        const sync = () => { b.setAttribute("aria-pressed", String(inIt)); cnt.textContent = n + (n === 1 ? " post" : " posts"); tick.replaceChildren(inIt ? icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>') : document.createTextNode("")); };
        const txt = el("span", "pick-txt"); txt.append(name, cnt);
        b.append(txt, tick); sync();
        b.addEventListener("click", async () => {
          b.disabled = true;
          const { error: e2 } = inIt ? await sb.from("cam_collection_items").delete().eq("collection_id", c.id).eq("post_id", p.id)
                                     : await sb.from("cam_collection_items").insert({ collection_id: c.id, post_id: p.id });
          b.disabled = false;
          if (e2){ toast(friendly(e2, "Couldn't change that collection.")); return; }
          inIt = !inIt; n += inIt ? 1 : -1; sync();
          announce(inIt ? "Added to " + c.name : "Removed from " + c.name);
        });
        li.appendChild(b); ul.appendChild(li);
      });
    };
    card.appendChild(btn("btn block", "New collection", () => newCollection(async made => {
      const { error } = await sb.from("cam_collection_items").insert({ collection_id: made.id, post_id: p.id });
      if (error) toast(friendly(error, "Made it, but couldn't add the post."));
      else announce("Added to " + made.name);
      load();
    })));
    card.appendChild(btn("btn block", "Done", close));
    load();
  });
}

/* ---------- drag to reorder (with Move up / Move down for keyboards and screen readers) ---------- */
function arrangeSheet(title, rows, opts, save){
  sheet(title, (card, close) => {
    card.appendChild(el("p", "arr-hint", opts.noMove ? "Remove takes it out of this set, not off your profile." : "Drag the handles, or use the arrows." + (opts.remove ? " Remove takes it out of this collection, not off your profile." : "")));
    const ol = el("ol", "arr" + (opts.noMove ? " nomove" : "")); card.appendChild(ol);
    const removed = [];
    const label = li => li.dataset.label;
    const where = li => [...ol.children].indexOf(li) + 1;
    const say = li => announce(label(li) + ", " + where(li) + " of " + ol.children.length);
    const refresh = () => [...ol.children].forEach((li, k, all) => { li.querySelector(".arr-up").disabled = k === 0; li.querySelector(".arr-dn").disabled = k === all.length - 1; });
    rows.forEach(r => {
      const li = el("li"); li.dataset.id = r.id; li.dataset.label = r.label;
      const h = el("span", "arr-grip"); h.setAttribute("aria-hidden", "true"); h.appendChild(icon('<path d="M5 9h14M5 15h14"/>'));
      const th = el("span", "arr-thumb"); if (r.img){ const im = el("img"); im.src = r.img; im.alt = ""; th.appendChild(im); }
      const nm = el("span", "arr-name", r.label);
      const up = btn("icon-btn arr-up", "", () => { const p = li.previousElementSibling; if (p){ ol.insertBefore(li, p); refresh(); up.disabled ? li.querySelector(".arr-dn").focus() : up.focus(); say(li); } }, "Move " + r.label + " up");
      up.appendChild(icon('<path d="M6 14l6-6 6 6"/>'));
      const dn = btn("icon-btn arr-dn", "", () => { const n = li.nextElementSibling; if (n){ ol.insertBefore(n, li); refresh(); dn.disabled ? li.querySelector(".arr-up").focus() : dn.focus(); say(li); } }, "Move " + r.label + " down");
      dn.appendChild(icon('<path d="M6 10l6 6 6-6"/>'));
      li.append(h, th, nm, up, dn);
      if (opts.remove){
        const x = btn("icon-btn arr-x", "", () => { removed.push(r.id); const f = li.nextElementSibling || li.previousElementSibling; li.remove(); refresh(); announce("Removed " + r.label); if (f) f.querySelector(".arr-up:not(:disabled), .arr-dn:not(:disabled), .arr-x").focus(); }, "Remove " + r.label);
        x.appendChild(icon(IC.close)); li.appendChild(x);
      }
      // drag by the handle
      h.addEventListener("pointerdown", e => {
        // listen on the document: moving the row in the list would drop a pointer capture on the handle
        e.preventDefault(); li.classList.add("dragging"); const pid = e.pointerId;
        const move = ev => {
          if (ev.pointerId !== pid) return;
          ev.preventDefault();
          const sibs = [...ol.children].filter(x => x !== li);
          const after = sibs.find(x => { const b = x.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
          if (after) { if (li.nextElementSibling !== after) ol.insertBefore(li, after); } else if (ol.lastElementChild !== li) ol.appendChild(li);
        };
        const end = ev => { if (ev.pointerId !== pid) return; document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end); li.classList.remove("dragging"); refresh(); say(li); };
        document.addEventListener("pointermove", move, { passive: false }); document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
      });
      ol.appendChild(li);
    });
    refresh();
    const row = el("div", "twobtn"), ok = btn("btn solid", "Save");
    ok.addEventListener("click", async () => {
      ok.disabled = true;
      const msg = await save([...ol.children].map(li => +li.dataset.id), removed);
      ok.disabled = false;
      if (msg){ toast(msg); return; }
      close();
    });
    row.append(btn("btn", "Cancel", close), ok); card.appendChild(row);
  });
}
function arrangeCollections(list){
  arrangeSheet("Arrange collections", list.map(c => ({ id: c.id, label: c.name, img: c.cover ? MEDIA + (c.cover.poster || c.cover.path) : null })), {}, async ids => {
    const { error } = await sb.rpc("cam_order_collections", { ids });
    if (error) return "Couldn't save the order. Try again.";
    toast("Saved"); route(); return null;
  });
}

/* ---------- a collection's own page: #c/<id> ---------- */
async function renderCollection(id){
  const main = clearMain();
  const { data: c } = await sb.from("cam_collections").select("id, name, item_count, user_id, owner:cam_profiles!cam_collections_user_id_fkey(id, username, avatar, member_no, name_style)").eq("id", id).maybeSingle();
  if (!c || !c.owner){ const e = el("div", "empty"); e.append(el("h2", "", "This collection isn't here anymore.")); e.appendChild(btn("btn", "See the feed", () => go("feed"))); main.appendChild(e); return; }
  const mine = me && me.id === c.user_id;
  const head = el("section", "coll-head"), back = el("a", "coll-by");
  back.href = "#u/" + encodeURIComponent(c.owner.username); back.append(icon(IC.back), document.createTextNode("@" + c.owner.username));
  back.setAttribute("aria-label", "Back to @" + c.owner.username + "'s profile");
  const t = el("div", "coll-title"), h = el("h1", "", c.name), n = el("p", "coll-count", "");
  t.append(h, n); head.append(back, t);
  if (mine){
    const more = btn("icon-btn", "", () => collMenu(c, rows), "Options for " + c.name); more.appendChild(icon(IC.dots)); t.appendChild(more);
  }
  main.appendChild(head);
  const body = el("div"); main.appendChild(body);
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); body.appendChild(ld);
  const { data, error } = await sb.from("cam_collection_items").select("position, post:cam_posts!cam_collection_items_post_id_fkey(" + TILE_COLS + ", cam_profiles!cam_posts_user_id_fkey(username, name_style))")
    .eq("collection_id", c.id).order("position", { ascending: true }).limit(200);
  if (!main.contains(body)) return;
  body.replaceChildren();
  if (error){ const e = el("p", "loading", "Couldn't load this collection. "); e.appendChild(btn("link", "Try again", () => route())); body.appendChild(e); return; }
  const rows = (data || []).map(r => r.post).filter(Boolean).map(p => Object.assign(p, { from: p.user_id !== c.user_id && p.cam_profiles ? p.cam_profiles.username : null }));
  n.textContent = rows.length + (rows.length === 1 ? " post" : " posts");
  if (!rows.length){ const e = el("div", "empty"); e.appendChild(el("p", "", mine ? "Nothing here yet. Add posts from a post's ⋯ menu." : "Nothing here yet.")); body.appendChild(e); return; }
  body.appendChild(postGrid(rows));
}
function collMenu(c, rows){
  sheet(c.name, (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
    add("Rename", () => nameSheet("Rename collection", c.name, "Save", async name => {
      const { error } = await sb.from("cam_collections").update({ name }).eq("id", c.id);
      if (error) return friendly(error, "Couldn't rename it. Try again.");
      toast("Renamed"); route(); return null;
    }));
    add("Arrange posts", async () => {
      const { data } = await sb.from("cam_collection_items").select("post_id, position, post:cam_posts!cam_collection_items_post_id_fkey(id, poster, path, caption, look, grade)")
        .eq("collection_id", c.id).order("position", { ascending: true }).limit(200);
      const list = (data || []).filter(r => r.post);
      if (!list.length){ toast("Nothing to arrange yet."); return; }
      arrangeSheet("Arrange posts", list.map((r, k) => ({ id: r.post_id, label: r.post.caption ? r.post.caption.slice(0, 40) : "Post " + (k + 1) + " · " + lookName(r.post.look, r.post.grade), img: MEDIA + (r.post.poster || r.post.path) })), { remove: true }, async (ids, removed) => {
        if (removed.length){ const { error } = await sb.from("cam_collection_items").delete().eq("collection_id", c.id).in("post_id", removed); if (error) return "Couldn't remove those. Try again."; }
        if (ids.length){ const { error } = await sb.rpc("cam_order_collection_items", { cid: c.id, ids }); if (error) return "Couldn't save the order. Try again."; }
        toast("Saved"); route(); return null;
      });
    });
    add("Delete collection", () => confirmSheet("Delete " + c.name + "?", "The posts stay where they are. Only this collection goes.", "Delete", async () => {
      const { error } = await sb.from("cam_collections").delete().eq("id", c.id);
      if (error) return toast("Couldn't delete it.");
      toast("Deleted " + c.name); go("u/" + me.username);
    }));
    add("Cancel", () => {});
  });
  void rows;
}
