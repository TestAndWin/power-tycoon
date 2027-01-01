# Architecture

## Goals

1. Keep Wattmogul a browser game with the same look, feel and rules as the legacy version.
2. Move all game logic to the server so that rivals can become stronger without the client
   being able to see or manipulate their decisions.
3. Make rivals pluggable: rule-based now, LLM-based in step 2 – without touching the engine rules.

## Overview

```
┌──────────────────────── Browser ────────────────────────┐
│ apps/web (Vite + TS)                                    │
│  render(view) · canvas scenes · minigames · sound       │
│  localStorage: { gameId, token } only                   │
└──────────────┬──────────────────────────────────────────┘
               │ HTTPS  /api/*   Authorization: Bearer <token>
┌──────────────▼──────────────────────────────────────────┐
│ apps/api (Fastify)                                      │
│  auth (token hash) · per-game lock · rate limit         │
│  load state → engine → save state                       │
│  serves apps/web build as static files                  │
├─────────────────────────────────────────────────────────┤
│ packages/engine (pure TS)                               │
│  createGame · applyAction · endQuarter · playerView     │
│  SmartOpponent (later: LlmOpponent)                     │
├─────────────────────────────────────────────────────────┤
│ SQLite  /data/power-tycoon.db  (hostPath volume)        │
└─────────────────────────────────────────────────────────┘
```

One container, one Ingress, no CORS. The API serves the web build under `/` and the API under `/api`.

## Engine (`packages/engine`)

Port of [legacy/src/core.js](../legacy/src/core.js) plus the game-rule parts of
[legacy/src/ui.js](../legacy/src/ui.js) (the `A` action handlers, `pay()`, trick logic).

### Public API

```ts
createGame(opts: { companyName: string; autoMinigames: boolean; seed: number }): GameState
applyAction(state: GameState, playerId: PlayerId, action: Action): ActionResult
endQuarter(state: GameState, opponents: OpponentStrategy[]): Promise<QuarterResult>
playerView(state: GameState, playerId: PlayerId): PlayerView
legalActions(state: GameState, playerId: PlayerId): Action[]   // used by AI and for tests
actionOptions(state: GameState, playerId: PlayerId): ActionOption[]   // also in the view as `options`
```

Modules of `packages/engine/src`:

| Module | Content |
|---|---|
| `data.ts` | data tables and constants (1:1 from legacy) |
| `rules.ts` | pure rule helpers (costs, values, grid, credit, capacity factor, allowed plant types) |
| `actions.ts` | one handler per action type: rule check, price, effect; `validateAction`, `applyAction` |
| `challenges.ts` | minigame challenge flow (open, auto-resolve, resolve) |
| `legal.ts` | candidate actions → `legalActions` and `actionOptions` |
| `world.ts` | historic and random world events |
| `quarter.ts` | `endQuarter` as named steps (rival turns, permits, production, settlement, price, solvency, next quarter) |
| `events.ts` | event recording, news feed, what a viewer may see |
| `view.ts` | `playerView` (hidden information removed) and helpers on the view |
| `opponents/` | `SmartOpponent` (parameters `SMART_PARAMS`) |

- `GameState` is a plain JSON-serializable object (like the legacy `G`), including the RNG state.
- Functions work on a copy (or mutate a clone made by the caller); a rejected action leaves the state unchanged.
- `ActionResult = { ok: true; state; events: GameEvent[]; challenge?: Challenge } | { ok: false; error: ErrorCode }`
- `QuarterResult = { state; report: QuarterReport; rivalActions: RivalActionLog[] }`

### Rules to carry over (from legacy)

- Data tables: `REG`, `PT`, `SEASON`, `CAPTURE`, `PRICE_SEASON`, `TRICK`, `HIST`, `AI_DEF`, `BUYERS`, constants.
  Deviation: the `HIST` milestones are spread evenly over the 40 quarters (legacy: 2028–2035, EU 2040 only
  in the last year); their effects and those of the random world events are data (`HIST`, `WORLD_EVENTS`).
  The upcoming milestones are public: `PlayerView.milestones` lists them with their effects (overview and
  news tab show them), and the rivals plan with them.
- Quarter end order follows `endQuarter()` in legacy with one deviation: historic event → random event →
  spread → reservations → **rival turns** → permits → generation/revenue/costs → price → solvency →
  advance quarter → offers → history → game-over check. Legacy decided the permits before the rival turns,
  so a rival could re-apply after a rejection or sue a freshly granted permit before the human could act;
  now everybody acts on a permit decision in the next quarter.
