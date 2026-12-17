# Riff arranger: notes for Claude

A browser app for the band **To the Grave** (Sydney deathcore). It arranges the band's riff recordings into songs. The user (organ, guitarist/producer) reads the app, not the code.

Live at https://organsmoothie.github.io/riff-arranger/ (GitHub Pages from `main`, root). The user works from `C:\Users\nicmc\Desktop\RIFF ARRANGER` (a copy of this repo's files; not a git clone yet). Open `index.html` there, or run `Make desktop shortcut.bat` for an app-window shortcut. An older copy also sits on the T7 drive at `J:\TEMP (SEND ACROSS)\CLAUDE\Riff Arranger\`. Keep the desktop folder in step with `index.html` after each change.

## Names the user uses
- **Riffs** box = the left box (`#sel`, code calls it the Part box): the selected timeline riff(s) or section.
- **Browse** box = the right box (`#binList`, the riff browser / deck).
- On screen, timeline items are called riffs, not parts. Code still says blocks/parts.

## How to work with the user
- Be a creative collaborator: a fellow guitarist and producer. Suggest musical improvements, and point out what DAW users expect (Bitwig, Guitar Pro, Ableton).
- If an ask can be read more than one way, ask with 2–4 concrete options and give your recommendation first. If you make a musical or design call yourself, say so plainly.
- Replies: brief and plain. Lead with what changed and how to try it. Then say what you verified and what still needs their ears.
- Keep token use lean. `index.html` is about 550 KB because of the embedded base64 assets and wasm. Read it by line ranges and grep. Never read it whole.
- Organblender is a separate project. Don't touch it.

## Design rules (from the user)
- Colours pop, no clutter. Quiet controls.
- A choice opens a small prompt window (`ask()` / `confirmBox()` on `#askDlg`), never a cascading sub-menu.
- Menus only show items that can apply.
- The dice (Randomise, `#go.gen`) is the only filled button.
- Prefer live feedback over confirm steps. Overwriting a different saved song is the one exception.
- Palette: `--bg #0b0909`, `--p #161211`, `--ln #342a26`, `--ink #ece3d2` (bone), `--mu #a39689`, `--ac #c8161d` (blood red), `--or #ff4a0a` (playheads, sections, loop), `--tan #a8977a`.
- Fonts: Pirata One (wordmark), Oswald (headings), Inter (text).
- Band artwork is embedded as base64: the sigil (a CSS mask in `--sig`, also used for the icons) and the doberman cut-out in the footer.
- Tempo colours (`TC`): 60 grey-blue, 95 bone, 125 orange, 160 red, 210 pink-red. Riffs within 6 BPM form one tempo group.

