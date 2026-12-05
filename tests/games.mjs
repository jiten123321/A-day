/* Every cabinet: does it open, draw something, and survive a press? */
import { launch, mkPage, signIn, openHour, openGame, startGame, room,
         AUDIT, foldAudit, suite, HOUR } from "./lib.mjs";
const s = suite("games");
const b = await launch();
const p = await mkPage(b);
await signIn(p, room("games"));
await openHour(p, HOUR.arcade);

const names = await p.$$eval("#stageBody .tiles .tile strong", n => n.map(x => x.textContent));
await s.step("twenty-two cabinets on the shelf", async () =>
  [names.length === 22, names.length + " listed"]);

for(const name of names){
  await s.step(name, async () => {
    p._errs.length = 0;
    await openGame(p, name);
    const started = await startGame(p);
    const shape = await p.evaluate(() => {
      const cab = document.querySelector(".arcstage");
      if(!cab) return { none: true };
      const cv = cab.querySelector("canvas");
      const cells = cab.querySelectorAll(".sq,.slsq,.tcell,.lc,.hole,.mcard,.opt,.key,.cell").length;
      let lit = 0;
      if(cv){
        try {
          const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
          const first = [d[0], d[1], d[2]].join();
          for(let i = 0; i < d.length; i += 4)
            if([d[i], d[i+1], d[i+2]].join() !== first) lit++;
        } catch(e){ lit = -1; }
      }
      return { canvas: !!cv, w: cv ? cv.width : 0, h: cv ? cv.height : 0,
               lit, cells, text: (cab.innerText || "").trim() };
    });
    const bad = [];
    if(shape.none) bad.push("no cabinet rendered");
    else {
      /* a word game draws words, not pixels — text counts as drawn */
      const drew = (shape.canvas && shape.lit > 40) || shape.cells > 0 || shape.text.length > 15;
      if(!drew) bad.push("nothing drawn (canvas " + shape.w + "x" + shape.h
                         + ", lit " + shape.lit + ", cells " + shape.cells + ")");
    }
    bad.push(...foldAudit(await p.evaluate(AUDIT)));
    bad.push(...p._errs);
    const how = shape.canvas ? ("canvas " + shape.w + "x" + shape.h + ", " + shape.lit + " px lit")
                             : (shape.cells + " cells");
    return [bad.length === 0, bad.length ? bad.join(" | ")
            : ((started ? 'started via "' + started + '" · ' : "") + how)];
  });
}
await b.close();
s.done();
