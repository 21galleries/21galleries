"""Build the site page: the original 21 Galleries page + six print photos + the walkable gallery."""
import base64, json, pathlib, sys

HERE = pathlib.Path(__file__).parent
SRC = (pathlib.Path(__file__).parent / 'index.orig.html')
OUT = HERE / 'dist' / 'index.html'

def data_uri(name):
    b = (HERE / 'img' / name).read_bytes()
    return 'data:image/jpeg;base64,' + base64.b64encode(b).decode()

def once(text, old, new):
    assert text.count(old) == 1, f'expected exactly one match, found {text.count(old)}: {old[:70]!r}'
    return text.replace(old, new)

html = SRC.read_text()

# 1. styles
html = once(html, '</style>\n</head>', (HERE / 'gallery.css').read_text() + '</style>\n</head>')

# 2. entrance button in the wall heading
html = once(html,
    '      <p>Tap a frame to see the full piece.</p>\n',
    '      <p>Tap a frame to see the full piece.</p>\n'
    '      <a class="enter3d" href="#gallery">Step inside the gallery</a>\n')

# 3. purchase button in the full-view dialog
html = once(html,
    '<a id="vLink" target="_blank" rel="noopener" hidden></a>',
    '<a id="vLink" target="_blank" rel="noopener" hidden></a><button type="button" class="vbuy" id="vBuy" hidden>Purchase print</button>')
html = once(html,
    'else { vLink.hidden = true; vLink.removeAttribute("href"); }\n}',
    'else { vLink.hidden = true; vLink.removeAttribute("href"); }\n'
    '  const vBuy = document.getElementById("vBuy"); vBuy.hidden = !w.print;\n'
    '  vBuy.onclick = () => { closeViewer(); openPurchase(w); };\n}')
html = once(html,
    'if (w.type === "video"){ const bd = document.createElement("span"); bd.className = "badge"; bd.textContent = "▶ Play"; pic.appendChild(bd); }',
    'if (w.type === "video"){ const bd = document.createElement("span"); bd.className = "badge"; bd.textContent = "▶ Play"; pic.appendChild(bd); }\n'
    '  if (w.print){ const bd = document.createElement("span"); bd.className = "badge sale"; bd.textContent = "Print"; pic.appendChild(bd); }')

# 4. video posters inline, so the room can hang them
for blob, name in (('f7a8ff0a68f82ade5d13eef68aec66d0', 'poster_friends.jpg'),
                   ('a91d63954180ba20cdfafcf1201db6d0', 'poster_kyi.jpg'),
                   ('5e9641012ede565fe33de597e1113bce', 'poster_chase.jpg')):
    html = once(html, f'poster: "/_blob/{blob}"', f'poster: "{data_uri(name)}"')

html = once(html, 'title: "Osamason Psykotic Tour"', 'title: "O & GK"')

# 5. print sizes + the six photographs
sizes = '''/* ===== Prints. Sizes and prices for every photo marked with print. =====
   To open checkout for a photo, paste a Stripe payment link per size into its print.links,
   e.g. print: { links: { "8x10": "https://buy.stripe.com/...", "12x18": "https://buy.stripe.com/..." } } */
const PRINT_TEST = false;  // set true only while the links below are Stripe practice links: the panel then says no real payment is taken
const PRINT_SIZES = [
  { id: "8x10", label: "8 × 10 in", price: 30, framed: 65 },
  { id: "12x18", label: "12 × 18 in", price: 45, framed: 95 }
];
const PRINT_FINISH = {
  print:  { label: "Print", note: "Matte paper print, made to order. Plus $5 shipping, US only." },
  framed: { label: "Framed", note: "Framed and ready to hang. Pick black, white or oak at checkout. Plus $10 shipping, US only." },
  puzzle: { label: "Puzzle", note: "A jigsaw puzzle of the photo, semi-gloss, made to order. A good gift. Plus $5 shipping, US only." }
};
const PUZZLE_SIZES = [
  { id: "252", label: "252 pieces · 11 × 14 in", price: 35 },
  { id: "520", label: "520 pieces · 16 × 20 in", price: 45 }
];

'''
html = once(html, '/* ===== The wall. Add new work by adding an entry. =====', sizes + '/* ===== The wall. Add new work by adding an entry. =====')
html = once(html, 'size: "lg" (wide, good for videos), "md" (landscape photo), "sm" (square)',
                  'size: "lg" (wide, good for videos), "md" (landscape photo), "sm" (square), "pt" (portrait photo)')

