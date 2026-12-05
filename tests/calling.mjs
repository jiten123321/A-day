/* The call and video buttons in the chat header, and the ring itself.

   These buttons were in the DOM, in the right place, and they worked — and
   nobody could find them, because whack-a-mole's scoring ring is also
   class="ring" and owned a bare rule setting opacity:0. The first two checks
   are here so that cannot come back. */
import { launch, mkPage, signIn, openHour, openGame, room, wait, suite, HOUR } from "./lib.mjs";
const s = suite("calling");
const b = await launch();

const withChat = async (door = "#doorYou", tag = "call") => {
  const p = await mkPage(b);
  await signIn(p, room(tag), door);
  await p.click("#chatLaunch");
  await wait(700);
  return p;
};

await s.step("both call buttons are painted, not merely present", async () => {
  const p = await withChat();
  const r = await p.evaluate(() => ["callVoice", "callVideo"].map(id => {
    const e = document.getElementById(id), st = getComputedStyle(e);
    return { id, op: st.opacity, vis: st.visibility,
             w: Math.round(e.getBoundingClientRect().width),
             name: (e.getAttribute("aria-label") || "").trim() }; }));
  await p.context().close();
  return [r.every(x => x.op === "1" && x.vis === "visible" && x.w > 20 && x.name),
          r.map(x => x.id + " op=" + x.op + ' "' + x.name + '"').join(" · ")];
});

await s.step("the icons draw ink, not an empty circle", async () => {
  const p = await withChat();
  const sizes = [];
  for(const id of ["#callVoice", "#callVideo"])
    sizes.push(id + " " + (await (await p.$(id)).screenshot()).length + "B");
  await p.context().close();
  /* a blank button compresses to almost nothing; an outline plus a glyph does not */
  return [sizes.every(x => parseInt(x.split(" ")[1]) > 400), sizes.join(", ")];
});

await s.step("pressing Call alone says to send the link first", async () => {
  const p = await withChat();
  await p.click("#callVoice"); await wait(1400);
  const shown = await p.isVisible("#callbar");
  const line = (await p.$eval("#callLine", e => e.textContent)).trim();
  await p.context().close();
  return [shown && /nobody else is here/i.test(line), '"' + line + '"'];
});

await s.step("the video button opens the same bar", async () => {
  const p = await withChat();
  await p.click("#callVideo"); await wait(1400);
  const shown = await p.isVisible("#callbar");
  await p.context().close();
  return [shown, "call bar visible: " + shown];
});

await s.step("with both of them here, Call rings the other one", async () => {
  const URL = room("ring");
  const A = await mkPage(b), B = await mkPage(b);
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  await A.click("#chatLaunch"); await wait(600);
  await A.click("#callVoice"); await wait(2200);
  const hers = await B.evaluate(() => ({
    bar: !document.getElementById("callbar").hidden,
    line: (document.getElementById("callLine") || {}).textContent.trim(),
    answer: !document.getElementById("callAnswer").hidden }));
  await A.context().close(); await B.context().close();
  return [hers.bar && hers.answer && /calling you/i.test(hers.line), JSON.stringify(hers)];
});

await s.step("the mole ring still starts invisible, scoped to its hole", async () => {
  const p = await mkPage(b);
  await signIn(p, room("mole"));
  await openHour(p, HOUR.arcade);
  await openGame(p, "Whack-a-mole");
  const r = await p.evaluate(() => {
    const ring = document.querySelector(".hole .ring");
    if(!ring) return { found: false };
    const st = getComputedStyle(ring);
    return { found: true, op: st.opacity, stroke: st.strokeWidth, box: st.transformBox }; });
  await p.context().close();
  return [r.found && r.op === "0" && r.stroke === "4px" && r.box === "fill-box", JSON.stringify(r)];
});

await b.close();
s.done();