- Storage (deviation from legacy, where every storage earned capacity × spread): a storage first takes the
  generation of its owner's plants in the same region and earns the full spread on it; the rest of its
  capacity trades with bought power at `STORE_MARKET_SHARE` of the spread (`storeIncome` in `rules.ts`).
  The report books both parts as separate `storage` lines.
- Change of mind (new): `applyPermit` for another plant type on an unbuilt site replaces a running application;
  with an approved permit it runs as `Site.alt` next to it – granted, it replaces type and permit, rejected,
  the approved permit stays (`permitDecided.previous`). Starting the build drops it.
- Lobby tricks: max 2 per player per quarter (legacy only limited the human; apply it to all).
- Yield surveys: max `MAX_SURVEYS` (4) per player per quarter (`surveyLimit`, `PlayerView.me.surveysLeft` / `surveyLimit`; the development board member adds more).

### Phase 7 additions (ideas from Oil Imperium)

- Espionage: `spy` buys a report on a rival, valid `SPY_QUARTERS` (current one included, `Player.intel`).
  The view then shows that rival's site data (`SiteView.intel`, resource values) and `PlayerSummary.intel`
  (contracts, detectives, tricks left). Lobby tricks need a valid report on the target's owner (`noSpyReport`).
- Detectives (`hireDetectives`, `basic`/`pro`, `DETECTIVE_QUARTERS`, `Player.detectives`): tricks against the
  client succeed less often (`shield`), failed culprits are caught more often, successful ones sometimes
  afterwards, spies may be caught (no report, the target is told). Hidden from other players.
  The target learns about undiscovered failed attempts on its sites (`trickFailed` with `actorId: null` and
  `defended` = it had detectives), so it sees what the agency fended off.
  The term is stored as the last protected turn (`until`). It starts with `termStart`: the current turn, or the
  next one when hired during `endQuarter` (`GameState.phase = 'quarterEnd'`), because the rivals act after the
  human – so both sides get `DETECTIVE_QUARTERS` turns of the others covered.
- Court: a caught culprit pays the fine and `damages` to the victim (`TRICKS`).
- Plant sizes: `Site.size` (`std`/`large`), chosen with `applyPermit`.
  `plantDef(t, size)` scales capacity, storage volume and costs (`LARGE`); large permits take a quarter longer
  and are rejected more often. `repower` upgrades a running standard plant (`repowerCost`, needs the extra grid
  capacity) and takes it offline for `REPOWER_QUARTERS` (`Site.offline`).
- Book value (`siteValue`) is built from what was paid: `Site.permitPaid`, `invested` (building plus the
  repowering, at `plantBook(age)`: `PLANT_BOOK` of the costs when built, minus `PLANT_DEPRECIATION` per operating
  quarter, at least `PLANT_BOOK_MIN`) and `gridPaid` (the repowering adds the bigger connection there).
  A plant whose assembly failed (`Site.fail`) stays on the books until the retry.
  Building costs net worth at once, so a plant built shortly before the end does not pay off.
- Credit limit (`creditParts`): `CREDIT_ASSETS` of the book value without cash (borrowed money does not raise
  it), plus `CREDIT_SALES` × the average power sales of the last `CREDIT_SALES_QUARTERS` quarters
  (`Player.sales`), plus a development loan of `CREDIT_BOOST` × the gap to the leader's net worth once the gap
  is at least `CREDIT_BOOST_FROM` of it; at least `MIN_CREDIT`. Same rule for all players.
- Interest (`interestRate`, `rateFor`): `INTEREST` up to `INTEREST_FREE_SHARE` of the credit line used; above
  it a premium of up to `INTEREST_RISK` grows with the square of the used share beyond that point. The rate
  applies to the whole loan, so the last million borrowed is the most expensive.
- Solar cannibalisation (`solarLoad`, `captureRate`): the solar capture rate of a region drops with its operating
  solar MW (`SOLAR_CANNIBAL` per 100 MW, scaled with the season, at most `SOLAR_CANNIBAL_MAX`); each storage MW
  in the region offsets `SOLAR_STORE_RELIEF` MW. PPAs are paid at their fixed price and are not affected.
