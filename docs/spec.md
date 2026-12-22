# BangTurn: turnaround timer for Bangle.js 2

**Status:** kept up to date with the app (reviewed 2026-12-22)

## Purpose

Tell you when to turn around on an out-and-back walk. Start it when you set off on a one-hour walk. At the halfway point, 30 minutes in, the watch vibrates so you know to turn around.

## Core flow

1. Open BangTurn from the launcher. The screen shows the time of day, `60:00` under it and a **Start** prompt.
2. Tap the screen. The one-hour countdown begins and the watch confirms with one short buzz.
3. You can leave the app and go back to the clock. The timer keeps running in the background.
4. When the countdown reaches 30 minutes left, the watch vibrates with a distinct pattern and shows **TURN AROUND**.
5. The alarm stops on a button press or a tap on the screen, or after 6 seconds, whichever comes first. The watch unlocking doesn't stop it (see Alerts).
6. The countdown carries on for the walk back, with short countdown buzzes at half, a quarter and an eighth of the way back left (15, 7.5 and 3.75 minutes on an hour walk). At zero the walk ends silently (no buzz): GPS turns off and the app returns to the idle screen. If the app is open then, it goes back to the watch's clock 4 minutes later (locked or not), unless you pressed the button or started another walk in the meantime. Cancelling a walk, or opening the app after the walk has ended, doesn't do this.

## Duration

- **1 hour** by default, turnaround at half the walk (30 minutes).
- Adjustable: the button on the idle screen opens a menu with **Length**, or Settings > Apps > BangTurn > Length. Two scroll wheels side by side, hours (0 to 9) and minutes (0 to 59), like a phone's duration picker: drag a wheel up or down, or tap the number above or below the middle band. The total shows underneath in minutes ("90 min"). The button or the back arrow saves it. A drag that goes more sideways than up or down is a swipe and leaves the wheels as they were. Shortest walk 1 minute, longest 9 h 59.
- The countdown still shows minutes only: 1 h 30 starts at `90:00`, and the widget shows `89` etc.
- A new length applies to the next walk. A walk already running keeps the length it started with.
- Countdown buzzes scale with the length, so every walk gets all three after its turnaround (a 20 minute walk: 5, 2.5 and 1.25 minutes left).

## UI (176×176 touchscreen, single button)