LINKS = {'lamps.jpg': ('https://buy.stripe.com/8x200j4MMgJGak40ib7bW0a', 'https://buy.stripe.com/8x228r7YY652dwge917bW09'), 'stpauls.jpg': ('https://buy.stripe.com/6oU7sLenm1OM63Ogh97bW07', 'https://buy.stripe.com/aFadR9djidxugIs4yr7bW06'), 'washsq.jpg': ('https://buy.stripe.com/8x2bJ1enm7964ZKd4X7bW0b', 'https://buy.stripe.com/eVqdR94MMfFCbo83un7bW05'), 'lighthouse.jpg': ('https://buy.stripe.com/00w5kDenmctqak4aWP7bW03', 'https://buy.stripe.com/aFabJ1enmeBy9g00ib7bW04'), 'surf.jpg': ('https://buy.stripe.com/bJe6oH4MMdxucsc9SL7bW08', 'https://buy.stripe.com/eVqeVdfrqbpmfEofd57bW01'), 'haul.jpg': ('https://buy.stripe.com/3cI5kD6UUfFC2RCgh97bW02', 'https://buy.stripe.com/8x24gz6UU9he63Ofd57bW00')}   # live Stripe payment links (Prismatic account)

SLUGS = {'lamps.jpg': 'looking-up', 'stpauls.jpg': 'st-pauls', 'washsq.jpg': 'washington-square', 'lighthouse.jpg': 'lighthouse', 'surf.jpg': 'julys-swell', 'haul.jpg': 'parallel-stones'}
FRAMED = {"lamps.jpg": ["https://buy.stripe.com/cNi14n7YYbpmgIsgh97bW0c", "https://buy.stripe.com/8x2dR92EEdxu8bW4yr7bW0d"], "stpauls.jpg": ["https://buy.stripe.com/7sY4gz6UUfFC1NyaWP7bW0g", "https://buy.stripe.com/6oUfZhbba0KIdwge917bW0h"], "washsq.jpg": ["https://buy.stripe.com/6oU7sL9320KIdwg5Cv7bW0k", "https://buy.stripe.com/9B6dR9gvueBy9g00ib7bW0l"], "lighthouse.jpg": ["https://buy.stripe.com/cNi4gz6UU1OM0Jufd57bW0o", "https://buy.stripe.com/3cIdR9enmfFC1Nyc0T7bW0p"], "surf.jpg": ["https://buy.stripe.com/00w8wPbba50Y3VG9SL7bW0s", "https://buy.stripe.com/00w8wP6UUalicsc9SL7bW0t"], "haul.jpg": ["https://buy.stripe.com/aFa28rfrqgJG2RC1mf7bW0w", "https://buy.stripe.com/5kQaEX3IIgJGfEo8OH7bW0x"]}   # file -> (8x10 framed link, 12x18 framed link), filled in once the Stripe links exist
def framed_links(f):
    if f not in FRAMED: return ''
    return (', "8x10-framed": "%s", "12x18-framed": "%s"' % tuple(FRAMED[f])) + puzzle_links(f)
