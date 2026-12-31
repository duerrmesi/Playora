import crypto from 'node:crypto';
import { config, calcFeeBreakdown } from './config.js';

// In-memory store for simulator mode & payment mirroring
const simPayments = new Map();
const simPots = new Map();
const serverCache = { data: null, fetchedAt: 0 };
const newsCache = { data: null, fetchedAt: 0 };

function makeSimId(prefix) {
  return `${prefix}_test_${crypto.randomBytes(8).toString('base64url').replace(/[-_]/g, 'X').slice(0, 10)}`;
}

async function hugoFetch(path, { key = config.hugopayKey, method = 'GET', body } = {}) {
  const res = await fetch(`${config.apiBaseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = data?.error?.code || `http_${res.status}`;
    const msg = data?.error?.message || `API-Fehler (${res.status})`;
    const err = new Error(msg);
    err.code = code;
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

export function isLivePayments() {
  return config.hugopayConfigured;
}

export async function createPotPayment({ order, payerSub, amount, pot, title, returnUrl, holdHours = 4 }) {
  const safeAmount = Math.floor(Number(amount));
  if (!Number.isFinite(safeAmount) || safeAmount < config.minStake) {
    throw new Error(`Mindesteinsatz ist $${config.minStake.toLocaleString('de-DE')}.`);
  }
  const cleanTitle = String(title || 'Spielhalle Duell')
    .replace(/[^a-zA-Z0-9 .,:!?'()+\-/&]/g, '')
    .slice(0, 60);

  if (config.hugopayConfigured) {
    return hugoFetch('/v1/payments', {
      method: 'POST',
      body: {
        order,
        payer: payerSub,
        amount: safeAmount,
        to: 'open',
        pot,
        title: cleanTitle,
        return_url: returnUrl,
        fee: config.feeBps,
        hold_hours: holdHours,
      },
    });
  }

  // Simulator matching the exact HugoPay v1 response schema
  for (const existing of simPayments.values()) {
    if (existing.order === order) return existing;
  }

  const now = Date.now();
  const id = makeSimId('p');
  const fee = Math.floor((safeAmount * config.feeBps) / 10000);
  const tax = Math.floor(fee / 2);
  const share = fee - tax;

  const payment = {
    id,
    to: 'open',
    state: 'waiting',
    order,
    pot,
    title: cleanTitle,
    amount: safeAmount,
    back: 0,
    used: 0,
    fee,
    tax,
    share,
    payer: payerSub,
    got: [],
    created_at: new Date(now).toISOString(),
    due_at: new Date(now + 15 * 60_000).toISOString(),
    ended_at: null,
    url: `${config.publicUrl}/#sim-pay/${id}`,
    simulated: true,
  };
  simPayments.set(id, payment);

  let potRec = simPots.get(pot);
  if (!potRec) {
    potRec = {
      pot,
      state: 'waiting',
      total: 0,
      fee: 0,
      paid_out: 0,
      to_share: 0,
      got: [],
      due_at: new Date(now + holdHours * 3600_000).toISOString(),
      payments: [],
      simulated: true,
    };
    simPots.set(pot, potRec);
  }
  potRec.payments.push(id);
  return payment;
}

export async function confirmSimPayment(paymentId, payerSub) {
  const payment = simPayments.get(paymentId);
  if (!payment) throw new Error('Zahlung nicht gefunden.');
  if (payment.payer !== payerSub) throw new Error('Diese Zahlung gehört nicht zu deinem Konto.');
  if (payment.state !== 'waiting') return payment;

  payment.state = 'held';
  payment.due_at = new Date(Date.now() + 4 * 3600_000).toISOString();

  const potRec = simPots.get(payment.pot);
  if (potRec) {
    potRec.state = 'held';
    potRec.total += payment.amount;
    potRec.fee += payment.fee;
    potRec.to_share = potRec.total - potRec.fee - potRec.paid_out;
  }
  return payment;
}

export async function getPayment(paymentId) {
  if (config.hugopayConfigured && !String(paymentId).startsWith('p_test_') || (config.hugopayConfigured && !simPayments.has(paymentId))) {
    return hugoFetch(`/v1/payments/${encodeURIComponent(paymentId)}`);
  }
  const p = simPayments.get(paymentId);
  if (!p) throw new Error('not_found');
  return p;
}

export async function getPot(potName) {
  if (config.hugopayConfigured && !simPots.has(potName)) {
    return hugoFetch(`/v1/pots/${encodeURIComponent(potName)}`);
  }
  const potRec = simPots.get(potName);
  if (!potRec) return null;
  const payments = potRec.payments
    .map((id) => simPayments.get(id))
    .filter(Boolean)
    .map((p) => ({ id: p.id, amount: p.amount, state: p.state, payer: p.payer }));
  return { ...potRec, payments };
}

