# BangTurn architecture

How the app is split up, and the interfaces between the parts. The
behaviour itself is in [spec.md](spec.md).

## Files

| Repo file | Installed as | What it is |
|---|---|---|
| `lib.js` | `bangturn` (module) | Core: walk state, settings, timing, `sched` entries |
| `app.js` | `bangturn.app.js` | Screens and menus |
| `app-icon.js`, `app.png` | `bangturn.img` | Icon |
| `alerts.js` | `bangturn.alerts` (module) | Start buzz, turnaround alarm, countdown buzzes |
| `boot.js` | `bangturn.boot.js` | During a walk: starts the speed module, catches up on missed entries and sets the backup timer; ends a walk whose time ran out while the watch was off |
| `speed.js` | `bangturn.speed` (module) | GPS power, distance tracking in the background, average speeds, the trail home and routes |
| `widget.js` | `bangturn.wid.js` | Minutes-left widget; a tap on it opens the app |
| `picker.js` | `bangturn.picker` (module) | Hours/minutes scroll wheel picker for the walk length: `show(mins, done)` |
| `settings.js` | `bangturn.settings.js` | Settings > Apps > BangTurn: length (opens the picker), units, GPS log, watch GPS |
| `interface.html` | (App Loader only) | Downloads the logged routes as GPX |
| `metadata.json`, `tests/harness.js`, `tests/run.js`, `tools/install.js` | | App loader metadata, test harness, Web IDE installer |

Data files:

| File | Contents | Written by |
|---|---|---|
| `bangturn.json` | Walk state (below) | `lib.js` only |
| `bangturn.settings.json` | `{mins, units, log, wgps}`: the settings (all optional) | `lib.js` only |
| `bangturn.gps.json` | `{start, outKm, outMs, backKm, backMs, ...}`: distance and GPS time for each half, plus where tracking had got to, and the trail home's origin and spacing (`oa`, `oo`, `cd`) | `speed.js` only |
| `bangturn.trail` | The trail home's points: the bytes of an `Int16Array` of metres east and north of the origin, 4 bytes a point, 2 KB at most | `speed.js` only |
| `bangturn.log` | The raw GPS log of 1.06 and before: no longer written, erased by the next logged walk | |
| `bangturn.r<start>` | Each walk's route, with the GPS log setting on (a StorageFile): a `now,lat,lon` line per 15 m, `# end=<ms>` once the walk is over; the last 10 walks (docs/spec.md, "GPS log") | `speed.js`; read by `interface.html` (GPX), read and erased by blink |
| `sched.json` | Five entries with ids `bangturn.*` | `lib.js` only, through the `sched` module |

## Walk state: `bangturn.json`

`{}` when idle, or `{undo: <the walk's state>}` after a cancel (dropped by the
next start). During a walk:

```js
{
  start: 1763580000000, // ms epoch when Start was pressed
  dur: 60,              // the walk's length in minutes (the setting when it started)
  offset: 0,            // number of "-1 min" taps
  turned: false,        // turnaround has passed (alarm fired, or skipped by -1 min)
  alert: "turn",        // only while a turnaround alert waits for the app to show it
  buzzed: 2700000       // only after backup() gave a countdown buzz: its ms into the walk
}
```

The **effective start** is `start - offset * 60000`. Every time is measured
from it. Read state through the module, not the file.

## Core module: `require("bangturn")`