PUZZLES = {"lamps.jpg": ["https://buy.stripe.com/3cI3cv3IIgJG2RCgh97bW0e", "https://buy.stripe.com/8x25kD4MM2SQ2RCe917bW0f"], "stpauls.jpg": ["https://buy.stripe.com/aFa28r4MMalicsc2qj7bW0i", "https://buy.stripe.com/00w5kDa761OMak47KD7bW0j"], "washsq.jpg": ["https://buy.stripe.com/eVq7sLa76eBy3VGd4X7bW0m", "https://buy.stripe.com/dRm4gz9321OM63O7KD7bW0n"], "lighthouse.jpg": ["https://buy.stripe.com/7sY5kD4MM8dabo8d4X7bW0q", "https://buy.stripe.com/5kQcN56UU8da4ZKe917bW0r"], "surf.jpg": ["https://buy.stripe.com/8x200j3II1OM77Se917bW0u", "https://buy.stripe.com/8x2aEXa768dadwggh97bW0v"], "haul.jpg": ["https://buy.stripe.com/5kQ8wP4MM1OMdwg9SL7bW0y", "https://buy.stripe.com/eVqfZh6UU0KIcscaWP7bW0z"]}
def puzzle_links(f):
    if f not in PUZZLES: return ''
    return ', "252-puzzle": "%s", "520-puzzle": "%s"' % tuple(PUZZLES[f])

PHOTOS = [
    dict(file='lamps.jpg', size='pt', title='Looking Up', line='Los Angeles, California',
         desc='Chris Burden’s Urban Light at LACMA, seen from directly underneath.',
         alt='Black and white view straight up through rows of antique street lamps against a dark sky'),
    dict(file='stpauls.jpg', size='pt', title='St Paul’s', line='London, England',
         desc='The dome of St Paul’s Cathedral, framed by leaves and the points of an iron fence.',
         alt='Cathedral dome under a blue sky, framed by dark green leaves with black fence spikes in the foreground'),
    dict(file='washsq.jpg', size='pt', title='Washington Square', line='San Francisco, California',
         desc='Saints Peter and Paul Church from across the park, under a broken sky.',
         alt='Twin white church spires behind park trees and a green lawn with a lamp post in the foreground'),
    dict(file='lighthouse.jpg', size='sm', title='Lighthouse', line='Point Reyes, California',
         desc='The lighthouse at the bottom of its long staircase, with the Pacific behind it.',
         alt='White lighthouse and red-roofed building on a rocky cliff above dark blue water'),
    dict(file='surf.jpg', size='pt', title='July’s Swell', line='Point Reyes, California',
         desc='Foam breaking against the rocks, seen from the cliff above.',
         alt='Dark teal sea with swirling white foam beside a rocky cliff edge'),
    dict(file='haul.jpg', size='pt', title='Parallel Stones', line='London, England',
         desc='Stopped at St Anne’s in Soho after Waterstones. One of my favorite albums.',
         alt='Bookshop bags, a grey backpack and a vinyl record in a tote bag on a dark park bench'),
]
entries = []
for p in PHOTOS:
    entries.append(
        '  { type: "photo", size: %s, title: %s, line: %s,\n'
        '    desc: %s,\n'
        '    print: { slug: "%s", links: { "8x10": "%s", "12x18": "%s"%s } },\n'
        '    src: "%s", alt: %s }' % (
            json.dumps(p['size']), json.dumps(p['title'], ensure_ascii=False), json.dumps(p['line'], ensure_ascii=False),
            json.dumps(p['desc'], ensure_ascii=False), SLUGS[p['file']], LINKS[p['file']][0], LINKS[p['file']][1], framed_links(p['file']), data_uri(p['file']), json.dumps(p['alt'], ensure_ascii=False)))
tail = 'src: "/_blob/7fb8f9873d516a00fe66b6df37cb3a3e" }\n];'
html = once(html, tail,
    'src: "/_blob/7fb8f9873d516a00fe66b6df37cb3a3e" },\n'
    '  /* Photographs offered as prints. Placard text below is a first draft: rewrite freely. */\n'
    + ',\n'.join(entries) + '\n];')

