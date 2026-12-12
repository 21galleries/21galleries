"""Make a small page for every approved visitor room, so a shared link shows the
room's name and first photo as a preview (Instagram DMs, iMessage, X, etc.).
Each page sends people straight on to the room. Runs from GitHub Actions."""
import html, json, pathlib, re, shutil, urllib.request

SB = "https://pkdktfsqtlunuskpdnov.supabase.co"
KEY = "sb_publishable_90vBwmQVAi1EyeSLVaafBg_zE7qmJwp"   # public key: can only read approved rooms
SITE = "https://21galleries.github.io/21galleries/"
OUT = pathlib.Path(__file__).resolve().parent.parent / "r"

def get(path):
    req = urllib.request.Request(f"{SB}/rest/v1/{path}", headers={"apikey": KEY})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

rooms = get("rooms?select=id,slug,title,owner&status=eq.approved&order=approved_at.desc&limit=1000")
photos = get("photos?select=room_id,position,path,width,height&status=eq.approved&room_id=not.is.null&order=position.asc&limit=5000")
first, count = {}, {}
for p in photos:
    count[p["room_id"]] = count.get(p["room_id"], 0) + 1
    first.setdefault(p["room_id"], p)

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | 21 Galleries</title>
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="21 Galleries">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
{image}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta http-equiv="refresh" content="0; url={room}">
<link rel="canonical" href="{url}">
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#D6D8DB;color:#25272A;font:16px/1.5 system-ui,sans-serif}}a{{color:inherit}}</style>
</head>
<body>
<p>Opening <a href="{room}">{title}</a>…</p>
<script>location.replace({room_js});</script>
</body>
</html>
"""

keep = set()
OUT.mkdir(exist_ok=True)
(OUT / ".gitkeep").touch()
for r in rooms:
    slug = r["slug"] or ""
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,80}", slug):
        continue
    keep.add(slug)
    title = (r["title"] or "A room").strip()[:90]
    owner = (r["owner"] or "").strip()[:60]
    n = count.get(r["id"], 0)
    desc = f"A room by {owner} on 21 Galleries. {n} photo{'s' if n != 1 else ''}. Walk through it in 3D."
    p = first.get(r["id"])
    image = ""
    if p:
        src = f"{SB}/storage/v1/object/public/gallery/{urllib.request.quote(p['path'])}"
        image = f'<meta property="og:image" content="{html.escape(src)}">\n'
        if p.get("width") and p.get("height"):
            image += f'<meta property="og:image:width" content="{int(p["width"])}">\n<meta property="og:image:height" content="{int(p["height"])}">\n'
        image += f'<meta property="og:image:alt" content="{html.escape(title)}">\n<meta name="twitter:image" content="{html.escape(src)}">\n'
    room = f"{SITE}?room={slug}"
    page = PAGE.format(title=html.escape(title), desc=html.escape(desc), url=f"{SITE}r/{slug}/",
                       image=image, room=html.escape(room), room_js=json.dumps(room))
    d = OUT / slug
    d.mkdir(parents=True, exist_ok=True)
    f = d / "index.html"
    if not f.exists() or f.read_text() != page:
        f.write_text(page)
        print("wrote", slug)

# rooms that were taken down lose their page
if OUT.exists():
    for d in OUT.iterdir():
        if d.is_dir() and d.name not in keep:
            shutil.rmtree(d)
            print("removed", d.name)
print(len(keep), "room pages")
