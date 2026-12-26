# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Guests (primary):** family and friends of all ages at the host's engagement party, up to about 50 people, playing on their own phones while socialising. They join by QR code, see the prompts, and add one photo per prompt.
- **Host:** one half of the couple. Edits prompts, opens and closes the game, removes unsuitable photos, and downloads everything afterwards.
- **The room:** everyone who can see the big screen, which shows photos, the top 5 and the join QR code.

## Product Purpose

A photo scavenger hunt for one engagement party. Success means all three of:

1. The couple keeps a set of great, high-quality photos.
2. Guests mingle and have fun together.
3. The game feels like a lively competition.

## Positioning

A private game for one party that runs in the phone's browser, with nothing to install and no account to create, and that keeps guests' photos at high quality.

## Operating Context

- Guests play in short bursts during a party, often on mobile data, possibly in dim light.
- Guests take photos with their phone's normal camera app, then return and tap Add photo. Opening the camera from a web page gave low-resolution photos on a tested Android phone.
- The big screen runs unattended in a browser on a large display.
- The host page is used on a phone or a computer. The photo download is meant for a computer.

## Capabilities and Constraints

- Plain HTML, CSS and JavaScript with no build step, served by GitHub Pages. Supabase stores players and photos. Both must stay within their free plans.
- Three pages: `index.html` (guests), `host.html` (host), `screen.html` (big screen).
- Three prompts (Movie Still, Album Cover, Accidental Art), written as `Name: description`, one photo per prompt; a new photo replaces the old one. No points: the couple pick one winning photo per prompt on the host page, without seeing names (on the big screen too), and hidden from guests (by the database too) until the game is closed and they show them. The host can remove photos. At most 90 players.
- Each photo can have an optional caption of up to 80 characters. The guest can edit it while the game is open, and the host can remove it.
- The couple choose the best photo for each prompt, and those guests are rewarded. Winners must only show after the event. Not built yet.
- Photos up to 3 MB are stored untouched, and larger ones are compressed. Guests see smaller copies without location data.
- Pages refresh every 20 seconds.
- Terms used in the app: prompt, participants, gallery, big screen, host.
- The join page shows "Gayathri & Nithin", "Through Your Lens" and "Photo Scavenger Hunt". The date is left out on purpose. The big screen shows the event code.

## Brand Commitments

- The game is called "Through Your Lens". The name shown during the game and on the big screen is the event name on the host page. The couple's names, Gayathri & Nithin, sit above it in script.

## Evidence on Hand

No logo, invitation, couple photos or brand assets have been provided. Do not invent names, dates, a venue or testimonials.

## Product Principles

- Photo quality comes before convenience when the two conflict.
- Someone who rarely uses web apps should be able to join and add a photo without help.
- The game should send people towards each other, not keep them looking at their phones.
- Competition stays friendly and visible to the whole room.

## Accessibility & Inclusion

Guests are of all ages, so text must be easy to read and buttons easy to tap, including for older relatives and in dim light.
