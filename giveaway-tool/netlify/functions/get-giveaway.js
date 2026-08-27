const { giveawaysStore, entriesStore, finalizeIfNeeded, requireHost, json } = require('./_utils');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (!requireHost(event)) return json(401, { error: 'Host access required' });

  const id = event.queryStringParameters && event.queryStringParameters.id;
  if (!id) return json(400, { error: 'Missing id' });

  const gStore = giveawaysStore();
  let giveaway = await gStore.get(id, { type: 'json' }).catch(() => null);
  if (!giveaway) return json(404, { error: 'Raffle not found' });

  const eStore = entriesStore();
  const entries = (await eStore.get(id, { type: 'json' }).catch(() => null)) || [];
  giveaway = await finalizeIfNeeded(giveaway, entries);

  return json(200, { giveaway, entries });
};
