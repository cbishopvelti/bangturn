/* Swipe right = back, in the menus and the length picker only.
   Run: node tests/run.js tests/swipeback.test.js -v */
const { test, assert } = require("./harness");

const MIN = 60000;
const BT = 'require("bangturn")';

function spyMenu(h) {
  h.tx(`global.MENU=null;(function(o){E.showMenu=function(m){MENU=m||null;return o.apply(E,arguments)}})(E.showMenu)`);
}
const title = h => h.eval('MENU&&MENU[""].title');
const items = h => h.eval(`MENU&&Object.keys(MENU).filter(function(k){return k!==""})`);
const swipe = (h, lr) => h.tx(`Bangle.emit("swipe",${lr},0)`);
/* how many swipe listeners the watch has */
const swipers = h => h.eval('(function(l){return l===undefined?0:typeof l=="function"?1:l.filter(function(x){return x}).length})(Bangle["#onswipe"])');
const IDLE = ["Length: 60 min", "Info", "Units: kph", "GPS log: off", "Use watch GPS: yes"];

test("idle menu: swipe right goes back to the start screen, not on to the clock", async h => {
  await h.load("bangturn.app.js");
  spyMenu(h);
  h.tx("showIdleMenu()");
  swipe(h, -1);
  await h.wait(100);
  assert.eq(h.eval("screen"), "menu", "swipe left does nothing");
  swipe(h, 1);
  await h.wait(300);
  assert.eq(h.eval("screen"), "main");
  assert.eq(h.eval("global.__FILE__"), "bangturn.app.js", "still in the app");
  assert(!h.eval(`${BT}.isActive()`), "no walk started");
});

test("walk menu: swipe right goes back to the walk screen, the walk keeps running", async h => {
  h.tx(`${BT}.start(${h.eval("Date.now()") - 5 * MIN})`);
  await h.load("bangturn.app.js");
  h.tx("showWalkMenu()");
  swipe(h, 1);
  await h.wait(300);
  assert.eq(h.eval("screen"), "main");
  assert.eq(h.eval("global.__FILE__"), "bangturn.app.js", "still in the app");
  assert(h.eval(`${BT}.isActive()`), "walk still running");
});

test("Info: swipe right goes back one level, to the menu it came from", async h => {
  h.tx(`${BT}.start(${h.eval("Date.now()") - 5 * MIN})`);
  await h.load("bangturn.app.js");
  spyMenu(h);
  h.tx("showWalkMenu()");
  h.tx('MENU["Info"]()');
  assert.eq(title(h), "Info");
  swipe(h, 1);
  await h.wait(100);
  assert.eq(h.eval("screen"), "menu", "one level only");
  assert.eq(items(h)[0], "Resume");
  assert.eq(h.eval('MENU[""].selected'), 2, "back on Info");
  swipe(h, 1);
  await h.wait(100);
  assert.eq(h.eval("screen"), "main");
});

test("length picker: swipe right is the back arrow (keeps the length)", async h => {
  await h.load("bangturn.app.js");
  spyMenu(h);
  h.tx("showIdleMenu()");
  h.tx('MENU["Length: 60 min"]()');
  assert.eq(h.eval("screen"), "picker");
  // minutes wheel up a row: 61
  h.tx(`Bangle.emit("drag",{x:130,y:90,dx:0,dy:-15,b:1});Bangle.emit("drag",{x:130,y:90,dx:0,dy:-15,b:1});Bangle.emit("drag",{x:130,y:90,dx:0,dy:0,b:0})`);
  swipe(h, 1);
  await h.wait(300);
  assert.eq(h.eval("screen"), "main");
  assert.eq(h.eval(`${BT}.getMins()`), 61, "saved, like the button");
  assert.eq(h.eval("global.__FILE__"), "bangturn.app.js", "still in the app");
});

/* one finger movement as the watch reports it: drags of [dx,dy], then up */
function stroke(h, x, moves, up) {
  moves.forEach(m => h.tx(`Bangle.emit("drag",{x:${x},y:90,dx:${m[0]},dy:${m[1]},b:1})`));
  if (up) h.tx(`Bangle.emit("drag",{x:${x},y:90,dx:0,dy:0,b:0})`);
}

