/* The two doors, the lilies, and the words on the way in. */
import { launch, mkPage, signIn, signInAs, openHour, room, wait, suite, HOUR } from "./lib.mjs";
const s = suite("gate");
const b = await launch();

await s.step("the gate is two doors and nothing else", async () => {
  const p = await mkPage(b);
  await p.goto(room("gate"), { waitUntil: "domcontentloaded" }); await wait(400);
  const names = await p.$$eval(".doors .door .door-name", n => n.map(x => x.textContent));
  const marks = await p.$$eval(".doors .door .door-mark", n => n.map(x => x.textContent));
  const formShown = await p.isVisible("#gateName");
  const extras = await p.$$eval(".door-sub, .gate-else, .linky", n => n.length);
  const words = (await p.$eval(".gate-inner", e => e.innerText)).replace(/\s+/g, " ").trim();
  await p.context().close();
  return [names.join("/") === "Anu/Jiten" && marks.join("/") === "A/J"
          && !formShown && extras === 0 && !/(her|his) side of it|Neither of us/i.test(words),
          names.join("/") + " · " + marks.join("/") + ' · "' + words + '"'];
});

for(const [door, who, other, she] of [["#doorHer","Anu","Jiten",true],["#doorYou","Jiten","Anu",false]]){
  await s.step(who + "'s door seats " + who + " and names " + other, async () => {
    const p = await mkPage(b);
    await signIn(p, room("g" + who), door);
    const r = await p.evaluate(() => ({ name: ME.name, side: ME.side, mine: mySide(),
                                        she: femaleAt(mySide()),
                                        hero: document.querySelector("#heroSub").textContent.trim() }));
    await p.context().close();
    return [r.name === who && r.mine === (she ? "her" : "you") && r.she === she
            && r.hero.includes("Hello " + who) && r.hero.includes(other + " sees")
            && !/\bshe sees\b/.test(r.hero), JSON.stringify(r)];
  });
}

await s.step("two lilies, six tepals each, with stamens on them", async () => {
  const p = await mkPage(b);
  await p.goto(room("lily"), { waitUntil: "domcontentloaded" }); await wait(400);
  await p.click("#doorHer"); await wait(2500);
  const r = await p.evaluate(() => ({
    label: document.querySelector(".bloomart").getAttribute("aria-label"),
    heads: document.querySelectorAll(".bloom .head").length,
    tepals: document.querySelectorAll(".bloom .tepal").length,
    anthers: document.querySelectorAll(".bloom .anther").length,
    veins: document.querySelectorAll(".bloom .vein").length,
    freckles: document.querySelectorAll(".bloom .freckle").length,
    leaves: document.querySelectorAll(".bloom .leaf").length,
    roseParts: document.querySelectorAll(".bloom .petal, .bloom .core, .bloom .curl").length,
    line: document.querySelector(".bloom-line").textContent }));
  await p.waitForSelector("#gate", { state: "detached", timeout: 20000 });
  await p.context().close();
  return [r.label === "Two lilies" && r.heads === 2 && r.tepals === 12 && r.anthers === 12
          && r.veins === 12 && r.freckles === 36 && r.leaves === 4 && r.roseParts === 0
          && r.line === "For you, Anu.", JSON.stringify(r)];
});

await s.step("every tepal is painted, not a zero-size path", async () => {
  const p = await mkPage(b);
  await p.goto(room("lily2"), { waitUntil: "domcontentloaded" }); await wait(400);
  await p.click("#doorHer"); await wait(2600);
  const r = await p.evaluate(() => [...document.querySelectorAll(".bloom .tepal")].map(e => {
    const bb = e.getBoundingClientRect(), st = getComputedStyle(e);
    return { w: Math.round(bb.width), h: Math.round(bb.height), fill: st.fill, op: st.opacity }; }));
  await p.waitForSelector("#gate", { state: "detached", timeout: 20000 });
  await p.context().close();
  return [r.every(x => x.w > 6 && x.h > 6 && x.op !== "0" && x.fill !== "none"),
          r.length + " tepals, smallest " + Math.min(...r.map(x => x.w)) + "x"
          + Math.min(...r.map(x => x.h)) + "px"];
});

await s.step("the flowers unfold rather than appearing whole", async () => {
  const p = await mkPage(b);
  await p.goto(room("lily3"), { waitUntil: "domcontentloaded" }); await wait(400);
  await p.click("#doorHer"); await wait(300);
  const shut = await p.evaluate(() => getComputedStyle(document.querySelector(".bloom .head")).transform);
  await wait(2100);
  const open = await p.evaluate(() => getComputedStyle(document.querySelector(".bloom .head")).transform);
  await p.waitForSelector("#gate", { state: "detached", timeout: 20000 });
  await p.context().close();
  return [shut !== open && shut !== "none", "closed " + shut.slice(0, 26) + " … open " + open.slice(0, 26)];
});

await s.step("he goes straight in; the lilies are hers", async () => {
  const p = await mkPage(b);
  const t0 = Date.now();
  await signIn(p, room("fast"), "#doorYou");
  const took = Date.now() - t0;
  await p.context().close();
  return [took < 3000, took + "ms to the day"];
});

await s.step("a stranger is a guest, not mistaken for either of them", async () => {
  const p = await mkPage(b);
  await signInAs(p, room("guest"), "Sam");
  const r = await p.evaluate(() => ({ name: ME.name, side: ME.side,
                                      hero: document.querySelector("#heroSub").textContent.trim() }));
  await p.context().close();
  return [r.side === "guest" && r.name === "Sam" && /stay/.test(r.hero), JSON.stringify(r)];
});

await s.step("the arcade card promises the number of games it has", async () => {
  const p = await mkPage(b);
  await signIn(p, room("count"));
  const line = await p.evaluate(() =>
    (document.querySelectorAll("#hours .hour")[2].querySelector("p") || {}).textContent || "");
  await openHour(p, HOUR.arcade);
  const n = await p.$$eval("#stageBody .tiles .tile", x => x.length);
  await p.context().close();
  const word = { 12: "Twelve", 22: "Twenty-two" }[n] || String(n);
  return [line.includes(word), 'card says "' + line.trim() + '" · shelf holds ' + n];
});

await b.close();
s.done();
