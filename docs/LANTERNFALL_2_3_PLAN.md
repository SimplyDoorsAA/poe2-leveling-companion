# Lanternfall 2.3 plan: sideways (landscape) phone polish

Adem played 2.2 sideways on his iPhone for the first time (screen about 932 x 430 CSS px, notch on one side) and sent two screenshots. Landscape works and the HUD reads well. This small round fixes what the screenshots show.

## Fixes
1. **An empty Art slot looks broken.** It shows a lone dash. Show the word "Empty" in a dashed ring instead, with aria-label "Art 2: empty, equip one at camp". (updateHud ART label, `.lf-cb.lf-empty` CSS.)
2. **Everything is small in landscape.** view.z = min(w,h)/470, so a 430-px-tall phone sees 470 world px of height at z 0.91. In landscape (width at least 1.25 x height) use h/400 instead, so the hero, monsters and warnings draw about 17% bigger. Portrait and desktop stay the same. The lantern light (330) still covers the whole height.
3. **The halls are very dark.** Lift the floor tiles a little (lightness 12–19% → 15–22%) and the dark outside the light (alpha 0.9 → 0.86). Warning circles, fire and oil keep their contrast because they are drawn on top.
4. **The move area is only text.** Show a faint resting stick (ring + thumb) in the move area at all times on touch; it jumps to your thumb when you touch and returns when you let go. Move the "Drag here to move" text above it.
5. **Thumb buttons are tight.** In landscape on phones (`(orientation:landscape) and (max-height:520px)`), spread the right-hand buttons about 8 px further apart. Safe-area insets already apply to every edge; keep them, including left-handed mode.

## Not changing
- No gameplay, save or balance changes. No new settings.

## Checks to add
- The landscape zoom is bigger than portrait for the same phone, and unchanged on a desktop window.
- An empty Art slot reads "Empty" and says so to screen readers; a filled one shows the Art's short name.
- The resting stick shows on touch, hides for controller and keyboard, and the knob returns to rest after a drag.
- draw() runs clean in landscape in calm and high contrast.
