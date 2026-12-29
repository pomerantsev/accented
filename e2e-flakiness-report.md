# E2E flakiness report: Dependabot PRs (remaining issues)

Generated 2026-10-24 from the `Accented` workflow runs on `dependabot/*` branches. Trimmed to the issues that weren’t fixed by #643 and #704; items marked ✅ have been fixed since.

GitHub keeps logs and artifacts for about 90 days, so per-test data covers only the **112 attempts since 2026-07-28**.

## Failed attempts per test

Each failed attempt counts, including those in runs that passed after a retry (max 3 attempts per test per run).

- **Runs affected:** attempts (out of 112) in which the test failed at least once.
- **Turned the run red:** attempts in which the test failed all 3 tries.

| Failed attempts | Runs affected | Turned the run red | Test                                                                                                                                                                           | By browser project         |
| --------------- | ------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| 48              | 46            | 0                  | `with-colors.spec.ts › Accented › web platform support › shadow DOM › when an element is moved to a different shadow root, it gets a trigger that is aligned with the element` | firefox-dark 42, firefox 6 |
| 2               | 1             | 0                  | `main.spec.ts › Accented › console output › logs the overall number of issues and elements with issues to the console`                                                         | firefox 2                  |
| 1               | 1             | 0                  | `main.spec.ts › Accented › API › callback › uses expected scan context`                                                                                                        | webkit 1                   |

All of the shadow-root test's failures are timeouts.

## Method

Per-test results come from the HTML report in each run's `e2e-results` artifact. They were cross-checked against two independent sources: the Playwright failure blocks in the job log, and the `test-results/*/error-context.md` files. All three sources agree exactly on all 108 runs that have a report. Tests are matched by file and title path, not line number.

Besides the 112 historical runs, the full suite was rerun on CI on throwaway branches with **retries off**, so every first-attempt failure counts. That was 8 parallel runs of the current code ("baseline") and 8 with the proposed test fixes. Then came a filtered round: the perf and console-output tests, 5 repeats × 10 jobs, so 50 samples per test per browser.

| Test                                                         | Baseline, trace off (8 runs) | Baseline, trace on (4 runs) |
| ------------------------------------------------------------ | ---------------------------- | --------------------------- |
| shadow DOM › moved to a different shadow root (firefox-dark) | 1/8                          | 0/4                         |

## Things to change

The proposed test changes are on the throwaway branch `flaky-investigation/fixes`. Its commits also contain investigation-only changes (CI workflow, test filters, an `EXPERIMENT` perf test), so only the test changes described here should be ported.

