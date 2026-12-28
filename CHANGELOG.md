# Changelog

## 1.3.1 (2026-12-28)

- **Mastering chain:** the values under the rings are written as in the cards (0 instead of 0.0 or -0.0).
- **Mastering cards:** a window you open again starts with the sound of that moment; for a few seconds it still showed sound from before it was closed.
- **Fixed: stereo channels.** The fader you moved stayed one step behind its partner and stuttered; both now move exactly level, also with the mouse wheel and a double-click.
- **Weight** (mastering, Tone) shows its frequency as 64 Hz instead of 64.000 hz.
- **Mastering cards: a backlit window in every open card** shows what the slot does to the sound. Black is what goes in, white what comes out, green what is added, orange what is taken off, with one line of words under it (*Holds back 1.8 dB*). Limit, Glue and Width show the song itself while it plays, measured before and after the slot. Tone, Space and Colour show the plugin: a test sound goes through a copy of it with your settings. In ADClip8's Clips mode the window says why it can be silent: you only hear what is cut off. When you pause, the song sinks out of the windows in half a second; the measured curves stay, so you can still set the dials.
- **FX 1 plugin windows** have the same backlit look. The dials are neutral; the colour of the kind of plugin stays in the title bar and the OUT meter.
- **ToTape6** (FX 1) has a real VU meter: a cream scale from −20 to +3, a needle that takes 0.3 seconds to follow the average level, a peak light, and matching metal tape reels.
- **Mastering focus:** while the mastering stack is open, the MASTERING panel on the right is lit and FX is dimmed, until you point at it. The FX panel lights up the same way while its plugin window is open, and each panel does while you work in it.
- **Card bar:** the heading TASCAM Model 12 is gone, so the bar is lower; the name is already in the header.
- **Mastering cards** are neutral instead of blue, with all dials in one row.
- **Mastering cards:** shorter values (5.2 dB, 0.70), and ToTape6, Pressure5 and Wider have texts that fit mastering instead of FX 1. The tooltip of Dry/Wet too.

## 1.3.0 (2026-12-28)

