const activeList = document.getElementById('active-list');
const endedList = document.getElementById('ended-list');
const modalRoot = document.getElementById('modal-root');

let giveaways = [];
let timerHandle = null;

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

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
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

function openJoinModal(giveawayId) {
  const giveaway = giveaways.find((g) => g.id === giveawayId);
  if (!giveaway) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="backdrop">
      <div class="modal">
        <h3>${escapeHTML(giveaway.name)}</h3>
        <p class="sub">Enter your X username and wallet address to join.</p>
        <div class="field">
          <label for="x-username">X username</label>
          <input id="x-username" placeholder="@yourname" autocomplete="off" />
        </div>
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
  document.getElementById('backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'backdrop') close();
  });
  document.getElementById('cancel-join').addEventListener('click', close);

  document.getElementById('submit-join').addEventListener('click', async () => {
    const xUsername = document.getElementById('x-username').value.trim();
    const walletAddress = document.getElementById('wallet').value.trim();
    const msgEl = document.getElementById('join-msg');
    const submitBtn = document.getElementById('submit-join');

    if (!xUsername || !walletAddress) {
      msgEl.innerHTML = '<div class="msg msg--error">Both fields are required.</div>';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Joining…';

    try {
      const res = await fetch('/api/join-giveaway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ giveawayId, xUsername, walletAddress }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');

      msgEl.innerHTML = '<div class="msg msg--success">You\'re in! Good luck.</div>';
      submitBtn.textContent = 'Joined ✓';
      loadGiveaways();
      setTimeout(close, 1200);
    } catch (err) {
      msgEl.innerHTML = `<div class="msg msg--error">${escapeHTML(err.message)}</div>`;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Join raffle';
    }
  });
}

loadGiveaways();
setInterval(loadGiveaways, 20000);
timerHandle = setInterval(tickCountdowns, 1000);