1. ✅ **Test change done on this branch; library change in #710.** **In the shadow-root move test, await the click and replace `waitForTimeout(1200)` with an `expect.poll` that waits until the trigger for the element's _current_ `data-accented` id exists in the element's own root node; separately, make the task queue's leading run yield one microtask so that one DOM move reported by several shadow-root MutationObservers is scanned together.**
   - **Helps:** `with-colors.spec.ts › shadow DOM › when an element is moved to a different shadow root…`. 48 attempts, 0 red.
   - **Outcome:** instead of the `expect.poll` below, the test locates the trigger as `#shadow-dom-container-2 #button-in-shadow-dom + accented-trigger`. The old trigger stays in the old root, so only the new one can match, and locators wait for it. Scoping to the button (not just to container 2) matters: in `firefox-dark`, a paragraph in container 2 has its own issue and trigger. The library change was measured in a browser: the moved button gets its trigger after ~40–110 ms instead of ~1.1–1.2 s.
   - **Confidence:** high for the test change; high that the library change is safe (clean CI regression run, below). The library change is a real improvement but isn't needed to remove the flake.
   - **Evidence:** a separate investigation ran in Docker with Playwright's Ubuntu image and CPU-limited containers to imitate CI runners; Playwright's Firefox wouldn't start on macOS.
     - It reproduced the exact CI error.
     - With the test change, failures went from 20/20 to 0/20 at 0.6 CPU, and from 5/30 to 0/30 at 1 CPU, with the library unchanged.
     - At full CPU, the race happened in every run, but only ~80–100 ms short of failing.
   - **Root cause (observed):**
     - After the move, the button keeps its old id (`42`), and trigger 42 stays in the _old_ shadow root until a later scan.
     - That scan gives the element a new id and trigger and deletes trigger 42.
     - The test reads the id once after a fixed wait. That wait starts before the click is even sent, because the click isn't awaited, so under load it often reads the stale id.
     - If the deleting scan lands between reading the id and `trigger.evaluate`, the test waits 30 s for a trigger that no longer exists: CI's signature. Otherwise it fails on alignment.
   - **Library bug (observed):**
     - Each shadow root has its own MutationObserver, so one move produces two callbacks: source root first, destination root second.
     - With `leading: true` and an idle queue, the first callback starts a scan straight away with only the source root.
     - The destination root waits a full throttle period (1000 ms) plus scan time.
     - The microtask yield in `TaskQueue.#preRun` made every post-move scan include both roots. All 89 unit tests pass with it.
     - On its own it didn't remove the flake (3/10 still failed at 1 CPU), because the test still reads too early.
   - **Why Firefox (inferred, not proven):** axe scans and Playwright input are slower there; Chromium fails the same way once CPU-limited. Why `firefox-dark` fails more than `firefox` was not established.
   - **Proposed test diff** (`with-colors.spec.ts`, the move test):

     ```ts
     await page
       .getByRole('button', { name: 'Move button to a container within a shadow root' })
       .click();
     const elementWithIssue = page.locator(`#button-in-shadow-dom${accentedSelector}`);
     // Until Accented handles the move, the element still carries the id of its old trigger,
     // which lives in the old shadow root and is removed by the next scan.
     await expect
       .poll(
         () =>
           elementWithIssue.evaluate((element, attrName) => {
             const id = element.getAttribute(attrName);
             const root = element.getRootNode() as Document | ShadowRoot;
             return root.querySelector(`accented-trigger[data-id="${id}"]`) !== null;
           }, accentedDataAttr),
         { timeout: 10000 },
       )
       .toBe(true);
     ```
   - **Proposed library diff** (`task-queue.ts`, `#preRun`):

     ```ts
     if (this.#throttle.leading) {
       // Yield for one microtask so that items added in the same microtask checkpoint
       // (e.g. by several MutationObserver callbacks, one per shadow root, all reporting
       // a single DOM operation) are processed together in the leading run.
       await Promise.resolve();
     } else {
       await new Promise((resolve) => setTimeout(resolve, this.#throttle.wait));
     }
     ```
   - **Follow-ups:**
     - **(a) Clean regression run for the library change: done.** Both fixes ran together, on top of the fixes now merged in #643 and items 2 and 3 below, on GitHub runners: 8 full-suite runs with retries off, 2,696 test results.
       - The only failures were the old "takes long…" perf test (chromium 4/8, firefox 1/8), since replaced in #704.
       - There were no other failures, including `mutation observer › causes a single scan…` and the console, callback and dialog tests. The earlier failures were caused by the investigation's debug logging.
       - The unit tests passed in all 8 jobs.
     - **(b) Both fixes together on GitHub runners: done.** The shadow-root move test passed in all 8 runs in every browser project. On its own that's weak evidence, because the unfixed test failed only 1/8 in the baseline (41% of runs historically). The strong evidence is the CPU-limited Docker reproduction above.
     - **(c) Alternative library fix: not done, and not needed.** It would mean dropping entries whose `element.getRootNode()` changed, in `updateElementsWithIssues`.
     - **(d) Audit of other tests: done; no other test is at risk.**
       - An element only gets a new id, which makes its old trigger stale, when its root node changes, because Accented identifies entries by `element` + `rootNode`.
       - The only other test that moves an element to a new root, "element with an issue moved from an iframe", has no trigger before the move, and the `getTriggerContainer()` fix from #643 covers its wait for the new id.
       - All other trigger tests keep the element in the same root, so its id is stable.

