# Credits

Everything in the 3D gallery (`media/gallery/`) that was not made for 21 Galleries, and its licence.
The site sells prints, so only licences that allow commercial use and changes are used.

## Soundtrack

Soundtrack by [Valery Karbia](https://www.instagram.com/valerykarbia/) (@valerykarbia): "Gallery", "Magic", "Path" and "Home".
It plays in the 3D gallery and from the jukebox. The files in
`media/gallery/audio/` are loudness-matched copies (about −14 LUFS) of the originals, which are kept in `src/models/source/` and not published.

## 3D models

| What | Source | Licence | Changes |
|---|---|---|---|
| The two wooden ducks on the fountain | "Wooden Ducks from Croatia" by Schuetze2000, captured with Polycam (Sketchfab) | CC BY 4.0 | Stray scan pieces removed, smoothed, re-textured from scratch (carved wood, turquoise paint, boots); the scan's photo texture is not used |
| The jukebox | A photogrammetry scan supplied by 21 Galleries | Ours | Floor patch and stage risers cut away, holes filled, levelled, scaled to 1.5 m, reduced to 72k triangles, textures re-baked (`src/models/build_jukebox.py`); laid out again, surface smoothed, paint cleaned by material (`src/models/clean_jukebox.py`) |
| Your legs (seen when you look down) | MakeHuman base mesh, made with the MPFB2 add-on for Blender, and its "game engine" rig | CC0 | Only the legs and hips are kept; jeans, T-shirt and sneakers modelled over them (`src/models/build_legs.py`) |

The fountain, the gallery, the theater and the benches are modelled for 21 Galleries (`src/models/`).
The original scan files are kept in `src/models/source/`, which is not published.

## Textures (Poly Haven, CC0)

Textures from polyhaven.com, all CC0: plaster_grey_04, denim_fabric_04, leather_white, white_oak_veneer, oak_veneer_01,
white_stucco, brown_leather, rough_linen, poly_wool_herringbone. The oak floor (`src/models/make_floor.py`) is
assembled from oak_veneer_01 and white_oak_veneer.

## Fonts

Caveat (handwriting on the scrapbook) — SIL Open Font License 1.1.
