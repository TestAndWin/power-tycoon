# Implementation Steps

Work phase by phase. Each phase ends with passing tests and a commit/PR.

## Open questions (ask Michael before the phase that needs them)

- [x] Domain / host name for the Ingress: `powertycoon.testandwin.de` (DNS in Route 53, testandwin.net
      stays at Strato)
- [x] testandwin.net/power-tycoon gets a link to the new host (no redirect), once the game is live (phase 5)

## Phase 0 – Repo setup

- [x] pnpm workspace: `packages/engine`, `apps/api`, `apps/web`; root `tsconfig.base.json` (strict)
- [x] vitest, prettier, `.gitignore` (node_modules, dist, `*.db`, `k8s/secret.yaml`), `.nvmrc` (22)
- [x] Root scripts: `dev`, `build`, `test`, `typecheck`
- [x] GitHub Actions: install, typecheck, test on push/PR
- [x] README (German or English? → English, short: what it is, how to run, how to deploy)

## Phase 1 – Engine (largest phase)

- [x] Types: `GameState`, `Site`, `Player`, `Action`, `GameEvent`, `Challenge`, `PlayerView`, `ErrorCode`
- [x] Data tables from legacy `core.js` (1:1 values)
- [x] Seeded RNG in state
- [x] `createGame`
- [x] `applyAction` for every action in API.md, incl. minigame challenge flow
- [x] `endQuarter` with the legacy order of steps, per-player contracts
- [x] `playerView` with hidden information
- [x] `RuleBasedOpponent` as port of `aiTurn`/`aiTrick`, using actions only (removed in phase 6)
- [x] Tests: each action (happy path + rule violations), determinism (same seed ⇒ same result),
      invariants (grid capacity never exceeded, cash bookkeeping), a full 40-quarter bot-vs-bot
      smoke game that ends without exceptions
- [x] Compare balance roughly with legacy (rival net worth after 10 years in the same range)

## Phase 2 – API

- [x] Fastify app, JSON schemas for all bodies (TypeBox), `/api/health`
- [x] SQLite (`better-sqlite3`, WAL), migrations via `PRAGMA user_version`
- [x] Game id + token creation, sha256 hash, timing-safe compare (ADR-003)
- [x] Per-game lock, load → engine → save in one transaction
- [x] Endpoints from API.md, error mapping
- [x] `@fastify/rate-limit`, `@fastify/static` for the web build
- [x] Cleanup of games older than 180 days
- [x] Tests with `fastify.inject` against a temp DB (auth, happy paths, errors, token of game A cannot access game B)

## Phase 3 – Web app

- [x] Vite + TS, dev proxy `/api` → API
- [x] Port CSS/markup from `legacy/src/head.html` + `fonts.css`
- [x] API client (`fetch` wrapper, token header, German error messages)
- [x] Port `ui.js` render functions to render from `PlayerView`
- [x] Port `scene.js`, `sound.js`
- [x] Port minigames, seeded from challenge; resume open challenge after reload
- [x] `texts.ts`: German texts for events, errors, report lines, news
- [x] Start dialog: new game / continue (if `gameId` in localStorage and API returns it)
- [x] Quarter report incl. animated rival actions
- [x] Play-through on desktop and phone width (Playwright bot, 40 quarters, no console/API errors)

## Phase 4 – Container

- [x] Dockerfile (multi-stage, node:24-alpine, python3/make/g++ for better-sqlite3, non-root 1001)
- [x] Container serves web + API on one port, `DATA_DIR=/data`
- [ ] `docker run` locally, play one quarter (Docker Hub was not reachable from the build sandbox; the
      `pnpm deploy` bundle the image uses was started natively and played one quarter – run once on the server)

## Phase 5 – Deployment on the eServer

