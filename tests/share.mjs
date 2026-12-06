/* Screen share, and the sound that has to come with it.

   getDisplayMedia is faked at the source so there is a real stream to send;
   everything after that — addTrack, the offer, ontrack, the unmuting — is the
   site's own code over a real peer connection. */
import { launch, mkPage, signIn, openHour, room, wait, until, suite, HOUR } from "./lib.mjs";
const s = suite("share");

/* a stream shaped like a shared tab. It has to RUN, not merely define a
   function: an init script that is only an arrow expression never fires, and
   the page quietly falls back to the browser's own fake capture — which has
   audio in it, so the no-sound case passes for the wrong reason. */
const FAKE = (withAudio, surface = "browser", w = 1600, h = 900) => `(() => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const cv = document.createElement('canvas'); cv.width = ${w}; cv.height = ${h};
    const g = cv.getContext('2d');
    setInterval(() => { g.fillStyle = (Date.now() / 100 | 0) % 2 ? '#234567' : '#abc567';
                        g.fillRect(0, 0, ${w}, ${h}); }, 100);
    const st = cv.captureStream(15);
    /* a real capture reports what was picked; ours has to as well */
    const vt = st.getVideoTracks()[0], gs = vt.getSettings.bind(vt);
    vt.getSettings = () => Object.assign({}, gs(), { displaySurface: '${surface}',
                                                     width: ${w}, height: ${h} });
    ${withAudio ? `const ac = new AudioContext(), o = ac.createOscillator(),
        d = ac.createMediaStreamDestination();
      o.connect(d); o.start(); st.addTrack(d.stream.getAudioTracks()[0]);` : ""}
    return st;
  };
})()`;

/* One browser for the whole suite. Nine separate launches, each with two
   contexts of its own, took this suite past thirty minutes and it stopped
   finishing at all — and a suite that cannot finish is worse than no suite,
   because nobody ever sees what it found. Contexts are cheap; browsers are
   not. */
const BROWSER = await launch();
/* shut the pages, keep the browser */
const closeAll = async b => {
  for(const c of b.contexts()) { try { await c.close(); } catch(e){} }
};

const pair = async (withAudio, surface = "browser") => {
  const b = BROWSER;
  const URL = room("share");
  const A = await mkPage(b), B = await mkPage(b);        // A shares, B watches
  await A.addInitScript(FAKE(withAudio, surface));
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, B]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  /* offer, answer, tracks, play — which takes about a second on a good day
     and six on a loaded machine, so wait for the thing rather than the time */
  await until(() => B.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return !!(v && v.srcObject && v.srcObject.getVideoTracks().length); }), 15000);
  await wait(900);                                       // let applySound settle
  const watcher = await B.evaluate(() => {
    const body = document.querySelector("#stageBody");
    const v = body.querySelector("video"), scr = body.querySelector(".screen");
    const st = v.srcObject;
    return { stream: !!st, audio: st ? st.getAudioTracks().length : 0,
             video: st ? st.getVideoTracks().length : 0,
             muted: v.muted, paused: v.paused,
             needtap: scr.classList.contains("needtap"),
             note: (body.querySelector(".sharebar") || {}).textContent.trim() }; });
  const sharer = await A.evaluate(() => {
    const body = document.querySelector("#stageBody");
    const mx = body.querySelector(".maxbtn");
    return { note: (body.querySelector(".sharebar") || {}).textContent.trim().slice(0, 120),
             ownMuted: body.querySelector("video").muted,
             maxTitle: mx ? mx.title : null,
             maxOff: mx ? mx.classList.contains("off") : null,
             cinemaAfterPress: null }; });
  const errs = [...A._errs, ...B._errs];
  await closeAll(b);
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

/* Silence has more than one cause, and the watcher has to be told which one
   it is — otherwise "no sound" is a mystery on both ends of the line. */
await s.step("the watching side is told it has sound", async () => {
  const r = await pair(true);
  return [/with sound/i.test(r.watcher.note), '"' + r.watcher.note + '"'];
});

await s.step("and told when the share had no sound in it to begin with", async () => {
  const r = await pair(false);
  return [/no sound in it/i.test(r.watcher.note) && /tab audio/i.test(r.watcher.note),
          '"' + r.watcher.note + '"'];
});

