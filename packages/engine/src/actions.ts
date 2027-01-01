/**
 * Player actions: port of the legacy `A` handlers (legacy/src/ui.js) and `pay()`.
 * Every action type has one handler that bundles its rule check, its price and its effect.
 * An action is validated first (`validateAction`), then executed on a clone.
 * Rivals go through exactly the same code.
 */
import {
  DEPARTMENT_KEYS,
  DETECTIVE_QUARTERS,
  DETECTIVES,
  duelSeconds,
  EXEC_EFFECTS,
  EXEC_GRADES,
  EXEC_SEVERANCE,
  HQ_LEVELS,
  MAX_CONTRACTS,
  MAX_TRICKS,
  PLANT_SIZE_KEYS,
  PLANTS,
  plantDef,
  REPOWER_QUARTERS,
  EXPAND_MW,
  EXPAND_QUARTERS,
  RESERVE_COST,
  RESERVE_MW,
  RESERVE_QUARTERS,
  SELF_REPAIR_COST,
  SPY_COST,
  SPY_QUARTERS,
  TRICK_SUSPECTED,
  TRICKS,
} from './data.js';
import { finishBuild, publicChallenge, ratedKind, resolveChallenge, startChallenge } from './challenges.js';
import { applyDecision, checkDecision, decisionPrice, freeSeats, isGone } from './decisions.js';
import { emit } from './events.js';
import { pick, randint, randomOf } from './rng.js';
import {
  buildPrice,
  clone,
  consumeReserve,
  creditLimit,
  duelRivals,
  execCost,
  expandCost,
  gridWork,
  quartersLeft,
  execSalary,
  execPower,
  freeGrid,
  hasIntel,
  isStore,
  plantTypesFor,
  regionOk,
  repowerGridCost,
  feedMw,
  plugIn,
  raiseLimit,
  repowerNeed,
  repowerPrice,
  resetSite,
  sellValue,
  serviceCost,
  siteById,
  siteDef,
  siteMw,
  surveyCost,
  surveyLimit,
  termStart,
  trickOdds,
  trickTargets,
  unreservedGrid,
  breakDown,
} from './rules.js';
import type {
  Action,
  ActionResult,
  ActionType,
  Department,
  ErrorCode,
  GameEvent,
  GameState,
  PlantSize,
  PlantType,
  Player,
  PlayerId,
  Site,
  TrickType,
} from './types.js';

type ActionOf<K extends ActionType> = Extract<Action, { type: K }>;

interface Ctx<A extends Action> {
  g: GameState;
  pid: PlayerId;
  p: Player;
  a: A;
  /** The target site, for actions with a `siteId`. */
  x: A extends { siteId: string } ? Site : undefined;
}

interface Handler<A extends Action> {
  /** The action targets a site (`siteId`), which must exist. */
  site?: true;
  /** Allowed while a challenge is open (only the minigame result). */
  duringChallenge?: true;
  /** Rule check; the price is checked afterwards. */
  validate(c: Ctx<A>): ErrorCode | null;
  /** What the action costs right now (default 0). */
  price?(c: Ctx<A>): number;
  execute(c: Ctx<A>, cost: number, out: GameEvent[]): void;
}

const boardMember = (p: Player, d: Department) => p.board.find((e) => e.dept === d);
const ownSite = (c: { x: Site; pid: PlayerId }): ErrorCode | null => (c.x.owner === c.pid ? null : 'notOwner');
const freeSite = (c: { x: Site }): ErrorCode | null => (c.x.owner >= 0 ? 'siteTaken' : null);
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const repayAmount = (p: Player, amount: number | 'all'): number =>
  amount === 'all' ? p.loan : Math.min(amount, p.loan);
/** Another player that is still in the game. */
const rivalOk = (g: GameState, pid: PlayerId, target: unknown): target is PlayerId =>
  typeof target === 'number' && target !== pid && !!g.players[target] && !g.players[target]!.out;

/** The rival that races player `pid` for the grid connection of `x` (see `duelRivals`), or null. */
function duelRival(g: GameState, pid: PlayerId, x: Site): PlayerId | null {
  const ids = duelRivals(g, pid, x);
  return ids.length ? pick(randomOf(g), ids) : null;
}

