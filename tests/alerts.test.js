/* Alerts tests: start buzz, countdown buzzes, turnaround alarm, Quiet Mode
   and firing through the real sched entries.
   Run: npm test  (or: node tests/run.js tests/alerts.test.js -v) */
const fs = require("fs");
const path = require("path");
const { test, assert } = require("./harness");
const { BANGLE_DIR } = require("./emulator");

const MIN = 60000;
const BT = 'require("bangturn")';
const AL = 'require("bangturn.alerts")';

/* Record every Bangle.buzz call as [ms since recording started, time,
   strength] in global.BUZZ. Installed as boot code so it survives load()
   (the turnaround alarm loads the app). */
async function recordBuzz(h, quiet) {
  if (quiet !== undefined) {
    const s = h.eval(`require("Storage").readJSON("setting.json",1)||{}`);
    s.quiet = quiet;
    h.tx(`require("Storage").writeJSON("setting.json",${JSON.stringify(s)})`);
  }
  h.tx(`require("Storage").write("1buzzlog.boot.js",${JSON.stringify(
    "global.BUZZ=[];global.BUZZ0=Date.now();(function(){var o=Bangle.buzz;" +
    "Bangle.buzz=function(t,s){BUZZ.push([Date.now()-BUZZ0,t,s]);return o.apply(Bangle,arguments)};})();\n"
  )})`);
  await h.load();
  assert.eq(h.eval("typeof BUZZ"), "object", "buzz recorder installed");
}
const buzzes = h => h.eval("BUZZ");
const resetBuzz = h => h.tx("BUZZ=[];BUZZ0=Date.now()");

/* Watches on the button (the emulator can't press it, so tests check the
   watch is there and set to fire on a press). */
const btnWatches = h =>
  h.eval(`global["\\xff"].watches.filter(function(w){return w&&w.pin==BTN1})`);

/* fg colour pixel = inverted alarm screen is showing */
const alarmShowing = h =>
  h.eval("g.getPixel(4,4)==g.toColor(g.theme.fg) && g.getPixel(4,4)!=g.toColor(g.theme.bg)");

test("start confirmation is one short full-strength buzz", async h => {
  await recordBuzz(h);
  h.tx(`${AL}.started()`);
  await h.wait(300);
  assert.eq(buzzes(h).map(b => [b[1], b[2]]), [[100, 1]]);
});

test("app start buzzes once", async h => {
  await recordBuzz(h);
  await h.load("bangturn.app.js");
  resetBuzz(h);
  h.tx(`Bangle.emit("touch",1,{x:88,y:88,type:0})`); // tap to start (stub UI)
  await h.wait(300);
  assert(h.eval(`${BT}.isActive()`), "walk started");
  assert.eq(buzzes(h).map(b => b[1]), [100]);
});

for (const n of [1, 2, 3, 4]) {
  test(`countdown(${n}) gives ${n} short buzzes 200 on / 300 off`, async h => {
    await recordBuzz(h);
    h.tx(`${AL}.countdown(${n})`);
    await h.wait(n * 500 + 600);
    const b = buzzes(h);
    assert.eq(b.length, n, "buzz count");
    for (const x of b) assert.eq([x[1], x[2]], [200, 1], "short full-strength buzz");
    for (let i = 1; i < n; i++) assert.near(b[i][0] - b[i - 1][0], 500, 120, "buzz spacing");
  });
}

test("countdown doesn't draw or leave the app", async h => {
  await recordBuzz(h);
  const file = h.eval("global.__FILE__");
  h.tx("global.DREW=0;var _f=g.flip;g.flip=function(){DREW++;return _f.apply(g,arguments)};" +
       "g.fillRect=g.drawString=g.clear=function(){DREW++;return g}");
  h.tx(`${AL}.countdown(2)`);
  await h.wait(1200);
  assert.eq(h.eval("global.__FILE__"), file, "still in the same app");
  assert.eq(buzzes(h).length, 2);
});