export async function settlePot(potName, payouts) {
  if (config.hugopayConfigured && !simPots.has(potName)) {
    return hugoFetch(`/v1/pots/${encodeURIComponent(potName)}/settle`, {
      method: 'POST',
      body: { to: payouts },
    });
  }
  const potRec = simPots.get(potName);
  if (!potRec) return null;
  if (potRec.state === 'settled' || potRec.state === 'refunded') return potRec;

  const heldPayments = potRec.payments
    .map((id) => simPayments.get(id))
    .filter((p) => p && p.state === 'held');

  const total = heldPayments.reduce((s, p) => s + p.amount, 0);
  const fee = heldPayments.reduce((s, p) => s + p.fee, 0);
  const toShare = total - fee;

  const sumOut = payouts.reduce((s, p) => s + p.amount, 0);
  if (sumOut !== toShare && toShare > 0) {
    // Normalize exact rounding difference onto first recipient so sim stays accurate
    if (payouts.length > 0) {
      payouts = payouts.map((p, idx) =>
        idx === 0 ? { ...p, amount: p.amount + (toShare - sumOut) } : p
      );
    }
  }

  for (const p of heldPayments) {
    p.state = 'settled';
    p.due_at = null;
    p.ended_at = new Date().toISOString();
  }

  potRec.state = 'settled';
  potRec.total = total;
  potRec.fee = fee;
  potRec.to_share = toShare;
  potRec.got = payouts;
  potRec.due_at = null;
  return { ...potRec, payments: heldPayments.map((p) => ({ id: p.id, amount: p.amount })) };
}

export async function refundPot(potName) {
  if (config.hugopayConfigured && !simPots.has(potName)) {
    return hugoFetch(`/v1/pots/${encodeURIComponent(potName)}/refund`, {
      method: 'POST',
      body: {},
    });
  }
  const potRec = simPots.get(potName);
  if (!potRec) return null;
  if (potRec.state === 'settled' || potRec.state === 'refunded') return potRec;

  const payments = potRec.payments.map((id) => simPayments.get(id)).filter(Boolean);
  for (const p of payments) {
    if (p.state === 'held') {
      p.state = 'refunded';
      p.back = p.amount;
      p.fee = 0;
      p.tax = 0;
      p.share = 0;
      p.due_at = null;
      p.ended_at = new Date().toISOString();
    } else if (p.state === 'waiting') {
      p.state = 'cancelled';
      p.due_at = null;
      p.ended_at = new Date().toISOString();
    }
  }
  potRec.state = 'refunded';
  potRec.fee = 0;
  potRec.to_share = 0;
  potRec.due_at = null;
  return { ...potRec, payments: payments.map((p) => ({ id: p.id, amount: p.amount })) };
}

export async function getServerStatus() {
  const now = Date.now();
  if (serverCache.data && now - serverCache.fetchedAt < 30_000) {
    return serverCache.data;
  }
  if (config.hugoreadConfigured) {
    try {
      const data = await hugoFetch('/v1/server', { key: config.hugoreadKey });
      serverCache.data = { ...data, simulated: false };
      serverCache.fetchedAt = now;
      return serverCache.data;
    } catch {
      // Fallback safely without breaking UI
    }
  }
  const data = {
    online: true,
    players: 1284,
    updated_at: new Date().toISOString(),
    simulated: true,
  };
  serverCache.data = data;
  serverCache.fetchedAt = now;
  return data;
}

export async function getServerNews() {
  const now = Date.now();
  if (newsCache.data && now - newsCache.fetchedAt < 5 * 60_000) {
    return newsCache.data;
  }
  if (config.hugoreadConfigured) {
    try {
      const data = await hugoFetch('/v1/news?lang=de', { key: config.hugoreadKey });
      newsCache.data = { ...data, simulated: false };
      newsCache.fetchedAt = now;
      return newsCache.data;
    } catch {
      // Fallback safely
    }
  }
  const data = {
    updated_at: new Date().toISOString(),
    simulated: true,
    items: [
      { title: 'Community-Websites & HugoPay gestartet', day: '2026-12-27', url: 'https://www.hugosmp.net/websites/' },
      { title: 'HugoPay senkt die Gebühren-Steuer auf 50 %', day: '2026-12-27', url: 'https://www.hugosmp.net/websites/docs/' },
      { title: 'Alle Websites wechseln bis 1. Februar auf HugoAuth', day: '2026-12-27', url: 'https://www.hugosmp.net/websites/rules/' },
    ],
  };
  newsCache.data = data;
  newsCache.fetchedAt = now;
  return data;
}

export function previewMatchPot(stake, playerCount = 2) {
  return calcFeeBreakdown(Math.floor(Number(stake) || 0), playerCount, config.feeBps);
}

export function getSimPayment(id) {
  return simPayments.get(id) || null;
}