function applyTrick(g: GameState, type: TrickType, x: Site): void {
  const r = randomOf(g);
  if (type === 'klage') {
    // a permit that was already granted is confirmed after the review, unless the lawsuit wins (`killed`)
    if (x.permit === 'approved') x.rejectMod = -1;
    x.permit = 'pending';
    x.permitLeft = Math.max(x.permitLeft, 0) + 2;
    if (r() < 0.15) {
      x.permitLeft = 0;
      x.killed = true;
    }
  } else if (type === 'bi') x.curtail = 2;
  else breakDown(g, x, 'hack');
}

const HANDLERS: { [K in ActionType]: Handler<ActionOf<K>> } = {
  survey: {
    site: true,
    validate: (c) =>
      freeSite(c) ??
      (c.x.surveyed.includes(c.pid) ? 'alreadySurveyed' : c.p.surveyUsed >= surveyLimit(c.p) ? 'surveyLimit' : null),
    price: (c) => surveyCost(c.x),
    execute({ g, p, pid, x }, cost, out) {
      p.cash -= cost;
      p.surveyUsed++;
      x.surveyed.push(pid);
      emit(g, out, { type: 'siteSurveyed', playerId: pid, siteId: x.id, cost });
    },
  },
  lease: {
    site: true,
    validate: freeSite,
    price: (c) => c.x.lease,
    execute({ g, p, pid, x }, cost, out) {
      p.cash -= cost;
      x.owner = pid;
      x.leasePaid = cost;
      emit(g, out, { type: 'siteLeased', playerId: pid, siteId: x.id, amount: cost });
    },
  },
  applyPermit: {
    site: true,
    validate(c) {
      const { x, a } = c;
      const err = ownSite(c);
      if (err) return err;
      if (!plantTypesFor(x).includes(a.plantType)) return 'invalidPlantType';
      if (a.size !== undefined && !PLANT_SIZE_KEYS.includes(a.size)) return 'invalidPlantType';
      const size = a.size ?? 'std';
      if (!x.type) return null;
      if (x.permit === 'rejected') return x.type !== a.plantType ? 'invalidPlantType' : null;
      // change of mind: a running application is replaced, an approved permit stays until the new one is decided
      if (x.built) return 'invalidState';
      const same = (o: { type: PlantType | null; size: PlantSize }) => o.type === a.plantType && o.size === size;
      if (same(x) || (x.alt && same(x.alt))) return 'invalidState';
      return null;
    },
    price: (c) => plantDef(c.a.plantType, c.a.size ?? 'std').permit,
    execute({ g, p, pid, x, a }, cost, out) {
      p.cash -= cost;
      const size = a.size ?? 'std';
      const left = randint(randomOf(g), ...plantDef(a.plantType, size).permitQ);
      if (x.type && x.permit === 'approved') {
        x.alt = { type: a.plantType, left, size };
        emit(g, out, {
          type: 'permitApplied',
          playerId: pid,
          siteId: x.id,
          plantType: a.plantType,
          cost,
          quarters: left,
          size,
        });
        return;
      }
      x.type = a.plantType;
      x.size = size;
      x.permitPaid = cost;
      x.permit = 'pending';
      x.killed = false;
      x.rejectMod = 0;
      x.permitLeft = left;
      emit(g, out, {
        type: 'permitApplied',
        playerId: pid,
        siteId: x.id,
        plantType: a.plantType,
        cost,
        quarters: x.permitLeft,
        size,
      });
    },
  },
  changePlantType: {
    site: true,
    validate: (c) => ownSite(c) ?? (c.x.permit !== 'rejected' ? 'invalidState' : null),
    execute({ g, pid, x }, _cost, out) {
      x.type = null;
      x.permit = null;
      x.alt = null;
      // a half-assembled plant of the old type is lost
      x.fail = false;
      x.invested = 0;
      emit(g, out, { type: 'plantTypeCleared', playerId: pid, siteId: x.id });
    },
  },
  build: {
    site: true,
    validate: (c) => ownSite(c) ?? (c.x.permit !== 'approved' || c.x.built ? 'invalidState' : null),
    price: ({ g, p, x }) => buildPrice(g, p, x.type!, x.size, x.fail),
    execute({ g, p, pid, x }, cost, out) {
      const t = x.type!;
      p.cash -= cost;
      x.alt = null;
      emit(g, out, { type: 'buildStarted', playerId: pid, siteId: x.id, plantType: t, cost, retry: x.fail });
      if (x.fail) return startChallenge(g, pid, 'rotor', x, 'retry', out);
      x.invested = cost;
      if (PLANTS[t].cls === 'wind' || t === 'solar') startChallenge(g, pid, 'layout', x, 'build', out);
      else if (isStore(t)) startChallenge(g, pid, 'storage', x, 'build', out);
      else {
        x.eff = 1;
        finishBuild(g, pid, x, out);
      }
    },
  },
  connectGrid: {
    site: true,
    validate(c) {
      const { g, pid, x } = c;
      const err = ownSite(c);
      if (err) return err;
      if (!x.built || (x.grid && x.gridMw === undefined)) return 'invalidState';
      // any free capacity will do: the plant then feeds in up to that limit
      if (freeGrid(g, x.r, pid) <= 0) return 'noGridCapacity';
      return null;
    },
    // the connection is paid once
    price: (c) => (c.x.grid || c.x.off ? 0 : siteDef(c.x).grid),
    execute({ g, p, pid, x }, cost, out) {
      if (x.grid) return consumeReserve(g, x.r, pid, raiseLimit(x, freeGrid(g, x.r, pid), out));
      if (x.off) {
        const mw = plugIn(g, x);
        return emit(g, out, { type: 'plantSwitched', playerId: pid, siteId: x.id, on: true, mw });
      }
      p.cash -= cost;
      const rival = duelRival(g, pid, x);
      if (rival === null) return startChallenge(g, pid, 'cable', x, 'connect', out);
      // the grid & engineering board member wins time in the duel
      const extra = 1 + EXEC_EFFECTS.grid.duelTime * execPower(p, 'grid');
      const seconds = Math.round(duelSeconds(x.r) * extra);
      startChallenge(g, pid, 'cable', x, 'connect', out, { playerId: rival, seconds });
    },
  },
  switchOff: {
    site: true,
    // not while it is out of operation for repowering or lent to the grid operator
    validate: (c) => ownSite(c) ?? (!c.x.grid || c.x.offline > 0 ? 'invalidState' : null),
    execute({ g, pid, x }, _cost, out) {
      const mw = feedMw(x);
      x.grid = false;
      x.off = true;
      delete x.gridMw;
      emit(g, out, { type: 'plantSwitched', playerId: pid, siteId: x.id, on: false, mw });
    },
  },
  repower: {
    site: true,
    validate(c) {
      const { g, pid, x } = c;
      const err = ownSite(c);
      if (err) return err;
      if (!x.type || !x.built || !x.grid || x.size !== 'std' || x.fault || x.offline > 0) return 'invalidState';
      if (freeGrid(g, x.r, pid) < repowerNeed(x)) return 'noGridCapacity';
      return null;
    },
    price: (c) => repowerPrice(c.g, c.p, c.x.type!),
    execute({ g, p, pid, x }, cost, out) {
      p.cash -= cost;
      consumeReserve(g, x.r, pid, repowerNeed(x));
      x.size = 'large';
      delete x.gridMw;
      x.invested += cost - repowerGridCost(x.type!);
      x.gridPaid += repowerGridCost(x.type!);
      x.offline = REPOWER_QUARTERS;
      emit(g, out, { type: 'repowered', playerId: pid, siteId: x.id, mw: siteMw(x), cost });
    },
  },
  repairSelf: {
    site: true,
    validate: (c) => ownSite(c) ?? (!c.x.fault || !c.x.grid ? 'invalidState' : null),
    price: () => SELF_REPAIR_COST,
    execute({ g, p, pid, x }, cost, out) {
      p.cash -= cost;
      startChallenge(g, pid, 'frequency', x, 'repair', out);
    },
  },
  repairService: {
    site: true,
    validate: (c) => ownSite(c) ?? (!c.x.fault || !c.x.grid ? 'invalidState' : null),
    price: (c) => serviceCost(c.x.type!, c.x.size),
    execute({ g, p, pid, x }, cost, out) {
      p.cash -= cost;
      x.fault = false;
      emit(g, out, { type: 'repaired', playerId: pid, siteId: x.id, method: 'service', cost });
    },
  },
  sellSite: {
    site: true,
    validate: ownSite,
    execute({ g, p, pid, x }, _cost, out) {
      const val = sellValue(x);
      p.cash += val;
      resetSite(x);
      emit(g, out, { type: 'siteSold', playerId: pid, siteId: x.id, amount: val });
    },
  },
  reserveGrid: {
    validate({ g, a }) {
      if (!regionOk(a.region)) return 'unknownRegion';
      // own reservations do not count as free here, or the same capacity could be reserved twice
      return unreservedGrid(g, a.region) < RESERVE_MW ? 'noGridCapacity' : null;
    },
    price: () => RESERVE_COST,
    execute({ g, p, pid, a }, cost, out) {
      p.cash -= cost;
      g.res.push({ pid, r: a.region, mw: RESERVE_MW, left: RESERVE_QUARTERS });
      emit(g, out, { type: 'gridReserved', playerId: pid, region: a.region, mw: RESERVE_MW, cost });
    },
  },
  expandGrid: {
    validate({ g, a }) {
      if (!regionOk(a.region)) return 'unknownRegion';
      // it must be finished before the last quarter is over
      if (quartersLeft(g) <= EXPAND_QUARTERS) return 'invalidState';
      return gridWork(g, a.region) ? 'gridWorkRunning' : null;
    },
    price: ({ g, a }) => (regionOk(a.region) ? expandCost(g, a.region) : 0),
    execute({ g, p, pid, a }, cost, out) {
      p.cash -= cost;
      (g.works ??= []).push({ pid, r: a.region, mw: EXPAND_MW, left: EXPAND_QUARTERS });
      g.expansions = { ...g.expansions, [a.region]: (g.expansions?.[a.region] ?? 0) + 1 };
      emit(g, out, { type: 'gridWorkStarted', playerId: pid, region: a.region, mw: EXPAND_MW, cost });
    },
  },
  acceptContract: {
    validate({ g, p, a }) {
      if (p.contracts.length >= MAX_CONTRACTS) return 'contractLimit';
      return g.offers.some((o) => o.id === a.offerId) ? null : 'unknownOffer';
    },
    execute({ g, p, pid, a }, _cost, out) {
      const o = g.offers.find((o) => o.id === a.offerId)!;
      g.offers = g.offers.filter((q) => q !== o);
      // the trading board member negotiates a better price
      const price = o.price + EXEC_EFFECTS.trade.ppa * execPower(p, 'trade');
      p.contracts.push({ id: o.id, buyer: o.buyer, vol: o.vol, quarters: o.quarters, price, left: o.quarters });
      emit(g, out, {
        type: 'contractAccepted',
        playerId: pid,
        offerId: o.id,
        buyer: o.buyer,
        vol: o.vol,
        price,
        quarters: o.quarters,
      });
    },
  },
  borrow: {
    validate({ g, p, a }) {
      if (!isAmount(a.amount)) return 'invalidAmount';
      return p.loan + a.amount > creditLimit(g, p) ? 'creditLimit' : null;
    },
    execute({ g, p, pid, a }, _cost, out) {
      p.loan += a.amount;
      p.cash += a.amount;
      emit(g, out, { type: 'loanTaken', playerId: pid, amount: a.amount, emergency: false });
    },
  },
  repay: {
    validate({ p, a }) {
      if (a.amount !== 'all' && !isAmount(a.amount)) return 'invalidAmount';
      const amt = repayAmount(p, a.amount);
      if (amt <= 0) return 'invalidAmount';
      return p.cash < amt ? 'insufficientFunds' : null;
    },
    execute({ g, p, pid, a }, _cost, out) {
      const amt = repayAmount(p, a.amount);
      p.cash -= amt;
      p.loan -= amt;
      emit(g, out, { type: 'loanRepaid', playerId: pid, amount: amt });
    },
  },
  lobby: {
    site: true,
    validate({ g, pid, p, a, x }) {
      if (!(a.trick in TRICKS)) return 'unknownTrick';
      if (!trickTargets(g, a.trick, pid).includes(x)) return 'invalidTarget';
      if (!hasIntel(g, pid, x.owner)) return 'noSpyReport';
      return p.trickUsed >= MAX_TRICKS ? 'trickLimit' : null;
    },
    price: (c) => TRICKS[c.a.trick].cost,
    execute({ g, p, pid, a, x }, cost, out) {
      const T = TRICKS[a.trick];
      const r = randomOf(g);
      p.cash -= cost;
      p.trickUsed++;
      const targetId = x.owner as PlayerId;
      const target = g.players[targetId]!;
      const odds = trickOdds(a.trick, target.detectives?.level, execPower(p, 'law'));
      // a caught actor pays the fine to the state and damages to the target (court; the target's lawyers get more)
      const court = (caught: boolean) => {
        if (!caught) return { caught, fine: 0, damages: 0 };
        const damages = Math.round(T.damages * (1 + EXEC_EFFECTS.law.damages * execPower(target, 'law')));
        p.cash -= T.fine + damages;
        target.cash += damages;
        return { caught, fine: T.fine, damages };
      };
      // after a lawsuit, won or lost, the site has peace for a while
      if (a.trick === 'klage') x.suedTurn = g.turn;
      if (r() < odds.success) {
        const contested = a.trick === 'klage' && x.permit === 'approved';
        applyTrick(g, a.trick, x);
        const verdict = court(odds.caughtIfSucceeded > 0 && r() < odds.caughtIfSucceeded);
        const suspected = verdict.caught || r() < TRICK_SUSPECTED;
        emit(g, out, {
          type: 'trickSucceeded',
          actorId: pid,
          targetId,
          trick: a.trick,
          siteId: x.id,
          suspected,
          ...(contested ? { contested } : {}),
          ...(verdict.caught ? verdict : {}),
        });
      } else {
        const verdict = court(odds.caughtIfFailed > 0 && r() < odds.caughtIfFailed);
        emit(g, out, {
          type: 'trickFailed',
          actorId: pid,
          targetId,
          trick: a.trick,
          siteId: x.id,
          defended: !!target.detectives,
          ...verdict,
        });
      }
    },
  },
  spy: {
    validate({ g, pid, a }) {
      if (!rivalOk(g, pid, a.targetId)) return 'invalidTarget';
      return hasIntel(g, pid, a.targetId) ? 'invalidState' : null;
    },
    price: () => SPY_COST,
    execute({ g, p, pid, a }, cost, out) {
      p.cash -= cost;
      const det = g.players[a.targetId]!.detectives;
      const caught = !!det && randomOf(g)() < DETECTIVES[det.level].catchSpy;
      if (!caught) p.intel[a.targetId] = g.turn + SPY_QUARTERS - 1;
      emit(g, out, { type: 'spied', playerId: pid, targetId: a.targetId, cost, caught });
    },
  },
  hireDetectives: {
    validate({ p, a }) {
      if (!Object.hasOwn(DETECTIVES, a.level)) return 'invalidState';
      const det = p.detectives;
      // an upgrade to the better agency is allowed at any time
      return det && (det.level === 'pro' || a.level === 'basic') ? 'detectivesActive' : null;
    },
    price: (c) => DETECTIVES[c.a.level].cost,
    execute({ g, p, pid, a }, cost, out) {
      p.cash -= cost;
      p.detectives = { level: a.level, until: termStart(g) + DETECTIVE_QUARTERS - 1 };
      emit(g, out, { type: 'detectivesHired', playerId: pid, level: a.level, quarters: DETECTIVE_QUARTERS, cost });
    },
  },
  hireExecutive: {
    validate({ p, a }) {
      if (!DEPARTMENT_KEYS.includes(a.dept) || !Object.hasOwn(EXEC_GRADES, a.grade)) return 'invalidTarget';
      if (p.board.some((e) => e.dept === a.dept)) return 'invalidState';
      if (isGone(p, a.dept, a.grade)) return 'executiveGone';
      return freeSeats(p) <= 0 ? 'boardFull' : null;
    },
    price: (c) => execCost(c.g, c.a.grade).fee,
    execute({ g, p, pid, a }, cost, out) {
      p.cash -= cost;
      p.board.push({ dept: a.dept, grade: a.grade, since: g.turn });
      emit(g, out, { type: 'executiveHired', playerId: pid, dept: a.dept, grade: a.grade, cost });
    },
  },
  fireExecutive: {
    validate({ p, a }) {
      const e = boardMember(p, a.dept);
      // a poached member is leaving anyway: firing must not keep them available for a rehire
      return !e ? 'invalidTarget' : e.leaving ? 'invalidState' : null;
    },
    price: ({ g, p, a }) => execSalary(g, boardMember(p, a.dept)!) * EXEC_SEVERANCE,
    execute({ g, p, pid, a }, cost, out) {
      const e = boardMember(p, a.dept)!;
      p.cash -= cost;
      p.board = p.board.filter((b) => b !== e);
      emit(g, out, { type: 'executiveLeft', playerId: pid, dept: e.dept, grade: e.grade, cost, poached: false });
    },
  },
  upgradeHq: {
    validate: ({ p }) => (p.hq >= 3 ? 'invalidState' : null),
    price: ({ p }) => HQ_LEVELS[(p.hq + 1) as 1 | 2 | 3].cost,
    execute({ g, p, pid }, cost, out) {
      p.cash -= cost;
      p.hq = (p.hq + 1) as 1 | 2 | 3;
      p.hqPaid += cost;
      emit(g, out, { type: 'hqUpgraded', playerId: pid, level: p.hq, cost });
    },
  },
  decide: {
    validate: ({ g, p, a }) => checkDecision(g, p, a.option),
    price: ({ g, p, a }) => decisionPrice(g, p, a.option),
    execute({ g, p, a }, cost, out) {
      applyDecision(g, p, a.option, cost, false, out);
    },
  },
  minigameResult: {
    duringChallenge: true,
    validate({ g, pid, a }) {
      const ch = g.challenge;
      if (!ch || ch.playerId !== pid) return 'noChallenge';
      if (ch.id !== a.challengeId) return 'challengeMismatch';
      if (ratedKind(ch.kind))
        return typeof a.outcome === 'number' && Number.isFinite(a.outcome) ? null : 'invalidOutcome';
      return typeof a.outcome === 'boolean' ? null : 'invalidOutcome';
    },
    execute({ g, a }, _cost, out) {
      resolveChallenge(g, g.challenge!, a.outcome, out);
    },
  },
};

