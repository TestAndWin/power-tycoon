/** Bank tab: loan, credit limit, borrowing and repaying. */
import { INTEREST_FREE_SHARE, PLANT_BOOK, PLANT_BOOK_MIN, PLANT_DEPRECIATION, rateFor } from '@power-tycoon/engine';
import { esc, money, pct as pctOf, qStr } from '../format.js';
import { S } from '../state.js';
import { reportLineText } from '../texts.js';
import { disabledUnless, help, meP, V } from './common.js';

const pct = (x: number): string => pctOf(x, 2);

const BORROW_STEPS = [5e6, 20e6, 50e6];
const REPAY_STEPS = [5e6, 20e6];

export function vBank(): string {
  const v = V(),
    P = meP(),
    C = v.constants,
    cr = v.me.credit,
    lim = v.me.creditLimit,
    free = Math.max(0, lim - P.loan);
  const used = lim > 0 ? Math.min(1, P.loan / lim) : 0;
  const parts = [
    { t: 'Anlagen & Flächen', n: cr.assets, c: 'var(--c0)' },
    { t: 'Stromerlös', n: cr.sales, c: 'var(--c2)' },
    { t: 'Förderkredit', n: cr.boost, c: 'var(--gold)' },
    // the bank fills a small credit line up to its minimum
    { t: 'Aufgefüllt bis zum Mindestrahmen', n: lim - cr.assets - cr.sales - cr.boost, c: 'var(--line)' },
  ];
  const sum = Math.max(
    1,
    parts.reduce((a, x) => a + x.n, 0),
  );
  return `<div class="grid g2e">${statement()}<section class="panel stack"><h2>Kredit</h2>
    <div class="figs"><span><span class="label">Aufgenommen</span><b>${money(P.loan, true)}</b></span><span><span class="label">Noch frei</span><b>${money(free, true)}</b></span><span><span class="label">Zins je Quartal</span><b>${pct(v.me.interest)}</b><small>${money(P.loan * v.me.interest, true)}</small></span></div>
    <div class="gauge" role="img" aria-label="${pctOf(used, 0)} des Rahmens von ${money(lim, true)} genutzt"><i style="width:${used * 100}%"></i><b style="left:${INTEREST_FREE_SHARE * 100}%"></b></div>
    <div class="gaugecap"><span>${pctOf(used, 0)} von ${money(lim, true)} genutzt</span><span>ab ${pctOf(INTEREST_FREE_SHARE, 0)} steigt der Zins</span></div>
    <div class="row">${borrowButtons(free)}</div>
    <div class="row">${repayButtons(P.loan)}</div>
    ${help(
      'Wie steigt der Zins?',
      `Bis ${pct(INTEREST_FREE_SHARE)} des Rahmens zahlst du ${pct(C.interest)}, darüber steigt der Satz stufenlos für den ganzen Kredit: ${pct(rateFor(lim * 0.75, lim))} bei drei Vierteln, ${pct(C.interest + C.interestRisk)} bei vollem Rahmen.${free > 0 ? ` Schöpfst du ihn aus, kostet das ${money(lim * rateFor(lim, lim), true)} je Quartal.` : ''} Der Rahmen wird jedes Quartal neu berechnet.`,
    )}
    <h3 class="subhead">Dein Rahmen: ${money(lim, true)}</h3>
    <div class="split" aria-hidden="true">${parts.map((x) => (x.n > 0 ? `<i style="width:${(x.n / sum) * 100}%;background:${x.c}"></i>` : '')).join('')}</div>
    <ul class="splitkey">${parts.map((x) => `<li><i class="dot" style="--oc:${x.c}"></i><span>${x.t}</span><b>${x.n >= 1 ? money(x.n, true) : '–'}</b></li>`).join('')}</ul>
    ${help(
      'Was zählt zum Rahmen?',
      `${pct(C.creditAssets)} vom Buchwert deiner Anlagen und Flächen, dazu das ${C.creditSales}-Fache des mittleren Stromerlöses der letzten ${C.creditSalesQuarters} Quartale, mindestens aber ${money(C.minCredit, true)}. Eine neue Anlage zählt ${pct(PLANT_BOOK)} der Baukosten und verliert je Betriebsquartal ${pct(PLANT_DEPRECIATION)} davon, bis ${pct(PLANT_BOOK_MIN)}. Liegst du mindestens ${pct(C.creditBoostFrom)} hinter dem Spitzenreiter, gibt die Förderbank ${pct(C.creditBoost)} des Rückstands dazu.`,
    )}
    ${help('Was, wenn die Kasse leer ist?', 'Rutscht sie zum Quartalsende ins Minus, gibt es einen Notkredit. Reicht der Rahmen dafür nicht, ist dein Konzern insolvent.')}
  </section></div>`;
}