/* He could only share a whole screen, and that is the root of both symptoms:
   a monitor cannot carry sound, and filling this screen with a picture of
   this screen is a feedback loop that reads as the app hanging. */
await s.step("sharing a whole screen says why there is no sound", async () => {
  const r = await pair(false, "monitor");
  return [/whole screen/i.test(r.sharer.note) && /only <?b?>?a tab|only a tab/i.test(r.sharer.note),
          '"' + r.sharer.note + '"'];
});

await s.step("sharing a window says the same", async () => {
  const r = await pair(false, "window");
  return [/a window/i.test(r.sharer.note), '"' + r.sharer.note + '"'];
});

await s.step("the sharer of a whole screen cannot fill the screen with it", async () => {
  const b2 = BROWSER;
  const URL = room("mirror");
  const A = await mkPage(b2);
  await A.addInitScript(FAKE(false, "monitor"));
  await signIn(A, URL, "#doorYou");
  await openHour(A, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  await until(() => A.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return !!(v && v.srcObject && v.srcObject.getVideoTracks().length); }), 12000);
  await A.evaluate(() => { const m = document.querySelector("#stageBody .maxbtn"); if(m) m.click(); });
  await wait(800);
  const r = await A.evaluate(() => ({
    cinema: document.querySelector("#stageBody .room").classList.contains("cinema"),
    full: !!document.fullscreenElement,
    note: document.querySelector("#stageBody .sharebar").textContent.trim(),
    title: document.querySelector("#stageBody .maxbtn").title }));
  const errs = A._errs.slice();
  await closeAll(b2);
  return [!r.cinema && !r.full && /feeds back on itself/i.test(r.note)
          && /Can't fill the screen/i.test(r.title) && errs.length === 0,
          "cinema=" + r.cinema + " fullscreen=" + r.full + ' · "' + r.note.slice(0, 120) + '"'
          + (errs.length ? " · " + errs[0] : "")];
});

await s.step("sharing a tab still fills the screen normally", async () => {
  const b2 = BROWSER;
  const URL = room("tabmax");
  const A = await mkPage(b2);
  await A.addInitScript(FAKE(true, "browser"));
  await signIn(A, URL, "#doorYou");
  await openHour(A, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  await until(() => A.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return !!(v && v.srcObject && v.srcObject.getVideoTracks().length); }), 12000);
  await A.evaluate(() => { const m = document.querySelector("#stageBody .maxbtn"); if(m) m.click(); });
  await wait(800);
  const cinema = await A.evaluate(() =>
    document.querySelector("#stageBody .room").classList.contains("cinema"));
  const errs = A._errs.slice();
  await closeAll(b2);
  return [cinema && errs.length === 0, "cinema: " + cinema + (errs.length ? " · " + errs[0] : "")];
});

/* Safari can share a screen and can never send sound with it. Telling a
   Safari user to tick "Also share tab audio" sends them hunting for a
   checkbox that does not exist in their browser. */
/* Only Chrome and Edge, sharing a tab, with the box ticked, send any sound.
   Safari and Firefox can both share a screen and neither can carry audio on
   a Mac — and neither picker has the checkbox the generic advice names, so
   each needs telling the truth about itself rather than being sent hunting. */
const UA = {
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 "
        + "(KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:122.0) Gecko/20100101 Firefox/122.0"
};