/** Errors that only block an otherwise applicable action for now (money, capacity, limits). */
const BLOCKING = new Set<ErrorCode>([
  'insufficientFunds',
  'noGridCapacity',
  'gridWorkRunning',
  'creditLimit',
  'contractLimit',
  'trickLimit',
  'surveyLimit',
  'noSpyReport',
  'detectivesActive',
  'boardFull',
  'hqLocked',
]);
export const isBlocking = (e: ErrorCode): boolean => BLOCKING.has(e);

type Prepared =
  { error: ErrorCode; cost?: number } | { error: null; handler: Handler<Action>; ctx: Ctx<Action>; cost: number };

/** Looks up the handler and the context of `a` and runs all checks. Never mutates. */
function prepare(g: GameState, pid: PlayerId, a: Action): Prepared {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return { error: 'unknownAction' };
  const p = g.players[pid];
  if (!p) return { error: 'unknownPlayer' };
  if (g.over) return { error: 'gameOver' };
  if (p.out) return { error: 'playerOut' };
  if (!Object.hasOwn(HANDLERS, a.type)) return { error: 'unknownAction' };
  const handler = HANDLERS[a.type] as Handler<Action>;
  if (g.challenge && !handler.duringChallenge) return { error: 'challengeOpen' };
  let x: Site | undefined;
  if (handler.site) {
    x = siteById(g, (a as { siteId: string }).siteId);
    if (!x) return { error: 'unknownSite' };
  }
  const ctx = { g, pid, p, a, x } as Ctx<Action>;
  const err = handler.validate(ctx);
  if (err && !isBlocking(err)) return { error: err };
  const cost = handler.price?.(ctx) ?? 0;
  if (err) return { error: err, cost };
  if (p.cash < cost) return { error: 'insufficientFunds', cost };
  return { error: null, handler, ctx, cost };
}

