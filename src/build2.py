"""Build the redesigned site page.
Takes the works list (photos, films, prints and their Stripe links) from the existing build,
and puts it into the new layout with the reel, tabs, the 3D room and the theater."""
import html as H, json, pathlib, re, subprocess, sys

HERE = pathlib.Path(__file__).parent
ORIG = (pathlib.Path(__file__).parent / 'index.orig.html').read_text()

# the works list, with images inline, from the old build
subprocess.run([sys.executable, str(HERE / 'build.py')], check=True, stdout=subprocess.DEVNULL)
old = (HERE / 'dist' / 'index.html').read_text()
a = old.index('/* ===== Prints.')
b = old.index('\n];', old.index('const WORKS = [')) + 3
works = old[a:b]
BLOBS = {'af36daadb404f7b9c467ced604381ff7': 'personas', '113295303ee19074dc3648914bd1bceb': 'friends',
         '87ff6388ab97dcf12d8c4de873055dfc': 'weird', '617b39de3d0e3e8d7d46a9b9133ccea9': 'bleood',
         '7fb8f9873d516a00fe66b6df37cb3a3e': 'chase'}
for k, v in BLOBS.items():
    works = works.replace(f'src: "/_blob/{k}"', f'src: "media/{v}.mp4"')
assert '/_blob/' not in works, 'a film or poster is still pointing at the old host'
# While We're Here, added to the live site from another session: keep it, featured first on the Work tab and first in the theater
wwh = (HERE / 'wwh_entry.js').read_text()
if 'While We’re Here' not in works:
    k = works.index('\n', works.index('const WORKS = [')) + 1
    works = works[:k] + wwh.replace('type: "video",', 'type: "video", feature: true,', 1) + works[k:]

# The newest release: one file in src/premiere/ (see src/README.md). Its line goes on the first screen, above the links, and its
# films go first: on the Work tab, in the theater, and in their own place on the 3D gallery's film wall. One film gets the big
# frame at the top of the Work tab; two sit side by side there. With no file in the folder, none of this shows.
releases = sorted((HERE / 'premiere').glob('*.json'))
assert len(releases) <= 1, 'src/premiere holds one release at a time, found: ' + ', '.join(r.name for r in releases)
first_line = ''
if releases:
    rel = json.loads(releases[0].read_text(encoding='utf-8'))
    ids = [f['id'] for f in rel['films']]
    assert all(k['film'] in ids for k in rel['links']), 'a link on the first screen points at a film that is not in the release'
    file = {f['id']: f['src'] for f in rel['films']}      # a real link to the film, so a tap works before the page's code has arrived
    links = ''.join(f'<a href="{H.escape(file[k["film"]])}" data-film="{H.escape(k["film"])}">{H.escape(k["text"])}</a>' for k in rel['links'])
    first_line = f'<p class="hero-line"><span>{H.escape(rel["line"])}</span>{links}</p>'
    place = {'feature': True} if len(ids) == 1 else {'pair': True}
    entries = [json.dumps({'type': 'video', 'size': 'lg', **place, **f}, ensure_ascii=False).replace('</', '<\\/') for f in rel['films']]
    k = works.index('\n', works.index('const WORKS = [')) + 1
    works = works[:k] + ''.join(f'  {e},\n' for e in entries) + works[k:]

# the chessboard picture for the About tab
m = re.search(r'<img src="(data:image/[a-z]+;base64,[^"]+)" alt="A black and white chessboard', ORIG)
chess = m.group(1)

room, panel = (HERE / 'gallery.html').read_text().split('<!-- purchase panel -->')
body = (HERE / 'site.html').read_text().replace('CHESS_SRC', chess)
assert body.count('<!-- the newest release -->') == 1
body = body.replace('<!-- the newest release -->', first_line)

html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>21 Galleries | Music videos, films and photo prints, Los Angeles</title>
<meta name="description" content="21 Galleries makes music videos, short films and photographs in Los Angeles. Walk the 3D gallery, buy a print, or start a project.">
<meta property="og:title" content="21 Galleries">
<meta property="og:description" content="Music videos, short films and photographs, made in Los Angeles.">
<meta property="og:image" content="https://21galleries.github.io/21galleries/media/reel-poster.jpg">
<meta name="theme-color" content="#DADCDF">
<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🎞️</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,300..700&family=Instrument+Serif:ital@0;1&family=Bodoni+Moda:ital,opsz,wght@0,6..96,400;0,6..96,700;1,6..96,400&display=swap" rel="stylesheet">
<link rel="preload" as="image" href="media/reel-poster.jpg">
<style>
{(HERE / 'gallery.css').read_text()}
{(HERE / 'site.css').read_text()}
</style>
</head>
<body>
{room}
{body}
{panel}
<script>
{works}
</script>
<script>
{(HERE / 'site.js').read_text()}
</script>
<script>
{(HERE / 'music.js').read_text()}
</script>
<script>
{(HERE / 'gallery.js').read_text()}
</script>
</body>
</html>
'''
out = HERE / 'dist2' / 'index.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print('wrote', out, f'{len(html.encode())/1e6:.2f} MB')
