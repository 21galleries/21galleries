# Site source

`index.html` at the top of the repo is **built** from the files in this folder. Change these files, then run:

    python3 src/build_site.py

| File | What it is |
|---|---|
| `site.html`, `site.css`, `site.js` | The page: hero, tabs (Work, Shop, Make a room, Work with me, About), shop, forms |
| `gallery.html`, `gallery.css`, `gallery.js` | The walkable 3D gallery (hand-written WebGL), the theater, visitor rooms, the purchase panel, "see it on your wall" |
| `build.py`, `build2.py` | The build. `build.py` makes the works list (photos, films, prints and their checkout links); `build2.py` puts everything into the final page |
| `wwh_entry.js` | The While We're Here film entry |
| `premiere/` | The newest release (see below) |
| `img/` | Photos and posters embedded into the page by the build |
| `index.orig.html` | The original site the build reads the works list and some images from |

Media the page loads at run time (films, stills, wall models, puzzle previews) live in `media/` at the top of the repo.
The 21 app lives in `cam/` and is not part of this build.

## The newest release

`premiere/` holds one JSON file, or none. With a file there, the build puts its `line` and `links` on the first screen, above the row of
links, and puts its `films` first on the Work tab, in the theater and on the 3D gallery's film wall. One film gets the big frame at the
top of the Work tab; two sit side by side there. To take a release down, delete its file and its media, then build.

Each film: `id`, `title`, `line`, `desc`, `src` and `poster` (files in `media/`, made for the web), and if you want them:

- `full`: the picture has no black bars, so show all of it
- `wallSlot`: its place on the film wall, 0 to 5 from left to right (2 and 3 are either side of the sign). The other films fill the places left
- `wallSound`: it plays its own sound, from the start, when you walk up to it, and the soundtrack steps aside
- `words`: the poster has words of its own, so the theater's screen shows it without the title on top (the panel below has it)
- `link`: a YouTube link
