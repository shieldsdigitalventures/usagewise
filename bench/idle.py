# What would the bill for chats be if one left alone for an hour were shortened from fewer tokens on? A calculation, helpers left out,
# at the prices of Opus 5.6 and with today's one-hour cache.
#   python3 bench/idle.py fetch     # saves the 4,804 public Claude Code chats in ./traces, about 600 MB
#   python3 bench/idle.py           # the table of docs/evidence.md, about ten seconds
# Every chat that is large enough at its end pays for a shortening too, although nobody came back.
import gzip, json, os, random, sys, time, urllib.error, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from multiprocessing import Pool
FROM = 'https://huggingface.co/datasets/cfahlgren1/SWE-chat/resolve/main/traces/'
LIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'results', 'public-usage.jsonl.gz')
def when(text):
    try: return datetime.fromisoformat(text.replace('Z', '+00:00')).timestamp()
    except ValueError: return 0
def save(name):
    path = f'traces/{name}.jsonl.gz'
    while not os.path.exists(path):
        try:
            data = urllib.request.urlopen(f'{FROM}{name}.jsonl', timeout=120).read()
            with gzip.open(path + '.part', 'wb', 3) as file: file.write(data)
            os.rename(path + '.part', path)
        except urllib.error.HTTPError as error:
            if error.code == 404: return
            time.sleep(int(error.headers.get('retry-after') or 20))  # the site allows 3,000 files in five minutes
        except OSError: time.sleep(5)
READ, KEEP, OUT = .2, 8.0, 20.0
LEVELS = [None, 200000, 150000, 120000, 100000, 80000, 60000, 45000]
BACKS = [15000, 25000, 40000]          # tokens that stand behind the start-up text after a shortening
def one(i):
    steps, seen, shrinks = [], set(), set()
    try: f = gzip.open(f'traces/{i}.jsonl.gz', 'rt', errors='replace')
    except FileNotFoundError: return None
    for line in f:
        if '"usage"' not in line and 'compact_boundary' not in line: continue
        try: r = json.loads(line)
        except Exception: continue
        if r.get('isSidechain'): continue
        if r.get('subtype') == 'compact_boundary': shrinks.add(len(steps)); continue
        m = r.get('message') or {}; u = m.get('usage')
        if r.get('type') != 'assistant' or not u or m.get('id') in seen: continue
        c = u.get('cache_read_input_tokens') or 0; size = (u.get('input_tokens') or 0) + (u.get('cache_creation_input_tokens') or 0) + c
        if not size: continue
        seen.add(m['id']); steps.append((size, when(r.get('timestamp') or ''), u.get('output_tokens') or 0))
    if len(steps) < 2: return None
    start = steps[0][0]; res = {}
    for back in BACKS:
        for level in LEVELS:
            cut = 0; cost = 0; times = 0; idle = 0
            for n, (size, t, out) in enumerate(steps):
                if n in shrinks: cut = 0
                gap = t - steps[n-1][1] if n and t and steps[n-1][1] else 0
                before = steps[n-1][0] - cut if n else 0
                if level and gap >= 3240 and before >= level and before > start + back and n not in shrinks:
                    cost += before * READ + 5000 * OUT; idle += 1       # reads the chat from the cache, writes the summary
                    cut += before - start - back
                now = max(size - cut, 0)
                # today's cache holds for an hour: after that all of it is saved again, before that only what is new
                fresh = now if n == 0 or gap >= 3600 or n in shrinks else max(0, now - max(0, steps[n-1][0] - cut))
                cost += fresh * KEEP + (now - fresh) * READ + out * OUT
                times += gap >= 3600
            last = steps[-1][0] - cut
            if level and last >= level: cost += last * READ + 5000 * OUT
            res[f'{back} {level}'] = (cost, idle, times)
    return i, res
if __name__ == '__main__':
    P = {r['id']: r.get('person') for r in map(json.loads, gzip.open(LIST, 'rt')) if r['tool'] != 'codex'}
    if sys.argv[1:] == ['fetch']:
        os.makedirs('traces', exist_ok=True)
        with ThreadPoolExecutor(10) as pool: list(pool.map(save, P))
        sys.exit()
    with Pool() as pool: got = [x for x in pool.imap_unordered(one, list(P), 20) if x]
    for back in BACKS:
        per = defaultdict(lambda: defaultdict(float))
        for i, o in got:
            for l in LEVELS: per[P[i] if P[i] is not None else 'none'][l] += o[f'{back} {l}'][0]
        base = sum(p[200000] for p in per.values()); people = list(per.values()); random.seed(1)
        print(f'after a shortening {back:,} tokens stand behind the start-up text; {len(per)-1} people, ${base/1e6:,.0f}')
        for l in LEVELS:
            t = sum(p[l] for p in per.values()); d = sorted(sum(p[l] for p in s) / sum(p[200000] for p in s) for s in ([random.choice(people) for _ in people] for _ in range(2000)))
            m = sorted(p[l] / p[200000] for p in people); idle = sum(o[f'{back} {l}'][1] for _, o in got)
            print(f'  from {l}: {100*t/base:.1f}% of today ({100*d[50]:.1f} to {100*d[1950]:.1f}), {idle} shortenings; middle person {100*m[len(m)//2]:.1f}%, best tenth {100*m[len(m)//10]:.1f}%, worst {100*m[-1]:.1f}%')
