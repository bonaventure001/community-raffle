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

  const { code, codeVerifier } = body;
  if (!code || !codeVerifier) return json(400, { error: 'Missing verification details' });

  const clientId = process.env.X_CLIENT_ID;
  const clientSecret = process.env.X_CLIENT_SECRET;
  const siteUrl = process.env.PUBLIC_SITE_URL;
  if (!clientId || !clientSecret || !siteUrl) {
    return json(500, { error: 'X sign-in is not configured on the server yet.' });
  }

  const redirectUri = `${siteUrl.replace(/\/$/, '')}/x-callback.html`;
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  try {
    const tokenRes = await fetch('https://api.x.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return json(400, { error: tokenData.error_description || 'Could not verify with X' });
    }

    const meRes = await fetch('https://api.x.com/2/users/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const meData = await meRes.json();
    if (!meRes.ok || !meData.data) {
      return json(400, { error: 'Could not read your X profile' });
    }

    const { id: xUserId, username: xUsername } = meData.data;
    // 15-minute window to finish joining the raffle with this verified identity.
    const proofToken = sign({
      role: 'x-verified',
      xUserId,
      xUsername,
      exp: Date.now() + 1000 * 60 * 15,
    });

    return json(200, { token: proofToken, xUsername });
  } catch (err) {
    return json(500, { error: 'X verification failed. Please try again.' });
  }
};