- [x] `k8s/` manifests following `eat-hike-art` (see ARCHITECTURE.md → Deployment)
- [x] `deploy.sh` following `eat-hike-art/deploy.sh` (namespace/deployment name `power-tycoon`)
- [ ] DNS for `powertycoon.testandwin.de` (A record in Route 53), TLS via cert-manager – Michael
- [x] Backup cron for the SQLite file (host side), documented in README
- [ ] First deployment on the server and a played test game – Michael
- [ ] Only after the new game is live and tested: update testandwin.net (repo `testandwin-net`) to point
      to the new game and retire the old single-file version there. Until then, leave it untouched.

## Phase 6 – Stronger rule-based rivals

Quick wins before any LLM, measured with bot-vs-bot simulations over many seeds:

- [x] Evaluate sites with expected return (generation × price − costs) instead of fixed thresholds
- [x] Use PPA contracts, storage arbitrage and grid reservations deliberately
- [x] Target lobby tricks at the leader (esp. the human) when it pays off
- [x] Difficulty levels (normal/hard) as parameters of the strategy; the legacy rivals (`easy`) were removed
      (`normal` was removed in phase 9)
- [x] Simulation script: N games, report average net worth per strategy
- [x] Hard: market/grid forecast, end-of-game accounting, value-based surveys, selling dead projects,
      diversification, timed lobby tricks and revenge on the human; historic milestones spread over the game
- [x] Hard was too easy for a good human (net worth 437 M€ vs. 83–165 M€): rivals on hard get practised
      minigame odds, `simulate --skilled` models a human who wins every minigame
- [x] Hard rivals go offshore earlier (they kept 100 M€+ idle once the onshore sites were gone): the
      financing check counts the cash flow until the build, big projects are not ranked below small ones while
      the financing room covers them. Tried without gain: stricter financing of new leases (much weaker),
      higher project limits, more lobby tricks, valuing the chance of hydro in surveys
- [ ] Play-test hard again

## Phase 7 – More game fun (ideas from Oil Imperium, reLINE 1989)

Each feature goes through actions/events like everything else, the rivals use it too, and the effect on
balance is measured with the simulation script (normal/hard) before merging.

**Espionage, detectives and court (A/B/C)**
- [x] `spy` action on a rival: costs money, produces a spy report valid for some quarters. The report
      reveals hidden information about that rival (site resource values, efficiency, contracts, pending permits)
- [x] Lobby tricks against a rival need a valid spy report on that rival (`noSpyReport`)
- [x] `hireDetectives` action: duration (e.g. 4 quarters), 2 quality levels. Active detectives lower the
      success chance of tricks against the player and raise the chance to catch the culprit
- [x] Caught culprit pays the fine **and** damages to the victim (court); new events for the report
- [x] Rivals: spy before tricks, hire detectives when they were targeted; hard rivals weigh it by value
- [x] Web: espionage panel (report view), detective status, German texts
- [x] Playtest fixes: rivals survey and lease in the same quarter (`OpponentStrategy.explore`), at most four
      surveys per quarter for everyone, stronger detectives (shield 0.6 / 0.4) that deter rivals, and the
      target sees attempts that were fended off

**Selectable game length (D)**
- [x] `createGame` option `years` (3 / 5 / 10, default 10) → `endYear`; stored games keep 10
- [x] Historic milestones and the hard rivals' end-of-game accounting scale with the game length
- [x] Start dialog: choose the game length

