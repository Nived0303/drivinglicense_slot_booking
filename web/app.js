/* ==========================================================================
   DriveSlot — Clean Application Controller
   ========================================================================== */

const $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

let meta = null;
let records = [];
let displayedRecords = [];
let isAdmin = false;
let editingId = null;
let lastCentreDirectory = null;

/* ---------------- API Helper ---------------- */
async function api(url, opt = {}) {
  const headers = {'Content-Type': 'application/json'};
  if (sessionStorage.token) headers['X-Token'] = sessionStorage.token;
  let r;
  try {
    r = await fetch(url, {...opt, headers});
  } catch (e) {
    setServer(false);
    throw new Error('Cannot reach the server. Is Main.java running?');
  }
  setServer(true);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && sessionStorage.token) {
    sessionStorage.clear();
    location.reload();
    throw new Error(j.error || 'Signed out');
  }
  if (!r.ok) throw new Error(j.error || 'Request failed (' + r.status + ')');
  return j;
}

const post = (u, b) => api(u, {method: 'POST', body: JSON.stringify(b)});

async function downloadConfirmation(id) {
  try {
    const r = await fetch('/api/confirmation-pdf?id=' + encodeURIComponent(id), {
      headers: {'X-Token': sessionStorage.token}
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || 'Could not generate confirmation PDF.');
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'DriveSlot-Pass-' + id + '.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Official Digital Slot Pass PDF downloaded.');
  } catch (e) {
    toast(e.message);
  }
}

function setServer(on) {
  const s = $('serverState');
  if (!s) return;
  s.classList.toggle('off', !on);
  s.querySelector('span:last-child').textContent = on ? 'System Online' : 'System Offline';
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.innerHTML = `<span>⚡</span> <span>${esc(msg)}</span>`;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 4500);
}

function say(el, text, cls) {
  if (!el) return;
  el.textContent = text;
  el.className = 'msg ' + (cls || '');
}

/* ---------------- Login / Registration / Logout ---------------- */
$('demoApplicant').onclick = () => {
  $('username').value = 'applicant';
  $('password').value = 'applicant123';
  $('signInBtn').click();
};

$('demoAdmin').onclick = () => {
  $('username').value = 'admin';
  $('password').value = 'admin123';
  $('signInBtn').click();
};

$('showRegister').onclick = () => {
  $('loginForm').classList.add('hidden');
  $('registerForm').classList.remove('hidden');
  $('loginMsg').textContent = '';
};

$('cancelRegister').onclick = () => {
  $('registerForm').classList.add('hidden');
  $('loginForm').classList.remove('hidden');
  $('registerMsg').textContent = '';
};

$('registerForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const j = await post('/api/register', {
      username: $('regUsername').value.trim(),
      password: $('regPassword').value
    });
    say($('registerMsg'), j.message, 'ok');
    $('username').value = $('regUsername').value.trim();
    $('password').value = '';
    $('regUsername').value = '';
    $('regPassword').value = '';
    setTimeout(() => $('cancelRegister').click(), 700);
  } catch (err) {
    say($('registerMsg'), err.message, 'err');
  }
});

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const j = await post('/api/login', {
      username: $('username').value.trim(),
      password: $('password').value
    });
    sessionStorage.token = j.token;
    sessionStorage.role = j.role;
    sessionStorage.user = j.username;
    startApp();
  } catch (err) {
    say($('loginMsg'), err.message, 'err');
  }
});

$('logout').onclick = $('switchRoleBtn').onclick = () => {
  sessionStorage.clear();
  location.reload();
};

/* ---------------- App Initialization ---------------- */
async function startApp() {
  meta = await api('/api/meta');
  isAdmin = sessionStorage.role === 'ADMIN';

  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');

  $('who').textContent = sessionStorage.user;
  $('roleBadge').textContent = isAdmin ? 'Administrator' : 'Applicant';
  $('roleBadge').className = 'role-pill ' + (isAdmin ? 'admin' : 'applicant');
  $('avatar').textContent = sessionStorage.user[0].toUpperCase();
  $('avatar').className = 'avatar-badge ' + (isAdmin ? 'admin-avatar' : '');

  $('applicantNavGroup').classList.toggle('hidden', isAdmin);
  $('adminNavGroup').classList.toggle('hidden', !isAdmin);

  fillSelect($('rto'), meta.rtoCentres);
  fillSelect($('license'), meta.licenseTypes);
  fillSelect($('time'), meta.slots);
  fillSelect($('recRto'), meta.rtoCentres);
  fillSelect($('recLicense'), meta.licenseTypes);
  fillSelect($('recTime'), meta.slots);
  fillSelect($('eLicense'), meta.licenseTypes);
  fillSelect($('algoRto'), meta.rtoCentres);
  fillSelect($('mgmtRtoSelect'), meta.rtoCentres);
  fillSelect($('routeBfsStart'), meta.rtoCentres);

  const tomorrow = addDays(meta.today, 1);
  $('date').min = meta.today;
  $('date').value = tomorrow;
  $('recDate').min = meta.today;
  $('recDate').value = tomorrow;
  $('algoDate').value = tomorrow;
  $('mgmtDateSelect').min = meta.today;
  $('mgmtDateSelect').value = tomorrow;

  $('capBadge').textContent = 'Capacity: ' + meta.capacity + ' / slot';

  showPage(isAdmin ? 'dashboard' : 'booking');
}

