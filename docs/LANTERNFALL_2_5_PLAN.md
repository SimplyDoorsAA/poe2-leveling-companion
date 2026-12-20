# Lanternfall 2.5 plan: Boon lamps

Adem plays on floors 1–5 on his phone. Every normal floor looks and plays alike until the first guardian. This round adds a small, phone-friendly surprise that works at every depth: a lamp you walk onto for a short boost.

## Boon lamps
- **Where:** on about 1 in 3 normal floors (never a guardian floor), one boon lamp stands somewhere in the hall, at least 260 px from where you start and clear of pillars. On a daily floor it is placed with that floor's own dice, so it is the same for everyone that day.
- **Use:** walk onto it (within 34 px). No button needed, so touch, controller and keyboard all work. It then goes dark for the rest of the floor.
- **Boons (one per lamp, 20 seconds):**
  - **Quickstep:** move 30% faster.
  - **Fury:** 40% more damage.
  - **Wide light:** your light grows to 420 (never stacks with the Dimkeeper's shrink, which can't happen on a normal floor anyway).
  - **Mending:** regain 3% of your Life a second.
- **What you see and hear:** the lamp is a small post with a coloured flame and its boon's name written under it in text, drawn on top of the dark so you can find it. When taken: a banner-free floating label, a spoken line ("Fury for 20 seconds: 40% more damage."), and the HUD wave line adds the boon and its seconds left in words, e.g. "Fury 12s". A ring around the hero is not used, to keep the hero readable.
- **Calm mode:** the flame doesn't flicker. **High contrast:** white outline and label.
- **Ends:** when its time runs out (spoken "Fury has ended" only if no other line is waiting), when you leave the floor, or when the run ends. Taking a lamp while a boon runs replaces it.

## Code
- `R.lamp = { x, y, boon, used }` set in enterFloor inside the seeded block; `R.boon = { k, t }`.
- Effects: in `refreshStats`-free places to avoid stat churn: speed multiplier at the movement line, damage multiplier in `hitEnemy` for the player's own hits (o not from enemies), light in `playerLight`, heal in step.
- `_t` additions for tests.

## Checks to add
- Lamps appear on some normal floors and never on guardian floors; a daily floor's lamp is the same on replays.
- Walking onto a lamp gives its boon for 20 s, once; the boon ends on time and on the next floor.
- Each of the four boons does what it says (speed, damage, light, heal).
- HUD text shows the boon and seconds; draw runs clean in calm and high contrast; no banned words.
