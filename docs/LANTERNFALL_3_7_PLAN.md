# Lanternfall 3.7 plan: the Glass Pilgrim

A guardian for the deepest floors. It takes the Bellwright's place from floor 65 (and every 25 floors after: 90, 115 …). Floors 15 and 40 keep the Bellwright.

- **Look:** a tall hooded figure of pale glass with facet lines, carrying a small flame inside (drawn in code, original).
- **Shard fans:** a short glint, then a fan of five glass shards at you (seven once it cracks). One fan hurts at most once.
- **Glass pane:** a dashed circle lands where you stand, with short pale lines showing where its shards will fly. When it lands it bursts into eight shards outward (ten once it cracks). Step out, then keep between the shards. One burst hurts at most once. Never two panes in a row.
- **Look-alikes (new kind of puzzle):** at 75%, 45% and 20% Life it splits into three figures (four the last time) that stand around you. Only the real one has a flame inside; a copy has a hollow dashed core. All of them throw small fans together (one hit per volley at most). A hit on a copy does no damage: it cracks, and three cracks break it. A hit on the real one shatters every copy. Copies fade after about 12 seconds. Burns don't count as a hit.
- **Accessibility:** the flame and the hollow core are drawn over the dark, differ in shape as well as colour, and the screen reader says which side the real one is on ("to your left", "above you").
- **Cracks below 35%:** faster, wider fans.
- Old Bellwright times on its floors are cleared once; floors 15 and 40 keep theirs. Boss line shows "(cracking)".
- No Fable check (Adem's rule for personal apps).

## Checks
- New test: guardian floors, cleared records, five shards that hurt once, a pane under you that bursts into eight shards in one volley, two copies at the first split standing around you, copies take no damage and break on the third crack, a burn doesn't count, a real hit shatters them, copies fade, the third split brings three copies, it cracks below 35%, drawing in high contrast, beating it clears copies and counts once, Journal.