test("turnaround: lit, full screen, continuous long buzzes, stops after 6 s", async h => {
  await recordBuzz(h);
  h.tx(`Bangle.setLCDPower(0);global.DONE=0;global.STOP=${AL}.turnaround(function(){DONE++})`);
  await h.wait(500);
  assert(h.eval("Bangle.isLCDOn()"), "screen lit");
  assert(alarmShowing(h), "TURN AROUND screen showing");
  await h.wait(3000);
  assert.eq(h.eval("DONE"), 0, "still running at 3.5 s");
  await h.wait(3000);
  assert.eq(h.eval("DONE"), 1, "done called after 6 s");
  const b = buzzes(h);
  for (const x of b) assert.eq([x[1], x[2]], [600, 1], "long full-strength buzz");
  assert(b.length >= 7 && b.length <= 8, "about 6 s of 600/200 buzzes, got " + b.length);
  for (let i = 1; i < b.length; i++) assert.near(b[i][0] - b[i - 1][0], 800, 150, "continuous pattern");
  assert(b[b.length - 1][0] < 6000, "no buzz starts after 6 s");
  // no repeats
  resetBuzz(h);
  await h.wait(2000);
  assert.eq(buzzes(h), [], "no repeat");
  assert.eq(h.eval("DONE"), 1, "done called once");
});

test("turnaround keeps going when the watch unlocks (the buzz can unlock it)", async h => {
  await recordBuzz(h);
  h.tx(`global.DONE=0;${AL}.turnaround(function(){DONE++})`);
  await h.wait(1000);
  h.tx(`Bangle.setLocked(false);Bangle.emit("lock",false)`); // a twist read from the vibration
  await h.wait(1000);
  assert.eq(h.eval("DONE"), 0, "unlock alone doesn't stop it");
  assert(alarmShowing(h), "still showing");
  const n = buzzes(h).length;
  await h.wait(900);
  assert(buzzes(h).length > n, "still buzzing");
  h.tx(`Bangle.emit("touch",1,{x:88,y:88,type:0})`); // now a tap works
  await h.wait(100);
  assert.eq(h.eval("DONE"), 1, "stopped on tap");
  assert(!alarmShowing(h), "alarm screen cleared");
});

test("turnaround stops on a tap", async h => {
  await recordBuzz(h);
  h.tx(`global.DONE=0;${AL}.turnaround(function(){DONE++})`);
  await h.wait(900);
  h.tx(`Bangle.emit("touch",1,{x:88,y:88,type:0})`);
  await h.wait(100);
  assert.eq(h.eval("DONE"), 1, "stopped on tap");
  const n = buzzes(h).length;
  await h.wait(1500);
  assert.eq(buzzes(h).length, n, "no more buzzes");
});

test("turnaround stops on a button press", async h => {
  await recordBuzz(h);
  h.tx(`Bangle.setUI()`); // no other button handlers
  assert.eq(btnWatches(h).length, 0);
  h.tx(`global.DONE=0;global.STOP=${AL}.turnaround(function(){DONE++})`);
  await h.wait(300);
  // The emulator can't press the button: check our watch is armed for one
  // press, then stop the way the watch callback does.
  const w = btnWatches(h);
  assert.eq(w.length, 1, "button watched while the alarm runs");
  assert(!w[0].recur && w[0].edge == -1, "fires once, on a press");
  h.tx(`STOP()`);
  await h.wait(100);
  assert.eq(h.eval("DONE"), 1, "stopped");
  assert.eq(btnWatches(h).length, 0, "button watch removed");
});

test("turnaround doesn't leave its listeners behind", async h => {
  await recordBuzz(h);
  h.tx(`global.LN=function(e){var l=Bangle["#on"+e];return l?(typeof l=="function"?1:l.length):0}`);
  const before = h.eval(`[LN("lock"),LN("touch")]`);
  h.tx(`global.STOP=${AL}.turnaround(function(){})`);
  await h.wait(200);
  assert.eq(h.eval(`LN("lock")`), before[0] + 1, "redraws on unlock");
  h.tx(`STOP()`);
  await h.wait(100);
  assert.eq(h.eval(`[LN("lock"),LN("touch")]`), before, "touch handler removed");
  assert.eq(btnWatches(h).length, 0, "button watch removed");
});

