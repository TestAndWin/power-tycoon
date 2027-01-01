/** Quarter end: port of legacy `endQuarter()` / `randomEvent()` with the same order of steps. */
import { applyActionInPlace } from './actions.js';
import { checkAwards } from './awards.js';
import { closeDecisions, dealDecisions } from './decisions.js';
import {
  AI_DEF,
  REGION_KEYS,
  CREDIT_SALES_QUARTERS,
  CO2,
  CO2_BONUS,
  HQ_LEVELS,
  PLANTS,
  plantDef,
  PRICE_FOLLOW,
  PRICE_SEASON,
  TARGET_DRIFT,
} from './data.js';
import { concerns, emit, eventsForViewer, isConfrontation } from './events.js';
import { clamp, createRng, gauss, nextUint, randomOf } from './rng.js';
import {
  captureRate,
  clone,
  creditLimit,
  genEstimate,
  genOffers,
  interestRate,
  isLastQuarter,
  isStore,
  operating,
  rejectChance,
  advanceGridWorks,
  raiseFeedIn,
  resetSite,
  salaries,
  siteDef,
  solarLoad,
  storeIncome,
  updateSpread,
  worth,
  breakDown,
} from './rules.js';
import type {
  Action,
  ErrorCode,
  GameEvent,
  GameState,
  OpponentStrategy,
  Player,
  PlayerId,
  QuarterReport,
  QuarterResult,
  ReportLine,
  RivalActionLog,
  RivalProfile,
  Site,
} from './types.js';
import { playerView } from './view.js';
import { applyWorldEvents } from './world.js';

/** Thrown by `endQuarter` when the quarter cannot be ended. */
export class EngineError extends Error {
  constructor(public readonly code: ErrorCode) {
    super(code);
  }
}

/** Upper bound of actions a strategy may return per quarter. */
export const MAX_ACTIONS_PER_TURN = 60;

export function canEndQuarter(g: GameState): ErrorCode | null {
  if (g.over) return 'gameOver';
  if (g.challenge) return 'challengeOpen';
  return null;
}

export function rivalProfile(pid: PlayerId): RivalProfile {
  const def = AI_DEF[pid - 1];
  return def ? { name: def.name, pref: [...def.pref] } : { name: 'Player', pref: ['nd', 'ib', 'al', 'ns', 'ib'] };
}

/**
 * Lets `strategy` act for player `pid` on `g` (mutates): builds the view, asks the strategy (first `explore`,
 * if it has one, then `decide` on a fresh view),
 * applies the returned actions one by one. Invalid actions are skipped and logged as `actionRejected`.
 */
export async function runTurnInPlace(
  g: GameState,
  pid: PlayerId,
  strategy: OpponentStrategy,
  // information first (if the strategy explores), then the decision on a view with its results
  steps: (OpponentStrategy['repair'] | undefined)[] = [
    strategy.explore?.bind(strategy),
    strategy.decide.bind(strategy),
  ],
): Promise<GameEvent[]> {
  const events: GameEvent[] = [];
  const ctx = { playerId: pid, profile: rivalProfile(pid), random: createRng(nextUint(g)) };
  let budget = MAX_ACTIONS_PER_TURN;
  for (const step of steps) {
    if (!step) continue;
    let actions: unknown;
    try {
      const view = playerView(g, pid);
      // the allowed options are exactly the legal actions
      const legal = view.options.filter((o) => o.error === null).map((o) => o.action);
      actions = await step(view, legal, ctx);
    } catch {
      actions = [];
    }
    const list = Array.isArray(actions) ? actions.slice(0, budget) : [];
    budget -= list.length;
    for (const a of list) {
      const err = applyActionInPlace(g, pid, a, events);
      if (err)
        events.push({ type: 'actionRejected', playerId: pid, action: String((a as Action | null)?.type), error: err });
    }
  }
  return events;
}

/** Runs a strategy for a player outside the quarter end (e.g. a bot in seat 0 in simulations). */
export async function playTurn(
  state: GameState,
  pid: PlayerId,
  strategy: OpponentStrategy,
): Promise<{ state: GameState; events: GameEvent[] }> {
  const g = clone(state);
  const events = await runTurnInPlace(g, pid, strategy);
  return { state: g, events };
}

