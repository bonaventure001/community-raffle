const activeList = document.getElementById('active-list');
const endedList = document.getElementById('ended-list');
const modalRoot = document.getElementById('modal-root');

let giveaways = [];
let cachedConfig = null;

function fmtCountdown(ms) {
  if (ms <= 0) return 'Drawing winners…';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function ticketHTML(g) {
  const isActive = g.status === 'active';
  const endDate = new Date(g.endTime);
  const stub = isActive
    ? `<button class="ticket__cta" data-join="${g.id}">Join raffle</button>`
    : `<div class="ticket__stamp">Drawn ✕</div>`;

  const meta = isActive
    ? `<div class="ticket__meta">
         <span><strong>${g.entryCount}</strong> entered</span>
         <span><strong>${g.numWinners}</strong> winner${g.numWinners > 1 ? 's' : ''}</span>
       </div>
       <div class="countdown" data-countdown="${g.endTime}">${fmtCountdown(endDate - Date.now())}</div>`
    : `<div class="ticket__meta">
         <span><strong>${g.entryCount}</strong> entered</span>
         <span><strong>${g.numWinners}</strong> winner${g.numWinners > 1 ? 's' : ''}</span>
       </div>
       <div class="winners-list">
         ${
           g.winners && g.winners.length
             ? 'Winners: ' + g.winners.map((w) => `<strong>@${escapeHTML(w.xUsername)}</strong>`).join(', ')
             : 'No entries — nobody to draw from.'
         }
       </div>`;

  return `
    <div class="ticket">
      <div class="ticket__main">
        <span class="pill ${isActive ? 'pill--live' : 'pill--ended'}">${isActive ? 'Live' : 'Ended'}</span>
        <p class="ticket__name">${escapeHTML(g.name)}</p>
        ${meta}
      </div>
      <div class="ticket__stub">${stub}</div>
    </div>
  `;
}

function render() {
  const active = giveaways.filter((g) => g.status === 'active');
  const ended = giveaways.filter((g) => g.status === 'ended');

  activeList.innerHTML = active.length
    ? active.map(ticketHTML).join('')
    : '<div class="empty-state">No live raffles right now. Check back soon.</div>';

  endedList.innerHTML = ended.length
    ? ended.map(ticketHTML).join('')
    : '<div class="empty-state">Nothing here yet.</div>';

  document.querySelectorAll('[data-join]').forEach((btn) => {
    btn.addEventListener('click', () => openJoinModal(btn.getAttribute('data-join')));
  });
}

function tickCountdowns() {
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const end = new Date(el.getAttribute('data-countdown'));
    const remaining = end - Date.now();
    el.textContent = fmtCountdown(remaining);
    if (remaining <= 0) loadGiveaways();
  });
}

async function loadGiveaways() {
  try {
    const res = await fetch('/api/list-giveaways');
    const data = await res.json();
    giveaways = data.giveaways || [];
    render();
  } catch (err) {
    activeList.innerHTML = '<div class="empty-state">Couldn\'t load raffles. Refresh to try again.</div>';
  }
}

async function getConfig() {
  if (cachedConfig) return cachedConfig;
  const res = await fetch('/api/config');
  cachedConfig = await res.json();
  return cachedConfig;
}

// ---- PKCE helpers for "Sign in with X" ----

