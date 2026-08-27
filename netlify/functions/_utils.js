const crypto = require('crypto');
const { getStore } = require('@netlify/blobs');

// Some Netlify projects don't auto-inject Blobs credentials into functions.
// If BLOBS_SITE_ID / BLOBS_TOKEN are set, connect explicitly; otherwise fall
// back to the automatic context Netlify normally provides.
function storeConfig(name) {
  if (process.env.BLOBS_SITE_ID && process.env.BLOBS_TOKEN) {
    return { name, siteID: process.env.BLOBS_SITE_ID, token: process.env.BLOBS_TOKEN };
  }
  return name;
}

// Two stores: one for giveaway records, one for entry lists (keyed by giveaway id).
function giveawaysStore() {
  return getStore(storeConfig('giveaways'));
}
function entriesStore() {
  return getStore(storeConfig('entries'));
}

function getSecret() {
  const secret = process.env.TOKEN_SECRET;
  if (!secret) {
    throw new Error('TOKEN_SECRET is not set. Add it in Site settings > Environment variables.');
  }
  return secret;
}

// Minimal signed session token (HMAC), no external JWT library needed.
function sign(payload) {
  const secret = getSecret();
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verify(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  let secret;
  try {
    secret = getSecret();
  } catch {
    return null;
  }
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function requireHost(event) {
  const header = event.headers.authorization || event.headers.Authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : header;
  const payload = verify(token);
  return Boolean(payload && payload.role === 'host');
}

// Checks a short-lived proof issued after a successful "Sign in with X" flow.
// Returns { xUserId, xUsername } if valid, or null.
function verifyXProof(token) {
  const payload = verify(token);
  if (!payload || payload.role !== 'x-verified' || !payload.xUserId) return null;
  return { xUserId: payload.xUserId, xUsername: payload.xUsername };
}

// Best-effort Telegram announcement. Silently does nothing if not configured,
// and never throws — a notification failure should never break the raffle.
async function notifyTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
        disable_web_page_preview: true,
      }),
    });
  } catch {
    // ignore — best effort only
  }
}

function json(status, body) {
  return {
    statusCode: status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    },
    body: JSON.stringify(body),
  };
}

// Fisher-Yates using a CSPRNG so draws can't be predicted or biased.
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Draws winners exactly once: if a giveaway's end time has passed and it
// hasn't been finalized yet, pick winners now and persist them permanently.
async function finalizeIfNeeded(giveaway, entries) {
  if (giveaway.winners) return giveaway;
  if (Date.now() < new Date(giveaway.endTime).getTime()) return giveaway;

  const pool = shuffle(entries);
  const winners = pool.slice(0, giveaway.numWinners).map((e) => ({
    xUsername: e.xUsername,
    walletAddress: e.walletAddress,
  }));

  const finalized = { ...giveaway, winners, finalizedAt: new Date().toISOString() };
  await giveawaysStore().setJSON(finalized.id, finalized);

  const winnerList = winners.length
    ? winners.map((w) => `@${w.xUsername}`).join(', ')
    : '_no entries — nobody to draw from_';
  const siteUrl = process.env.PUBLIC_SITE_URL;
  await notifyTelegram(
    `🏆 *${finalized.name}* has ended!\nWinners: ${winnerList}` + (siteUrl ? `\n${siteUrl}` : '')
  );

  return finalized;
}

module.exports = {
  giveawaysStore,
  entriesStore,
  sign,
  verify,
  requireHost,
  verifyXProof,
  notifyTelegram,
  json,
  shuffle,
  finalizeIfNeeded,
};
