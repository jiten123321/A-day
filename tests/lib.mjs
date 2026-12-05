/* Shared machinery for the QA suites.

   Every suite is a plain script that exports nothing and prints its own
   results; run.mjs starts a server, runs them one at a time and adds up the
   score. One at a time matters: two Playwright suites racing for this box's
   CPU starve each other and produce failures that are not real. */
import { chromium } from "playwright";

export const BASE = process.env.QA_URL || "http://localhost:8788";
export const wait = ms => new Promise(r => setTimeout(r, ms));

/* Wait for a thing to become true rather than for a number of milliseconds.
   A fixed sleep that is long enough on an idle machine is not long enough on
   a busy one, and a suite that fails only when the machine is loaded teaches
   you to ignore it. */
export const until = async (fn, ms = 9000, step = 150) => {
  const end = Date.now() + ms;
  for(;;){
    const v = await fn();
    if(v) return v;
    if(Date.now() > end) return v;
    await wait(step);
  }
};

/* a fresh room per check, so nothing inherits the last one's state */
export const room = tag => BASE + "/?r=qa" + tag + Date.now().toString(36);

/* ---- the scoreboard every suite prints ---- */
export const suite = name => {
  const ok = [], bad = [];
  return {
    async step(what, fn){
      try {
        const [pass, note] = await fn();
        (pass ? ok : bad).push(what + (note ? " :: " + note : ""));
      } catch(e){
        bad.push(what + " :: THREW " + String(e.message).split("\n")[0]);
      }
    },
    done(){
      console.log("PASS " + ok.length + "  FAIL " + bad.length);
      ok.forEach(x => console.log("  ok  " + x));
      bad.forEach(x => console.log("  BAD " + x));
      if(bad.length) process.exitCode = 1;
      return bad.length;
    },
    get failures(){ return bad.length; }
  };
};

/* ---- browsers ---- */
export const launch = (extra = []) => chromium.launch({ args: [
  "--use-fake-ui-for-media-stream",      // no permission dialog to click
  "--use-fake-device-for-media-stream",  // a camera and a microphone that exist
  ...extra
]});

export const mkPage = async (b, opts = {}) => {
  const c = await b.newContext(Object.assign(
    { viewport: { width: 1280, height: 950 }, permissions: ["microphone", "camera"] },
    opts.context || {}));
  const p = await c.newPage();
  p._errs = [];
  p.on("pageerror", e => p._errs.push("PAGE ERROR: " + e.message));
  p.on("console", m => {
    const t = m.text();
    if(m.type() === "error" && !/ERR_|404|favicon|Failed to load resource/i.test(t))
      p._errs.push("CONSOLE: " + t.slice(0, 160));
  });
  p.on("requestfailed", r => {
    const u = r.url();
    if(!/favicon|\/ice|googleapis|youtube/i.test(u)) p._errs.push("REQUEST FAILED: " + u.slice(0, 80));
  });
  return p;
};

/* ---- the way in ---- */
export const signIn = async (p, url, door = "#doorYou") => {
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await wait(400);
  await p.click(door);                                  // #doorHer or #doorYou
  await p.waitForSelector("#gate", { state: "detached", timeout: 20000 });
  await wait(1100);                                     // her door brings the lilies
};

/* a guest goes through the box the two doors hide */
export const signInAs = async (p, url, name) => {
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await wait(400);
  await p.evaluate(() => { const f = document.getElementById("gateForm"); if(f) f.hidden = false; });
  await p.fill("#gateName", name);
  await p.click("#gateGo");
  await p.waitForSelector("#gate", { state: "detached", timeout: 20000 });
  await wait(1100);
};

export const openHour = async (p, i) => {
  await p.evaluate(n => {
    const h = document.querySelectorAll("#hours .hour")[n];
    const b = h && h.querySelector("button.open");
    if(b) b.click();
  }, i);
  await wait(1800);
};
export const HOUR = { coffee:0, wheel:1, arcade:2, menu:3, draw:4, match:5,
                      watch:6, quiz:7, dare:8, song:9, jar:10, letter:11 };

export const openGame = async (p, name) => {
  await p.evaluate(n => {
    const t = [...document.querySelectorAll("#stageBody .tiles .tile")]
      .find(x => x.querySelector("strong") && x.querySelector("strong").textContent === n);
    if(t) t.click();
  }, name);
  await wait(1000);
};

