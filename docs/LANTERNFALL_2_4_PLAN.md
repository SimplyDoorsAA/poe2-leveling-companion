# Lanternfall 2.4 plan: Feats

Short goals that give a new or returning player something to aim for at any depth, each paying Glints once.

## The list (16 Feats, 285 Glints in all)
| id | Feat (shown text) | How it is earned | Glints |
|---|---|---|---|
| lit1 | First light: relight your first hall | clear any floor (not in a daily) | 5 |
| g_mire | Beat Mother Mire | journal.beaten.mire ≥ 1 | 10 |
| g_warden | Beat the Wick Warden | journal.beaten.warden ≥ 1 | 15 |
| g_bell | Beat the Bellwright | journal.beaten.bell ≥ 1 | 15 |
| g_eel | Beat the Silt Eel | journal.beaten.eel ≥ 1 | 20 |
| g_dim | Beat the Dimkeeper | journal.beaten.snuffer ≥ 1 | 20 |
| deep10 | Reach floor 10 | save.best ≥ 10 | 10 |
| deep25 | Reach floor 25 | save.best ≥ 25 | 20 |
| deep40 | Reach floor 40 | save.best ≥ 40 | 30 |
| lv10 | Reach level 10 | save.level ≥ 10 | 10 |
| lv25 | Reach level 25 | save.level ≥ 25 | 20 |
| radiant | Find a Radiant item | pick up tier ≥ 2 gear (or own one) | 10 |
| fabled | Find a Fabled item | journal.fabled has any | 25 |
| daily3 | Light all three floors of a daily lantern | finish a daily run with 3 cleared | 15 |
| fourlit | Light all four braziers in one Dimkeeper fight | litBraziers() hits 4 on its floor | 15 |
| clean | Clear a whole floor without being hit (floor 3 or deeper) | no damage taken from floor entry to floorCleared, non-daily or daily | 25 |

- Most Feats are checked from the save (`sweepFeats()`), so players who already reached a floor, a level or a guardian get them the first time the camp or a run opens. That one-time catch-up pays in one lump with one message ("3 Feats done: +35 Glints").
- Event Feats (`clean`, `fourlit`, `daily3`, `radiant` on pickup) are granted where they happen.

## How it looks
- **During a run:** a small banner "Feat: First light" with "+5 Glints", spoken the same way. If a banner is already showing, it waits until that one ends (a short queue).
- **At camp:** the Journal gets a "Feats (n of 16)" section at the top. Each row shows the name, how to earn it, the Glints, and "Done" in words for finished ones (not colour alone).
- The Hero section's summary line adds "Feats: n of 16".

## Save
- `save.feats = { id: 1 }`. cleanSave keeps only known ids. Save codes carry it as part of the save. Nothing touches the companion's keys.
- Glints paid by Feats are added to `save.glints` once, guarded by the feat flag, written straight away.

## Checks to add
- A fresh save has no Feats; clearing floor 1 grants First light and +5 Glints once, not again on a second clear.
- An old save with best 26, level 22, and a beaten Mire and Warden gets exactly those Feats on load and the right Glints, once (loading twice pays nothing more).
- A floor cleared without a hit grants Clean; taking one hit on the next floor doesn't.
- Four braziers on the Dimkeeper's floor grant the Feat; braziers elsewhere don't.
- cleanSave drops unknown feat ids; the Journal lists 16 with "Done" text; draw and HUD run clean; banned-words test covers the new text.
