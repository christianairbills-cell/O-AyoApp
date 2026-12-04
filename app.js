/*
 * O'Riental Ayo Wellness Spa — repaired static/PWA edition
 * IMPORTANT: client-side roles and passwords are a demo boundary, not production security.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'ayo_static_v3'; // Keep the original key to preserve existing browser records.
  const $ = (id) => document.getElementById(id);
  const money = (value) => '₱' + Number(value || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const localDate = (date = new Date()) => {
    const copy = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return copy.toISOString().slice(0, 10);
  };
  const dateFromInput = (value) => {
    const [year, month, day] = String(value || '').split('-').map(Number);
    return new Date(year, month - 1, day);
  };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clone = (value) => (typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value)));
  const RECOVERY_QUESTIONS = [
    'What was the name of your first school?',
    'In what city were you born?',
    'What was the name of your first pet?',
    'What was your childhood nickname?',
    'What was the first name of your favorite teacher?',
    'What is the name of a childhood friend?'
  ];
  const normalizeAnswer = (value) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

  let db = null;
  let me = null;
  let page = 'dashboard';
  let cameraStream = null;
  let unreadableStorageRaw = null;
  let bootError = '';

  const freshDatabase = () => ({
    schemaVersion: 3,
    business: clone(AYO_DEFAULTS.business),
    services: clone(AYO_DEFAULTS.services),
    users: [
      { id: 'admin', name: 'Administrator', username: 'admin', role: 'admin', hash: null, allowance: 0, percent: 0, tiers: [] },
      { id: 'recep', name: 'Receptionist', username: 'receptionist', role: 'receptionist', hash: null, allowance: 0, percent: 0, tiers: [] }
    ],
    transactions: [],
    attendance: [],
    requests: [],
    audit: [],
    backupMeta: { lastBackupAt: null, lastBackupType: null }
  });

  const isOps = () => !!me && ['admin', 'receptionist'].includes(me.role);
  const isAdmin = () => !!me && me.role === 'admin';
  const isTherapist = () => !!me && me.role === 'therapist';
  const roleLabel = (user) => user?.role === 'receptionist' ? 'Manager / Receptionist' : (user?.role || 'User');
  const getLocationHomeFee = (location) => {
    const fees = db?.business?.locationFees || {};
    const candidate = Number(fees[location]);
    return Number.isFinite(candidate) && candidate >= 0 ? candidate : Number(db?.business?.homeFee ?? 50);
  };

  async function hashPassword(password) {
    if (!window.crypto?.subtle) {
      throw new Error('Password hashing requires HTTPS or localhost. Open the GitHub Pages HTTPS address or run a local web server.');
    }
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function normalizeDatabase(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The saved data is not a valid database object.');
    for (const key of ['users', 'services', 'transactions']) {
      if (!Array.isArray(data[key])) throw new Error(`The saved data is missing its ${key} list.`);
    }
    if (!data.business || typeof data.business !== 'object') data.business = clone(AYO_DEFAULTS.business);
    if (!Array.isArray(data.attendance)) data.attendance = [];
    if (!Array.isArray(data.requests)) data.requests = [];
    if (!Array.isArray(data.audit)) data.audit = [];
    if (!data.users.length) data.users = freshDatabase().users;
    if (!data.backupMeta || typeof data.backupMeta !== 'object') data.backupMeta = { lastBackupAt: null, lastBackupType: null };
    if (!Number.isFinite(Number(data.business.homeFee))) data.business.homeFee = 50;
    if (!Number.isFinite(Number(data.business.packageDiscount))) data.business.packageDiscount = 10;
    if (!Array.isArray(data.business.locations)) data.business.locations = clone(AYO_DEFAULTS.business.locations || []);
    if (!data.business.locations.length) data.business.locations = ['Main location'];
    if (!data.business.locationFees || typeof data.business.locationFees !== 'object' || Array.isArray(data.business.locationFees)) data.business.locationFees = {};
    data.business.locations.forEach((location) => {
      if (!Number.isFinite(Number(data.business.locationFees[location])) || Number(data.business.locationFees[location]) < 0) {
        data.business.locationFees[location] = Number(data.business.homeFee || 50);
      }
    });
    data.schemaVersion = 3;
    data.users.forEach((user) => {
      if (!Array.isArray(user.tiers)) user.tiers = [];
      if (!Number.isFinite(Number(user.allowance))) user.allowance = 0;
      if (!Number.isFinite(Number(user.percent))) user.percent = 0;
      if (!Array.isArray(user.securityQuestions)) user.securityQuestions = [];
    });
    data.transactions.forEach((transaction) => {
      if (!Array.isArray(transaction.lines)) transaction.lines = [];
      if (!Number.isFinite(Number(transaction.total))) transaction.total = 0;
    });
    return data;
  }

  function saveDatabase(showError = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      return true;
    } catch (error) {
      console.error('Unable to save application data:', error);
      if (showError) alert('The browser could not save the changes. Storage may be full (attendance photos can use substantial space). Export a backup immediately, then remove unnecessary stored photos or move to a backend.');
      return false;
    }
  }

  async function initialize() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      bootError = `Browser storage is unavailable: ${error.message}`;
      showRecovery();
      return;
    }

    if (raw) {
      try {
        db = normalizeDatabase(JSON.parse(raw));
      } catch (error) {
        unreadableStorageRaw = raw;
        bootError = `Saved data could not be opened safely: ${error.message}`;
        showRecovery();
        return;
      }
    } else {
      db = freshDatabase();
    }

    for (const user of db.users) {
      if (!user.hash) {
        const defaultPassword = user.username === 'admin' ? 'admin123' : 'recep123';
        user.hash = await hashPassword(defaultPassword);
      }
    }
    saveDatabase(false);
  }

  function showRecovery() {
    const panel = $('recovery');
    if (panel) {
      panel.hidden = false;
      $('recoveryMessage').textContent = bootError;
      $('signIn').disabled = true;
      $('downloadRawData').onclick = () => {
        const raw = unreadableStorageRaw ?? String(localStorage.getItem(STORAGE_KEY) ?? '');
        downloadBlob(raw, `ayo-unreadable-browser-data-${localDate()}.txt`, 'text/plain;charset=utf-8');
      };
      $('startFresh').onclick = async () => {
        const confirmed = confirm('This replaces the unreadable browser data with an empty demo database. Download the damaged data first. Continue only after you have safely saved a copy.');
        if (!confirmed) return;
        db = freshDatabase();
        try {
          for (const user of db.users) user.hash = await hashPassword(user.username === 'admin' ? 'admin123' : 'recep123');
          saveDatabase();
          location.reload();
        } catch (error) {
          alert(error.message);
        }
      };
    }
  }

  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function login() {
    const username = $('username').value.trim();
    const password = $('password').value;
    const user = db.users.find((candidate) => candidate.username.toLowerCase() === username.toLowerCase());
    if (!user || await hashPassword(password) !== user.hash) {
      $('message').textContent = 'Incorrect username or password.';
      return;
    }
    me = user;
    $('login').hidden = true;
    $('app').hidden = false;
    $('who').textContent = `${user.name} · ${roleLabel(user)}`;
    $('backupTop').hidden = !isAdmin();
    renderNavigation();
    navigate('dashboard');
  }

  function renderNavigation() {
    let items;
    if (isTherapist()) {
      items = [
        ['dashboard', 'My Dashboard'], ['attendance', 'My Attendance'],
        ['transactions', 'My Transactions'], ['requests', 'My Requests'],
        ['payslip', 'My Payslips'], ['password', 'Change Password']
      ];
    } else if (isAdmin()) {
      items = [
        ['dashboard', 'Dashboard'], ['new', 'New Transaction'], ['transactions', 'Transactions'],
        ['reports', 'Business Reports'], ['therapists', 'Therapists'], ['services', 'Services & Pricing'],
        ['attendance', 'Attendance'], ['requests', 'Requests'], ['payroll', 'Payroll'],
        ['settings', 'Settings'], ['accounts', 'Staff Accounts'], ['backup', 'Backup & Data']
      ];
    } else if (isOps()) {
      // Retain Receptionist's existing menus; add only the requested therapist, location-fee, and own-account controls.
      items = [
        ['dashboard', 'Dashboard'], ['new', 'New Transaction'], ['transactions', 'Transactions'],
        ['reports', 'Business Reports'], ['therapists', 'Therapists'], ['services', 'Services & Pricing'],
        ['attendance', 'Attendance'], ['settings', 'Settings'], ['account', 'My Account']
      ];
    }
    $('nav').innerHTML = items.map(([key, label]) => `<button type="button" data-page="${key}">${label}</button>`).join('');
    $('nav').querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => navigate(button.dataset.page));
    });
  }

  function navigate(nextPage) {
    stopCamera();
    if (nextPage === 'backup' && !isAdmin()) nextPage = 'dashboard';
    if (nextPage === 'accounts' && !isAdmin()) nextPage = 'dashboard';
    if (nextPage === 'therapists' && !isOps()) nextPage = 'dashboard';
    if (nextPage === 'settings' && !isOps()) nextPage = 'dashboard';
    if (nextPage === 'account' && !isOps()) nextPage = 'dashboard';
    page = nextPage;
    $('nav').querySelectorAll('button').forEach((button) => button.classList.toggle('active', button.dataset.page === nextPage));
    const titles = {
      dashboard: 'Dashboard', new: 'New Transaction', transactions: 'Transactions', reports: 'Business Reports',
      therapists: 'Therapists', accounts: 'Manager / Receptionist Accounts', services: 'Services & Pricing', attendance: 'Attendance', requests: 'Requests',
      payroll: 'Payroll & Payslips', payslip: 'My Payslips', password: 'Change Password', account: 'My Account',
      settings: 'Company Settings', backup: 'Backup & Data'
    };
    $('title').textContent = titles[nextPage] || nextPage;
    const pages = {
      dashboard: dashboardPage, new: transactionForm, transactions: transactionsPage, reports: reportsPage,
      therapists: therapistPage, accounts: staffAccountsPage, services: servicePage, attendance: attendancePage, requests: requestPage,
      payroll: payrollPage, payslip: payrollPage, password: passwordPage, account: myAccountPage, settings: settingsPage, backup: backupPage
    };
    $('view').innerHTML = pages[nextPage]?.() || '';
    bindPage();
  }

  function getVisibleTransactions() {
    return db.transactions.filter((transaction) => !isTherapist() || transaction.therapist === me.id);
  }

  function therapistName(id) {
    return db.users.find((user) => user.id === id)?.name || 'Unassigned';
  }

  function dashboardPage() {
    const all = getVisibleTransactions();
    const todayTransactions = all.filter((transaction) => transaction.date === localDate());
    const todaySales = todayTransactions.reduce((sum, transaction) => sum + Number(transaction.total || 0), 0);
    const pending = db.requests.filter((request) => request.status === 'Pending' && (!isTherapist() || request.user === me.id)).length;
    const therapistCount = db.users.filter((user) => user.role === 'therapist').length;
    return `
      <div class="grid">
        <div class="card"><span class="muted">Today's Sales</span><div class="metric">${money(todaySales)}</div></div>
        <div class="card"><span class="muted">Today's Transactions</span><div class="metric">${todayTransactions.length}</div></div>
        <div class="card"><span class="muted">Therapists</span><div class="metric">${therapistCount}</div></div>
        <div class="card"><span class="muted">Pending Requests</span><div class="metric">${pending}</div></div>
      </div>
      <div class="card"><div class="section-head"><h2>Recent transactions</h2><button type="button" class="secondary" id="dashAllTx">View transactions</button></div>
        ${all.slice().sort((a, b) => `${b.date}${b.id}`.localeCompare(`${a.date}${a.id}`)).slice(0, 6).map((transaction) => `
          <div class="recent-row"><span>${esc(transaction.date)} · ${esc(transaction.client)}</span><b>${money(transaction.total)}</b></div>
        `).join('') || '<p class="muted">No transactions yet.</p>'}
      </div>
      ${!isTherapist() ? `<div class="card"><h2>Business information</h2><p><b>${esc(db.business.name)}</b></p><p class="muted">${(db.business.locations || []).map(esc).join(' · ')}</p><p class="muted">${esc(db.business.hours || '')}</p></div>` : ''}
    `;
  }

  function transactionForm() {
    if (!isOps()) return '';
    const therapistOptions = db.users.filter((user) => user.role === 'therapist')
      .map((user) => `<option value="${esc(user.id)}">${esc(user.name)}</option>`).join('');
    const clients = [...new Set(db.transactions.map((transaction) => String(transaction.client || '').trim()).filter(Boolean))];
    const locations = db.business.locations || ['Main location'];
    const locationOptions = locations.map((location) => `<option value="${esc(location)}">${esc(location)}</option>`).join('');
    const firstLocation = locations[0] || '';
    return `
      <div class="card">
        <h2>Client information</h2>
        <div class="two">
          <label class="field">Search existing client<input id="clientSearch" list="clientDirectory" autocomplete="off" placeholder="Type a client name to search"><datalist id="clientDirectory">${clients.map((client) => `<option value="${esc(client)}"></option>`).join('')}</datalist><span id="clientLookupMessage" class="hint">Select a previous client to prefill their saved contact details.</span></label>
          <label class="field">Client name<input id="client" autocomplete="off"></label>
          <label class="field">Client type<select id="clientType"><option>New Client</option><option>Returning Client</option></select></label>
          <label class="field">Contact (optional)<input id="phone" type="tel"></label>
          <label class="field">Therapist<select id="therapist">${therapistOptions}</select></label>
          <label class="field">Spa / service location<select id="txLocation">${locationOptions}</select></label>
          <label class="field">Transaction date<input id="txDate" type="date" value="${localDate()}" required></label>
          <label class="field">Payment method<select id="payment"><option>Cash</option><option>GCash</option><option>Bank Transfer</option><option>Other</option></select></label>
        </div>
        <h2>Services</h2><div id="serviceLines"></div>
        <button type="button" id="addLine" class="secondary">+ Add service</button>
        <label class="field">Home service<select id="home"><option value="0">No</option><option value="1">Yes (+${money(getLocationHomeFee(firstLocation))})</option></select></label>
        <div class="total-row"><span>Total</span><strong id="transactionTotal">${money(0)}</strong></div>
        <button type="button" id="saveTransaction">Save transaction</button>
      </div>`;
  }

  function addServiceLine() {
    if (!db.services.length) return alert('Add a service in Services & Pricing before creating a transaction.');
    const row = document.createElement('div');
    row.className = 'service-line two';
    row.innerHTML = `
      <label class="field">Service<select class="service-select">${db.services.map((service) => `<option value="${esc(service.id)}">${esc(service.name)} — ${money(service.price)}</option>`).join('')}</select></label>
      <label class="field">Base price (editable, ₱)<input class="service-base-price" type="number" min="0" step="0.01" value="${Number(db.services[0].price || 0)}"></label>
      <label class="field">Session hours<input class="service-hours" type="number" min="0.5" step="0.5" value="${Number(db.services[0].duration || 1) || 1}"></label>
      <label class="field">Quantity<input class="service-quantity" type="number" min="1" step="1" value="1"></label>
      <button type="button" class="danger remove-line">Remove</button>`;
    $('serviceLines').append(row);
    row.querySelectorAll('input').forEach((element) => element.addEventListener('input', calculateTransactionTotal));
    row.querySelector('.service-select').addEventListener('change', () => {
      const selected = db.services.find((service) => service.id === row.querySelector('.service-select').value);
      if (selected) {
        row.querySelector('.service-base-price').value = Number(selected.price || 0);
        row.querySelector('.service-hours').value = Number(selected.duration || 1) || 1;
      }
      calculateTransactionTotal();
    });
    row.querySelector('.remove-line').addEventListener('click', () => {
      row.remove();
      calculateTransactionTotal();
    });
    calculateTransactionTotal();
  }

  function collectServiceLines() {
    return [...document.querySelectorAll('.service-line')].map((row) => {
      const service = db.services.find((item) => item.id === row.querySelector('.service-select').value);
      const hours = Number(row.querySelector('.service-hours').value);
      const quantity = Number(row.querySelector('.service-quantity').value);
      const basePriceText = row.querySelector('.service-base-price').value.trim();
      const basePrice = Number(basePriceText);
      if (!service || !basePriceText || !Number.isFinite(basePrice) || basePrice < 0 || !Number.isFinite(hours) || hours <= 0 || !Number.isInteger(quantity) || quantity < 1) {
        throw new Error('Check each service, its non-negative base price, session hours, and whole-number quantity.');
      }
      const amount = (service.duration > 0 ? basePrice * (hours / Number(service.duration)) : basePrice) * quantity;
      return {
        name: service.name, serviceId: service.id, group: service.group || '',
        price: basePrice, basePrice, duration: Number(service.duration || 0),
        hours, qty: quantity, amount: Number(amount.toFixed(2))
      };
    });
  }

  function calculateTransactionTotal() {
    let lines;
    try { lines = collectServiceLines(); } catch (_) { lines = []; }
    const selectedLocation = $('txLocation')?.value || db.business.locations?.[0] || '';
    const homeFee = $('home')?.value === '1' ? getLocationHomeFee(selectedLocation) : 0;
    const total = lines.reduce((sum, line) => sum + line.amount, 0) + homeFee;
    if ($('transactionTotal')) $('transactionTotal').textContent = money(total);
    return total;
  }

  function saveNewTransaction() {
    try {
      const client = $('client').value.trim();
      const date = $('txDate').value;
      const therapist = $('therapist').value;
      const lines = collectServiceLines();
      if (!client) return alert('Enter the client name.');
      if (!date || Number.isNaN(dateFromInput(date).getTime())) return alert('Select a valid transaction date.');
      if (!therapist) return alert('Create a therapist account before saving a transaction.');
      if (!lines.length) return alert('Add at least one service.');
      const home = $('home').value === '1';
      const location = $('txLocation').value;
      const homeFee = home ? getLocationHomeFee(location) : 0;
      const total = Number((lines.reduce((sum, line) => sum + line.amount, 0) + homeFee).toFixed(2));
      db.transactions.push({
        id: uid(), date, client, clientType: $('clientType').value,
        phone: $('phone').value.trim(), therapist, location, lines, total,
        payment: $('payment').value, home, homeFee,
        createdAt: new Date().toISOString(), createdBy: me.id
      });
      if (!saveDatabase()) return;
      alert('Transaction saved.');
      navigate('transactions');
    } catch (error) {
      alert(error.message || 'Unable to save the transaction.');
    }
  }

  function transactionsPage() {
    return `
      <div class="toolbar">
        <label class="field">Date filter<input id="dateFilter" type="date" value="${localDate()}"></label>
        <label class="field search-field">Search client / therapist<input id="transactionSearch" placeholder="Enter a client or therapist name"></label>
        <button type="button" id="allDates" class="secondary">All dates</button>
      </div>
      <div id="transactionTable"></div>`;
  }

  function drawTransactions() {
    const date = $('dateFilter').value;
    const query = $('transactionSearch').value.trim().toLowerCase();
    const rows = getVisibleTransactions().filter((transaction) => {
      const therapist = therapistName(transaction.therapist).toLowerCase();
      return (!date || date === transaction.date) && (!query || String(transaction.client || '').toLowerCase().includes(query) || therapist.includes(query));
    }).slice().reverse();
    $('transactionTable').innerHTML = `
      <div class="tablewrap"><table><thead><tr><th>Date</th><th>Client</th><th>Therapist</th><th>Services</th><th>Payment</th><th>Total</th>${isOps() ? '<th>Action</th>' : ''}</tr></thead><tbody>
      ${rows.map((transaction) => `<tr>
        <td>${esc(transaction.date)}</td>
        <td>${esc(transaction.client)}<br><span class="muted">${esc(transaction.clientType || '')}</span></td>
        <td>${esc(therapistName(transaction.therapist))}</td>
        <td>${transaction.lines.map((line) => `${esc(line.name)} (${esc(line.hours || 0)}h × ${esc(line.qty || 1)})`).join('<br>') || '—'}</td>
        <td>${esc(transaction.payment || '')}</td><td>${money(transaction.total)}</td>
        ${isOps() ? `<td><button type="button" class="small-button correct-transaction" data-id="${esc(transaction.id)}">Correct total</button></td>` : ''}
      </tr>`).join('') || `<tr><td colspan="${isOps() ? 7 : 6}" class="empty-cell">No transactions found for this filter.</td></tr>`}
      </tbody></table></div>`;
    $('dateFilter').onchange = drawTransactions;
    $('transactionSearch').oninput = drawTransactions;
    $('allDates').onclick = () => { $('dateFilter').value = ''; drawTransactions(); };
    document.querySelectorAll('.correct-transaction').forEach((button) => {
      button.onclick = () => correctTransaction(button.dataset.id);
    });
  }

  async function correctTransaction(id) {
    const transaction = db.transactions.find((item) => item.id === id);
    if (!transaction) return;
    const therapist = db.users.find((user) => user.id === transaction.therapist);
    if (!therapist) return alert('The assigned therapist account could not be found.');
    const password = prompt('Therapist must enter their own password to authorize this total correction:');
    if (password === null) return;
    if (await hashPassword(password) !== therapist.hash) return alert('Authorization failed.');
    const corrected = Number(prompt('Enter the corrected transaction total:', transaction.total));
    if (!Number.isFinite(corrected) || corrected < 0) return alert('Enter a valid non-negative amount.');
    db.audit.push({
      action: 'transaction-total-correction', transactionId: id,
      oldTotal: Number(transaction.total), newTotal: corrected,
      at: new Date().toISOString(), approvedBy: me.id
    });
    transaction.total = Number(corrected.toFixed(2));
    transaction.correctedAt = new Date().toISOString();
    if (saveDatabase()) drawTransactions();
  }

  function servicePage() {
    if (!isOps()) return '';
    return `
      <div class="card"><h2>Add / edit service</h2><input id="serviceId" type="hidden">
        <div class="two">
          <label class="field">Service name<input id="serviceName"></label>
          <label class="field">Category<input id="serviceGroup"></label>
          <label class="field">Price (₱)<input id="servicePrice" type="number" min="0" step="0.01"></label>
          <label class="field">Standard duration hours (0 for non-time-based)<input id="serviceDuration" type="number" min="0" step="0.5"></label>
        </div>
        <div class="actions"><button type="button" id="saveService">Save service</button><button type="button" id="clearService" class="secondary">Clear form</button></div>
      </div><div id="serviceTable"></div>`;
  }

  function drawServices() {
    $('serviceTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Service</th><th>Category</th><th>Price</th><th>Duration</th><th>Action</th></tr></thead><tbody>
      ${db.services.map((service) => `<tr><td>${esc(service.name)}</td><td>${esc(service.group)}</td><td>${money(service.price)}</td><td>${service.duration ? `${esc(service.duration)}h` : 'Non-time-based'}</td><td><button type="button" class="small-button edit-service" data-id="${esc(service.id)}">Edit</button></td></tr>`).join('') || '<tr><td colspan="5">No services configured.</td></tr>'}
      </tbody></table></div>`;
    document.querySelectorAll('.edit-service').forEach((button) => {
      button.onclick = () => {
        const service = db.services.find((item) => item.id === button.dataset.id);
        if (!service) return;
        $('serviceId').value = service.id;
        $('serviceName').value = service.name;
        $('serviceGroup').value = service.group || '';
        $('servicePrice').value = service.price;
        $('serviceDuration').value = service.duration || 0;
      };
    });
    $('clearService').onclick = () => {
      $('serviceId').value = '';
      $('serviceName').value = '';
      $('serviceGroup').value = '';
      $('servicePrice').value = '';
      $('serviceDuration').value = '';
    };
    $('saveService').onclick = () => {
      const name = $('serviceName').value.trim();
      const price = Number($('servicePrice').value);
      const duration = Number($('serviceDuration').value || 0);
      if (!name || !Number.isFinite(price) || price < 0 || !Number.isFinite(duration) || duration < 0) return alert('Enter a service name, a valid price, and a duration of zero or more.');
      const existing = db.services.find((service) => service.id === $('serviceId').value);
      const values = { name, price, duration, group: $('serviceGroup').value.trim() };
      if (existing) Object.assign(existing, values);
      else db.services.push({ id: uid(), ...values });
      if (saveDatabase()) {
        drawServices();
        $('clearService').click();
      }
    };
  }

  function therapistPage() {
    if (!isOps()) return '';
    return `
      ${isAdmin() ? `<div class="card"><h2>Create therapist account</h2>
        <div class="two">
          <label class="field">Full name<input id="therapistName"></label>
          <label class="field">Username<input id="therapistUsername" autocomplete="off"></label>
          <label class="field">Initial password (minimum 8 characters)<input id="therapistPassword" type="password" autocomplete="new-password"></label>
          <label class="field">Daily allowance (₱)<input id="therapistAllowance" type="number" min="0" value="200"></label>
          <label class="field">Commission percentage<input id="therapistPercent" type="number" min="0" step="0.01" value="0"></label>
          <label class="field">Tier thresholds sales:commission<input id="therapistTiers" placeholder="1000:100,1500:150"></label>
        </div>
        <button type="button" id="createTherapist">Create therapist</button>
      </div>` : `<div class="notice">You can update therapist profile, username, allowance, and commission settings. Passwords are not shown or editable from this screen.</div>`}
      <div id="therapistEditor" class="card" hidden></div><div id="therapistTable"></div>`;
  }

  function drawTherapists() {
    const therapists = db.users.filter((user) => user.role === 'therapist');
    $('therapistTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Name</th><th>Username</th><th>Daily allowance</th><th>Commission setup</th><th>Action</th></tr></thead><tbody>
      ${therapists.map((user) => `<tr><td>${esc(user.name)}</td><td>${esc(user.username)}</td><td>${money(user.allowance)}</td><td>${esc(user.percent)}% · ${(user.tiers || []).map((tier) => tier.map(esc).join(':')).join(', ')}</td><td><button type="button" class="small-button edit-therapist" data-id="${esc(user.id)}">Edit info</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty-cell">No therapist accounts yet.</td></tr>'}
      </tbody></table></div>`;
    document.querySelectorAll('.edit-therapist').forEach((button) => button.addEventListener('click', () => showTherapistEditor(button.dataset.id)));
    if (isAdmin()) $('createTherapist').onclick = createTherapistAccount;
  }

  function createTherapistAccount() {
    const name = $('therapistName').value.trim();
    const username = $('therapistUsername').value.trim();
    const password = $('therapistPassword').value;
    const allowance = Number($('therapistAllowance').value);
    const percent = Number($('therapistPercent').value);
    if (!name || !username || password.length < 8 || db.users.some((user) => user.username.toLowerCase() === username.toLowerCase()) || !Number.isFinite(allowance) || allowance < 0 || !Number.isFinite(percent) || percent < 0) {
      return alert('Enter a name, unique username, password of at least 8 characters, and valid allowance/commission.');
    }
    const tiers = $('therapistTiers').value.split(',').map((entry) => entry.trim()).filter(Boolean).map((entry) => entry.split(':').map(Number));
    if (tiers.some((tier) => tier.length !== 2 || !Number.isFinite(tier[0]) || !Number.isFinite(tier[1]) || tier[0] <= 0 || tier[1] < 0)) return alert('Tier format must be sales:commission, for example 1000:100,1500:150.');
    tiers.sort((a, b) => a[0] - b[0]);
    hashPassword(password).then((hash) => {
      db.users.push({ id: uid(), name, username, role: 'therapist', hash, allowance, percent, tiers, securityQuestions: [] });
      if (saveDatabase()) {
        drawTherapists();
        $('therapistName').value = '';
        $('therapistUsername').value = '';
        $('therapistPassword').value = '';
        $('therapistTiers').value = '';
        alert('Therapist account created. Share the initial password privately.');
      }
    }).catch((error) => alert(error.message));
  }

  function showTherapistEditor(userId) {
    const user = db.users.find((candidate) => candidate.id === userId && candidate.role === 'therapist');
    if (!user) return;
    const editor = $('therapistEditor');
    editor.hidden = false;
    editor.innerHTML = `<h2>Edit therapist information</h2><div class="two">
      <label class="field">Full name<input id="editTherapistName" value="${esc(user.name)}"></label>
      <label class="field">Username<input id="editTherapistUsername" value="${esc(user.username)}"></label>
      <label class="field">Daily allowance (₱)<input id="editTherapistAllowance" type="number" min="0" step="0.01" value="${Number(user.allowance || 0)}"></label>
      <label class="field">Commission percentage<input id="editTherapistPercent" type="number" min="0" step="0.01" value="${Number(user.percent || 0)}"></label>
      <label class="field">Tier thresholds sales:commission<input id="editTherapistTiers" value="${esc((user.tiers || []).map((tier) => tier.join(':')).join(','))}" placeholder="1000:100,1500:150"></label>
    </div><p class="muted">Password is intentionally excluded from this editor.</p><div class="actions"><button type="button" id="saveTherapistInfo">Save changes</button><button type="button" id="cancelTherapistEdit" class="secondary">Cancel</button></div>`;
    $('cancelTherapistEdit').onclick = () => { editor.hidden = true; editor.innerHTML = ''; };
    $('saveTherapistInfo').onclick = () => {
      const name = $('editTherapistName').value.trim();
      const username = $('editTherapistUsername').value.trim();
      const allowance = Number($('editTherapistAllowance').value);
      const percent = Number($('editTherapistPercent').value);
      const tierText = $('editTherapistTiers').value.trim();
      const tiers = tierText ? tierText.split(',').map((entry) => entry.trim()).filter(Boolean).map((entry) => entry.split(':').map(Number)) : [];
      if (!name || !username || !Number.isFinite(allowance) || allowance < 0 || !Number.isFinite(percent) || percent < 0) return alert('Enter valid therapist details.');
      if (db.users.some((candidate) => candidate.id !== user.id && candidate.username.toLowerCase() === username.toLowerCase())) return alert('That username is already used by another account.');
      if (tiers.some((tier) => tier.length !== 2 || !Number.isFinite(tier[0]) || !Number.isFinite(tier[1]) || tier[0] <= 0 || tier[1] < 0)) return alert('Tier format must be sales:commission, for example 1000:100,1500:150.');
      user.name = name;
      user.username = username;
      user.allowance = allowance;
      user.percent = percent;
      user.tiers = tiers.sort((a, b) => a[0] - b[0]);
      if (saveDatabase()) { editor.hidden = true; editor.innerHTML = ''; drawTherapists(); alert('Therapist information updated. Password was not changed.'); }
    };
  }

  function attendancePage() {
    const therapistOptions = db.users.filter((user) => user.role === 'therapist')
      .map((user) => `<option value="${esc(user.id)}">${esc(user.name)}</option>`).join('');
    return `
      <div class="notice">Camera snapshots are stored as attendance evidence only. This feature does not perform facial recognition, identity matching, or liveness detection. Camera access requires HTTPS or localhost.</div>
      <div class="card"><div class="two">
        <label class="field">Date<input id="attendanceDate" type="date" value="${localDate()}" ${isTherapist() ? 'disabled' : ''}></label>
        <label class="field">Therapist<select id="attendanceTherapist" ${isTherapist() ? 'disabled' : ''}>${therapistOptions}</select></label>
        <label class="field">Action<select id="attendanceAction"><option value="in">Clock In</option><option value="out">Clock Out</option></select></label>
      </div>
      <video id="cameraVideo" class="camera hidden" autoplay playsinline></video><p id="cameraMessage" class="hint"></p>
      <div class="actions"><button type="button" id="openCamera">Open camera</button><button type="button" id="captureAttendance" disabled>Capture & save</button></div></div>
      <div id="attendanceTable"></div>`;
  }

  function drawAttendance() {
    const rows = db.attendance.filter((record) => !isTherapist() || record.user === me.id).slice().sort((a, b) => `${b.date}${b.in || ''}`.localeCompare(`${a.date}${a.in || ''}`));
    $('attendanceTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Date</th><th>Therapist</th><th>Clock in</th><th>Clock out</th><th>Evidence</th></tr></thead><tbody>
      ${rows.map((record) => `<tr><td>${esc(record.date)}</td><td>${esc(therapistName(record.user))}</td><td>${record.in ? esc(new Date(record.in).toLocaleTimeString('en-PH')) : '—'}</td><td>${record.out ? esc(new Date(record.out).toLocaleTimeString('en-PH')) : '—'}</td><td>${record.inPhoto || record.outPhoto ? 'Photo saved' : 'No photo'}</td></tr>`).join('') || '<tr><td colspan="5">No attendance records.</td></tr>'}
      </tbody></table></div>`;
    $('openCamera').onclick = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera API is not available in this browser context.');
        cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        $('cameraVideo').srcObject = cameraStream;
        $('cameraVideo').classList.remove('hidden');
        $('captureAttendance').disabled = false;
        $('cameraMessage').textContent = 'Camera ready. Position yourself and capture the attendance photo.';
      } catch (error) {
        $('cameraMessage').textContent = `${error.message} Use HTTPS or localhost and allow camera permission.`;
      }
    };
    $('captureAttendance').onclick = () => {
      const video = $('cameraVideo');
      if (!video.videoWidth || !video.videoHeight) return alert('Wait until the camera preview is ready.');
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(video.videoWidth, 900);
      canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth);
      const context = canvas.getContext('2d');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const userId = isTherapist() ? me.id : $('attendanceTherapist').value;
      const date = isTherapist() ? localDate() : $('attendanceDate').value;
      const action = $('attendanceAction').value;
      if (!userId || !date) return alert('Choose a therapist and date.');
      let record = db.attendance.find((item) => item.user === userId && item.date === date);
      if (!record) {
        record = { user: userId, date };
        db.attendance.push(record);
      }
      if (record[action]) return alert(`A clock-${action} record already exists for this date. Ask an administrator to reconcile it; this screen will not overwrite the original timestamp.`);
      record[action] = new Date().toISOString();
      record[`${action}Photo`] = canvas.toDataURL('image/jpeg', 0.38);
      if (saveDatabase()) {
        stopCamera();
        alert('Attendance timestamp and photo saved.');
        navigate('attendance');
      }
    };
  }

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      cameraStream = null;
    }
  }

  function requestPage() {
    if (!isTherapist()) return '<div id="requestTable"></div>';
    const myTransactions = db.transactions.filter((transaction) => transaction.therapist === me.id);
    return `
      <div class="card"><h2>Rest day request · upcoming cut-off</h2>
        <label class="field">Cut-off<select id="requestCutoff"><option>28th–12th</option><option>13th–27th</option></select></label>
        <label class="field">Dates (one or two, YYYY-MM-DD)<input id="restDates" placeholder="2026-12-10, 2026-12-11"></label>
        <label class="field">Reason<input id="restReason"></label><button type="button" id="submitRestRequest">Submit rest-day request</button>
      </div>
      <div class="card"><h2>Transaction concern</h2>
        <label class="field">Transaction<select id="disputedTransaction">${myTransactions.map((transaction) => `<option value="${esc(transaction.id)}">${esc(transaction.date)} · ${esc(transaction.client)} · ${money(transaction.total)}</option>`).join('')}</select></label>
        <label class="field">Reason<textarea id="disputeReason" rows="3"></textarea></label><button type="button" id="submitDispute">Submit concern</button>
      </div><div id="requestTable"></div>`;
  }

  function drawRequests() {
    const rows = db.requests.filter((request) => !isTherapist() || request.user === me.id).slice().reverse();
    $('requestTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Therapist</th><th>Type</th><th>Details</th><th>Status</th><th>Action</th></tr></thead><tbody>
      ${rows.map((request) => `<tr><td>${esc(therapistName(request.user))}</td><td>${esc(request.type)}</td><td>${esc(request.details)}</td><td><span class="pill ${request.status === 'Pending' ? 'pending' : ''}">${esc(request.status)}</span></td><td>${isAdmin() && request.status === 'Pending' ? `<button type="button" class="small-button approve-request" data-id="${esc(request.id)}">Approve</button> <button type="button" class="small-button danger reject-request" data-id="${esc(request.id)}">Reject</button>` : '—'}</td></tr>`).join('') || '<tr><td colspan="5">No requests.</td></tr>'}
      </tbody></table></div>`;
    document.querySelectorAll('.approve-request,.reject-request').forEach((button) => {
      button.onclick = () => {
        const request = db.requests.find((item) => item.id === button.dataset.id);
        if (!request) return;
        request.status = button.classList.contains('approve-request') ? 'Approved' : 'Rejected';
        request.reviewedAt = new Date().toISOString();
        request.reviewedBy = me.id;
        if (request.type === 'Password change') {
          if (request.status === 'Approved') {
            const user = db.users.find((item) => item.id === request.user);
            if (user) user.hash = request.newHash;
          }
          delete request.newHash;
        }
        if (saveDatabase()) drawRequests();
      };
    });
    if (isTherapist()) {
      $('submitRestRequest').onclick = () => {
        const dates = $('restDates').value.split(',').map((value) => value.trim()).filter(Boolean);
        const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(dateFromInput(value).getTime()) && localDate(dateFromInput(value)) === value;
        if (!dates.length || dates.length > 2 || dates.some((value) => !validDate(value))) return alert('Enter one or two valid dates in YYYY-MM-DD format.');
        db.requests.push({ id: uid(), user: me.id, type: 'Rest day', details: `${$('requestCutoff').value} · ${dates.join(', ')} · ${$('restReason').value.trim()}`, status: 'Pending', createdAt: new Date().toISOString() });
        if (saveDatabase()) drawRequests();
      };
      $('submitDispute').onclick = () => {
        const transaction = db.transactions.find((item) => item.id === $('disputedTransaction').value);
        const reason = $('disputeReason').value.trim();
        if (!transaction || !reason) return alert('Choose a transaction and enter the concern.');
        db.requests.push({ id: uid(), user: me.id, type: 'Transaction correction', details: `${transaction.date} · ${transaction.client} · ${reason}`, transactionId: transaction.id, status: 'Pending', createdAt: new Date().toISOString() });
        if (saveDatabase()) drawRequests();
      };
    }
  }

  function getPayrollValues(user, from, to) {
    const transactions = db.transactions.filter((transaction) => transaction.therapist === user.id && transaction.date >= from && transaction.date <= to);
    const sales = transactions.reduce((sum, transaction) => sum + Number(transaction.total || 0), 0);
    const dutyDays = new Set(db.attendance.filter((record) => record.user === user.id && record.date >= from && record.date <= to && record.in).map((record) => record.date)).size;
    const tiers = user.tiers || [];
    const selectedTier = tiers.filter((tier) => sales >= Number(tier[0])).pop();
    const commission = selectedTier ? Number(selectedTier[1]) : sales * Number(user.percent || 0) / 100;
    const allowance = dutyDays * Number(user.allowance || 0);
    return { sales, dutyDays, commission, allowance, net: commission + allowance, transactions: transactions.length };
  }

  function payrollPage() {
    const today = dateFromInput(localDate());
    const day = today.getDate();
    const defaultFrom = day >= 28
      ? new Date(today.getFullYear(), today.getMonth(), 28)
      : day >= 13
        ? new Date(today.getFullYear(), today.getMonth(), 13)
        : new Date(today.getFullYear(), today.getMonth() - 1, 28);
    return `
      <div class="card"><p class="muted">Payroll estimate: clock-in days × daily allowance, plus the configured commission. This prototype does not apply statutory deductions or other payroll adjustments.</p>
        <div class="toolbar">
          <label class="field">From<input id="payrollFrom" type="date" value="${localDate(defaultFrom)}"></label>
          <label class="field">To<input id="payrollTo" type="date" value="${localDate()}"></label>
          <button type="button" id="calculatePayroll">Calculate</button>
        </div>
      </div><div id="payrollResults"></div>`;
  }

  function drawPayroll() {
    const from = $('payrollFrom').value;
    const to = $('payrollTo').value;
    if (!from || !to || from > to) return alert('Choose a valid payroll date range.');
    const staff = db.users.filter((user) => user.role === 'therapist' && (!isTherapist() || user.id === me.id));
    $('payrollResults').innerHTML = staff.map((user) => {
      const values = getPayrollValues(user, from, to);
      return `<div class="card payroll-card">
        <h2>${esc(user.name)} · Payslip</h2><p>${esc(from)} to ${esc(to)}</p>
        <div class="summary-grid"><div><span class="muted">Sales</span><b>${money(values.sales)}</b></div><div><span class="muted">Transactions</span><b>${values.transactions}</b></div><div><span class="muted">Duty days</span><b>${values.dutyDays}</b></div><div><span class="muted">Allowance</span><b>${money(values.allowance)}</b></div><div><span class="muted">Commission</span><b>${money(values.commission)}</b></div></div>
        <h2>Net payable: ${money(values.net)}</h2><button type="button" class="print-payslip">Print / Save PDF</button>
      </div>`;
    }).join('') || '<div class="card">No therapist payroll records for this date range.</div>';
    $('calculatePayroll').onclick = drawPayroll;
    document.querySelectorAll('.print-payslip').forEach((button) => button.onclick = () => window.print());
  }

  function passwordPage() {
    if (!isTherapist()) return '';
    return `<div class="card"><h2>Change password request</h2>
      <label class="field">Current password<input id="currentPassword" type="password" autocomplete="current-password"></label>
      <label class="field">New password<input id="newPassword" type="password" autocomplete="new-password"></label>
      <label class="field">Confirm new password<input id="confirmPassword" type="password" autocomplete="new-password"></label>
      <button type="button" id="submitPasswordChange">Submit request</button><p id="passwordMessage" class="hint"></p>
    </div>`;
  }

  function buildRecoveryQuestionFields(prefix, existing = []) {
    return [0, 1, 2].map((index) => {
      const selected = existing[index]?.question || '';
      const options = RECOVERY_QUESTIONS.map((question) => `<option value="${esc(question)}" ${selected === question ? 'selected' : ''}>${esc(question)}</option>`).join('');
      return `<label class="field">Security question ${index + 1}<select id="${prefix}Question${index}"><option value="">Choose a question</option>${options}</select></label>
        <label class="field">Answer ${index + 1}<input id="${prefix}Answer${index}" type="password" autocomplete="off" placeholder="Answer (case-insensitive)"></label>`;
    }).join('');
  }

  async function hashRecoveryAnswer(answer) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeAnswer(answer)), 'PBKDF2', false, ['deriveBits']);
    const derived = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, material, 256);
    const hex = (bytes) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return { answerSalt: hex(salt), answerHash: hex(derived) };
  }

  async function verifyRecoveryAnswer(record, answer) {
    if (!record?.answerSalt || !record?.answerHash) return false;
    const saltHex = record.answerSalt;
    const salt = new Uint8Array(saltHex.match(/.{1,2}/g).map((byte) => parseInt(byte, 16)));
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeAnswer(answer)), 'PBKDF2', false, ['deriveBits']);
    const derived = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, material, 256);
    const actual = [...new Uint8Array(derived)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return actual === record.answerHash;
  }

  async function readRecoveryAnswers(prefix, existing = []) {
    const entries = [];
    for (let index = 0; index < 3; index += 1) {
      const question = $(`${prefix}Question${index}`).value;
      const answer = normalizeAnswer($(`${prefix}Answer${index}`).value);
      if (!question) throw new Error('Choose all three security questions.');
      if (entries.some((entry) => entry.question === question)) throw new Error('Each security question must be different.');
      if (!answer && existing[index]?.question === question && existing[index]?.answerHash && existing[index]?.answerSalt) {
        entries.push(existing[index]);
        continue;
      }
      if (answer.length < 2) throw new Error('Enter an answer of at least 2 characters for each new or changed security question.');
      entries.push({ question, ...(await hashRecoveryAnswer(answer)) });
    }
    return entries;
  }

  function staffAccountsPage() {
    if (!isAdmin()) return '';
    return `<div class="card"><h2>Add Manager / Receptionist login</h2>
      <p class="muted">This role has the same day-to-day operating permissions as the Receptionist account.</p>
      <div class="two">
        <label class="field">Full name<input id="staffName"></label>
        <label class="field">Username<input id="staffUsername" autocomplete="off"></label>
        <label class="field">Initial password (minimum 8 characters)<input id="staffPassword" type="password" autocomplete="new-password"></label>
        ${buildRecoveryQuestionFields('newStaff')}
      </div>
      <button type="button" id="createStaffAccount">Create Manager / Receptionist account</button>
    </div><div id="staffEditor" class="card" hidden></div><div id="staffAccountTable"></div>
      <div class="notice">The Admin can create accounts and register recovery questions. Passwords are never displayed. Each Manager / Receptionist can change their own password after signing in.</div>`;
  }

  function drawStaffAccounts() {
    const staff = db.users.filter((user) => user.role === 'receptionist');
    $('staffAccountTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Name</th><th>Username</th><th>Recovery setup</th><th>Action</th></tr></thead><tbody>
      ${staff.map((user) => `<tr><td>${esc(user.name)}</td><td>${esc(user.username)}</td><td>${user.securityQuestions?.length === 3 ? '<span class="pill">Configured</span>' : '<span class="pill pending">Not configured</span>'}</td><td><button type="button" class="small-button edit-staff-account" data-id="${esc(user.id)}">Edit details / recovery</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty-cell">No Manager / Receptionist accounts.</td></tr>'}
      </tbody></table></div>`;
    document.querySelectorAll('.edit-staff-account').forEach((button) => button.addEventListener('click', () => showStaffEditor(button.dataset.id)));
    $('createStaffAccount').onclick = async () => {
      try {
        const name = $('staffName').value.trim();
        const username = $('staffUsername').value.trim();
        const password = $('staffPassword').value;
        if (!name || !username || password.length < 8) return alert('Enter a name, username, and password with at least 8 characters.');
        if (db.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) return alert('That username is already used.');
        const securityQuestions = await readRecoveryAnswers('newStaff');
        const hash = await hashPassword(password);
        db.users.push({ id: uid(), name, username, role: 'receptionist', hash, allowance: 0, percent: 0, tiers: [], securityQuestions, createdAt: new Date().toISOString() });
        if (saveDatabase()) {
          drawStaffAccounts();
          $('staffName').value = ''; $('staffUsername').value = ''; $('staffPassword').value = '';
          for (let index = 0; index < 3; index += 1) { $(`newStaffQuestion${index}`).value = ''; $(`newStaffAnswer${index}`).value = ''; }
          alert('Manager / Receptionist account created. Give the initial password directly to the account owner.');
        }
      } catch (error) { alert(error.message); }
    };
  }

  function showStaffEditor(userId) {
    const user = db.users.find((candidate) => candidate.id === userId && candidate.role === 'receptionist');
    if (!user) return;
    const editor = $('staffEditor');
    editor.hidden = false;
    editor.innerHTML = `<h2>Edit Manager / Receptionist account</h2><div class="two">
      <label class="field">Full name<input id="editStaffName" value="${esc(user.name)}"></label>
      <label class="field">Username<input id="editStaffUsername" value="${esc(user.username)}"></label>
      ${buildRecoveryQuestionFields('editStaff', user.securityQuestions || [])}
    </div><p class="muted">Password is not visible or editable by Admin here. The account owner can change it after signing in.</p>
      <div class="actions"><button type="button" id="saveStaffDetails">Save details and recovery questions</button><button type="button" id="cancelStaffEdit" class="secondary">Cancel</button></div>`;
    $('cancelStaffEdit').onclick = () => { editor.hidden = true; editor.innerHTML = ''; };
    $('saveStaffDetails').onclick = async () => {
      try {
        const name = $('editStaffName').value.trim();
        const username = $('editStaffUsername').value.trim();
        if (!name || !username) return alert('Name and username are required.');
        if (db.users.some((candidate) => candidate.id !== user.id && candidate.username.toLowerCase() === username.toLowerCase())) return alert('That username is already used.');
        const securityQuestions = await readRecoveryAnswers('editStaff', user.securityQuestions || []);
        user.name = name;
        user.username = username;
        user.securityQuestions = securityQuestions;
        if (saveDatabase()) { editor.hidden = true; editor.innerHTML = ''; drawStaffAccounts(); alert('Account details and recovery questions updated. Password unchanged.'); }
      } catch (error) { alert(error.message); }
    };
  }

  function myAccountPage() {
    if (!isOps() || isAdmin()) return '';
    return `<div class="card"><h2>My account security</h2>
      <p class="muted">Change your own password and update the security questions used for password recovery.</p>
      <label class="field">Current password<input id="ownCurrentPassword" type="password" autocomplete="current-password"></label>
      <div class="two"><label class="field">New password (minimum 8 characters)<input id="ownNewPassword" type="password" autocomplete="new-password"></label>
      <label class="field">Confirm new password<input id="ownConfirmPassword" type="password" autocomplete="new-password"></label>
      ${buildRecoveryQuestionFields('ownRecovery', me.securityQuestions || [])}</div>
      <button type="button" id="saveOwnAccountSecurity">Save password and recovery settings</button><p id="ownAccountMessage" class="hint"></p>
    </div>`;
  }

  function handleForgotPassword() {
    const panel = $('forgotPanel');
    panel.hidden = !panel.hidden;
    $('forgotQuestions').hidden = true;
    $('forgotMessage').textContent = '';
    $('forgotUsername').value = $('username').value.trim();
    $('forgotNewPassword').value = '';
    $('forgotConfirmPassword').value = '';
  }

  async function loadForgotQuestions() {
    const username = $('forgotUsername').value.trim().toLowerCase();
    const user = db.users.find((candidate) => candidate.role === 'receptionist' && candidate.username.toLowerCase() === username);
    if (!user || user.securityQuestions?.length !== 3) {
      $('forgotQuestions').hidden = true;
      $('forgotMessage').textContent = 'This account does not have recovery questions configured. Please ask the Admin to register or update its recovery questions.';
      return;
    }
    $('forgotQuestions').hidden = false;
    $('forgotQuestions').dataset.userId = user.id;
    $('forgotQuestionLabels').innerHTML = user.securityQuestions.map((entry, index) => `<label class="field">${esc(entry.question)}<input id="forgotAnswer${index}" type="password" autocomplete="off"></label>`).join('');
    $('forgotMessage').textContent = 'Answer all three questions to verify this account.';
  }

  async function resetForgotPassword() {
    const user = db.users.find((candidate) => candidate.id === $('forgotQuestions').dataset.userId && candidate.role === 'receptionist');
    if (!user || user.securityQuestions?.length !== 3) return $('forgotMessage').textContent = 'Recovery session is invalid. Search for the account again.';
    for (let index = 0; index < 3; index += 1) {
      const verified = await verifyRecoveryAnswer(user.securityQuestions[index], $(`forgotAnswer${index}`).value);
      if (!verified) {
        $('forgotMessage').textContent = 'Verification failed. Check your answers and try again.';
        return;
      }
    }
    const password = $('forgotNewPassword').value;
    if (password.length < 8 || password !== $('forgotConfirmPassword').value) {
      $('forgotMessage').textContent = 'The new passwords must match and contain at least 8 characters.';
      return;
    }
    user.hash = await hashPassword(password);
    user.passwordChangedAt = new Date().toISOString();
    if (saveDatabase()) {
      $('forgotMessage').textContent = 'Password reset successful. You can now sign in using your new password.';
      $('forgotQuestions').hidden = true;
      $('username').value = user.username;
      $('password').value = '';
    }
  }

  function settingsPage() {
    if (!isOps()) return '';
    const locations = db.business.locations || [];
    const locationFeeFields = locations.map((location, index) => `
      <label class="field">Home-service charge · ${esc(location)} (₱)<input id="locationFee${index}" class="location-fee-input" data-location="${esc(location)}" type="number" min="0" step="0.01" value="${getLocationHomeFee(location)}"></label>
    `).join('');
    return `<div class="card"><h2>Home-service charges by location</h2>
      <p class="muted">Default starting charge is ₱50 per location. Update each amount to match the actual travel/service charge for that branch or area.</p>
      ${locationFeeFields || '<p class="muted">No locations configured.</p>'}
      <button type="button" id="saveLocationFees">Save location charges</button>
    </div>
    ${isAdmin() ? `<div class="card"><h2>Company settings</h2>
      <label class="field">Company name<input id="businessName" value="${esc(db.business.name || '')}"></label>
      <label class="field">Default home-service fee (₱)<input id="businessHomeFee" type="number" min="0" step="0.01" value="${Number(db.business.homeFee || 0)}"></label>
      <label class="field">Package discount setting (%)<input id="businessDiscount" type="number" min="0" max="100" step="0.01" value="${Number(db.business.packageDiscount || 0)}"></label>
      <p class="muted">The current service package prices are stored as explicit prices. Changing this percentage does not automatically reprice existing services or prior transactions.</p>
      <button type="button" id="saveSettings">Save company settings</button>
    </div>` : ''}`;
  }

  function getReportRange(mode, selectedDate) {
    if (mode === 'daily') return { from: selectedDate, to: selectedDate, label: selectedDate };
    if (mode === 'weekly') {
      const anchor = dateFromInput(selectedDate);
      const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - ((anchor.getDay() + 6) % 7));
      const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
      return { from: localDate(monday), to: localDate(sunday), label: `${localDate(monday)} to ${localDate(sunday)}` };
    }
    const [year, month] = selectedDate.split('-').map(Number);
    const first = new Date(year, month - 1, 1);
    const last = new Date(year, month, 0);
    return { from: localDate(first), to: localDate(last), label: `${year}-${String(month).padStart(2, '0')}` };
  }

  function aggregateReport(range) {
    const transactions = getVisibleTransactions().filter((transaction) => transaction.date >= range.from && transaction.date <= range.to);
    const totalSales = transactions.reduce((sum, transaction) => sum + Number(transaction.total || 0), 0);
    const paymentMap = new Map();
    const therapistMap = new Map();
    const serviceMap = new Map();
    let homeServiceCount = 0;
    let homeServiceFees = 0;
    transactions.forEach((transaction) => {
      const payment = transaction.payment || 'Unspecified';
      const paymentValue = paymentMap.get(payment) || { count: 0, total: 0 };
      paymentValue.count += 1;
      paymentValue.total += Number(transaction.total || 0);
      paymentMap.set(payment, paymentValue);
      const therapist = therapistName(transaction.therapist);
      const therapistValue = therapistMap.get(therapist) || { count: 0, total: 0 };
      therapistValue.count += 1;
      therapistValue.total += Number(transaction.total || 0);
      therapistMap.set(therapist, therapistValue);
      if (transaction.home) {
        homeServiceCount += 1;
        homeServiceFees += Number.isFinite(Number(transaction.homeFee)) ? Number(transaction.homeFee) : Number(db.business.homeFee || 0);
      }
      (transaction.lines || []).forEach((line) => {
        const key = line.name || 'Unnamed service';
        const serviceValue = serviceMap.get(key) || { quantity: 0, total: 0 };
        serviceValue.quantity += Number(line.qty || 1);
        serviceValue.total += Number(line.amount || 0);
        serviceMap.set(key, serviceValue);
      });
    });
    return {
      transactions, totalSales, count: transactions.length,
      average: transactions.length ? totalSales / transactions.length : 0,
      payments: [...paymentMap.entries()].sort((a, b) => b[1].total - a[1].total),
      therapists: [...therapistMap.entries()].sort((a, b) => b[1].total - a[1].total),
      services: [...serviceMap.entries()].sort((a, b) => b[1].total - a[1].total),
      homeServiceCount, homeServiceFees
    };
  }

  function reportsPage() {
    const today = localDate();
    return `
      <div class="card no-print"><h2>Sales summary</h2>
        <div class="toolbar">
          <label class="field">Report period<select id="reportMode"><option value="daily">Daily</option><option value="weekly">Weekly (Monday–Sunday)</option><option value="monthly">Monthly</option></select></label>
          <label class="field" id="reportDateLabel">Date<input id="reportDate" type="date" value="${today}"></label>
          <label class="field hidden" id="reportMonthLabel">Month<input id="reportMonth" type="month" value="${today.slice(0, 7)}"></label>
          <button type="button" id="generateReport">Generate summary</button>
        </div>
        <p class="muted">Reports include the transactions visible to your account. Therapists only see their own transactions. Use Print / Save PDF to create a printable report.</p>
      </div><div id="reportOutput" class="print-scope"></div>`;
  }

  function drawReport() {
    const mode = $('reportMode').value;
    const selected = mode === 'monthly' ? $('reportMonth').value : $('reportDate').value;
    if (!selected) return alert('Choose a date or month.');
    const range = getReportRange(mode, selected);
    const summary = aggregateReport(range);
    const reportDate = new Date().toLocaleString('en-PH');
    $('reportOutput').innerHTML = `
      <div class="report-heading"><h2>${esc(db.business.name || "O'Riental Ayo Wellness Spa")}</h2><p><b>${mode.toUpperCase()} SALES SUMMARY</b></p><p>${esc(range.label)}</p><p class="muted">Generated ${esc(reportDate)}</p></div>
      <div class="summary-grid report-metrics">
        <div><span class="muted">Total sales</span><b>${money(summary.totalSales)}</b></div>
        <div><span class="muted">Transactions</span><b>${summary.count}</b></div>
        <div><span class="muted">Average transaction</span><b>${money(summary.average)}</b></div>
        <div><span class="muted">Home-service visits</span><b>${summary.homeServiceCount}</b></div>
      </div>
      <div class="card report-card"><h3>Payment breakdown</h3><div class="tablewrap"><table><thead><tr><th>Payment method</th><th>Transactions</th><th>Sales</th></tr></thead><tbody>
        ${summary.payments.map(([name, value]) => `<tr><td>${esc(name)}</td><td>${value.count}</td><td>${money(value.total)}</td></tr>`).join('') || '<tr><td colspan="3">No transactions in this period.</td></tr>'}
      </tbody></table></div></div>
      <div class="card report-card"><h3>Service breakdown</h3><div class="tablewrap"><table><thead><tr><th>Service</th><th>Quantity</th><th>Service sales</th></tr></thead><tbody>
        ${summary.services.map(([name, value]) => `<tr><td>${esc(name)}</td><td>${value.quantity}</td><td>${money(value.total)}</td></tr>`).join('') || '<tr><td colspan="3">No service details.</td></tr>'}
      </tbody></table></div><p class="muted">Recorded home-service add-ons: ${summary.homeServiceCount} visit(s), ${money(summary.homeServiceFees)}. For older transactions without a saved home-service fee, this amount uses the current configured fee and may be an estimate.</p></div>
      <div class="card report-card"><h3>Therapist sales breakdown</h3><div class="tablewrap"><table><thead><tr><th>Therapist</th><th>Transactions</th><th>Sales attributed</th></tr></thead><tbody>
        ${summary.therapists.map(([name, value]) => `<tr><td>${esc(name)}</td><td>${value.count}</td><td>${money(value.total)}</td></tr>`).join('') || '<tr><td colspan="3">No therapist sales.</td></tr>'}
      </tbody></table></div></div>
      <div class="card report-card"><h3>Transaction register</h3><div class="tablewrap"><table><thead><tr><th>Date</th><th>Client</th><th>Therapist</th><th>Payment</th><th>Total</th></tr></thead><tbody>
        ${summary.transactions.map((transaction) => `<tr><td>${esc(transaction.date)}</td><td>${esc(transaction.client)}</td><td>${esc(therapistName(transaction.therapist))}</td><td>${esc(transaction.payment || '')}</td><td>${money(transaction.total)}</td></tr>`).join('') || '<tr><td colspan="5">No records.</td></tr>'}
      </tbody></table></div></div>
      <div class="report-actions no-print"><button type="button" id="printReport">Print / Save PDF</button><button type="button" id="exportReportCsv" class="secondary">Download CSV</button></div>`;
    $('printReport').onclick = () => printReport();
    $('exportReportCsv').onclick = () => exportReportCsv(range, summary);
  }

  function printReport() {
    document.body.classList.add('printing-report');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-report'), 800);
  }

  function csvCell(value) {
    const text = String(value ?? '');
    return `"${text.replace(/"/g, '""')}"`;
  }

  function exportReportCsv(range, summary) {
    const rows = [
      ['Date', 'Client', 'Therapist', 'Services', 'Payment', 'Total'],
      ...summary.transactions.map((transaction) => [
        transaction.date, transaction.client, therapistName(transaction.therapist),
        (transaction.lines || []).map((line) => `${line.name} x${line.qty || 1}`).join('; '),
        transaction.payment || '', transaction.total
      ])
    ];
    const csv = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    downloadBlob(csv, `ayo-${pagePeriodName(range)}-sales-report.csv`, 'text/csv;charset=utf-8');
  }

  function pagePeriodName(range) { return `${range.from}-to-${range.to}`; }

  function backupPage() {
    if (!isAdmin()) return '';
    const last = db.backupMeta?.lastBackupAt ? new Date(db.backupMeta.lastBackupAt).toLocaleString('en-PH') : 'No backup recorded in this browser';
    return `
      <div class="card"><h2>Full system backup</h2><p>Download all users, settings, services, transactions, attendance records, requests and audit entries as one JSON file.</p><button type="button" id="fullBackup">Download full backup</button><p class="muted">Last recorded export: ${esc(last)}</p></div>
      <div class="card"><h2>Period backup files</h2><p>Create a dated full-system snapshot labelled for the selected day, week, or month. The archive contains the entire database so it remains usable for recovery.</p>
        <div class="toolbar"><label class="field">Daily backup date<input id="dailyBackupDate" type="date" value="${localDate()}"></label><button type="button" id="dailyBackup">Create daily backup</button></div>
        <div class="toolbar"><label class="field">Date within week<input id="weeklyBackupDate" type="date" value="${localDate()}"></label><button type="button" id="weeklyBackup">Create weekly backup</button></div>
        <div class="toolbar"><label class="field">Month<input id="monthlyBackupDate" type="month" value="${localDate().slice(0, 7)}"></label><button type="button" id="monthlyBackup">Create monthly backup</button></div>
      </div>
      <div class="card"><h2>Restore from JSON backup</h2><p class="muted">Restore replaces the records currently stored in this browser. Export the current data first.</p>
        <label class="field">Select backup file<input id="restoreBackupFile" type="file" accept=".json,application/json"></label><button type="button" id="restoreBackup" class="secondary">Validate and restore backup</button><p id="restoreMessage" class="hint"></p>
      </div>
      <div class="notice">These downloads are manual. A static website cannot reliably write scheduled backup files to your device or send them to GitHub in the background. Download and store the files in a separate, access-controlled location.</div>`;
  }

  function backupRange(type, selected) {
    if (type === 'full') return { from: null, to: null, label: 'full' };
    if (type === 'daily') return { from: selected, to: selected, label: selected };
    if (type === 'weekly') return getReportRange('weekly', selected);
    return getReportRange('monthly', selected);
  }

  function createBackup(type, selected = '') {
    const range = backupRange(type, selected);
    const createdAt = new Date().toISOString();
    db.backupMeta = { lastBackupAt: createdAt, lastBackupType: type, period: range };
    // Export must still work when localStorage is full; the downloaded file is the recovery path.
    const metadataSaved = saveDatabase(false);
    const payload = {
      format: 'ayo-wellness-spa-backup',
      formatVersion: 1,
      createdAt,
      backupType: type,
      period: range,
      note: 'Complete database snapshot. Keep this file in a secure location.',
      data: clone(db)
    };
    const suffix = type === 'full' ? 'full' : type === 'daily' ? `daily-${range.from}` : type === 'weekly' ? `weekly-${range.from}-to-${range.to}` : `monthly-${range.label}`;
    downloadBlob(JSON.stringify(payload, null, 2), `ayo-backup-${suffix}.json`, 'application/json;charset=utf-8');
    alert(`${type.charAt(0).toUpperCase() + type.slice(1)} backup file created. ${metadataSaved ? '' : 'The browser could not save the backup timestamp, but the download was still generated. '}Save another copy outside this device.`);
  }

  function validBackupData(candidate) {
    return candidate && typeof candidate === 'object' && Array.isArray(candidate.users) && Array.isArray(candidate.services) && Array.isArray(candidate.transactions);
  }

  function restoreBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const candidate = parsed?.format === 'ayo-wellness-spa-backup' ? parsed.data : parsed;
        if (!validBackupData(candidate)) throw new Error('Required data lists are missing.');
        const checked = normalizeDatabase(candidate);
        if (!confirm('This will replace the current browser data with the selected backup. Have you downloaded a backup of the current data? Continue?')) return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
        alert('Backup restored. The application will reload.');
        location.reload();
      } catch (error) {
        $('restoreMessage').textContent = `Restore failed: ${error.message}`;
      }
    };
    reader.onerror = () => { $('restoreMessage').textContent = 'The selected file could not be read.'; };
    reader.readAsText(file);
  }

  function bindPage() {
    if (page === 'dashboard') $('dashAllTx')?.addEventListener('click', () => navigate('transactions'));
    if (page === 'new') {
      $('addLine').onclick = addServiceLine;
      $('home').onchange = calculateTransactionTotal;
      $('txLocation').onchange = () => {
        const fee = getLocationHomeFee($('txLocation').value);
        $('home').querySelector('option[value="1"]').textContent = `Yes (+${money(fee)})`;
        calculateTransactionTotal();
      };
      $('clientSearch').onchange = () => {
        const searched = $('clientSearch').value.trim();
        const match = db.transactions.filter((transaction) => String(transaction.client || '').toLowerCase() === searched.toLowerCase()).sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`))[0];
        if (match) {
          $('client').value = match.client || searched;
          $('clientType').value = 'Returning Client';
          $('phone').value = match.phone || '';
          $('clientLookupMessage').textContent = 'Existing client found. Name and saved contact details were filled in; please verify before saving.';
        } else if (searched) {
          $('client').value = searched;
          $('clientType').value = 'New Client';
          $('clientLookupMessage').textContent = 'No matching client record found. This will be saved as a new client.';
        }
      };
      $('saveTransaction').onclick = saveNewTransaction;
      addServiceLine();
    }
    if (page === 'transactions') drawTransactions();
    if (page === 'services') drawServices();
    if (page === 'therapists') drawTherapists();
    if (page === 'accounts') drawStaffAccounts();
    if (page === 'attendance') drawAttendance();
    if (page === 'requests') drawRequests();
    if (page === 'payroll' || page === 'payslip') drawPayroll();
    if (page === 'reports') {
      const toggleMode = () => {
        const monthly = $('reportMode').value === 'monthly';
        $('reportDateLabel').classList.toggle('hidden', monthly);
        $('reportMonthLabel').classList.toggle('hidden', !monthly);
      };
      $('reportMode').onchange = toggleMode;
      $('generateReport').onclick = drawReport;
      toggleMode();
      drawReport();
    }
    if (page === 'settings') {
      $('saveLocationFees').onclick = () => {
        const nextFees = { ...(db.business.locationFees || {}) };
        for (const input of document.querySelectorAll('.location-fee-input')) {
          const value = Number(input.value);
          if (!Number.isFinite(value) || value < 0) return alert('Every location fee must be a non-negative amount.');
          nextFees[input.dataset.location] = value;
        }
        db.business.locationFees = nextFees;
        if (saveDatabase()) alert('Location-specific home-service charges saved. New transactions will use the selected location fee.');
      };
      if (isAdmin()) $('saveSettings').onclick = () => {
        const name = $('businessName').value.trim();
        const fee = Number($('businessHomeFee').value);
        const discount = Number($('businessDiscount').value);
        if (!name || !Number.isFinite(fee) || fee < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100) return alert('Enter a company name, non-negative home-service fee, and discount from 0 to 100.');
        db.business.name = name;
        db.business.homeFee = fee;
        db.business.packageDiscount = discount;
        if (saveDatabase()) alert('Company settings saved.');
      };
    }
    if (page === 'account') {
      $('saveOwnAccountSecurity').onclick = async () => {
        try {
          if (await hashPassword($('ownCurrentPassword').value) !== me.hash) return alert('Current password is incorrect.');
          const password = $('ownNewPassword').value;
          if (password.length < 8 || password !== $('ownConfirmPassword').value) return alert('The new passwords must match and contain at least 8 characters.');
          const securityQuestions = await readRecoveryAnswers('ownRecovery', me.securityQuestions || []);
          me.hash = await hashPassword(password);
          me.securityQuestions = securityQuestions;
          me.passwordChangedAt = new Date().toISOString();
          if (saveDatabase()) $('ownAccountMessage').textContent = 'Password and recovery questions updated successfully.';
        } catch (error) { alert(error.message); }
      };
    }
    if (page === 'backup') {
      $('fullBackup').onclick = () => createBackup('full');
      $('dailyBackup').onclick = () => $('dailyBackupDate').value ? createBackup('daily', $('dailyBackupDate').value) : alert('Select a date.');
      $('weeklyBackup').onclick = () => $('weeklyBackupDate').value ? createBackup('weekly', $('weeklyBackupDate').value) : alert('Select a date.');
      $('monthlyBackup').onclick = () => $('monthlyBackupDate').value ? createBackup('monthly', $('monthlyBackupDate').value) : alert('Select a month.');
      $('restoreBackup').onclick = () => restoreBackup($('restoreBackupFile').files[0]);
    }
    if (page === 'password') {
      $('submitPasswordChange').onclick = async () => {
        if (await hashPassword($('currentPassword').value) !== me.hash) return alert('Current password is incorrect.');
        const password = $('newPassword').value;
        if (password.length < 8 || password !== $('confirmPassword').value) return alert('The new passwords must match and contain at least 8 characters.');
        db.requests.push({ id: uid(), user: me.id, type: 'Password change', details: 'Password change request', newHash: await hashPassword(password), status: 'Pending', createdAt: new Date().toISOString() });
        if (saveDatabase()) $('passwordMessage').textContent = 'Password change request submitted for Admin review.';
      };
    }
  }

  function bindGlobal() {
    $('signIn').onclick = () => login().catch((error) => { $('message').textContent = error.message; });
    $('forgotToggle').onclick = handleForgotPassword;
    $('findForgotAccount').onclick = () => loadForgotQuestions().catch((error) => { $('forgotMessage').textContent = error.message; });
    $('resetForgotPassword').onclick = () => resetForgotPassword().catch((error) => { $('forgotMessage').textContent = error.message; });
    $('password').onkeydown = (event) => { if (event.key === 'Enter') login().catch((error) => { $('message').textContent = error.message; }); };
    $('logout').onclick = () => {
      stopCamera();
      me = null;
      $('app').hidden = true;
      $('login').hidden = false;
      $('password').value = '';
      $('message').textContent = '';
    };
    $('backupTop').onclick = () => createBackup('full');
  }

  async function boot() {
    bindGlobal();
    await initialize();
    if (bootError) return;
    $('recovery').hidden = true;
  }

  boot().catch((error) => {
    console.error(error);
    bootError = error.message;
    showRecovery();
  });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch((error) => console.warn('Offline cache unavailable:', error)));
  }
})();
