# PoE 2 Leveling Companion

A phone-first campaign companion for **Path of Exile 2 (1.0)**. It's built for people who play through **GeForce NOW / Boosteroid with a controller**, where local log files and overlays can't run. Prop your phone next to the TV and tap **Done** as you play.

**Open the app:** https://simplydoorsaa.github.io/poe2-leveling-companion/

![Phone and desktop screenshots](docs/screens.png)

*(The screenshot is from an older version.)*

## What it does

- **Act checklists for Acts 1–6**, grouped by zone with area levels. They include every permanent quest reward: 24 Weapon Set passives, 100 Spirit, resistances, life, mana and a charm slot. Filter to *To do*, *Permanent rewards* or *Warnings & bosses*. Buttons under the steps take you to the act before or after.
- **Next Up bar.** It shows the next step and your current combat rotation. One tap marks the step done, and every tick can be undone.
- **Couch mode.** Huge text and one big Done button. It reads steps aloud and takes voice commands ("done", "undo", "level 34"), and it keeps the screen awake.
- **Play sessions (new in 4.14).** The app notices when you start playing. Tap **End session** for a recap of the time played, levels gained, steps done, permanent rewards and new gems, plus what's next. Tap **Read it to me** to hear it. When you come back 4 or more hours later, a *Welcome back* card tells you where you left off. Couch mode shows how many steps you've done this session.
- **Your week (new in 4.16).** The Run tab sums up your last 7 days: sessions, play time, levels gained, steps, permanent rewards, gems and what's next. Tap **Read my full week** to hear it. In couch mode, tap **My week** or say "my week" (say "stop" to stop).
- **Run timer with act splits**, personal best, best segments and run history.
- **Three built-in builds:** Explosive Bleed Master at Arms (Duelist), Lightning Arrow Deadeye (Ranger) and Storm Sorceress. You can also make your own with the **Build Creator**, or import a Path of Building code or guide text.
- **Skills tab:** a "What to change next" card, a support-family check (one per family), and **"Found an uncut gem?"**, which tells you what to cut.
- **Send to the game:** makes a `.build` file for the in-game Build Planner, with steps for PC, cloud/console and Steam Deck.
- **Lanternfall (new in 4.17).** A small original action game in its own **Game** tab: descend dark halls, relight them, pick up loot, grow talents, fit Lenses to your Arts, improve gear at the Kiln and beat five guardians. Version 2.0 adds crafting with Glints, gear swaps mid-run, save codes, new monsters, chests, a journal, first-time tips and music; 2.1 adds a Daily lantern, bag sorting and new deeper floors; 2.2 adds a fifth guardian, the Dimkeeper; 2.3 plays better on a phone held sideways; 2.4 adds Feats; 2.5 adds wayside lamps; 2.6 makes the first hour easier; 2.7 adds the Sootwing; 2.8 keeps guardian records; 2.9 adds a Weekly lantern; 3.0 adds the Great Bellows, a guardian from floor 45; 3.2 adds the Ashdigger and keeps edge pointers clear of a phone's notch; 3.3 adds the Threadwright, a guardian from floor 55; 3.4 adds the Starless Vaults from floor 61, with Twinwicks; 3.5 adds the Pale Astronomer, a guardian from floor 60; 3.6 makes the deepest floors fairer. 3.7 adds the Glass Pilgrim, a guardian from floor 65 with look-alikes: only the real one has a flame inside. 3.8 adds the Gloam Tide on floor 75: step into the light before the dark side is hit. It plays with touch, an Xbox controller or a keyboard, pauses when you leave the tab, and keeps its own save, apart from your leveling progress. It loads only when you open the tab. How it was made: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md).
- **Several characters.** Each one keeps its own progress, timer, sessions and guide.
- **Scan Screen (optional AI).** Photograph or paste a screenshot, and AI reads your zone, level, gems or an item. It runs on either a free Google Gemini API key or the AI on your own Mac (Ollama, reached over Tailscale). Nothing changes until you confirm.
- **PC ↔ phone sync** with a QR code, link, sync code or JSON backup.
- **Weekly game data refresh** (gems, passive map and game ids) from Path of Building, done by a GitHub job.
- **Installable and offline.** Add it to your home screen and it works without a connection.
- **Accessibility:** keyboard shortcuts, text size setting, screen-reader labels, 48px touch targets, reduced-motion support and a high-contrast mode.

## Keeping your progress safe

- Progress is stored in this browser only. **Settings & Sync → Backup File** shows when you last backed up, and the app reminds you about once a week.
- Before any big replace (restoring a code or backup, loading a guide, switching build, clearing progress), the app keeps a **safety copy**. Tap **Undo** in the message that appears, or **Put it back** in Settings.
- On iPhone and iPad, Safari can clear a website's data after about a week without a visit. A Home Screen app keeps its own separate storage, so copy a Sync Code first and paste it into the Home Screen app.

## Privacy

Everything is stored in your browser. The AI key is kept in its own storage slot and never goes into sync codes, links, backups or `.build` files. Screenshots you scan go straight from your device to Google (Gemini) or to your own Mac. Nothing else leaves the device.

All GitHub Pages apps under `simplydoorsaa.github.io` share one browser storage area. In Google AI Studio, restrict your Gemini key to this site's address.

## Hosting

The app is plain static files with no build step:

| File | Purpose |
|---|---|
| `index.html` | The whole app (works on its own, even opened from disk) |
| `data/` | Gem list, passive tree, game ids and the weekly data status |
| `manifest.webmanifest`, `icons/` | Install-to-home-screen support |
| `sw.js` | Offline cache (only the app's own files). Its cache name must match `APP_VERSION` in `index.html`. |
| `tools/refresh_data.py`, `tools/build_tree.py`, `.github/workflows/refresh-data.yml` | The weekly data refresh. It refuses to publish if the data shrinks or the checks fail. |
| `tests/` | Automated checks (see below) |

## Automated checks

`tests/run.mjs` loads the app in a simulated browser and checks things like these:
- saved progress from older versions carries over
- every safety copy can be undone
- gem levels match the game data
- the session recap and the weekly recap work, including reading aloud
- the AI key never leaks into backups or sync codes

```
cd tests
npm ci
node run.mjs
```

The checks run on every pull request (the *App checks* workflow) and before the weekly data job publishes anything.

## Guide format

Open **Settings & Sync → Guide JSON Editor** to see the schema in use. Steps can carry:

- a `tag`: `reward`, `warn`, `boss`, `gem` or `asc`
- a `gain` object: `passives`, `spirit`, `fireRes`, `coldRes`, `lightningRes`, `life`, `lifePct`, `manaPct` or `charmSlots`

Each act's split is taken at the last `boss` step.

## Roadmap

What's done, what's next and what was skipped: see [ROADMAP.md](ROADMAP.md).

*Not affiliated with Grinding Gear Games.*