html = once(html, '    <div class="block" id="contact">', '    <div class="block" id="drops">\n      <h2>Next drop</h2>\n      <p class="lead">New prints, in small numbered runs.</p>\n      <p>Leave your email and you\'ll hear when the next one opens.</p>\n      <form class="drop-form" id="dropForm" name="drops" method="POST" action="https://formspree.io/f/maeoovzq">\n        <input type="hidden" name="_subject" value="New drop sign-up">\n        <input type="hidden" name="type" value="Drop alert sign-up">\n        <p class="drop-trap" hidden><label>Leave this empty <input name="_gotcha" tabindex="-1" autocomplete="off"></label></p>\n        <label class="drop-label" for="dropEmail">Email</label>\n        <div class="drop-row">\n          <input id="dropEmail" type="email" name="email" required placeholder="you@email.com" autocomplete="email">\n          <button class="btn" type="submit">Notify me</button>\n        </div>\n        <p class="drop-fine">Only emails about new drops. Reply "unsubscribe" any time to stop them.</p>\n        <p class="drop-msg" id="dropMsg" role="status" aria-live="polite"></p>\n      </form>\n    </div>\n' + '    <div class="block" id="contact">')

html = once(html, '    <div class="block" id="drops">', '    <div class="block" id="services">\n      <h2>What I offer</h2>\n      <ul class="svc">\n        <li><b>Creative direction for rollouts</b></li>\n        <li><b>Music videos</b></li>\n        <li><b>Websites and 3D animation</b>I can create your website. It can be fully 3D, or half 3D and half flat.</li>\n        <li><b>Photo and content days</b></li>\n        <li><b>Editing</b></li>\n      </ul>\n      <form class="drop-form ask-form" id="askForm" name="inquiry" method="POST" action="https://formspree.io/f/maeoovzq">\n        <input type="hidden" name="_subject" value="New project inquiry">\n        <input type="hidden" name="type" value="Project inquiry">\n        <p class="drop-trap" hidden><label>Leave this empty <input name="_gotcha" tabindex="-1" autocomplete="off"></label></p>\n        <h3 class="ask-h">Tell me about your project</h3>\n        <label class="drop-label" for="askName">Name or artist name</label>\n        <input class="ask-in" id="askName" name="name" required autocomplete="name">\n        <label class="drop-label" for="askEmail">Email</label>\n        <input class="ask-in" id="askEmail" type="email" name="email" required autocomplete="email">\n        <fieldset class="ask-pick">\n          <legend class="drop-label">What do you need?</legend>\n          <label><input type="checkbox" name="services" value="Creative direction"> Creative direction</label>\n          <label><input type="checkbox" name="services" value="Music video"> Music video</label>\n          <label><input type="checkbox" name="services" value="Website or 3D animation"> Website or 3D animation</label>\n          <label><input type="checkbox" name="services" value="Photo or content day"> Photo or content day</label>\n          <label><input type="checkbox" name="services" value="Editing"> Editing</label>\n        </fieldset>\n        <label class="drop-label" for="askBudget">Budget</label>\n        <select class="ask-in" id="askBudget" name="budget">\n          <option value="Not sure yet">Not sure yet</option>\n          <option>Under $500</option>\n          <option>$500 to $1,500</option>\n          <option>$1,500 to $5,000</option>\n          <option>Over $5,000</option>\n        </select>\n        <label class="drop-label" for="askWhen">When do you need it?</label>\n        <input class="ask-in" id="askWhen" name="timeline" placeholder="A date, or roughly when">\n        <label class="drop-label" for="askMsg">The idea</label>\n        <textarea class="ask-in" id="askMsg" name="message" rows="5" required placeholder="The song or project, links, references, anything that helps"></textarea>\n        <button class="btn ask-send" type="submit">Send</button>\n        <p class="drop-msg" id="askMsg2" role="status" aria-live="polite"></p>\n      </form>\n    </div>\n' + '    <div class="block" id="drops">')
html = once(html, '<li><a href="#about">About</a></li>', '<li><a href="#services">Services</a></li>\n      <li><a href="#about">About</a></li>')

# 6. room markup + script
room, panel = (HERE / 'gallery.html').read_text().split('<!-- purchase panel -->')
html = once(html, '<body>\n', '<body>\n' + room)
html = once(html, '</body>\n</html>',
    panel + '\n<script>\n' + (HERE / 'gallery.js').read_text() + '</script>\n</body>\n</html>')

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(html)
print('wrote', OUT, f'{len(html.encode())/1e6:.2f} MB')