Walk length: `getMins()` / `setMins(m)` read and save the setting
(`bangturn.settings.json`, `{mins}`, default 60, 1 to 599; `setMins` emits
`"settings"`). `start()` copies it into the walk as `dur` (minutes), so a
change only affects the next walk. `duration(s)` is the walk's length in ms
(the setting's when idle; 60 min for a walk saved without `dur`), and
`events(dur)` its `[id, ms after start]` pairs: the turnaround, the countdown buzzes at
1/2, 1/4 and 1/8 of the way back left, and the end. Use `status().duration` and
`status().turn`, not the constants, which are only the default hour:
`DURATION` (3600000), `TURN`, `EVENTS` (the hour's), `BUZZES`
(`{back2:1, back4:2, back8:3}`).

| Function | Does |
|---|---|
| `status(now?)` | `{active, phase, duration, turn, elapsed, remaining, toTurn, offset, turned, start}`. `phase` is `"idle"`, `"out"` or `"back"`. Times are ms, never negative. Use this for all drawing. |
| `fmt(ms)` | `"60:00"` (m:ss, no hours, rounds up to the second) |
| `mins(ms)` / `untilMins(ms)` | The minutes of `fmt(ms)` (`47` for `47:30`, rounded down), used by the widget and the locked app; and ms until they change |
| `isActive()` | A walk is running |
| `read()` / `write(s)` | The raw state object (`write` is for the module and tests) |
| `startTime(s?)` | The effective start |
| `start()` | Starts a walk now, writes the five `sched` entries. Doesn't buzz: the app calls `alerts.started()`. |
| `minusOne()` | Moves the start 1 minute earlier and reschedules, skipping past events. Past the turnaround: no alarm, `turned` set, phase becomes `"back"`. Past the end: the walk finishes. Returns the new `status()`. |
| `cancel()` | Clears all BangTurn `sched` entries; the state becomes `{undo: <the walk's state>}` |
| `undo(now?)` | The cancelled walk that `restore()` can bring back, until its end time would have passed (a new walk drops it), or `undefined` |
| `restore(now?)` | Brings the cancelled walk back (same start, length, offset), reschedules the entries still to come; a turnaround that passed meanwhile is marked `turned` (no late alarm). Returns `true` if there was one |
| `finish()` | Ends the walk silently (used at the end, and by `minusOne`) |
| `catchUp(now?)` | Boot code calls it during a walk. `sched` only fires entries dated today, so entries missed while the watch was off across midnight (dated yesterday) are moved to now, a second apart in walk order, and `fire()` handles them as late |
| `backup()` | Sets a timer for the walk's next event, for when `sched` is stopped by another alarm's screen, or has the event late after a time zone change (see below). The boot code calls it during a walk, and the core whenever its `sched` entries change |
| `takeAlert()` | Returns the pending alert (`"turn"`) and clears it, or `undefined` |
| `fire(id)` | Called by `sched`; see below. Not for other parts to call. |
| `schedule()`, `clearSched()`, `getSched()` | Rewrite, clear and list our `sched` entries (used internally and by tests) |

The other settings, all emitting `"settings"` when saved:
`getUnits()`/`setUnits(u)` (`"kph"` or `"mph"`; `toUnits(v, u)` converts a
speed for display), `getLog()`/`setLog(on)` (keep each walk's route) and
`getWatchGps()`/`setWatchGps(on)` (whether the watch's own GPS chip may be
used). `swipeBack(options)` makes a swipe right act as `back` in a menu or
the picker.

`status`, `minusOne` and `start` take an optional time argument for tests.

### Events

The module emits `Bangle.emit("bangturn", type)` after each change, so
anything loaded at the time (the app, the widget, the boot code) can react:

| type | When |
|---|---|
| `"start"` | Walk started |
| `"offset"` | `-1 min` applied (the walk is still running) |
| `"turn"` | Turnaround reached (right before the app is loaded) |
| `"buzz"` | A countdown buzz fired |
| `"end"` | Walk reached zero, or `-1 min` pushed it past zero |
| `"cancel"` | Walk cancelled |
| `"restore"` | The cancelled walk was brought back (the state is the walk's again) |
| `"settings"` | A setting was saved |

Listen with `Bangle.on("bangturn", function(type) {...})`. On `"end"` and
`"cancel"` no walk is running (`{}`, or `{undo}` after a cancel).

## Background timing: `sched` entries

On start (and after every `-1 min`) the core writes one plain `sched` alarm
per future event, at an absolute local time and date:

Times below are for the default hour; for other lengths they are half the walk, then 1/2, 1/4 and 1/8 of the way back before the end.

| id | When (after the effective start) | `fire()` does |
|---|---|---|
| `bangturn.turn` | 30 min | Sets `turned` and `alert:"turn"`, emits `"turn"`, then `load("bangturn.app.js")` |
| `bangturn.back2` | 45 min (15 min left) | Emits `"buzz"`, calls `alerts.countdown(1)` in whatever app is open |
| `bangturn.back4` | 52.5 min (7.5 min left) | `alerts.countdown(2)` |
| `bangturn.back8` | 56.25 min (3.75 min left) | `alerts.countdown(3)` |
| `bangturn.end` | 60 min | `finish()`: clears everything, emits `"end"`, no buzz |

Entries have `appid:"bangturn"`, `hidden:true` (not shown in the Alarms
app) and `js:'require("bangturn").fire("<id>")'`. `fire()` removes the
entry that fired and re-arms `sched`. Because the state and entries are in
Storage, a reboot or leaving the app loses nothing: `sched`'s boot code
re-arms the next entry. Other apps' alarms are never touched.

If the watch was off (or flat) when entries were due, `sched` fires the
earliest overdue one about a second after boot, and `fire()` reschedules,
dropping the rest that have passed. So after a reboot:

- a missed turnaround still shows its alarm, late;
- a countdown buzz more than a minute late is skipped (its count of
  minutes left would be wrong);
- once the walk's hour is up, any entry (or `bangturn.boot.js`, if no
  entry is left for today) finishes the walk silently, rather than leaving
  it at `0:00:00`.

### While another alarm is on the screen

`sched`'s alarm screen (`sched.js`, and Multi Timer's own) clears
`Bangle.SCHED` when it opens, so no `sched` entry fires until the user
dismisses it. `backup()`, called by `bangturn.boot.js` on every app load
during a walk and whenever our entries change, sets one timer for the walk's
next event. If `Bangle.SCHED` is set when it runs out, `sched` is working and
fires the event itself (but see the next section). If not:

- the turnaround fires as usual, leaving the alarm screen. `turnaround()`
  stops `sched` while it shows (the other alarm is overdue, so `sched` would
  open it a second later) and reloads it when done: the other alarm then
  comes back, ringing again, until it is dismissed;
- a countdown buzz, or the end of the walk, happens behind the alarm screen.
  `sched.json` is left alone, as re-arming `sched` would ring the other alarm
  again and `sched.js` writes back its own copy of the list when dismissed.
  `buzzed` in the state stops that copy's entry buzzing a second time.

### When the local time changes during a walk

`sched` entries are in local time, the walk's own times aren't. When the phone
sets another time zone (Gadgetbridge calls `E.setTimeZone()`), or summer time
starts or ends:

- local time goes forward: `sched` fires our next entry too early. `fire()`
  sees that it isn't due for more than 15 s, writes the entries again in the
  new local time and does nothing else;
- local time goes back: `sched` would fire late. `backup()`'s timer doesn't
  depend on local time: if `sched` still has the event 2 s after its time,
  `backup()` calls `fire()`, which also writes the rest in the new local time.

`entry()` uses the time zone and summer time of now, not of the entry's own
time, because `sched` counts from the local time now.

## Startup alert hook (UI and alerts)

The turnaround alarm opens the app. The app **must** start like this:

```js
if (bt.takeAlert() == "turn") alerts.turnaround(showMain); // alarm, then the countdown
else showMain();
```

## Alerts module: `require("bangturn.alerts")`

| Function | Called by | Must |
|---|---|---|
| `started()` | app, after `bt.start()` | One short buzz (~100 ms) |
| `turnaround(done)` | app at startup (hook above) | Full-screen "TURN AROUND" (inverted), screen lit, 600 ms on / 200 ms off full-strength buzzes. Stops on a tap, a button press or after 6 s (not on unlock, which the buzz itself can cause), then clears the screen, redraws widgets and calls `done()` once. Returns a function that stops it early. |
| `countdown(n)` | core `fire()` | `n` short buzzes (200 ms on, 300 ms off). Runs inside any app: no drawing, no `load()` |

All alerts buzz at full strength and in Quiet Mode: they call `Bangle.buzz`
directly and never read the `quiet` setting. While the turnaround alarm
shows, it owns the UI (`Bangle.setUI` custom, plus a one-shot `BTN1`
watch); the app sets its own UI again in `done()`.
Buzzing can read as a twist or tap on the accelerometer, which unlocks a
Bangle.js 2 and lights it for a moment (the firmware doesn't know the motor
is running). The user's wake-up settings are left alone and the countdown
just buzzes: it never touches the lock, backlight or display (calling
`Bangle.setLCDPower(0)` on a Bangle.js 2 turns the display off and nothing
but `setLCDPower(1)` turns it back on). The turnaround alarm doesn't stop on an unlock:
only a button press, a tap or the 6 s timeout stop it. Timings are in
`require("bangturn.alerts").T`.

## Speed: `bangturn.boot.js` and `require("bangturn.speed")`

`boot.js` runs on every app load, so it is tiny. When no walk is running it
reads `bangturn.json` and does nothing else (no module is loaded). During a
walk it calls `require("bangturn.speed").resume(state)` (or, if the walk's
hour ran out while the watch was off, `require("bangturn").finish()`), and it passes every
`"bangturn"` event to `require("bangturn.speed").event(type)`. Everything
else is in the speed module, which the app shares, so the app always sees
the live numbers.

For the UI:

| Function | Does |
|---|---|
| `get()` | `{out, back, now, home}`. `out`, `back`: average kph (numbers), or `null` where there's no value yet. `out` freezes at the turnaround; `back` is `null` until then. A half has no value until GPS has tracked it for 10 s. `now`: kph over the last 20 s of fixes, `null` with under 5 s of them or no good fix for 15 s. `home`: km to the origin along the trail, `null` before the first good fix. |
| `fmt(kph)` | `"5.2 kph"`, or `"-- kph"` for `null`. Use this rather than `toFixed(1)`, which doesn't carry in Espruino (`4.96` gives `"4.9"`). |
| `stats()` | `{outKm, outMs, backKm, backMs, tracking}`: the distance and tracked time behind the speeds (for tests and debugging) |
| `source()` | `{from, chip, wait, allow, fixAge}`: where GPS is coming from and whether the watch's chip is on, for Info and the GPS symbol |
| `routes()` | The names of the logged route files, oldest first |
| `trail()` | `{n, m, cd}`: points on the trail home, its length in metres, and the metres between points (for tests and debugging) |

The app's `lines()` turns `v = speed.get()` into the rows: Out and (on the
walk back) Back, each with its average and the time to the origin at that
speed (`v.home / speed`), and a bottom row with the speed needed
(`v.home / status().remaining`), `v.now` and the difference between them.
`drawRows()` draws the first two in columns and `drawGoal()` the bottom row,
with a target and a speedometer symbol, and the speed now and the
difference in the colour that says how they compare.
Calling `get()` every second is fine: it only reads RAM.

How it tracks:

- GPS power is `Bangle.setGPSPower(1, "bangturn")` from the `"start"` event
  (or from boot, if a walk is running) until `"end"` or `"cancel"`. As a
  safety net it also turns GPS off by itself once the walk's time is up: at
  the next GPS event, and in any case 1.5 s after the end by its own timer,
  which also ends the walk if the core's `"end"` wake-up never came (with
  phone GPS or no signal there may be no GPS events at all). Boot doesn't
  turn it on for a walk whose time has passed. The widget and the app also
  end such a walk instead of redrawing a 0 every second.