/** Returns the error code if `a` is not allowed for player `pid`, else null. Never mutates. */
export const validateAction = (g: GameState, pid: PlayerId, a: Action): ErrorCode | null => prepare(g, pid, a).error;

/** Like `validateAction`, plus the price (known for allowed and for blocked actions). */
export function checkAction(g: GameState, pid: PlayerId, a: Action): { error: ErrorCode | null; cost?: number } {
  const { error, cost } = prepare(g, pid, a);
  return { error, cost };
}

/** Validates and executes in place. Used by the engine for rival turns. */
export function applyActionInPlace(g: GameState, pid: PlayerId, a: Action, out: GameEvent[]): ErrorCode | null {
  const res = prepare(g, pid, a);
  if (res.error) return res.error;
  res.handler.execute(res.ctx, res.cost, out);
  return null;
}

/** Applies one action of player `pid`. A rejected action leaves `state` untouched. */
export function applyAction(state: GameState, pid: PlayerId, action: Action): ActionResult {
  const err = validateAction(state, pid, action);
  if (err) return { ok: false, error: err };
  const g = clone(state);
  const events: GameEvent[] = [];
  applyActionInPlace(g, pid, action, events);
  const ch = g.challenge && g.challenge.playerId === pid ? publicChallenge(g.challenge) : null;
  return { ok: true, state: g, events, challenge: ch };
}