## Architecture (single file, `index.html`)
- Plain HTML, CSS and JS in one `<script>` block, plus two `type="text/plain"` scripts: `#rbjs` (rubberband-wasm UMD) and `#rbwasm` (base64 wasm).
- **Riffs:** loaded from audio files. Filename formats are `riff 1 64 bpm` and `110bpm riff 1` (`parse()`). Every riff is treated as 4/4 and starts on the downbeat. Bar count is `floor(dur*bpm/240+0.1)`.
- **Timeline:** `blocks[]` of `{id,key,reps,locked,muted?,bpm?,sec?,note?,sn?,gap?,off?,cl?,ph?}`.
  - A block is a clip: `cl` beats of its riff from `off` (default the whole riff), looped `reps` times (can be fractional), starting `ph` beats into the loop (`clipOf`, `clipSet`, `subClip`, `nbt`). Splits and trims make a new clip shown as ×1; extending past the clip loops it. Ctrl while dragging duplicates (decided on release). Clip edges are dragged (`edgeAt`, `edgeMove`): at a shared edge the middle 5 px moves the boundary, either side resizes that riff only; growing pushes later riffs, shrinking leaves a gap.
  - Drag from empty lane space draws a selection box (`mq`, Shift/Ctrl adds). Riffs and Browse are tabs in one box (`setTab`, `opt.tab`); selecting a timeline riff opens Riffs, whose header row (`#bhR`) holds repeats, lock, mute, move and remove.
  - Hold Alt: grid-snapped cut line (`cutAt`, `cutShow`); Alt+click splits the riff under it (`splitAt`).
  - Ctrl+J `consolidate()` renders the selected run offline into a new riff `cn:<id>` (lazy, WAV in IndexedDB `kv`, this browser only). It keeps the tempo map inside it as `r.tmap` ([riff beat, bpm]); `tchanges(b)` gives a block's tempo pieces; `bTime`/`bBeat` convert beats and seconds inside a block and drive layout, playback (`osec` = audio seconds at a riff beat), ruler, cuts and waveform, so consolidated clips show their real tempos (`tstr`, `tsegs`).
  - A cut clip has its own source tempo `b.src` (`rsrc`, `rbt` scales riff beats; split pins it on both halves, `setSrcClip` rescales off/cl/ph). Stretch cache key includes it.
  - Source tempo (tempo popup): `tfix{key:bpm}` in localStorage, `applySrc` re-applied in `all()`; recomputes bars and drops stretch caches.
  - `gap` is silent beats before the part, counted at the running tempo (the part before, or its own for the first). `layout()` gives each part's start time and beat; use it (or `startOf`, `songLen`, `beatAt`) instead of summing `blen`.
  - Parts are dragged with pointer events (`planPlace`, `place`): a selection moves as one group, snapping to the global beat grid (`opt.grid`, Shift = 1/16, Bar = ruler bar lines). Other parts keep their beat position; an overlap pushes later parts until a gap absorbs it.
  - Tempo: a tempo label is drawn once per run of equal tempo. Right-click the ruler or a part to add a change (`tempoFrom`), which sets `bpm` on that part through the end of its run.
  - `bpm` is the tempo override, which time-stretches the audio.
  - `sec` is a section name that starts at this block and runs until the next block with a `sec`.
  - `note` is the part note. `sn` is the section note.
  - `eb(b)` returns the effective tempo, `blen(b)` the length in seconds, and `bdata(b)` the saved form.
- **Rendering:** `all()` calls `renderTL` (lane, ruler, section lane via `renderSecs`), `renderBin` (riff box, called the deck, plus the strip), `renderSel` (part panel), `renderOpts`, `renderNotes`. `all()` also replans playback when `sig()` changes, which is how live edits are heard.
- **Sections:** `secSpans()`, `curSec()`, `selectSection()`, `moveSection()`. They are dragged with pointer events in `#secLane`.
- **Playback:** Web Audio. `schedule()` handles count-in, the loop range (`loopRange`) and muted blocks, and uses stretched buffers.
- **Time stretch:** Rubber Band runs in a Blob worker (`rbInit`, `stretched`, `pumpRB`) and caches results by `key@bpm`. The worker works offline (study, then process). Because Rubber Band is GPL, the repo is under its licence (see LICENSE).
- **Saving:**
  - `localStorage` key `riffArranger.v1`, and `navigator.storage.persist()` is requested.
  - Songs live in `songs{}`. Each song has a folder `fd` (`FOLDERS` = Nic, Matt, Jack, Dane; missing `fd` = Nic, which is where all pre-folder songs live). Folder chips `#songFolders` above the list (`opt.songFolder`, `curFolder()`); new saves and imports go into the open folder, overwrites keep the song's folder. Move by right-click menu or by dragging a song onto a chip (`moveSong`). There is one Save button: a new name makes a new song, a matching name of a *different* song asks before overwriting, and the loaded song saves silently.
  - On load (`start`): if the saved state has a timeline of real riffs, a "Welcome back" prompt (`choiceBox`, two buttons on `#askDlg`) offers Keep going or New track (`newTrack()`: clears the whole timeline, locked riffs included, then a fresh dice roll, unnamed, not added to Songs). With nothing to resume it starts a new track by itself, after the first real riffs arrive if only demos are loaded (wraps `gdAdd`/`addFiles`). Skipped when opened from a `#song=` link.
  - Undo and redo work from JSON snapshots (`push`, `doUndo`, `doRedo`).
- **Sharing:**
  - Codes are `RIFF1-` followed by base64url of the deflate-raw JSON. Block arrays are `[riffIdx,reps,locked,muted,bpm,sec,note,sn,gap,off,cl,ph]`.
  - When hosted, Share copies `…/#song=CODE`, which `hashSong()` imports. Audio is never shared.
