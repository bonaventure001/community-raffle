const { json } = require('./_utils');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  return json(200, {
    xClientId: process.env.X_CLIENT_ID || null,
    siteUrl: process.env.PUBLIC_SITE_URL || null,
  });
};
