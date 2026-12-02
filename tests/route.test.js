/* Route tests: each walk keeps where it went in its own file
   (bangturn.r<start>), a point every 15 m along the good fixes, with an end
   line when the walk ends or is cancelled; app changes carry on the same
   file, and a new walk erases the oldest beyond 10.
   Run: node tests/run.js tests/route.test.js -v */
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
const routes = h => h.eval(`${SP}.routes()`);
/* m between two [now, lat, lon] points */
const metres = (a, b) => {
  const dy = b[1] - a[1], dx = (b[2] - a[2]) * Math.cos(b[1] * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy) * 111195;
};

test("a walk keeps its route: a point every 15 m, and the end", async h => {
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
