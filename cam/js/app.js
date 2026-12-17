/* 21 Cam: app.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Routes: #feed (Following when signed in, Explore when not), #following, #explore, #search, #camera, #place/<name>, #me, #u/<name>, #c/<collection id>, #prompt, #prompt/<id>, #p/<id>, #p/<id>/c/<comment id>, #messages, #messages/<id>, #activity
   =================================================================== */
let current = "feed";
function go(r){ if (location.hash !== "#" + r) location.hash = r; else route(); }
function route(){
  const h = decodeURIComponent(location.hash.slice(1)) || "feed";
  document.querySelectorAll(".nav-tab").forEach(b => {
    const on = (b.dataset.go === "me" && (h === "me" || (me && h === "u/" + me.username))) || (b.dataset.go === "feed" && (h === "feed" || h === "following" || h === "explore" || h === "search" || h.startsWith("p/")));
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  if (h === "camera"){ if ($("review").hidden && $("cam").hidden) openCam(); return; }
  if (!$("cam").hidden) closeCam();
  if (!$("review").hidden) closeReview();
  backTo = h; current = h;
  window.scrollTo(0, 0);
  let job;
  if (h === "search") job = renderSearch();
  else if (h === "messages") job = renderInbox();
  else if (h === "activity") job = renderActivity();
  else if (h.startsWith("messages/")) job = renderChat(h.slice(9));
  else if (h === "me") job = renderProfile(null);
  else if (h.startsWith("u/")) job = renderProfile(h.slice(2));
  else if (/^c\/\d+$/.test(h)) job = renderCollection(+h.slice(2));
  else if (h === "prompt" || /^prompt\/\d+$/.test(h)) job = renderPrompt(h === "prompt" ? 0 : +h.slice(7));
  else if (h.startsWith("p/")){ const m = h.match(/^p\/(\d+)(?:\/c\/(\d+))?$/); job = renderPost(m ? +m[1] : 0, m && m[2] ? +m[2] : 0); }
  else if (h.startsWith("place/")) job = renderPlace(h.slice(6));
  else if (h === "race") job = renderRace();
  else if (h === "shots" || /^shots\/\d+$/.test(h)) job = renderShotList(h === "shots" ? 0 : +h.slice(6));
  else if (/^s\/\d+$/.test(h)) job = renderSet(+h.slice(2));
  else { const ext = (window.CAM_ROUTES || []).find(r => r.test(h)); job = ext ? ext.render(h) : renderFeed(h); }
  // back from a profile opened in the comments: reopen them where they were
  Promise.resolve(job).then(restoreComments, () => {});
}
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-go]"); if (!b) return; e.preventDefault(); go(b.dataset.go); });
window.addEventListener("hashchange", route);

/* camera + review controls */
const leave = () => go(backTo && backTo !== "camera" ? backTo : "feed");
$("startBtn").addEventListener("click", onStart);
$("camClose").addEventListener("click", () => camGuard(leave));
$("camFlash").addEventListener("click", () => {
  if (!cam.flash && cam.facing !== "user" && cam.stream && !hasTorch()){ toast("This browser can't turn on the back camera's flash."); return; }
  cam.flash = !cam.flash; flashUI(); announce(cam.flash ? "Flash on" : "Flash off");
});
$("camFlip").addEventListener("click", () => { cam.facing = cam.facing === "user" ? "environment" : "user"; startStream(); });
$("camLib").addEventListener("click", () => $("libFile").click());
$("libFile").addEventListener("change", e => { const f = e.target.files && e.target.files[0]; e.target.value = ""; fromLibrary(f); });
swipe($("stage")); swipe($("rvMedia"));
$("stageIn").addEventListener("keydown", e => { if (e.key === "ArrowRight"){ e.preventDefault(); stepLook(1); } if (e.key === "ArrowLeft"){ e.preventDefault(); stepLook(-1); } });
$("rvCapIn").addEventListener("input", e => { $("rvCount").textContent = e.target.value.length + " / 220"; });
$("rvRetake").addEventListener("click", () => { closeReview(); if (location.hash === "#camera") openCam(); else go("camera"); });
$("rvClose").addEventListener("click", () => confirmSheet("Discard this post?", "Your photos will be thrown away.", "Discard", () => { closeReview(); leave(); }));
$("rvSave").addEventListener("click", save);
$("rvPost").addEventListener("click", postLoop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden){ if (cam.stream && !cam.busy) stopStream(); }
  else if (!$("cam").hidden && !cam.stream && $("camMsg").hidden) startStream();
});

hit("cam_view");
sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT"){ me = null; following.clear(); reposted.clear(); dmBlocked.clear(); dmStop(); } });
$("dmBtn").addEventListener("click", async () => { if (!me && !(await authSheet("Sign up to send and receive messages."))) return; go("messages"); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && me){ refreshUnread(true); refreshActivity(true); } });
try { localStorage.removeItem("cam-tab"); } catch (_){}   // the app no longer remembers the last feed tab: Following is home
loadMe().catch(() => {}).finally(() => { route(); stkStart().catch(() => {}).finally(() => { if (typeof wnBoot === "function") wnBoot(); }); });
window.__cam = { richText, following, get me(){ return me; }, S, P, cam, rv, A, ensureAssets, pickMime, render, fromLibrary, openReview, loadFaces, loadLut, lutId, ensureFaces, frameOpts, needFaces, findSpots, LUTS, get FL(){ return FL; }, get flNote(){ return flNote; }, GL, SH, SM, ED, edBuild, applyLook, makeOriginals, renderHi, seqOf, smShot, smDone, onStart, composeTo, get myPresets(){ return myPresets; }, get SQ(){ return SQ; }, sqClip, freshAssets, sqStart, sqRects, drawBorder, moreRow };
