/* The watch's local time changes during a walk: a new time zone (the phone
   sets it with setTime() and E.setTimeZone(), as here) or summer time. sched
   keeps its entries in local time, the walk doesn't.
   Run: npm test  (or: node tests/run.js tests/timezone.test.js -v) */
const { test, assert } = require("./harness");

const MIN = 60000;
const BT = 'require("bangturn")';

/* Log every BangTurn event with its time, across load()s */
async function logEvents(h) {
  h.tx(`require("Storage").write("1evlog.boot.js",${JSON.stringify(
    'Bangle.on("bangturn",function(t){require("Storage").open("evlog","a").write(t+" "+Date.now()+"\\n")});\n')})`);
  await h.load();
}
/* the log since the walk's start, as ["turn 4", ...] in minutes, to 0.1 */
function events(h, start) {
  const s = h.eval(`(function(){var f=require("Storage").open("evlog","r"),l,o=[];while((l=f.readLine())!==undefined)o.push(l.trim());return o})()`);
  return s.map(l => l.split(" ")).filter(l => l[0] != "start" && l[0] != "settings")
    .map(l => l[0] + " " + Math.round((l[1] - start) / MIN * 10) / 10);
}
/* an 8 min walk, as an hour takes long to emulate */
const MINS = 8;
const ALL = ["turn 4", "buzz 6", "buzz 7", "buzz 7.5", "end 8"];

function start(h) {
  h.tx(`${BT}.setMins(${MINS});${BT}.start()`);
  return h.eval(`${BT}.read().start`);
}
/* what Gadgetbridge sends, when the phone connects or its time zone changes */
const saveZone = z => `(function(s){s.timezone=${z};require("Storage").write("setting.json",s)})(require("Storage").readJSON("setting.json",1)||{})`;
const phoneZone = (h, z) => h.tx(`setTime(${h.eval("Date.now()")}/1000);E.setTimeZone(${z});${saveZone(z)}`);
const until = (h, at) => h.wait(at - h.emu.clock.t);

for (const [name, zone] of [["east", 1], ["west", -1], ["far east, into tomorrow", 13], ["far west, into yesterday", -11], ["by half an hour", 5.5]])
  for (const app of Math.abs(zone) == 1 ? [undefined, "bangturn.app.js"] : [undefined])
    test(`time zone moves ${name} on the way out${app ? ", in the app" : ""}: everything on time`, async h => {
      await logEvents(h);
      if (app) await h.load(app);
      const t = start(h);
      if (!app) await h.load();
      await until(h, t + 2 * MIN);
      phoneZone(h, zone);
      await until(h, t + 3.5 * MIN);
      assert.eq(events(h, t), [], "nothing early");
      assert.eq(h.eval(`${BT}.read().turned`), false);
      await until(h, t + 8.5 * MIN);
      assert.eq(events(h, t), ALL);
      assert.eq(h.eval(`${BT}.getSched()`), []);
    });

for (const [name, zone] of [["east", 1], ["west", -1]])
  test(`time zone moves ${name} with only the end to come: it ends on time`, async h => {
    await logEvents(h);
    const t = start(h);
    await h.load();
    await until(h, t + 7.55 * MIN);
    phoneZone(h, zone);
    await until(h, t + 7.7 * MIN);
    assert(h.eval(`${BT}.isActive()`), "still walking");
    await until(h, t + 8.5 * MIN);
    assert.eq(events(h, t), ALL);
  });

test("time zone changes twice, and there and back: everything on time", async h => {
  await logEvents(h);
  const t = start(h);
  await h.load();
  await until(h, t + 2 * MIN);
  phoneZone(h, 1);
  await until(h, t + 2 * MIN + 300);
  phoneZone(h, 0);
  await until(h, t + 5 * MIN);
  phoneZone(h, -3);
  await until(h, t + 6.5 * MIN);
  phoneZone(h, 2);
  await until(h, t + 8.5 * MIN);
  assert.eq(events(h, t), ALL);
});

test("time zone moves east past midnight while the watch is off: everything on time", async h => {
  await logEvents(h);
  const t = start(h);
  await until(h, t + 2 * MIN);
  // the zone changes with nothing running to see it, then the watch boots
  h.tx(saveZone(13));
  await h.load();
  assert.eq(h.eval("new Date().getTimezoneOffset()"), -13 * 60, "new zone");
  await until(h, t + 8.5 * MIN);
  assert.eq(events(h, t), ALL);
});

/* UK summer time: starts at 01:00 UTC on the last Sunday of March, ends at
   01:00 UTC on the last Sunday of October */
for (const [name, change] of [["starts", Date.UTC(2026, 2, 29, 1)], ["ends", Date.UTC(2026, 9, 25, 1)]])
  for (const before of [2, 5])
    test(`summer time ${name} ${before} min into the walk: everything on time`, async h => {
      h.emu.clock.t = change - before * MIN;
      await logEvents(h);
      h.tx("E.setDST(60,0,4,0,2,0,60,4,0,9,0,120)");
      const t = start(h);
      assert.eq(h.eval(`[new Date(${change - 1000}).getTimezoneOffset(),new Date(${change + 1000}).getTimezoneOffset()].sort()`), [-60, 0], "clocks change");
      // sched entries rewritten over and over would wear the flash
      h.tx(`global.WR=0;(function(){var s=require("sched"),o=s.setAlarms;s.setAlarms=function(a){WR++;return o(a)}})()`);
      await until(h, t + 3.5 * MIN);
      assert.eq(events(h, t), [], "nothing early");
      assert(h.eval("WR") <= 2, "sched.json written " + h.eval("WR") + " times");
      await until(h, t + 8.5 * MIN);
      assert.eq(events(h, t), ALL);
    });