/** Pending permits count down; decided ones are approved or rejected (a successful lawsuit forces a rejection). */
function decidePermits(g: GameState, out: GameEvent[]): void {
  const r = randomOf(g);
  for (const x of g.sites) {
    if (x.alt && x.type) {
      const alt = x.alt;
      if (--alt.left <= 0) {
        const ok = r() >= rejectChance(g, x, plantDef(alt.type, alt.size).reject),
          previous = x.type;
        x.alt = null;
        if (ok)
          Object.assign(x, {
            type: alt.type,
            size: alt.size,
            permitPaid: plantDef(alt.type, alt.size).permit,
            permit: 'approved',
            permitLeft: 0,
            killed: false,
          });
        out.push({
          type: 'permitDecided',
          playerId: x.owner,
          siteId: x.id,
          plantType: alt.type,
          approved: ok,
          previous,
        });
        if (ok) continue;
      }
    }
    if (x.permit !== 'pending' || !x.type) continue;
    x.permitLeft--;
    if (x.permitLeft > 0) continue;
    const rej = x.killed || r() < rejectChance(g, x, siteDef(x).reject);
    x.killed = false;
    x.rejectMod = 0;
    x.permit = rej ? 'rejected' : 'approved';
    out.push({ type: 'permitDecided', playerId: x.owner, siteId: x.id, plantType: x.type, approved: !rej });
  }
}

function expireReservations(g: GameState): void {
  for (const o of g.res) o.left--;
  g.res = g.res.filter((o) => o.left > 0);
}

/** Every active rival plays its turn. Returns all their events and the log the human may see. */
async function rivalTurns(
  g: GameState,
  opponents: (OpponentStrategy | undefined)[],
  viewer: PlayerId,
): Promise<{ events: GameEvent[]; log: RivalActionLog[] }> {
  const events: GameEvent[] = [];
  const log: RivalActionLog[] = [];
  for (const p of g.players) {
    if (p.human || p.out) continue;
    const strategy = opponents[p.id - 1];
    if (!strategy) continue;
    const ev = await runTurnInPlace(g, p.id, strategy);
    events.push(...ev);
    // the log is attributed to the rival, so tricks only appear if the actor is known anyway
    const visible = eventsForViewer(ev, viewer).filter(
      (e) => !(isConfrontation(e) && 'actorId' in e && e.actorId === null),
    );
    log.push({ playerId: p.id, events: visible });
  }
  return { events, log };
}

/** Right after the quarter the rivals repair the plants that failed in it; the events go into their log. */
async function rivalRepairs(
  g: GameState,
  opponents: (OpponentStrategy | undefined)[],
  viewer: PlayerId,
  log: RivalActionLog[],
) {
  for (const p of g.players) {
    const strategy = opponents[p.id - 1];
    if (p.human || p.out || !strategy?.repair || !g.sites.some((x) => x.owner === p.id && x.fault)) continue;
    const ev = await runTurnInPlace(g, p.id, strategy, [strategy.repair.bind(strategy)]);
    if (ev.length === 0) continue;
    p.hist[p.hist.length - 1] = worth(g, p);
    const entry = log.find((l) => l.playerId === p.id);
    if (entry) entry.events.push(...eventsForViewer(ev, viewer));
    else log.push({ playerId: p.id, events: eventsForViewer(ev, viewer) });
  }
}

interface Output {
  /** Generated MWh. */
  gen: number;
  /** Market value of the generation (spot price × capture rate). */
  val: number;
  /** Storage revenue from own generation and from market trading, and the own MWh shifted. */
  storeOwn: number;
  storeMarket: number;
  storeMwh: number;
}

/** Operating plants age, may fail or recover, and produce. Returns the output per player. */
function produce(g: GameState, price: number, out: GameEvent[]): Map<PlayerId, Output> {
  const r = randomOf(g);
  const st = new Map<PlayerId, Output>();
  for (const p of g.players) {
    p.genLast = 0;
    st.set(p.id, { gen: 0, val: 0, storeOwn: 0, storeMarket: 0, storeMwh: 0 });
  }
  const gen = new Map<string, number>();
  const stores: Site[] = [];
  // the solar load before this quarter's faults: cannibalisation follows the installed parks
  const load = new Map(REGION_KEYS.map((r) => [r, solarLoad(g.sites, r)]));
  for (const x of g.sites) {
    if (!operating(x) || !x.type) continue;
    x.age++;
    if (x.offline > 0) {
      // repowering: no production this quarter
      x.offline--;
      continue;
    }
    if (x.fault) {
      if (r() < 0.2) {
        x.fault = false;
        out.push({ type: 'faultCleared', playerId: x.owner, siteId: x.id });
      }
      continue;
    }
    if (r() < 0.025 && !isLastQuarter(g)) {
      breakDown(g, x, 'technical');
      out.push({ type: 'plantFault', playerId: x.owner, siteId: x.id, cause: 'technical' });
      continue;
    }
    const s = st.get(x.owner)!;
    if (isStore(x.type)) stores.push(x);
    else {
      const e = genEstimate(g, x);
      const cls = PLANTS[x.type].cls as 'wind' | 'solar' | 'hydro';
      gen.set(x.id, e);
      s.gen += e;
      s.val += e * price * captureRate(cls, g.q, load.get(x.r)!);
    }
    if (x.curtail > 0) x.curtail--;
  }
  for (const [id, inc] of storeIncome(g, gen, stores)) {
    const s = st.get(g.sites.find((x) => x.id === id)!.owner)!;
    s.storeOwn += inc.own;
    s.storeMarket += inc.market;
    s.storeMwh += inc.ownMwh;
  }
  return st;
}

