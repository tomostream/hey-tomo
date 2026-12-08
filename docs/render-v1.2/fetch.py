"""Pulls live data from the Hey Tomo worker for the v1.2 screen renders."""
import json, sys, urllib.request
API = 'https://hey-tomo-api.gooddevweb3.workers.dev'
def get(p):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + p, headers={'user-agent': 'heytomo-render'}), timeout=90))
def post(p, b):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + p, data=json.dumps(b).encode(), headers={'content-type': 'application/json', 'user-agent': 'heytomo-render'}), timeout=120))
WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
TOMO = 'EMQGeopasoZZUqiPDErvSL1QqvGr5WfZ1hbcvmAf8C3Y'
NOMARKET = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
d = {}
d['trending'] = get('/v1/discover?tab=trending')['items']
d['stocks'] = get('/v1/discover?tab=stocks')['items']
d['gainers'] = get('/v1/discover?tab=gainers')['items']
why = post('/v1/ask', {'text': 'why is it moving', 'context': {'mint': WIF}})
d['why'] = {'text': why['text'], 'causes': why.get('causes', []), 'card': why['card']}
# Illustrative balances for the wallet screens. Prices, quotes and flags below are live.
bal = {WIF: 412.5, BONK: 18250000, JUP: 640.0, TOMO: 2500000, NOMARKET: 1000}
hold = get('/v1/holdings?mints=' + ','.join(bal))['items']
for h in hold: h['ui'] = bal[h['mint']]
d['holdings'] = hold
sol = get('/v1/holdings?mints=So11111111111111111111111111111111111111112')['items'][0]
d['solUsd'] = sol['priceUsd']; d['solUi'] = 0.8421
dec = next(h['decimals'] for h in hold if h['mint'] == WIF)
raw = int(bal[WIF] * 0.5 * 10 ** dec)
d['sell'] = get(f'/v1/quote?side=sell&mint={WIF}&raw={raw}')
d['sell']['uiSell'] = bal[WIF] * 0.5
d['wifHeld'] = bal[WIF]
d['emptyAccounts'] = 3
d['rentEach'] = 0.00203928
json.dump(d, open('data.json', 'w'), indent=1)
print('ok', len(d['trending']), len(d['stocks']), d['why']['card']['symbol'], d['sell'].get('outAmount'))
