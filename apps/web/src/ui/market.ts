/** Power market: the trading terminal with the exchange price, delivery obligations and PPA contracts. */
import { esc, eur, money, mwh, QN } from '../format.js';
import { disabledUnless, help, V } from './common.js';

export function vMarket(): string {
  const v = V(),
    contracts = v.me.contracts,
    change = (h: number[]) => {
      const d = h.length > 1 ? h[h.length - 1]! - h[h.length - 2]! : 0;
      return d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${eur(Math.abs(d))}</small>` : '';
    };
  const offers = v.offers
    .map(
      (o) => `<div class="offer"><div class="top"><b>${esc(o.buyer)}</b><span class="bid">${eur(o.price)}</span></div>
    <div class="kv"><span>Menge <b>${mwh(o.vol)}</b>/Q</span><span>Laufzeit <b>${o.quarters} Q</b></span><span>Volumen <b>${money(o.vol * o.quarters * o.price, true)}</b></span></div>
    <div class="row split-row"><span class="muted">noch ${o.expires - v.turn} Q gültig</span><button class="btn small" data-act="accept" data-v="${o.id}" ${disabledUnless({ type: 'acceptContract', offerId: o.id })}>Abschließen</button></div></div>`,
    )
    .join('');
  const act = contracts
    .map(
      (c) =>
        `<tr><td>${esc(c.buyer)}</td><td class="r num">${mwh(c.vol)}</td><td class="r num">${eur(c.price)}</td><td class="r num">${c.left}</td></tr>`,
    )
    .join('');
  const next = v.me.nextGen,
    need = v.me.contractVolume,
    top = Math.max(next, need, 1);
  return `<div class="term"><div class="ticks">
      <span><span class="label">Strompreis</span><b>${eur(v.market.price)}</b>${change(v.market.priceHist)}</span>
      <span><span class="label">Speicher-Spread</span><b>${eur(v.market.spread)}</b>${change(v.market.spreadHist)}</span>
      <span><span class="label">Deine Erzeugung ${QN[v.q]}</span><b>${mwh(next)}</b></span>
      <span><span class="label">Verträge</span><b>${contracts.length}/${v.constants.maxContracts}</b></span></div>
    <div class="grid g2">
    <div class="stack">
      <section class="panel"><h3>Verlauf</h3><div class="chart" data-chart="price"></div>
        ${help('Wie entsteht mein Preis?', 'Strom ohne Vertrag geht automatisch zum Börsenpreis weg. Solarstrom erzielt im Sommer weniger, weil dann alle gleichzeitig einspeisen.')}
        ${help('Womit verdienen Speicher?', 'Am Spread zwischen billigen und teuren Stunden – je mehr Wind und Sonne im Markt, desto größer. Den vollen Spread gibt es für Strom eigener Anlagen in derselben Region, mit zugekauftem Börsenstrom nur die Hälfte.')}</section>
      <section class="panel"><h3>Lieferpflicht</h3>
        <div class="bars duty"><div class="bar"><span>Erzeugung</span><i style="width:${(next / top) * 100}%"></i><span class="mono">${mwh(next)}</span></div><div class="bar"><span>Verkauft</span><i class="${need > next ? 'over' : 'sold'}" style="width:${(need / top) * 100}%"></i><span class="mono">${mwh(need)}</span></div></div>
        ${need > next ? '<span class="chip bad">Mehr verkauft als erzeugt – Zukauf droht</span>' : ''}</section>
    </div>
    <div class="stack">
      <section class="panel"><h3>Angebote</h3><div class="stack">${offers || '<p class="muted">Gerade fragt niemand an.</p>'}</div>
        ${help('Was ist ein Liefervertrag?', 'Ein PPA (Power Purchase Agreement) sichert dir einen festen Preis, verlangt aber die volle Menge. Was fehlt, kaufst du zum Börsenpreis +15 % zu.')}</section>
      ${act ? `<section class="panel"><h3>Laufende Verträge</h3><div class="tw"><table class="t"><thead><tr><th>Abnehmer</th><th class="r">je Q</th><th class="r">Preis</th><th class="r">Rest</th></tr></thead><tbody>${act}</tbody></table></div></section>` : ''}
    </div></div></div>`;
}
