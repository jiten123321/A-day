#!/usr/bin/env node
/* One command for the lot.

   Starts a local wrangler, waits for it to answer, runs every suite ONE AT A
   TIME, and adds up the score. One at a time is not politeness: two Playwright
   suites racing for this machine's CPU starve each other and produce failures
   that are not real, which is worse than no test at all.

   QA_URL=https://... npm run qa   runs against something already up instead. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.QA_PORT || 8788;
const external = !!process.env.QA_URL;
const BASE = process.env.QA_URL || "http://localhost:" + PORT;

const ORDER = ["css", "gate", "hours", "games", "two", "phone", "calling", "share"];
const only = process.argv.slice(2).filter(a => !a.startsWith("-"));
const suites = (only.length ? only : ORDER).map(n => n.replace(/\.mjs$/, ""));

const up = async () => {
  try { const r = await fetch(BASE + "/", { signal: AbortSignal.timeout(2500) }); return r.ok; }
  catch { return false; }
};

let server = null;
if(!external){
  if(await up()) console.log("a server is already answering on " + BASE + " — using it\n");
  else {
    console.log("starting wrangler on port " + PORT + "…");
    server = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local"],
                   { cwd: join(here, ".."), stdio: "ignore", detached: false });
    const until = Date.now() + 60000;
    while(Date.now() < until && !(await up())) await new Promise(r => setTimeout(r, 1000));
    if(!(await up())){
      console.error("wrangler never answered on " + BASE);
      server.kill(); process.exit(1);
    }
    console.log("up\n");
  }
}

const run = name => new Promise(res => {
  const p = spawn(process.execPath, [join(here, name + ".mjs")],
                  { env: { ...process.env, QA_URL: BASE }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", d => out += d);
  p.stderr.on("data", d => out += d);
  p.on("close", code => res({ name, code, out: out.trimEnd() }));
});

const results = [];
for(const name of suites){
  process.stdout.write("── " + name + " ");
  const r = await run(name);
  const head = (r.out.split("\n")[0] || "").trim();
  console.log(r.code === 0 ? "· " + head : "· FAILED · " + head);
  if(r.code !== 0) console.log(r.out.split("\n").filter(l => /^\s+BAD/.test(l)).join("\n"));
  results.push(r);
}

if(server) try { process.kill(server.pid); } catch {}

const failed = results.filter(r => r.code !== 0);
const total = results.reduce((n, r) => n + (+(r.out.match(/^PASS (\d+)/m) || [0, 0])[1]), 0);
console.log("\n" + (failed.length
  ? failed.length + " suite(s) with findings: " + failed.map(r => r.name).join(", ")
  : "all clean — " + total + " checks across " + results.length + " suites"));
process.exit(failed.length ? 1 : 0);