function fillSelect(sel, items) {
  if (!sel) return;
  sel.innerHTML = items.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/* ---------------- Navigation ---------------- */
const pageTitles = {
  booking: 'Book a Driving Test',
  recommend: 'Smart Slot Finder',
  passport: 'My Bookings & Digital Pass',
  dashboard: 'Operations Overview',
  records: 'Applicant Directory',
  centres: 'RTO Centres & Tools'
};

const pageEyebrows = {
  booking: 'APPLICANT SELF-SERVICE',
  recommend: 'SMART RECOMMENDATIONS',
  passport: 'MY APPOINTMENTS',
  dashboard: 'ADMINISTRATION',
  records: 'APPLICANT RECORDS',
  centres: 'CENTRE MANAGEMENT'
};

document.querySelectorAll('.nav-item').forEach(b => {
  b.onclick = () => showPage(b.dataset.page);
});

function showPage(p) {
  document.querySelectorAll('.page').forEach(x => x.classList.add('hidden'));
  const target = $(p);
  if (!target) return;
  target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(x => {
    x.classList.toggle('active', x.dataset.page === p);
  });

  $('pageTitle').textContent = pageTitles[p] || 'DriveSlot Portal';
  $('sectionEyebrow').textContent = pageEyebrows[p] || 'OFFICIAL RTO PORTAL';

  const loaders = {
    booking: loadBookingPage,
    recommend: loadRecommendations,
    passport: loadPassport,
    dashboard: loadDashboard,
    records: loadRecords,
    centres: loadCentresPage
  };
  if (loaders[p]) loaders[p]().catch(err => toast(err.message));
}

/* =========================================================================
   APPLICANT PAGE 1: BOOK TEST SLOT
   ========================================================================= */
document.querySelectorAll('.vehicle-card').forEach(card => {
  card.onclick = () => {
    document.querySelectorAll('.vehicle-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    $('license').value = card.dataset.license;
    $('sumCategory').textContent = card.dataset.license;
    loadBookingSlots();
  };
});

async function loadBookingPage() {
  $('sumRto').textContent = $('rto').value || meta.rtoCentres[0];
  $('sumDate').textContent = $('date').value;
  await checkExistingBooking();
  await loadBookingSlots();
}

async function checkExistingBooking(keepMsg = false) {
  if (isAdmin) return;
  try {
    const mine = await api('/api/applicants');
    const active = mine.find(a => a.status === 'CONFIRMED' || a.status === 'WAITING');
    if (active) {
      $('bookBtn').disabled = true;
      if (!keepMsg) say($('bookMsg'), `You already have an active booking (DL-${active.id} · ${active.rto} on ${active.date} at ${active.time}). Only 1 active booking is allowed per applicant — cancel it in "My Bookings & Pass" to book a new slot.`, 'warn');
    } else {
      $('bookBtn').disabled = false;
    }
  } catch (e) {
    // ignore
  }
}

async function loadBookingSlots() {
  if (!$('rto').value || !$('date').value) return;
  $('sumRto').textContent = $('rto').value;
  $('sumDate').textContent = $('date').value;
  $('sumCategory').textContent = $('license').value;

  let slotsData = [];
  try {
    slotsData = await api('/api/slots?rto=' + encodeURIComponent($('rto').value) + '&date=' + $('date').value);
  } catch (e) {
    slotsData = [];
  }

  const isTransport = $('license').value === 'Transport';
  $('slotGrid').innerHTML = slotsData.map(s => {
    const isFull = s.free === 0;
    const isSelected = s.time === $('time').value;
    const isMorning = ['09:00', '10:00', '11:00', '12:00'].includes(s.time);
    const isRestricted = isTransport && !isMorning;

    let tagHtml = '';
    if (isRestricted) tagHtml = '<span class="slot-tag" style="background:#fee2e2;color:#b91c1c;">MORNING ONLY</span>';
    else if (isFull) tagHtml = '<span class="slot-tag waitlist">FULL · WAITLIST</span>';
    else if (s.free >= 2) tagHtml = '<span class="slot-tag optimal">AVAILABLE</span>';

    return `
      <div class="slot-card ${isFull ? 'full' : ''} ${isSelected ? 'selected' : ''} ${isRestricted ? 'disabled' : ''}"
           data-time="${s.time}" style="${isRestricted ? 'opacity:0.5;pointer-events:none;' : ''}">
        ${tagHtml}
        <div class="slot-time">${s.time}</div>
        <div class="slot-availability">
          ${isFull ? '● 0 Available (Waiting List)' : `● ${s.free} Free (${s.booked}/${meta.capacity} booked)`}
        </div>
      </div>
    `;
  }).join('');

  $('slotGrid').querySelectorAll('.slot-card:not(.disabled)').forEach(el => {
    el.onclick = () => {
      $('time').value = el.dataset.time;
      $('sumTime').textContent = el.dataset.time + ' Session';
      loadBookingSlots();
    };
  });
}

['rto', 'date'].forEach(id => $(id).addEventListener('change', loadBookingSlots));

$('clearBtn').onclick = () => {
  setTimeout(() => {
    $('date').value = addDays(meta.today, 1);
    say($('bookMsg'), '');
    $('suggest').innerHTML = '';
    $('confirmationCard').classList.add('hidden');
    loadBookingSlots();
  }, 0);
};

$('bookingForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('bname').value.trim();
  const phone = $('bphone').value.trim();

  if (name.length < 2) return say($('bookMsg'), 'Please enter applicant full name.', 'err');
  if (!/^\d{10}$/.test(phone)) return say($('bookMsg'), 'Phone number must be exactly 10 digits.', 'err');
  if (!$('date').value) return say($('bookMsg'), 'Please select an appointment date.', 'err');

  $('bookBtn').disabled = true;
  $('suggest').innerHTML = '';

  try {
    const b = await post('/api/book', {
      name, phone,
      licenseType: $('license').value,
      rto: $('rto').value,
      date: $('date').value,
      time: $('time').value
    });

    const isConfirmed = b.status === 'CONFIRMED';
    say($('bookMsg'), `Booking #${b.applicant.id}: ${b.message}`, isConfirmed ? 'ok' : 'warn');

    if (isConfirmed) {
      const a = b.applicant;
      $('confirmationCard').classList.remove('hidden');
      $('confirmationCard').innerHTML = `
        <div style="background:linear-gradient(135deg,#ecfdf5,#eff6ff);border:2px solid #a7f3d0;border-radius:var(--radius-lg);padding:20px;display:flex;align-items:center;justify-content:space-between;gap:16px;">
          <div>
            <span class="eyebrow" style="color:#059669;">BOOKING CONFIRMED</span>
            <h3 style="margin:2px 0 4px;font-size:19px;">Booking ID: DL-${a.id}</h3>
            <p style="margin:0;color:var(--text-muted);font-size:13px;">${esc(a.name)} · ${esc(a.rto)} · <b>${esc(a.date)} at ${esc(a.time)}</b></p>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-emerald btn-sm" onclick="downloadConfirmation(${a.id})">Download Pass PDF</button>
            <button class="btn btn-ghost btn-sm" onclick="showPage('passport')">My Bookings</button>
          </div>
        </div>
      `;
    } else {
      $('confirmationCard').classList.add('hidden');
    }

    if (b.suggestions && b.suggestions.length) {
      $('suggest').innerHTML = `
        <div style="margin-top:16px;padding:16px;background:var(--amber-soft);border:1px solid var(--amber-border);border-radius:var(--radius-md);">
          <b style="color:#b45309;font-size:13px;">Other Available Slots Nearby:</b>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
            ${b.suggestions.map((s, i) => `
              <button class="btn btn-ghost btn-sm" data-i="${i}" style="background:white;">
                ${esc(s.rto)} · ${s.date} ${s.time} (${s.free} free · ${s.hops === 0 ? 'same centre' : s.hops + ' centre(s) away'})
              </button>
            `).join('')}
          </div>
        </div>
      `;
      $('suggest').querySelectorAll('button').forEach(btn => {
        btn.onclick = () => moveTo(b.applicant, b.suggestions[+btn.dataset.i]);
      });
    }

    loadBookingSlots();
    await checkExistingBooking(true);
  } catch (err) {
    say($('bookMsg'), err.message, 'err');
    $('bookBtn').disabled = false;
  }
});

async function moveTo(applicant, s) {
  try {
    await post('/api/cancel', {id: applicant.id});
    await post('/api/book', {id: applicant.id, rto: s.rto, date: s.date, time: s.time});
    say($('bookMsg'), `Booking #${applicant.id}: Confirmed at ${s.rto} (${s.time}).`, 'ok');
    $('suggest').innerHTML = '';
    $('rto').value = s.rto;
    $('date').value = s.date;
    $('time').value = s.time;
    loadBookingSlots();
  } catch (err) {
    say($('bookMsg'), err.message, 'err');
  }
}

/* =========================================================================
   APPLICANT PAGE 2: SMART SLOT RECOMMENDATION
   ========================================================================= */
async function loadRecommendations() {
  const rto = $('recRto').value || meta.rtoCentres[0];
  const date = $('recDate').value || addDays(meta.today, 1);
  const time = $('recTime').value || meta.slots[0];
  const license = $('recLicense').value || meta.licenseTypes[0];

  const q = `?rto=${encodeURIComponent(rto)}&date=${encodeURIComponent(date)}&time=${encodeURIComponent(time)}&licenseType=${encodeURIComponent(license)}`;
  const d = await api('/api/recommendations' + q);

  if (!d.best) {
    $('recBestCard').innerHTML = `
      <div class="telemetry-empty-state">
        <span class="empty-icon">📅</span>
        <b>No Open Slots Found for ${esc(date)}</b>
        <p>All allowed slots across Bengaluru RTO centres are currently full for ${esc(license)}. Try selecting another date.</p>
      </div>
    `;
    $('recListTitle').textContent = '';
    $('recGrid').innerHTML = '';
    return;
  }

  const b = d.best;
  const bestCrowdStyle = b.crowd === 'Low Crowd' ? 'background:#ecfdf5;color:#047857;' : b.crowd === 'Moderate' ? 'background:#fffbeb;color:#b45309;' : 'background:#fef2f2;color:#b91c1c;';
  $('recBestCard').innerHTML = `
    <div style="background:linear-gradient(135deg,#ecfdf5 0%,#eff6ff 100%);border:2px solid #34d399;border-radius:var(--radius-lg);padding:20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;">
      <div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
          <span class="badge" style="background:#059669;color:white;">★ #1 RECOMMENDED SLOT</span>
          <span class="badge" style="${bestCrowdStyle}">${esc(b.crowd)}</span>
          <span class="badge" style="background:#dbeafe;color:#1e40af;">${b.score}% Match</span>
        </div>
        <h3 style="margin:2px 0 4px;font-size:20px;">${esc(b.rto)} · ${esc(b.date)} at ${esc(b.time)}</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">${esc(b.reason)} · <b>${b.free} of ${b.capacity} seat(s) free</b></p>
      </div>
      <button class="btn btn-emerald" onclick="chooseRecommendedSlot('${esc(b.rto).replace(/'/g, "\\'")}','${b.date}','${b.time}','${esc(license)}')">
        Select &amp; Book This Slot →
      </button>
    </div>
  `;

  $('recListTitle').textContent = `Top ${d.recommendations.length} Available Slots Across Connected Centres (${d.totalOpen} total open for ${license})`;
  $('recGrid').innerHTML = d.recommendations.map((s, idx) => {
    const pct = Math.round((s.booked / s.capacity) * 100);
    const barCls = s.crowd === 'Low Crowd' ? 'low' : s.crowd === 'Moderate' ? 'medium' : 'high';
    const crowdStyle = s.crowd === 'Low Crowd' ? 'background:#ecfdf5;color:#047857;' : s.crowd === 'Moderate' ? 'background:#fffbeb;color:#b45309;' : 'background:#fef2f2;color:#b91c1c;';
    return `
      <div class="panel" style="margin:0;display:flex;flex-direction:column;justify-content:space-between;gap:10px;${idx === 0 ? 'border-color:#34d399;' : ''}">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span class="badge" style="${crowdStyle}">${esc(s.crowd)}</span>
            <b style="font-size:12px;color:var(--primary);">${s.score}% Match</b>
          </div>
          <div style="font-size:17px;font-weight:800;margin-bottom:2px;">${esc(s.time)} · ${esc(s.rto)}</div>
          <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;">${esc(s.reason)}</div>
          <div class="congestion-meter-track" style="margin:6px 0;">
            <div class="congestion-meter-fill ${barCls}" style="width:${Math.max(10, pct)}%"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);">
            <span><b>${s.free} free</b> (${s.booked}/${s.capacity} booked)</span>
            <span>${s.hops === 0 ? 'Same Centre' : s.hops + ' centre(s) away'}</span>
          </div>
        </div>
        <button class="btn btn-primary btn-sm" style="width:100%;"
                onclick="chooseRecommendedSlot('${esc(s.rto).replace(/'/g, "\\'")}','${s.date}','${s.time}','${esc(license)}')">
          Choose Slot →
        </button>
      </div>
    `;
  }).join('');
}

function chooseRecommendedSlot(rto, date, time, license) {
  $('rto').value = rto;
  $('date').value = date;
  $('time').value = time;
  $('license').value = license;
  $('sumTime').textContent = time + ' Session';
  document.querySelectorAll('.vehicle-card').forEach(c => {
    c.classList.toggle('active', c.dataset.license === license);
  });
  showPage('booking');
  toast(`Recommended slot selected: ${rto} on ${date} at ${time}.`);
}

$('recFindBtn').onclick = () => loadRecommendations().catch(e => toast(e.message));
['recLicense', 'recRto', 'recDate', 'recTime'].forEach(id => {
  $(id).addEventListener('change', () => loadRecommendations().catch(e => toast(e.message)));
});

/* =========================================================================
   APPLICANT PAGE 3: MY BOOKINGS & DIGITAL PASS
   ========================================================================= */
async function loadPassport() {
  const all = await api('/api/applicants');
  const active = all.filter(a => a.status === 'CONFIRMED' || a.status === 'WAITING');
  const list = $('passportList');

  if (!active.length) {
    list.innerHTML = `
      <div class="telemetry-empty-state" style="grid-column:1/-1;">
        <span class="empty-icon">🎫</span>
        <b>No Active Bookings</b>
        <p>Book a driving test slot to receive your official confirmation pass.</p>
        <button class="btn btn-primary btn-sm" style="margin-top:12px;" onclick="showPage('booking')">Book Slot Now</button>
      </div>
    `;
    return;
  }

  list.innerHTML = active.map(a => `
    <div class="passport-card-gov">
      <div class="passport-gov-top">
        <div>
          <span class="eyebrow" style="color:var(--primary);">${a.status === 'CONFIRMED' ? 'CONFIRMED BOOKING' : 'WAITING LIST'}</span>
          <h4 style="margin:2px 0 0;font-size:18px;">DL-${a.id}</h4>
        </div>
        <span class="status ${a.status}">${a.status}</span>
      </div>

      <div class="passport-body-grid">
        <div class="info-cell"><span>Applicant Name</span><b>${esc(a.name)}</b></div>
        <div class="info-cell"><span>Licence Category</span><b>${esc(a.licenseType)}</b></div>
        <div class="info-cell"><span>RTO Centre</span><b>${esc(a.rto)}</b></div>
        <div class="info-cell"><span>Date &amp; Time</span><b>${esc(a.date)} · ${esc(a.time)}</b></div>
      </div>

      <div style="display:flex;gap:8px;margin-top:12px;">
        ${a.status === 'CONFIRMED' ? `<button class="btn btn-primary btn-sm" style="flex:1;" onclick="downloadConfirmation(${a.id})">Download PDF Pass ↓</button>` : ''}
        <button class="btn btn-danger btn-sm" onclick="cancelMyBooking(${a.id})">Cancel Booking</button>
      </div>
    </div>
  `).join('');
}

async function cancelMyBooking(id) {
  if (!confirm('Cancel booking DL-' + id + '?')) return;
  try {
    const j = await post('/api/cancel', {id});
    toast(j.message);
    await loadPassport();
  } catch (err) {
    toast(err.message);
  }
}

/* =========================================================================
   ADMIN PAGE 1: OPERATIONS OVERVIEW (Counts + Waitlist Auto-Assign + Activity)
   ========================================================================= */
let waitingItems = [];
let selectedWaitingId = '';

function renderWaitingLobby() {
  const lobbyContainer = $('waitingLobbyContainer');
  const lobbyBadge = $('lobbyStatusBadge');
  if (waitingItems.length) {
    lobbyBadge.textContent = waitingItems.length + ' Waiting';
    lobbyContainer.innerHTML = waitingItems.map((q, i) => {
      const isSelected = String(q.id) === String(selectedWaitingId);
      return `
        <div class="waiting-lobby-item" onclick="selectWaitingApplicant(${q.id})"
             style="cursor:pointer;${isSelected ? 'border:2px solid var(--primary);background:#eff6ff;' : ''}">
          <div style="display:flex;align-items:center;">
            <span class="waiting-rank">#${i + 1}</span>
            <div>
              <b>#${q.id} ${esc(q.name)}</b>
              <div style="font-size:11px;color:var(--text-muted);">${esc(q.rto)} · ${q.date} at ${q.time}</div>
            </div>
          </div>
          <span class="badge" style="${isSelected ? 'background:var(--primary);color:white;' : 'background:white;color:#b45309;'}">
            ${isSelected ? '✓ SELECTED' : 'SELECT'}
          </span>
        </div>
      `;
    }).join('');
  } else {
    lobbyBadge.textContent = '0 Waiting';
    lobbyContainer.innerHTML = `
      <div class="telemetry-empty-state">
        <span class="empty-icon">✓</span>
        <b>Waiting List Empty</b>
        <p>All applicants currently have confirmed test appointments.</p>
      </div>
    `;
  }
}

function selectWaitingApplicant(id) {
  selectedWaitingId = String(id);
  $('algoApplicantSelect').value = selectedWaitingId;
  const item = waitingItems.find(x => String(x.id) === selectedWaitingId);
  if (item) {
    $('algoRto').value = item.rto;
    $('algoDate').value = item.date;
  }
  renderWaitingLobby();
}

async function loadDashboard() {
  const [dash, ops] = await Promise.all([api('/api/dashboard'), api('/api/dsa')]);

  $('total').textContent = dash.totalApplicants;
  $('confirmed').textContent = dash.confirmed;
  $('waiting').textContent = dash.waiting;
  $('cancelled').textContent = dash.cancelled;

  // Waiting List (backed by Linked Queue)
  waitingItems = ops.queue.items || [];
  const sel = $('algoApplicantSelect');
  if (waitingItems.length) {
    sel.innerHTML = waitingItems.map(q =>
      `<option value="${q.id}">#${q.id} ${esc(q.name)} (${esc(q.rto)} · ${q.date} ${q.time})</option>`
    ).join('') + `<option value="all">All Waiting Applicants (Selected Centre &amp; Date)</option>`;
    if (!waitingItems.some(q => String(q.id) === String(selectedWaitingId)) && selectedWaitingId !== 'all') {
      selectedWaitingId = String(waitingItems[0].id);
    }
    sel.value = selectedWaitingId;
    const chosen = waitingItems.find(q => String(q.id) === String(selectedWaitingId)) || waitingItems[0];
    $('algoRto').value = chosen.rto;
    $('algoDate').value = chosen.date;
  } else {
    selectedWaitingId = 'all';
    sel.innerHTML = `<option value="all">No Waiting Applicants</option>`;
  }
  renderWaitingLobby();

  // Recent Activity Log (backed by Linked Stack)
  const auditContainer = $('auditStreamContainer');
  if (ops.stack.items && ops.stack.items.length) {
    auditContainer.innerHTML = ops.stack.items.map(item => {
      let badgeCls = 'system', badgeText = 'UPDATE';
      if (item.toLowerCase().includes('confirmed')) { badgeCls = 'booking'; badgeText = 'CONFIRMED'; }
      else if (item.toLowerCase().includes('cancel')) { badgeCls = 'cancel'; badgeText = 'CANCELLED'; }
      else if (item.toLowerCase().includes('promot') || item.toLowerCase().includes('auto')) { badgeCls = 'promote'; badgeText = 'ASSIGNED'; }
      return `
        <div class="audit-stream-item">
          <span class="audit-badge ${badgeCls}">${badgeText}</span>
          <div class="audit-details">${esc(item)}</div>
        </div>
      `;
    }).join('');
  } else {
    auditContainer.innerHTML = `<div class="telemetry-empty-state"><b>No Recent Activity</b></div>`;
  }

  await runWaitlistMatcher();
}

let greedyData = null;
let activeRowIdx = 0;
let sandboxMode = false;
let customSeats = null;

function renderGreedyInteractive() {
  if (!greedyData) return;
  const steps = greedyData.steps || [];
  const total = steps.length;

  let slotsToShow = greedyData.slots;
  let evalMap = null;

  if (total === 0) {
    $('algoDecisionBox').style.borderLeftColor = 'var(--text-muted)';
    $('algoDecisionBox').innerHTML = `No applicants are currently on the waiting list for <b>${esc(greedyData.rto)}</b> on <b>${greedyData.date}</b>.`;
  } else {
    const idx = Math.min(activeRowIdx, total - 1);
    const active = steps[idx];
    slotsToShow = active.freeBefore;
    evalMap = {};
    (active.evaluated || []).forEach(ev => { evalMap[ev.time] = ev; });

    $('algoDecisionBox').style.borderLeftColor = active.assigned ? '#10b981' : '#ef4444';
    const seatChange = active.assigned
      ? ` Free seats at <b>${active.assigned}</b> drop from <b>${evalMap[active.assigned].free} → ${evalMap[active.assigned].free - 1}</b>.`
      : '';
    $('algoDecisionBox').innerHTML = `<b>Decision for #${active.id} ${esc(active.name)} (${esc(active.licenseType)}, requested ${active.preferred}):</b> ${esc(active.reason)}${seatChange}`;
  }

  // Render 6-slot visual board
  $('algoSlotBoard').innerHTML = slotsToShow.map((s, idx) => {
    const ev = evalMap ? evalMap[s.time] : null;
    let bg = '#ffffff', border = 'var(--border-light)', tag = s.free > 0 ? `${s.free} free` : 'Full', tagColor = s.free > 0 ? '#059669' : '#64748b';

    if (ev) {
      if (ev.status === 'CHOSEN') {
        bg = '#ecfdf5'; border = '#10b981';
        tag = ev.distance === 0 ? '✓ Picked (Exact)' : `✓ Picked (${ev.distance} away)`;
        tagColor = '#047857';
      } else if (ev.status === 'ELIGIBLE') {
        bg = '#eff6ff'; border = '#93c5fd';
        tag = `Open (${ev.distance} away)`;
        tagColor = '#1d4ed8';
      } else if (ev.status === 'RESTRICTED') {
        bg = '#fef2f2'; border = '#fca5a5';
        tag = 'Morning Only';
        tagColor = '#b91c1c';
      } else {
        bg = '#f8fafc'; border = '#e2e8f0';
        tag = 'Full (0 free)';
        tagColor = '#94a3b8';
      }
    }

    const sandboxControls = sandboxMode ? `
      <div style="display:flex;justify-content:center;gap:4px;margin-top:6px;">
        <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:11px;" onclick="adjustCustomSeat(${idx}, -1)">−</button>
        <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:11px;" onclick="adjustCustomSeat(${idx}, 1)">+</button>
      </div>
    ` : '';

    return `
      <div style="background:${bg};border:2px solid ${border};border-radius:var(--radius-sm);padding:8px 4px;text-align:center;transition:all 0.2s;">
        <div style="font-weight:800;font-size:13px;">${s.time}</div>
        <div style="font-size:11px;color:var(--text-muted);margin:2px 0;">${s.free} seat${s.free === 1 ? '' : 's'}</div>
        <div style="font-size:10px;font-weight:700;color:${tagColor};">${tag}</div>
        ${sandboxControls}
      </div>
    `;
  }).join('');

  if (total === 0) {
    $('greedy').innerHTML = `<div style="padding:12px;text-align:center;color:var(--text-muted);background:var(--bg-subtle);border-radius:var(--radius-sm);">No waiting applicants found for this centre and date.</div>`;
    return;
  }

  $('greedy').innerHTML = `
    <table>
      <tr><th>Applicant</th><th>Category</th><th>Requested</th><th>Assigned Slot</th></tr>
      ${steps.map((s, idx) => {
        const isCurrent = idx === activeRowIdx;
        const statusHtml = s.assigned
          ? `<span style="color:#059669;font-weight:700;">✓ ${s.assigned} (${s.distance === 0 ? 'exact' : s.distance + ' away'})</span>`
          : `<span style="color:#ef4444;font-weight:700;">✕ No Free Slot</span>`;
        return `
          <tr onclick="inspectGreedyRow(${idx})" style="cursor:pointer;${isCurrent ? 'background:#eff6ff;outline:2px solid #3b82f6;' : ''}">
            <td>#${s.id} ${esc(s.name)}</td>
            <td>${esc(s.licenseType)}</td>
            <td>${s.preferred}</td>
            <td>${statusHtml}</td>
          </tr>
        `;
      }).join('')}
    </table>
  `;
}

function inspectGreedyRow(idx) {
  activeRowIdx = idx;
  renderGreedyInteractive();
}

async function adjustCustomSeat(slotIdx, delta) {
  if (!customSeats) customSeats = greedyData.slots.map(s => s.free);
  customSeats[slotIdx] = Math.max(0, Math.min(meta.capacity, customSeats[slotIdx] + delta));
  await runWaitlistMatcher(true);
}

async function runWaitlistMatcher(keepSandbox = false) {
  if (!keepSandbox) {
    sandboxMode = false;
    customSeats = null;
    $('algoSandboxBtn').textContent = '🧪 Try Custom Seats';
  }
  const selVal = $('algoApplicantSelect').value;
  let q = `?rto=${encodeURIComponent($('algoRto').value)}&date=${$('algoDate').value}`;
  if (selVal && selVal !== 'all') q += '&applicantId=' + encodeURIComponent(selVal);
  if (sandboxMode && customSeats) q += '&free=' + customSeats.join(',');

  greedyData = await api('/api/algorithms/greedy' + q);
  if (greedyData.rto) $('algoRto').value = greedyData.rto;
  if (greedyData.date) $('algoDate').value = greedyData.date;
  if (sandboxMode && !customSeats) customSeats = greedyData.slots.map(s => s.free);
  activeRowIdx = 0;

  $('algoNote').classList.remove('hidden');
  $('algoNote').innerHTML = sandboxMode
    ? `<b>Custom Seat Sandbox:</b> Use the <b>+ / −</b> buttons on any time slot below to change free seats and watch how assignments update immediately.`
    : `<b>${esc(greedyData.rto)} (${greedyData.date}):</b> ${esc(greedyData.note)}`;

  $('applyAlloc').disabled = !(greedyData.placed > 0 && !sandboxMode);
  renderGreedyInteractive();
}

$('algoApplicantSelect').onchange = () => {
  selectedWaitingId = $('algoApplicantSelect').value;
  const item = waitingItems.find(x => String(x.id) === String(selectedWaitingId));
  if (item) {
    $('algoRto').value = item.rto;
    $('algoDate').value = item.date;
  }
  renderWaitingLobby();
};

$('algoRun').onclick = () => runWaitlistMatcher(false).catch(e => toast(e.message));
$('algoRto').onchange = $('algoDate').onchange = () => {
  selectedWaitingId = 'all';
  if ($('algoApplicantSelect').querySelector('option[value="all"]')) $('algoApplicantSelect').value = 'all';
  renderWaitingLobby();
  runWaitlistMatcher(false).catch(e => toast(e.message));
};

$('algoSandboxBtn').onclick = () => {
  sandboxMode = !sandboxMode;
  if (sandboxMode) {
    customSeats = greedyData ? greedyData.slots.map(s => s.free) : [0, 0, 0, 1, 1, 0];
    $('algoSandboxBtn').textContent = '↩ Back to Live Seats';
    runWaitlistMatcher(true).catch(e => toast(e.message));
  } else {
    customSeats = null;
    $('algoSandboxBtn').textContent = '🧪 Try Custom Seats';
    runWaitlistMatcher(false).catch(e => toast(e.message));
  }
};

$('applyAlloc').onclick = async () => {
  const selVal = $('algoApplicantSelect').value;
  const label = (selVal && selVal !== 'all') ? `applicant #${selVal}` : 'matched waiting applicants';
  if (!confirm(`Confirm the assigned slot for ${label} now?`)) return;
  try {
    const body = {rto: $('algoRto').value, date: $('algoDate').value};
    if (selVal && selVal !== 'all') body.applicantId = selVal;
    const j = await post('/api/algorithms/allocate', body);
    toast(j.message);
    await loadDashboard();
  } catch (e) {
    toast(e.message);
  }
};

/* =========================================================================
   ADMIN PAGE 2: APPLICANT DIRECTORY (Linked List + Search + Sort + Speed Check)
   ========================================================================= */
async function loadRecords() {
  records = await api('/api/applicants');
  renderRows(records);
  info('');
  $('cmpOut').classList.add('hidden');
}

function info(html) {
  $('recInfo').innerHTML = html;
  $('recInfo').classList.toggle('hidden', !html);
}

function renderRows(list) {
  displayedRecords = list;
  $('rows').innerHTML = list.map(a => `
    <tr>
      <td>#${a.id}</td>
      <td><b>${esc(a.name)}</b><br><small style="color:var(--text-muted);">${esc(a.phone)}</small></td>
      <td>${esc(a.licenseType)}</td>
      <td>${esc(a.rto) || '—'}</td>
      <td>${esc(a.date) || '—'}</td>
      <td>${esc(a.time) || '—'}</td>
      <td><span class="status ${a.status}">${a.status}</span></td>
      <td>
        <div style="display:flex;gap:6px;">
          ${a.status === 'CONFIRMED' || a.status === 'WAITING' ? `<button class="btn btn-danger btn-sm" data-act="cancel" data-id="${a.id}">Cancel</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-act="edit" data-id="${a.id}">Edit</button>
          <button class="btn btn-danger btn-sm" data-act="delete" data-id="${a.id}">Delete</button>
        </div>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:30px;">No applicant records found.</td></tr>';
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

$('exportCsvBtn').onclick = () => {
  if (!displayedRecords.length) return toast('There are no applicant records to export.');

  const columns = [
    ['ID', 'id'],
    ['Applicant', 'name'],
    ['Phone', 'phone'],
    ['Licence', 'licenseType'],
    ['RTO Centre', 'rto'],
    ['Test Date', 'date'],
    ['Slot', 'time'],
    ['Status', 'status']
  ];
  const rows = [
    columns.map(([label]) => csvCell(label)).join(','),
    ...displayedRecords.map(applicant =>
      columns.map(([, key]) => csvCell(applicant[key])).join(',')
    )
  ];
  const csv = '\uFEFF' + rows.join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'driveslot-applicants-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$('rows').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const id = +b.dataset.id;
  if (b.dataset.act === 'cancel') cancelBooking(id);
  else if (b.dataset.act === 'edit') openEdit(id);
  else if (b.dataset.act === 'delete') deleteApplicant(id);
});

async function cancelBooking(id) {
  if (!confirm('Cancel booking for applicant #' + id + '?')) return;
  try {
    const j = await post('/api/cancel', {id});
    toast(j.message);
    await loadRecords();
  } catch (err) {
    toast(err.message);
  }
}

async function deleteApplicant(id) {
  if (!confirm('Permanently delete applicant #' + id + '?')) return;
  try {
    const j = await api('/api/applicants', {method: 'DELETE', body: JSON.stringify({id})});
    toast('Applicant deleted.' + (j.promoted && j.promoted.length ? ' ' + j.promoted.length + ' waiting applicant(s) confirmed!' : ''));
    await loadRecords();
  } catch (err) {
    toast(err.message);
  }
}

function openEdit(id) {
  const a = records.find(x => x.id === id);
  if (!a) return;
  editingId = id;
  $('editTitle').textContent = 'Edit Applicant #' + id;
  $('eName').value = a.name;
  $('ePhone').value = a.phone;
  $('eLicense').value = a.licenseType;
  say($('eMsg'), '');
  $('editDlg').showModal();
}

$('addApplicantBtn').onclick = () => {
  editingId = null;
  $('editTitle').textContent = 'Add Applicant';
  $('eName').value = '';
  $('ePhone').value = '';
  $('eLicense').value = meta.licenseTypes[0];
  say($('eMsg'), '');
  $('editDlg').showModal();
};

$('eCancel').onclick = () => $('editDlg').close();

$('editForm').addEventListener('submit', async e => {
  e.preventDefault();
  const body = {name: $('eName').value.trim(), phone: $('ePhone').value.trim(), licenseType: $('eLicense').value};
  try {
    if (editingId) await api('/api/applicants', {method: 'PUT', body: JSON.stringify({id: editingId, ...body})});
    else await post('/api/applicants', body);
    $('editDlg').close();
    toast(editingId ? 'Applicant updated.' : 'Applicant added.');
    await loadRecords();
  } catch (err) {
    say($('eMsg'), err.message, 'err');
  }
});

// Search: Full Name -> Binary Search; Booking ID / Phone -> Linear Search
$('searchBtn').onclick = doSearch;
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
$('searchClear').onclick = () => { $('search').value = ''; loadRecords(); };

async function doSearch() {
  const q = $('search').value.trim();
  if (!q) return toast('Enter a value to search for.');
  const field = $('searchField').value;
  try {
    const r = await api(`/api/search?field=${field}&q=${encodeURIComponent(q)}`);
    renderRows(r.matches);
    const label = field === 'name' ? 'Applicant Name' : field === 'id' ? 'Booking ID' : 'Phone Number';
    info(`Found <b>${r.matches.length}</b> matching record(s) for "${esc(r.query)}" by ${label} (${r.comparisons} record check${r.comparisons === 1 ? '' : 's'}).`);
  } catch (err) {
    toast(err.message);
  }
}

// Sort: Merge Sort
$('sortBtn').onclick = async () => {
  try {
    const r = await api(`/api/sort?key=${$('sortKey').value}&algo=merge&order=asc`);
    records = r.records;
    renderRows(records);
    info(`Sorted <b>${records.length}</b> record(s) in ${r.millis.toFixed(3)} ms.`);
  } catch (err) {
    toast(err.message);
  }
};

// Conceptual Speed Check
$('cmpBtn').onclick = async () => {
  try {
    const c = await api('/api/compare?key=' + $('sortKey').value);
    const box = $('cmpOut');
    box.classList.remove('hidden');
    box.innerHTML = `
      <table>
        <thead>
          <tr><th>Operation</th><th>Record Checks</th><th>Time Taken</th><th>Efficiency Summary</th></tr>
        </thead>
        <tbody>
          <tr><td><b>Directory Sorting (${c.n} records)</b></td><td>${c.merge.comparisons} checks</td><td>${c.merge.millis.toFixed(3)} ms</td><td>Consistent speed as records grow</td></tr>
          <tr><td><b>Full Name Search (Sorted Lookup)</b></td><td>Up to ${c.binarySearchWorst} check(s)</td><td>—</td><td>Very fast — halves remaining records each step</td></tr>
          <tr><td><b>Booking ID / Phone Search (Direct Scan)</b></td><td>Up to ${c.linearSearchWorst} check(s)</td><td>—</td><td>Scans records one by one from start to end</td></tr>
        </tbody>
      </table>
    `;
  } catch (e) {
    toast(e.message);
  }
};

/* =========================================================================
   ADMIN PAGE 3: CENTRES & TOOLS (Slots + Binary Tree + Graph BFS + Fee Calc)
   ========================================================================= */
const centreMeta = {
  'Bengaluru Central RTO': { zone: 'HEADQUARTERS', code: 'KA-01', desc: 'Central Administrative Hub', hq: true },
  'Yeshwanthpur RTO': { zone: 'NORTH ZONE HUB', code: 'KA-04', desc: 'Regional Track Division' },
  'Koramangala RTO': { zone: 'SOUTH ZONE HUB', code: 'KA-05', desc: 'Automated Test Track Hub' },
  'Indiranagar RTO': { zone: 'EAST DIVISION', code: 'KA-03', desc: 'Urban Licensing Branch' },
  'Whitefield RTO': { zone: 'TECH HUB BRANCH', code: 'KA-53', desc: 'Satellite Testing Facility' }
};

let centreStatsMap = {};
let activeTreeCentre = '';

async function loadCentresPage() {
  const [ops, dash] = await Promise.all([api('/api/dsa'), api('/api/dashboard'), loadSlotMgmt()]);
  lastCentreDirectory = ops.binaryTree;
  centreStatsMap = {};
  (dash.perRto || []).forEach(r => { centreStatsMap[r.rto] = r; });
  activeTreeCentre = $('mgmtRtoSelect').value || meta.rtoCentres[0];
  renderCentreDirectory();
  if ($('routeBfsStart').value) $('routeBfsRun').click();
  $('exprBtn').click();
}

async function loadSlotMgmt() {
  const rto = $('mgmtRtoSelect').value || meta.rtoCentres[0];
  const date = $('mgmtDateSelect').value || addDays(meta.today, 1);
  const grid = $('mgmtSlotGrid');
  try {
    const [slots, applicants] = await Promise.all([
      api('/api/slots?rto=' + encodeURIComponent(rto) + '&date=' + date),
      api('/api/applicants')
    ]);
    grid.innerHTML = slots.map(s => {
      const bookedInSlot = applicants.filter(a => a.status === 'CONFIRMED' && a.rto === rto && a.date === date && a.time === s.time);
      const isFull = s.free === 0;
      return `
        <div class="panel" style="margin:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <b style="font-size:17px;">${s.time}</b>
            <span class="badge" style="${isFull ? 'background:#fee2e2;color:#b91c1c;' : 'background:#ecfdf5;color:#059669;'}">
              ${isFull ? 'FULL' : s.free + ' FREE'}
            </span>
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Booked: <b>${s.booked} / ${meta.capacity}</b></div>
          ${bookedInSlot.length ? bookedInSlot.map(a => `
            <div style="font-size:12px;padding:3px 0;display:flex;justify-content:space-between;">
              <span>#${a.id} ${esc(a.name)}</span>
              <small style="color:var(--text-muted);">${esc(a.licenseType)}</small>
            </div>
          `).join('') : '<div style="font-size:12px;color:var(--text-muted);font-style:italic;">No bookings yet.</div>'}
        </div>
      `;
    }).join('');
  } catch (e) {
    grid.innerHTML = `<div class="msg err">${esc(e.message)}</div>`;
  }
}

$('mgmtRefreshBtn').onclick = loadSlotMgmt;
$('mgmtRtoSelect').onchange = $('mgmtDateSelect').onchange = loadSlotMgmt;

function renderTreeBranch(node, orderMap) {
  if (!node) return '';
  const name = node.value;
  const c = centreMeta[name] || { zone: 'REGIONAL', code: 'RTO', desc: 'Testing Centre' };
  const stats = centreStatsMap[name] || { confirmed: 0, waiting: 0 };
  const seq = orderMap[name] || '';
  const isActive = activeTreeCentre === name;
  const kids = [node.left, node.right].filter(Boolean);

  return `
    <li>
      <div class="rto-tree-node ${c.hq ? 'hq' : ''} ${isActive ? 'active-node' : ''}"
           onclick="selectTreeCentre('${esc(name).replace(/'/g, "\\'")}')">
        <div class="rto-node-top">
          <span class="badge" style="${c.hq ? 'background:#dbeafe;color:#1e40af;' : 'background:#e0e7ff;color:#4338ca;'}">${c.code} · ${c.zone}</span>
          <span class="rto-order-dot" title="Inspection Order #${seq}">${seq}</span>
        </div>
        <div class="rto-node-title">${esc(name)}</div>
        <div class="rto-node-desc">${c.desc}</div>
        <div class="rto-node-stats">
          <span class="rto-stat-pill confirmed">${stats.confirmed} Confirmed</span>
          <span class="rto-stat-pill waiting">${stats.waiting} Waiting</span>
        </div>
      </div>
      ${kids.length ? `<ul>${kids.map(k => renderTreeBranch(k, orderMap)).join('')}</ul>` : ''}
    </li>
  `;
}

function renderCentreDirectory() {
  if (!lastCentreDirectory || !lastCentreDirectory.tree) return;
  const orderKey = $('centreOrderSelect').value || 'preorder';
  const orderList = lastCentreDirectory[orderKey] || [];
  const orderMap = {};
  orderList.forEach((name, idx) => { orderMap[name] = idx + 1; });

  $('centreDirList').innerHTML = `<ul class="rto-org-tree">${renderTreeBranch(lastCentreDirectory.tree, orderMap)}</ul>`;

  const labels = {
    preorder: 'Headquarters First',
    inorder: 'Regional Order',
    postorder: 'Branch Centres First'
  };
  $('centreOrderTrail').innerHTML = `
    <b style="color:var(--primary);">${labels[orderKey] || 'Inspection Order'}:</b>
    ${orderList.map((name, i) => `<span><b>${i + 1}.</b> ${esc(name)}</span>`).join('<span style="color:#94a3b8;">→</span>')}
  `;
}

function selectTreeCentre(name) {
  activeTreeCentre = name;
  $('mgmtRtoSelect').value = name;
  $('routeBfsStart').value = name;
  renderCentreDirectory();
  loadSlotMgmt();
  $('routeBfsRun').click();
  toast(`Selected ${name} — slot availability and nearby centres updated.`);
}

$('centreOrderSelect').onchange = renderCentreDirectory;

const graphCoords = {
  'Yeshwanthpur RTO':      { x: 115, y: 60 },
  'Bengaluru Central RTO': { x: 280, y: 125 },
  'Koramangala RTO':       { x: 300, y: 228 },
  'Indiranagar RTO':       { x: 475, y: 125 },
  'Whitefield RTO':        { x: 645, y: 125 }
};

function renderRtoGraph(d) {
  const adj = d.adjacency || {};
  const dist = d.distance || {};
  const start = d.start || (d.order && d.order[0]) || '';
  const names = Object.keys(adj);

  // Deduplicate undirected edges
  const seenEdges = new Set();
  const edges = [];
  names.forEach(u => {
    (adj[u] || []).forEach(v => {
      const key = u < v ? `${u}||${v}` : `${v}||${u}`;
      if (!seenEdges.has(key)) {
        seenEdges.add(key);
        edges.push([u, v]);
      }
    });
  });

  // Fallback coordinates if any unexpected centre appears
  const getPos = (name, idx) => graphCoords[name] || { x: 120 + (idx % 3) * 230, y: 75 + Math.floor(idx / 3) * 120 };

  const edgeSvg = edges.map(([u, v]) => {
    const p1 = getPos(u, names.indexOf(u));
    const p2 = getPos(v, names.indexOf(v));
    const isDirect = u === start || v === start;
    return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"
                  stroke="${isDirect ? '#2563eb' : '#cbd5e1'}"
                  stroke-width="${isDirect ? 3 : 2.2}"
                  stroke-linecap="round" />`;
  }).join('');

  const distColor = h => h === 0 ? '#2563eb' : h === 1 ? '#059669' : h === 2 ? '#d97706' : '#64748b';
  const distFill  = h => h === 0 ? '#eff6ff' : h === 1 ? '#ecfdf5' : h === 2 ? '#fffbeb' : '#f8fafc';
  const distLabel = h => h === 0 ? 'Selected' : `${h} stop${h === 1 ? '' : 's'}`;

  const nodeSvg = names.map((name, idx) => {
    const p = getPos(name, idx);
    const h = dist[name] ?? 0;
    const c = centreMeta[name] || { code: 'RTO' };
    const shortName = name.replace(' RTO', '');
    const col = distColor(h);
    const fill = distFill(h);
    const w = 152, ht = 56;
    const safeName = esc(name).replace(/'/g, "\\'");

    return `
      <g class="rto-graph-node-group" transform="translate(${p.x - w / 2}, ${p.y - ht / 2})"
         onclick="selectGraphCentre('${safeName}')">
        <rect class="node-box" width="${w}" height="${ht}" rx="10" fill="${fill}" stroke="${col}" stroke-width="${h === 0 ? 2.6 : 1.6}" />
        <rect width="${w}" height="5" rx="3" fill="${col}" />
        <text x="10" y="24" font-size="10" font-weight="800" fill="${col}">${esc(c.code)}</text>
        <text x="${w - 10}" y="24" font-size="9.5" font-weight="700" fill="${col}" text-anchor="end">${distLabel(h)}</text>
        <text x="10" y="42" font-size="11.5" font-weight="800" fill="#0f172a">${esc(shortName)}</text>
      </g>
    `;
  }).join('');

  $('rtoGraphCanvas').innerHTML = `
    <svg class="rto-graph-svg" viewBox="0 0 740 270" role="img" aria-label="RTO Centre Network Map">
      ${edgeSvg}
      ${nodeSvg}
    </svg>
  `;

  // Render Direct Connections Adjacency List
  $('rtoAdjList').innerHTML = (d.order || names).map(name => {
    const c = centreMeta[name] || { code: 'RTO' };
    const h = dist[name] ?? 0;
    const neighbours = adj[name] || [];
    const col = distColor(h);
    const safeName = esc(name).replace(/'/g, "\\'");
    return `
      <div class="rto-adj-row ${name === start ? 'active' : ''}" onclick="selectGraphCentre('${safeName}')">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <b style="font-size:12px;">${esc(c.code)} · ${esc(name)}</b>
          <span class="badge" style="background:${distFill(h)};color:${col};font-size:10px;">${distLabel(h)}</span>
        </div>
        <div class="rto-adj-pills">
          ${neighbours.map(n => `<span class="rto-adj-pill">↔ ${esc(n.replace(' RTO', ''))}</span>`).join('')}
        </div>
      </div>
    `;
  }).join('');

  $('routeProdOut').innerHTML = `
    <b style="color:var(--primary);">Closest Order from ${esc(start)}:</b>
    ${(d.order || []).map(x => `<span><b>${esc(x)}</b> (${distLabel(dist[x] ?? 0)})</span>`).join('<span style="color:#94a3b8;">→</span>')}
  `;
}

function selectGraphCentre(name) {
  $('routeBfsStart').value = name;
  $('routeBfsRun').click();
}

$('routeBfsRun').onclick = async () => {
  try {
    const d = await api('/api/dsa/bfs?start=' + encodeURIComponent($('routeBfsStart').value));
    renderRtoGraph(d);
  } catch (e) {
    toast(e.message);
  }
};

$('routeBfsStart').onchange = () => $('routeBfsRun').click();

$('exprBtn').onclick = async () => {
  try {
    const res = await api('/api/dsa/expression?expr=' + encodeURIComponent($('expr').value));
    $('exprProdOut').innerHTML = `Formula: <b>${esc(res.expression)}</b> → Total Fee: <b>₹ ${res.result}</b>`;
  } catch (e) {
    $('exprProdOut').innerHTML = `<span style="color:var(--rose);">Invalid formula: ${esc(e.message)}</span>`;
  }
};

/* ---------------- Auto Start on Existing Session ---------------- */
if (sessionStorage.token) {
  startApp().catch(() => {
    sessionStorage.clear();
    location.reload();
  });
}