/** Books revenue (contracts first, the rest at the spot market) and running costs. Returns the report lines. */
function settle(g: GameState, p: Player, s: Output, price: number, out: GameEvent[]): ReportLine[] {
  // the rate of the quarter, before its revenue changes the credit limit
  const rate = interestRate(g, p);
  p.genLast = s.gen;
  p.co2 += s.gen * CO2;
  const lines: ReportLine[] = [];
  const avgCap = s.gen > 0 ? s.val / s.gen : price;
  let left = s.gen;
  let ppa = 0;
  for (const c of p.contracts) {
    const d = Math.min(left, c.vol);
    const short = c.vol - d;
    left -= d;
    const v = d * c.price + short * (c.price - price * 1.15);
    ppa += v;
    lines.push({ kind: 'ppa', amount: Math.round(v), buyer: c.buyer, shortfall: short });
    c.left--;
  }
  const spot = left * avgCap;
  lines.push({ kind: 'spot', amount: Math.round(spot), mwh: left });
  if (s.storeOwn > 0) lines.push({ kind: 'storage', source: 'own', amount: Math.round(s.storeOwn), mwh: s.storeMwh });
  if (s.storeMarket > 0) lines.push({ kind: 'storage', source: 'market', amount: Math.round(s.storeMarket) });
  for (const c of p.contracts) if (c.left <= 0) out.push({ type: 'contractExpired', playerId: p.id, buyer: c.buyer });
  p.contracts = p.contracts.filter((c) => c.left > 0);
  const sales = Math.round(spot + s.storeOwn + s.storeMarket + ppa);
  p.cash += sales;
  // games saved before the credit rework have no sales history
  p.sales = [...(p.sales ?? []), sales].slice(-CREDIT_SALES_QUARTERS);
  let op = 0;
  let ls = 0;
  for (const x of g.sites) {
    if (x.owner !== p.id) continue;
    ls += x.lease * 0.02;
    if (x.built && x.type) op += siteDef(x).opex;
  }
  const interest = p.loan * rate;
  const board = salaries(g, p);
  const hq = HQ_LEVELS[p.hq].upkeep;
  p.cash -= Math.round(op + ls + interest + board + hq);
  lines.push({ kind: 'opex', amount: -Math.round(op) });
  lines.push({ kind: 'lease', amount: -Math.round(ls) });
  lines.push({ kind: 'board', amount: -Math.round(board) });
  lines.push({ kind: 'hq', amount: -Math.round(hq) });
  lines.push({ kind: 'interest', amount: -Math.round(interest), rate });
  return lines;
}

/** The base price drifts towards the target with some noise. */
function movePrice(g: GameState): void {
  const r = randomOf(g);
  g.target *= TARGET_DRIFT;
  g.base += (g.target - g.base) * PRICE_FOLLOW + gauss(r) * g.base * 0.06;
  g.base = clamp(g.base, 35, 260);
}

/** Negative cash is covered by an emergency loan; without credit the human loses and a rival is out. */
function checkSolvency(g: GameState, out: GameEvent[]): void {
  for (const p of g.players) {
    if (p.out || p.cash >= 0) continue;
    const need = Math.ceil(-p.cash / 1e6) * 1e6;
    if (p.loan + need <= creditLimit(g, p)) {
      p.loan += need;
      p.cash += need;
      out.push({ type: 'loanTaken', playerId: p.id, amount: need, emergency: true });
    } else if (p.human) g.over = 'bankrupt';
    else {
      p.out = true;
      p.contracts = [];
      for (const x of g.sites) if (x.owner === p.id) resetSite(x);
      g.res = g.res.filter((o) => o.pid !== p.id);
      emit(g, out, { type: 'playerBankrupt', playerId: p.id });
    }
  }
}