| State | Screen | Button | Touch |
|---|---|---|---|
| Idle | Time of day (HH:MM:SS) at the top, the walk length (`60:00`), "Tap to start" (the length is in the button menu), and "Button: restore" while a cancelled walk can be brought back | Opens a menu: **Restore walk** (only while a cancelled walk can be brought back, see Cancel), **Length** (the picker), **Info** (as in the walk menu; Phone GPS reads "no walk" since nothing asks for GPS without one), **Units** (as in the walk menu), **GPS log** (on/off, off by default; see GPS log) and **Use watch GPS** (yes/no, yes by default; see Speed). The button never starts a walk on its own; in the menu it goes back to the idle screen, as does 10 s with no input | Tap: start. Swipe right: back to the clock. No left swipe (another app on the watch uses swipes) |
| Running | At the top two lines with the times one above the other at the right: the time of day (HH:MM:SS, the seconds in grey while locked), then "Start" and the walk's start time (HH:MM:SS, moved earlier by any −1 min taps, always with seconds since it never changes); big countdown of the whole walk in minutes and seconds (`48:00`, no hours), with the seconds in grey while the watch is locked (frozen at the last once-a-minute redraw; the minutes don't move); average speed row(s) in kph (see Speed), with a Back row once you've turned around (each row marked with an arrow: → Out, ← Back), each with the time to the origin at that speed; a bottom row with the speed needed, the speed now and the difference between them (see Way home); a GPS symbol at the left of the time of day's line, which doesn't move the time (a phone while the speeds come from the phone's GPS, a red crosshair while the watch's own GPS chip is on, blank before any GPS). No progress bar: its space went to the bigger times at the top | Short press: opens a menu with **Resume**, **−1 min**, … and **Cancel** (last). Long press: Bangle default (back to clock, walk keeps running) | Swipe right: back to the clock (walk keeps running) |
| Menu | List: Resume, −1 min (shows current offset, e.g. "−1 min (−3)"), Info, Units ("Units: kph"; a tap switches between kph and mph, saved for later walks too), Use watch GPS (yes/no, as in the idle menu), Cancel (last, below the settings, so it's off the first screen). Info opens a list: **GPS via** (phone, watch or none yet: where the last GPS fix came from), **Watch GPS** (ON/off: whether the watch's own GPS chip is powered), **Phone GPS** (working, waiting, setting off, no Bluetooth or no fixes: the first missing link for the phone's GPS; waiting means the phone's fixes have stopped and the watch's own GPS is held off for up to a minute while Bluetooth is connected), **GPS apps** (the apps that have asked for GPS power, from the firmware's `Bangle._PWR.GPS` list), **Last fix** (how long ago GPS last gave a position), **Battery** (%) and **GPS log** (on or off, and how many walks' routes are kept, as "on, 3 walks"); tap a row to refresh, back returns to the menu | Selects | Tap an item. Resume (or no input for 10 s) goes back to the countdown. −1 min moves the start time 1 minute earlier per tap and stays in the menu. Cancel asks "Cancel walk?" with **No** (first; also back, the button, a swipe right or 10 s with no input) and **Yes, cancel**, which clears all BangTurn `sched` timers and goes back to the watch's clock (Chris, 2026-12-17). Swipe right: back one level, like the back arrow (Info to its menu, a menu to its screen, the length picker keeps the length). Only in menus and the picker |
| Alert | "TURN AROUND", full-screen high contrast | Stops alarm | Tap: stops alarm |

- High contrast, large digits: readable in sunlight on the memory LCD.
- A small widget, to the left of the battery, shows the remaining minutes (rounded down, the same minutes as the countdown's `m:ss`) on the clock and other apps while a timer is running. It is hidden inside BangTurn itself, which shows the countdown. With the watch unlocked, a tap on the number opens BangTurn: on a clock the target reaches a little below the widget bar, in other apps it stays inside the bar.

## Speed

- Average speed in **kph** (or **mph**, chosen with Units in the button menu or Settings > Apps > BangTurn; kph by default), one decimal place, measured with **GPS**.
- On the way out: one row, `→ 5.2 kph`, the average since the start. The rows are marked with arrows, not words: → (pointing right) for Out, ← (pointing left) for Back.
- At the turnaround that value freezes, and a second row appears: `← 4.9 kph`, the average since the turnaround, updated as you walk.
- Average = distance covered / time elapsed in that half. Distance is the sum of GPS fix-to-fix distances, ignoring fixes with poor accuracy (an HDOP over 5 from the watch's own GPS, worse than 25 m from the phone), jumps that imply more than ~15 kph, and fixes with a wrong date.
- Before the first fix the row shows `-- kph`. If you use −1 min, the speed still uses only the time GPS has been running, since there's no distance for the minutes before you pressed start.
- GPS turns on when the walk starts and off when it ends or is cancelled.
- With the phone supplying GPS (Android Integration's Overwrite GPS) and Bluetooth connected, the watch's own GPS chip only comes on after a minute with no phone fix, and goes off at the phone's next one. Android Integration alone switches after about a second's delay, so the chip flaps on and off. If Bluetooth drops, the chip comes on at once.
- **Use watch GPS** (idle and walk button menus, Settings > Apps > BangTurn; yes by default, saved in `bangturn.settings.json` as `wgps: false` when no): with no, the watch's own GPS chip is never powered by BangTurn. With Overwrite GPS on, the walk asks the phone for GPS and turns the chip off at once (Android Integration powers it until the phone's first fix), and keeps it off when the phone's fixes stop or Bluetooth drops. With Overwrite GPS off, the walk asks for no GPS at all, so there are no speeds (`--`). Changing it during a walk applies at once, keeping the distances and the trail; set back to yes, the chip comes on at once unless the phone sent a fix in the last 2 min and Bluetooth is connected (then the usual minute's wait). Info's Watch GPS row reads "not used" while it is no and the chip is off.

## Way home

The origin is where the walk started (the first good GPS fix). If GPS turns out to have begun at the wrong place (the fixes jump elsewhere and stay there within the first minute of tracking), the origin is where they jumped to. The watch keeps the **trail** back to it: the path you have walked, by its shortest way.

- Loops and there-and-back detours on the way out are cut out: when you come back within about 25 m of an earlier part of the trail, the trail is cut back to there.
- On the way back you follow the trail, and it shortens as you go, whenever you actually turn around (early, late or on the alarm).
- If you leave the trail on the way back (a detour to use up time), the detour is added: the way home is back the way you came. When you rejoin the trail anywhere, the detour is forgotten and the way home is the trail from there.
- The **distance home** is the length of the trail. Right-angle corners are kept; a hairpin whose two legs are within 25 m is treated as a detour and cut.

On the walk screen:

- Next to each average speed, the **time to the origin** at that speed: distance home / speed, as `m:ss` (the seconds in grey while locked, like the countdown). `→ 5.2 kph 28:45` means retracing the trail at your Out average takes 28:45. Compare it with the countdown: less than the countdown means you'd be early.
- A bottom row of three numbers with symbols instead of words and the units once at the end (`kph`, or `mph` with the Units setting, which converts all three), `(target) 5.2  (speedometer) 4.9  -0.3 kph`:
  - After the **target** symbol, the speed needed: distance home / time left on the countdown, the speed that brings you to the origin as the countdown reaches 0. On the way out that is for turning around right now, so it starts low and climbs to about your Out speed by the turnaround.
  - After the **speedometer** symbol, your speed now: over the last 20 s.
  - Then the **difference**, now less needed, from the two numbers as shown: `-0.3` is 0.3 kph too slow, `+0.4` is faster than needed, `0.0` has no sign. It always has room for a sign, so nothing moves as it passes zero.
- The speed now and the difference are **green** on the speed needed. They shade towards **red** as you fall behind (fully red at 20% or more under the speed needed, about 4.2 against 5.2) and towards the normal text colour (black on the light theme) as you get ahead (fully at 20% or more over, about 6.2). Being a share of the speed needed, the band widens as the speed needed rises; it is never under 0.1 kph. The screen has 8 colours, so the shades in between are dithered. The speed needed, the symbols and the units stay the normal colour.
- `--` where there's nothing to show: no GPS yet, no Back speed yet, a speed of 0 (you'd never arrive), no good fix in the last 15 s for the speed now, or no difference without both speeds. A needed speed of 100 kph or more shows `99+`.

## GPS log

- A setting, **GPS log** (idle button menu and Settings > Apps > BangTurn), off by default. When on, each walk keeps its route; it applies from the next walk (a walk that is logging carries on to its end). It changes nothing on screen. (Up to 1.06 it recorded every raw GPS fix of the last walk to `bangturn.log`; that file is erased by the next logged walk.)
- The route: where the walk went, a point every 15 m along the good fixes (the ones the speeds count, so GPS jumps and poor fixes are left out). One file per walk, `bangturn.r<start>` (a StorageFile), one CSV line a point, `now,lat,lon` (the watch's clock in ms, 5 decimals). The first line is `# bangturn route 1 start=<ms> dur=<ms>`, and `# end=<ms>` follows the last point (the last good fix) when the walk ends or is cancelled, also when the watch was off at the end.
- A file stays until whoever reads it erases it. A new walk erases the oldest beyond 10, and starts no route with less than 64 KB of storage free (deleted files count as free, as the firmware reclaims their space when it needs it; not below 10% battery, when it doesn't). About 1 KB per 500 m.
- For other apps: a route without `# end` belongs to the walk that's running (bangturn.json's `start`); one with it, or whose walk isn't running, is finished. BangTurn's "end" and "cancel" events (`Bangle.on("bangturn", ...)`) come once the end is written. blink reads finished routes, sends them to its phone app for its share pages, and erases each once the phone has it.
- Info shows whether it's on and how many walks are kept. The App Loader's download button for BangTurn (`interface.html`) lists the walks and saves each as a GPX file.

## Alerts

- Start confirmation: one short buzz (~100 ms).
- Home-stretch countdown (walk back only), short buzzes (~200 ms on, 300 ms off) so you can count them without looking:
  - Half the way back left (15 min on an hour walk): 1 buzz
  - A quarter left (7.5 min): 2 buzzes
  - An eighth left (3.75 min): 3 buzzes
  - These scale with the walk length (Chris, 2026-11-20), so every walk gets all three.
- Walk done (countdown hits zero): **no buzz**.
- Countdown buzzes also play in Quiet Mode.
- Turnaround alarm: distinct and prominent. A continuous pattern of long full-strength buzzes (e.g. 600 ms on, 200 ms off), unlike any notification buzz, with the screen lit.
- It stops on a button press or a tap on the screen, or after **6 seconds**, whichever comes first. No repeats. (Not on unlock: on the real watch the buzz itself reads as a twist or tap and unlocks it. Twist and tap wake-ups stay on, as Chris wants them.)
- Countdown buzzes just buzz. A buzz may light and unlock the watch for a moment (the vibration reads as a twist or tap); it locks again on its normal timeout (Chris, 2026-11-25: no workarounds).
- **Buzzes in Quiet Mode**, since this alarm is the whole point of the app.

## Background behaviour

- Use the built-in **`sched`** library (the same one the Alarm and Timer apps use) rather than an in-app `setTimeout`. That way the timer survives leaving the app, opening other apps, or the watch going back to the clock.
- On start, BangTurn writes five timer entries to `sched` (turnaround at 30 min; countdown buzzes at 45, 52.5 and 56.25 min, scaled to the walk length; silent walk end at 60 min, which turns GPS off), each with `js` pointing back to BangTurn, so the alert opens BangTurn wherever you are. The start time is saved in `bangturn.json` so the countdown can be redrawn after leaving and reopening the app.
- Requires the **Scheduler** (`sched`) app as a dependency in `metadata.json`.
- If the watch reboots mid-walk, `sched` restores the timer.
- Another alarm or timer left on the screen doesn't hold up BangTurn's: TURN AROUND shows over it for its 6 s, then the other alarm comes back until it is dismissed. Countdown buzzes come through behind it.
- If the watch's local time changes during a walk (the phone sets another time zone, or summer time starts or ends), every alert still comes at its time into the walk.

## Battery

- GPS is the main drain: on for the hour of the walk, roughly 10 to 20% of the battery per hour. With the phone supplying GPS (see Speed) the watch's chip is mostly off and the fixes come over Bluetooth, which costs much less. No HRM use.
- GPS runs from a small boot/background handler so speed keeps being tracked when you leave the app.
- Redraw the countdown once a second only while the screen is unlocked. When locked, redraw once a minute. Seconds would freeze then, so while locked the countdown's `:ss` and the time of day's seconds are drawn in grey (dithered), frozen at the last redraw (the lock, then `:59` on the countdown and `:00` on the time each minute).
- No polling loop: the walk's events are `sched` wake-ups (with a backup timer for when another alarm's screen has `sched` stopped).

## Out of scope

- Turnaround by distance
- A warning buzz before the turnaround (the countdown buzzes are on the walk back only)

## Implementation notes

- Espruino JavaScript, standard BangleApps layout. The files and how they fit together are in [ARCHITECTURE.md](ARCHITECTURE.md).
- Tested in a headless emulator (`npm test`), then on the watch.
- Listed in the official Bangle.js App Loader; development builds install from this repository's own loader (see [DEVELOPMENT.md](DEVELOPMENT.md)).

## Decisions

- 1-hour walk by default, adjustable with hours/minutes scroll wheels (Chris, 2026-11-20); turnaround at half; countdown shows the whole walk in minutes (no hours).
- Prominent turnaround alarm; buzzes in Quiet Mode; stops on a button press, a tap or after 6 s.
- No warning buzz before the turnaround.
- Home-stretch countdown buzzes at 1/2, 1/4 and 1/8 of the way back left (1/2/3 buzzes).
- **−1 min** in the menu moves the walk's start time one minute earlier per tap (for when you forgot to press start straight away). The countdown drops by a minute and all `sched` timers are rescheduled. Any buzz whose time has already passed is skipped: if this moves the turnaround into the past, no alarm fires and the screen switches to the way back (Back speed row); if it moves the end into the past, the walk finishes.
- Cancel via short button press, then Cancel at the bottom of the menu, then Yes, cancel (back to the clock). If the watch is locked, the first press may only wake the screen; a second press opens the menu.
- A cancelled walk can be brought back (Chris, 2026-12-14, after a walk got cancelled by accident): the app's start screen says "Button: restore" and the idle menu starts with **Restore walk** until the cancelled walk's own end time. Restore puts it back as if it had never stopped: same start time, length and −1 min taps, the buzzes still to come, the speeds and the trail home carrying on (the time and distance while it was cancelled count too, from the next fix). A turnaround that passed meanwhile gives no late alarm. Starting a new walk drops the cancelled one.
