# Lanternfall 2.7 plan: a new Ember Deeps monster and a clearer game

## A. New monster for the Ember Deeps (floor 42 and below): the Sootwing (was "Ashwing" before the plan check)
- A winged ember creature. It keeps 240–340 px away and circles like the Reed Archer.
- When its cooldown is up (2.6–3.6 s) and you are within 480 px, it **shows its line**: it locks a straight path from itself through where you stand and shows it as a dashed line with an arrow for 0.75 s.
- Then it **dives** along that line at 520 px/s for up to 0.7 s, hurting you once per dive if it touches you, then rests 0.6 s (easy to hit while resting).
- At most two Ashwings a wave (extra ones become Mudlings, like the Tick cap). Can't be "splitting" (becomes "stout").
- Stats: r 14, hp 40, spd 80, dmg 16, xp 9, ember colour. Journal entry; the dashed line goes white in high contrast; calm mode keeps it.
- Only floor 42+ spawn pools change, so floors 1–41 (and the bots' guardian tests up to 40) are unchanged. Dailies never reach floor 42 (they stop at 33), so no daily changes.

## B. Clearer game (from the 2.6 testers)
1. How to play: add Talents, Feats, the Daily lantern, falling and guardian retry, the clean-out button and the last-monster arrows.
2. Edge arrows: labels at least 14 px; monster arrows that would sit within 40 px of each other become one arrow saying "2 monsters"/"3 monsters"; a bigger bottom inset on phones held sideways so the stick/buttons don't cover them.
3. Run summary: the "Empty slots filled" and talent-point lines go in the dialog description (aria-describedby) instead of a live message; the spoken line no longer repeats the title.
4. New hero: the welcome (including the Quick Lens) also shows as a note at camp with OK.

## Tests
- Ashwing: appears only from floor 42, at most two a wave, shows its line before diving, dive hurts at most once, rests after.
- Arrow merge and labels draw without errors in normal and high contrast.
- Summary lines are in the dialog description; welcome note shows and clears.
- How to play mentions Feats, Daily lantern, retry.
