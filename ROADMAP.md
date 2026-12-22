# Roadmap

One page for what's done, what's next and what was skipped, so the plan lives with the code instead of in old chats.

**Live app:** https://simplydoorsaa.github.io/poe2-leveling-companion/
**Last updated:** December 22, 2026 (version 4.37.0)

## How releases work now

- Every change goes through a pull request, and the *App checks* (153 automated tests) must pass before it's merged.
- Each change gets a plan check, then separate testers for features, looks/layout and accessibility, plus a fact-check for anything about the game.
- Nothing goes live without the owner's OK. The version before each release stays in the git history, so it can be put back.

## Done

| Version | What it added |
|---|---|
| **4.37** (Dec 22) | **The passive map keeps itself up to date.** The weekly data job now rebuilds the map too, and keeps the old one if a rebuild looks wrong. The Dec 21 game data changed 14 descriptions and one Blood Mage passive was missing before. One Lanternfall check depended on the date and could have held back the weekly job on some days; the checks now always use the same day. **Search words that work:** three words in the Explosive Bleed guide found nothing useful in the game's search box and are fixed; for imported guides, the list says when a word finds nothing or when your class sees another name. Data files also open offline when a newer weekly version exists. |
| **4.36** (Dec 20) | **Lanternfall 3.8**: a new guardian from floor 75, the Gloam Tide: cross the line into the light before the dark side is hit, and walk through the gaps in its rings. |
| **4.35** (Dec 20) | **Lanternfall 3.7**: a new guardian from floor 65, the Glass Pilgrim: glass shards, a pane that bursts, and look-alikes where only the real one has a flame inside. |
| **4.34** (Dec 20) | **Lanternfall 3.6**: fairer deep floors (monster damage grows more slowly past floor 50) and edge pointers that never overlap. |
| **4.33** (Dec 20) | **Lanternfall 3.5**: a new guardian from floor 60, the Pale Astronomer: get into a bright circle before starlight falls everywhere else. |
| **4.32** (Dec 20) | **Lanternfall 3.4**: a new region from floor 61, the Starless Vaults, and a new monster there, Twinwicks: pairs of sparks joined by a crackling line. |
| **4.31** (Dec 20) | **Lanternfall 3.3**: a new guardian from floor 55, the Threadwright: rows of threads with one gap, sticky webs, and Ashdiggers it calls as it weakens. |
| **4.30.1–4.30.2** (Dec 20) | The Explosive Bleed build's first ascendancy pick now names the game's real notable: **Formative Years, choose Pit Fighter** (which grants Blood of the Arena). The Build Creator keeps that pick when you copy the build in, so its game file is complete. 4.30.2 makes saved copies of the guide pick up the new wording. |
| **4.30** (Dec 20) | **Loot filter help** on the Run tab: how to follow a filter on the Path of Exile website or sync one from FilterBlade, which works on GeForce NOW and consoles too. **Send it to the game** inside the Build Creator's last step, even before you save. **Your week** now compares your play time with the week before, once the saved sessions reach back far enough. |
| **4.29** (Dec 20) | **Lanternfall 3.2**: edge pointers keep clear of a phone's notch and rounded corners; a new monster from floor 47, the Ashdigger, digs under the floor and bursts out where you stood. |
| **4.28** (Dec 20) | **Lanternfall 3.1**: small polish: after a daily or weekly run, the controller and keyboard land back on that lantern's button; clearer Treasure text; the Dim twist says it changes nothing in High contrast. |
| **4.27** (Dec 20) | **Lanternfall 3.0**: a new guardian for the Ember Deeps, the Great Bellows, on floor 45 and every 25 floors after. It draws you in, blows a cone of embers and drops falling cinders, each shown before it lands. |
| **4.26** (Dec 20) | **Lanternfall 2.9**: a Weekly lantern from floor 7: five floors with two twists at once, the same all week, paying up to 100 Glints a week (15 a floor and 25 more for all five). |
| **4.25** (Dec 20) | **Lanternfall 2.8**: guardian records. Your best time against each guardian is kept per floor and difficulty, shown when you win, in the run summary and in the Journal. Edge arrows also stay clear of the thumb buttons on a phone held sideways, and the daily lantern's text is clearer. |
| **4.24** (Dec 20) | **Lanternfall 2.7**: a new monster for the Ember Deeps, the Sootwing (floor 42 and below), which shows a line and then swoops along it; How to play covers talents, Feats, the daily and guardian retries; edge arrows are bigger, merge when they overlap and stay clear of the thumb controls; a welcome note for new heroes. |
| **4.23** (Dec 20) | **Lanternfall 2.6**: an easier first hour. After a run, empty gear and Art slots are filled from your bag and you're offered to spend talent points; falling at a guardian you've reached offers a retry that keeps your blessings; a one-press clean-out for weaker bag gear; the last few monsters get arrows; equipping says what changed. |
| **4.22** (Dec 20) | **Lanternfall 2.5**: wayside lamps on about a third of normal floors give a 20-second boon (faster, stronger, wider light or quick healing). |
| **4.21** (Dec 20) | **Lanternfall 2.4**: Feats, 16 short goals that each pay Glints once, listed in the Journal. Earlier progress counts. |
| **4.20** (Dec 20) | **Lanternfall 2.3**: plays better on a phone held sideways: a closer view, a visible move stick, an "Empty" label on an empty Art button, slightly brighter halls and roomier thumb buttons. |
| **4.19** (Dec 20) | **Lanternfall 2.2**: a fifth guardian, the Dimkeeper, on floor 25. It shrinks your light and sends smoke and flaring lines; light the corner braziers to make it take more damage. Guardians from floor 30 on shift by one, and every one was balance-checked to floor 50. |
| **4.18** (Dec 20) | **Lanternfall 2.1**: a Daily lantern (three floors, the same halls for everyone that day, a daily twist, up to 45 Glints a day), bag sorting with "New" marks, new floor colours in the Sunken Halls (floor 21+) and the Ember Deeps (41+), a fairer Bellwright (each Toll hurts once) and Wick Warden (a safe spot beside it). |
| **4.17** (Dec 20) | **Lanternfall**, an original small action game in a new Game tab, built start to finish by Claude as an experiment: three weapons, six Arts with Lenses, a talent tree, four loot tiers, Lantern Blessings, touch, controller and keyboard. Lanternfall 2.0 adds the Kiln (Glints, Brighten, Re-roll, Stoke, Art ranks), gear swaps mid-run, save codes, a fourth guardian, two new monsters, chests, four Fabled items, a journal, game feel, music and first-time tips. Own save, loaded only when the tab opens. Design notes in docs/GAME_DESIGN.md. |
| 4.16 (Dec 19) | **Your week:** a recap of your last 7 days (sessions, play time, levels, steps, rewards, gems, what's next) on the Run tab, with **Read my full week**. Couch mode has a **My week** button and the voice commands "my week" and "stop". Long read-alouds now play in short parts, so they no longer get cut off. |
| 4.15 (Dec 19) | Previous/next act buttons under the steps. Couch mode shows the steps done this session. |
| 4.14 (Dec 19) | Corrected 5 gem levels and the Forgemaster's Bench name. A safety copy with Undo before every big replace. Backup reminder. Play sessions with a recap and a Welcome back card. First saved automated tests. |
| 4.13 (Dec 16) | Send to the game asks where you play. Upload route for cloud and console, and Steam Deck steps. |
| 4.12 (Dec 15–16) | "Found an uncut gem?" helper. The game's own gem and passive ids in the .build file. |
| 4.11 (Dec 15) | Send your build to the game's Build Planner as a .build file. |
| 4.10 (Dec 15) | Campaign steps grouped by zone with area levels. Colour-coded bosses, people, places, gems and rewards. |
| 4.9 (Dec 15) | One-support-per-family check, weapon set III, real gem levels, level-up passive point news. |
| 4.8 (Dec 15) | Build Creator: class, skills and supports, passive plan, ascendancy, gear, share codes. |
| 4.7 (Dec 15) | Painted act scenes, act colours, drifting embers, level-up effects, sound effects. |
| 4.6 (Dec 15) | Steps first on phones, finished steps fold away, Next step button, quest trail. |
| 4.5 (Dec 15) | "What to change next" card, paste a picture, weekly game data refresh job. |
| 4.0–4.4 (Dec 13–15) | Passive tree map, My Gems, support checks, Scan Screen with your Mac's AI. |
| 3.x (Dec 13) | Redesign, three built-in builds, guided tour, Import a build, crafting help, endgame checklist. Google Gemini replaced OpenRouter. |
| 2.0 (Dec 13) | Characters, run timer with act splits, rewards tracker, couch mode with voice, search, QR sync, works offline. |
| 1.0 (Dec 13) | First version: act checklists for the campaign. |

## Next (best first)

- **Lanternfall ideas:** more monster kinds and guardians deeper down.

1. **Week compared with last week for heavy weeks.** The comparison only shows when the last 20 kept sessions reach back two weeks. A small daily play-time history would make it show every week, but that changes what's saved, so it needs an OK first.
2. **New README screenshot.** The current one is from an older version.

## Skipped, and why

- **A loot filter maker inside the app.** It would be a big build, and FilterBlade already makes build-specific filters that sync to your account. The loot filter help card (4.30) covers the real need. (An earlier note said filters can't be used on cloud gaming. That was wrong: followed or synced filters work on GeForce NOW. Only local filter files don't.)
- **Scanning the passive tree from a screenshot.** There's no reliable way to read the tree from a picture yet, so results would often be wrong.
- **Boss resistance tags** (which element each boss resists). There's no reliable source for the 1.0 numbers.
- **Swiping between acts.** Swapped for previous/next buttons, which can't be triggered by accident while scrolling.

## Waiting on real-world use

- **The Welcome back card** after a real break of 4 hours or more. It's covered by tests, but hasn't been seen in real play.
- **The weekly data job rebuilding the passive map by itself.** The first automatic run (Monday, Dec 21) worked, over nine hours late. The next one is the first that also covers the map. GitHub can start scheduled runs late or skip them, so a backup run on Thursdays catches a missed Monday. It only publishes when the data changed.
