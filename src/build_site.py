"""Rebuild the site's index.html from the files in this folder.

    python3 src/build_site.py

It runs build2.py (which runs build.py first), then copies the result to the repo's index.html.
index.html is a built file: change the files in src/, then run this. Never hand-edit index.html.

The 3D gallery's code (src/world/*.js) is bundled into media/gallery/js/world.js when Node.js and the tools
in src/models/tools are installed (cd src/models/tools && npm install). Without them the last bundle is kept.
"""
import hashlib, pathlib, shutil, subprocess, sys
HERE = pathlib.Path(__file__).parent
REPO = HERE.parent
TOOLS = HERE / 'models' / 'tools'
if shutil.which('node') and (TOOLS / 'node_modules').exists():
    subprocess.run(['node', 'pack_world.mjs', 'code'], cwd=TOOLS, check=True)
else:
    print('node or src/models/tools/node_modules not found: keeping the existing media/gallery/js/world.js')
subprocess.run([sys.executable, str(HERE / 'build2.py')], check=True)
html = (HERE / 'dist2' / 'index.html').read_text(encoding='utf-8')
world = REPO / 'media' / 'gallery' / 'js' / 'world.js'
v = hashlib.sha1(world.read_bytes()).hexdigest()[:10] if world.exists() else '0'
html = html.replace('__WORLD_V__', v)
(REPO / 'index.html').write_text(html, encoding='utf-8')
print('index.html rebuilt (world', v + ')')
