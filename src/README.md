# Site source

`index.html` at the top of the repo is **built** from the files in this folder. Change these files, then run:

    python3 src/build_site.py

| File | What it is |
|---|---|
| `site.html`, `site.css`, `site.js` | The page: hero, tabs (Work, Shop, Make a room, Work with me, About), shop, forms |
| `gallery.html`, `gallery.css`, `gallery.js` | The walkable 3D gallery (hand-written WebGL), the theater, visitor rooms, the purchase panel, "see it on your wall" |
| `build.py`, `build2.py` | The build. `build.py` makes the works list (photos, films, prints and their checkout links); `build2.py` puts everything into the final page |
| `wwh_entry.js` | The While We're Here film entry |
| `img/` | Photos and posters embedded into the page by the build |
| `index.orig.html` | The original site the build reads the works list and some images from |

Media the page loads at run time (films, stills, wall models, puzzle previews) live in `media/` at the top of the repo.
The 21 Cam app lives in `cam/` and is not part of this build.
