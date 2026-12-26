---
name: Through Your Lens
colors:
  ink: "#3a2218"
  paper: "#fffdf6"
  page: "#f2f1ee"
  line: "#d6cfc2"
  water: "#b9d8de"
  wave: "#8fb9c4"
  roof: "#1f5a40"
  leaf: "#dcebc7"
  marigold: "#fbe5ae"
  coral: "#f9d3c2"
  error: "#8f1d12"
typography:
  display:
    fontFamily: Grandstander
    fontWeight: 700
  body:
    fontFamily: Andika
    fontSize: 1.0625rem
---

# Design

`style.css` holds the shared look for all three pages. `guest.css`, `host.css` and `screen.css` hold only that page's layout.

## Overview

The couple's brochure drawings brought to a phone: brown ink outlines and flat pastel colour that slips slightly outside the line. One main task per screen, with one green button.

## Colors

- Page, a light beige the couple chose, is the background everywhere. Never use blue as a page background: it is only for drawn waves and small details.
- Marigold, coral and water colour the prompt frames. A picture frame's wood is a deeper marigold (`#edc56d`).
- Roof green is only for main buttons and "found" ticks. Text is always ink, or white on roof green.
- Marigold also marks the guest's own row on Participants.

## Typography

Grandstander for headings, buttons and labels. Andika, made for easy reading, for everything else. No text below 0.95rem. Both are served from `assets/fonts`.

The couple's names are always `assets/art/names.svg`, drawn from Brittany Signature (free for personal use only). The font file itself must not be added to this public repository. Use it for the names only.

## Components

- **`.ink`:** the outline and offset colour. Set the colour with `--fill`. Inputs use a plain border instead.
- **Buttons:** green for the main action, `.quiet` (paper) for the alternative. At least 3rem tall.
- **Framed picture (`.stage` > `.piece`):** the object a prompt is about, holding a drawing until the guest's photo takes its place. `.film` is a film strip running off both screen edges, `.album` a record sleeve, `.hung` a picture frame with a name plaque. Sized from its stage, so the big one and the strip below share the same code. `looks` in `frames.js` picks the frame by prompt name; any other prompt gets the picture frame.
- **Prompt text:** name as the heading, "Found" beside it once there is a photo, description below.
- **Prompt pictures:** a green background marks the open one (as in the tabs), a tick marks found, a red mark means not sent.

## Pages

- **Join:** the couple's names in script, the game's name large below, the whole lakeside drawing, where a light breeze moves the boat, clouds, birds and palms (slow, and off for reduced motion), the three small frames, then the form. The button must fit on a phone's first screen.
- **Guest:** one prompt at a time, tabs at the bottom.
- **Winners:** takes the Prompts tab's place once shown. Each winning photo large and plain, with the prompt, the name and the caption centred below.
- **Big screen:** a plain slideshow of whole photos in the middle of the page, no frames, with a small caption below and a small doodle of the prompt's object on the top left corner. Tall photos go in pairs, the join code sits beside them. The waves show only before the first photo, with the three prompts in their frames above the lakeside, and in the ceremony. The ceremony is stepped by hand: a title card, then for each prompt its name with "And the winner is...", then the photo, name and caption with falling petals, and last all winners side by side.
- **Host photos:** the same collage as the Gallery, nothing but photos and captions. Names stay hidden on the host page until the winners are shown, so picking is blind. The pick has a green outline and a Winner label. Picking and removing only appear once a photo is open.
- **Participants:** one row per person, the guest's own first and then by name. On the right, a dashed box per prompt, in prompt order, filled by that person's photo. A filled box opens the photo.
- **Gallery:** made for a phone. One prompt at a time, chosen from a bar that stays at the top, then a two-column collage of the photos themselves: no frames, never cropped, each in its own shape with rounded corners. Guest name and caption sit below, left aligned. A tapped photo fills the phone's screen and swipes through the rest of that prompt.
- **Host:** plain sections split by lines. One green button for each section's main action.

## Artwork

`assets/art` holds cut-outs of the couple's brochure images (made with Gemini). Other prompts take the five drawings in turn. All drawings are decorative.

## Motion

A newly sent photo arrives the way its object would: the film winds on, the record slides out, the picture frame settles on its nail (off when the phone asks for reduced motion). Big screen photos fade in.

## Do and don't

- Keep photo tips in the dialog, shown once per phone.
- Don't add shadows, gradients or extra accent colours.
- Don't put pastel text on pastel backgrounds.
