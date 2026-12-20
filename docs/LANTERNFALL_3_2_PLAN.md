# Lanternfall 3.2 plan: notched phones and the Ashdigger

## 1. Edge pointers clear of the notch
On a phone held sideways the notch (or the rounded corners) covers about 45 to 60 CSS pixels on one side. The edge pointers (last monsters, wayside lamp, unlit braziers) sit only 34 world units from the edge, so on that side they can hide under the notch.

- Read the real safe-area insets once per resize from a hidden probe element inside the run screen whose padding is `env(safe-area-inset-*)`. Store them as `view.safe = {t, r, b, l}` in CSS pixels (0 where unsupported, as in the test browser).
- One helper `edgeBox(ox, oy, vw, vh)` gives the box the pointers are clamped into: 34 world units from each edge plus the inset (converted to world units by dividing by `view.z`), with the bottom also keeping `edgeBottom()`.
- All three pointer kinds use it, and the "monster" label clamp uses the same left and right limits.
- No change to anything when the insets are 0.

## 2. New monster: the Ashdigger (`dig`), floor 47 and below
An original creature for the Ember Deeps: a squat, clawed digger that tunnels under the floor.

- **Stats:** radius 15, Life 46, speed 64, damage 16, XP 10, colour `#9a6a3c`.
- **Walk:** comes at you like a Mudling.
- **Dig in:** when its cooldown is ready and you are 140 to 440 away, it stops and sinks for 0.4 s (it shrinks; still hittable).
- **Under:** it goes under the floor (uses the existing `dived` flag, so it can't be hit, targeted, shielded or burned, and doesn't block or touch you). At that moment a dashed warning circle (radius 54) appears where you stood, with a fill that grows for 1.1 s. It tunnels there (ripples show it moving).
- **Burst out:** after 1.1 s it bursts out in the middle of the circle. The circle hits once if you are still inside (the same one-hit warning zone the guardians use, with its own hit id). Dashing through it at the moment it lands avoids the hit, as with other warnings.
- **Dazed:** it sits still for 1.0 s with a "dazed" label: your chance to hit it. Then it walks again; next dig after about 3 to 4.2 s (from its own wobble value, not the game's dice).
- At most 2 a wave (extras become Mudlings). A Splitting elite becomes Stout instead, like the Sootwing.
- Contact damage is skipped while it is under the floor (a general `!e.dived` check, which also suits the Silt Eel).
- The Mudling Chanter no longer picks a monster that is under the floor to shield.
- Journal, "How to play" and the monster list get its line: "Floor 47 and below. Digs under the floor and bursts out where you stood: a dashed circle shows the spot. Step out of it, then hit it while it is dazed."
- Uses no extra calls to the game's dice during its moves, so floors above 47 and every daily run are unchanged. Daily runs never go past floor 33.

## Checks
- New test checks: the dig cycle (walk, dig, under with a warning circle, burst, dazed), one hit at most per burst, cap of 2 a wave, floors under 47 never have it, and `edgeBox` grows by the inset.
- Daily fingerprint unchanged.
- Robot balance run at floor 47 to 49 with mid gear.
