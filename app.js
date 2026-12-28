const state = {
  tab: 'dashboard',
  subTab: { sales: 'list', production: 'stock', workers: 'list', accounts: 'accounts_list' },
  reportRange: { from: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) },
  pinBuffer: '',
  authenticated: false,
  cache: {}
};

const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');
const fmtRs = (n) => 'Rs ' + Math.round(Number(n || 0)).toLocaleString('en-US');
const todayStr = () => new Date().toISOString().slice(0, 10);

let activeRequests = 0;

function setLoader(on) {
  activeRequests = Math.max(0, activeRequests + (on ? 1 : -1));
  const bar = document.getElementById('top-loader');
  if (bar) bar.classList.toggle('active', activeRequests > 0);
}

function printThermal() {
  document.body.classList.add('print-thermal');
  const cleanup = () => {
    document.body.classList.remove('print-thermal');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}

function renderSkeleton() {
  return `
    <div class="skeleton-wrap">
      <div class="skeleton-grid">
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
      </div>
      <div class="skeleton-row"></div>
      <div class="skeleton-row"></div>
      <div class="skeleton-row"></div>
    </div>
  `;
}

function renderSpinner(text = 'لوڈ ہو رہا ہے...') {
  return `<div class="spinner-wrap"><div class="spinner"></div><div>${text}</div></div>`;
}

async function api(action, data = null, params = '') {
  const opts = data
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
    : { method: 'GET' };
  const url = `api.php?action=${encodeURIComponent(action)}${params ? '&' + params : ''}`;
  setLoader(true);
  try {
    const res = await fetch(url, opts);
    const json = await res.json();
    if (res.status === 401 && json.auth_required) {
      showPinScreen();
      throw new Error(json.error || 'پن کوڈ درج کریں');
    }
    if (!json.ok) {
      throw new Error(json.error || 'خرابی پیش آ گئی');
    }
    return json;
  } finally {
    setLoader(false);
  }
}

function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = 'toast'; }, 3200);
}

function syncUrl(paramsObj, push = false) {
  const url = new URL(window.location.href);
  url.search = '';
  Object.entries(paramsObj).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, v);
    }
  });
  if (push) {
    history.pushState(null, '', url.toString());
  } else {
    history.replaceState(null, '', url.toString());
  }
}

function setActiveNav(tab) {
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
}

function switchTab(tab, push = true) {
  state.tab = tab;
  setActiveNav(tab);
  const sub = state.subTab[tab] || '';
  syncUrl(sub ? { tab, sub } : { tab }, push);
  loadCurrentTab();
}

function switchSubTab(section, sub) {
  state.subTab[section] = sub;
  syncUrl({ tab: section, sub }, false);
  renderCurrentTab();
}

async function loadCurrentTab() {
  const content = document.getElementById('app-content');
  content.innerHTML = renderSkeleton();
  try {
    if (state.tab === 'dashboard') {
      state.cache.dashboard = await api('dashboard');
      const s = state.cache.dashboard.settings;
      if (s) {
        document.getElementById('hdr-kiln-name').textContent = s.kiln_name;
        document.getElementById('hdr-owner-name').innerHTML = `${s.owner_name}${s.phone ? ' • <span class="num" dir="ltr">' + s.phone + '</span>' : ''}`;
      }
    } else if (state.tab === 'sales') {
      state.cache.sales = await api('sales');
    } else if (state.tab === 'production') {
      state.cache.production = await api('production');
    } else if (state.tab === 'workers') {
      state.cache.workers = await api('workers');
    } else if (state.tab === 'accounts') {
      const [acc, exp, roz, dash, rep] = await Promise.all([
        api('accounts'),
        api('expenses'),
        api('roznamcha'),
        api('dashboard'),
        api('reports', null, `from=${state.reportRange.from}&to=${state.reportRange.to}`)
      ]);
      state.cache.accounts = acc;
      state.cache.expenses = exp;
      state.cache.roznamcha = roz;
      state.cache.dashboard = dash;
      state.cache.reports = rep;
    }
    renderCurrentTab();
  } catch (err) {
    content.innerHTML = `<div class="empty-state">${err.message}</div>`;
    showToast(err.message, 'error');
  }
}

function renderCurrentTab() {
  const el = document.getElementById('app-content');
  let html = '';
  if (state.tab === 'dashboard') html = renderDashboard();
  else if (state.tab === 'sales') html = renderSales();
  else if (state.tab === 'production') html = renderProduction();
  else if (state.tab === 'workers') html = renderWorkers();
  else if (state.tab === 'accounts') html = renderAccounts();
  el.innerHTML = `<div class="fade-in">${html}</div>`;
}

function renderDashboard() {
  const d = state.cache.dashboard;
  if (!d) return '';
  const sum = d.summary;

  return `
    <div class="quick-grid">
      <button class="quick-btn q-sell" onclick="openModal('sale')">
        <span class="q-ico">🧱</span><span>اینٹ بیچیں</span>
      </button>
      <button class="quick-btn q-expense" onclick="openModal('expense')">
        <span class="q-ico">💸</span><span>خرچہ لکھیں</span>
      </button>
      <button class="quick-btn q-payment" onclick="openModal('payment')">
        <span class="q-ico">💰</span><span>پیسہ آیا</span>
      </button>
      <button class="quick-btn q-prod" onclick="openModal('production')">
        <span class="q-ico">🔥</span><span>پیداوار / نکاسی</span>
      </button>
      <button class="quick-btn" style="background:linear-gradient(135deg,#D97706,#B45309)" onclick="openModal('return')">
        <span class="q-ico">↩️</span><span>مال واپسی</span>
      </button>
      <button class="quick-btn" style="background:linear-gradient(135deg,#374151,#1F2937)" onclick="openDailyReport()">
        <span class="q-ico">📅</span><span>دن کے آخر کی رپورٹ</span>
      </button>
    </div>

    <div class="grid-2">
      <div class="card stat-card green">
        <span class="stat-label">موجودہ کیش (گلہ)</span>
        <span class="stat-value num">${fmtRs(sum.cash_in_hand)}</span>
      </div>
      <div class="card stat-card blue">
        <span class="stat-label">آج کی فروخت</span>
        <span class="stat-value num">${fmtRs(sum.today_sales_total)}</span>
      </div>
      <div class="card stat-card red">
        <span class="stat-label">آج کا خرچہ</span>
        <span class="stat-value num">${fmtRs(sum.today_expenses)}</span>
      </div>
      <div class="card stat-card amber">
        <span class="stat-label">گاہکوں سے لینا (ادھار)</span>
        <span class="stat-value num">${fmtRs(sum.total_receivable)}</span>
      </div>
    </div>

    <div class="section-title">
      <span>اینٹوں کا موجودہ اسٹاک</span>
      <button class="btn btn-sm btn-outline" onclick="switchTab('production')">تفصیل دیکھیں</button>
    </div>
    <div class="stock-grid">
      ${d.stock.map(s => `
        <div class="stock-card">
          <div class="stock-name">${s.grade_label}</div>
          <div class="stock-qty num">${fmtNum(s.quantity)}</div>
          <div class="stock-rate">${s.default_rate_per_1000 > 0 ? 'ریٹ: <span class="num">' + fmtRs(s.default_rate_per_1000) + '</span>' : 'تیاری جاری'}</div>
        </div>
      `).join('')}
    </div>

    <div class="section-title">
      <span>مزدور و ماہانہ خلاصہ</span>
    </div>
    <div class="grid-3">
      <div class="card stat-card amber">
        <span class="stat-label">مزدوروں کی پیشگی</span>
        <span class="stat-value num">${fmtRs(sum.total_peshgi)}</span>
      </div>
      <div class="card stat-card red">
        <span class="stat-label">مزدوروں کو دینا باقی</span>
        <span class="stat-value num">${fmtRs(sum.total_worker_payable)}</span>
      </div>
      <div class="card stat-card ${sum.monthly_profit >= 0 ? 'green' : 'red'}">
        <span class="stat-label">اس ماہ کا اندازاً منافع</span>
        <span class="stat-value num">${fmtRs(sum.monthly_profit)}</span>
      </div>
    </div>

    <div class="section-title"><span>حالیہ سرگرمی</span></div>
    <div class="list-stack">
      ${d.recent_activity.length ? d.recent_activity.map(r => `
        <div class="list-item">
          <div class="list-main">
            <div class="list-title">${r.title}</div>
            <div class="list-sub num">${r.dt}</div>
          </div>
          ${Number(r.amount) > 0 ? `<div class="list-right num" style="color:${r.kind === 'sale' ? 'var(--green)' : 'var(--red)'}">${fmtRs(r.amount)}</div>` : ''}
        </div>
      `).join('') : '<div class="empty-state">ابھی کوئی اندراج نہیں</div>'}
    </div>
  `;
}

