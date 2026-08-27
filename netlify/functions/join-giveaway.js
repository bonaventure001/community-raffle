const { giveawaysStore, entriesStore, verifyXProof, json } = require('./_utils');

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
  const walletAddress = (body.walletAddress || '').trim();
  const verifiedToken = body.verifiedToken;

  if (!giveawayId) return json(400, { error: 'Missing giveaway' });
  if (!verifiedToken) return json(401, { error: 'Please verify with X first' });
  if (!walletAddress || !looksLikeWallet(walletAddress)) {
    return json(400, { error: "That wallet address doesn't look right" });
  }

  const proof = verifyXProof(verifiedToken);
  if (!proof) return json(401, { error: 'Your X verification expired — please verify again' });

  const gStore = giveawaysStore();
  const giveaway = await gStore.get(giveawayId, { type: 'json' }).catch(() => null);
  if (!giveaway) return json(404, { error: 'Raffle not found' });
  if (giveaway.winners || Date.now() >= new Date(giveaway.endTime).getTime()) {
    return json(400, { error: 'This raffle has already ended' });
  }

  const eStore = entriesStore();
  const entries = (await eStore.get(giveawayId, { type: 'json' }).catch(() => null)) || [];

  // One entry per real X account - this is the Sybil defense. Re-joining
  // with the same X account just updates the wallet on file.
  const existing = entries.find((e) => e.xUserId === proof.xUserId);
  if (existing) {
    existing.walletAddress = walletAddress;
    existing.updatedAt = new Date().toISOString();
  } else {
    entries.push({
      xUserId: proof.xUserId,
      xUsername: proof.xUsername,
      walletAddress,
      joinedAt: new Date().toISOString(),
    });
  }

  await eStore.setJSON(giveawayId, entries);
  return json(200, { ok: true, entryCount: entries.length, xUsername: proof.xUsername });
};
