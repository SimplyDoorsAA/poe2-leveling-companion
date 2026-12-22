"""Weekly data refresh for the PoE 2 Leveling Companion.

Reads a Path of Building (PoE 2) checkout and:
  1. rebuilds data/gems-1.0.json from src/Data/Gems.lua + src/Data/Skills/*.lua
  2. rebuilds data/tree-1.0.json (the passive map) when the same tree version's tree.lua changed.
     A rebuild that looks wrong, or a tree for a new game version, isn't published: the old map
     stays and data/status.json says so, which makes the app show a note above the map.
  3. rebuilds data/gameids-1.0.json: the game's own ids for passives and ascendancies,
     which the in-game Build Planner (.build files) needs.
Usage: python tools/refresh_data.py <path-to-PathOfBuilding-PoE2> [pob-commit]
Only writes files when something actually changed, so a quiet week makes no commit.
"""
import re, json, sys, glob, os, hashlib, datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tree import build_tree, problems, keep_lost_text, dumps

POB = sys.argv[1]
COMMIT = sys.argv[2] if len(sys.argv) > 2 else ''
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEMS_OUT = os.path.join(ROOT, 'data', 'gems-1.0.json')
TREE_OUT = os.path.join(ROOT, 'data', 'tree-1.0.json')
STATUS = os.path.join(ROOT, 'data', 'status.json')
base = os.path.join(POB, 'src', 'Data')


def extract():
    src = open(os.path.join(base, 'Gems.lua'), encoding='utf-8').read()
    gems = []
    for m in re.finditer(r'\n\t\["([^"]+)"\] = \{\n(.*?)\n\t\},', src, re.S):
        body = m.group(2)

        def f(k, q=True):
            r = re.search(r'\n\t\t' + k + r' = ' + (r'"((?:[^"\\]|\\.)*)"' if q else r'([^,\n]+)'), '\n' + body)
            return r.group(1) if r else None
        tags = re.search(r'tags = \{(.*?)\n\t\t\}', body, re.S)
        tagset = set(re.findall(r'(\w+) = true', tags.group(1))) if tags else set()
        gems.append(dict(id=m.group(1), name=f('name'), base=f('baseTypeName'), eff=f('grantedEffectId'), gemType=f('gemType'), family=f('gemFamily'), gameId=f('gameId'), tagString=f('tagString'), weap=f('weaponRequirements'),
                         s=int(f('reqStr', False) or 0), d=int(f('reqDex', False) or 0), i=int(f('reqInt', False) or 0), tier=f('Tier', False), tags=sorted(tagset)))
    eff = {}
    for fn in sorted(glob.glob(os.path.join(base, 'Skills', '*.lua'))):
        t = open(fn, encoding='utf-8').read()
        for m in re.finditer(r'\nskills\["([^"]+)"\] = \{\n(.*?)\n\tlevels = \{\n(.*?)\n\t\}', t, re.S):
            b = m.group(2)
            d = re.search(r'\n\tdescription = "((?:[^"\\]|\\.)*)"', '\n' + b)
            c = re.search(r'\n\tcolor = (\d)', '\n' + b)
            lv = re.search(r'\[1\] = \{[^}]*?levelRequirement = (\d+)', m.group(3))
            rq = re.search(r'\n\trequireSkillTypes = \{([^}]*)\}', '\n' + b)
            ex = re.search(r'\n\texcludeSkillTypes = \{([^}]*)\}', '\n' + b)
            st = re.search(r'\n\tskillTypes = \{([^}]*)\}', '\n' + b)
            ad = re.search(r'\n\taddSkillTypes = \{([^}]*)\}', '\n' + b)
            mt = re.search(r'\n\tminionSkillTypes = \{([^}]*)\}', '\n' + b)
            tok = lambda mm: re.findall(r'SkillType\.(\w+)', mm.group(1)) if mm else []
            eff[m.group(1)] = dict(add=tok(ad), minion=bool(mt) or 'Minion' in tok(st), nosup='\n\tcannotBeSupported = true' in '\n' + b,
                                   req=tok(rq), excl=tok(ex), types=tok(st), fromItem='\n\tfromItem = true' in '\n' + b, hidden='\n\thidden = true' in '\n' + b,
                                   desc=d.group(1).replace('\\n', ' ') if d else '', support='\n\tsupport = true' in '\n' + b, color=int(c.group(1)) if c else 0)
    return gems, eff