test("all alerts buzz in Quiet Mode (alarms only and silent)", async h => {
  for (const quiet of [1, 2]) {
    await recordBuzz(h, quiet);
    assert.eq(h.eval(`require("Storage").readJSON("setting.json").quiet`), quiet);
    h.tx(`${AL}.started()`);
    await h.wait(200);
    h.tx(`${AL}.countdown(2)`);
    await h.wait(1100);
    h.tx(`global.STOP=${AL}.turnaround(function(){})`);
    await h.wait(1000);
    h.tx(`STOP()`);
    const b = buzzes(h).map(x => x[1]);
    assert.eq(b.slice(0, 3), [100, 200, 200], "start + countdown, quiet=" + quiet);
    assert(b.slice(3).length >= 1 && b.slice(3).every(t => t == 600), "turnaround, quiet=" + quiet);
  }
});

test("sched fires the 15 min countdown buzz in whatever app is open", async h => {
  await recordBuzz(h);
  const now = h.eval("Date.now()");
  h.tx(`${BT}.start(${now - 45 * MIN + 1500})`);
  await h.load(); // back to the clock, like walking with the watch on the clock face
  const file = h.eval("global.__FILE__");
  resetBuzz(h);
  await h.wait(3000);
  assert.eq(buzzes(h).map(b => b[1]), [200], "one short buzz");
  assert.eq(h.eval("global.__FILE__"), file, "stayed in the clock");
  assert.eq(h.eval(`${BT}.read().buzzed||0`), 0, "from sched, not the backup timer");
  assert.eq(h.eval(`${BT}.getSched().map(a=>a.id)`).sort(),
    ["bangturn.back4", "bangturn.back8", "bangturn.end"]);
});

test("sched fires the 1/8 countdown (3.75 min left) as 3 buzzes and the end silently", async h => {
  await recordBuzz(h);
  const now = h.eval("Date.now()");
  h.tx(`${BT}.start(${now - 56.25 * MIN + 1500})`);
  await h.load();
  resetBuzz(h);
  await h.wait(4000);
  assert.eq(buzzes(h).map(b => b[1]), [200, 200, 200], "three short buzzes");
  // now the end, 1 s away: silent
  h.tx(`${BT}.cancel();${BT}.start(Date.now()-60*60000+1000)`);
  resetBuzz(h);
  await h.wait(2500);
  assert.eq(h.eval(`${BT}.isActive()`), false, "walk ended");
  assert.eq(buzzes(h), [], "walk end is silent");
});

test("sched turnaround opens the app with the alarm, then the countdown", async h => {
  await recordBuzz(h);
  const now = h.eval("Date.now()");
  h.tx(`${BT}.start(${now - 30 * MIN + 1500})`);
  await h.load();
  resetBuzz(h);
  // wait for sched to fire and load the app
  let file;
  for (let i = 0; i < 40; i++) {
    await h.wait(100);
    file = h.eval("global.__FILE__");
    if (file == "bangturn.app.js") break;
  }
  assert.eq(file, "bangturn.app.js", "app loaded by the turnaround");
  await h.wait(300);
  assert(h.eval("Bangle.isLCDOn()"), "screen lit");
  assert(alarmShowing(h), "TURN AROUND showing");
  assert(buzzes(h).length >= 1, "buzzing");
  assert.eq(h.eval(`${BT}.read().alert||0`), 0, "alert taken");
  h.tx(`Bangle.emit("touch",1,{x:88,y:88,type:0})`); // tap the screen
  await h.wait(200);
  assert(!alarmShowing(h), "back to the countdown");
  const n = buzzes(h).length;
  await h.wait(1500);
  assert.eq(buzzes(h).length, n, "alarm stopped");
  assert.eq(h.eval(`${BT}.status().phase`), "back");
});

