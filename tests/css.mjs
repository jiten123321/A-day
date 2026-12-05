/* A bare `.foo { opacity: 0 }` applies to every .foo on the page, including
   one in a component that has never heard of it. That is how whack-a-mole's
   scoring ring painted the chat's call buttons invisible, and how chess's
   bare `.sq` nearly ate the snakes-and-ladders board.

   This is a static read of the stylesheet. It fails only on the shape that
   actually bit: a bare single-class rule setting opacity or visibility, on a
   class used in more than one place. Everything else it merely counts. */
import { readFileSync } from "node:fs";
import { suite } from "./lib.mjs";
const s = suite("css");

const src = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = [...src.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n")
              .replace(/\/\*[\s\S]*?\*\//g, "");

const HIDES = ["opacity", "visibility", "display"];
const bare = new Map();
for(const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  const sel = m[1].trim();
  if(!sel || sel.startsWith("@") || /^\d|%$/.test(sel)) continue;
  for(const one of sel.split(",")){
    const t = one.trim();
    if(!/^\.[A-Za-z][\w-]*$/.test(t)) continue;          // exactly one class, nothing else
    const cls = t.slice(1);
    const props = m[2].split(";").map(x => x.split(":")[0].trim().toLowerCase());
    const hiding = props.filter(p => HIDES.includes(p) &&
      new RegExp(p + "\\s*:\\s*(0|none|hidden)\\b").test(m[2]));
    if(!hiding.length) continue;
    if(!bare.has(cls)) bare.set(cls, new Set());
    hiding.forEach(p => bare.get(cls).add(p));
  }
}

/* How many separate places apply this class. The token has to stand alone in
   the class list — \b would count "stage-head" as a use of "stage" — but it
   must still match class="ring" with nothing either side of it, which is how
   the call buttons were written. Checked both ways against the commit that
   had the bug. */
const esc = c => c.replace(/[-]/g, "\\-");
const uses = cls => {
  const t = esc(cls);
  return [
    new RegExp('class="(?:[^"]*\\s)?' + t + '(?:\\s[^"]*)?"', "g"),
    new RegExp('el\\((?:"[^"]*"|null),\\s*"(?:[^"]*\\s)?' + t + '(?:\\s[^"]*)?"', "g"),
    new RegExp('classList\\.(?:add|toggle|remove)\\(\\s*"' + cls + '"', "g"),
    new RegExp('className\\s*=\\s*"(?:[^"]*\\s)?' + t + '(?:\\s[^"]*)?"', "g")
  ].reduce((n, p) => n + (src.match(p) || []).length, 0);
};

/* Classes a single component applies more than once on purpose. Each one is
   a deliberate exception, not a backlog: if something new shows up below,
   look at it rather than adding it here. */
const OWN = new Set([
  "door-back"   // one per door, and there are two doors — same component twice
]);

const risky = [...bare.entries()]
  .map(([cls, props]) => ({ cls, props: [...props].join(","), n: uses(cls) }))
  .filter(r => r.n > 1 && !OWN.has(r.cls))
  .sort((a, b) => b.n - a.n);

await s.step("no bare class rule hides something it does not own", async () =>
  [risky.length === 0,
   risky.length
     ? risky.map(r => "." + r.cls + " sets " + r.props + " and is applied in " + r.n + " places")
            .join(" | ")
     : bare.size + " bare hiding rules, none of them shared"]);

s.done();