2. ✅ **Fixed on this branch, by item 5 rather than the change below.** **In "logs the overall number of issues…", start `page.waitForEvent('console')` before `page.goto()`, and match only the summary with counts (`/\d+ accessibility issues? in \d+ elements?/`).**
   - **Helps:** `console output › logs the overall number…`. 2 attempts, 0 red.
   - **Confidence:** medium. CI showed no failures in 150 runs (50 per browser), but the original failure is too rare to prove the fix.
   - **Context:**
     - The mechanism is clear: the listener is attached after `goto` resolves, so a scan that finishes before `load` is missed for good.
     - The stricter match is needed because Accented logged `No accessibility issues (Accented, …)` synchronously at startup (until #711) (see "Misleading startup log" below). My first attempt, which only moved the listener, caught that message and failed 8/8.
     - Other console tests with the same listener-after-`goto` pattern: see item 4.

3. ✅ **Fixed on this branch, by item 5 rather than the change below.** **In "uses expected scan context", replace the async `page.on('console')` handler plus `waitForTimeout(500)` with an awaited `page.waitForEvent('console')` registered before the click, then evaluate the args.**
   - **Helps:** `API › callback › uses expected scan context`. 1 attempt, 0 red.
   - **Confidence:** medium.
   - **Context:** the failure (`jsHandle.evaluate: Test ended`) means the scan's console message arrived near the end of the 500 ms window, and the handler was still evaluating when the test ended. The fixed version passed in the full-suite CI runs, but this flake is too rare for 8 runs to prove anything.

4. ✅ **Fixed on this branch, by item 5 rather than the change below.** **In "logs element groups…" and "logs top-level groups…", register the `page.on('console')` collector and the `page.waitForEvent('console')` before `page.goto()`, as in item 2. Do the same in `page output › when page output is disabled, console output still works`.**
   - **Helps:** `console output › logs top-level groups when there are over 5 total issues` and `console output › logs element groups with impact levels when there are 5 or fewer total issues…`. No failures in the 112-run CI window, but both fail locally (macOS, retries off).
   - **Confidence:** high on the mechanism; the fix is the same as item 2's.
   - **Context:**
     - Same race as item 2: if the first scan finishes before `goto` resolves, the summary is missed and the test times out after 30 s (`page.waitForEvent: Test timeout of 30000ms exceeded`).
     - Local runs on 2026-12-28: "logs top-level groups…" failed 6 times across several rounds, in chromium, firefox and webkit; "logs element groups…" failed once. In one targeted round (these two tests plus item 2's old version, 10 repeats × 3 browsers = 90 runs), 2 of 90 failed both with and without #711, so #711 doesn't affect them.
     - The page output test has the same pattern but hasn't been seen failing.

5. ✅ **Done on this branch.** **Record console messages from the start of every test, and wait on the recording instead of calling `page.waitForEvent('console')` at the right moment.**
   - **What:** an auto fixture, `consoleMessages` (`test/fixtures/test.ts`, `test/helpers/console.ts`), records every console message from before the test and its hooks run. `consoleMessages.waitFor(predicate, count)` resolves as soon as `count` matching messages have been recorded, including ones logged before the call. Shared predicates cover Accented's messages, its summary, and the messages the devapp logs from Accented's callback.
   - **Why:** items 2–4 were the same mistake in different forms: listening after the message could already have been logged, or guessing with a fixed wait. With the recording, a test can't start listening too late.
   - **"Scan completed" instead of fixed waits:** the devapp's callback message for a scan comes after everything Accented logged for that scan, so waiting for the N-th one replaces the 500 ms waits in the group tests, the 200 ms wait in `mutation observer › causes a single scan…` and the 500 ms wait in item 3.
   - **ShadowRoot error test:** `causing a mutation in a ShadowRoot…` asserts that the moved button gets a trigger in its new shadow root (a soft assertion) and that no errors were logged, instead of waiting a fixed 1200 ms. The trigger only appears once the new root has been scanned, so this waits for exactly the scan the test is about, whatever the number of scans. (Before #710, one move caused two scans, with the old root's first, so waiting for the next scan wasn't enough; see item 1.)
   - **The ordering this relies on is tested:** `logs the results of a scan before calling the callback` checks that Accented's output for a scan comes before the callback's message. It's not a promise to users, but the tests that wait for the callback's message depend on it.
   - **Also fixed:** three tests that the CI data didn't show, all with the item 4 race: `API › callback › elements with issues`, `mutation observer › causes a single scan…` and `page output › … scanning still occurs`. The first two also used an unfiltered `page.waitForEvent('console')`, which could match unrelated messages such as Vite's `[vite] connected.`.
   - **Also fixed:** `dialog … keydown event doesn’t propagate` and `trigger is clicked, a click handler on an ancestor isn’t invoked` counted every console message, so a late `[vite] connected.` (about 200 ms after `goto`) or a Firefox warning could fail them; the review saw this locally. They now count only the devapp's own message (`Escape pressed`, `Link clicked`).
   - Every devapp test that makes console assertions now uses the fixture, except `buildless.spec.ts`, which already listens before `goto` and doesn't need it.
   - **Verification (local, retries off):** full devapp suite 334/334; the converted tests 360/360 (5 repeats × 3 browsers); after the review fixes, the ShadowRoot, click-propagation, Escape and shadow-root move tests 150/150 (10 repeats). An adversarial review checked that every converted test asserts the same or more, and sabotaged the library and the dialog to confirm that `causes a single scan…`, the ShadowRoot test, the startup-log tests and the click-propagation and Escape tests fail when they should.
   - **Side finding (devapp, not fixed):** `?no-page&no-console` only disables page output, because the `no-page` param overwrites `options.output`. So `page output › when both page and console output are disabled…` doesn't test what its name says.

## Further investigation

1. **Optionally add a `list` or `dot` reporter next to `html` in CI.**
   - **Context:** with only the HTML reporter, a hung run leaves no trace of how far it got. A progress reporter would make any future hang easy to locate. (The 4 historical hangs were the pnpm 12.6.0 post-suite hang, fixed by `gracefulShutdown: SIGTERM` in #603.)

2. **Side finding, not a current flake: with `trace: 'on'`, about 10 console-related chromium tests fail every time.**
   - **Helps:** nothing today. CI uses `trace: 'on-first-retry'`, so it only matters if one of these tests ever fails its first attempt: the traced retries would then fail too and turn the run red.
   - **Confidence:** high that the behaviour is real (4/4 runs, both branches). Low on the cause; not investigated.
   - **Context:** affected tests include `console output › …`, `mutation observer › causes a single scan…`, `API › callback › elements with issues` and `throttle › leading: false`. They time out waiting for console events, or count the wrong number of messages.

3. ✅ **Fixed in #711.** **Library finding (not flakiness): misleading startup log.**
   - **Context:** the logger's `effect` ran immediately, so Accented logged `No accessibility issues` before the first scan had finished. It was a regression from #268, which dropped an earlier guard. It's also what broke the first version of the item 2 fix.
