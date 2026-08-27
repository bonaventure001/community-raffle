const { giveawaysStore, entriesStore, json } = require('./_utils');

// Loose but useful sanity check - catches empty/garbage input without
// being strict about which chain the wallet address is on.
function looksLikeWallet(value) {
  return /^[a-zA-Z0-9]{20,64}$/.test(value.replace(/^0x/i, ''));
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Invalid request body' });
  }

  const giveawayId = body.giveawayId;
  const xUsername = (body.xUsername || '').trim().replace(/^@/, '');
  const walletAddress = (body.walletAddress || '').trim();

  if (!giveawayId) return json(400, { error: 'Missing giveaway' });
  if (!xUsername) return json(400, { error: 'X username is required' });
  if (!walletAddress || !looksLikeWallet(walletAddress)) {
    return json(400, { error: 'That wallet address doesn\'t look right' });
  }

  const gStore = giveawaysStore();
  const giveaway = await gStore.get(giveawayId, { type: 'json' }).catch(() => null);
  if (!giveaway) return json(404, { error: 'Raffle not found' });
  if (giveaway.winners || Date.now() >= new Date(giveaway.endTime).getTime()) {
    return json(400, { error: 'This raffle has already ended' });
  }

  const eStore = entriesStore();
  const entries = (await eStore.get(giveawayId, { type: 'json' }).catch(() => null)) || [];

  const existing = entries.find(
    (e) => e.walletAddress.toLowerCase() === walletAddress.toLowerCase()
  );
  if (existing) {
    existing.xUsername = xUsername;
    existing.updatedAt = new Date().toISOString();
  } else {
    entries.push({ xUsername, walletAddress, joinedAt: new Date().toISOString() });
  }

  await eStore.setJSON(giveawayId, entries);
  return json(200, { ok: true, entryCount: entries.length });
};
