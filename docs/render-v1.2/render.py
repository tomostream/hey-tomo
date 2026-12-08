"""Renders the v1.2 screens at 1080x2400 from live worker data (data.json) with headless Chrome."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
here = pathlib.Path(__file__).parent
glyph = json.load(open(here / '../../app/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'))
(here / 'data.js').write_text('window.D=' + (here / 'data.json').read_text() + ';window.GLYPH=' + json.dumps(glyph) + ';')
out = here / '../screens-v1.2'
out.mkdir(exist_ok=True)
names = sys.argv[1:] or ['home', 'stocks', 'gainers', 'token', 'sell', 'stoploss', 'wallet', 'cleanup']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--allow-file-access-from-files'])
    pg = b.new_page(viewport={'width': 411, 'height': 914}, device_scale_factor=1080 / 411)
    for n in names:
        pg.goto(f'file://{here.resolve()}/render.html?s={n}')
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(out / f'{n}.png'), clip={'x': 0, 'y': 0, 'width': 411, 'height': 913.3})
        print('saved', n)
    b.close()