const shareAs = async (ua, surface) => {
  const b2 = BROWSER;
  const A = await mkPage(b2);
  if(ua) await A.addInitScript(
    `Object.defineProperty(navigator, 'userAgent', { get: () => ${JSON.stringify(ua)} });`);
  await A.addInitScript(FAKE(false, surface));
  await signIn(A, room("ua"), "#doorYou");
  await openHour(A, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  const note = await until(async () => {
    const t = await A.evaluate(() =>
      document.querySelector("#stageBody .sharebar").textContent.trim());
    return t && !/Pick the tab/i.test(t) ? t : null; }, 12000);
  await closeAll(b2);
  return note;
};

for(const [name, ua] of [["Safari", UA.safari], ["Firefox", UA.firefox]]){
  await s.step(name + " is told its screen share cannot carry sound on a Mac", async () => {
    const note = await shareAs(ua, "monitor");
    return [new RegExp(name + " cannot send sound", "i").test(note)
            && /Chrome or Edge/i.test(note)
            && !/only <?b?>?a tab can/i.test(note),
            '"' + note.slice(0, 120) + '"'];
  });
}

await s.step("and Chrome is told neither of those things", async () => {
  const r = await pair(false, "monitor");
  return [!/Safari|Firefox/i.test(r.sharer.note) && /whole screen/i.test(r.sharer.note),
          '"' + r.sharer.note.slice(0, 90) + '"'];
});

/* "The quality dropped" is a feeling until it is a number. */
await s.step("a live share reports the size it is actually sending", async () => {
  const b2 = BROWSER;
  const URL = room("qual");
  const A = await mkPage(b2), B = await mkPage(b2);
  await A.addInitScript(FAKE(true, "browser", 1600, 900));
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, B]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  /* readQual runs on a 4s timer and needs two samples */
  const read = p => p.evaluate(() => {
    const q = document.querySelector("#stageBody .qbar");
    return q && !q.hidden ? q.textContent.trim() : ""; });
  const his = await until(async () => (await read(A)).match(/\d+×\d+/) ? await read(A) : null, 20000);
  const hers = await until(async () => (await read(B)).match(/\d+×\d+/) ? await read(B) : null, 20000);
  await closeAll(b2);
  return [/\d+×\d+/.test(his || "") && /\d+×\d+/.test(hers || ""),
          'sharer: "' + (his || "(nothing)") + '" · watcher: "' + (hers || "(nothing)") + '"'];
});

await s.step("a tab too small to be worth sharing says so", async () => {
  const b2 = BROWSER;
  const URL = room("small");
  const A = await mkPage(b2), B = await mkPage(b2);
  await A.addInitScript(FAKE(true, "browser", 640, 360));
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, B]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  const note = await until(async () => {
    const q = await A.evaluate(() => { const e = document.querySelector("#stageBody .qbar");
      return e && !e.hidden ? e.textContent.trim() : ""; });
    return /window bigger|×/.test(q) ? q : null; }, 20000);
  await closeAll(b2);
  return [/make the window bigger/i.test(note || ""), '"' + (note || "(nothing)") + '"'];
});

/* Nothing chose a codec before, so it took Chrome's default — VP8, which
   smears on a screen at any bitrate. The picture being grainy at a size that
   should look fine is a codec problem, so the readout names it. */
await s.step("the share negotiates VP9 rather than falling back to VP8", async () => {
  const b2 = BROWSER;
  const URL = room("codec");
  const A = await mkPage(b2), B = await mkPage(b2);
  await A.addInitScript(FAKE(true, "browser", 1280, 720));
  /* catch the offer on its way out, without the page knowing */
  await A.addInitScript(`(() => {
    const set = RTCPeerConnection.prototype.setLocalDescription;
    RTCPeerConnection.prototype.setLocalDescription = function(d){
      if(d && d.type === 'offer' && d.sdp && /m=video/.test(d.sdp)) window.__qaSdp = d.sdp;
      return set.apply(this, arguments);
    };
  })()`);
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, B]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  /* Read the offer the page actually sent, not a label the page wrote about
     itself. The first payload type on the m=video line is what it is asking
     for ahead of everything else. */
  const used = await until(() => A.evaluate(() => {
    const sdp = window.__qaSdp;
    if(!sdp) return null;
    const m = sdp.split(/\r?\n/).find(l => l.startsWith("m=video"));
    if(!m) return null;
    const first = m.trim().split(/\s+/)[3];
    const map = sdp.split(/\r?\n/).find(l => l.startsWith("a=rtpmap:" + first + " "));
    return map ? map.split(" ")[1].split("/")[0] : null;
  }), 20000);
  const shown = await A.evaluate(() => { const q = document.querySelector("#stageBody .qbar");
    return q && !q.hidden ? q.textContent.trim() : ""; });
  await closeAll(b2);
  return [/vp9/i.test(used || ""),
          "offered first: " + (used || "(nothing)") + ' · bar: "' + shown.slice(0, 70) + '"'];
});

/* A film is two hours. The signalling socket will not stay up for two hours
   on a laptop — a wifi blip, a lid, the room hibernating — and the picture
   has to outlive that, because the connection carrying it is between the two
   machines and does not care. */
