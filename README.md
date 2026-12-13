# PoE 2 Leveling Companion

A phone-first campaign companion for **Path of Exile 2 (1.0)**. It's built for people who play through **GeForce NOW / Boosteroid with a controller**, where local log files and overlays can't run. Prop your phone next to the TV and tap **Done** as you play.

**Open the app:** https://simplydoorsaa.github.io/poe2-leveling-companion/

![Phone and desktop screenshots](docs/screens.png)

## What it does

- **Act checklists for Acts 1–6** with every permanent reward: 24 Weapon Set passives, 100 Spirit, resistances, life, mana and a charm slot. You can filter to *To do*, *Permanent rewards* or *Warnings & bosses*.
- **Next Up bar.** It shows your current level-gated rotation and the next step. One tap marks it done, and every change can be undone.
- **Couch mode.** Huge text and one big Done button. It reads steps aloud in a clear voice and takes voice commands ("done", "undo", "level 34", "pause timer"). It also keeps the screen awake.
- **Run timer with act splits.** Splits are taken automatically at each act boss. It tracks your personal best, best segments, sum of best and run history.
- **Permanent-reward tracker.** It warns you about rewards you walked past in earlier acts.
- **Several characters.** Each one keeps its own progress, timer and guide.
- **Snap to Sync** (optional). Photograph the TV and an AI vision model works out your zone and level, or grades a piece of loot. It uses your own OpenRouter key, and nothing changes until you confirm. It can also show your key's credit, a model browser with rough cost per scan, and your scan history.
- **PC ↔ phone sync.** Scan a QR code or copy a link, a sync code or a JSON backup.
- **Search** across steps, gems, passives and gear targets.
- **Build guide included:** Explosive Bleed Master-at-Arms (Duelist), with weapon sets, rotations, the gem order, passive search terms you can copy, ascendancy order and gear targets.
- **Guide editor.** Edit the guide as JSON with validation, or load a guide from a link.
- **Installable and offline.** Add it to your home screen and it opens full screen and works without a connection.
- **Accessibility.** Keyboard shortcuts on PC, text size setting, screen-reader labels, 48px touch targets, reduced-motion support.

## Privacy

Everything is stored in your browser. The OpenRouter key sits in its own storage slot and never goes into sync codes, links or backups. Photos you scan are sent straight from your device to OpenRouter. Nothing else leaves the device.

**Set a low monthly credit cap on your OpenRouter key.**

## Hosting

The app is plain static files with no build step:

| File | Purpose |
|---|---|
| `index.html` | The whole app (works on its own, even opened from disk) |
| `manifest.webmanifest`, `icons/` | Install-to-home-screen support |
| `sw.js` | Offline cache (only the app's own files; never touches OpenRouter) |

## Guide format

Open **Settings & Sync → Guide JSON Editor** to see the schema in use. Steps can carry:

- a `tag`: `reward`, `warn`, `boss`, `gem` or `asc`
- a `gain` object: `passives`, `spirit`, `fireRes`, `coldRes`, `lightningRes`, `life`, `lifePct`, `manaPct` or `charmSlots`

Each act's split is taken at the last `boss` step.

*Not affiliated with Grinding Gear Games.*
