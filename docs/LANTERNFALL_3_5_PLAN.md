# Lanternfall 3.5 plan: the Pale Astronomer

A guardian for the Starless Vaults. It takes the Wick Warden's place from floor 60 (and every 25 floors after: 85, 110 …). Floor 35 keeps the Wick Warden.

- **Look:** a pale round body inside two slowly turning rings with small stars on them (drawn in code, original).
- **Starfall (new kind of warning):** the hall dims and shimmers, and three bright circles marked "safe" appear (one about 150 away, toward the middle of the hall, so it is always in walking reach). After 1.9 s the first time, then 1.55 s, starlight hits everywhere outside the circles, once. A dash at that moment also avoids it. Never two starfalls in a row.
- **Falling-star lines:** three quick lines aimed at you, warning for 0.8 s, one hit at most per volley.
- **Calls Twinwicks:** one pair below 50% Life, from the middle of the hall.
- **Dims below 35%:** two smaller circles instead of three.
- Old Wick Warden times on its floors are cleared once; floor 35 keeps its time. Boss line shows "(dimming)".
- No Fable check (Adem's rule for personal apps).

## Checks
- New test: guardian floors, cleared records, three circles with one in reach, outside hurts once, inside is safe, three star lines hurt once, the pair it calls, two smaller circles when it dims, drawing in high contrast, Journal.
- Robot players (Blade, Sling, Rod, mid gear, floor 60): 24 of 24 wins with very little damage; robots dodge perfectly, so the starfall warning was shortened a little (1.7 s to 1.55 s).
