# Lanternfall 3.6 plan: fairer deep floors and tidy edge pointers

- **Deep floors:** testers found that past floor 60 one hit could take a whole Life bar (floor 85: about 8,000 damage against about 1,300 Life), because monster damage grew 8% a floor while a hero's gear grows slowly there. From floor 51, monster damage now grows 2.5% a floor and monster Life 8% a floor (before: 8% and 12%). Floors 1 to 50 are unchanged, so daily and weekly runs are unchanged (fingerprint checked).
- **Edge pointers:** the pointers for braziers, the wayside lamp and the last monsters no longer land on top of each other; a later one slides along the screen edge.
- No Fable check (Adem's rule for personal apps).

## Checks
- New test: growth up to floor 50 as before, slower after; pointers slide apart; a lone pointer stays put.
- Robot players with mid gear, Sling on floors 62, 74 and 86: falls on floor 74 went from 6 of 8 to about 1 of 8, and on floor 86 from 7 of 8 to 1 of 8. Melee (Blade) on floor 86 still falls often, as the deepest floors should be hard.