- **Card bar:** the 12card icon next to TASCAM Model 12 is gone; it is already in the header right above.
- **Mastering chain:** no tooltips over the chain any more, so nothing covers it while you turn the rings. The keys are still in the tooltip of the name MASTERING.
- **Mastering chain, clearer rings:** Glue and Colour show Output (outer ring) and Dry/Wet (inner ring), Width shows Width and Dry/Wet. A module without controls (ClipOnly2) has no ring but a clipped wave: the line rises, is cut off at the top and drops straight down. Switching between ADClip8 and ClipOnly2 moves the one into the other.
- **Folded mastering cards** work like the rings: the fill is as high as the dial is turned, and AMOUNT and Dry/Wet make it brighter or dimmer.
- **Mastering stack:** Revert to preset is an icon; it turns amber, with a glow, when the preset is edited.
- **Mastering chain:** double-click a slot to switch it on or off.
- **Mastering stack:** **Level change** in the title bar shows, while the song plays, how much louder or softer each slot makes it (under its ring) and all of the mastering together. Nothing moves when you switch it on or off.
- **Mastering rings:** the tiny line at zero is bright when the dial is at zero and dims as you turn away from it.
- **Mastering chain:** the mouse wheel turns the ring under the pointer, without opening its card (Shift: bigger steps). Where a slot has two rings, the one that will turn lights up.
- **Tooltips:** pointing at Song info no longer shows the browser's own tooltip next to 12card's.
- **Mastering chain, rings that follow the dials:** each ring starts, turns and ends like the dial in its card. Tone (Treble and Bass, or Air and Gnd) has two rings, in the colours of their dials. A tiny line marks zero, and a dot gets clearer the further the dial is from it. The brightness is how much you hear: Dry/Wet × AMOUNT. The dials fill from their zero too.
- **Keys at a glance:** point at the name **Song info** or **MASTERING** for the keys that work there. MASTERING has an icon, like the other bars.
- **Song info** folds out over the mastering stack instead of behind it; Esc closes the song info first, then the stack.
- **Fixed: silent mixes after many exports.** Every export kept its plugins in memory; after some 25 exports in one session no new plugin could start and mixes with mastering came out silent. The plugins are now released after each export, and an export whose plugins can't start stops with a message instead of giving a silent file.
- **Tooltips** of more than one line keep their line breaks.
- **Mastering chain:** a faint line runs under the whole chain, and the open card's part of it lights up.
- **Mastering stack with the arrow keys:** ← and → go through the cards, ↑ switches the open one on and ↓ off, to hear quickly what it does. Space keeps playing and pausing.
- **Mastering chain:** the line runs smoothly into the ring of a slot that is on and continues as its amount. Switching a slot on or off moves the line from one to the other.
- **ADClip8's Mode** (mastering, Limit) is a row of buttons with a short explanation each, instead of a knob with eight hidden positions.
- **Groups** have new colours that fit the app: ice blue, violet and sand (were pink, teal and yellow). Their names on the Multitrack bar are dark boxes with a glowing light, like the strip numbers.
- **Track overview, much faster:** a rough shape of every track appears within moments and gets sharper while the rest is read (a 370 MB song on a card: 0.3 s instead of 5.6 s, complete after 3.5 s). Songs opened before are drawn at once; the browser remembers their outlines and checks them against the card. Until there is something to show, a light passes over the lanes; the tracks then come in light grey and turn green.
- **Mastering stack:** the chain is now a signal path under the title bar. The line runs through a ring where a slot is on, filled and brighter by how much it does (AMOUNT included), and around the slots that are off; the open card's name is bold with a glow. Click a name to open its card. Folded cards fill up by the same amount.
- The version next to the name shows the full build number (v1.2.0-b8); before, every test build just said v1.2.0.
- **FX 1 plugin windows:** every plugin has its own picture that follows its controls (the notches of the phaser, the room of Chamber2, the echoes of the delays, the reels of ToTape6 …), between an IN and an OUT meter with the real FX 1 signal. A colour per kind of plugin, a big knob for the main control, and a switch for Stone Phaser's Color. The windows are taller; all twelve still have one size. The pictures are simplified: they show what a control does.
- SmoothDelay's Interpolation is called Glide in the window. Stepping to an Airwindows plugin now shows its own units (ToTape6: dB).
- **Export, For 80smaster:** a new box for My mix downloads (off by default) leaves out the Limit slot and the LOUDNESS step for that one download, so 80smaster does the final limiting. The saved mix and the live preview don't change; the clip check still runs.
- **Clear:** one box per stereo pair (7/8, 9/10 and 11/12, the main mix) instead of one per track, in a 3 × 3 grid. The labels no longer wrap onto two lines.

## 1.2.0 (2026-12-12)

- **Groups:** strips in group A, B or C mute and solo together; Alt-click works on one strip only. Name a group on the Multitrack bar. Click the light under a strip's number to set it.
- **Stereo channels:** Shift-click the light on 1-2, 3-4 or 5-6 to link the pair: everything but PAN goes together, PAN hard left and right. Shown with a white bracket and white lights. Groups and stereo channels are saved with the mix.
- The strip number sits in a box like MUTE and SOLO; the lights glow, as do the "track has audio" lights.
- 11/12 (the recorded main mix) is shown but greyed out in Multitrack: it isn't mixed there any more. Play it with Main mix.
- **Main mix** plays the recording without mastering or effects: the MASTERING panel and the FX 1 and FX 2 return faders and MUTE are greyed out there (before, touching an FX fader switched back to Multitrack).
- **Mixdowns** play as they are too: no mastering and no effects, with the same panels greyed out.
- Undoing a stereo channel (back to separate strips or to a group) puts PAN of both strips back to the centre.
- The Multitrack bar says it short ("CH 1–10 console", "CH 11/12 recorded"), with the details in a tooltip.
- Icons now come from the shared house icon set (`icons.js`, synced from `_templates` with `sync-icons.sh`): same Lucide shapes, a few extra ones.
- Tooltips: the Songs and Mixdowns tabs say what they hold (the Mixdowns tab: the raw mixdowns in `MUSIC`); the song names in the list no longer repeat themselves in a tooltip.

