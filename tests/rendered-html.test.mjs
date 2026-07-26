import assert from "node:assert/strict";
import test from "node:test";

async function renderHome() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the ready-to-play World Engine screen", async () => {
  const response = await renderHome();
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /<title>World Engine<\/title>/i);
  assert.match(html, /Vesper Station/);
  assert.match(html, /Write what you do or say/);
  assert.match(html, /Local demo/);
  assert.match(html, />NEXT</);
  assert.match(html, />SKIP</);
  assert.match(html, />Restart</);
  assert.doesNotMatch(html, /codex-preview/);
});
