# Changelog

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
