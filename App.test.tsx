import { expect, open, test } from "nsh/test";

function fixtureUri(name: string): string {
  return new URL(`./tests/fixtures/${name}`, import.meta.url).href;
}

test("starts with drop zone and transitions to active share view on drop", async () => {
  const app = await open("./App.tsx", {
    platform: "windows",
    width: 560,
    height: 740,
  });

  await app.waitFor("Drop a sing-box config here");
  await app.waitFor("LOCAL");
  await app.waitFor("Choose Config");

  await app.dropFiles("id:drop-root", [fixtureUri("singapore.json")]);

  await app.waitFor("singapore");
  await app.waitFor("SINGLE");
  await app.waitFor("Save BPF");
  await app.waitFor("Stop");
  await app.waitFor("FPS");
  await app.waitFor("Slice Size");
  await app.waitFor("Single-frame QRS · scan once to import");

  await app.press("Stop");
  await app.waitFor("Drop a sing-box config here");
});

test("rejects invalid dropped inputs with an error banner", async () => {
  const app = await open("./App.tsx", {
    platform: "windows",
    width: 560,
    height: 740,
  });

  await app.dropFiles("id:drop-root", [fixtureUri("notes.txt")]);
  await app.waitFor("Choose a .json configuration file");

  await app.dropFiles("id:drop-root", [fixtureUri("broken.json")]);
  await app.waitFor("Configuration is not valid JSON");

  await app.dropFiles("id:drop-root", [fixtureUri("bad-utf8.json")]);
  await app.waitFor("Configuration is not valid UTF-8");
});

test("multi-slice profile supports pause/resume and FPS/slice updates", async () => {
  const app = await open("./App.tsx", {
    platform: "windows",
    width: 560,
    height: 740,
  });

  await app.dropFiles("id:drop-root", [fixtureUri("large.json")]);

  await app.waitFor("large");
  await app.waitFor("LIVE");
  await app.waitFor("Pause");

  await app.press("Pause");
  await app.waitFor("PAUSED");
  await app.waitFor("Resume");

  await app.press("Resume");
  await app.waitFor("LIVE");

  await app.clear("label:FPS");
  await app.type("label:FPS", "120");
  await app.submit("label:FPS");
  expect(app.value("label:FPS")).toBe("60");

  await app.clear("label:Slice Size");
  await app.type("label:Slice Size", "50");
  await app.submit("label:Slice Size");
  expect(app.value("label:Slice Size")).toBe("100");

  await app.press("Stop");
  await app.waitFor("Drop a sing-box config here");
});
