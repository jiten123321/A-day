/* The premise of the whole site: whatever one of them opens, the other sees. */
import { launch, mkPage, signIn, openHour, openGame, room, wait, until, suite, HOUR } from "./lib.mjs";
const s = suite("two");
const b = await launch();
const URL = room("two");
const A = await mkPage(b), B = await mkPage(b);          // A is him, B is her
await signIn(A, URL, "#doorYou");
await signIn(B, URL, "#doorHer");
await wait(1800);

await s.step("both tabs see each other in the room", async () => {
  const his  = await A.$eval("#peerList", e => e.textContent);
  const hers = await B.$eval("#peerList", e => e.textContent);
  return [/Anu/.test(his) && /Jiten/.test(hers),
          'his: "' + his.trim() + '" · hers: "' + hers.trim() + '"'];
});

await s.step("an hour he opens opens on her side too", async () => {
  await openHour(A, HOUR.wheel);
  await wait(900);
  const open = await B.isVisible("#stage.on");
  const what = await B.evaluate(() => (document.querySelector("#stageBody") || {}).innerText || "");
  return [open && /spin|roulette|question/i.test(what), "her stage opened: " + open];
});

await s.step("a message crosses", async () => {
  await A.click("#chatLaunch"); await wait(500);
  const text = "qa " + Date.now().toString(36);
  await A.fill("#chatInput", text);
  await A.press("#chatInput", "Enter");
  await wait(1600);
  const hers = await B.evaluate(() => (document.querySelector("#msgs") || {}).innerText || "");
  return [hers.includes(text), hers.includes(text) ? "she got it" : "not on her side"];
});

await s.step("her closed chat shows how many she has missed", async () => {
  const n = await B.$eval("#chatCount", e => e.textContent.trim());
  return [n !== "" && n !== "0", 'badge reads "' + n + '"'];
});

await s.step("a hug he sends lands on her screen", async () => {
  await A.evaluate(() => { const c = document.querySelector(".chatbox .close"); if(c) c.click(); });
  await wait(400);
  await A.click("#hugLaunch");
  const there = await until(() => B.evaluate(() => !!document.querySelector(".hugscene")));
  return [there, "hug on her screen: " + there];
});

await s.step("one board, and both of them agree about it", async () => {
  for(const p of [A, B]) await openHour(p, HOUR.arcade);
  for(const p of [A, B]) await openGame(p, "Tic tac toe");
  /* the board has to exist before it can be read, and on a loaded machine
     that is later than any fixed sleep worth writing */
  for(const p of [A, B])
    await until(() => p.evaluate(() => document.querySelectorAll(".tcell").length === 9));
  /* ttt.turn starts on "her", so his cells should be locked */
  const lockedForHim = await A.$eval(".tcell:nth-child(5)", e => e.disabled);
  await B.evaluate(() => { const c = document.querySelectorAll(".tcell")[4]; if(c) c.click(); });
  const marks = p => p.$$eval(".tcell", n => n.map(x => x.textContent.trim()).join("|"));
  await until(async () => (await marks(B)).replace(/\|/g, "").length > 0);
  const his = await marks(A), hers = await marks(B);
  return [his === hers && his.replace(/\|/g, "").length > 0 && lockedForHim,
          "his " + his + " · hers " + hers + " · his cells locked on her turn: " + lockedForHim];
});

await s.step("the seats hold: he drives his figure, she hers", async () => {
  for(const p of [A, B]) await openGame(p, "Best of three");
  await until(() => A.evaluate(() => typeof femaleAt === "function"));
  const his  = await A.evaluate(() => ({ side: mySide(), she: femaleAt(mySide()) }));
  const hers = await B.evaluate(() => ({ side: mySide(), she: femaleAt(mySide()) }));
  return [his.side === "you" && his.she === false && hers.side === "her" && hers.she === true,
          JSON.stringify([his, hers])];
});

await s.step("each of them is one colour, the same on both screens", async () => {
  /* Where a line sits is about who is reading it; what colour it is should be
     about who wrote it. These used to be the same rule, so the same person
     came out rose on one screen and marigold on the other. */
  const seen = p => p.$$eval(".bubble", n => n.map(x => ({
    side: x.classList.contains("her") ? "her" : x.classList.contains("you") ? "you" : "guest",
    align: x.classList.contains("mine") ? "right" : "left",
    bg: getComputedStyle(x).backgroundColor })));
  for(const p of [A, B]){ await p.click("#chatLaunch"); await wait(400); }
  await B.fill("#chatInput", "hers"); await B.press("#chatInput", "Enter");
  await until(async () => (await seen(A)).length >= 2);
  const his = await seen(A), hers = await seen(B);
  const colourOf = (rows, side) => (rows.find(r => r.side === side) || {}).bg;
  const same = ["her", "you"].every(x => colourOf(his, x) && colourOf(his, x) === colourOf(hers, x));
  const differ = colourOf(his, "her") !== colourOf(his, "you");
  /* and the sides still flip, because that part was right */
  const flipped = his.every((r, i) => r.align !== hers[i].align);
  return [same && differ && flipped,
          "her " + colourOf(his, "her") + " · his " + colourOf(his, "you")
          + " · same on both screens: " + same + " · sides still flip: " + flipped];
});

await s.step("no errors on either side through any of that", async () => {
  const all = [...A._errs, ...B._errs];
  return [all.length === 0, all.length ? all.slice(0, 4).join(" | ") : "clean"];
});

await b.close();
s.done();
