const TOKEN_KEY = 'raffle_host_token';

const loginScreen = document.getElementById('login-screen');
const dashboard = document.getElementById('dashboard');
const logoutBtn = document.getElementById('logout-btn');
const modalRoot = document.getElementById('modal-root');

function getToken() { return localStorage.getItem(TOKEN_KEY); }
function setToken(t) { localStorage.setItem(TOKEN_KEY, t); }
function clearToken() { localStorage.removeItem(TOKEN_KEY); }

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function authedFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${getToken()}` },
  });
  if (res.status === 401) {
    clearToken();
    showLogin();
    throw new Error('Session expired — log in again.');
  }
  return res;
}

function showLogin() {
  loginScreen.hidden = false;
  dashboard.hidden = true;
  logoutBtn.hidden = true;
}

function showDashboard() {
  loginScreen.hidden = true;
  dashboard.hidden = false;
  logoutBtn.hidden = false;
  renderDashboard();
}

document.getElementById('login-btn').addEventListener('click', async () => {
  const password = document.getElementById('password').value;
  const msgEl = document.getElementById('login-msg');
  const btn = document.getElementById('login-btn');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');
    setToken(data.token);
    showDashboard();
  } catch (err) {
    msgEl.innerHTML = `<div class="msg msg--error">${escapeHTML(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Log in';
  }
});

document.getElementById('password').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('login-btn').click();
});

logoutBtn.addEventListener('click', () => {
  clearToken();
  showLogin();
});

function dashboardShell() {
  dashboard.innerHTML = `
    <div class="panel">
      <h2>Start a new raffle</h2>
      <div class="form-row">
        <div class="field">
          <label for="g-name">Name</label>
          <input id="g-name" placeholder="August community drop" />
        </div>
        <div class="field">
          <label for="g-end">Ends</label>
          <input id="g-end" type="datetime-local" />
        </div>
        <div class="field">
          <label for="g-winners">Winners</label>
          <input id="g-winners" type="number" min="1" value="1" />
        </div>
      </div>
      <div id="create-msg"></div>
      <button class="btn btn--primary" id="create-btn" style="margin-top: 6px;">Create raffle</button>
    </div>

    <div class="panel">
      <div class="detail-header"><h2 style="margin:0;">Your raffles</h2></div>
      <div id="giveaway-table"><div class="empty-state">Loading…</div></div>
    </div>
  `;

  document.getElementById('create-btn').addEventListener('click', createGiveaway);
}

async function createGiveaway() {
  const name = document.getElementById('g-name').value.trim();
  const endLocal = document.getElementById('g-end').value;
  const numWinners = parseInt(document.getElementById('g-winners').value, 10);
  const msgEl = document.getElementById('create-msg');
  const btn = document.getElementById('create-btn');

  if (!name || !endLocal || !numWinners) {
    msgEl.innerHTML = '<div class="msg msg--error">Fill in name, end time, and winners.</div>';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Creating…';
  try {
    const res = await authedFetch('/api/create-giveaway', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, endTime: new Date(endLocal).toISOString(), numWinners }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not create raffle');
    msgEl.innerHTML = '<div class="msg msg--success">Raffle is live.</div>';
    document.getElementById('g-name').value = '';
    document.getElementById('g-end').value = '';
    document.getElementById('g-winners').value = '1';
    loadGiveawaysTable();
  } catch (err) {
    msgEl.innerHTML = `<div class="msg msg--error">${escapeHTML(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create raffle';
  }
}

async function loadGiveawaysTable() {
  const container = document.getElementById('giveaway-table');
  try {
    const res = await fetch('/api/list-giveaways');
    const data = await res.json();
    const giveaways = data.giveaways || [];

    if (!giveaways.length) {
      container.innerHTML = '<div class="empty-state">No raffles yet — create one above.</div>';
      return;
    }

    container.innerHTML = `
      <table class="data">
        <thead>
          <tr><th>Name</th><th>Status</th><th>Entries</th><th>Winners</th><th>Ends</th><th></th></tr>
        </thead>
        <tbody>
          ${giveaways
            .map(
              (g) => `
            <tr>
              <td>${escapeHTML(g.name)}</td>
              <td>${g.status === 'active' ? 'Live' : 'Ended'}</td>
              <td>${g.entryCount}</td>
              <td>${g.numWinners}</td>
              <td class="mono">${new Date(g.endTime).toLocaleString()}</td>
              <td><button class="row-link" data-view="${g.id}">View</button></td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;

    container.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => openGiveawayDetail(btn.getAttribute('data-view')));
    });
  } catch (err) {
    container.innerHTML = '<div class="empty-state">Couldn\'t load raffles.</div>';
  }
}

async function openGiveawayDetail(id) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="backdrop">
      <div class="modal" style="max-width: 560px;">
        <div id="detail-body">Loading…</div>
        <div class="modal-actions">
          <button class="btn btn--ghost" id="close-detail" style="width:100%;">Close</button>
        </div>
      </div>
    </div>
  `;
  const close = () => { modalRoot.innerHTML = ''; };
  document.getElementById('backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') close(); });
  document.getElementById('close-detail').addEventListener('click', close);

  try {
    const res = await authedFetch(`/api/get-giveaway?id=${encodeURIComponent(id)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load raffle');

    const { giveaway, entries } = data;
    const winnersRows = giveaway.winners
      ? giveaway.winners
          .map((w) => `<tr><td>@${escapeHTML(w.xUsername)}</td><td class="mono">${escapeHTML(w.walletAddress)}</td></tr>`)
          .join('')
      : null;

    document.getElementById('detail-body').innerHTML = `
      <h3>${escapeHTML(giveaway.name)}</h3>
      <p class="sub">${entries.length} entered · ${giveaway.numWinners} winner${giveaway.numWinners > 1 ? 's' : ''} · ends ${new Date(giveaway.endTime).toLocaleString()}</p>
      ${
        winnersRows
          ? `<table class="data"><thead><tr><th>Winner</th><th>Wallet</th></tr></thead><tbody>${winnersRows}</tbody></table>
             <button class="btn btn--primary" id="export-csv" style="margin-top: 14px; width: 100%;">Export winners as CSV</button>`
          : `<div class="empty-state">Still running — winners are drawn automatically once it ends.</div>`
      }
    `;

    if (winnersRows) {
      document.getElementById('export-csv').addEventListener('click', () => {
        exportCSV(giveaway.name, giveaway.winners);
      });
    }
  } catch (err) {
    document.getElementById('detail-body').innerHTML = `<div class="msg msg--error">${escapeHTML(err.message)}</div>`;
  }
}

function exportCSV(name, winners) {
  const rows = [['x_username', 'wallet_address'], ...winners.map((w) => [w.xUsername, w.walletAddress])];
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-winners.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function renderDashboard() {
  dashboardShell();
  loadGiveawaysTable();
}

// Boot: if a token is stored, try the dashboard straight away.
if (getToken()) {
  showDashboard();
} else {
  showLogin();
}
