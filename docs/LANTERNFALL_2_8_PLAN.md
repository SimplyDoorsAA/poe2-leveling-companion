# Lanternfall 2.8 plan: guardian records

## A. Guardian records (best times)
- Each guardian keeps your fastest win: the time from when it appears (its spawn on the guardian floor) to its defeat, in tenths of a second.
- Saved as `save.journal.fast[type]` (tenths, whole number), cleaned like the other Journal parts (only known guardian keys, 1 to 36000).
- On a win: first win sets the record quietly with a "Record set" line in the guardian banner; beating it shows a "New record" banner line and a spoken line ("New record: Mother Mire in 42.3 seconds, 8.7 faster.").
- Journal guardian rows add " · best time 42.3 s". The run summary lists any record set that run ("Guardian record: Mother Mire, 42.3 s (was 51.0 s)").
- Records count on any difficulty; the Journal says which difficulty each record was set on ("on Hard"). Stored as `fastDiff[type]`.
- Not touched: random numbers (no rnd calls), dailies (no guardian floors), save keys (inside the existing game save).

## B. Small fixes
- Daily card: "the same halls for everyone today" is only true at the same depth. New text: "Three floors (…), picked from just above your deepest floor. Up to 45 Glints a day, paid floor by floor. It never changes your deepest floor or checkpoints."
- On a phone held sideways, edge arrows on the side of the thumb buttons (right, or left in left-handed mode) stay above the button block (about 270 px from the bottom).

## Tests
- A guardian win records a time; a slower win doesn't replace it; a faster one does and says so; the Journal and summary show it; a bad saved value is cleaned; old saves load.
