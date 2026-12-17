/* 21 Cam: settings.js (plain script; files share one global scope, loaded in order by index.html)
   Settings (#settings), Delete account (#settings/delete), the goodbye screen (#goodbye) and Download my data.
   Later features add their own rows with settingsRow(group, label, fn, opts). */
"use strict";

const FN_URL = SB_URL + "/functions/v1/";
(window.CAM_ROUTES = window.CAM_ROUTES || []).push(
  { test: h => h === "settings", render: () => renderSettings() },
  { test: h => h === "settings/delete", render: () => renderDeleteAccount() },
  { test: h => h === "goodbye", render: () => renderGoodbye() }
);
const SETTINGS_EXTRA = [];   // [{ group, label, fn, sub, order }]
function settingsRow(group, label, fn, opts){ SETTINGS_EXTRA.push(Object.assign({ group, label, fn, order: 50 }, opts || {})); }

/* a call to one of our functions that needs the person's login */
async function fnCall(name, body){
  const { data } = await sb.auth.getSession(); const s = data && data.session;
  if (!s) throw new Error("Log in again, then try.");
  return fetch(FN_URL + name, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.access_token, apikey: SB_KEY },
    body: JSON.stringify(body || {}) });
}

/* page chrome: back, a dot-matrix title */
function pageHead(main, title, back){
  const head = el("header", "pg-head");
  const b = btn("icon-btn pg-back", "", () => { if (history.length > 1) history.back(); else go(back || "me"); }, "Back"); b.appendChild(icon(IC.back));
  head.append(b, el("h1", "pg-title", title)); main.appendChild(head); return head;
}
function setGroup(main, title){
  const sec = el("section", "set-group"); const h = el("h2", "set-h", title); h.id = "sg-" + title.toLowerCase().replace(/[^a-z]+/g, "-");
  const list = el("div", "set-list"); list.setAttribute("role", "list"); list.setAttribute("aria-labelledby", h.id);
  sec.append(h, list); main.appendChild(sec); return list;
}
function setRow(list, label, fn, opts){
  const o = opts || {}, wrap = el("div", "set-item"); wrap.setAttribute("role", "listitem");
  const r = btn("set-row" + (o.danger ? " danger" : ""), "", fn);
  const t = el("span", "set-t", label); r.appendChild(t);
  if (o.sub){ const s = el("span", "set-sub", o.sub); r.appendChild(s); }
  if (o.value != null){ const v = el("span", "set-v", o.value); r.appendChild(v); }
  if (!o.noArrow){ const c = icon('<path d="M9 6l6 6-6 6"/>'); c.classList.add("set-go"); r.appendChild(c); }
  wrap.appendChild(r); list.appendChild(wrap); return r;
}
/* a segmented choice that saves straight away */
function setChoice(list, id, title, options, cur, hintOf, save){
  const wrap = el("div", "set-item set-choice"); wrap.setAttribute("role", "listitem");
  const h = el("h3", "set-t"); h.id = id; if (typeof title === "string") h.textContent = title; else h.append(...title);
  const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", id);
  const hint = el("p", "set-sub"); let v = cur;
  const sync = () => { seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v))); hint.replaceChildren(hintOf(v)); };
  options.forEach(([k, l]) => { const b = btn("", l, async () => {
    if (v === k) return; const old = v; v = k; sync();
    try { await save(k); toast("Saved"); } catch (x){ v = old; sync(); toast((x && x.message) || "Couldn't save. Try again."); }
  }); b.dataset.v = k; seg.appendChild(b); });
  sync(); wrap.append(h, seg, hint); list.appendChild(wrap); return wrap;
}
async function saveProfile(row){
  const { error } = await sb.from("cam_profiles").update(row).eq("id", me.id);
  if (error) throw new Error("Couldn't save. " + error.message);
  Object.assign(me, row);
}
function logOut(){ return sb.auth.signOut().catch(() => {}).then(() => { me = null; liked.clear(); following.clear(); reposted.clear(); toast("Logged out"); go("feed"); }); }