/* press whatever this cabinet calls Start, and sit through the three-two-one */
export const startGame = async p => {
  const label = await p.evaluate(() => {
    const g = [...document.querySelectorAll("#stageBody .row button, .arcpanel button")]
      .find(x => /^(Start|Play|Again|Next round|Deal|New game|Roll)$/i.test(x.textContent.trim()));
    if(g){ g.click(); return g.textContent.trim(); }
    return null;
  });
  await wait(label ? 3800 : 600);
  return label;
};

/* =======================================================================
   The audit that would have caught the call buttons.

   They were in the chat header, in the right place, and they worked — a
   click landed and opened the call bar. They were drawn at opacity 0,
   because whack-a-mole's scoring ring is also class="ring" and owned a bare
   rule. Nothing that only clicks things would ever have noticed.
   ======================================================================= */
export const AUDIT = `(() => {
  const SEL = 'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])';
  const out = [];
  const over = [...document.querySelectorAll('#stage.on, .chatbox.on, .lightbox, .gate')]
                 .filter(o => getComputedStyle(o).display !== 'none');
  for(const e of document.querySelectorAll(SEL)){
    if(e.closest('[hidden]') || e.hidden) continue;
    /* behind an open overlay is not a bug, it is what an overlay is for */
    if(over.length && !over.some(o => o.contains(e))) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if(s.display === 'none' || (!e.offsetParent && s.position !== 'fixed')) continue;
    const bad = [];
    if(parseFloat(s.opacity) < 0.15) bad.push('opacity ' + s.opacity);
    if(s.visibility === 'hidden') bad.push('visibility:hidden');
    if(r.width < 8 || r.height < 8) bad.push('size ' + Math.round(r.width) + 'x' + Math.round(r.height));
    const name = (e.getAttribute('aria-label') || e.title || e.textContent || e.value || '').trim();
    if(!name) bad.push('no accessible name');
    if(r.width > 8 && r.height > 8 && !e.disabled){
      const cx = r.left + r.width/2, cy = r.top + r.height/2;
      if(cx > 0 && cy > 0 && cx < innerWidth && cy < innerHeight){
        const hit = document.elementFromPoint(cx, cy);
        if(hit && hit !== e && !e.contains(hit) && !hit.contains(e))
          bad.push('covered by ' + hit.tagName.toLowerCase()
                   + (typeof hit.className === 'string' && hit.className
                      ? '.' + hit.className.split(' ')[0] : ''));
      }
    }
    if(bad.length) out.push({
      tag: e.tagName.toLowerCase(), id: e.id || '',
      cls: (typeof e.className === 'string' ? e.className : '').slice(0,40),
      text: ((e.textContent||'').trim() || e.getAttribute('aria-label') || '').slice(0,30),
      html: e.outerHTML.slice(0,110), bad
    });
  }
  return out;
})()`;

/* one line per kind of problem, not one per element */
export const foldAudit = ctrls => {
  const g = {};
  ctrls.forEach(c => {
    const k = (c.id ? "#" + c.id : "." + (c.cls || c.tag)) + " — " + c.bad.join("; ");
    g[k] = g[k] || { n: 0, html: c.html };
    g[k].n++;
  });
  return Object.keys(g).map(k => "control " + k + (g[k].n > 1 ? " ×" + g[k].n : "") + "  " + g[k].html);
};

/* text clipped inside its own box, and anything pushing the page sideways */
export const OVERFLOW = `(() => {
  const out = [];
  if(document.documentElement.scrollWidth > innerWidth + 1)
    out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
  for(const e of document.querySelectorAll('#stageBody *, .chatbox *')){
    const s = getComputedStyle(e);
    if(s.overflow !== 'visible' && s.overflow !== '') continue;
    if(e.scrollWidth > e.clientWidth + 8 && e.clientWidth > 0 && e.children.length === 0)
      out.push((e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className.split(' ')[0] : ''))
               + ' clips its text: ' + e.scrollWidth + ' > ' + e.clientWidth
               + ' ["' + (e.textContent||'').trim().slice(0,40) + '"]');
  }
  return out.slice(0, 12);
})()`;
