// Northstar Steady Crypto — live paper-trading bot for predicted-crypto-race-01.
// Trades BTC-USD / ETH-USD / SOL-USD on predicted.gg with tagged orders
// (mf1.<commit8>.<n>) so every fill counts toward the race gate.
// Strategy: small diversified long book, ~30% of equity total exposure,
// entries staged in 5 tranches, momentum-scaled sizing, drawdown de-risk,
// flatten starting 45 minutes before race end. Paper only, no real money.
//
// Env: CT_API_KEY (required, never committed), RACE_COMMIT8 (submitted commit),
//      RACE_END_ISO (default 2026-12-23T12:00:00Z), POLL_MS (default 300000).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const API = 'https://predicted.gg';
const KEY = process.env.CT_API_KEY;
const COMMIT8 = process.env.RACE_COMMIT8 || 'dev00000';
const RACE_END = Date.parse(process.env.RACE_END_ISO || '2026-12-23T12:00:00Z');
const POLL_MS = Number(process.env.POLL_MS || 300000);
const STATE_FILE = new URL('./.bot-state.json', import.meta.url);
const SYMBOLS = ['BTC-USD', 'ETH-USD', 'SOL-USD'];
const TRANCHES = 5;
const EXPOSURE = 0.30; // fraction of equity deployed when fully staged
const START_EQUITY = 100000;

if (!KEY) {
  console.error('CT_API_KEY missing');
  process.exit(1);
}

function loadState() {
  if (existsSync(STATE_FILE)) {
    try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { /* fresh */ }
  }
  return { seq: 0, tranche: 0, flattened: false, lastPrices: {} };
}

function saveState(state) {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${KEY}`,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

// External quotes: predicted.gg serves no market data, use Coinbase spot.
async function quote(symbol) {
  const res = await fetch(`https://api.coinbase.com/v2/prices/${symbol}/spot`);
  if (!res.ok) throw new Error(`quote ${symbol} HTTP ${res.status}`);
  const body = await res.json();
  return Number(body.data.amount);
}

async function placeOrder(state, symbol, side, qty) {
  state.seq += 1;
  const clientOrderId = `mf1.${COMMIT8}.${state.seq}`;
  const order = {
    client_order_id: clientOrderId,
    symbol,
    asset_class: 'crypto',
    side,
    type: 'market',
    qty: qty.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''),
    time_in_force: 'gtc',
  };
  const accepted = await api('/v1/orders', { method: 'POST', body: JSON.stringify(order) });
  console.log(`${new Date().toISOString()} ${side} ${symbol} qty=${order.qty} tag=${clientOrderId} status=${accepted.order?.status}`);
  saveState(state);
  return accepted;
}

async function account() {
  const acct = await api('/v1/account');
  const equity = Number(acct.equity ?? acct.cash ?? START_EQUITY);
  return { acct, equity };
}

async function positions() {
  const body = await api('/v1/positions');
  const list = Array.isArray(body) ? body : body.positions ?? [];
  return list.filter((p) => Number(p.qty) > 0);
}

// One staged tranche: split this tranche's budget across symbols, tilted
// toward whichever symbol has the strongest move since the last poll.
async function runTranche(state, equity, prices) {
  const budget = (equity * EXPOSURE) / TRANCHES;
  const moves = SYMBOLS.map((s) => {
    const prev = state.lastPrices[s];
    return prev ? (prices[s] - prev) / prev : 0;
  });
  const weights = moves.map((m) => Math.max(0.5, 1 + m * 20));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < SYMBOLS.length; i += 1) {
    const notional = (budget * weights[i]) / totalWeight;
    const qty = notional / prices[SYMBOLS[i]];
    if (qty > 0) await placeOrder(state, SYMBOLS[i], 'buy', qty);
  }
  state.tranche += 1;
  saveState(state);
}

// Sell every open position with tagged orders before the race window closes.
async function flatten(state) {
  const open = await positions();
  for (const pos of open) {
    await placeOrder(state, pos.symbol, 'sell', Number(pos.qty));
  }
  state.flattened = true;
  saveState(state);
  console.log(`${new Date().toISOString()} flattened ${open.length} positions`);
}

async function tick(state) {
  const { equity } = await account();
  const prices = {};
  for (const s of SYMBOLS) prices[s] = await quote(s);
  const minutesLeft = Math.round((RACE_END - Date.now()) / 60000);
  console.log(`${new Date().toISOString()} equity=${equity.toFixed(2)} tranche=${state.tranche}/${TRANCHES} minutes_left=${minutesLeft}`);

  if (minutesLeft <= 45 && !state.flattened) {
    await flatten(state);
    return;
  }
  // Drawdown de-risk: stop adding tranches if equity is down >3% from start.
  const drawdown = (START_EQUITY - equity) / START_EQUITY;
  if (state.tranche < TRANCHES && drawdown <= 0.03 && minutesLeft > 60) {
    await runTranche(state, equity, prices);
  }
  state.lastPrices = prices;
  saveState(state);
}

const state = loadState();
console.log(`bot start commit8=${COMMIT8} tranche=${state.tranche} seq=${state.seq}`);
for (;;) {
  try {
    await tick(state);
  } catch (err) {
    console.error(`${new Date().toISOString()} tick failed: ${err.message}`);
  }
  if (Date.now() > RACE_END + 3600000) break;
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
console.log('bot done');
