"""Measures dresses in poses on several bodies in the running app and names what is wrong. Needs the app on http://127.0.0.1:8080 and the NVIDIA card.
python3 tools/check_poses.py [--people mei,rosa] [--poses "Walking,Crouch"] [--json out.json]
With tools/check-rs built (cargo build --release there) that program does the measuring, many times faster; --js measures in the page as without it."""
import argparse, base64, json, os, subprocess, sys, tempfile, time
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, os.path.expanduser('~/.claude/skills/webapp-testing/scripts'))
POSES = 'Natural,Crossed step,Walking,Leg forward,Heel kicked up,Wide stance,Crouch,Hand on hip,Hands on thighs'
HANDS = 'Hands on thighs,Hand on hip,Both hands on hips,Crossed step,Leg forward,Three-quarter,Crouch'
DRESSES = [['gown', 'pumps'], ['gown', 'flats'], ['minidress', 'flats']]
RUST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'check-rs/target/release/check-poses')
def person(a):
    who, poses, url, only, dresses, to, drawn = a
    from gpu_chrome import launch
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = launch(p); g = b.new_page(viewport={'width': 320, 'height': 400}); bad = []; g.on('pageerror', lambda e: bad.append(str(e))); g.on('console', lambda m: m.type == 'error' and bad.append(m.text[:200])); g.goto(f'{url}/?dev&fresh&person={who}'); g.wait_for_function('window.ready===true', timeout=60000)
        files = []
        def keep(s): files.append(f'{to}/{who}-{len(files):03}.bin'); open(files[-1], 'wb').write(base64.b64decode(s))
        g.expose_function('keepState', keep); r = g.evaluate("async([d,p,o,s,w])=>{const m=await import('./tools/check_poses.mjs');return m.run(app,d,p,o,s&&keepState,w)}", [dresses, poses, only, bool(to), drawn]); b.close(); return [{'who': who, **x} for x in r], bad, files
def cloth(r):
    f = []; add = lambda c, t: f.append(t) if c else None
    i = r.get('inside') or r['skin']; add(i['worst'] > 2, f"skin {i['worst']} mm out ({i['n']}) at {i['where']}"); s = r.get('insideShoe') or r['shoe']; add(s and s['worst'] > 2, s and f"shoe {s['worst']} mm out ({s['n']}) at {s['where']}")  # tools/check-rs does not know `inside` yet: it still counts bare thighs
    add(r['missing'] > 3, f"{r['missing']} points of skin missing"); add(r['folds'] > 12, f"{r['folds']} sharp folds, e.g. {r['foldAt']}"); add(r['stretch'][2] > 1.8, f"stretched x{r['stretch'][2]}"); add(r['teeth'] > 15, f"hem jagged by {r['teeth']} mm"); add(r['floor'] < -2, f"hem {-r['floor']} mm in the floor")
    return f
def faults(r):
    f = []; add = lambda c, t: f.append(t) if c else None
    add(not r['still'], 'pose never stood still')
    if 'skin' in r: f += cloth(r)
    for side, h in zip(('left', 'right'), r['hands']):
        if not h: continue
        for k, (what, most) in enumerate((('hand', 1), ('forearm', 2))): c = h['cut'][k] if 'cut' in h else None; add(c and c['worst'] > most, c and f"cloth {c['worst']} mm in the {side} {what} ({c['n']}) at {c['where']}")  # tools/check-rs does not know `cut` and `under` yet: it still takes a hem for depth
        add(h.get('under', 0) > .05, f"{h.get('under', 0):.0%} of the {side} hand under the cloth"); i, w = h['in'], h['arm']; add(h['lost'] > .2, f"{side} hand cannot be measured: nothing within 6 cm of {h['lost']:.0%} of the palm"); add(i['worst'] > 1, f"{side} hand {i['worst']} mm deep ({i['n']} of {i['of']}) at {i['where']}"); add(w['worst'] > 2, f"{side} forearm {w['worst']} mm deep ({w['n']})"); add(h['palm'] < .6 or min(h['zones']) < .2, f"{side} palm touches {h['palm']:.0%}, zones {h['zones']}"); add(h['place'] != 'lap' and sum(x >= .5 for x in h['fingers'][1:]) < 3, f"{side} fingers touch {h['fingers']}")
    return f
if __name__ == '__main__':
    q = argparse.ArgumentParser(); q.add_argument('--people', default='mei,ingrid,rosa,samuel'); q.add_argument('--poses'); q.add_argument('--hands', action='store_true', help='only the hands: faster'); q.add_argument('--dresses', help='gown+pumps,minidress+flats'); q.add_argument('--url', default='http://127.0.0.1:8080'); q.add_argument('--json'); q.add_argument('--js', action='store_true', help='measure in the page'); q.add_argument('--check', action='store_true', help='tools/check-rs measures twice, on the graphics card and in 64 bits'); q.add_argument('--drawn', action='store_true', help='draw every picture, at the speed a visitor sees: slower'); q.add_argument('--at-once', type=int, default=2, help='browsers at the same time'); q.add_argument('--keep', help='folder for the states, to measure them again without a browser'); a = q.parse_args(); t = time.time(); rust = os.path.exists(RUST) and not a.js; tmp = tempfile.TemporaryDirectory(); to = rust and (a.keep or tmp.name); a.keep and os.makedirs(a.keep, exist_ok=True)
    with ProcessPoolExecutor(a.at_once) as ex: out = list(ex.map(person, [(w, (a.poses or (HANDS if a.hands else POSES)).split(','), a.url, a.hands, a.dresses and [x.split('+') for x in a.dresses.split(',')] or (DRESSES[:1] + DRESSES[2:] if a.hands else DRESSES), to, a.drawn) for w in a.people.split(',')]))
    rows = [r for o, _, _ in out for r in o]; n = 0
    if rust:
        p = subprocess.run([RUST, *(['--check'] if a.check else []), *(f for *_, l in out for f in l)], stdout=subprocess.PIPE, text=True); p.returncode and sys.exit('tools/check-rs failed'); L = p.stdout.splitlines(); assert len(L) == len(rows), 'states are missing'; [r.update(json.loads(x)) for r, x in zip(rows, L)]
    for r in rows:
        f = faults(r)
        if f: n += 1; print(f"{r['who']:7} {r['top']}+{r['shoes']:6} {r['pose']:15} " + '; '.join(f))
    err = {x for _, e, _ in out for x in e}; [print('ERROR', x) for x in err]
    print(f'{n} of {len(rows)} states with faults, {time.time() - t:.0f} s'); a.json and json.dump(rows, open(a.json, 'w')); sys.exit(bool(n or err))
