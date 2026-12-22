"""Builds data/tree-1.0.json (the app's passive map) from Path of Building's tree.lua.

Used by refresh_data.py every week, and by hand:
  python tools/build_tree.py <path/to/tree.lua> <out.json>

Output shape (what loadTree() and loadAscData() in index.html read):
  nodes   {id: [x, y, type, name, [stats], {class: [name, [stats]]}?]}
  edges   [[low id, high id], ...]
  starts  {class: node id}
  asc     {ascendancy: {start, cls, nodes: {id: [x, y, type, name, [stats], [[choice, [stats]]]?]}, edges, alias?, altIdx?}}
Node types: 0 small, 1 notable, 2 keystone, 3 jewel socket, 4 attribute, 5 class start, 6 ascendancy start.
"""
import json
import math
import re
import sys

TOKEN = re.compile(r'\s*(?:(\{)|(\})|(,)|\["((?:[^"\\]|\\.)*)"\]\s*=|\[(-?\d+)\]\s*=|([A-Za-z_]\w*)\s*=(?!=)'
                   r'|"((?:[^"\\]|\\.)*)"|(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)|(true|false|nil))', re.S)


def unescape(s):
    return re.sub(r'\\(.)', lambda m: {'n': '\n', 't': '\t'}.get(m.group(1), m.group(1)), s, flags=re.S)


def parse_lua(text):
    """Reads one plain Lua table (data only, nothing is run) into nested dicts."""
    pos = text.index('{')
    stack, cur, key, root = [], None, None, None
    while True:
        m = TOKEN.match(text, pos)
        if not m:
            raise ValueError('Unexpected text in tree.lua at %d: %r' % (pos, text[pos:pos + 60]))
        pos = m.end()
        kind = m.lastindex
        if kind == 2:
            if not stack:
                return root
            cur, key = stack.pop(), None
            continue
        if kind == 3:
            continue
        if kind in (4, 5, 6):
            key = unescape(m.group(4)) if kind == 4 else int(m.group(5)) if kind == 5 else m.group(6)
            continue
        if kind == 1:
            val = {}
        elif kind == 7:
            val = unescape(m.group(7))
        elif kind == 8:
            val = float(m.group(8))
        else:
            val = {'true': True, 'false': False, 'nil': None}[m.group(9)]
        if cur is None:
            root = cur = val
            continue
        if key is None:
            key = len(cur) + 1
        cur[key] = val
        key = None
        if kind == 1:
            stack.append(cur)
            cur = val


def stat_lines(stats):
    """One entry per effect. The game wraps long effects over lines, so a line that carries on joins the one before."""
    out = []
    for s in (stats or {}).values():
        for line in str(s).split('\n'):
            line = line.strip()
            if not line:
                continue
            line = re.sub(r'^n(?=[A-Z][a-z]+ )', '', line)                        # a stray "n" left from a line break in the source data
            line = re.sub(r'^-(\d+(?:\.\d+)?%) increased\b', r'\1 reduced', line)   # the game says "20% reduced", never "-20% increased"
            line = re.sub(r'(?<=Grants )(\d+) Passive Skill Point$', lambda m: m.group(0) if m.group(1) == '1' else m.group(0) + 's', line)
            if out and (re.match(r'[a-z]', line) or re.search(r'(?:,|\b(?:a|additional|and|by|each|for|from|in|increased|is|less|more|of|on|or|per|reduced|than|that|the|to|with|your))$', out[-1])):
                out[-1] += ' ' + line
            else:
                out.append(line)
    return out


def node_type(n):
    if n.get('classesStart'):
        return 5
    if n.get('isAscendancyStart'):
        return 6
    if n.get('isKeystone'):
        return 2
    if n.get('isNotable'):
        return 1
    if n.get('isJewelSocket'):
        return 3
    if n.get('isAttribute'):
        return 4
    return 0


