/* Install tests: metadata.json for the App Loader, and the Web IDE
   installer (npm run bundle). Run: node tests/run.js tests/install.test.js */
const fs = require("fs");
const path = require("path");
const { test, assert } = require("./harness");
const installer = require("../tools/install");

const ROOT = path.join(__dirname, "..");
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "metadata.json")));

test("metadata.json: fields the App Loader needs, files, version", async () => {
  for (const k of ["id", "name", "shortName", "version", "description", "icon", "type", "tags", "supports", "readme", "author", "storage"])
    assert(meta[k] !== undefined, `metadata.json has ${k}`);
  assert.eq(meta.supports, ["BANGLEJS2"]);
  assert.eq(meta.dependencies, { scheduler: "type" }, "needs a Scheduler app");
  // every file is there, named after the app, and the app's sources are all listed
  for (const s of meta.storage) {
    assert(fs.existsSync(path.join(ROOT, s.url)), `${s.url} exists`);
    assert(s.name == meta.id || s.name.startsWith(meta.id + "."), `${s.name} starts with the app id`);
  }
  const listed = meta.storage.map(s => s.url);
  for (const f of ["app.js", "app-icon.js", "lib.js", "alerts.js", "speed.js", "boot.js", "widget.js", "picker.js", "settings.js"])
    assert(listed.includes(f), `${f} is installed`);
  assert(fs.existsSync(path.join(ROOT, meta.readme)), "README exists");
  // the data files are the ones the code writes
  assert.eq(meta.data.map(d => d.name || d.wildcard).sort(), ["bangturn.gps.json", "bangturn.json", "bangturn.log", "bangturn.r*", "bangturn.settings.json", "bangturn.trail"]);
  assert(/"bangturn\.json"/.test(fs.readFileSync(path.join(ROOT, "lib.js"), "utf8")));
  assert(/"bangturn\.gps\.json"/.test(fs.readFileSync(path.join(ROOT, "speed.js"), "utf8")));
  assert(fs.existsSync(path.join(ROOT, meta.interface)), "interface page " + meta.interface);
  assert(meta.data.find(d => d.name == "bangturn.log").storageFile, "1.06's raw GPS log is a StorageFile, removed on uninstall");
  assert(meta.data.find(d => d.wildcard == "bangturn.r*").storageFile, "the walks' routes are StorageFiles, removed on uninstall");
  // the App Loader shows the last ChangeLog entry as the version's notes
  const log = fs.readFileSync(path.join(ROOT, "ChangeLog"), "utf8").trim().split("\n");
  assert(log[log.length - 1].startsWith(meta.version + ":"), "ChangeLog ends with " + meta.version);
  // a 48x48 PNG icon
  const png = fs.readFileSync(path.join(ROOT, meta.icon));
  assert.eq(png.toString("latin1", 1, 4), "PNG");
  assert.eq([png.readUInt32BE(16), png.readUInt32BE(20)], [48, 48], "icon size");
});

test("installed like the App Loader: launcher entry, icon, files", async h => {
  // the harness installs with tools/install.js, so this is the Web IDE path too
  const info = h.eval('require("Storage").readJSON("bangturn.info",1)');
  assert.eq([info.id, info.name, info.src, info.icon], ["bangturn", "BangTurn", "bangturn.app.js", "bangturn.img"]);
  for (const f of info.files.split(","))
    assert(h.eval(`require("Storage").read(${JSON.stringify(f)})!==undefined`), `${f} on the watch`);
  assert.eq(h.eval('g.imageMetrics(require("Storage").read("bangturn.img"))').width, 48, "icon is a 48 px image");
  // the launcher lists it
  const apps = h.eval('require("Storage").list(/\\.info$/).map(function(f){return require("Storage").readJSON(f,1)}).filter(function(a){return a&&a.type!="clock"}).map(function(a){return a.id})');
  assert(apps.includes("bangturn"), "launcher sees BangTurn: " + apps);
});