- Permit risk (`rejectChance`): the plant's `reject` plus the region's `REGIONS[r].reject`, the crowding of the
  region (`PERMIT_CROWD` per 100 MW approved or built, at most `PERMIT_CROWD_MAX`), the site's modifiers and the
  development board member. The view shows it per plant type and size before applying (`SiteView.permitRisk`)
  and for a running application (`own.permitRisk`).
- Board costs (`execCost`) scale with the game length (`EXEC_COST_SCALE`), shown in `PlayerView.execCosts`.
- Climate bonus: at the end of the game every company gets `CO2_BONUS` € per tonne of CO₂ avoided
  (`climateBonus` event); it is part of the final net worth.
- Feed-in limit: `connectGrid` works with any free capacity. If it does not cover the plant, the plant feeds in up
  to `Site.gridMw` and produces (or stores) in proportion; it also uses only that much of the grid (`feedMw`).
  At the quarter end free capacity goes to limited plants first, the longest connected before the others
  (`raiseFeedIn`), or at once with another (free) `connectGrid`.
- Switching off: `switchOff` takes an own plant off the grid (`Site.off`) and frees its capacity; operating costs
  go on. `connectGrid` switches it on again without costs or minigame.
- Grid expansion (`expandGrid`): a player pays for `EXPAND_MW` more capacity in a region (`EXPAND_COST`, each further
  one there `EXPAND_STEP` of it more), at most one at a time per region (`gridWorkRunning`) and not so late that it
  would miss the end. It is finished after `EXPAND_QUARTERS` (`advanceGridWorks`): the payer's own limited plants
  rise first, the rest is a reservation of the payer for `EXPAND_PRIORITY` quarters, then free for everyone. The
  money is gone (no book value). The view shows it as `grid[r].work` and `grid[r].expandCost`. Rivals order one when
  their waiting projects, repowerings and the best free sites gain `expandEdge` times its price from it.
- Plot rating: the stars of free plots follow `plotReturn`, the yearly return of the best plant on lease, permit,
  building and grid costs.
- Cable duel: when the free grid capacity is below `DUEL_SCARCITY` × the plant's MW, the player's own
  reservations do not cover the plant and another player has a project waiting for the grid in the region (`duelRivals`; the view
  flags it as `own.duelRisk`), `connectGrid` opens the `cable` challenge with `rival: { playerId, seconds }` (`duelSeconds`: `DUEL_PACE` × puzzle size `CABLE_COLS` × `CABLE_ROWS`). Lost:
  `DUEL_REFUND` of the costs back, the rival reserves capacity for its own waiting project
  (`DUEL_RESERVE_QUARTERS`). Rivals and `autoMinigames` roll `AUTO_MINIGAME.cableDuel`.
- Game length: `createGame({ years })` with `GAME_YEAR_OPTIONS`; `historicFor(startYear, endYear)` squeezes
  the milestones into the game.
### Phase 8 additions (headquarters)

Concept: [headquarters.md](headquarters.md). Modules `decisions.ts` (cards) and `awards.ts`.

- Board: `Player.board` (one `Executive` per department, `EXEC_GRADES` junior/senior with fee, salary and power),
  limited by the seats of the headquarters (`HQ_LEVELS[hq].seats`). Effects per power point (`EXEC_EFFECTS`):
  project development lowers the rejection chance (`rejectChance`) and adds surveys (`surveyLimit`); grid &
  engineering gives more duel time / a better auto duel and cheaper repowering (`repowerPrice`); trading adds
  €/MWh to new contracts and more market spread for storage (`storeIncome`); legal raises the court damages a
  caught culprit pays and lowers the chance to be caught (`trickOdds`).
- Headquarters: `Player.hq` 0–3 and `hqPaid` (`HQ_BOOK` of it counts into `worth`). Salaries and upkeep are booked
  in `settle` as the report lines `board` and `hq`.