## 1.1.0 (2026-12-05)

**Effects and mastering**
- **Plugins in FX 1:** twelve open-source plugins, built as WebAssembly. From Airwindows (compiled from their own C++): Galactic, Chamber2, TapeDelay2, Pressure5, ToTape6. From the Web Audio Modules collection (Faust): KBVerb, Grey Hole, SmoothDelay, Stone Phaser, ThruZeroFlanger, StereoFreqShifter, Temper. FX 2 keeps the Model 12's 16 effect types. The plugin window has ring knobs, a plugin list, ‹ › to step through the plugins and a fixed size. Plugin settings are saved with the song's mix and heard in mix downloads. Works from `file://` too.
- **Mastering stack:** six slots (Tone, Space, Glue, Colour, Width, Limit) of Airwindows modules, shown as a row of cards over the console (layers button or **M**). Every module, on/off switch and knob can be changed; the presets (now single words: Punch, Crystal, Vocal …) are starting points, with Revert to preset. Slots that are off have their controls disabled. Replaces the fixed preset chains.
- Mouse wheel on the FX 2 and mastering sliders.

**Mixes**
- **Saved by hand:** the Save button on the Multitrack bar turns red when there are unsaved changes; click it or press Ctrl+S. **Revert** (↺) goes back to the last saved mix or to the default mix. Switching song or closing 12card with unsaved changes asks first. The "as opened" flag is gone, and "factory settings" is now called the default mix.

**Look**
- **Brand:** the wordmark "12card" in Montserrat with the 12 in orange, next to a fader logomark and the tagline in the header. Also as pictures for the README (`tools/make_logo.py`).
- **Tooltips** in the app's own style: a raised card with a green edge.

**Fixes**
- Check card no longer reports a song's settings file as unreadable ("size changed") after saving its mix or info.
- Save and Revert, and the song buttons, now show and work as soon as a card is opened (before, only after switching song).
- The export dialog said song info goes into `metadata.txt`; it goes into the `SETTINGS` folder.
- A new version now always loads after reloading or clicking **Update now** (the browser could keep showing an older copy).

**Licence**
- **GPL-3.0-or-later** (was MIT; 1.0.x stays MIT), because of the GPL plugins. Using 12card and the music made with it are unaffected; shared changed versions must stay GPL.

## 1.0.1 (2026-12-05)

- README: links to the web version on GitHub Pages (https://benvantende.github.io/12card/) and to the source code (https://github.com/benvantende/12card).

## 1.0.0 (2026-11-23)

First public release. Earlier versions were numbered by date (2026-11-19 to 2026-11-23.5) while 12card was being built and tested on a real Model 12 card.

- **Listen:** 12-track player with a preview console (compressor, 3-band EQ, FX 1 and FX 2 sends, pan, mute/solo, faders), Main mix playback of 11/12, mixdowns from `MUSIC`, track overview with marks, console snapshots, mixes saved per song.
- **Effects and mastering:** the Model 12's 16 effect types (approximations), 12 mastering presets made of editable building blocks, loudness targets for downloads.
- **Track editing:** swap, copy, clear and import (WAV, FLAC, MP3, M4A, OGG, Opus; optional loudness normalising), with undo/redo.
- **Trim song:** cut the start and end of all tracks at the same sample, with Find silence; marks move with the music; undo keeps the originals until you delete them.
- **Songs:** rename, duplicate, protect, delete, and new songs from Import.
- **Song info:** title, artist, genre, year, BPM with tempo detection, description, comment, cover; stored in `SETTINGS` on the card.
- **Export:** stereo mix to `MUSIC`, byte-identical to the unit's own; FLAC downloads with tags and optional silence trim.
- **Check card:** reads every byte, finds read-only files, missing tracks and leftovers.
- Works from a double-clicked `index.html` (Linux, Mac, Windows) or installed as an app from `serve.sh` or any web host.