await s.step("the picture survives the signalling socket dropping", async () => {
  const b2 = BROWSER;
  const URL = room("blip");
  const A = await mkPage(b2), B = await mkPage(b2);
  await A.addInitScript(FAKE(true, "browser", 1280, 720));
  await signIn(A, URL, "#doorYou"); await signIn(B, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, B]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  const up = await until(() => B.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return !!(v && v.srcObject && v.srcObject.getVideoTracks().length); }), 15000);

  /* cut her socket the way a blip does, and give the old code time to act:
     paintShare runs on a 1500ms timer */
  await B.evaluate(() => { try { SYNC.ws.close(); } catch(e){} });
  await wait(4000);
  const during = await B.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return { live: SYNC.live, peers: SYNC.peers.length,
             stream: !!v.srcObject,
             tracks: v.srcObject ? v.srcObject.getVideoTracks().length : 0 }; });

  /* and once it comes back */
  const back = await until(() => B.evaluate(() => SYNC.live), 25000);
  await until(() => B.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return !!(v && v.srcObject && v.srcObject.getVideoTracks().length); }), 12000);
  const after = await B.evaluate(() => {
    const v = document.querySelector("#stageBody video");
    return { live: SYNC.live, stream: !!v.srcObject,
             tracks: v.srcObject ? v.srcObject.getVideoTracks().length : 0 }; });
  await closeAll(b2);
  return [up && during.stream && during.tracks > 0 && back && after.stream && after.tracks > 0,
          "during the gap " + JSON.stringify(during) + " · after " + JSON.stringify(after)];
});

/* A film is 16:9 and a phone held upright is about 9:19, so filling the
   width fills a quarter of the screen. Turning the picture a quarter turn
   lets its long side run down the long side of the phone. */
await s.step("expanding on an upright phone turns the film and fills it", async () => {
  const b2 = BROWSER;
  const URL = room("turn");
  const A = await mkPage(b2);
  const P = await mkPage(b2, { context: { viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 3 } });   // iPhone 15 Pro
  await A.addInitScript(FAKE(true, "browser", 1280, 720));
  await signIn(A, URL, "#doorYou"); await signIn(P, URL, "#doorHer");
  await wait(1600);
  for(const p of [A, P]) await openHour(p, HOUR.watch);
  await A.evaluate(() => { const g = [...document.querySelectorAll("#stageBody button")]
    .find(x => x.textContent.trim() === "Share my screen"); if(g) g.click(); });
  await until(() => P.evaluate(() => {
    const v = document.querySelector("#stageBody video"); return !!(v && v.videoWidth); }), 20000);

  /* the picture itself, not the element box: object-fit letterboxes inside it */
  const picture = () => P.evaluate(() => {
    const room = document.querySelector("#stageBody .room");
    const v = document.querySelector("#stageBody video");
    const r = v.getBoundingClientRect();
    const turned = room.classList.contains("turned");
    /* before rotation the box is w×h; the film fits inside it by contain */
    const boxW = turned ? r.height : r.width, boxH = turned ? r.width : r.height;
    const a = v.videoWidth / v.videoHeight;
    const fitW = Math.min(boxW, boxH * a), fitH = fitW / a;
    return { turned, area: Math.round(fitW * fitH),
             shown: Math.round(fitW) + "×" + Math.round(fitH) };
  });

  const before = await picture();
  await P.evaluate(() => { const m = document.querySelector("#stageBody .maxbtn"); if(m) m.click(); });
  await wait(900);
  const after = await picture();

  /* And if she actually rotates the phone it should stop turning it for her.
     The viewport cannot be resized while the page is filling the screen —
     Chrome refuses to resize a maximized window — so come back out, turn the
     phone, and go in again, which is also the order she would do it in. */
  await P.evaluate(() => { const m = document.querySelector("#stageBody .maxbtn"); if(m) m.click(); });
  await wait(500);
  await P.setViewportSize({ width: 852, height: 393 });
  await wait(500);
  await P.evaluate(() => { const m = document.querySelector("#stageBody .maxbtn"); if(m) m.click(); });
  await wait(700);
  const landscape = await picture();
  await closeAll(b2);

  const grew = after.area / before.area;
  return [!before.turned && after.turned && grew > 2.5 && !landscape.turned,
          "upright " + before.shown + " → expanded " + after.shown
          + " (" + grew.toFixed(1) + "× the area) · un-turns when she rotates: "
          + !landscape.turned];
});

await BROWSER.close();
s.done();