def build_tree(text):
    t = parse_lua(text)
    lua_nodes = {int(k): v for k, v in t['nodes'].items()}
    radii, angles = t['constants']['orbitRadii'], t['constants']['orbitAnglesByOrbit']

    def xy(n):
        g, o = t['groups'][n['group']], int(n['orbit']) + 1
        r, a = radii[o], angles[o][int(n['orbitIndex']) + 1]
        return [round(g['x'] + math.sin(a) * r), round(g['y'] - math.cos(a) * r)]

    def links(n):
        return [int(c['id']) for c in (n.get('connections') or {}).values()]

    asc_class = {}
    for c in t['classes'].values():
        for a in (c.get('ascendancies') or {}).values():
            asc_class[a['name']] = c['name']
    linked = set()
    for i, n in lua_nodes.items():
        for j in links(n):
            linked.add(i)
            linked.add(j)

    nodes, starts, asc = {}, {}, {}
    for i in sorted(lua_nodes):
        n = lua_nodes[i]
        if n.get('isOnlyImage') or i not in linked and not n.get('variantRequirement'):   # pictures, and passives you can't walk to (anoints and the like)
            continue
        ty = node_type(n)
        rec = xy(n) + [ty, n['name'], stat_lines(n.get('stats'))]
        opts = n.get('options') or {}
        if n.get('ascendancyName'):
            if n['ascendancyName'] not in asc_class:
                continue
            A = asc.setdefault(n['ascendancyName'], {'start': None, 'cls': asc_class[n['ascendancyName']], 'nodes': {}, 'edges': []})
            if ty == 6:
                A['start'] = i
            if n.get('isMultipleChoiceVariant'):
                rec.append([[o['name'], stat_lines(o.get('stats'))] for o in opts.values()])
            A['nodes'][i] = rec
            continue
        if ty == 5:
            rec[4] = []
            for c in n['classesStart'].values():
                starts[c] = i
        elif n.get('isSwitchable') and opts:
            rec.append({c: [o['name'], stat_lines(o.get('stats'))] for c, o in opts.items()})
        nodes[i] = rec

    # A pick whose options only open a door to somewhere outside the ascendancy (Pathfinder's Path Seeker) is one spot with choices.
    doors = {}
    for name, A in asc.items():
        for i in sorted(A['nodes']):
            if not lua_nodes[i].get('isMultipleChoice'):
                continue
            opts = sorted(j for j in A['nodes'] if lua_nodes[j].get('isMultipleChoiceOption') and (j in links(lua_nodes[i]) or i in links(lua_nodes[j])))
            if not opts or not all(any(k not in A['nodes'] for k in links(lua_nodes[j])) for j in opts):
                continue
            A['nodes'][i] = A['nodes'][i][:5] + [[[A['nodes'][j][3], A['nodes'][j][4]] for j in opts]]
            for ix, j in enumerate(opts):
                doors.setdefault(name, {})[j] = (i, ix)
                del A['nodes'][j]

    # Some ascendancy spots hold several passives and show one, depending on an earlier choice (Master at Arms' Warbands).
    # The app keeps one node per spot with the passives as choices, and remembers which game id is which choice.
    for name, A in asc.items():
        spots = []
        for i in sorted(A['nodes']):
            if not lua_nodes[i].get('variantRequirement'):
                continue
            x, y = A['nodes'][i][:2]
            near = next((s for s in spots if abs(A['nodes'][s[0]][0] - x) < 40 and abs(A['nodes'][s[0]][1] - y) < 40), None)   # they sit a few units apart
            if near:
                near.append(i)
            else:
                spots.append([i])
        alias = {j: d[0] for j, d in doors.get(name, {}).items()}
        alt = {j: d[1] for j, d in doors.get(name, {}).items()}
        for ids in spots:
            if len(ids) < 2:
                continue
            recs = [A['nodes'][i] for i in ids]
            for j, i in enumerate(ids):
                alt[i] = j
                if j:
                    alias[i] = ids[0]
                    del A['nodes'][i]
            A['nodes'][ids[0]] = recs[0][:3] + [' or '.join(r[3] for r in recs), [], [[r[3], r[4]] for r in recs]]
        if alias:
            A['alias'], A['altIdx'] = alias, alt

    edges = set()
    asc_of = {i: name for name, A in asc.items() for i in A['nodes']}
    asc_edges = {name: set() for name in asc}
    for i, n in lua_nodes.items():
        for j in links(n):
            a = (asc.get(n.get('ascendancyName')) or {}).get('alias', {}).get(i, i)
            b = (asc.get((lua_nodes.get(j) or {}).get('ascendancyName')) or {}).get('alias', {}).get(j, j)
            pair = (min(a, b), max(a, b))
            if a == b:
                continue
            if a in nodes and b in nodes:
                edges.add(pair)
            elif a in asc_of and asc_of[a] == asc_of.get(b):
                asc_edges[asc_of[a]].add(pair)
    for name, A in asc.items():
        A['edges'] = [list(e) for e in sorted(asc_edges[name])]
    return {'v': '1.0', 'nodes': nodes, 'edges': [list(e) for e in sorted(edges)], 'starts': dict(sorted(starts.items())), 'asc': dict(sorted(asc.items()))}


