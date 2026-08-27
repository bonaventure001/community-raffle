const { sign, json } = require('./_utils');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Invalid request body' });
  }

  const hostPassword = process.env.HOST_PASSWORD;
  if (!hostPassword) {
    return json(500, { error: 'HOST_PASSWORD is not set on the server yet.' });
  }
  if (body.password !== hostPassword) {
    return json(401, { error: 'Incorrect password' });
  }

  const token = sign({ role: 'host', exp: Date.now() + 1000 * 60 * 60 * 24 * 7 }); // 7 days
  return json(200, { token });
};