**Cable duel when grid capacity is scarce (E)**
- [x] When free grid capacity in the region drops below a threshold (e.g. 2× the plant's MW), `connectGrid`
      opens a cable duel (`cable` challenge with `rival`) against a random rival active in that region instead of the solo cable puzzle
- [x] Duel minigame: same cable puzzle, the rival solves its own board in parallel; its speed depends on
      difficulty (seeded from the challenge). Win → connected; lose → not connected, part of the cost is lost
- [x] Rivals connecting under scarcity: resolved in the engine by a seeded roll (no minigame)
- [x] `autoMinigames`: duel is resolved like the other auto-played challenges

**Plant sizes and repowering (F)**
- [x] Two sizes per plant type: standard (today's values) and large (more MW, higher build cost, needs more
      grid capacity); size is chosen with `applyPermit`
- [x] `repower` action: upgrade a standard plant to large later (surcharge + free grid capacity needed;
      plant is offline for a quarter)
- [x] Rivals choose the size by expected return; hard rivals repower when grid capacity allows
- [x] Web: size choice in the permit dialog, repower button, larger sprites in the scene

**Not now**
- Price spikes (H): electricity cannot be held back like oil. Possible later as short spikes during dark
  doldrums and negative prices in solar surplus, which reward storage and PPAs
- Time budget per quarter, hot-seat multiplayer: too large for the fun they add in solo play

## Phase 8 – Headquarters: the office as main view

Concept: [headquarters.md](headquarters.md). Mechanics first (they give the office its purpose), then the
scene, then the paper look. Balance measured with the simulation script like phase 7.

**Engine**
- [x] Board: `hireExecutive` / `fireExecutive`, four departments, junior/senior, salary per quarter, effects
- [x] Decision cards: `DECISIONS` data, `decide` action, default option at quarter end, rivals decide by value
- [x] HQ building: `upgradeHq`, four levels, upkeep, board limit, book value in net worth
- [x] Awards (gold for the first, silver after) and the annual cup for the largest net worth growth per year
- [x] Rivals: hire, decide and upgrade by value (normal with a higher bar, hard also dismisses); simulation
- [x] Simulation (200 games): hard 322 M€ before / 322 M€ after, normal 194 / 205 M€ (the first valuation of the
      grid board member was too optimistic and cost hard rivals 24 M€)

**Web**
- [x] Office canvas scene (`scene/office.ts`) per HQ level, hotspots as buttons over the canvas
- [x] Folder overlay replaces the tab switch on desktop; phone keeps the tabs with an office header picture
- [x] Board members with speech bubbles replace "Handlungsbedarf"; phone calls from rival CEOs
- [x] Quarter report as board meeting
- [x] Trophy shelf and awards folder (cabinet of awards, race for the annual cup)
- [x] Paper documents: permit form with stamp, lease contract, redacted spy file, newspaper
- [x] Sounds: folder, phone buzz, stamp; reduced motion (no looping room sound – it would wear on the player)
- [x] Playwright play-through on desktop and phone width
- [x] Rules sheet (no step-by-step tutorial): explains the game once, opened from the start dialog and the top bar

## Phase 9 – Play-test feedback (October 2026)

Feedback of a 3-year game against `normal` rivals: one strategy won without resistance (standard solar parks
in Iberia on the full credit line, 88 M€ vs. 51 M€ for the best rival). Decisions by Michael: `normal` is
removed (the former `hard` is the only level – it already bids for the top sites and aims its tricks at the
leader); grid capacity stays as it is (cable duels happen in real games).

**Balance**
- [x] Only one difficulty: `Difficulty`, `settings.difficulty` and the start dialog's choice are gone; stored
      games keep playing (the old field is ignored, an old client's `difficulty` is dropped by the API)
- [x] Depreciation: a new plant counts `PLANT_BOOK` (90 %) of its costs, minus 1 % per operating quarter, at
      least 35 % – building in the last quarters costs net worth
- [x] Interest grows with the share of the credit line used: 1 % per quarter up to half the line, then up to
      2.5 % at a full line (square of the share above half) on the whole loan; shown in the bank and in the
      report line (first version: 1 % + 2 % × utilisation², too hard on the start with the minimum credit line)
- [x] Smaller gap between the regions: Iberian sun 1500–1850 kWh/kWp (was 1550–1950), North German wind
      6.2–8.2 m/s (was 5.8–7.8); onshore wind permits take 1–3 quarters (was 2–4) and are rejected less often (base 15 %, was 20 %)
- [x] Solar cannibalisation: the solar capture rate of a region drops by 4 % per 100 MW solar (stronger in summer,
      at most 20 %); storage in the region offsets half its MW; PPAs keep their fixed price
- [x] Permit risk by region (`REGIONS[r].reject`: ND +5, IB +6, AL +5 points) and crowding (+3 points per 100 MW
      approved or built in the region, at most +15); shown before applying and while the application runs. A
      lawsuit against a granted permit delays it; the review confirms it unless the lawsuit wins
- [x] Board fee and salaries scale with the game length (3 years 40 %, 5 years 65 %)
- [x] Climate bonus: 20 € per tonne of CO₂ avoided at the end of the game, part of the final net worth
- [x] Rivals value all of it (real permit risk, cannibalisation incl. parks under way and the relief of storage,
      marginal interest, climate bonus) and keep the money for the grid connections of what they build –
      without it a human-like bot went bankrupt in 5 % of the 3-year games under the new interest

**UX**
- [x] Blocked by money: "Es fehlen … – Kredit aufnehmen" with a jump to the bank, under lease, permit, build,
      connect and repower
- [x] Without minigames the odds are shown at the buttons (assembly, grid connection, cable duel)
- [x] Citizens' protest card: no longer says "before the authority decides" for a permit reopened by a lawsuit;
      "Aussitzen" delays the authority's decision by a quarter
- [x] Larger click area of the plots (margin into the gaps between them)
- [x] A rival's portrait in the office opens the rivals' files at that rival
- [x] End screen and news show the climate bonus

**Simulation** (`pnpm simulate`, 60 games each, average net worth; before = all rivals `hard`)

| Game | Seat 0 | Seat 0 before | Rivals before | Seat 0 after | Rivals after |
|------|--------|---------------|---------------|--------------|--------------|
| 3 years | `solar` (Iberia solar, full credit) | 37.8 M€ | 41.9 M€ | 27.1 M€ | 36.7 M€ |
| 3 years | `smart` | 34.5 M€ | 41.4 M€ | 28.8 M€ | 35.4 M€ |
| 3 years | `smart --skilled` | 41.1 M€ (23 % wins) | 41.7 M€ | 32.6 M€ (8 % wins) | 35.3 M€ |
| 5 years | `solar` | – | – | 39.8 M€ | 55.4 M€ |
| 5 years | `smart` | – | – | 51.6 M€ (17 % wins) | 56.5 M€ |
| 5 years | `smart --skilled` | – | – | 65.8 M€ (50 % wins) | 58.7 M€ |
| 10 years | `solar` | 96.8 M€ | 318.9 M€ | 92.4 M€ | 246.4 M€ |
| 10 years | `smart` | 188.1 M€ | 332.1 M€ | 169.3 M€ (5 % wins) | 235.8 M€ |
| 10 years | `smart --skilled` | 296.9 M€ (30 % wins) | 290.8 M€ | 318.5 M€ (58 % wins) | 264.6 M€ |

The "after" columns are measured on `main` after the calmer lawsuits (three quarters of peace per site, no
extra focus on the human) and permit decisions after the rival turns. Without the lawsuits aimed at seat 0
the skilled bot now wins about half of the games (before those two changes: 10 % in 5 years, 30 % in 10
years).

All net worths are lower, mostly because of the depreciation (it also lowers the credit limit, 50 % of the
book value) and the solar cannibalisation; a first calibration (80 % book value when built, cannibalisation up
to 30 %) cost another 10–20 % and was softened. The one-sided solar strategy falls back clearly. In the
3-year game a skilled bot in seat 0 now wins less often than before – watch this in the next play-test.
A bot-played 3-year game through the web app: all four companies built solar in Iberia only (330 MW, −13 %
solar revenue, +14 points permit risk); the player-seat bot was stuck at the minimum credit limit with three
approved parks it could not finance. After the region and interest changes: still all solar in Iberia in the
3-year game (240 MW, −10 %), because wind permits take 2–4 quarters and are rejected more often; per invested
euro North German wind and Iberian solar now earn about the same. With the faster wind permits two more
bot-played 3-year games: still 14–15 of 16 Iberian sites with solar, one wind park in North Germany. Solar
keeps the edge through the lower rejection risk (11–20 % vs. 25 % for wind) and the cheaper build.
- [x] Rivals' weak spots found with `scripts/compare.ts` (paired games: one seat plays a variant, 10 years,
      120–200 games each): the forecast valuation was 12.5 % (± 4.5) behind the plain estimates. Causes: grid
      reservations (−10.5 % ± 3.1; now only when the others' waiting projects would take the capacity first) and
      surveys of every North Sea site without the money for offshore (now only financeable projects). Also: idle
      cash is repaid. Afterwards forecast and plain estimates are even (+1.8 % ± 4.9), PPAs are worth +13 %,
      diversification costs about 1 % (kept, it spreads the rivals over the regions). Rivals end at 59 M€
      (5 years) and 271–292 M€ (10 years) instead of 49 / 226–230 M€

- [x] Rivals' plants at the end (average over 20 games of three rivals): 5 years – Iberian solar 9.9, North
      German wind 1.5, Iberian wind 0.9, others below 0.5; 10 years – North German wind 9.7, Iberian solar 8.6,
      Alpine solar 4.7, storage 9.8, Iberian wind 3.7, offshore 2.4, hydro 2.1
- [x] The 3-year game is removed: too short for projects to pay off under the new rules (start dialog offers
      5 and 10 years; stored 3-year games keep playing). The 3-year rows above are kept for reference
- [ ] Play-test a 5-year and a 10-year game with the new rules
- [x] Rivals less aggressive with lobby tricks (play-test: six lawsuits in three quarters, the same three
      sites sued again and again): a site cannot be sued again for three quarters after a lawsuit, won or
      lost (`LAWSUIT_PEACE`, shown at the site); rivals aim at the real leader, the human no longer counts
      1.5× (`humanBias` 1) and is no longer a target from 75 % of the rival's net worth. The quarterly report
      says when a lawsuit contests a permit that was just granted

  `pnpm simulate`, 200 games each, seeds 1000–1199, successful tricks per game:

  | Game | Seat 0 | Lawsuits vs. seat 0 before → after | Rival vs. rival | Seat 0 worth (wins) before → after | Rivals before → after |
  |------|--------|------------------------------------|-----------------|------------------------------------|-----------------------|
  | 5 years | `smart` | 13.2 → 3.5 | 1.2 → 5.4 | 34.9 M€ (2 %) → 40.2 M€ (8 %) | 48.6 → 47.6 M€ |
  | 5 years | `solar` | 21.2 → 3.5 | 1.1 → 7.3 | 36.4 M€ (2 %) → 40.7 M€ (12 %) | 50.2 → 48.7 M€ |
  | 10 years | `smart` | 18.0 → 6.5 | 7.2 → 12.3 | 136.7 M€ (0 %) → 154.0 M€ (3 %) | 226.9 → 211.5 M€ |

  Lawsuits on a site sued in the three quarters before dropped from 8.6 to 0.6 per 5-year game (the rest
  come exactly three quarters later). The same bot still wins far less often in seat 0 than as a rival
- [x] Why seat 0 still lagged: (1) without minigames the human rolls weaker odds than the rivals
      (`AUTO_MINIGAME` vs. `AUTO_MINIGAME_HARD`) – kept on purpose as an incentive to play them; with the
      rivals' odds seat 0 is about even (5 years 22 % wins), with perfect minigames ahead (46 %). (2) Permits
      were decided before the rival turns, so rivals re-applied right after a rejection and could sue a
      freshly granted permit before the human could build. Permits are now decided after the rival turns.
      With the rivals' minigame odds in seat 0 the 10-year game went from 209 vs. 219 M€ (17 % wins) to
      205 vs. 206 M€ (29 %). 200 games each, `smart` in seat 0:

  | Game | Seat 0 before → after | Rivals before → after |
  |------|-----------------------|-----------------------|
  | 5 years | 40.2 (8 %) → 40.5 M€ (9 %) | 47.6 → 46.4 M€ |
  | 10 years, seeds 5000–5199 | 154.2 (4 %) → 161.3 M€ (6 %) | 216.1 → 217.2 M€ |
  | 10 years `--skilled` | 270.7 (53 %) → 291.4 M€ (58 %) | 224.2 → 230.9 M€ |

- [x] Play-test: the lease gave away the yield (half of it followed the main resource), so yield surveys
      were hardly needed, and every site was usable. Now wind and sun can be a dud (1 in 7 per resource,
      75–85 % of the region's lower end) or a lucky find (1 in 12, 105–112 % of the upper end), and the lease
      follows only an estimate (±0.3 of the quality, a pure guess for duds and lucky finds). 200 games,
      5 years, `smart` in seat 0: seat 0 50.8 (12 %) → 52.3 M€ (10 %), rivals 57.0 → 60.6 M€.

- [x] Play-test (10 years, human far ahead): (1) two rivals' net worth dropped by ~75 M€ for a quarter – a
      failed rotor assembly left the paid offshore park out of the books until the retry. A failed plant now
      keeps its book value (changing the plant type after a lost permit writes it off). (2) Rivals ended with
      seven leased, approved offshore sites they never built: a new lease was checked against the whole
      credit line instead of what the projects under way leave, and the grid outlook ignored the rival's own
      approved and pending projects in the region. Reservations were bought for plants that would not be
      built and in the last quarter. (3) A rival kept spying on a human whose detectives caught every spy; a
      caught spy now counts as detectives (at least `basic`) when it weighs a report and the tricks.
      `pnpm simulate`, 150 games, 10 years, seeds 1000–1149, rivals before → after: `idle` 367.2 → 392.4 M€,
      `solar` 303.9 → 315.4 M€, `smart --skilled` 288.4 → 318.2 M€ (seat 0 373.8 M€, 56 % → 383.7 M€, 53 %)

- [x] Play-test: rivals' plants seemed to wait long for the grid. Not the minigame (rivals fail the cable
      puzzle 5 % of the time, 1.7 failed connections per game): the planner decided on the connections
      before building, so 9 of 10 rival plants only went on the grid the quarter after they were built.
      They are now connected in the quarter they are built. Waiting plants per game 31 → 2.3.
      `pnpm simulate`, 150 games, 10 years, rivals before → after: `idle` 390.5 → 467.1 M€, `solar`
      315.9 → 380.1 M€, `smart --skilled` 317.5 → 403.1 M€ (seat 0 383.0 M€, 53 % → 498.3 M€, 55 %)

- [x] Play-test: offshore projects felt slow. Offshore permits take 1–3 quarters (was 2–4; large 2–4).
      `pnpm simulate`, 150 games, 10 years, rivals before → after: `idle` 467.1 → 475.8 M€, `solar`
      380.1 → 392.9 M€, `smart --skilled` 403.1 → 409.3 M€ (seat 0 498.3 M€, 55 % → 522.9 M€, 62 %);
      5-year games unchanged. The quarter report lists the damages a caught rival pays as a line of its own

- [x] Play-test (Claude in Chrome, 10 years): "Weiterspielen" is the main button of the start screen; the rules
      keep their button in view; the report banner shows the cash balance, the spot line the realised price
      (solar sells below the quarter's mean), rival lawsuits come before the permit decision they caused; the
      bank explains the stepless interest; no decision card twice in a row, a grant's outcome as a dialog, the
      heat-wave offer shows the usual storage revenue; the site file shows the lease paid. The lease follows
      the yield estimate closer (±0.15, duds and lucky finds stay a guess). New storage minigame (charging
      schedule against the day's prices, 0.80–1.15 like the layout); the layout got a substation with 2 %
      cable loss per field (near-optimal play 1.13, picking the windiest fields about 1.00–1.09). Animated
      minigames pause in a hidden tab. Offshore return per € is in line with onshore and solar (~21 %/year),
      left as is. `pnpm simulate --seat0 smart --skilled`, 150 games, 10 years, before → after: seat 0
      522.9 M€ (62 %) → 485.6 M€ (63 %), rivals 409.3 → 379.7 M€.

- [x] Play-test: rivals repaired their plants late. They repaired in their turn of the next quarter (before
      production, so no output was lost), but their plants showed as broken during the human's whole turn;
      small faults were left alone and a failed self repair only got the service team if it paid off. Now a
      rival repairs right after the quarter in which the plant failed (`OpponentStrategy.repair`), with one
      method: the service team or the frequency minigame (rivals now 90 %, was 85 %), whichever costs less
      including the expected loss of a failure. A failed self repair gets its last try in the turn, so the
      minigame always wins. Rival plants shown broken in the human's turn, 5 games: 77 → 7.
      `pnpm simulate --seat0 smart --skilled`, 150 games, 10 years, before → after: seat 0 485.6 M€ (63 %)
      → 479.0 M€ (57 %), rivals 379.7 → 388.9 M€.

- [x] Wow moments (web only, `ui/cine.ts`, `ui/moments.ts`, `scene/flow.ts`, `scene/life.ts`): a finished
      plant and a new grid connection get a short camera shot of their plot (cable runs to the region's new
      substation, the plant starts); pulses of power
      run from every producing plant to the substation (red and queued on a full grid), a service van or
      crew boat drives to the plants; milestones (rank up, MW marks, caught saboteur, awards, a rival
      bankrupt) make the front page of the Energie-Kurier with confetti; rival portraits grin or sweat after
      the quarter and blink on the office wall, new pins drop onto the wall map; the game ends with a time
      lapse of the four regions and a podium. Every shot can be skipped; none with reduced motion.

- [x] Layout round (web only): phone with one slim header line and a bottom bar (end of quarter, four areas,
      "Mehr" sheet) instead of the tall header and nine scrolling tabs; the map table's landscape fills the
      table, with the regions as tabs above it; cash, loan and quarter in the header of every opened object.

- [x] Design round (web only): figures instead of paragraphs in bank, market and lobby, the rules folded behind
      a "?" (`help`); bank as an account statement, market as a dark terminal, applicants as files; the report
      shows result, events and one line per rival, with the accounts folded; the start screen lies on a
      full-screen landscape; one gold button per screen; six text sizes and three radii (`--fs-*`, `--r-*`).
- [x] Design round 2 (web only): notepad with the open tasks on the desk, only calling rivals speak in a bubble; the map's
      side panel lists the region's tasks and best surveyed free plots; a trophy per award; a final report with
      the player's turning points (`ui/final.ts`); each minigame is its own object (blueprint, trench plan,
      control room, switch desk, building site) with its rules in three steps (`gameHead`). The start screen shows a made-up busy region (`scene/showcase.ts`)
      while the player's own is nearly empty.

- [x] Play-test (10 years, human far ahead: 632 M€ vs. 294–331 M€): stronger rivals under the same rules, no
      extra money and no more lobby tricks. The human had about five plants after three years, a rival two:
      (1) a project was valued by its total gain until the end, so slow projects tied up the scarce early money.
      New projects are now valued with a discount per quarter that fades out during the game
      (`SMART_PARAMS.growth`, 4.5 % at the start of a ten-year game, half of it in a five-year game);
      (2) the cash buffer is 0.3 quarters of costs, at least 0.5 M€ (was 1.5 and 2 M€); (3) rivals play layout and
      storage at 1.10–1.15 (was 1.00–1.15), like the human. The skilled bot with the old strategy in seat 0,
      old → new rivals: 10 years 50 % → 11–12 % wins, average rival 390 → 508 M€, best rival 460 → 583–593 M€
      (180 games before, 2 × 150 after, other seeds; ± 12–16 M€); 5 years 46 % → 24 % wins, rivals 78 → 85 M€
      (300 games each). No rival went bankrupt. Small samples mislead here: with 25 games the ten-year average
      moves by ±25 M€ and more. A level "Experte" (rivals with more starting capital) was discussed and waits
      for the next play-test

- [x] Play-test (10 years, 950 M€ vs. 731–820 M€, much closer): from 2033 every grid was full and nobody could invest
      any more. Companies can now pay for grid expansions: 100 MW for 10 M€ (North Sea 15 M€), +50 % of the base price
      for each further one in the region, two quarters of work, reserved for the payer for four quarters. First
      planned at 25 / 40 M€, but only mediocre sites are left that late: 100 MW bring a rival 10–16 M€ on average, and
      at that price it hardly ever paid. Now about four expansions per 10-year game, most in 2031–2033. 110 games
      each, seeds 2000–2054 and 3000–3054, without → with: rivals 520 → 510 M€, best rival 597 → 592 M€, skilled bot
      32 % → 36 % wins (no clear difference), cash per company at the end 205 → 177 M€. In 5-year games the
      rivals do not use it (the grid does not fill up)
- [x] Play-test (after one year the player had 3 plants, the three rivals together 3; one of them none, but 27 M€):
      it had been sued three times and kept the money for the projects held up. Rivals now start a quicker
      replacement with that money (`SMART_PARAMS.replaceSued`). Simulated, off → on (180 games each, seeds from 5000
      and 6000): rivals sued twice in the first year have 0.4 → 1.0 plants after it and 21 → 10 M€ cash, all three
      together 3.2 → 3.9 plants. Half of the companies with, half without it in the same game: final net worth
      +1.7 ± 0.8 M€ in 5 years (200 games), no measurable difference in 10 years (+2 ± 8 M€, 260 games). Not waiting
      for any slow permit (sued or not) brought nothing more

## Phase 10 – Next level: staging, characters, living regions (December 2026)

Michael picked five directions; everything is web only, the engine is unchanged.

- [x] **Film of the quarter** (`ui/film.ts`): up to three scenes of 3–4 s before the report, built from what really
      happened – weather or market event, a trick against the player, permits, faults, a rivals' land grab (five or
      more sites in one region). A quiet quarter has no film. The earlier 3.8 s time lapse was removed because Michael
      did not like it; this one shows events instead of a running clock, can be skipped and switched off
- [x] **Rivals as characters** (`ui/feud.ts`): faces with five moods, words for the situation, feud meter from the
      public news (the rivals' own grudges in `smart.ts` last the same eight quarters), portrait in front of their
      headquarters. The player only sees culprits they may know
- [x] **Growing headquarters**: pictures of the four buildings (`scene/hq.ts`), a moving scene (`ui/move.ts`) and
      decoration (wall, desk, plant, lamp, pet), purely cosmetic, more of it with a better headquarters
- [x] **Living regions** (`scene/settlement.ts`, `scene/weather.ts`): village, overhead lines and factory or ship
      traffic grow with the plants of all companies; pasture on free fields; protesters at disputed plants; close-up
      of a plot; rivals' frames and labels step back
- [x] **Sound** (`music.ts`): generative music by situation (calm, bright, tense) with 50 s of rest between pieces,
      ambience of the region and its weather on the map table; own volumes in the settings (`ui/settings.ts`)
- [x] Newspaper with lead story, picture and portraits; the bank statement survives a reload
- [x] The film also shows what the player built (`workScenes`): construction site, the plant rises, its cable reaches
      the substation. `ui/works.ts` notes the work of the running quarter, the engine does not keep it. The same notes
      let the megawatt marks on the front page count plants connected during the turn
- [x] New games start in Q1 2027 (to 2036; 5-year games to 2031). The announced milestones moved along by one year,
      so the balance is the same; games already running keep their years
- [ ] New visual style: four drafts were made (screen print, paper cut, isometric model, comic). Only the **paper cut**
      stays an option; its complete draft of the sites screen is kept as a private artifact ("Wattmogul
      Stilentwürfe"). The game keeps its current look until this is taken up again
- [x] Every region has its own village (`scene/village.ts`): road village with windmill, white hill village, scattered
      chalets on a winding road. The car follows the road and the farm track until it has left the picture

Personal settings are in `localStorage` (`wattmogul-prefs`, see `prefs.ts`), the last report in `wattmogul-report`.

## Step 2 – LLM rivals (separate planning later)

- [ ] `LlmOpponent` implementing `OpponentStrategy`, Claude API with tool use (legal actions as tools)
- [ ] Persona per rival from `AI_DEF`, short memory via recent events
- [ ] Timeout + fallback to `SmartOpponent`, cost limit per game, prompt caching
- [ ] `end-quarter` via SSE
- [ ] `ANTHROPIC_API_KEY` as k8s secret
