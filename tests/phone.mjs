/* A phone: 390x780, touch, the whole day. */
import { launch, mkPage, signIn, openHour, openGame, room, wait, suite, HOUR } from "./lib.mjs";
const s = suite("phone");
const b = await launch();
const p = await mkPage(b, { context: {
  viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
await signIn(p, room("phone"), "#doorHer");

const look = async label => {
  const r = await p.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > innerWidth + 1
      ? document.documentElement.scrollWidth + " > " + innerWidth : null,
    /* a fingertip is about 44px; under 28 is not reachable on purpose */
    tiny: [...document.querySelectorAll("button, a[href], input")]
      .filter(e => { const x = e.getBoundingClientRect();
        return x.width > 0 && x.height > 0 && (x.height < 28 || x.width < 28) && !e.closest("[hidden]"); })
      .map(e => { const x = e.getBoundingClientRect();
        return '"' + (e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 22) + '" '
               + Math.round(x.width) + "x" + Math.round(x.height); })
      .slice(0, 6)
  }));
  const bad = [];
  if(r.sideways) bad.push("the page scrolls sideways: " + r.sideways);
  if(r.tiny.length) bad.push("taps under 28px: " + r.tiny.join(", "));
  bad.push(...p._errs); p._errs.length = 0;
  await s.step(label, async () => [bad.length === 0, bad.length ? bad.join(" | ") : "fits"]);
};

await look("the landing page");
for(const [i, label] of [[HOUR.arcade,"the arcade"],[HOUR.watch,"the watch party"],
                         [HOUR.song,"one song each"],[HOUR.letter,"the letter"]]){
  await openHour(p, i);
  await look(label);
  if(i === HOUR.arcade){ await openGame(p, "Chess"); await look("chess on a phone"); }
  await p.evaluate(() => { const c = document.querySelector("#stage .close, #stageClose"); if(c) c.click(); });
  await wait(500);
}
await p.click("#chatLaunch"); await wait(800);
await look("the chat open");
await b.close();
s.done();
