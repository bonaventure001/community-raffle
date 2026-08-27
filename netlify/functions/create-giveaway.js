const crypto = require('crypto');
const { giveawaysStore, requireHost, notifyTelegram, json } = require('./_utils');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!requireHost(event)) return json(401, { error: 'Host access required' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Invalid request body' });
  }

  const name = (body.name || '').trim();
  const endTime = body.endTime;
  const numWinners = Number(body.numWinners);

  if (!name) return json(400, { error: 'Give the raffle a name' });
  if (!endTime || Number.isNaN(new Date(endTime).getTime())) {
    return json(400, { error: 'End time is missing or invalid' });
  }
  if (new Date(endTime).getTime() <= Date.now()) {
    return json(400, { error: 'End time must be in the future' });
  }
  if (!Number.isInteger(numWinners) || numWinners < 1) {
    return json(400, { error: 'Number of winners must be a whole number of at least 1' });
  }

  const store = giveawaysStore();
  const id = crypto.randomUUID();
  const giveaway = {
    id,
    name,
    endTime: new Date(endTime).toISOString(),
    numWinners,
    createdAt: new Date().toISOString(),
    winners: null,
  };

  await store.setJSON(id, giveaway);

  const index = (await store.get('__index', { type: 'json' }).catch(() => null)) || [];
  index.unshift(id);
  await store.setJSON('__index', index);

  const siteUrl = process.env.PUBLIC_SITE_URL;
  await notifyTelegram(
    `🎉 *New raffle live: ${giveaway.name}*\nEnds: ${new Date(giveaway.endTime).toLocaleString()}\nWinners: ${giveaway.numWinners}` +
      (siteUrl ? `\nJoin: ${siteUrl}` : '')
  );

  return json(200, { giveaway });
};