/** The account statement: the bookings of the last quarter and what happened since. */
function statement(): string {
  const v = V(),
    P = meP(),
    rep = S.report;
  const row = (t: string, n: number, cls = '') =>
    `<tr class="${cls}"><td>${esc(t)}</td><td class="r ${n < 0 ? 'down' : ''}">${money(n)}</td></tr>`;
  if (!rep)
    return `<section class="statement letter"><header><b>HAUSBANK</b><span>${qStr(v.year, v.q)}</span></header>
      <p class="holder">An ${esc(P.name)}</p>
      ${
        v.turn
          ? '<p>der Auszug des letzten Quartals liegt auf diesem Gerät nicht vor. Den nächsten bekommst du nach dem Quartalsabschluss.</p>'
          : `<p>willkommen bei der Hausbank! Dein Konto ist eröffnet, dein Kreditrahmen beträgt ${money(v.me.creditLimit, true)}.</p><p>Den ersten Kontoauszug mit allen Buchungen bekommst du nach dem Quartalsabschluss.</p>`
      }
      <p>Bis ${pctOf(INTEREST_FREE_SHARE, 0)} des Rahmens gilt der Grundzins, darüber wird es teurer. Mit jeder Anlage am Netz wächst der Rahmen.</p>
      <p class="sig">Mit besten Grüßen<b>Deine Hausbank</b></p>
      <table><tfoot>${row('Kontostand', P.cash)}</tfoot></table></section>`;
  const since = P.cash - rep.endCash;
  const rows =
    row(`Alter Kontostand`, rep.startCash, 'old') +
    rep.lines.map((l) => row(reportLineText(l), l.amount)).join('') +
    row(`Kontostand nach ${qStr(rep.year, rep.q)}`, rep.endCash, 'old') +
    (since ? row('Aufträge und Kredite seither', since) : '');
  return `<section class="statement"><header><b>HAUSBANK</b><span>Kontoauszug ${qStr(v.year, v.q)}</span></header>
    <p class="holder">${esc(P.name)}</p>
    <table><tbody>${rows}</tbody><tfoot>${row('Kontostand', P.cash)}</tfoot></table></section>`;
}

/**
 * Fixed amounts only below the free credit, then "Rahmen ausschöpfen" with the exact rest (in whole euros).
 * Without free credit all fixed buttons stay visible but disabled.
 */
function borrowButtons(free: number): string {
  const rest = Math.floor(free);
  const fixed = BORROW_STEPS.filter((a) => !rest || a < rest).map(
    (a) =>
      `<button class="btn" data-act="borrow" data-v="${a}" ${disabledUnless({ type: 'borrow', amount: a })}>+ ${money(a, true)}</button>`,
  );
  const all = rest
    ? `<button class="btn" data-act="borrow" data-v="${rest}" ${disabledUnless({ type: 'borrow', amount: rest })}>Rahmen ausschöpfen <small>${money(rest, true)}</small></button>`
    : '';
  return fixed.join('') + all;
}

/**
 * Fixed amounts only below the loan (a larger amount would repay the rest, which "Alles tilgen" does
 * with the exact amount). Without a loan all buttons stay visible but disabled.
 */
function repayButtons(loan: number): string {
  const fixed = REPAY_STEPS.filter((a) => !loan || a < loan).map(
    (a) =>
      `<button class="btn" data-act="repay" data-v="${a}" ${disabledUnless({ type: 'repay', amount: a })}>${money(a, true)} tilgen</button>`,
  );
  const all = `<button class="btn" data-act="repay" data-v="all" ${disabledUnless({ type: 'repay', amount: 'all' })}>Alles tilgen${loan ? ` <small>${money(loan, true)}</small>` : ''}</button>`;
  return fixed.join('') + all;
}