test("the Web IDE installer replaces an old install and opens cleanly", async h => {
  // an older copy on the watch, as if from a previous upload
  h.tx('require("Storage").write("bangturn.app.js","OLD");require("Storage").erase("bangturn.info")');
  const code = installer.bundle();
  assert(!/[^\x00-\x7f]/.test(code), "ASCII only");
  assert(code.split("\n").every(l => l.length < 1200), "short lines for the Web IDE");
  for (const l of code.split("\n")) if (l && !l.startsWith("//")) h.tx(l);
  await h.wait(1500); // it reloads after 500 ms
  const f = installer.appFiles().find(f => f.name == "bangturn.app.js");
  assert.eq(h.eval('require("Storage").read("bangturn.app.js")'), f.content, "new app.js");
  assert(h.eval('require("Storage").readJSON("bangturn.info",1).version') == meta.version, "launcher entry");
  assert.eq(JSON.parse(h.eval('require("Storage").read("bangturn.info")')).version, meta.version,
    "bangturn.info is strict JSON, which the App Loader's Update needs");
  await h.load("bangturn.app.js");
  assert.eq(h.eval('lines(require("bangturn").status()).time'), "60:00", "app runs");
});

test("blink's phone update (install.json) installs over a running BangTurn and says so", async h => {
  await h.load("bangturn.app.js");
  const json = installer.installJson(undefined, "9.99.1", 1764610000);
  assert.eq([json.id, json.version, json.built], ["bangturn", "9.99.1", 1764610000]);
  assert(!/[^\x00-\x7f]/.test(json.code), "ASCII only: Gadgetbridge sends ISO-8859-1");
  const lines = json.code.split("\n");
  assert.eq(lines.pop(), "", "ends with a newline");
  assert(lines.slice(2).every(l => /^\x10BU\.(p="\d+ [0-9a-z]+ [A-Za-z0-9+/=]+"|e=1)$/.test(l)), "pieces and the end");
  // what the watch says to blink, as Gadgetbridge would pass it on
  h.tx('global.SENT=[];Bluetooth.println=function(s){if(s)SENT.push(JSON.parse(s));}');
  h.emu.tx(json.code);
  assert.eq(h.eval("SENT.map(function(m){return [m.action,m.extra]})"),
    [["com.cbishopvelti.blink.WATCH", { event: "updated", ok: "true", app: "bangturn", version: "9.99.1" }]]);
  await h.wait(1500); // it reloads after 500 ms
  for (const f of installer.appFiles()) {
    const want = f.evaluate ? installer.installedContent(f) : installer.compact(f.content);
    assert.eq(h.eval(`require("Storage").read(${JSON.stringify(f.name)})`), want, f.name);
  }
  assert.eq(h.eval('require("Storage").list(/^bangturn\\.upd/)'), [], "spare file gone");
  assert.eq(h.eval('require("Storage").readJSON("bangturn.info",1).version'), "9.99.1", "launcher entry");
  assert.eq(JSON.parse(h.eval('require("Storage").read("bangturn.info")')).version, "9.99.1",
    "bangturn.info is strict JSON, which the App Loader's Update needs");
  await h.load("bangturn.app.js");
  assert.eq(h.eval('lines(require("bangturn").status()).time'), "60:00", "the compacted app runs");
});

test("the build tools read a pull request's files, never run them", async () => {
  // the icon: only a plain atob("...") counts, anything else is refused, not run
  const icon = content => installer.installedContent({ name: "bangturn.img", content, evaluate: true });
  assert.eq(icon('atob("QUI=")\n'), "AB");
  global.RAN = 0;
  for (const c of ['(global.RAN=1,atob("QUI="))', 'atob((global.RAN=1,"QUI="))', 'atob("QUI=");global.RAN=1', 'atob(`${global.RAN=1}`)'])
    assert.eq(icon(c), undefined, c);
  assert.eq(global.RAN, 0, "nothing ran");
  delete global.RAN;
  // files listed or linked from outside the app's folder are refused
  const { list } = require("../tools/app-files");
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "bangturn-pr-"));
  try {
    const src = path.join(dir, "src");
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(dir, "secret"), "x");
    fs.writeFileSync(path.join(src, "app.js"), "1");
    fs.symlinkSync("../secret", path.join(src, "link.js"));
    const listed = url => {
      fs.writeFileSync(path.join(src, "metadata.json"), JSON.stringify({ storage: [{ name: "a", url }] }));
      try { return list(src); } catch (e) { return e.message; }
    };
    assert.eq(listed("app.js"), ["metadata.json", "app.js"]);
    assert.eq(listed("../secret"), "../secret is outside the app's folder");
    assert.eq(listed("link.js"), "link.js links outside the app's folder");
  } finally { fs.rmSync(dir, { recursive: true }); }
});
