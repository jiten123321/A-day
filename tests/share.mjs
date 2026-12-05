/* Screen share, and the sound that has to come with it.

   getDisplayMedia is faked at the source so there is a real stream to send;
   everything after that — addTrack, the offer, ontrack, the unmuting — is the
   site's own code over a real peer connection. */
import { launch, mkPage, signIn, openHour, room, wait, suite, HOUR } from "./lib.mjs";
const s = suite("share");

/* a stream shaped like a shared tab. It has to RUN, not merely define a
   function: an init script that is only an arrow expression never fires, and
   the page quietly falls back to the browser's own fake capture — which has
   audio in it, so the no-sound case passes for the wrong reason. */
const FAKE = withAudio => `(() => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180;
    const g = cv.getContext('2d');
    setInterval(() => { g.fillStyle = (Date.now() / 100 | 0) % 2 ? '#234567' : '#abc567';
                        g.fillRect(0, 0, 320, 180); }, 100);
    const st = cv.captureStream(15);
    ${withAudio ? `const ac = new AudioContext(), o = ac.createOscillator(),
        d = ac.createMediaStreamDestination();
      o.connect(d); o.start(); st.addTrack(d.stream.getAudioTracks()[0]);` : ""}
    return st;
  };
})()`;

const pair = async withAudio => {
  const b = await launch();
  const URL = room("share");
  const A = await mkPage(b), B = await mkPage(b);        // A shares, B watches
  await A.addInitScript(FAKE(withAudio));
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, B]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  await wait(6000);                                      // offer, answer, tracks, play
  const watcher = await B.evaluate(() => {
    const body = document.querySelector("#stageBody");
    const v = body.querySelector("video"), scr = body.querySelector(".screen");
    const st = v.srcObject;
    return { stream: !!st, audio: st ? st.getAudioTracks().length : 0,
             video: st ? st.getVideoTracks().length : 0,
             muted: v.muted, paused: v.paused,
             needtap: scr.classList.contains("needtap") }; });
  const sharer = await A.evaluate(() => {
    const body = document.querySelector("#stageBody");
    return { note: (body.querySelector(".sharebar") || {}).textContent.trim().slice(0, 100),
             ownMuted: body.querySelector("video").muted }; });
  const errs = [...A._errs, ...B._errs];
  await b.close();
  return { watcher, sharer, errs };
};

await s.step("a share that carries sound arrives unmuted and playing", async () => {
  const r = await pair(true);
  return [r.watcher.stream && r.watcher.audio === 1 && r.watcher.video === 1
          && r.watcher.muted === false && r.watcher.paused === false && r.errs.length === 0,
          JSON.stringify(r.watcher) + (r.errs.length ? " · " + r.errs[0] : "")];
});

await s.step("the sharer never hears their own audio back", async () => {
  const r = await pair(true);
  return [r.sharer.ownMuted === true, "sharer's own video muted: " + r.sharer.ownMuted];
});

await s.step("a share with no sound in it tells the sharer so", async () => {
  const r = await pair(false);
  return [/Sharing without sound/i.test(r.sharer.note) && /tab audio/i.test(r.sharer.note),
          '"' + r.sharer.note + '"'];
});

await s.step("and a share with sound does not nag", async () => {
  const r = await pair(true);
  return [!/Sharing without sound/i.test(r.sharer.note), '"' + r.sharer.note + '"'];
});

s.done();
