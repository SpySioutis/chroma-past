import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function unusedPort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

for (const configured of [true, false]) {
  test(`colorization uses ${configured ? "the configured interpreter" : "python3 by default"}`, {
    skip: !configured && process.platform === "win32",
  }, async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "chromapast interpreter "));
    const script = path.join(dir, "colorize mock.cjs");
    const log = path.join(dir, "invoked");
    let child;
    try {
      await writeFile(script, `
        const fs = require("node:fs");
        fs.writeFileSync(process.env.TEST_INTERPRETER_LOG, "invoked");
        fs.writeFileSync(process.argv[3], "image");
        console.log("ENGINE:ddcolor");
      `);
      if (!configured) await symlink(process.execPath, path.join(dir, "python3"));
      const port = await unusedPort();
      const env = {
        ...process.env,
        PORT: String(port),
        COLORIZE_PY: script,
        TEST_INTERPRETER_LOG: log,
        PATH: `${dir}${path.delimiter}${process.env.PATH}`,
      };
      if (configured) env.COLORIZE_PYTHON = process.execPath;
      else delete env.COLORIZE_PYTHON;
      child = spawn(process.execPath, [path.join(backend, "dist", "index.js")], {
        cwd: backend,
        env,
        stdio: "ignore",
      });

      const base = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        try {
          ready = (await fetch(`${base}/api/health`)).ok;
          if (ready) break;
        } catch {
          if (child.exitCode !== null) throw new Error(`Backend exited: ${child.exitCode}`);
        }
        await delay(100);
      }
      assert.ok(ready, "Backend did not start");
      const form = new FormData();
      form.append("image", new Blob(["input"], { type: "image/png" }), "input.png");
      const response = await fetch(`${base}/api/colorize`, { method: "POST", body: form });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        image: "data:image/jpeg;base64,aW1hZ2U=",
        engine: "ddcolor",
      });
      assert.equal(await readFile(log, "utf8"), "invoked");
    } finally {
      if (child && child.exitCode === null && child.signalCode === null) {
        child.kill();
        await once(child, "exit");
      }
      await rm(dir, { recursive: true, force: true });
    }
  });
}