- **Folder:** File System Access API, with the folder handle kept in IndexedDB ("Open riff folder").
- **Google Drive** (`gdBtn`, `gd*` functions, before "start"): Drive v3 via fetch. "Anyone with the link" folders are read with the browser API key (`GD_API_KEY`), no sign-in; private ones need Google Identity Services sign-in (`GD_CLIENT_ID`, `drive.readonly`, 1-hour token in sessionStorage, Testing mode so only listed test users) and are flagged `priv`. `GD_FOLDERS` are band folders every device loads by default (unlinking adds to `cfg.off`). Config in localStorage `riffArranger.gdrive` `{clientId,apiKey,folders:[{id,name,rk?,priv?}],seen:{fileId:{s:md5,f:folderId}},off,last}`; resource keys sent in `X-Goog-Drive-Resource-Keys`. Folders added by link (or exact name when signed in), subfolders and folder shortcuts to depth 3. Downloads only new/changed files (md5), caches blobs in IndexedDB `kv` as `gd:<fileId>`, loads the cache on start, and checks Drive only when the app opens or the Drive button is clicked (the user asked: no polling). `riffs-index.json` (built by `tools/build-index.py` in the `Riff index` GitHub Action every 30 min and on push; ffmpeg) holds each band riff's length and 160-point waveform keyed by file id + md5; the app fetches it from raw.githubusercontent (fallback `./`), so a first visit costs ~200 KB and audio downloads only when a riff is played or used (`gdNeed`). Files not in the index yet are downloaded as before. Drive riffs are lazy (`r.lazy='gd:<id>'`, `hasA(r)` = loaded or lazy): length and waveform are stored as `meta` with the blob, and audio is decoded only for timeline parts, previews and the last `GD_KEEP` (24) others (`gdNeed`, `gdTrim` run after `all()`), since the band folders are ~330 riffs, ~2 GB decoded. Built-in band folders in `GD_FOLDERS`: round 1 and 2 exports, round 3 (person 1, "riff N X bpm"), RIFF PARTS (person 2, "Xbpm riff N"). Only works on http(s), not file://. **Preloading** (`netTier`, `pfRun`, `pfFill`, `pfQ`, `diceTake`/`diceFill`): downloaded audio is now kept as meta in `gd:<id>` (flag `a:1`) plus audio in `gda:<id>` (`gdKeep`), so startup doesn't read every recording; `gdHave` = ids with audio on the device. The Riffs and Browse dice pick their next riffs ahead and load them (Riffs dice also pre-stretches); Browse loads riffs either side of the open card. Tier 2 (Android Wi-Fi/ethernet, or any non-touch device): next 2 picks, ±3 neighbours, and, once the user agrees, `pfFill` saves every band riff to IndexedDB one at a time (stops at 80% storage). `pfAsk` (once per app open, after the first Drive sync) asks "Save riffs on this device?" with the total size (Drive `size` field, kept in `GD.cfg.sz`); later it asks "New riffs on Drive" for new or changed files. `GD.cfg.pre` (undefined/false/true) and `GD.cfg.ok[id]` = the approved file version (`seen[id].s`). The Drive menu offers save / download new / pause / clear downloaded riffs (`pfClear`: keeps meta and the current song's riffs, turns `pre` off). Tier 1 (iPhone/unknown touch): 1 pick, ±1, no prompt; the Drive menu offers "Save riffs on this device on Wi-Fi" as a manual opt-in, then `pfFill` runs there too. Tier 0 (cellular, Data Saver, 2g): load on play only. Dashed button = a private folder needs a click to sign in again.
- **Shared store** (`sh*` functions, `SH_URL`): a Google Apps Script web app (`tools/shared-store.gs`, deployed from organ's Google account, Execute as Me, access Anyone) keeps songs, likes and playlists in `Riff Arranger shared.json` in organ's Drive, with a change log and daily backups (`restoreFrom(day)` in the script editor). The app wraps `save()`: 1.2 s after a change it POSTs ops (`song`/`list`/`like`, diffed from `SH.base`, the last store copy, in localStorage `riffArranger.shared`) as text/plain, takes the store's copy back and re-applies edits made meanwhile (`shDiff`, `shPatch`, `shNorm`, `shUse`). Pulls on open and on a Drive button click. **Offline:** a failed sync sets `SH.pend` (localStorage `riffArranger.shared.pend`, survives restarts); the next sync (on open, the `online` event, a save or a Drive click) first pulls and runs `shClash`: a song both you and someone else changed meanwhile keeps theirs under its id and yours as "<name> (offline copy)". While offline (`navigator.onLine===false`) `offOk`/`offPool` keep the dice and Randomise to riffs with audio on the device, and `gdNeed` skips Drive with one toast per riff. First connect uploads local items (union). Last write wins per song/playlist. Empty `SH_URL` = local only. Riff audio also comes through it: browsers can't download Drive files with an API key (alt=media has no CORS), so without a Google sign-in `gdFetchAudio` calls `SH_URL?f=<fileId>`, which returns base64 and only serves files listed in `riffs-index.json` or inside its `RIFF_FOLDERS`. Audio is cached in IndexedDB as an ArrayBuffer (`c.ab`; iOS can lose Blobs).
- **Tempo map export:** a MIDI format 1 file. The conductor track has tempo, time signature and markers. The click track has C3 on every beat, velocity 127 on downbeats and 80 on other beats, at PPQ 480. Verified in Bitwig.
- **PWA:** `manifest.webmanifest`, `sw.js` (network-first, caches Google Fonts) and icons. The service worker only registers on https.
- **Touch:** on the timeline (Move mode) a swipe always scrolls; holding still 450 ms picks up the riff under the finger (selects it, buzz, `.held` lift) or the selected riff's edge, then it drags (`pend`, `pickUp`, non-passive touchmove blocks scrolling while held). The riff menu is on the ⋯ button (`#more2`, phone header next to play, Riffs tab only) via `blkMenu(id,x,y)`; it has Split at playhead (no Split here). Long-press elsewhere (ruler, tempos, sections, hearts, Browse cards, songs, Riffs dice, Save) opens the right-click menu when the finger lifts; the browser's own touch menu is blocked on those and on the lane. `TOUCH()`/`tapTxt(desktop,touch)` swap keyboard/right-click hints for tap wording; the context menu hides shortcut keys on touch.

## Testing
Use headless Playwright with Chrome (`/opt/node22/lib/node_modules/playwright`, `/usr/bin/google-chrome`) on `file://` or `python3 -m http.server`. The page loads synthesised demo riffs when it has no files. Top-level variables are inside a block scope, so for debugging inject `window.__d={...}` into a temp copy. Never drive the user's desktop.

## Open calls (made by Claude; the user may change them)
- Saving over the song you currently have loaded doesn't prompt.
- Browse + (`addRiff`, also Enter and double-click) places the riff at the playhead via `planPlace`/`place` (grid snap, pushes later riffs), then moves the playhead to its end so repeated adds line up. Riffs-box duplicate uses the `dup` icon.
- The transport dice (`#go`) always opens the Randomise prompt for the whole timeline (locked riffs stay), whatever is selected.
- Audition (`aud`, `audSet`, `audBack`): with one riff selected, the Riffs dice (also S), the ‹ › arrows and Browse picks try riffs in that slot. The first try saves the original and turns the dice red (`.dz.aud`); every roll is its own undo step (the user asked: undo steps back through rolls), and undoing past the first roll ends the audition. Holding (450 ms mouse, long-press touch) or right-clicking the dice puts the original back as one more undo step. No chips under the card (Orig and Last removed at the user's request; the red dice is the cue). Any other `push()` or a selection change ends it (keeps the current riff). While playing, every audition change jumps playback to the start of that riff and keeps playing (`audJump`; a part-only play stays part-only).
- Riffs play button (`playPart`, `play(from,until,pl)`, `playing.pl`): press 1 loops the selected riff (loop icon), press 2 releases the loop and plays on down the timeline seamlessly (stop icon; queues the rest after the current pass), press 3 stops. Edits while looping keep looping (`replan`), dice rolls loop the new riff (`audJump`).
- Browse always replaces the timeline selection (the user chose this): `renderBin` sets `rpl` = selected block ids whenever something is selected, shows the "Replacing <riff name>" banner and the red ⇄ (`.sw.go`), and a new selection opens Browse on that riff (`bk`). ✕ on the banner or Esc clears the selection to just browse. ⇄ in Riffs just opens Browse. ⇄ or double-click in Browse drops the riff in (one riff = an audition step) and returns to Riffs; + still adds at the playhead.
- Whose riff: `#whoSel` (All / Jack / Nic, `opt.who`) filters Browse. `whoOf(r)` goes by filename: "110bpm riff 1" (bpm first) = Nic, anything else ("riff 1 64 bpm") = Jack.
- Favourites: `favs={liked:[keys],lists:[{id,name,keys}]}` saved in localStorage. Heart (`heart()`, `[data-fav]`) left of riff names in both boxes; right-click it for playlists. `#listSel` filters the browser (a transparent select over `#listFace`, which shows an empty heart for All riffs, a red one for Liked, red heart + name for a playlist); ⋯ menu makes/shares/renames/deletes playlists. Playlist codes are `RIFFP1-` (link `#list=`).
- Part ←/→ with a single part: moves along the grid through gaps, then swaps with the neighbour (gaps swap too).
- Right side is the Part box (same look as the riff box), with part/section notes inside it. Tempo: ± buttons beside the coloured bpm, right-click the number to type. Hover tooltips come from `title`/`aria-label` (`#tip`). Undo restores the selection.
- A section can't be dropped in front of parts that aren't in any section.
- Starter sections (`defSecs`): a dice roll of the whole timeline on a song with no sections adds Intro (first 4 bars, `sl` 16) and Verse (bar 5 on). An empty section lane shows a "+ Intro (4 bars) and Verse" button instead of the old naming hint. Section ⋯ menu (`secMenu`) and tap-to-rename (`#secName`) in Riffs.
- Older notes that were attached to riffs weren't migrated to part notes.

- Zoom view (`zview`, `zvBrowse`, `zvRiffs`, `zvSync`, `ZV`): the big Browse and Riffs cards show the waveform (hi-res `peaksH` once audio is loaded) with a bar/beat ruler and an orange end handle. Drag the handle or click the ruler to set the length (beat snap, Shift 1/16); Browse sets the riff's bar count (`bfix`), Riffs the clip length (`setLen`). − + (+ zooms on the end), Ctrl+wheel or pinch zoom; drag or sideways wheel scrolls when zoomed (mouse drag of the card to the timeline still works unzoomed). Zoom resets when the riff/clip changes. Typing the bar count still works. Riffs view is in beats from the clip start: the handle sets the riff's whole length (`zvRiffs` `plan`): inside the audio it trims, past the audio (or past the loop if already looping) it repeats the loop (`reps`); looped audio is drawn darker with an outline (`path.lp`); snaps to the loop end and its repeats within 14 px before the beat grid; the timeline follows live while dragging (`live`, one undo step, `lv`). The single-riff ×1 repeat button is gone (sections/multi keep it); the Length popover has ×½ / ×2 (×2 doubles repeats) and Reset (whole recording, ×1, no cut). The Riffs view opens fitted (`o.fit`: clip and loops fill the view, end line near the right edge; refits when the length changes); the room to extend is scrolled off to the right, and holding the handle at an edge keeps scrolling (`g.ti`). Phones: the edit tool sits first in the Riffs button row (`tmDock`).
- Tour (`tour()`, `tourAfter`): ? on the Welcome back prompt. Four parts (Your song, Riffs, Browse, Play and save), each a run of try-it steps (`P[].steps`: `el` targets, `prep`, `done` = click/ev/ok, `skipIf`); doing the action advances, Next/Back/Skip still work. The dim SVG has holes (merged when they touch) over targets and any open prompt or menu (`POPS`), and clicks pass through the holes. It works on a `newTrack()` roll. Finishing keeps that track (unsaved; undo steps back to the old one, no Welcome back prompt); Skip restores the snapshot of timeline, undo, song name and notes and re-shows Welcome back. Riffs-tab features aren't repeated in Browse. The user tests it before it auto-shows for new users.

## Parked (the user wants these later)
- **MIDI linking by filename:** export and link a MIDI clip per riff that follows the same naming (`riff 1 64 bpm.mid`), stitched along the timeline.
- Time signatures other than 4/4.
- Eventually tie it into Organblender.

## Where we left off
Round 6: Ableton-style sticky transport bar (tempo/position/loop readouts, metronome, count-in, play, stop, loop, undo, zoom, fit, tempo map, shortcuts), icons instead of text where obvious (`ICONS`, `I()`, `data-ic`), free grid placement with gaps, right-click tempo changes, section edges resize (snap to part edges), dice in the riff box (D).

Round 5 is shipped:
- section lane with drag
- one Save button
- Notes card
- typed tempo and ±10
- swap from the riff box
- preview playhead
- undo and redo buttons
- the dice
- "Let ends ring" removed

Still needs the user's ears: stretch quality on big tempo jumps, and section dragging on a phone.
