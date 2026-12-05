# The QA suite

```
npm install        # once — pulls Playwright; the browser is already on the box
npm run qa         # starts a local wrangler, runs everything, tears it down
npm run qa gate    # just one suite, or several: npm run qa gate share
QA_URL=https://a-day.example.workers.dev npm run qa    # against something already up
```

A clean run ends with `all clean — N checks across 8 suites` and exits 0.
Anything else exits 1 and prints the `BAD` lines for the suites that failed.

## What each one covers

| Suite | What it watches |
|---|---|
| `css` | A bare `.foo{opacity:0}` rule on a class more than one component uses |
| `gate` | Two doors, the lilies, the hero line, guests, the game count |
| `hours` | All twelve hours open, with no unusable control and no clipped text |
| `games` | All twenty-two cabinets open, draw something and survive a press |
| `two` | The premise: what one opens, the other sees — and the seats hold |
| `phone` | 390×780: nothing scrolls sideways, nothing is too small to tap |
| `calling` | The call buttons are *painted*, and a call rings through |
| `share` | A shared screen arrives with its sound, and a silent one says so |

## Rules the suites are built on

**One suite at a time.** `run.mjs` runs them in series on purpose. Two
Playwright suites racing for one machine's CPU starve each other and report
failures that are not real — which is worse than having no test, because you
spend an afternoon chasing a bug that was never there.

**Look at what is painted, not only at what is clickable.** The call and video
buttons were in the chat header, in the right place, and they worked: a click
landed and opened the call bar. They were drawn at `opacity: 0`, because
whack-a-mole's scoring ring is also `class="ring"` and owned a bare rule.
A suite that only clicks things would have passed every time. `lib.mjs`
exports `AUDIT` for this: it walks every control on screen and reports
anything invisible, zero-sized, nameless, or painted over by something else.

**Make the fake actually run.** The screen-share suite replaces
`getDisplayMedia` through `addInitScript`. The first version of it passed a
string that only *defined* an arrow function and never called it, so the page
quietly fell back to the browser's own fake capture — which has audio in it,
so the no-sound case passed for the wrong reason. If a test that should be
hard passes first time, check that the thing you faked is the thing being
used.

**A green suite that proves nothing is a liability.** Prefer a check that
would fail if the feature were removed.
