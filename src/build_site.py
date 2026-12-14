"""Rebuild the site's index.html from the files in this folder.

    python3 src/build_site.py

It runs build2.py (which runs build.py first), then copies the result to the repo's index.html.
index.html is a built file: change the files in src/, then run this. Never hand-edit index.html.
"""
import pathlib, shutil, subprocess, sys
HERE = pathlib.Path(__file__).parent
subprocess.run([sys.executable, str(HERE / 'build2.py')], check=True)
shutil.copyfile(HERE / 'dist2' / 'index.html', HERE.parent / 'index.html')
print('index.html rebuilt')