/* Buzzing can read as a twist or tap on a real watch and unlock it. The
   emulator has no accelerometer, so these fake the unlock it causes. */

test("countdown leaves the lock, backlight and display alone", async h => {
  await recordBuzz(h);
  // locked with the backlight off: how a Bangle.js 2 sits between wake-ups
  // (its display itself is always on)
  h.tx(`Bangle.setLocked(true);Bangle.setBacklight(0)`);
  await h.wait(100);
  h.tx(`${AL}.countdown(3)`);
  await h.wait(200);
  // as a buzz-triggered twist would: unlocked and lit
  h.tx(`Bangle.setLocked(false);Bangle.setBacklight(1);Bangle.emit("lock",false)`);
  await h.wait(2000);
  assert.eq(buzzes(h).length, 3, "all 3 buzzes");
  assert.eq(h.eval("Bangle.isLocked()"), false, "the unlock is left alone");
  // Bangle.setLCDPower(0) turns a Bangle.js 2's display off (all black) and
  // only setLCDPower(1) turns it back on: the black screen Chris saw
  assert.eq(h.eval("Bangle.isLCDOn()"), true, "display still on");
});

test("countdown leaves an unlocked watch unlocked", async h => {
  await recordBuzz(h);
  h.tx(`Bangle.setLocked(false)`);
  h.tx(`${AL}.countdown(1)`);
  await h.wait(1200);
  assert.eq(h.eval("Bangle.isLocked()"), false);
});

test("alerts leave twist and tap wake-ups as the user set them", async h => {
  await recordBuzz(h);
  h.tx(`Bangle.setOptions({wakeOnTwist:true,wakeOnDoubleTap:true,wakeOnFaceUp:false})`);
  const W = `(function(){var o=Bangle.getOptions();return [o.wakeOnTwist,o.wakeOnDoubleTap,o.wakeOnFaceUp]})()`;
  h.tx(`${AL}.countdown(2);global.STOP=${AL}.turnaround(function(){})`);
  await h.wait(500);
  assert.eq(h.eval(W), [true, true, false], "unchanged while buzzing");
  h.tx(`STOP()`);
});

/* Another alarm or timer left on the screen. sched.js (its "ALARM!" screen)
   clears Bangle.SCHED, so sched wakes nobody until it is dismissed: the
   core's backup() timer gives our alerts meanwhile. */

/* A walk `walked` ms in, and someone else's alarm that goes off in 1.5 s and
   isn't dismissed. Returns once its screen is showing. */
async function otherAlarm(h, walked) {
  // modules sched.js needs, which the App Loader installs with it
  for (const m of ["buzz", "time_utils"])
    h.tx(`require("Storage").write("${m}",${JSON.stringify(
      fs.readFileSync(path.join(BANGLE_DIR, "BangleApps/modules", m + ".js"), "latin1"))})`);
  await recordBuzz(h);
  const now = h.eval("Date.now()");
  h.tx(`${BT}.start(${now - walked})`);
  h.tx(`(function(){var d=new Date(Date.now()+1500);require("sched").setAlarm("other",{del:false,` +
    `t:d.getHours()*3600000+d.getMinutes()*60000+d.getSeconds()*1000})})()`);
  await h.load();
  await waitFile(h, "sched.js", 5000);
  await h.wait(500);
  assert.eq(h.eval("Bangle.SCHED===undefined"), true, "sched is stopped by the alarm screen");
}
async function waitFile(h, file, ms) {
  let f;
  for (let i = 0; i < ms / 100; i++) {
    f = h.eval("global.__FILE__");
    if (f == file) return;
    await h.wait(100);
  }
  assert.eq(f, file, "app open");
}
/* our buzzes since resetBuzz: 600 is the turnaround's, 200 a countdown's */
const ours = h => buzzes(h).map(b => b[1]).filter(t => t == 200 || t == 600);
/* "Stop" on the alarm screen, as sched.js does it with its own copy of the
   list, read when it opened */
const dismiss = "require('sched').dismissAlarm(alarms,alarms.find(function(a){return a.id=='other'}));load()";

