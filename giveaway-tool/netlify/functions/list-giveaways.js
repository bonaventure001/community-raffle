const { giveawaysStore, entriesStore, finalizeIfNeeded, json } = require('./_utils');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});

  const gStore = giveawaysStore();
  const eStore = entriesStore();
  const index = (await gStore.get('__index', { type: 'json' }).catch(() => null)) || [];

  const giveaways = [];
  for (const id of index) {
    let giveaway = await gStore.get(id, { type: 'json' }).catch(() => null);
    if (!giveaway) continue;

    const entries = (await eStore.get(id, { type: 'json' }).catch(() => null)) || [];
    giveaway = await finalizeIfNeeded(giveaway, entries);

    giveaways.push({
      id: giveaway.id,
      name: giveaway.name,
      endTime: giveaway.endTime,
      numWinners: giveaway.numWinners,
      entryCount: entries.length,
      status: giveaway.winners ? 'ended' : 'active',
      // Only usernames are public. Wallet addresses stay host-only.
      winners: giveaway.winners ? giveaway.winners.map((w) => ({ xUsername: w.xUsername })) : null,
    });
  }

  return json(200, { giveaways });
};
