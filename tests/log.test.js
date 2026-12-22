/* GPS log tests: with the "GPS log" setting on, each walk keeps where it
   went in its own file (bangturn.r<start>), a point every 15 m along the
   good fixes, with an end line when the walk ends or is cancelled; app
   changes carry on the same file, and a new walk erases the oldest beyond
   10. Off (the default), nothing is kept. The menu items and Info.
   Run: node tests/run.js tests/log.test.js -v */
const { test, assert } = require("./harness");
const walker = require("./walker");

const MIN = 60000;
const BT = 'require("bangturn")';
const SP = 'require("bangturn.speed")';

/* a route file's lines (a StorageFile: Storage.read can't see it) */
const lines = (h, name) => h.eval(`(function(f){var s="",c;while((c=f.read(4096))!==undefined)s+=c;return s})(require("Storage").open(${JSON.stringify(name)},"r"))`)
  .split("\n").filter(l => l);
const points = (h, name) => lines(h, name).filter(l => /^\d/.test(l)).map(l => l.split(",").map(Number));
const start = (h, ago) => { h.tx(`${BT}.start(Date.now()-${ago || 0})`); return h.eval(`${BT}.read().start`); };
const logOn = h => h.tx(`${BT}.setLog(true)`);
function spyMenu(h) {
  h.tx(`global.MENU=null;(function(o){E.showMenu=function(m){MENU=m||null;return o.apply(E,arguments)}})(E.showMenu)`);
}
const menuItems = h => h.eval(`MENU&&Object.keys(MENU).filter(function(k){return k!==""})`);
const routes = h => h.eval(`${SP}.routes()`);
/* m between two [now, lat, lon] points */
const metres = (a, b) => {
  const dy = b[1] - a[1], dx = (b[2] - a[2]) * Math.cos(b[1] * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy) * 111195;
};

test("off by default: a walk keeps no route", async h => {
  assert.eq(h.eval(`${BT}.getLog()`), false);
  const w = walker(h);
  start(h);
  w.walk(5, 60);
  h.tx(`${BT}.cancel()`);
  assert.eq(routes(h), []);
});

test("the setting is saved beside the others, and applies from the next walk", async h => {
  h.tx(`${BT}.setUnits("mph")`);
  assert.eq(h.eval(`${BT}.setLog(true)`), true);
  assert.eq(h.eval(`require("Storage").readJSON("bangturn.settings.json")`), { units: "mph", log: true });
  assert.eq(h.eval(`${BT}.getUnits()`), "mph", "units untouched");
  const w = walker(h);
  const s = start(h);
  h.tx(`${BT}.setLog(false)`);
  w.walk(5, 60);
  assert(points(h, "bangturn.r" + s).length >= 4, "the walk that was logging carries on");
  h.tx(`${BT}.cancel()`);
  start(h);
  w.walk(5, 60);
  assert.eq(routes(h), ["bangturn.r" + s], "the next walk isn't logged");
});

test("the raw GPS log of 1.06 and before goes with the next walk", async h => {
  h.tx('require("Storage").open("bangturn.log","w").write("# bangturn GPS log 1\\n")');
  logOn(h);
  start(h);
  assert.eq(h.eval('require("Storage").open("bangturn.log","r").getLength()'), 0);
});