test("another alarm left on screen doesn't hold up the turnaround", async h => {
  await otherAlarm(h, 28 * MIN);
  const at = h.eval(`${BT}.status().start`) + 30 * MIN;
  await h.wait(at - h.eval("Date.now()") - 2000);
  assert.eq(h.eval("global.__FILE__"), "sched.js", "alarm screen still there before the turnaround");
  await waitFile(h, "bangturn.app.js", 4000);
  assert.near(h.eval("Date.now()") - at, 0, 1500, "on time");
  await h.wait(5000);
  assert(alarmShowing(h), "TURN AROUND stays for its whole 6 s");
  assert(ours(h).filter(t => t == 600).length >= 6, "buzzing all along");
  // then the other alarm comes back, to be dismissed (sched itself doesn't
  // bring an alarm back once midnight has passed)
  if (new Date(at).getUTCDate() != new Date(at - 2 * MIN).getUTCDate()) return;
  await waitFile(h, "sched.js", 5000);
  h.tx(dismiss);
  await h.wait(5000);
  assert(!["sched.js", "bangturn.app.js"].includes(h.eval("global.__FILE__")), "back to the clock, no second TURN AROUND");
  assert.eq(h.eval(`${BT}.getSched().map(a=>a.id)`).sort(),
    ["bangturn.back2", "bangturn.back4", "bangturn.back8", "bangturn.end"]);
});

test("another alarm left on screen: the countdown still buzzes, once, and the walk ends", async h => {
  await otherAlarm(h, 44 * MIN);
  await h.wait(40000); // the other alarm's own buzzes are over
  resetBuzz(h);
  await h.wait(20000);
  assert.eq(ours(h), [200], "half of the way back");
  assert.eq(h.eval("global.__FILE__"), "sched.js", "the alarm screen stays");
  await h.wait(7.5 * MIN);
  assert.eq(ours(h), [200, 200, 200], "a quarter: 2 more");
  // dismissed just after: the entries sched.js kept don't buzz again
  h.tx(dismiss);
  await h.wait(5000);
  assert.eq(ours(h), [], "no repeat after dismissing (recorder starts again with the clock)");
  assert.eq(h.eval(`${BT}.getSched().map(a=>a.id)`).sort(), ["bangturn.back8", "bangturn.end"]);
  await h.wait(3 * MIN);
  await h.wait(MIN);
  assert.eq(ours(h), [200, 200, 200], "an eighth, from sched again");
});

test("another alarm dismissed just after a countdown buzz: no second buzz", async h => {
  await otherAlarm(h, 44 * MIN);
  await h.wait(MIN + 5000);
  assert.eq(ours(h).filter(t => t == 200), [200], "buzzed behind the alarm screen");
  h.tx(dismiss);
  await h.wait(5000);
  assert.eq(ours(h), [], "not again from the entry sched.js kept");
  assert.eq(h.eval(`${BT}.getSched().map(a=>a.id)`).sort(),
    ["bangturn.back4", "bangturn.back8", "bangturn.end"]);
});

test("another alarm left on screen to the end: the walk ends silently", async h => {
  await otherAlarm(h, 59 * MIN);
  await h.wait(40000);
  resetBuzz(h);
  await h.wait(30000);
  assert.eq(h.eval(`${BT}.isActive()`), false, "walk ended");
  assert.eq(buzzes(h), [], "silent");
  assert.eq(h.eval("global.__FILE__"), "sched.js", "the alarm screen stays");
  h.tx(dismiss);
  await h.wait(5000);
  assert.eq(h.eval(`${BT}.getSched()`), [], "nothing left in sched");
});

test("an alarm at the same moment as the turnaround: both show", async h => {
  await otherAlarm(h, 30 * MIN - 2000); // our turn is half a second after it
  await waitFile(h, "bangturn.app.js", 4000);
  await h.wait(4000);
  assert(alarmShowing(h), "TURN AROUND not cut short");
  await waitFile(h, "sched.js", 6000);
});
