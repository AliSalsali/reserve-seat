import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
test("holds are exclusive per date and persist until cancellation or review", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "jaygah-")),
    origin = "http://127.0.0.1:39127";
  const server = spawn(process.execPath, ["server.js"], {
    env: {
      ...process.env,
      DATA_DIR: dir,
      PORT: "39127",
      ADMIN_PASSWORD: "test-only",
    },
  });
  t.after(async () => {
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
    rmSync(dir, { recursive: true, force: true });
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("server unavailable");
    }),
  ]);
  function client() {
    let cookie = "";
    return async (action, params = {}) => {
      const r = await fetch(origin + "/api", {
        method: "POST",
        headers: { origin, cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...params }),
      });
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      return r.json();
    };
  }
  const first = client(),
    second = client(),
    admin = client(),
    e = (await first("load")).events.find((e) => e.days.length > 1);
  await second("load");
  await admin("load");
  const args = {
    event: e.id,
    rev: e.rev,
    day: e.days[0],
    seats: ["0-1"],
    name: "تست",
    phone: "09123456789",
    total: 1,
  };
  const held = await first("hold", args);
  assert.ok(held.id);
  assert.ok((await second("hold", args)).error);
  assert.ok((await second("hold", { ...args, day: e.days[1] })).id);
  assert.equal((await first("load")).mine[0].total, 800000);
  assert.ok((await second("cancel", held)).error);
  assert.ok(
    (
      await first("upload", {
        ...held,
        image:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      })
    ).ok,
  );
  assert.ok((await first("review", { ...held, state: "confirmed" })).error);
  assert.ok((await admin("login", { password: "test-only" })).ok);
  assert.ok((await admin("review", { ...held, state: "rejected" })).ok);
  assert.ok((await second("hold", args)).id);
});
