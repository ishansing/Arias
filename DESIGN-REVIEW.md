# Design review — Letter prototype

Evaluation run on 2026-12-24 against the walkthrough in `DESIGN-EVAL.md`,
driven in Chromium (desktop 1100×850 and mobile 390×844 touch) via
`tests/design-eval.ts`. Screenshots were captured for the builder, cover,
paragraph, and closing slides at both sizes.

## What works

- **Opening mood lands.** The cover card on the blurred photo background
  reads as a physical postcard; the handwritten title and bear stamp are
  legible once the entrance transition settles (~0.85 s).
- **Reading is calm and legible.** Paragraph text is large, left-aligned,
  and centered on a consistently sized card over the blurred background.
  Music starts unmuted on open, loops, and the toolbar icons stay visible
  over the photo.
- **Closing feels intentional.** Centered sign-off with quiet text actions.
- **Mobile holds up.** No horizontal overflow anywhere; tap left edge
  returns to the cover; builder stacks cleanly.
- **Keyboard and motion.** Arrow/space navigation works throughout;
  toolbar buttons are reachable and show their labels on focus; with
  reduced-motion emulation the fade animation is disabled.
- **Builder clarity.** Field purposes are obvious, the music link is
  validated inline, draft saving is indicated (“Draft saved”), and the
  catalog triggers show the current background/stamp thumbnails.

## Findings

### Should fix

1. **Toolbar labels are hover/focus-only.** On touch devices there is no
   hover, so first-time mobile users must guess that the icons are mute,
   full screen, and share. The buttons still work (tap toggles), but the
   meaning is undiscoverable. Consider showing labels on first tap
   without activating, or a one-time hint.
2. **Cover is illegible during its entrance — fixed.** The cover now uses
   a shorter 600 ms blur-in starting at lower blur, so the title is
   readable within ~250 ms (verified by screenshot). The closing slide
   keeps its slower transition.

### Polish

3. **Mobile builder trigger wraps awkwardly** (“Alpine / lake” splits
   across lines inside the Background button).
4. **Short paragraphs leave the lower half of the card empty.** This is
   the trade-off of the fixed card size; it looks intentional at desktop
   sizes but sparse on mobile.
5. **Long content paths were not exercised**: very long titles, a
   paragraph taller than the viewport, letters without author/music, and
   an expired link. These deserve a second pass before calling the
   design done.

## Verdict

The core experience — write, share, open, read one paragraph at a time
with music — is coherent and pleasant at both sizes. Fix the touch
toolbar discoverability (#1) before wider sharing; the rest is polish.