/** Moves to the next quarter: new price, offers and history; checks the end of the game. */
function nextQuarter(g: GameState, out: GameEvent[]): void {
  g.q++;
  g.turn++;
  for (const p of g.players) {
    p.trickUsed = 0;
    p.surveyUsed = 0;
    if (p.detectives && p.detectives.until < g.turn) {
      p.detectives = null;
      out.push({ type: 'detectivesExpired', playerId: p.id });
    }
    for (const k of Object.keys(p.intel)) if (p.intel[k]! < g.turn) delete p.intel[k];
    if (p.discount && p.discount.until < g.turn) p.discount = null;
  }
  if (g.q > 3) {
    g.q = 0;
    g.year++;
  }
  g.price = Math.round(g.base * PRICE_SEASON[g.q]! * 100) / 100;
  g.fx = null;
  updateSpread(g);
  genOffers(g);
  g.priceHist.push(Math.round(g.price));
  g.spreadHist.push(g.spread);
  for (const p of g.players) p.hist.push(p.out ? null : worth(g, p));
  checkAwards(g, out);
  if (!g.over && g.year >= g.endYear) g.over = 'time';
  if (!g.over && g.players.every((p) => p.human || p.out)) g.over = 'monopoly';
  // a bankrupt player has lost anyway: no bonus then
  if (g.over === 'time' || g.over === 'monopoly') climateBonus(g, out);
  else if (!g.over) dealDecisions(g, out);
}

/** End of the game: every company gets the climate bonus for the CO₂ it avoided; it counts in the final worth. */
function climateBonus(g: GameState, out: GameEvent[]): void {
  for (const p of g.players) {
    if (p.out || p.co2 <= 0) continue;
    const amount = Math.round((p.co2 * CO2_BONUS) / 1e4) * 1e4;
    p.cash += amount;
    p.hist[p.hist.length - 1] = worth(g, p);
    emit(g, out, { type: 'climateBonus', playerId: p.id, co2: Math.round(p.co2), amount });
  }
}

/**
 * Ends the quarter: world events, reservations, rival turns, permits, generation and revenue,
 * price, solvency, next quarter. `opponents[i]` plays rival `i + 1`.
 * Throws `EngineError` if a challenge is open or the game is over.
 */
export async function endQuarter(
  state: GameState,
  opponents: (OpponentStrategy | undefined)[],
): Promise<QuarterResult> {
  const blocked = canEndQuarter(state);
  if (blocked) throw new EngineError(blocked);
  const g = clone(state);
  const human = 0;
  const P = g.players[human]!;
  const events: GameEvent[] = [];
  const startCash = P.cash;
  const reportYear = g.year;
  const reportQ = g.q;

  applyWorldEvents(g, events);
  // the rivals act after the world events and before permits are decided: their tricks go in between
  const worldEvents = events.length;
  updateSpread(g);
  const price = g.price * g.fx!.price;
  expireReservations(g);
  advanceGridWorks(g, events);
  raiseFeedIn(g, events);
  g.phase = 'quarterEnd';
  const rivals = await rivalTurns(g, opponents, human);
  g.phase = 'players';
  // after the rivals' turns: like the human, they act on a decision only in the next quarter
  decidePermits(g, events);
  closeDecisions(g, events);
  const output = produce(g, price, events);
  let lines: ReportLine[] = [];
  for (const p of g.players) {
    if (p.out) continue;
    const L = settle(g, p, output.get(p.id)!, price, events);
    if (p.id === human) lines = L.filter((l) => l.amount !== 0);
  }
  movePrice(g);
  checkSolvency(g, events);
  nextQuarter(g, events);
  if (!g.over) await rivalRepairs(g, opponents, human, rivals.log);

  // confrontations by rivals concern their target as well
  const confrontations = rivals.events.filter(isConfrontation);
  let damages = 0;
  for (const e of confrontations)
    if ((e.type === 'trickSucceeded' || e.type === 'trickFailed') && e.targetId === human && e.caught)
      damages += e.damages ?? 0;
  if (damages > 0) lines.push({ kind: 'damages', amount: damages });
  const report: QuarterReport = {
    year: reportYear,
    q: reportQ,
    lines,
    events: eventsForViewer(
      [...events.slice(0, worldEvents), ...confrontations, ...events.slice(worldEvents)].filter((e) =>
        concerns(e, human),
      ),
      human,
    ),
    gen: P.genLast,
    startCash,
    endCash: P.cash,
    price,
  };
  return { state: g, report, rivalActions: rivals.log };
}