def build(gems_raw, E):
    out, order = {}, []
    for g in gems_raw:
        e = E.get(g['eff'])
        if not e or e['hidden'] or not g['name'] or '{' in g['name']:
            continue
        cat = 'lineage' if 'lineage' in g['tags'] else 'item' if e['fromItem'] else 'tier0' if g['tier'] == '0' else 'normal'
        sup = e['support'] or g['gemType'] == 'Support'
        col = e['color'] if e['color'] in (1, 2, 3) else (1 if g['s'] >= max(g['d'], g['i']) and g['s'] > 0 else 2 if g['d'] >= g['i'] and g['d'] > 0 else 3 if g['i'] > 0 else 4)
        rec = [g['name'], 'u' if sup else 'k', col, g['tagString'] or '', int(g['tier'] or 0), e['desc'], g['weap'] or '',
               {'normal': 0, 'lineage': 1, 'item': 2, 'tier0': 3}[cat], g['gemType'], e['req'] if sup else e['types'],
               e['excl'] if sup else [], e['add'] if sup else [], (1 if e['minion'] else 0) | (2 if e['nosup'] else 0),
               (g['family'] or '') if sup else '', (g['gameId'] or '') if re.match(r'^Metadata/Items/Gems?/\w+$', g['gameId'] or '') else '']   # the game's own item id (Rage I is SupportGemRage), not Path of Building's key
        k = g['name'].lower()
        if k in out:
            if out[k][7] > rec[7]:
                out[k] = rec
            elif rec[6] and rec[6] not in out[k][6]:
                out[k][6] = (out[k][6] + ', ' + rec[6]).strip(', ')
            continue
        out[k] = rec
        order.append(k)
    gems = [out[k] for k in order]
    gems.sort(key=lambda r: (r[1], r[0].lower()))
    T = {}

    def ti(x):
        if x not in T:
            T[x] = len(T)
        return T[x]
    for r in gems:
        r[9] = [ti(x) for x in r[9]]
        r[10] = [ti(x) for x in r[10]]
        r[11] = [ti(x) for x in r[11]]
    res = {'v': '1.0', 'fields': ['name', 'kind', 'color', 'tags', 'tier', 'desc', 'weapons', 'source', 'type', 'req_or_types', 'excl', 'adds', 'flags', 'family', 'gameId'],
           'types': sorted(T, key=T.get), 'gems': gems}
    return json.dumps(res, separators=(',', ':'), ensure_ascii=False), len(gems)


def newest_tree():
    best = None
    for p in glob.glob(os.path.join(POB, 'src', 'TreeData', '*', 'tree.lua')):
        ver = os.path.basename(os.path.dirname(p))
        if not re.match(r'^\d+_\d+$', ver):
            continue
        key = tuple(int(x) for x in ver.split('_'))
        if best is None or key > best[0]:
            best = (key, ver, p)
    return best


def game_ids(path, ver):
    t = open(path, encoding='utf-8').read()
    i = t.find('\n\tnodes={')
    j = t.find('\n\t},', i)
    nodes = {}
    for n, b in re.findall(r'\n\t\t\[(\d+)\]=\{\n(.*?)\n\t\t\}', t[i:j], re.S):
        m = re.search(r'\n\t\t\tstringId="([A-Za-z0-9_+-]+)"', '\n' + b)   # a few real ids end in - or +
        if m:
            nodes[n] = m.group(1)
    asc = {}
    for b in re.findall(r'\{\n\t+background=\{[^}]*\},\n(\t+id="[^"]*",\n\t+internalId="[^"]*",\n\t+name="[^"]*")', t):
        name = re.search(r'name="([^"]*)"', b).group(1)
        asc[name] = re.search(r'internalId="([^"]*)"', b).group(1)
    return json.dumps({'v': '1.0', 'tree': ver, 'nodes': dict(sorted(nodes.items(), key=lambda kv: int(kv[0]))), 'asc': dict(sorted(asc.items()))}, separators=(',', ':')), len(nodes), len(asc)


def sha(b):
    return hashlib.sha256(b).hexdigest()[:12]


today = datetime.date.today().isoformat()
status = json.load(open(STATUS)) if os.path.exists(STATUS) else {}
changed = []

gems_raw, eff = extract()
gem_json, n = build(gems_raw, eff)
# Safety checks run before anything is written, so a bad week never reaches the live app.
if n < 300:
    sys.exit('Gem extraction looks broken (only %d gems); not touching the data.' % n)