test("length picker: a swipe right that drifts up or down doesn't change the length", async h => {
  await h.load("bangturn.app.js");
  spyMenu(h);
  // on the hours and on the minutes, drifting down and up; the last ones
  // start off going straight down, before they turn into a swipe
  const strokes = [
    [[20, 5], [30, 8], [30, 8]], [[20, -5], [30, -8], [30, -8]],
    [[2, 20], [40, 2], [40, 0]], [[2, -20], [40, -2], [40, 0]]
  ];
  for (const x of [40, 100]) for (const s of strokes) for (const up of [true, false]) {
    const what = JSON.stringify([x, s, up ? "finger up first" : "finger still down"]);
    h.tx("showIdleMenu()");
    h.tx('MENU["Length: 60 min"]()');
    stroke(h, x, s, up);
    swipe(h, 1);
    await h.wait(100);
    assert.eq(h.eval("screen"), "main", what);
    assert.eq(h.eval(`${BT}.getMins()`), 60, what);
  }
});

test("length picker: a swipe caught while the wheel is still turning takes the turn back", async h => {
  h.tx(`global.P=require("bangturn.picker").show(60,function(m){global.GOT=m})`);
  stroke(h, 130, [[0, -30]], true); // chosen before the swipe: 61
  stroke(h, 40, [[15, 20]], false);
  assert.eq(h.eval("P.total()"), 1, "hours wheel turned");
  swipe(h, 1);
  assert.eq(h.eval("GOT"), 61, "only the swipe's own turn is undone");
});

test("length picker: a drag that wanders sideways still turns the wheel, and a tap still steps it", async h => {
  h.tx(`global.P=require("bangturn.picker").show(60,function(m){global.GOT=m})`);
  stroke(h, 130, [[5, -20], [10, -20], [5, -20]], true);
  assert.eq(h.eval("P.total()"), 62);
  // a tap whose touch comes before the finger-up drag
  stroke(h, 130, [[0, 0]], false);
  h.tx('Bangle.emit("touch",2,{x:130,y:150,type:0})');
  stroke(h, 130, [], true);
  assert.eq(h.eval("P.total()"), 63);
  h.tx("P.finish()");
  assert.eq(h.eval("GOT"), 63);
});

test("Settings > Apps > BangTurn: swipe right goes back to Settings", async h => {
  spyMenu(h);
  h.tx(`global.BACKS=0;eval(require("Storage").read("bangturn.settings.js"))(function(){BACKS++;E.showMenu()})`);
  swipe(h, 1);
  assert.eq(h.eval("BACKS"), 1);
});

test("the swipe listener goes with the menu: none left on the start or walk screen", async h => {
  await h.load("bangturn.app.js");
  const base = swipers(h); // the start screen's own (swipe right to the clock)
  h.tx("showIdleMenu()");
  h.tx('showInfo()');
  h.tx("showIdleMenu()");
  assert.eq(swipers(h), 1, "one in a menu");
  h.tx("showMain()");
  assert.eq(swipers(h), base);
  h.tx("MENU_TIMEOUT=500;showIdleMenu()");
  await h.wait(800);
  assert.eq(h.eval("screen"), "main", "timed out");
  assert.eq(swipers(h), base, "removed on the timeout too");
});

/* The Back Swipe app's boot code (BangleApps apps/backswipe/boot.js),
   cut down to what it does with its default settings: it keeps the back
   of the last Bangle.setUI and calls it on a swipe right, but only while
   there are no more swipe listeners than usual (its own, here 1). */
const BACKSWIPE = `(function(){
  var setUI=Bangle.setUI;
  Bangle.setUI=function(mode,cb){
    var o="object"==typeof mode?mode:{};
    if(global.BACK)delete global.BACK;
    if(o&&o.back)global.BACK=o.back;
    setUI(mode,cb);
  };
  function count(){var l=Bangle["#onswipe"];return l===undefined?0:l instanceof Array?l.filter(function(x){return x}).length:1;}
  Bangle.prependListener("swipe",function(lr){
    if(lr===1&&global.BACK&&count()<=1){global.BACKSWIPED=(global.BACKSWIPED|0)+1;global.BACK();E.stopEventPropagation();}
  });
})();`;

test("with the Back Swipe app installed, one swipe still goes back only once", async h => {
  h.tx(`require("Storage").write("backswipe.boot.js",${JSON.stringify(BACKSWIPE)})`);
  h.tx(`${BT}.start(${h.eval("Date.now()") - 5 * MIN})`);
  await h.load("bangturn.app.js");
  spyMenu(h);
  h.tx("showWalkMenu()");
  h.tx('MENU["Info"]()');
  swipe(h, 1);
  await h.wait(300);
  assert.eq(h.eval("screen"), "menu", "Info -> walk menu, not past it");
  assert.eq(items(h)[0], "Resume");
  assert.eq(h.eval("global.BACKSWIPED|0"), 0, "Back Swipe stood aside");
});
