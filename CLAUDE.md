# Riff arranger: notes for Claude

Browser app for the band **To the Grave** (Sydney deathcore) that arranges riff recordings into songs. The user (organ, guitarist/producer) reads the app, not the code.

## Deploy
- Live at https://organsmoothie.github.io/riff-arranger/ (GitHub Pages from `main`, root). Work on a branch and open a pull request. The owner merges it.
- No build step: files are served as they are, and `file://` must work too.
- `C:\Users\nicmc\Desktop\RIFF ARRANGER` is a git clone of `main`: work there, commit, push; `git pull` if it falls behind. Old snapshots go in `archive/` (gitignored).
- `sw.js` is network first with an offline fallback. Its `PRECACHE` must list every file the app needs: add new `js/`/`css/` files there (and to `index.html`) and bump `C`.

## Names the user uses
- **Riffs** = the box for the selected timeline clip(s) (`#sel`). **Browse** = the riff browser/list (`#binList`, `#strip`), shown when nothing is selected. One box, `setTab()` picks the view; title `#tabR` (says Section when `secOn()`).
- On screen, timeline items are "riffs", never "parts". Code still says blocks/parts.
- The dice = Randomise.

## How to work with the user
- Be a creative collaborator: a fellow guitarist/producer. Suggest musical improvements; point out what DAW users expect (Bitwig, Guitar Pro, Ableton).
- If an ask can be read more than one way, ask with 2–4 concrete options, recommendation first. Say plainly when you made a musical or design call yourself.
- Replies brief and plain: what changed and how to try it, what you verified, what needs their ears.
- Keep tokens lean: grep `js/` for a function, then read just that range. Never read `vendor/` or `css/sigil.css` (base64).
- Organblender is a separate project. Don't touch it.

## Design rules
- Colours pop, no clutter, quiet controls. Menus only show items that can apply.
- A choice opens a small prompt (`ask()` / `confirmBox()` / `choiceBox` on `#askDlg`), never a cascading sub-menu.
- Prefer live feedback over confirm steps (exception: overwriting a different saved song).
- The dice (`#go.gen`) is the only filled button (outlined red on phones).
- Lit buttons/focus: blood red (`--ac` border, bone icon, `#2a0f10` fill). No orange in UI chrome. No dashed/dotted outlines (except cut guide lines).
- Palette: `--bg #0b0909`, `--p #161211`, `--ln #342a26`, `--ink #ece3d2`, `--mu #a39689`, `--ac #c8161d`, `--or #e01d25` (playheads, handles, sections, loop), `--tan #a8977a`.
- Fonts: Pirata One (wordmark), Oswald (headings), Inter (text).
- Tempo colours (`TC`): 60 grey-blue, 95 bone, 125 orange, 160 red, 210 pink-red. Riffs within 6 BPM form one tempo group.

## Code layout
- `index.html`: markup, then `<script src>` tags in load order. `css/app.css`: all styles. `css/sigil.css`: sigil mask (inline base64 so `file://` works).
- `js/*.js` are classic scripts (not ES modules; modules break `file://`) sharing one global scope. A file's top-level code may only call functions from earlier files.
- Prettier style: printWidth 110, single quotes, `arrowParens: avoid`, no trailing commas.

Files in load order:
- `core.js` helpers (`$`, `esc`, `vendor()`), state (`riffs`, `blocks`, `opt`, `songs`, `favs`), `ICONS`, tempo/beat maths (`layout`, `bTime`, `clipOf`), undo (`push`), locked riffs
- `library.js` demo riffs, audio loading (`parse`, `addFiles`)
- `timeline-view.js` `renderTL`, ruler, section lane (`renderSecs`, `secSpans`)
- `zoom-view.js` waveform cards and mini timeline (`zview`, `zvRiffs`, `zvBrowse`)
- `favourites-trying.js` whose riff, likes/playlists, trying riffs in a slot (`aud*`), edited riffs (`ed*`), collections (`co*`), `putRiff`
- `preview.js` instant previews (`preview`, head start `HD`)
- `box.js` Riffs/Browse box (`setTab`, `renderSel`), source tempo, `all()` (the redraw hub)
- `songs.js` songs, folders, share codes · `edits.js` insert/delete/copy, consolidate, nudge, loop, prompts · `randomise.js` dice
- `playback.js` `schedule`, play/stop · `events.js` button wiring, phone sheet, list row drag, `#addEnd` · `context-menu.js`
- `timeline-edit.js` pointer editing · `tempo-length.js` tempo changes, popovers · `tour.js` new song, tour, tips, `openBrowse`, `newTrack`
- `shortcuts-zoom.js` · `stretch.js` Rubber Band worker · `tooltips-touch.js` · `export.js` MIDI tempo map, MP3 · `folder.js` · `drive.js` (`GD_*`; `tools/build-index.py` reads `GD_API_KEY`/`GD_FOLDERS` from it) · `preload.js` · `riff-index.js` · `shared-store.js` · `start.js` (runs last)
- `vendor/`: Rubber Band and lamejs as text in `window.VENDOR_TXT`, loaded on first use by `vendor(name)`, run in workers. Rubber Band is GPL, so the repo is GPL (LICENSE).

## Data model
- **Riffs** come from audio files named `riff 1 64 bpm` or `110bpm riff 1` (`parse()`). All 4/4, start on the downbeat. Bars = `floor(dur*bpm/240+0.1)`. `whoOf(r)`: bpm-first names = Nic, else Jack.
- **Timeline** `blocks[]`: `{id,key,reps,locked,muted?,bpm?,sec?,note?,sn?,gap?,off?,cl?,ph?,src?}`.
  - A block is a clip: `cl` beats from `off`, looped `reps` times (fractional ok), starting `ph` beats in (`clipOf`, `clipSet`, `subClip`). `src` = clip's own source tempo.
  - `bpm` overrides tempo (time-stretches). `sec` starts a section that runs to the next `sec`. `note`/`sn` = riff/section note. `gap` = silent beats before it.
  - Use `layout()` / `startOf` / `songLen` / `beatAt` for positions, never sum `blen`. `eb(b)` effective tempo, `blen(b)` seconds, `bdata(b)` saved form. `tchanges(b)`, `bTime`/`bBeat` convert inside a block.
