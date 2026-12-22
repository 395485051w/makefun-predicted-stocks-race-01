// Northstar Equities: intraday relative-strength pairs for predicted.gg.
//
// Why pairs instead of an outright index bet: the race score is
// MPPM(gamma=10), so variance is punished hard and a paid place needs a
// positive score. A dollar-neutral long-strong / short-weak book keeps
// most of the intraday dispersion signal while cancelling much of the
// market direction that would otherwise dominate a single session.
// Gross exposure is capped well below buying power for the same reason:
// with gamma=10, doubling size on a coin-flip direction lowers the
// certainty equivalent even when the expected return is positive.
//
// The venue serves no quotes, so prices come from the caller:
//   UNIVERSE_JSON='[{"symbol":"SPY","price":725.4,"prevClose":731.5,
//                    "open":728.9,"beta":1}, ...]'
// or a file named by UNIVERSE_FILE with the same JSON array.
// Orders are only sent when LIVE=1; otherwise the plan is printed.

import { readFileSync } from 'node:fs';

const API = (process.env.PREDICTED_API_URL || 'https://api.predicted.gg').replace(/\/+$/, '');
const GROSS_CAP = 0.65;      // fraction of equity, long + short
const NAME_CAP = 0.22;       // fraction of equity per symbol
const MIN_EDGE = 0.0015;     // relative-strength gap needed to trade a name

function env(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`missing ${name}`);
  return value;
}

async function api(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${env('CT_API_KEY')}`,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

// Score each name by how it has done versus the market today, blending
// the move from yesterday's close (the day's story) with the move from
// the open (whether that story is still being bought or sold now).
export function scoreUniverse(rows) {
  const spy = rows.find((r) => r.symbol === 'SPY');
  const marketDay = spy ? spy.price / spy.prevClose - 1 : 0;
  const marketOpen = spy ? spy.price / spy.open - 1 : 0;
  return rows
    .filter((r) => r.symbol !== 'SPY' && r.price > 0 && r.prevClose > 0 && r.open > 0)
    .map((r) => {
      const beta = Number(r.beta ?? 1);
      const relDay = (r.price / r.prevClose - 1) - beta * marketDay;
      const relOpen = (r.price / r.open - 1) - beta * marketOpen;
      return { ...r, beta, relDay, relOpen, score: 0.65 * relDay + 0.35 * relOpen };
    })
    .sort((a, b) => b.score - a.score);
}

// Long the strongest names, short the weakest, equal dollars on each
// side, weighted by score magnitude and clipped by the per-name cap.
export function buildPlan(rows, equity) {
  const scored = scoreUniverse(rows);
  const longs = scored.filter((r) => r.score > MIN_EDGE).slice(0, 3);
  const shorts = scored.filter((r) => r.score < -MIN_EDGE).slice(-3).reverse();
  if (!longs.length || !shorts.length) return { scored, orders: [] };

  const sideBudget = (equity * GROSS_CAP) / 2;
  const allocate = (names, side) => {
    const weights = names.map((r) => Math.abs(r.score));
    const total = weights.reduce((a, b) => a + b, 0);
    return names.map((r, i) => ({
      symbol: r.symbol,
      side,
      score: Number(r.score.toFixed(5)),
      notional: Math.round(Math.min(sideBudget * (weights[i] / total), equity * NAME_CAP)),
    })).filter((o) => o.notional >= 500);
  };
  return { scored, orders: [...allocate(longs, 'buy'), ...allocate(shorts, 'sell')] };
}

// Split every order into tranches. Scaling in over the session averages
// the entry, gives the book a chance to be stopped between tranches,
// and naturally produces the fill count the race requires.
export function tranche(orders, parts = 3) {
  const out = [];
  for (let part = 0; part < parts; part += 1) {
    for (const order of orders) {
      const notional = Math.round(order.notional / parts);
      if (notional >= 250) out.push({ ...order, notional, tranche: part + 1 });
    }
  }
  return out;
}

async function place(order, seq, commit8) {
  const body = {
    client_order_id: `mf1.${commit8}.${seq}`,
    symbol: order.symbol,
    asset_class: 'stock',
    side: order.side,
    type: 'market',
    time_in_force: 'day',
  };
  if (order.qty) body.qty = String(order.qty);
  else body.notional = String(order.notional);
  const accepted = await api('/v1/orders', { method: 'POST', body: JSON.stringify(body) });
  console.log(`${body.client_order_id} ${order.side} ${order.symbol} ` +
    `${order.qty ?? '$' + order.notional} -> ${accepted.order?.status ?? 'accepted'}`);
  return accepted;
}

async function flatten(commit8, startSeq) {
  const { items = [] } = await api('/v1/positions');
  let seq = startSeq;
  for (const pos of items) {
    const qty = Number(pos.qty);
    if (!qty) continue;
    // Exact quantity from the venue, every decimal, so no dust remains.
    await place(
      { symbol: pos.symbol, side: qty > 0 ? 'sell' : 'buy', qty: Math.abs(qty).toFixed(9) },
      seq, commit8,
    );
    seq += 1;
  }
  return seq;
}

async function main() {
  const commit8 = env('RACE_COMMIT8').toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(commit8)) throw new Error('RACE_COMMIT8 must be 8 hex chars');
  const startSeq = Number(process.env.START_SEQ ?? '1');
  const live = process.env.LIVE === '1';

  if (process.argv.includes('--flatten')) {
    if (!live) { console.log('dry run: would flatten all positions'); return; }
    await flatten(commit8, startSeq);
    return;
  }

  const raw = process.env.UNIVERSE_FILE
    ? readFileSync(process.env.UNIVERSE_FILE, 'utf8')
    : env('UNIVERSE_JSON');
  const account = await api('/v1/account');
  const equity = Number(account.equity);
  const { scored, orders } = buildPlan(JSON.parse(raw), equity);
  console.log('scores', scored.map((r) => `${r.symbol}:${(r.score * 100).toFixed(2)}%`).join(' '));
  const parts = Number(process.env.TRANCHES ?? '3');
  const only = Number(process.env.ONLY_TRANCHE ?? '0');
  const queue = tranche(orders, parts).filter((o) => !only || o.tranche === only);
  console.log('plan', JSON.stringify(queue));
  if (!live) { console.log('dry run: set LIVE=1 to place'); return; }

  let seq = startSeq;
  for (const order of queue) {
    await place(order, seq, commit8);
    seq += 1;
  }
  const after = await api('/v1/account');
  console.log(`equity ${after.equity} cash ${after.cash} fees ${after.fees_total}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
