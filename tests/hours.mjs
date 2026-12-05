/* Every hour of the day: does it open, does it error, is every control in it
   usable? */
import { launch, mkPage, signIn, openHour, room, wait, AUDIT, OVERFLOW, foldAudit, suite } from "./lib.mjs";
const s = suite("hours");
const b = await launch();
const p = await mkPage(b);
await signIn(p, room("hours"));

const titles = ["Coffee to start","Question roulette","The arcade games","Same order",
  "Ninety seconds to draw me","Memory match","Watch party","How well do you know me",
  "Truth or dare","One song each","The wish jar","Sunset, and a letter"];
const n = await p.$$eval("#hours .hour", x => x.length);

await s.step("the day has all twelve of its hours", async () =>
  [n === 12, n + " on the page"]);

for(let i = 0; i < n; i++){
  await s.step(titles[i] || ("hour " + i), async () => {
    p._errs.length = 0;
    await openHour(p, i);
    const on   = await p.isVisible("#stage.on");
    const body = (await p.$eval("#stageBody", e => e.innerText)).trim();
    const bad  = [];
    if(!on) bad.push("the stage did not open");
    if(body.length < 20) bad.push("the stage is empty");
    bad.push(...foldAudit(await p.evaluate(AUDIT)));
    bad.push(...(await p.evaluate(OVERFLOW)));
    bad.push(...p._errs);
    await p.evaluate(() => { const c = document.querySelector("#stage .close, #stageClose"); if(c) c.click(); });
    await wait(500);
    return [bad.length === 0, bad.length ? bad.join(" | ") : "opens clean"];
  });
}
await b.close();
s.done();
