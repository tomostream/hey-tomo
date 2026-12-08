"""Renders 1080x1920 dApp Store screenshots from the same v1.2 screen renders."""
import pathlib
from playwright.sync_api import sync_playwright
here = pathlib.Path(__file__).parent
out = here / '../../dapp-store/screenshots'
shots = [('home', '01-home'), ('token', '02-why-it-moved'), ('stocks', '03-stocks'), ('sell', '04-sell'), ('stoploss', '05-stop-loss'), ('wallet', '06-wallet')]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--allow-file-access-from-files'])
    pg = b.new_page(viewport={'width': 411, 'height': 731}, device_scale_factor=1080 / 411)
    for s, n in shots:
        pg.goto(f'file://{here.resolve()}/render.html?s={s}')
        pg.add_style_tag(content='html,body,.screen{height:731px!important}')
        pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(600)
        pg.screenshot(path=str(out / f'{n}.png'), clip={'x': 0, 'y': 0, 'width': 411, 'height': 1920 * 411 / 1080})
        print(n)
    b.close()