async function renderSettings(){
  const main = clearMain();
  pageHead(main, "Settings", "me");
  if (!me){
    const e = el("div", "empty"); e.append(el("h2", "", "Log in to see your settings"), btn("btn solid", "Log in or sign up", async () => { if (await authSheet()) route(); }));
    main.appendChild(e); return;
  }
  hit("cam_settings");
  const extra = g => SETTINGS_EXTRA.filter(x => x.group === g).sort((a, b) => a.order - b.order);
  const acc = setGroup(main, "Account");
  setRow(acc, "Edit profile", () => editProfile(false), { sub: "Picture, name style, banner and bio" });
  extra("Account").forEach(x => setRow(acc, x.label, x.fn, { sub: typeof x.sub === "function" ? x.sub() : x.sub }));

  const priv = setGroup(main, "Privacy and safety");
  extra("Privacy").forEach(x => setRow(priv, x.label, x.fn, { sub: typeof x.sub === "function" ? x.sub() : x.sub }));
  setChoice(priv, "setDmH", "Who can message me", [["everyone", "Everyone"], ["following", "Only people I follow"]], me.dm_from || "everyone",
    v => v === "everyone" ? "People you don't follow go to Requests and can send one message until you accept." : "Only people you follow can start a conversation with you.",
    v => saveProfile({ dm_from: v }));
  setChoice(priv, "setSqH", ["Who can make a ", sqMark(), " with my posts"], [["everyone", "Everyone"], ["following", "People I follow"], ["none", "No one"]], me.sq_policy || "everyone",
    v => v === "none" ? "No one can make a 21² with your posts." : v === "following" ? "Only people you follow can shoot their half beside your posts." : "Anyone can shoot their half beside your posts.",
    v => saveProfile({ sq_policy: v }));
  setChoice(priv, "setRmH", "Remixes", [["on", "Allow remixes"], ["off", "Off"]], me.remix_off ? "off" : "on",
    v => v === "off" ? "No one can remix your posts." : "People can use a post's look, layout and timing for their own, credited to you.",
    v => saveProfile({ remix_off: v === "off" }));
  setRow(priv, "Blocked accounts", () => blockedSheet());
  setRow(priv, "Muted Dailies", () => mutedSheet());

  const about = setGroup(main, "About");
  if (typeof whatsNewStart === "function") setRow(about, "What's new", () => whatsNewStart());
  setRow(about, "Community rules", () => rulesSheet());
  setRow(about, "Privacy policy", () => { location.href = "privacy/"; });
  setRow(about, "Terms of use", () => { location.href = "terms/"; });

  const data = setGroup(main, "Your data");
  setRow(data, "Download my data", () => downloadMyData(), { sub: "A ZIP of your profile, posts, Dailies, comments, messages, likes and follows. Once a day." });

  const end = el("section", "set-end");
  const lo = btn("btn block", "Log out", logOut); const del = btn("btn block danger-out", "Delete account", () => go("settings/delete"));
  end.append(lo, del, el("p", "set-foot", "21 Cam · @" + me.username + (me.member_no ? " · #" + String(me.member_no).padStart(3, "0") : "")));
  main.appendChild(end);
}

/* ---------- Download my data ---------- */
async function downloadMyData(){
  if (!me) return;
  sheet("Download my data", (card, close) => {
    card.appendChild(el("p", "", "We'll put your profile, posts, Dailies (with their pictures, clips and sound), comments, the messages you sent and received, likes and follows into one ZIP file. It downloads straight to this device."));
    const st = el("p", "set-status"); st.setAttribute("role", "status"); st.setAttribute("aria-live", "polite");
    const go_ = btn("btn solid block", "Download", async () => {
      go_.disabled = true; st.textContent = "Getting your data ready… this can take a minute.";
      try {
        const r = await fnCall("cam-export");
        if (!r.ok){
          let j = {}; try { j = await r.json(); } catch (_){}
          if (r.status === 429 && j.next) throw new Error("You can download your data once a day. Try again after " + new Date(j.next).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) + ".");
          throw new Error(j.error || "Couldn't get your data. Try again.");
        }
        const blob = await r.blob();
        const cd = r.headers.get("content-disposition") || "", m = cd.match(/filename="([^"]+)"/);
        const a = el("a"); a.href = URL.createObjectURL(blob); a.download = m ? m[1] : "21cam-data.zip"; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        hit("cam_data_export");
        st.textContent = "Downloaded (" + (blob.size / 1048576).toFixed(1) + " MB)."; go_.textContent = "Done"; go_.disabled = false; go_.onclick = close;
      } catch (x){ st.textContent = (x && x.message) || "Couldn't get your data. Try again."; go_.disabled = false; }
    });
    card.append(st, go_);
  });
}