- With Android Integration's "Overwrite GPS" (the phone's GPS), the module
  wraps `Bangle.moveGPSPower` for the walk: while Bluetooth is connected the
  watch's own chip only comes on after `PHONE_WAIT` (a minute) with no phone
  fix. With the watch GPS setting off it never comes on, and without
  "Overwrite GPS" GPS isn't asked for at all.
- A fix counts if it has a position and is accurate enough: an HDOP of 5 or
  better (about 25 m) from the watch's own GPS, 25 m or better from the phone
  (`externalSource`), whose `hdop` is not an HDOP: Gadgetbridge puts
  Android's accuracy in metres there. A fix that
  implies more than 15 kph since the last good one is a jump and is ignored;
  after 5 jumps in a row tracking restarts from the new position, leaving
  out the gap.
- A fix with a wrong date is ignored in the same way: one dated before the
  last good fix, or gaining more than 10 s on the watch's clock (`co` in the
  state is how far ahead the GPS clock is). Five in a row mean the GPS clock
  was put right, and tracking restarts by it. Fixes that arrive late don't
  count as wrong, since they only look behind.
- A restart with under a minute tracked means GPS began at the wrong place, so
  what came before is dropped (distances, trail and route) and the walk's
  origin is the new position. A lone first fix is dropped as soon as the next
  one is a jump of more than 50 m. Later in the walk a restart keeps the
  origin.