- Decision cards: `dealDecisions` at the end of `nextQuarter` gives a player without a card one with
  `DECISION_CHANCE` (weighted among the cards whose condition holds); `decide` applies an option; `closeDecisions`
  after the rival turns applies the default option of every open card. Options can need a headquarters level
  (`minHq`). Effects: `Site.rejectMod` (citizens), `Player.discount` on build prices (`buildPrice`), storage
  offline for a quarter (heat wave), gambles with the seeded RNG (grant, citizens' delay), losing a board member
  at the end of the quarter or keeping them with a lasting raise (`Executive.pay`, see `execSalary`) or a one-off
  payment (poach), a discounted lease (mayor). `PlayerView.me.decision` shows the card with price, gain and chance per
  option.
- Awards: `checkAwards` after the history step of `nextQuarter`; gold for the first company (several in the same
  quarter all gold), silver later; the annual cup at the start of a year for the largest growth of `hist` over
  the year before. Public (`PlayerSummary.awards`, news), progress in `PlayerView.me.awardProgress`.
- Rivals (`SmartOpponent`): value board members by their effect over `BOARD_HORIZON` against fee and salaries
  (`boardEdge`), extend the headquarters for a needed seat, dismiss members that no longer pay off, and decide
  cards by expected value.

- PPA contracts: legacy stores `G.contracts` globally for the human only. Store contracts **per player**
  so rivals can use them; `SmartOpponent` accepts contracts.

### Randomness

Replace `Math.random()` with a small seeded PRNG (e.g. sfc32/mulberry32) whose state lives in
`GameState.rng`. Same seed + same actions ⇒ same game. This enables reproducible tests, bug reports
("seed 1234, quarter 17") and fair comparison of AI strategies.

### Events instead of texts

Legacy builds German strings inside the logic (`news(...)`, `clog(...)`, `rep.events`). The engine
instead emits structured events, e.g.

```ts
{ type: 'siteLeased', playerId: 2, siteId: 'nd4', amount: 1_200_000 }
{ type: 'permitDecided', siteId: 'al3', approved: false }
{ type: 'trickSucceeded', trick: 'bi', siteId: 'ib7', actorId: 1, suspected: true }
{ type: 'worldEvent', key: 'darkDoldrums' }
```

The web app formats them in German (`apps/web/src/texts.ts`). The news feed in the state stores events,
not text. Structured events are also what the LLM rivals will read in step 2.

### Hidden information (`playerView`)

The view sent to the client contains everything the legacy UI shows, but:

- `wind` / `sun` / `hydro` of a site only if the player owns it or has surveyed it.
- `surveyed` only for the requesting player (not which rivals surveyed which site).
- Rival reservations only as used capacity, not by owner, if the UI does not need it.
- No RNG state, no pending results of other players.

Rival cash, loan, number of sites, MW, generation and CO₂ stay visible (legacy "Konkurrenz" tab shows them).

## Minigames

Build and grid connection depend on skill minigames that run in the browser
(`miniLayout`, `miniRotor`, `miniCable`, `miniFreq` in [legacy/src/mini.js](../legacy/src/mini.js)).
They become two-step actions:

1. The player sends e.g. `build`. The engine charges the cost and returns a **challenge**
   `{ id, kind: 'layout' | 'storage' | 'rotor' | 'cable' | 'frequency', siteId, seed }`. The challenge is stored in the state.
2. The client plays the minigame (field generated from `seed`) and sends
   `minigameResult { challengeId, outcome }`. The engine clamps the outcome
   (`layout` and `storage`: efficiency 0.80–1.15, others: boolean) and continues the flow
   (wind build: layout → rotor; failed rotor ⇒ `fail = true`; storage build: the charging schedule `storage`,
   not in the legacy game; run-of-river hydro has no minigame).

Rules:
- While a challenge is open, only `minigameResult` is accepted; `end-quarter` is rejected.
- After a reload the client gets the open challenge in the view and restarts the minigame.
- With `autoMinigames: true` (and always for rivals) the engine resolves challenges itself with the
  legacy probabilities (layout and storage `rand(.9, 1.08)`, wind assembly 80 %, grid 85 %, frequency 62 %); the view shows
  these odds to such a player (`PlayerView.autoOdds`), so the web app can put them next to the buttons.
  Rivals play like a practised human (`AUTO_MINIGAME_HARD`: layout and storage `rand(1.1, 1.15)`, assembly and
  grid 95 %, frequency 90 %). A human who wins every minigame earns about 16 % more per plant, which
  compounds to roughly +50 % net worth over the game.
- Minigame results are **trusted** from the client (clamped only). Acceptable, because a player can only
  help themselves against the AI. Revisit if a public high-score list is ever added.

## API (`apps/api`)

See [API.md](API.md). Request flow for every mutating call:

1. Authenticate: look up game, compare `sha256(token)` with the stored hash (timing-safe).
2. Acquire an in-process per-game lock (single replica ⇒ a `Map<gameId, Promise>` is enough).
3. Load state, call engine, save state + bump `version` in one transaction.
4. Return the new `PlayerView` plus events/report.

## Persistence

SQLite via `better-sqlite3`, WAL mode, file on a hostPath volume.

```sql
CREATE TABLE games (
  id           TEXT PRIMARY KEY,        -- random, URL-safe (e.g. 16 bytes base64url)
  token_hash   TEXT NOT NULL,           -- sha256(token), hex
  state        TEXT NOT NULL,           -- JSON GameState
  version      INTEGER NOT NULL,        -- incremented on every write
  status       TEXT NOT NULL,           -- 'running' | 'bankrupt' | 'time' | 'monopoly'
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
```

- Migrations: a numbered list of SQL strings applied at startup (`PRAGMA user_version`). No ORM.
- No compatibility with older saved games while the game is not live: a change of the `GameState` shape needs a
  fresh database. Once it is live, bump `GameState.v` and migrate old JSON on load.
- Cleanup job on startup + daily: delete games not updated for 180 days, and games without a
  single move after 7 days. At most 10,000 games are stored (about 350 MB), then new ones get `503`.
- Backup: `sqlite3 .backup` via a host cron job (documented in README, not part of the app).

## Web app (`apps/web`)

Vite + TypeScript, no framework. Port the legacy files with minimal changes:

| Legacy | New | Change |
|---|---|---|
| `head.html` (CSS + markup), `fonts.css` | `index.html`, `src/styles.css` | split markup/CSS |
| `ui.js` | `src/ui/*.ts` (one module per tab, dialogs, charts) + `src/main.ts` | render from `PlayerView` instead of `G`; action handlers call the API |
| `scene.js` | `src/scene/*.ts` (sky, landscape, plots, objects, effects) | read from view; drawing functions get a `Frame` |
| `mini.js` | `src/minigames/*.ts` (one module per minigame) | seeded from challenge, returns outcome; game logic (`LayoutField`, `RotorAssembly`, cable puzzle, `FrequencyControl`) separate from drawing and tested |
| `sound.js` | `src/sound.ts` | effects; music and ambience are new in `src/music.ts` |
| texts inside `core.js` | `src/texts.ts` | German formatting of events, errors, reports |

Cost previews and helper numbers the UI shows (build cost with learning curve, credit limit, grid
capacity, generation estimate) come either in the view or from pure helpers exported by the engine.
The web app never decides whether an action is allowed: its buttons come from `view.options`
(which actions apply, their price and whether they are blocked), and the server validates every request.

`localStorage` stores only `{ gameId, token }` (key `wattmogul-game`). UI state (tab, selected region,
sound on/off, volumes, office decoration, the last report) may also be kept there. "Neues Spiel" creates a new game and replaces the stored id.

## Rivals

```ts
interface OpponentStrategy {
  explore?(view: PlayerView, legal: Action[], ctx: OpponentContext): Promise<Action[]>;
  decide(view: PlayerView, legal: Action[], ctx: OpponentContext): Promise<Action[]>;
  repair?(view: PlayerView, legal: Action[], ctx: OpponentContext): Promise<Action[]>;
}
```

- The engine applies the returned actions one by one via `applyAction`; invalid actions are skipped and logged.
- `explore` (optional) runs first and gathers information (surveys, spy reports); `decide` then gets a fresh
  view with the results – a rival can survey and lease in the same quarter, like the human.
- `repair` (optional) runs right after the quarter (production done, next quarter begun): the rival repairs
  the plants that failed in it, so they are not shown broken during the human's turn. Its events go into the
  rival's action log of that quarter.
- In the last quarter no plant fails any more (`isLastQuarter`), and the view of a finished game shows no faults.
- `SmartOpponent` (phase 6; the legacy rival AI was removed, and since the October 2026 play-test there is only
  one level – the former `hard`): values every project by its expected contribution to net worth at game end
  along its timeline (permit → build → connect, only finished parts count at the end), with a forecast of
  price and storage spread like the engine's price model (trend, the announced `HIST` milestones, this
  quarter's world event) and of grid capacity (projects of others, announced expansions). The valuation
  includes the real permit risk from the view, the solar cannibalisation of the region (parks under way
  included; storage is credited with the relief for its own parks), the climate bonus and the marginal
  interest of the money it borrows. It
  - surveys the unknown sites with the best expected return first (offshore too), leases only what the
    financing room left by its projects under way covers, puts its own approved and pending projects ahead
    of a new one in the region's grid queue, sells dead projects,
    spreads over regions and raises its project limits with uncommitted financing room,
  - connects a plant in the quarter it builds it (if the grid has room), finances with debt up to the credit
    limit, accepts PPA contracts covered by its own generation, values storage by the spread and how much of it its own plants in the region can fill, reserves grid capacity
    (only for plants it will build, never in the last quarter),
  - goes for big projects (offshore) as soon as they can be financed (`bigProjects`): counts the operating
    cash flow until the plant is built and does not prefer small projects while its financing room covers
    the big one,
  - aims lobby tricks at the leader, human or rival alike (`humanBias` 1), values them by the target's real loss
    (season, timing, end of game), may use both tricks of a quarter and strikes back at a human who was caught
    or suspected tricking it. It spies on a target before tricking it (in `explore`, so the report – including
    the target's detectives – is known when it decides; a spy of its own caught recently counts as
    detectives), backs off from a target with detectives with
    probability `1 − shield` and hires the pro detectives after an attack,
  - chooses the plant size by return per invested euro (large only if it is financeable now and clearly better)
    and repowers running plants when the extra margin pays for the upgrade and the quarter offline.
  Planning noise is a fixed misjudgement per site, so rivals disagree consistently instead of randomly. The
  flags in `SMART_PARAMS` stay parameters so that tests can compare weaker variants.
- `opponentsFor()` builds the three rivals.
- `pnpm simulate -- --games 200 --seat0 smart --years 3` measures over many seeds; seat 0 is the rivals'
  strategy (`smart`), the dominant strategy of the play-test (`solar`: standard solar in Iberia on full
  credit) or `idle`; `--skilled` lets seat 0 win every minigame like a good human player.
  Reference numbers are in [steps.md](steps.md) (phase 9).
- Step 2 `LlmOpponent`: gets the view + recent events as JSON, the legal actions as tools, and a persona from
  `AI_DEF`. Falls back to `SmartOpponent` on timeout/error. Details are decided when step 2 starts.

## Deployment

Same pattern as `eat-hike-art` (MicroK8s on the eServer):

- `Dockerfile`: multi-stage, `node:24` Alpine image pinned by digest, build tools for `better-sqlite3`, non-root user `1001`.
- Dependency updates have a cool-down of 7 days (`cooldown` in `.github/dependabot.yml`, `minimumReleaseAge`
  in `pnpm-workspace.yaml`). `deploy.sh` builds on the newest Node 24 Alpine image that is at least 7 days old
  (`scripts/base-image.mjs`) and prints its digest. The image pinned in the `Dockerfile` is the fallback if Docker
  Hub does not answer, and the minimum version.
- `deploy.sh`: `docker build` → `docker save` → `microk8s ctr image import` → `kubectl apply` → rollout restart.
- `k8s/`: `namespace.yaml`, `configmap.yaml`, `deployment.yaml`, `service.yaml`, `networkpolicy.yaml`,
  `ingress.yaml`
  (step 2 adds `secret.yaml.example` for the `ANTHROPIC_API_KEY`).
- Namespace `power-tycoon`, `replicas: 1`, `strategy: Recreate` (SQLite must never have two writers).
- Data: hostPath `/srv/power-tycoon/data` → `/data`.
- Service type **ClusterIP** (eat-hike-art already uses NodePort 30080; the Ingress does not need a NodePort).
- Ingress class `public`, cert-manager `letsencrypt-prod` (the cluster issuer already exists).
- Probes on `GET /api/health`.
- Domain: `powertycoon.testandwin.de` (A record in Route 53). testandwin.net stays at Strato and
  later only links to the new host, no iframe.
- The API trusts exactly one proxy hop (`TRUST_PROXY=1`, the ingress) for the client IP used by the
  rate limits.
- Privacy: no IP address is stored. The rate limits keep it in memory only, the app logs method and route
  pattern (no IP, no game id), and the ingress access log is off for this host. nginx may still name the
  client in its error log. The only free text in the database is the company name.
- `networkpolicy.yaml`: only the ingress reaches the app, the app itself cannot open connections. Step 2
  (LLM rivals) needs an egress rule for DNS and HTTPS.