/* ---------- Delete account ---------- */
async function renderDeleteAccount(){
  const main = clearMain();
  pageHead(main, "Delete account", "settings");
  if (!me){ main.appendChild(el("p", "empty", "Log in first.")); return; }
  const box = el("section", "del-box");
  box.appendChild(el("p", "del-lede", "This permanently deletes @" + me.username + ". It can't be undone, and we can't bring it back."));
  const ul = el("ul", "del-list");
  ["Your profile, picture, banner and bio", "All your posts, Dailies, sound and 21²s, and their files", "Your comments, likes, follows, reposts and collections",
   "Sets you own (things other members added stay in their accounts)", "Your drafts, saved looks and settings"].forEach(t => ul.appendChild(el("li", "", t)));
  box.appendChild(ul);
  const keep = el("ul", "del-list keep");
  ["Messages you sent stay in the other person's inbox, shown as \"Deleted account\"",
   (me.member_no ? "Your early-member number #" + String(me.member_no).padStart(3, "0") + " is never given to anyone else" : "Usernames can be taken by someone new later"),
   "If you hold the First to 21 badge, it's retired, not passed on"].forEach(t => keep.appendChild(el("li", "", t)));
  box.append(el("h2", "set-h", "What happens to the rest"), keep);
  box.appendChild(el("p", "set-sub", "Want a copy first? "));
  box.lastChild.appendChild(btn("link", "Download my data", () => downloadMyData()));
  const f = el("form", "del-form");
  const mk = (id, label, type, attrs) => { const w = el("div", "field"), l = el("label", "", label), i = el("input"); l.htmlFor = id; i.id = id; i.type = type; Object.assign(i, attrs || {}); w.append(l, i); return [w, i]; };
  const [fp, ip] = mk("delPw", "Your password", "password", { autocomplete: "current-password", required: true });
  const [ft, it] = mk("delType", "Type DELETE to confirm", "text", { autocomplete: "off", autocapitalize: "characters", spellcheck: false, required: true });
  const err = el("div", "err"); err.setAttribute("role", "alert");
  const go_ = el("button", "btn block danger", "Delete my account forever"); go_.type = "submit"; go_.disabled = true;
  const sync = () => { go_.disabled = !(ip.value && it.value.trim() === "DELETE"); };
  ip.addEventListener("input", sync); it.addEventListener("input", sync);
  f.append(fp, ft, err, go_, btn("btn block", "Cancel", () => go("settings")));
  f.addEventListener("submit", async e => {
    e.preventDefault(); if (go_.disabled) return; err.textContent = ""; go_.disabled = true; go_.textContent = "Deleting…";
    try {
      const r = await fnCall("cam-delete", { password: ip.value, confirm: it.value.trim() });
      let j = {}; try { j = await r.json(); } catch (_){}
      if (!r.ok || !j.ok) throw new Error(j.error || "Couldn't delete your account. Try again.");
      hit("cam_account_delete");
      try { await sb.auth.signOut({ scope: "local" }); } catch (_){}
      me = null; liked.clear(); following.clear(); reposted.clear();
      try { Object.keys(localStorage).filter(k => /^(21cam|cam-)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_){}
      go("goodbye");
    } catch (x){ err.textContent = (x && x.message) || "Couldn't delete your account."; go_.textContent = "Delete my account forever"; sync(); }
  });
  box.appendChild(f); main.appendChild(box);
}
function renderGoodbye(){
  const main = clearMain();
  const e = el("div", "empty bye");
  e.append(el("p", "bye-k", "Account deleted"), el("h1", "", "Goodbye from 21 Cam"),
    el("p", "", "Your account and everything in it are gone. Thanks for shooting with us."),
    btn("btn solid", "Back to 21 Cam", () => go("explore")));
  main.appendChild(e);
}