- Distance is added in straight steps of at least 10 m, so jitter adds next
  to nothing. Time is the time between good fixes by the GPS clock
  (`fix.time`), so neither the wait for the first fix nor `-1 min` changes
  the average. A gap with no fixes is bridged in a straight line.
- The speed now is the distance counted (the same 10 m steps, plus the step
  in progress) between samples of the good fixes of the last 20 s (one every
  2 s at most), kept in a short list in RAM. It starts again after an app change.
- The trail home is a line of points about 10 m apart, from the origin (the
  first good fix, unless it proves wrong) to where you are, kept as whole metres east and north of
  the origin in an `Int16Array` (room for 64 points to start with, doubling
  to 512; a longer trail is thinned to every other point, and points are
  then twice as far apart). A gap in the fixes is filled with points in a
  straight line. Every 5 m moved, the trail is looked through for the
  earliest point within 25 m that is at least 12 m shorter to go straight
  to than to follow the trail to: the trail is cut back to it. (The search
  checks every 4th point and only looks closely around the near ones:
  Espruino re-reads a loop's text on every pass, so the inner loop is kept
  tiny.) That one rule drops loops and detours on
  the way out, shortens the trail as it is retraced, and forgets a detour on
  the way back when it rejoins the trail. 12 m is more than any right-angle
  corner saves within 25 m, so corners stay. `get().home` is the trail's
  length plus the straight bit from its last point to the last good fix
  (or, just after turning back, the length to the nearest place on the
  trail's last stretch). The trail has its own file, `bangturn.trail`,
  written on `"kill"` and at most every 5 minutes (it is bigger than the
  rest of the state). After a crash the trail carries on in a straight line
  from where it was last saved.
- Which half a fix belongs to follows the core's clock: `back` once
  `Date.now()` is half the walk's length past the effective start. `-1 min` can move that,
  and the `"offset"` event tells the module.
- The state lives in RAM. It is saved to `bangturn.gps.json` on the `"kill"`
  event (every app change) and at most once a minute, and read back by
  `resume()`. A crash or hard reboot carries on from the last save. The file
  is tagged with the walk's `start` and erased on `"end"`. On `"cancel"` it
  and the trail are kept, so `"restore"` carries on from them (`begin()`
  matches the start); a new walk starts afresh over them. A logged route
  gets its `# end` line on cancel, and a restored walk's points follow it.

## Widget: `bangturn.wid.js`

`WIDGETS.bangturn`, width 0 when idle. Reads `require("bangturn").status()`
and redraws on `"bangturn"` events and once a minute. Use the core module
rather than reading files directly where you can, but keep the widget light
since it loads in every app. The BangTurn app calls `WIDGETS.bangturn.hide()`
after loading widgets: width 0 and no timer for the rest of that app, since
the app shows the countdown itself.

## Tests

`npm test` runs every `tests/*.test.js` in a headless Bangle.js 2 emulator
(set up with `tests/setup-emulator.sh`, see [tests/README.md](../tests/README.md)).
Each test gets a fresh emulator with the app installed and boot code run.
Add your own `tests/<area>.test.js` rather than editing `core.test.js`.
`tests/walk.test.js` runs whole walks through every part together (start,
alarm, buzzes, end, -1 min, cancel, reboots), and `tests/install.test.js`
checks `metadata.json` and the Web IDE installer.

`tools/install.js` turns `metadata.json` into the code that writes the files
to Storage (plus the `bangturn.info` launcher entry the App Loader would
write). The harness installs the app with it, and `npm run bundle` saves it
as `dist/bangturn-install.js` for the Web IDE.
Keep all source ASCII (the harness rejects anything else), so write `-1 min`
with a plain hyphen.