old = open(GEMS_OUT, encoding='utf-8').read() if os.path.exists(GEMS_OUT) else ''
old_n = len(json.loads(old)['gems']) if old else 0
if old_n and n < old_n * 0.95:
    sys.exit('Gem count dropped from %d to %d (more than 5%%); not touching the data. Check Path of Building by hand.' % (old_n, n))

t = newest_tree()
ids_json = None
if t:
    th = sha(open(t[2], 'rb').read())
    # Game ids come from the tree the app's passive map was built from, so a next-league tree can't sneak in early.
    built_ver = status.get('treeBuiltVersion')
    ids_path = os.path.join(POB, 'src', 'TreeData', built_ver, 'tree.lua') if built_ver else t[2]
    ids_ver = built_ver if built_ver and os.path.exists(ids_path) else t[1]
    if not os.path.exists(ids_path):
        print('Warning: tree %s is not in Path of Building any more; game ids come from the newest tree %s.' % (built_ver, t[1]))
        ids_path = t[2]
    ids_json, nn, na = game_ids(ids_path, ids_ver)
    IDS_OUT = os.path.join(ROOT, 'data', 'gameids-1.0.json')
    old_ids = open(IDS_OUT, encoding='utf-8').read() if os.path.exists(IDS_OUT) else ''
    old_nn = len(json.loads(old_ids)['nodes']) if old_ids else 0
    if nn <= 3000 or na < 20 or (old_nn and nn < old_nn * 0.95):
        print('Game id extraction looks broken (%d passives, %d ascendancies, was %d); kept the old file.' % (nn, na, old_nn))
        ids_json = None

if gem_json != old:
    open(GEMS_OUT, 'w', encoding='utf-8').write(gem_json)
    status['gemsUpdated'] = today
    changed.append('gems (%d)' % n)
status['gemsHash'] = sha(gem_json.encode('utf-8'))
status['gemCount'] = n

if t:
    status['treeVersion'] = t[1]
    if 'treeBuiltHash' not in status:
        status['treeBuiltHash'] = th          # first run: the current tree is the one the app was built from
        status['treeBuiltVersion'] = t[1]
    built_path = os.path.join(POB, 'src', 'TreeData', status['treeBuiltVersion'], 'tree.lua')   # the version the app's map shows, even when a newer one exists
    if os.path.exists(built_path):
        lua = open(built_path, 'rb').read()
        old_tree = open(TREE_OUT, encoding='utf-8').read() if os.path.exists(TREE_OUT) else ''
        try:
            tree = build_tree(lua.decode('utf-8'))
            bad = problems(tree, json.loads(old_tree) if old_tree else None)
        except Exception as e:   # the file's layout changed: keep the old map and say so
            tree, bad = None, ['could not read tree.lua (%s: %s)' % (type(e).__name__, e)]
        if bad:
            print('Passive map not rebuilt: ' + '; '.join(bad))
        else:
            if old_tree:
                keep_lost_text(tree, json.loads(old_tree))
            new_tree = dumps(tree)
            if new_tree != old_tree:
                open(TREE_OUT, 'w', encoding='utf-8').write(new_tree)
                status['treeUpdated'] = today
                changed.append('passive map (%d passives)' % len(tree['nodes']))
            status['treeHash'] = sha(new_tree.encode('utf-8'))
            status['treeBuiltHash'] = sha(lua)
    stale = th != status['treeBuiltHash'] or t[1] != status.get('treeBuiltVersion')
    if stale and not status.get('treeChanged'):
        status['treeChangedSince'] = today
        changed.append('tree changed')
    status['treeChanged'] = bool(stale)
    if not stale:
        status.pop('treeChangedSince', None)
    if ids_json is not None:
        if ids_json != old_ids:
            open(IDS_OUT, 'w', encoding='utf-8').write(ids_json)
            changed.append('game ids (%d passives, %d ascendancies)' % (nn, na))
        status['idsHash'] = sha(ids_json.encode('utf-8'))

status['source'] = 'Path of Building Community (PoE 2)'
if COMMIT:
    status['pobCommit'] = COMMIT[:12]
before = open(STATUS).read() if os.path.exists(STATUS) else ''
probe = dict(status)
probe['checked'] = json.loads(before).get('checked') if before else None
if changed or json.dumps(probe, sort_keys=True) != (json.dumps(json.loads(before), sort_keys=True) if before else ''):
    status['checked'] = today
    open(STATUS, 'w').write(json.dumps(status, indent=1, sort_keys=True) + '\n')
print('changed:', ', '.join(changed) or 'nothing')