test("a walk keeps its route: a point every 15 m, and the end", async h => {
  logOn(h);
  const w = walker(h);
  const s = start(h);
  const name = "bangturn.r" + s;
  assert.eq(routes(h), [name]);
  w.walk(5, 60); // 83 m north
  w.walk(5, 60, { east: true }); // 83 m east
  const p = points(h, name);
  assert.eq(lines(h, name)[0], `# bangturn route 1 start=${s} dur=${60 * MIN}`);
  assert(p.length >= 9 && p.length <= 13, p.length + " points for 167 m");
  for (let i = 1; i < p.length; i++) {
    const m = metres(p[i - 1], p[i]);
    assert(m >= 13 && m < 18, "points 15 m apart (to 5 decimals): " + m);
  }
  assert(p.every(q => q[0] >= s), "the watch's clock");
  assert.near(p[0][1], 51.5, 1e-4, "starts where the walk did");
  h.tx(`${BT}.cancel()`);
  const l = lines(h, name);
  assert(/^# end=\d+$/.test(l[l.length - 1]), "ends with the end: " + l[l.length - 1]);
  const last = points(h, name).pop();
  assert.near(last[1], w.lat, 2e-5, "the last fix is the route's last point");
  assert.near(last[2], w.lon, 2e-5);
  w.walk(5, 60);
  assert.eq(points(h, name).length, p.length + 1, "nothing more after the walk");
  assert.eq(routes(h).length, 1, "kept after the walk");
});

test("poor fixes and jumps aren't on the route", async h => {
  logOn(h);
  const w = walker(h);
  const s = start(h);
  w.walk(5, 30);
  const n = points(h, "bangturn.r" + s).length;
  w.fixAt(0.5, 0, { hdop: 9 });
  w.fixAt(1, 0); // a jump
  w.skip(1);
  w.fixAt(0.5, 0.5);
  assert.eq(points(h, "bangturn.r" + s).length, n);
});

test("the walk's end writes the end, and app changes carry on the same route", async h => {
  logOn(h);
  const w = walker(h);
  await h.load("bangturn.app.js");
  const s = start(h, 59 * MIN);
  w.walk(5, 30);
  await h.load(); // back to the clock
  w.walk(5, 30);
  const name = "bangturn.r" + s;
  const before = points(h, name).length;
  assert(before >= 5, before + " points");
  assert.eq(lines(h, name).filter(l => l.startsWith("# bangturn")).length, 1, "one header");
  await h.wait(2 * MIN);
  assert.eq(h.eval(`${BT}.isActive()`), false, "the walk ended");
  const l = lines(h, name);
  assert(/^# end=\d+$/.test(l[l.length - 1]), "ends with the end: " + l[l.length - 1]);
});

test("a walk that ended while the watch was off still gets its end", async h => {
  logOn(h);
  const w = walker(h);
  const s = start(h, 50 * MIN);
  w.walk(5, 90);
  await h.load(); // leaving the app saves the state
  // as if the watch had been off past the walk's end: boot finishes it
  h.tx(`${BT}.write({start:${s - 20 * MIN},dur:60,offset:0,turned:false})`);
  await h.load();
  assert.eq(h.eval(`${BT}.isActive()`), false);
  const l = lines(h, "bangturn.r" + s);
  assert(/^# end=\d+$/.test(l[l.length - 1]), "ends with the end: " + l[l.length - 1]);
  assert(points(h, "bangturn.r" + s).length >= 5);
});

test("a new walk erases the oldest beyond 10 routes", async h => {
  logOn(h);
  const w = walker(h);
  const starts = [];
  for (let i = 0; i < 11; i++) {
    starts.push(start(h, (12 - i) * MIN));
    w.walk(5, 15);
    h.tx(`${BT}.cancel()`);
  }
  const r = routes(h);
  assert.eq(r.length, 10);
  assert.eq(r, starts.slice(1).map(s => "bangturn.r" + s), "oldest first, the first walk's gone");
  assert(points(h, r[9]).length >= 1);
});

/* Fill the watch's storage up to `free` bytes, `trash` of the rest being deleted files */
function fill(h, free, trash) {
  h.tx(`(function(s){
if(${trash}){s.write("junk","x",0,${trash});s.erase("junk")}
s.write("fill","x",0,s.getFree()-${free})})(require("Storage"))`.replace(/\n/g, ""));
  const u = h.eval('require("Storage").getStats()');
  assert(u.freeBytes <= free, "filled: " + u.freeBytes);
  assert(u.trashBytes >= trash, "deleted: " + u.trashBytes);
}

test("full storage: no route", async h => {
  logOn(h);
  fill(h, 30000, 0);
  start(h);
  assert.eq(routes(h), []);
  assert.eq(h.eval(`${BT}.isActive()`), true, "the walk itself is on");
});

test("storage full of deleted files: the route is kept, through the firmware's clear-out", async h => {
  logOn(h);
  fill(h, 40000, 200000); // less than the 40 KB block a new StorageFile takes
  h.tx("E.getBattery=function(){return 50}"); // the emulator's is 0
  const w = walker(h);
  const s = start(h);
  const name = "bangturn.r" + s;
  assert.eq(routes(h), [name]);
  w.walk(5, 600);
  assert(h.eval('require("Storage").getFree()') > 100000, "the deleted files were cleared out");
  await h.load();
  w.walk(5, 60);
  const p = points(h, name);
  assert(p.length >= 50, p.length + " points for 917 m");
  for (let i = 1; i < p.length; i++) assert(metres(p[i - 1], p[i]) < 18, "no gaps");
});

test("deleted files don't count below 10% battery: the firmware won't clear them out", async h => {
  logOn(h);
  fill(h, 30000, 200000);
  h.tx("E.getBattery=function(){return 9}");
  start(h);
  assert.eq(routes(h), []);
  h.tx(`${BT}.cancel()`);
  h.tx("E.getBattery=function(){return 10}");
  start(h);
  assert.eq(routes(h).length, 1);
});

test("idle menu and Settings: GPS log switches with a tap; Info shows the walks kept", async h => {
  await h.load("bangturn.app.js");
  spyMenu(h);
  h.tx("showIdleMenu()");
  h.tx('MENU["GPS log: off"]()');
  assert.eq(menuItems(h), ["Length: 60 min", "Info", "Units: kph", "GPS log: on", "Use watch GPS: yes"]);
  assert.eq(h.eval('MENU[""].selected'), 3, "stays on GPS log");
  assert.eq(h.eval(`${BT}.getLog()`), true);
  h.tx('MENU["Info"]()');
  assert.eq(h.eval('MENU["GPS log"].value'), "on");
  const w = walker(h);
  start(h);
  w.walk(5, 30);
  h.tx(`${BT}.cancel()`);
  h.tx("showInfo()");
  assert.eq(h.eval('MENU["GPS log"].value'), "on, 1 walk");
  h.tx(`eval(require("Storage").read("bangturn.settings.js"))(function(){})`);
  assert.eq(menuItems(h), ["Length: 60 min", "Units: kph", "GPS log: on", "Use watch GPS: yes"]);
  h.tx('MENU["GPS log: on"]()');
  assert.eq(h.eval(`${BT}.getLog()`), false);
  assert.eq(menuItems(h), ["Length: 60 min", "Units: kph", "GPS log: off", "Use watch GPS: yes"]);
  await h.load("bangturn.app.js");
  spyMenu(h);
  h.tx("showInfo()");
  assert.eq(h.eval('MENU["GPS log"].value'), "off, 1 walk");
});

test("a toggle keeps the menu where it was scrolled to (idle, walk and Settings menus)", async h => {
  await h.load("bangturn.app.js");
  // the menu as drawn, and what E.showMenu gave back (its scroller)
  h.tx(`global.MENU=null;(function(o){E.showMenu=function(m){MENU=m||null;return global.SHOWN=o.apply(E,arguments)}})(E.showMenu)`);
  const scroll = () => h.eval("SHOWN.scroller.scroll");
  // as a drag leaves it, within the menu's range (Settings, 4 rows, scrolls 8 px at most)
  const scrollDown = px => { h.tx(`SHOWN.scroller.scroll=${px};SHOWN.scroller.draw()`); return scroll(); };
  h.tx("showIdleMenu()");
  assert.eq(scroll(), -24, "opens at the top");
  let at = scrollDown(20);
  h.tx('MENU["GPS log: off"]()');
  assert.eq(menuItems(h), ["Length: 60 min", "Info", "Units: kph", "GPS log: on", "Use watch GPS: yes"]);
  assert.eq(scroll(), at, "GPS log");
  h.tx('MENU["Units: kph"]()');
  assert.eq(scroll(), at, "units");
  h.tx('MENU["Use watch GPS: yes"]()');
  assert.eq(scroll(), at, "watch GPS");
  h.tx("showIdleMenu()");
  assert.eq(scroll(), -24, "opened afresh: the top");
  start(h);
  h.tx("showWalkMenu()");
  at = scrollDown(20);
  h.tx('MENU["Units: mph"]()');
  assert.eq(scroll(), at, "walk menu");
  h.tx('MENU["-1 min"]()');
  assert.eq(scroll(), at, "-1 min");
  h.tx(`${BT}.cancel()`);
  h.tx(`eval(require("Storage").read("bangturn.settings.js"))(function(){})`);
  at = scrollDown(8);
  h.tx('MENU["GPS log: on"]()');
  assert.eq(menuItems(h), ["Length: 60 min", "Units: kph", "GPS log: off", "Use watch GPS: no"]);
  assert.eq(scroll(), at, "Settings");
});

test("a wrong first fix isn't left in the route", async h => {
  logOn(h);
  const w = walker(h);
  const s = start(h);
  w.fixAt(-1, 0);
  w.walk(5, 120);
  const l = lines(h, "bangturn.r" + s), p = points(h, "bangturn.r" + s);
  assert.eq(l.filter(x => x[0] == "#").length, 1, "one header");
  assert.near(p[0][1], 51.5, 0.0001, "starts at the right place");
  for (let i = 1; i < p.length; i++) assert(metres(p[i - 1], p[i]) < 20, "no leap at point " + i);
});