function base64UrlEncode(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function randomPkceString(length = 64) {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return base64UrlEncode(arr.buffer).slice(0, length);
}

async function sha256Base64Url(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return base64UrlEncode(digest);
}

async function startXVerification(giveawayId) {
  const config = await getConfig();
  if (!config.xClientId || !config.siteUrl) {
    throw new Error('X sign-in is not set up yet — ask the host to configure it.');
  }

  const codeVerifier = randomPkceString(64);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const state = randomPkceString(32);

  sessionStorage.setItem('x_pkce', JSON.stringify({ state, codeVerifier, giveawayId }));

  const redirectUri = `${config.siteUrl.replace(/\/$/, '')}/x-callback.html`;
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.xClientId,
    redirect_uri: redirectUri,
    scope: 'users.read tweet.read',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  window.location.href = `https://x.com/i/oauth2/authorize?${params.toString()}`;
}

function getVerifiedProof(giveawayId) {
  try {
    return JSON.parse(sessionStorage.getItem(`x_verified_${giveawayId}`) || 'null');
  } catch {
    return null;
  }
}

// ---- Join modal ----

function renderVerifyStep(giveaway) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="backdrop">
      <div class="modal">
        <h3>${escapeHTML(giveaway.name)}</h3>
        <p class="sub">Verify with X to join — one entry per X account.</p>
        <div id="verify-msg"></div>
        <div class="modal-actions">
          <button class="btn btn--ghost" id="cancel-verify">Cancel</button>
          <button class="btn btn--primary" id="start-verify">Continue with X</button>
        </div>
      </div>
    </div>
  `;
  const close = () => { modalRoot.innerHTML = ''; };
  document.getElementById('backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') close(); });
  document.getElementById('cancel-verify').addEventListener('click', close);
  document.getElementById('start-verify').addEventListener('click', async () => {
    const btn = document.getElementById('start-verify');
    const msgEl = document.getElementById('verify-msg');
    btn.disabled = true;
    btn.textContent = 'Redirecting…';
    try {
      await startXVerification(giveaway.id);
    } catch (err) {
      msgEl.innerHTML = `<div class="msg msg--error">${escapeHTML(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = 'Continue with X';
    }
  });
}

function renderWalletStep(giveaway, proof) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="backdrop">
      <div class="modal">
        <h3>${escapeHTML(giveaway.name)}</h3>
        <p class="sub">Verified as <strong>@${escapeHTML(proof.xUsername)}</strong>. Add your wallet to finish joining.</p>
        <div class="field">
          <label for="wallet">Wallet address</label>
          <input id="wallet" class="wallet" placeholder="0x…" autocomplete="off" />
        </div>
        <div id="join-msg"></div>
        <div class="modal-actions">
          <button class="btn btn--ghost" id="cancel-join">Cancel</button>
          <button class="btn btn--primary" id="submit-join">Join raffle</button>
        </div>
      </div>
    </div>
  `;
  const close = () => { modalRoot.innerHTML = ''; };
  document.getElementById('backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') close(); });
  document.getElementById('cancel-join').addEventListener('click', close);

  document.getElementById('submit-join').addEventListener('click', async () => {
    const walletAddress = document.getElementById('wallet').value.trim();
    const msgEl = document.getElementById('join-msg');
    const submitBtn = document.getElementById('submit-join');

    if (!walletAddress) {
      msgEl.innerHTML = '<div class="msg msg--error">Wallet address is required.</div>';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Joining…';

    try {
      const res = await fetch('/api/join-giveaway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ giveawayId: giveaway.id, walletAddress, verifiedToken: proof.token }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');

      sessionStorage.removeItem(`x_verified_${giveaway.id}`);
      msgEl.innerHTML = '<div class="msg msg--success">You\'re in! Good luck.</div>';
      submitBtn.textContent = 'Joined ✓';
      loadGiveaways();
      setTimeout(close, 1200);
    } catch (err) {
      msgEl.innerHTML = `<div class="msg msg--error">${escapeHTML(err.message)}</div>`;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Join raffle';
      if (/expired/i.test(err.message)) {
        sessionStorage.removeItem(`x_verified_${giveaway.id}`);
      }
    }
  });
}

function openJoinModal(giveawayId) {
  const giveaway = giveaways.find((g) => g.id === giveawayId);
  if (!giveaway) return;

  const proof = getVerifiedProof(giveawayId);
  if (proof && proof.token) {
    renderWalletStep(giveaway, proof);
  } else {
    renderVerifyStep(giveaway);
  }
}

// If we just came back from X verification, jump straight to the wallet step.
function checkForReturnFromVerification() {
  const params = new URLSearchParams(window.location.search);
  const joinId = params.get('join');
  if (!joinId) return;

  history.replaceState({}, '', window.location.pathname);

  const tryOpen = () => {
    const giveaway = giveaways.find((g) => g.id === joinId);
    const proof = getVerifiedProof(joinId);
    if (giveaway && proof) {
      renderWalletStep(giveaway, proof);
    }
  };

  if (giveaways.length) tryOpen();
  else {
    const check = setInterval(() => {
      if (giveaways.length) {
        clearInterval(check);
        tryOpen();
      }
    }, 200);
  }
}

loadGiveaways().then(checkForReturnFromVerification);
setInterval(loadGiveaways, 20000);
setInterval(tickCountdowns, 1000);