- **Riff keys**: plain = recording. `ed:<key>|<from>|<to>|<bpm>` = saved cut. `co:<base64url recipe>` = collection/shaped clip (`coKey`, `coParse`, `coMake`). `cn:<id>` = consolidated container with recipe `r.rec.b` and tempo map `r.tmap`. `cx(r)`/`isCn` = container; `leafClips(b)` flattens containers to plain clips for playback, waveform and loading. Recordings are never changed.
- **Locked riffs**: nothing edits them (`lkGuard`, `lkMsg`); `push()` notes their fields and `all()` puts back any change. Mute, notes, heart, duplicate and unlock still work.
- **Trying riffs** (`aud`, `audSet`, `audUse`, `audBack`): with one riff selected, dice/‹ ›/list picks put a candidate in the slot that isn't saved, shared or in undo until ✓ or another edit (`push()` commits). A fresh clip from `#addEnd` (`freshId`) changes in place with no try step.

## Rendering and playback
- `all()` calls `renderTL`, `renderBin`, `renderSel`, `renderOpts`, `renderNotes`, and replans playback when `sig()` changes (that's how live edits are heard).
- `renderTL(true)` is the lite zoom path (lane stretched with `scaleX`); a full render follows 200 ms later (`zoomFlush`).
- Zoom holds still while editing (`autoZoom`); refits only on Fit, song load, whole-timeline roll, first riffs, tour.
- Web Audio `schedule()`: count-in, loop range (`loopRange`), mutes, stretched buffers. Rubber Band in a Blob worker (`stretched`, `pumpRB`), cached by `key@bpm` (+`src`).
- Instant playback: first 1.5 s of each riff kept as PCM in IndexedDB `gdh:<id>` (`HD`, `headGet`); previews/playback start from the head and hand over to the full riff.

## Saving and sync
- localStorage `riffArranger.v1`; undo/redo are JSON snapshots (`push`, `doUndo`, `doRedo`).
- Songs in `songs{}`, each with folder `fd` (`FOLDERS` = Nic, Matt, Jack, Dane; missing = Nic). One Save button: loaded song saves silently, a different song's name asks first.
- Share codes: `RIFF1-` + base64url deflate-raw JSON (song, link `#song=`), `RIFFP1-` (playlist, `#list=`). Block arrays `[riffIdx,reps,locked,muted,bpm,sec,note,sn,gap,off,cl,ph]`. Audio is never shared.
- **Google Drive** (`drive.js`, `gd*`): band folders in `GD_FOLDERS` load by default; public ones via API key, private ones via GIS sign-in. Config in localStorage `riffArranger.gdrive`. `riffs-index.json` (built by the `Riff index` GitHub Action with `tools/build-index.py`) holds lengths + waveforms, so audio downloads only on use (`gdNeed`). Drive riffs are lazy (`r.lazy='gd:<id>'`, `hasA(r)`); only timeline/preview riffs plus the last `GD_KEEP` stay decoded (`gdTrim`). No polling: Drive is checked on open and on Drive button click. Only works on http(s).
- **Preloading** (`preload.js`, `netTier`, `pfRun`, `pfFill`): tier by connection; audio cached in IndexedDB `gda:<id>` (as ArrayBuffer, iOS loses Blobs). Offline mode keeps the dice to riffs on the device (`offOk`/`offPool`).
- **Shared store** (`shared-store.js`, `SH_URL`): a Google Apps Script web app (`tools/shared-store.gs`) syncs songs, likes and playlists; also proxies Drive audio (`SH_URL?f=<fileId>`) because alt=media has no CORS. Diff/patch via `shDiff`, `shPatch`; offline edits queue in `SH.pend`, clashes keep both (`shClash`). Last write wins per item.
- Folder access: File System Access API, handle in IndexedDB.

## Gotchas
- Don't re-render mid-drag on the mini timeline: `zvHeld`/`zvStale` hold off `renderSel`/`renderBin` until release.
- Touch: a swipe on the timeline scrolls; holding 450 ms picks up a riff (`pend`, `pickUp`). Clear `pinchOn` on a new first finger. Clip-edge trimming on the timeline is off (`EDGES=false`); trims happen in the mini timeline.
- Phones move header buttons into one row (`moveHdr`, `body.mvh`); the Randomise prompt is `position:fixed` there so it isn't clipped.
- The tour (`tour.js`) has a `guard` that swallows clicks on anything but the step's targets; new controls a step needs must be targets (`ACT`, `POPS`). `newTrack` does nothing while a tour runs.
- The dice and Randomise never pick `co:` collections; `cn:` only when playable (`cnOk`). `cnPurge`/`ghostPurge` drop unplayable riffs unless the timeline uses them.
- Tempo map export is MIDI format 1, PPQ 480, verified in Bitwig.
- Service worker only registers on https.

## Testing
`bash tools/dev/verify.sh` must pass before you open a pull request.
Headless Playwright (Chromium is preinstalled) on `file://` or `python3 -m http.server`. The page loads synthesised demo riffs when it has no files. Globals are callable from `page.evaluate` (`all()`, `blocks`). Never drive the user's desktop.

## Parked
- MIDI clips linked by filename (`riff 1 64 bpm.mid`), stitched along the timeline.
- Time signatures other than 4/4.
- Tie into Organblender eventually.
