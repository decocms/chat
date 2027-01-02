# Before and after

This check compares two builds of the web app: the base and the head. It runs the same scripts on both and reports each difference. Use it for a large refactor that must not change the screens. It runs on demand in GitHub CI. No pull request waits for it.

## Run it

1. Push the branch.
2. Start the run: `gh workflow run ci.yml -R decocms/chat --ref main -f evidence_head=<branch>`
3. Open the run. The summary page has the result. The artifact `evidence-report` has `evidence.html`, one page with the pictures.
4. Put the link of the run and the summary in the pull request.

The run is green only when all the scripts are complete, stable and equal. The base is the commit where the branch left `main`. Merge `main` into the branch first, if the merge result is what you must prove.

Only one full run goes at a time in the repository. The next ones wait in line, and GitHub cancels none of them. A run of a part does not wait.

| Input                    | Use                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `evidence_base`          | Compare with the commit where the branch left this other branch or commit                                                                                                                                                                   |
| `evidence_scope=changed` | Run only the scenarios that cover the folders that the branch changes, and a small common set. Use it while you work. The report says that it is a part                                                                                     |
| `evidence_only`          | Run only the scenarios that have one of these texts in the name, with commas between them. The report says that it is a part                                                                                                                |
| `evidence_only=timing`   | Run only the timing part. On a computer the head build loses about 5 ms in "open a thread and come back", whichever build it is (measured with two builds swapped, 160 pairs each way). Run both directions and count both as new minus old |
| `evidence_pictures=all`  | Keep the picture of each step, not only of the differences                                                                                                                                                                                  |
| `evidence_seed`          | Put a known fault in the head, to prove that the check can fail                                                                                                                                                                             |

## What it compares

Each scenario runs in four profiles: desktop light, desktop dark, phone light and phone dark. The desktop is 1280 × 800. The phone is 390 × 844 with touch. Light uses Portuguese, dark uses English.

After each step the check compares:

- The picture of the screen, pixel by pixel.
- The accessible tree: role, name and state.
- The element that has the focus.
- The network requests and the socket messages.
- The console errors.
- The layout shift.
- In the `scroll:` scenarios, the positions of the chat in pixels: the scroll, each row on the screen, the unread line and the number on the ↓ button.

When a step is different, the check runs the scenario again: three times on each side. For requests that only read and for the layout shift, which depend on time, it runs up to seven times. A layout shift that changes between runs of the same build is not reported. The settings usage counter and the messages of the graphics driver are not compared.

The check also compares the size of the JavaScript and CSS, the time of common interactions, and the nodes and listeners that stay after them.

Each scenario gets a new local Worker and a new browser. The data, the clock, the time zone, the random numbers and the fonts are the same on both sides. Animations use reduced motion.

## Read the result

| Result    | Meaning                                                                        |
| --------- | ------------------------------------------------------------------------------ |
| equal     | All the steps are the same on both sides                                       |
| different | No repeat of the head agrees with a repeat of the base                         |
| unstable  | The same build does not agree with itself. This proves nothing                 |
| broken    | The script stops at the same step on both sides. The later steps prove nothing |

The report also lists the changed lines that ran, for the phone and for the desktop. A changed line that did not run has no evidence. Add a scenario for it, or say it in the pull request. The report has the list of these lines, for each file. When the app opens a new page in the middle of a step, the lines that ran in that step before it are not in the count. `t.keep()` saves them.

Known unsteady step: `agent cards`, "manage the bot". If only an age on the page changed, the result proves nothing there. A change that touches that step must run it again or compare it another way. Anything else that differs in it is a finding. The scenario is long, so a minute can pass before this step.

A difference can be correct. If you want the change, say so in the pull request, next to the picture.

## Proof that it can fail

`scripts/evidence/regressions.ts` has the known faults. Each run with `evidence_seed` must be red, except that `slow` must be red in the timing part:

| `evidence_seed` | Fault                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shift`         | An element moves 2 px                                                                                                                                                                                                                                                           |
| `label`         | An `aria-label` is lost                                                                                                                                                                                                                                                         |
| `focus`         | The focus does not come back after a dialog                                                                                                                                                                                                                                     |
| `handler`       | An event handler does not run                                                                                                                                                                                                                                                   |
| `constant`      | A reactive value does not change                                                                                                                                                                                                                                                |
| `slow`          | An interaction does more work                                                                                                                                                                                                                                                   |
| `scroll`        | Six faults, each in its own `scroll:` scenarios. Each scenario must be red at "Positions"                                                                                                                                                                                       |
| `reader`        | The place where a person reads moves 40 px when a message comes below or an older page comes, and when a picture comes above. Run it with `evidence_only=scroll: new messages,scroll: side panel,scroll: older messages,scroll: late pictures`. Each must be red at "Positions" |

If you change the comparison, run `main` against `main` two times and run each fault again.

## Not covered

- Safari, Firefox and real phones. The browser is Chromium. There is no phone keyboard, notch or haptic feedback.
- The movement of animations. Only the state after the movement is compared. Most scenarios use reduced motion.
- Real calls, microphones, cameras, push notifications, the service worker and the desktop app.
- A call that you answer. The scenario "incoming call" shows the ring and refuses it. The call service is a stand-in that only gives a session (`scripts/evidence/outside.ts`).
- Real agents, the sign-in at Studio, email and other outside services. The scenario "sign-in errors" shows what happens when Studio does not answer.
- What a stand-in answers: Face ID, the permission for alerts and the alerts, the runner of agents on a computer, the check of an HTML file, and the secrets of webhooks and bots. The last part of `docs/evidence-coverage.md` has a row for each one.
- Work that a Durable Object alarm does later, such as a scheduled message. The Worker clock is in the future. Only the scenarios with the variable `EVIDENCE_ALARMS` (the broadcasts) have alarms.
- The order of a direct message and its thread in the Inbox when the same message made both new. The server reads the time two times, so the order changes from one message to the next. The scenario "broadcast: follow" makes one of them newer.
- Which page comes first after a sign-out. The scenarios "sign out" hold `/api/me` back, because its 401 can send the app to `/login` before `/login?out=1`.
- Real MCP servers, and the server's part of a connection. In the scenario "the connections of a room" the page gets each answer of `/api/books/<room>/connections` from the script: the list, a refused address, a save that nobody can confirm, the tools, the sign-out, the removal, and an app that does not open. An app that opens from a server is not in it.
- Slow networks, very long rooms and hours of use.

`docs/evidence-coverage.md` lists each feature and what covers it. Its last part lists each place where the check hides or ignores something, and what compares it instead.

## Add a scenario

1. Add it to a file in `scripts/evidence/scenarios/`. Use `t.step(name, action)` for each step that the check must record.
2. Give a step an end that you can see, such as `arrives(t, text)`. Do not use a fixed wait.
3. Run it alone against `main`: `-f evidence_head=main -f evidence_only=<name>`. It must be equal.
4. Give it in `covers` the folders of `web/` that it proves. `evidence_scope=changed` uses them. `common: true` puts it in each run.
5. For a part behind a flag, give the Worker variable in `variables`. For code that runs only with animations, use `motion: true`.
6. Keep it under a minute. A longer one can see a "5 min ago" change to "6 min ago".
7. Update `docs/evidence-coverage.md`. If the scenario masks, holds or replaces something, add a row to its last part.
8. To compare a place on the page, give the step a `measure`. It returns lines of text, and each line must be the same. See `scripts/evidence/scenarios/scroll.ts`.
9. To compare a state that shows only during a request, hold the request with `t.hold(address)`. Record the state, let the request go on, and record the page again.