def every(t):
    return list(t['nodes'].values()) + [n for A in t['asc'].values() for n in A['nodes'].values()]


# What a good rebuild still has: (what, how to count it, the share of the old map's count it must reach)
CONTENT = (
    ('notables', lambda t: sum(1 for n in every(t) if n[2] == 1), 0.95),
    ('keystones', lambda t: sum(1 for n in every(t) if n[2] == 2), 0.9),
    ('jewel sockets', lambda t: sum(1 for n in every(t) if n[2] == 3), 0.8),
    ('attribute passives', lambda t: sum(1 for n in every(t) if n[2] == 4), 0.8),
    ('passives with effect text', lambda t: sum(1 for n in every(t) if n[4]), 0.97),
    ('passives with class versions or choices', lambda t: sum(1 for n in every(t) if len(n) > 5 and n[5]), 0.8),
    ('ascendancy passives', lambda t: sum(len(A['nodes']) for A in t['asc'].values()), 0.95),
    ('links', lambda t: len(t['edges']) + sum(len(A['edges']) for A in t['asc'].values()), 0.97),
)


def problems(new, old=None):
    """Reasons not to publish a rebuilt map. Empty list = safe."""
    out = []
    if len(new['nodes']) < 3000:
        out.append('only %d passives' % len(new['nodes']))
    if len(new['starts']) != 12:
        out.append('%d class starts instead of 12' % len(new['starts']))
    if len(new['asc']) < 20:
        out.append('only %d ascendancies' % len(new['asc']))
    out += ['%s has no start' % a for a, A in new['asc'].items() if A['start'] is None or A['start'] not in A['nodes']]
    adj = {i: [] for i in new['nodes']}
    for a, b in new['edges']:
        adj[a].append(b)
        adj[b].append(a)
    seen, todo = set(), list(set(new['starts'].values()))[:1]
    while todo:
        i = todo.pop()
        if i not in seen:
            seen.add(i)
            todo += adj[i]
    lost = len(new['nodes']) - len(seen)
    if lost > len(new['nodes']) * 0.02:
        out.append('%d passives are cut off from the rest' % lost)
    if old:
        for label, a, b, share in ((label, count(old), count(new), share) for label, count, share in CONTENT):
            if b < a * share:
                out.append('%s fell from %d to %d' % (label, a, b))
        moved = sum(1 for i, n in old['nodes'].items() if int(i) in new['nodes'] and abs(n[0] - new['nodes'][int(i)][0]) + abs(n[1] - new['nodes'][int(i)][1]) > 1000)
        if moved > len(old['nodes']) * 0.2:
            out.append('%d passives jumped to another place' % moved)
        gone = [i for i in old['nodes'] if int(i) not in new['nodes']]
        if len(gone) > len(old['nodes']) * 0.02:
            out.append('%d of %d passives would disappear' % (len(gone), len(old['nodes'])))
        out += ['the %s ascendancy would disappear' % a for a in old['asc'] if a not in new['asc']]
        out += ['the %s start moved' % c for c, i in old['starts'].items() if new['starts'].get(c) != i]
    return out


def keep_lost_text(new, old):
    """Path of Building sometimes loses the text of a single effect. Where the same passive or choice had text before, keep it."""
    kept = 0
    for old_nodes, new_nodes in [(old['nodes'], new['nodes'])] + [(A['nodes'], new['asc'][a]['nodes']) for a, A in old['asc'].items() if a in new['asc']]:
        for i, o in old_nodes.items():
            n = new_nodes.get(int(i))
            if not n:
                continue
            if n[3] == o[3] and o[4] and not n[4]:
                n[4], kept = o[4], kept + 1
            if len(n) > 5 and len(o) > 5 and isinstance(n[5], list) and isinstance(o[5], list):
                before = {c[0]: c[1] for c in o[5]}
                for c in n[5]:
                    if not c[1] and before.get(c[0]):
                        c[1], kept = before[c[0]], kept + 1
    return kept


def dumps(tree):
    return json.dumps(tree, separators=(',', ':'), ensure_ascii=False)


if __name__ == '__main__':
    result = build_tree(open(sys.argv[1], encoding='utf-8').read())
    bad = problems(result)
    if bad:
        sys.exit('Not written: ' + '; '.join(bad))
    open(sys.argv[2], 'w', encoding='utf-8').write(dumps(result))
    print('%d passives, %d links, %d ascendancies' % (len(result['nodes']), len(result['edges']), len(result['asc'])))