function renderSales() {
  const d = state.cache.sales;
  if (!d) return '';
  const sub = state.subTab.sales;

  return `
    <div class="section-title">
      <span>فروخت اور گاہک کھاتہ</span>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm btn-amber" onclick="openModal('return')">↩️ واپسی</button>
        <button class="btn btn-sm btn-green" onclick="openModal('sale')">+ نئی فروخت</button>
      </div>
    </div>
    <div class="sub-tabs">
      <button class="sub-tab ${sub === 'list' ? 'active' : ''}" onclick="switchSubTab('sales','list')">فروخت لسٹ</button>
      <button class="sub-tab ${sub === 'customers' ? 'active' : ''}" onclick="switchSubTab('sales','customers')">گاہک کھاتہ (ادھار)</button>
      <button class="sub-tab ${sub === 'returns' ? 'active' : ''}" onclick="switchSubTab('sales','returns')">↩️ مال واپسی</button>
    </div>
    ${sub === 'list' ? `
      <div class="list-stack">
        ${d.sales.length ? d.sales.map(s => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
              <div class="list-main">
                <div class="list-title">${s.customer_name} ${s.gate_pass_no ? `<span class="badge badge-blue num">${s.gate_pass_no}</span>` : ''}</div>
                <div class="list-sub">
                  ${s.grade_label} • <span class="num">${fmtNum(s.quantity)}</span> اینٹیں • <span class="num">${s.sale_date}</span>
                  ${s.vehicle_no ? ` • گاڑی: <span class="num">${s.vehicle_no}</span>` : ''}
                </div>
              </div>
              <div class="list-right">
                <div class="num">${fmtRs(s.total_amount)}</div>
                ${Number(s.due_amount) > 0
                  ? `<span class="badge badge-red">باقی: <span class="num">${fmtRs(s.due_amount)}</span></span>`
                  : `<span class="badge badge-green">نقد مکمل</span>`}
              </div>
            </div>
            <div class="action-row">
              <button class="btn btn-sm btn-primary" onclick="openInvoice(${s.id})">📄 انوائس</button>
              <button class="btn btn-sm btn-outline" onclick="openReceipt('sale', ${s.id}, 'gatepass')">🚛 گیٹ پاس</button>
              <button class="btn btn-sm btn-outline" onclick="openModal('return', ${s.id})">↩️ واپسی</button>
              <button class="btn btn-sm btn-outline" onclick="openModal('edit_sale', ${s.id})">✏️ ترمیم</button>
              <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_sale', ${s.id}, 'کیا آپ واقعی یہ فروخت حذف کرنا چاہتے ہیں؟')">🗑️</button>
              ${s.customer_id ? `<button class="btn btn-sm btn-outline" onclick="openKhata('customer', ${s.customer_id})">📒 کھاتہ</button>` : ''}
            </div>
          </div>
        `).join('') : '<div class="empty-state">کوئی فروخت درج نہیں</div>'}
      </div>
    ` : sub === 'returns' ? `
      <div class="list-stack">
        ${(d.returns && d.returns.length) ? d.returns.map(ret => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
              <div class="list-main">
                <div class="list-title">↩️ ${ret.customer_name}</div>
                <div class="list-sub">${ret.grade_label} • <span class="num">${fmtNum(ret.quantity)}</span> اینٹیں • <span class="num">${ret.return_date}</span> ${ret.note ? '• ' + ret.note : ''}</div>
              </div>
              <div class="list-right">
                <div class="num" style="color:var(--amber)">${fmtRs(ret.total_amount)}</div>
                ${Number(ret.cash_refund) > 0 ? `<span class="badge badge-red">کیش واپس: <span class="num">${fmtRs(ret.cash_refund)}</span></span>` : '<span class="badge badge-green">کھاتہ ایڈجسٹ</span>'}
              </div>
            </div>
            <div class="action-row">
              <button class="btn btn-sm btn-outline" onclick="openReceipt('return', ${ret.id}, 'receipt')">🧾 واپسی رسید</button>
              <button class="btn btn-sm btn-outline" onclick="openModal('edit_return', ${ret.id})">✏️ ترمیم</button>
              <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_return', ${ret.id}, 'کیا آپ یہ واپسی حذف کرنا چاہتے ہیں؟')">🗑️ حذف</button>
            </div>
          </div>
        `).join('') : '<div class="empty-state">ابھی کوئی مال واپسی درج نہیں</div>'}
      </div>
    ` : `
      <div style="margin-bottom:10px">
        <button class="btn btn-outline btn-block" onclick="openModal('customer')">+ نیا گاہک شامل کریں</button>
      </div>
      <div class="list-stack">
        ${d.customers.length ? d.customers.map(c => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
              <div class="list-main">
                <div class="list-title">${c.name}</div>
                <div class="list-sub">${c.phone ? '<span class="num" dir="ltr">' + c.phone + '</span>' : ''} ${c.address ? '• ' + c.address : ''}</div>
              </div>
              <div class="list-right">
                <div class="num" style="color:${Number(c.balance) > 0 ? 'var(--red)' : 'var(--green)'}">${fmtRs(c.balance)}</div>
                ${Number(c.balance) > 0 ? '<span class="badge badge-red">بقایا لینا ہے</span>' : '<span class="badge badge-green">کھاتہ صاف</span>'}
              </div>
            </div>
            <div class="action-row">
              <button class="btn btn-sm btn-primary" onclick="openKhata('customer', ${c.id})">📒 پورا کھاتہ دیکھیں</button>
              ${Number(c.balance) > 0 ? `<button class="btn btn-sm btn-blue" onclick="openModal('payment', ${c.id})">💰 رقم وصولی</button>` : ''}
              <button class="btn btn-sm btn-outline" onclick="openModal('adjust', {type:'customer', id:${c.id}})">⚖️ ایڈجسٹ</button>
              <button class="btn btn-sm btn-outline" onclick="openModal('edit_customer', ${c.id})">✏️ ترمیم</button>
              <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_customer', ${c.id}, 'کیا آپ اس گاہک کو حذف کرنا چاہتے ہیں؟')">🗑️</button>
            </div>
          </div>
        `).join('') : '<div class="empty-state">کوئی گاہک موجود نہیں</div>'}
      </div>
    `}
  `;
}

function renderProduction() {
  const d = state.cache.production;
  if (!d) return '';
  const sub = state.subTab.production;

  return `
    <div class="section-title">
      <span>اسٹاک اور پیداوار</span>
      <button class="btn btn-sm btn-primary" onclick="openModal('production')">+ نیا اندراج</button>
    </div>
    <div class="sub-tabs">
      <button class="sub-tab ${sub === 'stock' ? 'active' : ''}" onclick="switchSubTab('production','stock')">موجودہ اسٹاک و ریٹ</button>
      <button class="sub-tab ${sub === 'logs' ? 'active' : ''}" onclick="switchSubTab('production','logs')">پیداوار ریکارڈ</button>
    </div>
    ${sub === 'stock' ? `
      <div class="list-stack">
        ${d.stock.map(s => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${s.grade_label}</div>
              <div class="list-sub">
                موجود تعداد: <span class="num" style="color:var(--primary)">${fmtNum(s.quantity)}</span>
              </div>
            </div>
            <div class="list-right">
              ${Number(s.default_rate_per_1000) > 0 ? `<div class="num" style="font-size:14px">${fmtRs(s.default_rate_per_1000)} / ہزار</div>` : (s.grade_key === 'kachi' ? '<span class="badge badge-amber">کچا مال</span>' : '<div class="num" style="font-size:14px">Rs 0 / ہزار</div>')}
              <button class="btn btn-sm btn-outline" style="margin-top:4px" onclick="openModal('rate', '${s.grade_key}')">اسٹاک / ریٹ</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : `
      <div class="list-stack">
        ${d.logs.length ? d.logs.map(l => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${l.type === 'pather' ? '🧱 کچی اینٹ تیاری' : '🔥 نکاسی (' + l.grade_label + ')'}</div>
              <div class="list-sub">${l.worker_name ? l.worker_name + ' • ' : ''}<span class="num">${l.entry_date}</span> ${l.note ? '• ' + l.note : ''}</div>
            </div>
            <div class="list-right">
              <div class="num" style="color:var(--primary)">+${fmtNum(l.quantity)}</div>
              <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px">
                <button class="btn btn-sm btn-outline" onclick="openModal('edit_production', ${l.id})">✏️</button>
                <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_production', ${l.id}, 'کیا آپ یہ پیداوار ریکارڈ حذف کرنا چاہتے ہیں؟')">🗑️</button>
              </div>
            </div>
          </div>
        `).join('') : '<div class="empty-state">کوئی ریکارڈ نہیں</div>'}
      </div>
    `}
  `;
}

function renderWorkers() {
  const d = state.cache.workers;
  if (!d) return '';
  const sub = state.subTab.workers;

  return `
    <div class="section-title">
      <span>مزدور اور تنخواہ</span>
      <button class="btn btn-sm btn-primary" onclick="openModal('worker')">+ نیا مزدور</button>
    </div>
    <div class="sub-tabs">
      <button class="sub-tab ${sub === 'list' ? 'active' : ''}" onclick="switchSubTab('workers','list')">مزدور کھاتہ</button>
      <button class="sub-tab ${sub === 'tx' ? 'active' : ''}" onclick="switchSubTab('workers','tx')">حالیہ لین دین</button>
    </div>
    ${sub === 'list' ? `
      <div class="list-stack">
        ${d.workers.length ? d.workers.map(w => {
          const net = Number(w.earned_balance) - Number(w.peshgi_balance);
          return `
            <div class="card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div>
                  <div class="list-title">${w.name} <span class="badge badge-blue">${w.role}</span></div>
                  <div class="list-sub">
                    ${w.pay_type === 'monthly' ? 'ماہانہ تنخواہ: ' : 'ریٹ فی ہزار: '}
                    <span class="num">${fmtRs(w.rate)}</span>
                  </div>
                </div>
                <div style="text-align:left">
                  <div style="font-size:12px;color:var(--muted)">کل حساب</div>
                  <div class="num" style="color:${net >= 0 ? 'var(--green)' : 'var(--red)'}">
                    ${net >= 0 ? 'دینا: ' + fmtRs(net) : 'پیشگی باقی: ' + fmtRs(Math.abs(net))}
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:12px;margin-top:8px;font-size:12px;color:var(--muted)">
                <span>کمائی: <b class="num">${fmtRs(w.earned_balance)}</b></span>
                <span>پیشگی: <b class="num" style="color:var(--amber)">${fmtRs(w.peshgi_balance)}</b></span>
              </div>
              <div class="worker-actions">
                <button class="btn btn-sm btn-primary" onclick="openKhata('worker', ${w.id})">📒 کھاتہ</button>
                <button class="btn btn-sm btn-amber" onclick="openModal('worker_tx', {id:${w.id}, type:'peshgi'})">پیشگی دیں</button>
                <button class="btn btn-sm btn-outline" onclick="openModal('worker_tx', {id:${w.id}, type:'work'})">کام / تنخواہ</button>
                <button class="btn btn-sm btn-green" onclick="openModal('worker_tx', {id:${w.id}, type:'salary_paid'})">ادائیگی</button>
                <button class="btn btn-sm btn-outline" onclick="openModal('adjust', {type:'worker', id:${w.id}})">⚖️ ایڈجسٹ</button>
                <button class="btn btn-sm btn-outline" onclick="openModal('edit_worker', ${w.id})">✏️</button>
                <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_worker', ${w.id}, 'کیا آپ اس مزدور کو حذف کرنا چاہتے ہیں؟')">🗑️</button>
              </div>
            </div>
          `;
        }).join('') : '<div class="empty-state">کوئی مزدور درج نہیں</div>'}
      </div>
    ` : `
      <div class="list-stack">
        ${d.transactions.length ? d.transactions.map(t => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${t.worker_name} (${t.tx_type === 'peshgi' ? 'پیشگی' : t.tx_type === 'salary_paid' ? 'تنخواہ ادا' : 'کام'})</div>
              <div class="list-sub">${t.note} • <span class="num">${t.tx_date}</span></div>
            </div>
            <div class="list-right">
              <div class="num" style="color:${t.tx_type === 'work' ? 'var(--green)' : 'var(--red)'}">${fmtRs(t.amount)}</div>
              <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px">
                ${t.tx_type !== 'work' ? `<button class="btn btn-sm btn-outline" onclick="openReceipt('worker_tx', ${t.id}, 'receipt')">🧾</button>` : ''}
                <button class="btn btn-sm btn-outline" onclick="openModal('edit_worker_tx', ${t.id})">✏️</button>
                <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_worker_tx', ${t.id}, 'کیا آپ یہ اندراج حذف کرنا چاہتے ہیں؟')">🗑️</button>
              </div>
            </div>
          </div>
        `).join('') : '<div class="empty-state">کوئی ریکارڈ نہیں</div>'}
      </div>
    `}
  `;
}

function renderAccounts() {
  const acc = state.cache.accounts;
  const exp = state.cache.expenses;
  const roz = state.cache.roznamcha;
  const rep = state.cache.reports;
  if (!acc || !exp || !roz || !rep) return '';
  const sub = state.subTab.accounts;
  const totalAccBal = acc.accounts.reduce((s, a) => s + Number(a.balance || 0), 0);

  return `
    <div class="section-title">
      <span>اکاؤنٹس، اخراجات اور رپورٹس</span>
      <button class="btn btn-sm btn-red" onclick="openModal('expense')">+ نیا خرچہ</button>
    </div>
    <div class="sub-tabs">
      <button class="sub-tab ${sub === 'accounts_list' ? 'active' : ''}" onclick="switchSubTab('accounts','accounts_list')">🏦 اکاؤنٹس</button>
      <button class="sub-tab ${sub === 'reports' ? 'active' : ''}" onclick="switchSubTab('accounts','reports')">📊 رپورٹس</button>
      <button class="sub-tab ${sub === 'expenses' ? 'active' : ''}" onclick="switchSubTab('accounts','expenses')">💸 اخراجات</button>
      <button class="sub-tab ${sub === 'roznamcha' ? 'active' : ''}" onclick="switchSubTab('accounts','roznamcha')">📒 روزنامچہ</button>
    </div>
    ${sub === 'accounts_list' ? `
      <div class="card stat-card green" style="margin-bottom:12px">
        <span class="stat-label">تمام اکاؤنٹس کا کل بیلنس</span>
        <span class="stat-value num">${fmtRs(totalAccBal)}</span>
      </div>
      <div class="action-row" style="margin-bottom:12px">
        <button class="btn btn-sm btn-primary" onclick="openModal('account')">+ نیا اکاؤنٹ</button>
        <button class="btn btn-sm btn-green" onclick="openModal('account_tx')">💰 رقم جمع / نکلوائی</button>
        <button class="btn btn-sm btn-blue" onclick="openModal('account_transfer')">🔄 کیش ↔ بینک ٹرانسفر</button>
      </div>
      <div class="list-stack" style="margin-bottom:14px">
        ${acc.accounts.map(a => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${a.type === 'cash' ? '💵' : a.type === 'bank' ? '🏦' : '📱'} ${a.name}</div>
              <div class="list-sub">${a.type === 'cash' ? 'نقد کیش' : a.type === 'bank' ? 'بینک اکاؤنٹ' : 'موبائل والیٹ'}</div>
            </div>
            <div class="list-right">
              <div class="num" style="font-size:17px;color:${Number(a.balance) >= 0 ? 'var(--green)' : 'var(--red)'}">${fmtRs(a.balance)}</div>
              <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px">
                <button class="btn btn-sm btn-primary" onclick="openKhata('account', ${a.id})">📒 کھاتہ</button>
                <button class="btn btn-sm btn-outline" onclick="openModal('adjust', {type:'account', id:${a.id}})">⚖️ ایڈجسٹ</button>
                <button class="btn btn-sm btn-outline" onclick="openModal('edit_account', ${a.id})">✏️</button>
                <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_account', ${a.id}, 'کیا آپ یہ اکاؤنٹ حذف کرنا چاہتے ہیں؟')">🗑️</button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
      <div class="section-title"><span>اکاؤنٹ لین دین</span></div>
      <div class="list-stack">
        ${acc.transactions.length ? acc.transactions.map(t => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${t.account_name} • ${t.note}</div>
              <div class="list-sub num">${t.tx_date}</div>
            </div>
            <div class="list-right">
              <div class="num" style="color:${t.tx_type === 'in' ? 'var(--green)' : 'var(--red)'}">${t.tx_type === 'in' ? '+' : '-'}${fmtRs(t.amount)}</div>
              <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px">
                <button class="btn btn-sm btn-outline" onclick="openModal('edit_account_tx', ${t.id})">✏️</button>
                <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_account_tx', ${t.id}, 'کیا آپ یہ اکاؤنٹ اندراج حذف کرنا چاہتے ہیں؟')">🗑️</button>
              </div>
            </div>
          </div>
        `).join('') : '<div class="empty-state">ابھی کوئی اکاؤنٹ ٹرانزیکشن نہیں</div>'}
      </div>
    ` : sub === 'reports' ? renderReportsView(rep) : sub === 'expenses' ? `
      <div class="list-stack">
        ${exp.expenses.length ? exp.expenses.map(e => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${e.title} <span class="badge badge-amber">${e.category}</span></div>
              <div class="list-sub"><span class="num">${e.expense_date}</span> ${e.note ? '• ' + e.note : ''}</div>
            </div>
            <div class="list-right">
              <div class="num" style="color:var(--red)">-${fmtRs(e.amount)}</div>
              <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px">
                <button class="btn btn-sm btn-outline" onclick="openModal('edit_expense', ${e.id})">✏️</button>
                <button class="btn btn-sm btn-outline" style="color:var(--red)" onclick="deleteEntry('delete_expense', ${e.id}, 'کیا آپ یہ خرچہ حذف کرنا چاہتے ہیں؟')">🗑️</button>
              </div>
            </div>
          </div>
        `).join('') : '<div class="empty-state">کوئی خرچہ درج نہیں</div>'}
      </div>
    ` : `
      <div class="list-stack">
        ${roz.entries.length ? roz.entries.map(r => `
          <div class="list-item">
            <div class="list-main">
              <div class="list-title">${r.title}</div>
              <div class="list-sub num">${r.dt}</div>
            </div>
            <div class="list-right num" style="color:${r.flow === 'in' ? 'var(--green)' : 'var(--red)'}">
              ${r.flow === 'in' ? '+' : '-'}${fmtRs(r.amount)}
            </div>
          </div>
        `).join('') : '<div class="empty-state">کوئی اندراج نہیں</div>'}
      </div>
    `}
  `;
}

function renderReportsView(rep) {
  const stockTotalVal = rep.stock.reduce((s, x) => s + Number(x.est_value || 0), 0);
  const totalRec = rep.receivables.reduce((s, x) => s + Number(x.balance || 0), 0);

  return `
    <div class="card no-print" style="margin-bottom:12px">
      <div class="grid-2" style="grid-template-columns:1fr 1fr;margin-bottom:8px">
        <div>
          <label class="form-label">شروع تاریخ</label>
          <input type="date" class="form-control" id="rep-from" value="${rep.from}">
        </div>
        <div>
          <label class="form-label">اختتامی تاریخ</label>
          <input type="date" class="form-control" id="rep-to" value="${rep.to}">
        </div>
      </div>
      <div class="action-row">
        <button class="btn btn-sm btn-primary" onclick="loadReportRange()">رپورٹ دیکھیں</button>
        <button class="btn btn-sm btn-outline" onclick="setQuickReport('today')">آج</button>
        <button class="btn btn-sm btn-outline" onclick="setQuickReport('month')">اس ماہ</button>
        <button class="btn btn-sm btn-amber" onclick="openDailyReport()">📅 دن کے آخر کی مکمل رپورٹ</button>
        <button class="btn btn-sm btn-green" onclick="window.print()">🖨️ پرنٹ / PDF</button>
        <button class="btn btn-sm btn-outline" onclick="printThermal()">🧾 تھرمل (80mm)</button>
      </div>
    </div>

    <div class="print-report-area">
      <div class="receipt-header" style="margin-bottom:12px">
        <div style="font-size:18px;font-weight:700">${rep.settings.kiln_name}</div>
        <div style="font-size:13px;color:var(--muted)">مکمل کاروباری رپورٹ (<span class="num">${rep.from}</span> تا <span class="num">${rep.to}</span>)</div>
      </div>

      <div class="grid-2" style="margin-bottom:12px">
        <div class="card stat-card green"><span class="stat-label">کل فروخت (${fmtNum(rep.sales.qty)} اینٹیں)</span><span class="stat-value num">${fmtRs(rep.sales.total)}</span></div>
        <div class="card stat-card blue"><span class="stat-label">نقد وصولی (فروخت سے)</span><span class="stat-value num">${fmtRs(rep.sales.paid)}</span></div>
        <div class="card stat-card red"><span class="stat-label">کل اخراجات</span><span class="stat-value num">${fmtRs(rep.expenses_total)}</span></div>
        <div class="card stat-card ${rep.net_profit >= 0 ? 'green' : 'red'}"><span class="stat-label">خالص منافع / نقصان</span><span class="stat-value num">${fmtRs(rep.net_profit)}</span></div>
      </div>

      <div class="card" style="margin-bottom:12px">
        <div style="font-weight:700;margin-bottom:6px">🧱 اینٹوں کی قسم کے حساب سے فروخت</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>قسم</th><th>تعداد</th><th>کل رقم</th></tr></thead>
            <tbody>
              ${rep.sales_by_grade.length ? rep.sales_by_grade.map(g => `<tr><td>${g.grade_label}</td><td class="num">${fmtNum(g.qty)}</td><td class="num">${fmtRs(g.total)}</td></tr>`).join('') : '<tr><td colspan="3">کوئی فروخت نہیں</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" style="margin-bottom:12px">
        <div style="font-weight:700;margin-bottom:6px">💸 اخراجات کی تفصیل</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>مد / قسم</th><th>کل رقم</th></tr></thead>
            <tbody>
              ${rep.expenses_by_category.length ? rep.expenses_by_category.map(c => `<tr><td>${c.category}</td><td class="num">${fmtRs(c.total)}</td></tr>`).join('') : '<tr><td colspan="2">کوئی خرچہ نہیں</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" style="margin-bottom:12px">
        <div style="font-weight:700;margin-bottom:6px">💰 ادھار لینا باقی (کل: <span class="num" style="color:var(--red)">${fmtRs(totalRec)}</span>)</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>گاہک</th><th>فون</th><th>بقایا ادھار</th></tr></thead>
            <tbody>
              ${rep.receivables.length ? rep.receivables.map(c => `<tr><td>${c.name}</td><td class="num">${c.phone || '-'}</td><td class="num" style="color:var(--red)">${fmtRs(c.balance)}</td></tr>`).join('') : '<tr><td colspan="3">کوئی ادھار باقی نہیں</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div style="font-weight:700;margin-bottom:6px">📦 موجودہ اسٹاک کی مالیت (اندازاً: <span class="num" style="color:var(--primary)">${fmtRs(stockTotalVal)}</span>)</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>قسم</th><th>تعداد</th><th>ریٹ</th><th>اندازاً مالیت</th></tr></thead>
            <tbody>
              ${rep.stock.map(s => `<tr><td>${s.grade_label}</td><td class="num">${fmtNum(s.quantity)}</td><td class="num">${fmtRs(s.default_rate_per_1000)}</td><td class="num">${fmtRs(s.est_value)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

async function loadReportRange() {
  const fromEl = document.getElementById('rep-from');
  const toEl = document.getElementById('rep-to');
  if (fromEl && toEl) {
    state.reportRange.from = fromEl.value;
    state.reportRange.to = toEl.value;
  }
  const area = document.querySelector('.print-report-area');
  if (area) area.innerHTML = renderSpinner('رپورٹ لوڈ ہو رہی ہے...');
  try {
    state.cache.reports = await api('reports', null, `from=${state.reportRange.from}&to=${state.reportRange.to}`);
    renderCurrentTab();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function setQuickReport(kind) {
  const t = todayStr();
  const fromVal = kind === 'today' ? t : (t.slice(0, 8) + '01');
  state.reportRange.from = fromVal;
  state.reportRange.to = t;
  const fromEl = document.getElementById('rep-from');
  const toEl = document.getElementById('rep-to');
  if (fromEl) fromEl.value = fromVal;
  if (toEl) toEl.value = t;
  loadReportRange();
}

/* Proper Khata (Ledger Statement) */
async function openKhata(kind, id) {
  const bd = document.getElementById('modal-backdrop');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  title.textContent = '📒 کھاتہ لوڈ ہو رہا ہے...';
  body.innerHTML = renderSpinner('کھاتہ تفصیل لوڈ ہو رہی ہے...');
  bd.classList.add('open');
  document.body.classList.add('modal-is-open');

  try {
    if (kind === 'customer') {
      const d = await api('customer_khata', null, `id=${id}`);
      const c = d.customer;
      title.textContent = `📒 گاہک کھاتہ: ${c.name}`;
      body.innerHTML = `
        <div class="receipt-header">
          <div style="font-weight:700;font-size:17px">${d.settings.kiln_name}</div>
          <div style="font-size:13px;color:var(--muted)">گاہک کھاتہ تفصیل: <b>${c.name}</b> ${c.phone ? '(<span class="num" dir="ltr">' + c.phone + '</span>)' : ''}</div>
        </div>
        <div class="grid-3" style="grid-template-columns:repeat(3,1fr);margin-bottom:10px">
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">کل خریداری</div><div class="num">${fmtRs(d.totals.debit)}</div></div>
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">کل وصولی</div><div class="num" style="color:var(--green)">${fmtRs(d.totals.credit)}</div></div>
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">موجودہ بقایا</div><div class="num" style="color:var(--red)">${fmtRs(d.totals.balance)}</div></div>
        </div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead>
              <tr><th>تاریخ</th><th>تفصیل</th><th>بنام (بل)</th><th>جمع (وصولی)</th><th>بیلنس</th></tr>
            </thead>
            <tbody>
              ${d.entries.length ? d.entries.map(e => `
                <tr>
                  <td class="num">${e.dt}</td>
                  <td>${e.title}</td>
                  <td class="num" style="color:var(--red)">${Number(e.debit) > 0 ? fmtRs(e.debit) : '-'}</td>
                  <td class="num" style="color:var(--green)">${Number(e.credit) > 0 ? fmtRs(e.credit) : '-'}</td>
                  <td class="num">${fmtRs(e.running_balance)}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align:center">کوئی لین دین نہیں</td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="action-row no-print" style="margin-top:12px">
          <button class="btn btn-primary" onclick="window.print()">🖨️ پرنٹ / PDF کھاتہ</button>
          ${Number(c.balance) > 0 ? `<button class="btn btn-blue" onclick="openModal('payment', ${c.id})">💰 رقم وصول کریں</button>` : ''}
        </div>
      `;
    } else if (kind === 'account') {
      const d = await api('account_khata', null, `id=${id}`);
      const a = d.account;
      title.textContent = `📒 اکاؤنٹ کھاتہ: ${a.name}`;
      body.innerHTML = `
        <div class="receipt-header">
          <div style="font-weight:700;font-size:17px">${d.settings.kiln_name}</div>
          <div style="font-size:13px;color:var(--muted)">اکاؤنٹ کھاتہ (لیجر): <b>${a.name}</b> • ابتدائی بیلنس: <span class="num">${fmtRs(d.totals.opening)}</span></div>
        </div>
        <div class="grid-3" style="grid-template-columns:repeat(3,1fr);margin-bottom:10px">
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">کل جمع (+)</div><div class="num" style="color:var(--green)">${fmtRs(d.totals.in)}</div></div>
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">کل نکلوائی (-)</div><div class="num" style="color:var(--red)">${fmtRs(d.totals.out)}</div></div>
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">موجودہ بیلنس</div><div class="num">${fmtRs(d.totals.balance)}</div></div>
        </div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead>
              <tr><th>تاریخ</th><th>تفصیل</th><th>جمع (+)</th><th>بنام (-)</th><th>بیلنس</th></tr>
            </thead>
            <tbody>
              ${d.entries.length ? d.entries.map(e => `
                <tr>
                  <td class="num">${e.tx_date}</td>
                  <td>${e.note || (e.tx_type === 'in' ? 'رقم جمع' : 'رقم نکلوائی')}</td>
                  <td class="num" style="color:var(--green)">${e.tx_type === 'in' ? fmtRs(e.amount) : '-'}</td>
                  <td class="num" style="color:var(--red)">${e.tx_type === 'out' ? fmtRs(e.amount) : '-'}</td>
                  <td class="num">${fmtRs(e.running_balance)}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align:center">ابھی کوئی لین دین نہیں</td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="action-row no-print" style="margin-top:12px">
          <button class="btn btn-primary" onclick="window.print()">🖨️ پرنٹ (A4)</button>
          <button class="btn btn-outline" onclick="printThermal()">🧾 تھرمل (80mm)</button>
        </div>
      `;
    } else {
      const d = await api('worker_khata', null, `id=${id}`);
      const w = d.worker;
      title.textContent = `📒 مزدور کھاتہ: ${w.name}`;
      body.innerHTML = `
        <div class="receipt-header">
          <div style="font-weight:700;font-size:17px">${d.settings.kiln_name}</div>
          <div style="font-size:13px;color:var(--muted)">مزدور کھاتہ: <b>${w.name}</b> (${w.role})</div>
        </div>
        <div class="grid-3" style="grid-template-columns:repeat(3,1fr);margin-bottom:10px">
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">کل کمائی</div><div class="num" style="color:var(--green)">${fmtRs(w.earned_balance)}</div></div>
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">کل پیشگی</div><div class="num" style="color:var(--amber)">${fmtRs(w.peshgi_balance)}</div></div>
          <div class="card" style="padding:8px;text-align:center"><div class="stat-label">صافی حساب</div><div class="num">${fmtRs(d.totals.net)}</div></div>
        </div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead>
              <tr><th>تاریخ</th><th>تفصیل</th><th>کمائی (+)</th><th>پیشگی/ادائیگی (-)</th></tr>
            </thead>
            <tbody>
              ${d.entries.length ? d.entries.map(e => `
                <tr>
                  <td class="num">${e.tx_date}</td>
                  <td>${e.note || (e.tx_type === 'peshgi' ? 'پیشگی' : e.tx_type === 'salary_paid' ? 'تنخواہ' : 'کام')}</td>
                  <td class="num" style="color:var(--green)">${e.tx_type === 'work' ? fmtRs(e.amount) : '-'}</td>
                  <td class="num" style="color:var(--red)">${e.tx_type !== 'work' ? fmtRs(e.amount) : '-'}</td>
                </tr>
              `).join('') : '<tr><td colspan="4" style="text-align:center">کوئی اندراج نہیں</td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="action-row no-print" style="margin-top:12px">
          <button class="btn btn-primary" onclick="window.print()">🖨️ پرنٹ / PDF کھاتہ</button>
        </div>
      `;
    }
    bd.classList.add('open');
    document.body.classList.add('modal-is-open');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* Printable Receipt & Gate Pass */
async function openReceipt(type, id, mode = 'receipt') {
  const bd = document.getElementById('modal-backdrop');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  title.textContent = '🧾 رسید لوڈ ہو رہی ہے...';
  body.innerHTML = renderSpinner('رسید تیار ہو رہی ہے...');
  bd.classList.add('open');
  document.body.classList.add('modal-is-open');

  try {
    const d = await api('receipt', null, `type=${encodeURIComponent(type)}&id=${id}`);
    const s = d.settings;
    const r = d.record;

    if (type === 'sale' && mode === 'gatepass') {
      title.textContent = `🚛 گیٹ پاس (${r.gate_pass_no || 'GP-' + r.id})`;
      body.innerHTML = `
        <div class="receipt-paper">
          <div class="receipt-header">
            <div style="font-size:18px;font-weight:700">${s.kiln_name}</div>
            <div style="font-size:12px;color:var(--muted)">${s.owner_name} • <span class="num" dir="ltr">${s.phone}</span></div>
            <div class="receipt-badge">گیٹ پاس (GATE PASS) • <span class="num">${r.gate_pass_no || 'GP-' + r.id}</span></div>
          </div>
          <div class="receipt-row"><span>تاریخ:</span><span class="num">${r.sale_date}</span></div>
          <div class="receipt-row"><span>خریدار / گاہک:</span><span><b>${r.customer_name}</b></span></div>
          <div class="receipt-row"><span>اینٹ کی قسم:</span><span><b>${r.grade_label}</b></span></div>
          <div class="receipt-row"><span>کل تعداد:</span><span class="num" style="font-size:17px">${fmtNum(r.quantity)} اینٹیں</span></div>
          <div class="receipt-row"><span>گاڑی / ٹرالی نمبر:</span><span class="num">${r.vehicle_no || '---'}</span></div>
          <div class="receipt-row"><span>ڈرائیور کا نام:</span><span>${r.driver_name || '---'}</span></div>
          <div class="receipt-row"><span>نوٹ:</span><span>${r.note || '---'}</span></div>
          <div class="receipt-sign">
            <span>دستخط منشی</span>
            <span>دستخط چوکیدار / گیٹ</span>
          </div>
        </div>
        <div class="action-row no-print">
          <button class="btn btn-primary" style="flex:1" onclick="window.print()">🖨️ پرنٹ (A4)</button>
          <button class="btn btn-outline" style="flex:1" onclick="printThermal()">🧾 تھرمل (80mm)</button>
        </div>
      `;
    } else if (type === 'sale') {
      title.textContent = '🧾 فروخت کی رسید';
      body.innerHTML = `
        <div class="receipt-paper">
          <div class="receipt-header">
            <div style="font-size:18px;font-weight:700">${s.kiln_name}</div>
            <div style="font-size:12px;color:var(--muted)">${s.owner_name} • <span class="num" dir="ltr">${s.phone}</span></div>
            <div class="receipt-badge">فروخت رسید • <span class="num">#${r.id}</span></div>
          </div>
          <div class="receipt-row"><span>تاریخ:</span><span class="num">${r.sale_date}</span></div>
          <div class="receipt-row"><span>گیٹ پاس نمبر:</span><span class="num">${r.gate_pass_no || '---'}</span></div>
          <div class="receipt-row"><span>گاہک:</span><span><b>${r.customer_name}</b></span></div>
          <div class="receipt-row"><span>اینٹ کی قسم:</span><span>${r.grade_label}</span></div>
          <div class="receipt-row"><span>تعداد:</span><span class="num">${fmtNum(r.quantity)}</span></div>
          <div class="receipt-row"><span>ریٹ فی ہزار:</span><span class="num">${fmtRs(r.rate_per_1000)}</span></div>
          ${Number(r.transport_fee) > 0 ? `<div class="receipt-row"><span>کرایہ / ٹرالی:</span><span class="num">${fmtRs(r.transport_fee)}</span></div>` : ''}
          <div class="receipt-row total"><span>کل رقم:</span><span class="num">${fmtRs(r.total_amount)}</span></div>
          <div class="receipt-row"><span>وصول شدہ:</span><span class="num" style="color:var(--green)">${fmtRs(r.paid_amount)}</span></div>
          <div class="receipt-row"><span>بقایا ادھار:</span><span class="num" style="color:var(--red)">${fmtRs(r.due_amount)}</span></div>
          <div class="receipt-sign">
            <span>دستخط گاہک</span>
            <span>دستخط منشی / مالک</span>
          </div>
        </div>
        <div class="action-row no-print">
          <button class="btn btn-primary" style="flex:1" onclick="window.print()">🖨️ پرنٹ (A4)</button>
          <button class="btn btn-outline" style="flex:1" onclick="printThermal()">🧾 تھرمل (80mm)</button>
          <button class="btn btn-outline" style="flex:1" onclick="openReceipt('sale', ${r.id}, 'gatepass')">🚛 گیٹ پاس</button>
        </div>
      `;
    } else if (type === 'payment') {
      title.textContent = '🧾 رقم وصولی رسید';
      body.innerHTML = `
        <div class="receipt-paper">
          <div class="receipt-header">
            <div style="font-size:18px;font-weight:700">${s.kiln_name}</div>
            <div style="font-size:12px;color:var(--muted)">${s.owner_name} • <span class="num" dir="ltr">${s.phone}</span></div>
            <div class="receipt-badge">ادھار وصولی رسید</div>
          </div>
          <div class="receipt-row"><span>تاریخ:</span><span class="num">${r.payment_date}</span></div>
          <div class="receipt-row"><span>گاہک:</span><span><b>${r.customer_name}</b></span></div>
          <div class="receipt-row total"><span>وصول رقم:</span><span class="num" style="color:var(--green)">${fmtRs(r.amount)}</span></div>
          <div class="receipt-row"><span>موجودہ بقایا کھاتہ:</span><span class="num" style="color:var(--red)">${fmtRs(r.current_balance)}</span></div>
          <div class="receipt-sign"><span>دستخط گاہک</span><span>دستخط منشی</span></div>
        </div>
        <div class="action-row no-print">
          <button class="btn btn-primary" style="flex:1" onclick="window.print()">🖨️ پرنٹ (A4)</button>
          <button class="btn btn-outline" style="flex:1" onclick="printThermal()">🧾 تھرمل (80mm)</button>
        </div>
      `;
    } else if (type === 'worker_tx') {
      title.textContent = '🧾 مزدور ادائیگی رسید';
      body.innerHTML = `
        <div class="receipt-paper">
          <div class="receipt-header">
            <div style="font-size:18px;font-weight:700">${s.kiln_name}</div>
            <div class="receipt-badge">${r.tx_type === 'peshgi' ? 'پیشگی رسید' : 'تنخواہ ادائیگی رسید'}</div>
          </div>
          <div class="receipt-row"><span>تاریخ:</span><span class="num">${r.tx_date}</span></div>
          <div class="receipt-row"><span>مزدور کا نام:</span><span><b>${r.worker_name}</b> (${r.role})</span></div>
          <div class="receipt-row total"><span>ادا کردہ رقم:</span><span class="num">${fmtRs(r.amount)}</span></div>
          <div class="receipt-row"><span>تفصیل:</span><span>${r.note || '---'}</span></div>
          <div class="receipt-sign"><span>انگوٹھا / دستخط مزدور</span><span>دستخط منشی</span></div>
        </div>
        <div class="action-row no-print">
          <button class="btn btn-primary" style="flex:1" onclick="window.print()">🖨️ پرنٹ (A4)</button>
          <button class="btn btn-outline" style="flex:1" onclick="printThermal()">🧾 تھرمل (80mm)</button>
        </div>
      `;
    } else if (type === 'return') {
      title.textContent = '🧾 مال واپسی رسید';
      body.innerHTML = `
        <div class="receipt-paper">
          <div class="receipt-header">
            <div style="font-size:18px;font-weight:700">${s.kiln_name}</div>
            <div style="font-size:12px;color:var(--muted)">${s.owner_name} • <span class="num" dir="ltr">${s.phone}</span></div>
            <div class="receipt-badge">مال واپسی رسید • <span class="num">#${r.id}</span></div>
          </div>
          <div class="receipt-row"><span>تاریخ:</span><span class="num">${r.return_date}</span></div>
          <div class="receipt-row"><span>گاہک:</span><span><b>${r.customer_name}</b></span></div>
          <div class="receipt-row"><span>واپس اینٹ کی قسم:</span><span>${r.grade_label}</span></div>
          <div class="receipt-row"><span>تعداد:</span><span class="num">${fmtNum(r.quantity)}</span></div>
          <div class="receipt-row"><span>ریٹ فی ہزار:</span><span class="num">${fmtRs(r.rate_per_1000)}</span></div>
          <div class="receipt-row total"><span>کل واپسی رقم:</span><span class="num">${fmtRs(r.total_amount)}</span></div>
          <div class="receipt-row"><span>نقد رقم واپس کی:</span><span class="num" style="color:var(--red)">${fmtRs(r.cash_refund)}</span></div>
          <div class="receipt-row"><span>کھاتہ میں جمع (کمی):</span><span class="num" style="color:var(--green)">${fmtRs(Number(r.total_amount) - Number(r.cash_refund))}</span></div>
          <div class="receipt-row"><span>وجہ / نوٹ:</span><span>${r.note || '---'}</span></div>
          <div class="receipt-sign"><span>دستخط گاہک</span><span>دستخط منشی</span></div>
        </div>
        <div class="action-row no-print">
          <button class="btn btn-primary" style="flex:1" onclick="window.print()">🖨️ پرنٹ (A4)</button>
          <button class="btn btn-outline" style="flex:1" onclick="printThermal()">🧾 تھرمل (80mm)</button>
        </div>
      `;
    }
    bd.classList.add('open');
    document.body.classList.add('modal-is-open');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* Modals (All fields default blank!) */
async function openModal(kind, payload = null) {
  const bd = document.getElementById('modal-backdrop');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');

  if (kind === 'sale') {
    const data = state.cache.sales || await api('sales');
    state.cache.sales = data;
    title.textContent = '🧱 اینٹ فروخت کریں';
    body.innerHTML = `
      <form onsubmit="submitSale(event)">
        <div class="form-group">
          <label class="form-label">فروخت کی قسم</label>
          <select class="form-control" id="s-type" onchange="toggleSaleCustomer()">
            <option value="cash">نقد فروخت (فوری پیسے)</option>
            <option value="credit">ادھار فروخت (کھاتہ)</option>
          </select>
        </div>
        <div class="form-group" id="s-cust-wrap">
          <label class="form-label">پہلے سے موجود گاہک (اختیاری)</label>
          <select class="form-control" id="s-cust-id">
            <option value="">-- منتخب کریں --</option>
            ${data.customers.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}
          </select>
        </div>
        <div class="form-group" id="s-cust-name-wrap">
          <label class="form-label">یا نیا گاہک کا نام لکھیں</label>
          <input type="text" class="form-control" id="s-cust-name" value="" placeholder="مثلاً: چوہدری اسلم (خالی چھوڑیں اگر نقد ہو)">
        </div>
        <div class="form-group">
          <label class="form-label">اینٹ کی قسم</label>
          <select class="form-control" id="s-grade" required onchange="onGradeChange()">
            <option value="">-- اینٹ کی قسم منتخب کریں --</option>
            ${data.stock.map(s => `<option value="${s.grade_key}" data-rate="${s.default_rate_per_1000}">${s.grade_label} (اسٹاک: ${fmtNum(s.quantity)}) — ریٹ: ${fmtRs(s.default_rate_per_1000)}</option>`).join('')}
          </select>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label class="form-label">تعداد (اینٹیں)</label>
            <input type="number" class="form-control" id="s-qty" value="" min="1" required placeholder="مثلاً: 2000" oninput="calcSale()">
          </div>
          <div class="form-group">
            <label class="form-label">ریٹ (فی ہزار)</label>
            <input type="number" class="form-control" id="s-rate" value="" min="1" required placeholder="مثلاً: 16500" oninput="calcSale()">
          </div>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label class="form-label">کرایہ / ٹرالی (اختیاری)</label>
            <input type="number" class="form-control" id="s-trans" value="" min="0" placeholder="مثلاً: 1500" oninput="calcSale()">
          </div>
          <div class="form-group">
            <label class="form-label">تاریخ</label>
            <input type="date" class="form-control" id="s-date" value="${todayStr()}">
          </div>
        </div>
        <div class="calc-box">
          <span>کل بل:</span>
          <span class="num" style="font-size:20px;color:var(--primary)" id="s-total-lbl">Rs 0</span>
        </div>
        <div class="form-group" id="s-paid-wrap" style="display:none">
          <label class="form-label">ابھی کتنے پیسے وصول ہوئے؟</label>
          <input type="number" class="form-control" id="s-paid" value="" min="0" placeholder="مثلاً: 10000">
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label class="form-label">گاڑی / ٹرالی نمبر (گیٹ پاس)</label>
            <input type="text" class="form-control" id="s-vehicle" value="" placeholder="مثلاً: LEA-4520">
          </div>
          <div class="form-group">
            <label class="form-label">ڈرائیور کا نام (اختیاری)</label>
            <input type="text" class="form-control" id="s-driver" value="" placeholder="مثلاً: اکرم">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">نوٹ (اختیاری)</label>
          <input type="text" class="form-control" id="s-note" value="" placeholder="تفصیل لکھیں">
        </div>
        <button type="submit" class="btn btn-green btn-block">فروخت محفوظ کریں اور رسید بنائیں</button>
      </form>
    `;
    calcSale();
  } else if (kind === 'return') {
    const data = state.cache.sales || await api('sales');
    state.cache.sales = data;
    const saleObj = payload ? data.sales.find(x => x.id === payload) : null;
    title.textContent = '↩️ اینٹ واپسی (مال واپسی)';
    body.innerHTML = `
      <form onsubmit="submitReturn(event, ${saleObj ? saleObj.id : 'null'})">
        <div class="form-group">
          <label class="form-label">گاہک منتخب کریں (اگر کھاتہ میں ایڈجسٹ کرنا ہو)</label>
          <select class="form-control" id="ret-cust-id">
            <option value="">-- منتخب کریں --</option>
            ${data.customers.map(c => `<option value="${c.id}" ${saleObj && saleObj.customer_id == c.id ? 'selected' : ''}>${c.name} (بقایا: ${fmtRs(c.balance)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">یا گاہک کا نام</label>
          <input type="text" class="form-control" id="ret-cust-name" value="${saleObj ? saleObj.customer_name : ''}" placeholder="مثلاً: چوہدری اسلم">
        </div>
        <div class="form-group">
          <label class="form-label">واپس آنے والی اینٹ کی قسم</label>
          <select class="form-control" id="ret-grade" required>
            <option value="">-- قسم منتخب کریں --</option>
            ${data.stock.map(s => `<option value="${s.grade_key}" ${saleObj && saleObj.grade_key === s.grade_key ? 'selected' : ''}>${s.grade_label} — ریٹ: ${fmtRs(s.default_rate_per_1000)}</option>`).join('')}
          </select>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label class="form-label">واپسی تعداد (اینٹیں)</label>
            <input type="number" class="form-control" id="ret-qty" value="" min="1" required placeholder="مثلاً: 1000" oninput="calcReturn()">
          </div>
          <div class="form-group">
            <label class="form-label">ریٹ (فی ہزار)</label>
            <input type="number" class="form-control" id="ret-rate" value="" min="1" required placeholder="${saleObj ? saleObj.rate_per_1000 : 'مثلاً: 16500'}" oninput="calcReturn()">
          </div>
        </div>
        <div class="calc-box">
          <span>کل واپسی رقم:</span>
          <span class="num" style="font-size:20px;color:var(--amber)" id="ret-total-lbl">Rs 0</span>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label class="form-label">نقد رقم واپس کی (اگر ہو)</label>
            <input type="number" class="form-control" id="ret-cash" value="" min="0" placeholder="مثلاً: 0">
          </div>
          <div class="form-group">
            <label class="form-label">تاریخ</label>
            <input type="date" class="form-control" id="ret-date" value="${todayStr()}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">واپسی کی وجہ / نوٹ</label>
          <input type="text" class="form-control" id="ret-note" value="" placeholder="مثلاً: زیادہ اینٹ بچ گئی">
        </div>
        <button type="submit" class="btn btn-amber btn-block">واپسی محفوظ کریں اور رسید بنائیں</button>
      </form>
    `;
  } else if (kind === 'expense') {
    title.textContent = '💸 نیا خرچہ لکھیں';
    body.innerHTML = `
      <form onsubmit="submitExpense(event)">
        <div class="form-group">
          <label class="form-label">خرچے کی قسم</label>
          <select class="form-control" id="e-cat" required>
            <option value="">-- قسم منتخب کریں --</option>
            <option value="کوئلہ">کوئلہ</option>
            <option value="لکڑی / بھوسہ">لکڑی / بھوسہ</option>
            <option value="ڈیزل">ڈیزل / پٹرول</option>
            <option value="بجلی بل">بجلی بل</option>
            <option value="ٹریکٹر کرایہ">ٹریکٹر / مٹی کرایہ</option>
            <option value="مرمت">مرمت و سامان</option>
            <option value="دیگر">دیگر اخراجات</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">تفصیل</label>
          <input type="text" class="form-control" id="e-title" value="" required placeholder="مثلاً: کوئلہ گاڑی یا ڈیزل">
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label class="form-label">رقم (روپے)</label>
            <input type="number" class="form-control" id="e-amount" value="" min="1" required placeholder="مثلاً: 5000">
          </div>
          <div class="form-group">
            <label class="form-label">تاریخ</label>
            <input type="date" class="form-control" id="e-date" value="${todayStr()}">
          </div>
        </div>
        <button type="submit" class="btn btn-red btn-block">خرچہ محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'payment') {
    const data = state.cache.sales || await api('sales');
    state.cache.sales = data;
    const dueCusts = data.customers.filter(c => Number(c.balance) > 0);
    title.textContent = '💰 گاہک سے ادھار وصولی';
    body.innerHTML = dueCusts.length ? `
      <form onsubmit="submitPayment(event)">
        <div class="form-group">
          <label class="form-label">گاہک منتخب کریں</label>
          <select class="form-control" id="p-cust" required>
            <option value="">-- گاہک منتخب کریں --</option>
            ${dueCusts.map(c => `<option value="${c.id}" ${payload === c.id ? 'selected' : ''}>${c.name} (باقی: ${fmtRs(c.balance)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">وصول رقم (روپے)</label>
          <input type="number" class="form-control" id="p-amount" value="" min="1" required placeholder="مثلاً: 15000">
        </div>
        <div class="form-group">
          <label class="form-label">نوٹ (اختیاری)</label>
          <input type="text" class="form-control" id="p-note" value="" placeholder="مثلاً: نقد وصولی">
        </div>
        <div class="form-group">
          <label class="form-label">تاریخ</label>
          <input type="date" class="form-control" id="p-date" value="${todayStr()}">
        </div>
        <button type="submit" class="btn btn-blue btn-block">وصولی درج کریں اور رسید بنائیں</button>
      </form>
    ` : '<div class="empty-state">کسی گاہک پر ادھار باقی نہیں ہے!</div>';
  } else if (kind === 'production') {
    const data = state.cache.production || await api('production');
    state.cache.production = data;
    title.textContent = '🔥 پیداوار / نکاسی درج کریں';
    body.innerHTML = `
      <form onsubmit="submitProduction(event)">
        <div class="form-group">
          <label class="form-label">کام کی قسم</label>
          <select class="form-control" id="pr-type" required onchange="document.getElementById('pr-grade-wrap').style.display = this.value==='nikasi' ? 'block' : 'none'">
            <option value="">-- کام منتخب کریں --</option>
            <option value="pather">کچی اینٹ کی تیاری (پتھیر)</option>
            <option value="nikasi">پکی اینٹ کی نکاسی (بھٹے سے)</option>
          </select>
        </div>
        <div class="form-group" id="pr-grade-wrap" style="display:none">
          <label class="form-label">نکاسی اینٹ کی قسم</label>
          <select class="form-control" id="pr-grade">
            <option value="awwal">اول اینٹ</option>
            <option value="doem">دوئم اینٹ</option>
            <option value="soem">سوئم / کھنگر</option>
            <option value="rora">روڑا / ٹکڑا</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">تعداد (اینٹیں)</label>
          <input type="number" class="form-control" id="pr-qty" value="" min="1" required placeholder="مثلاً: 5000">
        </div>
        <div class="form-group">
          <label class="form-label">مزدور (اختیاری)</label>
          <select class="form-control" id="pr-worker">
            <option value="">-- منتخب کریں --</option>
            ${data.workers.map(w => `<option value="${w.id}">${w.name} (${w.role})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">تاریخ</label>
          <input type="date" class="form-control" id="pr-date" value="${todayStr()}">
        </div>
        <button type="submit" class="btn btn-primary btn-block">پیداوار محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'customer') {
    title.textContent = '👤 نیا گاہک شامل کریں';
    body.innerHTML = `
      <form onsubmit="submitCustomer(event)">
        <div class="form-group"><label class="form-label">نام</label><input type="text" class="form-control" id="c-name" value="" required placeholder="گاہک کا نام"></div>
        <div class="form-group"><label class="form-label">فون نمبر</label><input type="tel" class="form-control" id="c-phone" value="" placeholder="0300-0000000"></div>
        <div class="form-group"><label class="form-label">پتہ / گاؤں</label><input type="text" class="form-control" id="c-addr" value="" placeholder="علاقہ یا پتہ"></div>
        <div class="form-group"><label class="form-label">ابتدائی بیلنس / پرانا ادھار (روپے - اختیاری)</label><input type="number" class="form-control" id="c-opening" value="" min="0" placeholder="مثلاً: 25000"></div>
        <button type="submit" class="btn btn-primary btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'worker') {
    title.textContent = '👷 نیا مزدور / ملازم';
    body.innerHTML = `
      <form onsubmit="submitWorker(event)">
        <div class="form-group"><label class="form-label">نام</label><input type="text" class="form-control" id="w-name" value="" required placeholder="مزدور کا نام"></div>
        <div class="form-group">
          <label class="form-label">عہدہ / کام</label>
          <select class="form-control" id="w-role" required>
            <option value="">-- منتخب کریں --</option>
            <option value="پتھیر (کچی اینٹ)">پتھیر (کچی اینٹ)</option>
            <option value="بھرائی والا">بھرائی والا</option>
            <option value="جلائی والا">جلائی والا</option>
            <option value="نکاسی والا">نکاسی والا</option>
            <option value="کولہ والا">کولہ والا</option>
            <option value="کھیری والا">کھیری والا</option>
            <option value="منشی / چوکیدار">منشی / چوکیدار</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">تنخواہ کا طریقہ</label>
          <select class="form-control" id="w-ptype">
            <option value="piece">فی ہزار اینٹ کے حساب سے</option>
            <option value="monthly">ماہانہ تنخواہ</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">ریٹ یا ماہانہ تنخواہ (روپے)</label><input type="number" class="form-control" id="w-rate" value="" min="1" required placeholder="مثلاً: 1400"></div>
        <div class="form-group"><label class="form-label">فون نمبر</label><input type="tel" class="form-control" id="w-phone" value="" placeholder="0300-0000000"></div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">پرانی پیشگی (اختیاری)</label><input type="number" class="form-control" id="w-opening-peshgi" value="" min="0" placeholder="0"></div>
          <div class="form-group"><label class="form-label">پرانی بقایا مزدوری (اختیاری)</label><input type="number" class="form-control" id="w-opening-earned" value="" min="0" placeholder="0"></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">شامل کریں</button>
      </form>
    `;
  } else if (kind === 'worker_tx') {
    const w = state.cache.workers.workers.find(x => x.id === payload.id);
    const t = payload.type;
    const net = Math.max(0, Number(w.earned_balance) - Number(w.peshgi_balance));
    title.textContent = `${w.name} - ${t === 'peshgi' ? 'پیشگی رقم' : t === 'salary_paid' ? 'تنخواہ ادائیگی' : 'کام / تنخواہ کا اندراج'}`;
    body.innerHTML = `
      <form onsubmit="submitWorkerTx(event, ${w.id}, '${t}')">
        ${t === 'salary_paid' ? `<div class="calc-box"><span>بقایا واجب الادا رقم:</span><span class="num" style="color:var(--green)">${fmtRs(net)}</span></div>` : ''}
        <div class="form-group">
          <label class="form-label">رقم (روپے)</label>
          <input type="number" class="form-control" id="wt-amount" value="" min="1" required placeholder="رقم درج کریں">
        </div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="wt-note" value="" placeholder="تفصیل لکھیں"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="wt-date" value="${todayStr()}"></div>
        <button type="submit" class="btn btn-primary btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'rate') {
    const st = state.cache.production.stock.find(x => x.grade_key === payload);
    title.textContent = `اسٹاک اور ریٹ (${st.grade_label})`;
    body.innerHTML = `
      <form onsubmit="submitRate(event, '${st.grade_key}')">
        <div class="form-group"><label class="form-label">موجودہ / ابتدائی اسٹاک (تعداد)</label><input type="number" class="form-control" id="r-qty" value="${st.quantity}" min="0" required></div>
        <div class="form-group"><label class="form-label">ریٹ فی ہزار (روپے)</label><input type="number" class="form-control" id="r-val" value="${st.default_rate_per_1000}" min="0" required></div>
        <button type="submit" class="btn btn-primary btn-block">اسٹاک و ریٹ محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'account') {
    title.textContent = '🏦 نیا اکاؤنٹ شامل کریں';
    body.innerHTML = `
      <form onsubmit="submitAccount(event)">
        <div class="form-group"><label class="form-label">اکاؤنٹ کا نام</label><input type="text" class="form-control" id="ac-name" value="" required placeholder="مثلاً: میزان بینک یا جاز کیش"></div>
        <div class="form-group">
          <label class="form-label">قسم</label>
          <select class="form-control" id="ac-type">
            <option value="bank">بینک اکاؤنٹ</option>
            <option value="cash">نقد کیش</option>
            <option value="mobile">جاز کیش / ایزی پیسہ</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">ابتدائی بیلنس (روپے)</label><input type="number" class="form-control" id="ac-bal" value="" min="0" placeholder="مثلاً: 50000"></div>
        <button type="submit" class="btn btn-primary btn-block">اکاؤنٹ محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'account_tx') {
    const acc = state.cache.accounts || await api('accounts');
    title.textContent = '💰 اکاؤنٹ میں رقم جمع / نکلوائی';
    body.innerHTML = `
      <form onsubmit="submitAccountTx(event)">
        <div class="form-group">
          <label class="form-label">اکاؤنٹ منتخب کریں</label>
          <select class="form-control" id="at-id" required>
            <option value="">-- منتخب کریں --</option>
            ${acc.accounts.map(a => `<option value="${a.id}">${a.name} (${fmtRs(a.balance)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">لین دین کی قسم</label>
          <select class="form-control" id="at-type">
            <option value="in">رقم جمع ہوئی (+)</option>
            <option value="out">رقم نکلوائی (-)</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">رقم (روپے)</label><input type="number" class="form-control" id="at-amt" value="" min="1" required placeholder="رقم درج کریں"></div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="at-note" value="" placeholder="تفصیل لکھیں"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="at-date" value="${todayStr()}"></div>
        <button type="submit" class="btn btn-green btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'account_transfer') {
    const acc = state.cache.accounts || await api('accounts');
    title.textContent = '🔄 اکاؤنٹ ٹرانسفر (کیش ↔ بینک)';
    body.innerHTML = `
      <form onsubmit="submitAccountTransfer(event)">
        <div class="form-group">
          <label class="form-label">کس اکاؤنٹ سے نکالنی ہے؟</label>
          <select class="form-control" id="tr-from" required>
            <option value="">-- منتخب کریں --</option>
            ${acc.accounts.map(a => `<option value="${a.id}">${a.name} (${fmtRs(a.balance)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">کس اکاؤنٹ میں ڈالنی ہے؟</label>
          <select class="form-control" id="tr-to" required>
            <option value="">-- منتخب کریں --</option>
            ${acc.accounts.map(a => `<option value="${a.id}">${a.name} (${fmtRs(a.balance)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group"><label class="form-label">رقم (روپے)</label><input type="number" class="form-control" id="tr-amt" value="" min="1" required placeholder="رقم درج کریں"></div>
        <div class="form-group"><label class="form-label">نوٹ (اختیاری)</label><input type="text" class="form-control" id="tr-note" value="" placeholder="مثلاً: بینک جمع کروائے"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="tr-date" value="${todayStr()}"></div>
        <button type="submit" class="btn btn-blue btn-block">رقم منتقل کریں</button>
      </form>
    `;
  } else if (kind === 'edit_sale') {
    const data = state.cache.sales || await api('sales');
    const s = data.sales.find(x => x.id === payload);
    if (!s) return;
    title.textContent = `✏️ فروخت ترمیم (#${s.id})`;
    body.innerHTML = `
      <form onsubmit="submitEditSale(event, ${s.id})">
        <div class="form-group">
          <label class="form-label">فروخت کی قسم</label>
          <select class="form-control" id="es-type" onchange="document.getElementById('es-paid-wrap').style.display=this.value==='credit'?'block':'none'">
            <option value="cash" ${s.sale_type === 'cash' ? 'selected' : ''}>نقد فروخت</option>
            <option value="credit" ${s.sale_type === 'credit' ? 'selected' : ''}>ادھار فروخت</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">اینٹ کی قسم</label>
          <select class="form-control" id="es-grade" required>
            ${data.stock.map(st => `<option value="${st.grade_key}" ${s.grade_key === st.grade_key ? 'selected' : ''}>${st.grade_label}</option>`).join('')}
          </select>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">تعداد</label><input type="number" class="form-control" id="es-qty" value="${s.quantity}" min="1" required></div>
          <div class="form-group"><label class="form-label">ریٹ فی ہزار</label><input type="number" class="form-control" id="es-rate" value="${s.rate_per_1000}" min="1" required></div>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">کرایہ / ٹرالی</label><input type="number" class="form-control" id="es-trans" value="${s.transport_fee}" min="0"></div>
          <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="es-date" value="${s.sale_date}"></div>
        </div>
        <div class="form-group" id="es-paid-wrap" style="display:${s.sale_type === 'credit' ? 'block' : 'none'}">
          <label class="form-label">وصول شدہ رقم</label>
          <input type="number" class="form-control" id="es-paid" value="${s.paid_amount}" min="0">
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">گاڑی نمبر</label><input type="text" class="form-control" id="es-vehicle" value="${s.vehicle_no || ''}"></div>
          <div class="form-group"><label class="form-label">ڈرائیور</label><input type="text" class="form-control" id="es-driver" value="${s.driver_name || ''}"></div>
        </div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="es-note" value="${s.note || ''}"></div>
        <button type="submit" class="btn btn-primary btn-block">تبدیلی محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_customer') {
    const c = state.cache.sales.customers.find(x => x.id === payload);
    if (!c) return;
    title.textContent = '✏️ گاہک ترمیم';
    body.innerHTML = `
      <form onsubmit="submitEditCustomer(event, ${c.id})">
        <div class="form-group"><label class="form-label">نام</label><input type="text" class="form-control" id="ec-name" value="${c.name}" required></div>
        <div class="form-group"><label class="form-label">فون نمبر</label><input type="tel" class="form-control" id="ec-phone" value="${c.phone || ''}"></div>
        <div class="form-group"><label class="form-label">پتہ</label><input type="text" class="form-control" id="ec-addr" value="${c.address || ''}"></div>
        <button type="submit" class="btn btn-primary btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_worker') {
    const w = state.cache.workers.workers.find(x => x.id === payload);
    if (!w) return;
    title.textContent = '✏️ مزدور ترمیم';
    body.innerHTML = `
      <form onsubmit="submitEditWorker(event, ${w.id})">
        <div class="form-group"><label class="form-label">نام</label><input type="text" class="form-control" id="ew-name" value="${w.name}" required></div>
        <div class="form-group"><label class="form-label">عہدہ</label><input type="text" class="form-control" id="ew-role" value="${w.role}" required></div>
        <div class="form-group">
          <label class="form-label">تنخواہ کا طریقہ</label>
          <select class="form-control" id="ew-ptype">
            <option value="piece" ${w.pay_type === 'piece' ? 'selected' : ''}>فی ہزار اینٹ</option>
            <option value="monthly" ${w.pay_type === 'monthly' ? 'selected' : ''}>ماہانہ تنخواہ</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">ریٹ / تنخواہ</label><input type="number" class="form-control" id="ew-rate" value="${w.rate}" min="1" required></div>
        <div class="form-group"><label class="form-label">فون نمبر</label><input type="tel" class="form-control" id="ew-phone" value="${w.phone || ''}"></div>
        <button type="submit" class="btn btn-primary btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_expense') {
    const e = state.cache.expenses.expenses.find(x => x.id === payload);
    if (!e) return;
    title.textContent = '✏️ خرچہ ترمیم';
    body.innerHTML = `
      <form onsubmit="submitEditExpense(event, ${e.id})">
        <div class="form-group"><label class="form-label">قسم</label><input type="text" class="form-control" id="ee-cat" value="${e.category}" required></div>
        <div class="form-group"><label class="form-label">تفصیل</label><input type="text" class="form-control" id="ee-title" value="${e.title}" required></div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">رقم</label><input type="number" class="form-control" id="ee-amt" value="${e.amount}" min="1" required></div>
          <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="ee-date" value="${e.expense_date}"></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'adjust') {
    const t = payload.type;
    const id = payload.id;
    let label = '';
    let curVal = 0;
    let workerObj = null;
    if (t === 'account') {
      const a = state.cache.accounts.accounts.find(x => x.id === id);
      if (!a) return;
      label = a.name;
      curVal = Number(a.balance);
    } else if (t === 'customer') {
      const c = state.cache.sales.customers.find(x => x.id === id);
      if (!c) return;
      label = c.name;
      curVal = Number(c.balance);
    } else {
      workerObj = state.cache.workers.workers.find(x => x.id === id);
      if (!workerObj) return;
      label = workerObj.name;
      curVal = Number(workerObj.earned_balance);
    }
    title.textContent = `⚖️ بیلنس ایڈجسٹمنٹ (${label})`;
    body.innerHTML = `
      <form onsubmit="submitAdjust(event, '${t}', ${id})">
        ${t === 'worker' ? `
          <div class="form-group">
            <label class="form-label">کس کھاتے کو ایڈجسٹ کرنا ہے؟</label>
            <select class="form-control" id="adj-field" onchange="onAdjustFieldChange(${workerObj.earned_balance}, ${workerObj.peshgi_balance})">
              <option value="earned_balance">کمائی بیلنس (موجودہ: ${fmtRs(workerObj.earned_balance)})</option>
              <option value="peshgi_balance">پیشگی بیلنس (موجودہ: ${fmtRs(workerObj.peshgi_balance)})</option>
            </select>
          </div>
        ` : `<input type="hidden" id="adj-field" value="balance">`}
        <div class="calc-box">
          <span>موجودہ بیلنس:</span>
          <span class="num" id="adj-cur-lbl">${fmtRs(curVal)}</span>
        </div>
        <div class="form-group">
          <label class="form-label">نیا / اصل بیلنس (روپے)</label>
          <input type="number" class="form-control" id="adj-new" value="" min="0" required placeholder="اصل رقم درج کریں" oninput="calcAdjustDiff(${curVal})" data-cur="${curVal}">
        </div>
        <div class="calc-box" style="border-color:var(--amber)">
          <span>فرق (ایڈجسٹمنٹ):</span>
          <span class="num" id="adj-diff-lbl">Rs 0</span>
        </div>
        <div class="form-group"><label class="form-label">وجہ / نوٹ</label><input type="text" class="form-control" id="adj-note" value="" placeholder="مثلاً: گنتی میں فرق یا رعایت"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="adj-date" value="${todayStr()}"></div>
        <button type="submit" class="btn btn-amber btn-block">بیلنس ایڈجسٹ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_production') {
    const l = state.cache.production.logs.find(x => x.id === payload);
    if (!l) return;
    title.textContent = '✏️ پیداوار / نکاسی ترمیم';
    body.innerHTML = `
      <form onsubmit="submitEditProduction(event, ${l.id})">
        ${l.type === 'nikasi' ? `
          <div class="form-group">
            <label class="form-label">نکاسی اینٹ کی قسم</label>
            <select class="form-control" id="ep-grade">
              <option value="awwal" ${l.grade_key === 'awwal' ? 'selected' : ''}>اول اینٹ</option>
              <option value="doem" ${l.grade_key === 'doem' ? 'selected' : ''}>دوئم اینٹ</option>
              <option value="soem" ${l.grade_key === 'soem' ? 'selected' : ''}>سوئم / کھنگر</option>
              <option value="rora" ${l.grade_key === 'rora' ? 'selected' : ''}>روڑا / ٹکڑا</option>
            </select>
          </div>
        ` : `<input type="hidden" id="ep-grade" value="kachi">`}
        <div class="form-group"><label class="form-label">تعداد (اینٹیں)</label><input type="number" class="form-control" id="ep-qty" value="${l.quantity}" min="1" required></div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="ep-note" value="${l.note || ''}"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="ep-date" value="${l.entry_date}"></div>
        <button type="submit" class="btn btn-primary btn-block">تبدیلی محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_return') {
    const r = state.cache.sales.returns.find(x => x.id === payload);
    if (!r) return;
    title.textContent = '✏️ مال واپسی ترمیم';
    body.innerHTML = `
      <form onsubmit="submitEditReturn(event, ${r.id})">
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">واپسی تعداد</label><input type="number" class="form-control" id="er-qty" value="${r.quantity}" min="1" required></div>
          <div class="form-group"><label class="form-label">ریٹ فی ہزار</label><input type="number" class="form-control" id="er-rate" value="${r.rate_per_1000}" min="1" required></div>
        </div>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <div class="form-group"><label class="form-label">نقد واپس رقم</label><input type="number" class="form-control" id="er-cash" value="${r.cash_refund}" min="0"></div>
          <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="er-date" value="${r.return_date}"></div>
        </div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="er-note" value="${r.note || ''}"></div>
        <button type="submit" class="btn btn-primary btn-block">تبدیلی محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_worker_tx') {
    const t = state.cache.workers.transactions.find(x => x.id === payload);
    if (!t) return;
    title.textContent = `✏️ مزدور اندراج ترمیم (${t.worker_name})`;
    body.innerHTML = `
      <form onsubmit="submitEditWorkerTx(event, ${t.id})">
        <div class="form-group"><label class="form-label">رقم (روپے)</label><input type="number" class="form-control" id="ewt-amt" value="${t.amount}" min="1" required></div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="ewt-note" value="${t.note || ''}"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="ewt-date" value="${t.tx_date}"></div>
        <button type="submit" class="btn btn-primary btn-block">تبدیلی محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_account_tx') {
    const t = state.cache.accounts.transactions.find(x => x.id === payload);
    if (!t) return;
    title.textContent = `✏️ اکاؤنٹ اندراج ترمیم (${t.account_name})`;
    body.innerHTML = `
      <form onsubmit="submitEditAccountTx(event, ${t.id})">
        <div class="form-group"><label class="form-label">رقم (روپے)</label><input type="number" class="form-control" id="eat-amt" value="${t.amount}" min="1" required></div>
        <div class="form-group"><label class="form-label">نوٹ</label><input type="text" class="form-control" id="eat-note" value="${t.note || ''}"></div>
        <div class="form-group"><label class="form-label">تاریخ</label><input type="date" class="form-control" id="eat-date" value="${t.tx_date}"></div>
        <button type="submit" class="btn btn-primary btn-block">تبدیلی محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'edit_account') {
    const a = state.cache.accounts.accounts.find(x => x.id === payload);
    if (!a) return;
    title.textContent = '✏️ اکاؤنٹ ترمیم';
    body.innerHTML = `
      <form onsubmit="submitEditAccount(event, ${a.id})">
        <div class="form-group"><label class="form-label">نام</label><input type="text" class="form-control" id="ea-name" value="${a.name}" required></div>
        <div class="form-group">
          <label class="form-label">قسم</label>
          <select class="form-control" id="ea-type">
            <option value="cash" ${a.type === 'cash' ? 'selected' : ''}>نقد کیش</option>
            <option value="bank" ${a.type === 'bank' ? 'selected' : ''}>بینک اکاؤنٹ</option>
            <option value="mobile" ${a.type === 'mobile' ? 'selected' : ''}>موبائل والیٹ</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">ابتدائی بیلنس (روپے)</label><input type="number" class="form-control" id="ea-opening" value="${a.opening_balance}" min="0"></div>
        <button type="submit" class="btn btn-primary btn-block">محفوظ کریں</button>
      </form>
    `;
  } else if (kind === 'settings') {
    const d = state.cache.dashboard || await api('dashboard');
    const s = d.settings;
    title.textContent = '⚙️ بھٹہ سیٹنگز';
    body.innerHTML = `
      <form onsubmit="submitSettings(event)">
        <div class="form-group"><label class="form-label">بھٹے کا نام</label><input type="text" class="form-control" id="set-kiln" value="${s.kiln_name}" required></div>
        <div class="form-group"><label class="form-label">مالک کا نام</label><input type="text" class="form-control" id="set-owner" value="${s.owner_name}"></div>
        <div class="form-group"><label class="form-label">فون نمبر</label><input type="tel" class="form-control" id="set-phone" value="${s.phone}"></div>
        <div class="form-group"><label class="form-label">ابتدائی کیش (گلہ)</label><input type="number" class="form-control" id="set-cash" value="${s.opening_cash}"></div>
        <div class="form-group"><label class="form-label">نیا پن کوڈ (4 ہندسے - اگر بدلنا ہو)</label><input type="password" inputmode="numeric" maxlength="6" class="form-control" id="set-pin" value="" placeholder="خالی چھوڑیں اگر پرانا ہی رکھنا ہو"></div>
        <button type="submit" class="btn btn-primary btn-block">سیٹنگز محفوظ کریں</button>
      </form>
    `;
  }

  bd.classList.add('open');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.remove('open');
  document.body.classList.remove('modal-is-open');
}

function toggleSaleCustomer() {
  const isCredit = document.getElementById('s-type').value === 'credit';
  document.getElementById('s-paid-wrap').style.display = isCredit ? 'block' : 'none';
}

function onGradeChange() {
  const sel = document.getElementById('s-grade');
  const opt = sel.options[sel.selectedIndex];
  const rateInput = document.getElementById('s-rate');
  if (opt && opt.dataset.rate && !rateInput.value) {
    rateInput.placeholder = 'موجودہ ریٹ: ' + opt.dataset.rate;
  }
  calcSale();
}

function calcSale() {
  const qty = Number(document.getElementById('s-qty')?.value || 0);
  const rate = Number(document.getElementById('s-rate')?.value || 0);
  const trans = Number(document.getElementById('s-trans')?.value || 0);
  const total = Math.round((qty / 1000) * rate + trans);
  const lbl = document.getElementById('s-total-lbl');
  if (lbl) lbl.textContent = fmtRs(total);
}

async function submitSale(e) {
  e.preventDefault();
  try {
    const res = await api('add_sale', {
      sale_type: document.getElementById('s-type').value,
      customer_id: document.getElementById('s-cust-id').value || null,
      customer_name: document.getElementById('s-cust-name').value,
      grade_key: document.getElementById('s-grade').value,
      quantity: Number(document.getElementById('s-qty').value),
      rate_per_1000: Number(document.getElementById('s-rate').value),
      transport_fee: Number(document.getElementById('s-trans').value || 0),
      paid_amount: Number(document.getElementById('s-paid').value || 0),
      sale_date: document.getElementById('s-date').value,
      vehicle_no: document.getElementById('s-vehicle').value,
      driver_name: document.getElementById('s-driver').value,
      note: document.getElementById('s-note').value
    });
    showToast(res.message);
    closeModal();
    await loadCurrentTab();
    if (res.sale_id) {
      openInvoice(res.sale_id);
    }
  } catch (err) { showToast(err.message, 'error'); }
}

function calcReturn() {
  const qty = Number(document.getElementById('ret-qty')?.value || 0);
  const rate = Number(document.getElementById('ret-rate')?.value || 0);
  const total = Math.round((qty / 1000) * rate);
  const lbl = document.getElementById('ret-total-lbl');
  if (lbl) lbl.textContent = fmtRs(total);
}

async function submitReturn(e, saleId = null) {
  e.preventDefault();
  try {
    const res = await api('add_return', {
      sale_id: saleId,
      customer_id: document.getElementById('ret-cust-id').value || null,
      customer_name: document.getElementById('ret-cust-name').value,
      grade_key: document.getElementById('ret-grade').value,
      quantity: Number(document.getElementById('ret-qty').value),
      rate_per_1000: Number(document.getElementById('ret-rate').value),
      cash_refund: Number(document.getElementById('ret-cash').value || 0),
      return_date: document.getElementById('ret-date').value,
      note: document.getElementById('ret-note').value
    });
    showToast(res.message);
    await loadCurrentTab();
    if (res.return_id) {
      openReceipt('return', res.return_id, 'receipt');
    } else {
      closeModal();
    }
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitExpense(e) {
  e.preventDefault();
  try {
    const res = await api('add_expense', {
      category: document.getElementById('e-cat').value,
      title: document.getElementById('e-title').value,
      amount: Number(document.getElementById('e-amount').value),
      expense_date: document.getElementById('e-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitPayment(e) {
  e.preventDefault();
  try {
    const res = await api('receive_payment', {
      customer_id: Number(document.getElementById('p-cust').value),
      amount: Number(document.getElementById('p-amount').value),
      note: document.getElementById('p-note').value,
      payment_date: document.getElementById('p-date').value
    });
    showToast(res.message);
    await loadCurrentTab();
    if (res.payment_id) {
      openReceipt('payment', res.payment_id, 'receipt');
    } else {
      closeModal();
    }
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitProduction(e) {
  e.preventDefault();
  try {
    const res = await api('add_production', {
      type: document.getElementById('pr-type').value,
      grade_key: document.getElementById('pr-grade').value,
      quantity: Number(document.getElementById('pr-qty').value),
      worker_id: document.getElementById('pr-worker').value || null,
      entry_date: document.getElementById('pr-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitCustomer(e) {
  e.preventDefault();
  try {
    const res = await api('add_customer', {
      name: document.getElementById('c-name').value,
      phone: document.getElementById('c-phone').value,
      address: document.getElementById('c-addr').value,
      opening_balance: Number(document.getElementById('c-opening').value || 0)
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitWorker(e) {
  e.preventDefault();
  try {
    const res = await api('add_worker', {
      name: document.getElementById('w-name').value,
      role: document.getElementById('w-role').value,
      pay_type: document.getElementById('w-ptype').value,
      rate: Number(document.getElementById('w-rate').value),
      phone: document.getElementById('w-phone').value,
      opening_peshgi: Number(document.getElementById('w-opening-peshgi').value || 0),
      opening_earned: Number(document.getElementById('w-opening-earned').value || 0)
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitWorkerTx(e, workerId, txType) {
  e.preventDefault();
  try {
    const res = await api('worker_tx', {
      worker_id: workerId,
      tx_type: txType,
      amount: Number(document.getElementById('wt-amount').value),
      note: document.getElementById('wt-note').value,
      tx_date: document.getElementById('wt-date').value
    });
    showToast(res.message);
    await loadCurrentTab();
    if (res.tx_id && txType !== 'work') {
      openReceipt('worker_tx', res.tx_id, 'receipt');
    } else {
      closeModal();
    }
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitRate(e, gradeKey) {
  e.preventDefault();
  try {
    const res = await api('update_stock_rate', {
      grade_key: gradeKey,
      quantity: Number(document.getElementById('r-qty').value),
      default_rate_per_1000: Number(document.getElementById('r-val').value)
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitAccount(e) {
  e.preventDefault();
  try {
    const res = await api('add_account', {
      name: document.getElementById('ac-name').value,
      type: document.getElementById('ac-type').value,
      opening_balance: Number(document.getElementById('ac-bal').value || 0)
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitAccountTx(e) {
  e.preventDefault();
  try {
    const res = await api('account_tx', {
      account_id: Number(document.getElementById('at-id').value),
      tx_type: document.getElementById('at-type').value,
      amount: Number(document.getElementById('at-amt').value),
      note: document.getElementById('at-note').value,
      tx_date: document.getElementById('at-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitAccountTransfer(e) {
  e.preventDefault();
  try {
    const res = await api('account_transfer', {
      from_id: Number(document.getElementById('tr-from').value),
      to_id: Number(document.getElementById('tr-to').value),
      amount: Number(document.getElementById('tr-amt').value),
      note: document.getElementById('tr-note').value,
      tx_date: document.getElementById('tr-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function deleteEntry(action, id, confirmMsg) {
  if (!confirm(confirmMsg || 'کیا آپ واقعی یہ اندراج حذف کرنا چاہتے ہیں؟')) return;
  try {
    const res = await api(action, { id });
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditSale(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_sale', {
      id,
      sale_type: document.getElementById('es-type').value,
      grade_key: document.getElementById('es-grade').value,
      quantity: Number(document.getElementById('es-qty').value),
      rate_per_1000: Number(document.getElementById('es-rate').value),
      transport_fee: Number(document.getElementById('es-trans').value || 0),
      paid_amount: Number(document.getElementById('es-paid').value || 0),
      sale_date: document.getElementById('es-date').value,
      vehicle_no: document.getElementById('es-vehicle').value,
      driver_name: document.getElementById('es-driver').value,
      note: document.getElementById('es-note').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditCustomer(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_customer', {
      id,
      name: document.getElementById('ec-name').value,
      phone: document.getElementById('ec-phone').value,
      address: document.getElementById('ec-addr').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditWorker(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_worker', {
      id,
      name: document.getElementById('ew-name').value,
      role: document.getElementById('ew-role').value,
      pay_type: document.getElementById('ew-ptype').value,
      rate: Number(document.getElementById('ew-rate').value),
      phone: document.getElementById('ew-phone').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditExpense(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_expense', {
      id,
      category: document.getElementById('ee-cat').value,
      title: document.getElementById('ee-title').value,
      amount: Number(document.getElementById('ee-amt').value),
      expense_date: document.getElementById('ee-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

function onAdjustFieldChange(earned, peshgi) {
  const f = document.getElementById('adj-field').value;
  const cur = f === 'peshgi_balance' ? Number(peshgi) : Number(earned);
  document.getElementById('adj-cur-lbl').textContent = fmtRs(cur);
  const inp = document.getElementById('adj-new');
  inp.dataset.cur = cur;
  calcAdjustDiff();
}

function calcAdjustDiff() {
  const inp = document.getElementById('adj-new');
  if (!inp) return;
  const cur = Number(inp.dataset.cur || 0);
  const nw = inp.value === '' ? cur : Number(inp.value);
  const diff = nw - cur;
  const lbl = document.getElementById('adj-diff-lbl');
  if (lbl) {
    lbl.textContent = (diff >= 0 ? '+' : '-') + fmtRs(Math.abs(diff));
    lbl.style.color = diff >= 0 ? 'var(--green)' : 'var(--red)';
  }
}

async function submitAdjust(e, entityType, entityId) {
  e.preventDefault();
  try {
    const res = await api('adjust_balance', {
      entity_type: entityType,
      entity_id: entityId,
      field_name: document.getElementById('adj-field').value,
      new_balance: Number(document.getElementById('adj-new').value),
      note: document.getElementById('adj-note').value,
      adj_date: document.getElementById('adj-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditProduction(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_production', {
      id,
      grade_key: document.getElementById('ep-grade').value,
      quantity: Number(document.getElementById('ep-qty').value),
      note: document.getElementById('ep-note').value,
      entry_date: document.getElementById('ep-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditReturn(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_return', {
      id,
      quantity: Number(document.getElementById('er-qty').value),
      rate_per_1000: Number(document.getElementById('er-rate').value),
      cash_refund: Number(document.getElementById('er-cash').value || 0),
      note: document.getElementById('er-note').value,
      return_date: document.getElementById('er-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditWorkerTx(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_worker_tx', {
      id,
      amount: Number(document.getElementById('ewt-amt').value),
      note: document.getElementById('ewt-note').value,
      tx_date: document.getElementById('ewt-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditAccountTx(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_account_tx', {
      id,
      amount: Number(document.getElementById('eat-amt').value),
      note: document.getElementById('eat-note').value,
      tx_date: document.getElementById('eat-date').value
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

async function submitEditAccount(e, id) {
  e.preventDefault();
  try {
    const res = await api('edit_account', {
      id,
      name: document.getElementById('ea-name').value,
      type: document.getElementById('ea-type').value,
      opening_balance: Number(document.getElementById('ea-opening').value || 0)
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

/* Dedicated Sale Invoice Page */
async function openInvoice(saleId) {
  try {
    syncUrl({ tab: 'invoice', id: saleId }, true);
    setActiveNav('sales');
    document.getElementById('app-content').innerHTML = renderSkeleton();
    const d = await api('receipt', null, `type=sale&id=${saleId}`);
    const s = d.settings;
    const r = d.record;
    const bricksSubtotal = Math.round((Number(r.quantity) / 1000) * Number(r.rate_per_1000));
    const el = document.getElementById('app-content');

    el.innerHTML = `
      <div class="action-row no-print" style="margin-bottom:12px">
        <button class="btn btn-sm btn-outline" onclick="switchTab('sales')">← فروخت لسٹ پر واپس</button>
        <button class="btn btn-sm btn-primary" onclick="window.print()">🖨️ پرنٹ (A4)</button>
        <button class="btn btn-sm btn-outline" onclick="printThermal()">🧾 تھرمل (80mm)</button>
        <button class="btn btn-sm btn-outline" onclick="openReceipt('sale', ${r.id}, 'gatepass')">🚛 گیٹ پاس</button>
        <button class="btn btn-sm btn-amber" onclick="openModal('return', ${r.id})">↩️ اس بل پر واپسی</button>
        <button class="btn btn-sm btn-outline" onclick="openModal('edit_sale', ${r.id})">✏️ ترمیم</button>
      </div>

      <div class="card print-report-area" style="padding:20px">
        <div class="receipt-header" style="display:flex;justify-content:space-between;align-items:center;text-align:right;flex-wrap:wrap;gap:10px">
          <div>
            <div style="font-size:21px;font-weight:700;color:var(--primary)">${s.kiln_name}</div>
            <div style="font-size:13px;color:var(--muted)">${s.owner_name} • <span class="num" dir="ltr">${s.phone}</span></div>
          </div>
          <div style="text-align:left">
            <div class="receipt-badge" style="font-size:15px">سیل انوائس / بل (SALE INVOICE)</div>
            <div style="font-size:13px;margin-top:4px">بل نمبر: <b class="num">#INV-${String(r.id).padStart(4, '0')}</b></div>
            <div style="font-size:13px">تاریخ: <b class="num">${r.sale_date}</b></div>
          </div>
        </div>

        <div class="grid-2" style="grid-template-columns:1fr 1fr;margin:14px 0;gap:12px">
          <div style="background:var(--bg);padding:10px 12px;border-radius:12px">
            <div style="font-size:12px;color:var(--muted)">خریدار / گاہک:</div>
            <div style="font-weight:700;font-size:16px">${r.customer_name}</div>
            ${r.customer_phone ? `<div class="num" style="font-size:13px">${r.customer_phone}</div>` : ''}
            ${r.customer_address ? `<div style="font-size:12px;color:var(--muted)">${r.customer_address}</div>` : ''}
          </div>
          <div style="background:var(--bg);padding:10px 12px;border-radius:12px">
            <div style="font-size:12px;color:var(--muted)">ترسیل / گیٹ پاس تفصیل:</div>
            <div>گیٹ پاس: <b class="num">${r.gate_pass_no || '---'}</b></div>
            <div>گاڑی / ٹرالی: <b class="num">${r.vehicle_no || '---'}</b></div>
            <div>ڈرائیور: <b>${r.driver_name || '---'}</b></div>
          </div>
        </div>

        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead>
              <tr><th>تفصیل (اینٹ کی قسم)</th><th>تعداد</th><th>ریٹ فی ہزار</th><th>کل رقم</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><b>${r.grade_label}</b></td>
                <td class="num">${fmtNum(r.quantity)}</td>
                <td class="num">${fmtRs(r.rate_per_1000)}</td>
                <td class="num">${fmtRs(bricksSubtotal)}</td>
              </tr>
              ${Number(r.transport_fee) > 0 ? `
                <tr>
                  <td colspan="3">کرایہ / ٹرالی چارجز</td>
                  <td class="num">${fmtRs(r.transport_fee)}</td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>

        <div style="margin-top:14px;max-width:340px;margin-right:auto">
          <div class="receipt-row total"><span>کل قابلِ ادا رقم:</span><span class="num">${fmtRs(r.total_amount)}</span></div>
          <div class="receipt-row"><span>وصول شدہ رقم:</span><span class="num" style="color:var(--green)">${fmtRs(r.paid_amount)}</span></div>
          <div class="receipt-row"><span>بقایا ادھار:</span><span class="num" style="color:var(--red)">${fmtRs(r.due_amount)}</span></div>
        </div>

        ${r.note ? `<div style="margin-top:10px;font-size:13px;color:var(--muted)">نوٹ: ${r.note}</div>` : ''}

        <div class="receipt-sign">
          <span>دستخط گاہک</span>
          <span>دستخط منشی / مالک</span>
        </div>
      </div>
    `;
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* End-of-Day Closing Report Page */
async function openDailyReport(dt = todayStr()) {
  try {
    syncUrl({ tab: 'daily_report', date: dt }, true);
    setActiveNav('dashboard');
    document.getElementById('app-content').innerHTML = renderSkeleton();
    const d = await api('daily_report', null, `date=${encodeURIComponent(dt)}`);
    const s = d.settings;
    const sum = d.summary;
    const el = document.getElementById('app-content');

    el.innerHTML = `
      <div class="card no-print" style="margin-bottom:12px">
        <div style="display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:10px">
          <div>
            <label class="form-label">رپورٹ کی تاریخ منتخب کریں</label>
            <input type="date" class="form-control" id="eod-date" value="${d.date}" onchange="openDailyReport(this.value)">
          </div>
          <div class="action-row">
            <button class="btn btn-sm btn-outline" onclick="switchTab('dashboard')">← ہوم پر واپس</button>
            <button class="btn btn-sm btn-outline" onclick="openDailyReport(todayStr())">آج</button>
            <button class="btn btn-sm btn-green" onclick="window.print()">🖨️ پرنٹ (A4)</button>
            <button class="btn btn-sm btn-outline" onclick="printThermal()">🧾 تھرمل (80mm)</button>
          </div>
        </div>
      </div>

      <div class="card print-report-area eod-sheet" style="padding:18px">
        <div class="receipt-header">
          <div style="font-size:20px;font-weight:700;color:var(--primary)">${s.kiln_name}</div>
          <div style="font-size:13px;color:var(--muted)">${s.owner_name} • <span class="num" dir="ltr">${s.phone}</span></div>
          <div class="receipt-badge" style="font-size:14px">روزانہ اختتامی رپورٹ (دن کا مکمل حساب) • <span class="num">${d.date}</span></div>
        </div>

        <div class="grid-2" style="margin:14px 0">
          <div class="card stat-card green"><span class="stat-label">آج کی کل نقد آمدن</span><span class="stat-value num">${fmtRs(sum.cash_in)}</span></div>
          <div class="card stat-card red"><span class="stat-label">آج کا کل نقد خرچہ</span><span class="stat-value num">${fmtRs(sum.cash_out)}</span></div>
          <div class="card stat-card ${sum.net_cash >= 0 ? 'green' : 'red'}"><span class="stat-label">آج کی صافی نقد بچت</span><span class="stat-value num">${fmtRs(sum.net_cash)}</span></div>
          <div class="card stat-card amber"><span class="stat-label">آج کا نیا ادھار (وصول ہونا باقی)</span><span class="stat-value num">${fmtRs(sum.sales_due)}</span></div>
        </div>

        <div class="eod-sec-title">1. آج کی اینٹ فروخت</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>گاہک</th><th>قسم</th><th class="num">تعداد</th><th class="num">کل بل</th><th class="num">نقد ملا</th><th class="num">باقی ادھار</th></tr></thead>
            <tbody>
              ${d.sales.length ? d.sales.map(x => `
                <tr>
                  <td>${x.customer_name}</td>
                  <td>${x.grade_label}</td>
                  <td class="num">${fmtNum(x.quantity)}</td>
                  <td class="num">${fmtRs(x.total_amount)}</td>
                  <td class="num" style="color:var(--green)">${fmtRs(x.paid_amount)}</td>
                  <td class="num" style="color:var(--red)">${fmtRs(x.due_amount)}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align:center">آج کوئی فروخت نہیں ہوئی</td></tr>'}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2"><b>کل میزان (فروخت)</b></td>
                <td class="num"><b>${fmtNum(sum.sales_qty)}</b></td>
                <td class="num"><b>${fmtRs(sum.sales_total)}</b></td>
                <td class="num"><b>${fmtRs(sum.sales_cash)}</b></td>
                <td class="num"><b>${fmtRs(sum.sales_due)}</b></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="eod-sec-title">2. آج کی ادھار وصولی</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>گاہک</th><th>تفصیل</th><th class="num">رقم وصولی</th></tr></thead>
            <tbody>
              ${d.payments.length ? d.payments.map(p => `<tr><td>${p.customer_name}</td><td>${p.note || '-'}</td><td class="num" style="color:var(--green)">${fmtRs(p.amount)}</td></tr>`).join('') : '<tr><td colspan="3" style="text-align:center">آج کوئی ادھار وصولی نہیں ہوئی</td></tr>'}
            </tbody>
            <tfoot>
              <tr><td colspan="2"><b>کل وصولی</b></td><td class="num"><b>${fmtRs(sum.payments_total)}</b></td></tr>
            </tfoot>
          </table>
        </div>

        <div class="eod-sec-title">3. آج کے اخراجات</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>قسم</th><th>تفصیل</th><th class="num">رقم</th></tr></thead>
            <tbody>
              ${d.expenses.length ? d.expenses.map(e => `<tr><td>${e.category}</td><td>${e.title}</td><td class="num" style="color:var(--red)">${fmtRs(e.amount)}</td></tr>`).join('') : '<tr><td colspan="3" style="text-align:center">آج کوئی خرچہ نہیں ہوا</td></tr>'}
            </tbody>
            <tfoot>
              <tr><td colspan="2"><b>کل اخراجات</b></td><td class="num"><b>${fmtRs(sum.expenses_total)}</b></td></tr>
            </tfoot>
          </table>
        </div>

        <div class="eod-sec-title">4. آج کا مزدور حساب</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>مزدور</th><th>قسم</th><th>تفصیل</th><th class="num">رقم</th></tr></thead>
            <tbody>
              ${d.worker_tx.length ? d.worker_tx.map(w => `
                <tr>
                  <td>${w.worker_name}</td>
                  <td>${w.tx_type === 'peshgi' ? 'پیشگی' : w.tx_type === 'salary_paid' ? 'تنخواہ ادا' : 'کام'}</td>
                  <td>${w.note || '-'}</td>
                  <td class="num">${fmtRs(w.amount)}</td>
                </tr>
              `).join('') : '<tr><td colspan="4" style="text-align:center">آج مزدور کا کوئی اندراج نہیں ہوا</td></tr>'}
            </tbody>
            <tfoot>
              <tr><td colspan="3"><b>کل نقد ادائیگی (پیشگی / تنخواہ)</b></td><td class="num"><b>${fmtRs(sum.labor_cash_out)}</b></td></tr>
            </tfoot>
          </table>
        </div>

        <div class="eod-sec-title">5. آج کی پیداوار / نکاسی و مال واپسی</div>
        <div class="khata-table-wrap">
          <table class="khata-table">
            <thead><tr><th>کام / واپسی</th><th>تفصیل</th><th>تعداد</th></tr></thead>
            <tbody>
              ${d.production.map(p => `<tr><td>${p.type === 'pather' ? '🧱 کچی اینٹ' : '🔥 نکاسی (' + p.grade_label + ')'}</td><td>${p.worker_name || '-'}</td><td class="num">+${fmtNum(p.quantity)}</td></tr>`).join('')}
              ${d.returns.map(r => `<tr><td>↩️ مال واپسی (${r.grade_label})</td><td>${r.customer_name}</td><td class="num">${fmtNum(r.quantity)} (${fmtRs(r.total_amount)})</td></tr>`).join('')}
              ${(!d.production.length && !d.returns.length) ? '<tr><td colspan="3" style="text-align:center">آج کوئی پیداوار یا واپسی نہیں ہوئی</td></tr>' : ''}
            </tbody>
          </table>
        </div>

        <div class="receipt-sign">
          <span>دستخط منشی</span>
          <span>دستخط مالک</span>
        </div>
      </div>
    `;
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function submitSettings(e) {
  e.preventDefault();
  try {
    const res = await api('update_settings', {
      kiln_name: document.getElementById('set-kiln').value,
      owner_name: document.getElementById('set-owner').value,
      phone: document.getElementById('set-phone').value,
      opening_cash: Number(document.getElementById('set-cash').value),
      pin_code: document.getElementById('set-pin')?.value || ''
    });
    closeModal();
    showToast(res.message);
    loadCurrentTab();
  } catch (err) { showToast(err.message, 'error'); }
}

/* PIN Auth Flow */
function showPinScreen() {
  state.authenticated = false;
  state.pinBuffer = '';
  renderPinDots();
  document.getElementById('pin-error').textContent = '';
  document.getElementById('pin-screen').style.display = 'flex';
  document.getElementById('app-shell').style.display = 'none';
}

function restoreFromUrl() {
  const sp = new URLSearchParams(window.location.search);
  const urlTab = sp.get('tab') || 'dashboard';
  const urlSub = sp.get('sub');

  if (urlTab === 'invoice' && sp.get('id')) {
    openInvoice(Number(sp.get('id')));
    return;
  }
  if (urlTab === 'daily_report') {
    openDailyReport(sp.get('date') || todayStr());
    return;
  }

  const validTabs = ['dashboard', 'sales', 'production', 'workers', 'accounts'];
  const tab = validTabs.includes(urlTab) ? urlTab : 'dashboard';
  state.tab = tab;
  if (urlSub && state.subTab[tab] !== undefined) {
    state.subTab[tab] = urlSub;
  }
  setActiveNav(tab);
  loadCurrentTab();
}

function showAppShell() {
  state.authenticated = true;
  document.getElementById('pin-screen').style.display = 'none';
  document.getElementById('app-shell').style.display = 'flex';
  restoreFromUrl();
}

window.addEventListener('popstate', () => {
  if (state.authenticated) {
    restoreFromUrl();
  }
});

function renderPinDots() {
  const dots = document.querySelectorAll('#pin-dots span');
  dots.forEach((d, idx) => d.classList.toggle('filled', idx < state.pinBuffer.length));
}

function pinKey(k) {
  if (state.pinBuffer.length >= 4) return;
  state.pinBuffer += k;
  document.getElementById('pin-error').textContent = '';
  renderPinDots();
  if (state.pinBuffer.length === 4) {
    verifyPin(state.pinBuffer);
  }
}

function pinBack() {
  state.pinBuffer = state.pinBuffer.slice(0, -1);
  renderPinDots();
}

function pinClear() {
  state.pinBuffer = '';
  document.getElementById('pin-error').textContent = '';
  renderPinDots();
}

async function verifyPin(pin) {
  try {
    const res = await api('login_pin', { pin });
    showToast(res.message);
    showAppShell();
  } catch (err) {
    document.getElementById('pin-error').textContent = err.message;
    state.pinBuffer = '';
    renderPinDots();
  }
}

async function logoutPin() {
  await api('logout_pin', {});
  showPinScreen();
}

document.addEventListener('keydown', (e) => {
  if (document.getElementById('pin-screen').style.display !== 'flex') return;
  if (/^\d$/.test(e.key)) pinKey(e.key);
  else if (e.key === 'Backspace') pinBack();
});

async function initAuth() {
  try {
    const res = await api('check_auth');
    if (res.settings?.kiln_name) {
      document.getElementById('pin-kiln-name').textContent = res.settings.kiln_name;
    }
    if (res.authenticated) {
      showAppShell();
    } else {
      showPinScreen();
    }
  } catch {
    showPinScreen();
  }
}

initAuth();
