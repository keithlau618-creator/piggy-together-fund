const DEFAULT_BUDGETS = [
  { name: 'Groceries', budget: 280, icon: '🥬' },
  { name: '外出吃饭', budget: 400, icon: '🍜' },
  { name: '租金', budget: 880, icon: '🏠' },
  { name: '冷气', budget: 50, icon: '❄️' },
  { name: 'Entertainment', budget: 200, icon: '🎟️' },
  { name: '车油', budget: 150, icon: '⛽' }
];
const WEEKLY_TRACKED = new Set(['Groceries', '外出吃饭', 'Entertainment', '车油']);
const KEY = 'yi-qi-yong-fund-v1';
let state = loadState();
let selectedMonth = '2026-12';
let showAllTransactions = false;
let lastRenderedBalance = null;

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.transactions) && Array.isArray(saved.categories)) {
      const updated = applyDefaultBudgetsIfBlank(saved);
      if (updated !== saved) localStorage.setItem(KEY, JSON.stringify(updated));
      return updated;
    }
  } catch (_) {}
  return { categories: DEFAULT_BUDGETS.map(x => ({ ...x })), transactions: [] };
}
function applyDefaultBudgetsIfBlank(source) {
  if (!Array.isArray(source?.categories) || source.categories.some(category => Number(category.budget) > 0)) return source;
  return { ...source, categories: source.categories.map(category => {
    const defaultCategory = DEFAULT_BUDGETS.find(item => item.name === category.name);
    return defaultCategory ? { ...category, budget: defaultCategory.budget } : category;
  }) };
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); render(); window.FundSync?.push(state); }
function money(n, decimals = 0) { return 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }); }
function monthName(ym) { const [y, m] = ym.split('-').map(Number); return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(new Date(y, m - 1, 1)); }
function totalBudget() { return state.categories.reduce((s, c) => s + Number(c.budget), 0); }
function amountOf(t) { return Number(t.amount); }
function currentBalance() { return state.transactions.reduce((s, t) => s + (t.type === 'income' ? amountOf(t) : -amountOf(t)), 0); }
function thisMonthTransactions() { return state.transactions.filter(t => t.date.slice(0, 7) === selectedMonth).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt); }
function spentInMonth() { return thisMonthTransactions().filter(t => t.type === 'expense').reduce((s, t) => s + amountOf(t), 0); }
function weekKey(dateString) {
  const d = new Date(`${dateString}T12:00:00Z`);
  const weekday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - weekday);
  return d.toISOString().slice(0, 10);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function animateMoney(node, target, decimals = 0) {
  const current = Number(String(node.textContent).replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(current)) { node.textContent = money(target, decimals); return; }
  if (Math.abs(current - target) < 0.005) { node.textContent = money(target, decimals); return; }
  const start = performance.now();
  const from = current;
  const duration = 420;
  function frame(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    node.textContent = money(from + (target - from) * eased, decimals);
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
function haptic(pattern = 12) { if (navigator.vibrate) navigator.vibrate(pattern); }
let toastTimer;
function showToast(message) {
  document.getElementById('toastMessage').textContent = message;
  const toast = document.getElementById('toast');
  toast.classList.remove('show');
  requestAnimationFrame(() => toast.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1900);
}
function askBudgetWarning(message) {
  const dialog = document.getElementById('warningDialog');
  document.getElementById('warningMessage').textContent = message;
  dialog.classList.remove('shake');
  dialog.showModal();
  requestAnimationFrame(() => dialog.classList.add('shake'));
  haptic([18, 35, 18]);
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'continue'), { once: true }));
}

function render() {
  const budget = totalBudget();
  const balance = currentBalance();
  const spent = spentInMonth();
  document.getElementById('monthLabel').textContent = monthName(selectedMonth);
  document.getElementById('monthInput').value = selectedMonth;
  const balanceNode = document.getElementById('balance');
  animateMoney(balanceNode, balance, 2);
  if (lastRenderedBalance !== null && lastRenderedBalance !== balance) {
    balanceNode.classList.remove('bump');
    requestAnimationFrame(() => balanceNode.classList.add('bump'));
  }
  lastRenderedBalance = balance;
  animateMoney(document.getElementById('budgetTotal'), budget);
  animateMoney(document.getElementById('spentTotal'), spent);
  animateMoney(document.getElementById('remainingBudget'), budget - spent);
  document.getElementById('suggestedContribution').innerHTML = `${money(Math.max(0, budget - balance))} <small>合计</small>`;
  document.getElementById('contributionHint').textContent = budget === 0 ? '首次连接后，请先在预算设置里填入每月类别额度' : balance >= budget ? '现有余额足以覆盖下月预算，不用再投入' : `结转余额已扣除 · 平分后每人建议 ${money(Math.max(0, budget - balance) / 2, 2)}`;
  document.getElementById('categoryList').innerHTML = state.categories.map(c => {
    const used = thisMonthTransactions().filter(t => t.type === 'expense' && t.category === c.name).reduce((s, t) => s + amountOf(t), 0);
    const left = Number(c.budget) - used;
    const pct = Number(c.budget) > 0 ? Math.min(100, used / Number(c.budget) * 100) : (used > 0 ? 100 : 0);
    let weekly = '';
    if (c.name === 'Groceries') {
      const referenceDate = selectedMonth === new Date().toISOString().slice(0, 7) ? today() : `${selectedMonth}-01`;
      const key = weekKey(referenceDate);
      const weeklyUsed = thisMonthTransactions().filter(t => t.type === 'expense' && t.category === c.name && weekKey(t.date) === key).reduce((s, t) => s + amountOf(t), 0);
      const weeklyLimit = Number(c.budget) / 4;
      const weeklyLeft = weeklyLimit - weeklyUsed;
      weekly = ` · 本周 ${money(weeklyUsed)} / ${money(weeklyLimit, weeklyLimit % 1 ? 2 : 0)}（余 ${money(weeklyLeft, weeklyLeft % 1 ? 2 : 0)}）`;
    } else if (WEEKLY_TRACKED.has(c.name)) {
      const referenceDate = selectedMonth === new Date().toISOString().slice(0, 7) ? today() : `${selectedMonth}-01`;
      const key = weekKey(referenceDate);
      const weeklyUsed = thisMonthTransactions().filter(t => t.type === 'expense' && t.category === c.name && weekKey(t.date) === key).reduce((s, t) => s + amountOf(t), 0);
      const weeklyLimit = Number(c.budget) / 4;
      const weeklyLeft = weeklyLimit - weeklyUsed;
      weekly = ` · 本周 ${money(weeklyUsed)} / ${money(weeklyLimit, weeklyLimit % 1 ? 2 : 0)}（余 ${money(weeklyLeft, weeklyLeft % 1 ? 2 : 0)}）`;
    }
    return `<button class="category" type="button" data-expense-category="${escapeHtml(c.name)}" aria-label="记录${escapeHtml(c.name)}开销"><span class="cat-top"><span class="cat-icon">${escapeHtml(c.icon || '•')}</span><span class="cat-main"><span class="cat-name">${escapeHtml(c.name)}</span><span class="cat-spend">${money(used)} 已使用${weekly}</span></span><span class="cat-remaining">${money(left)}<small>剩余 / ${money(c.budget)}</small></span></span><span class="bar"><span class="${left < 0 ? 'over' : ''}" style="width:${pct}%"></span></span></button>`;
  }).join('');
  const items = thisMonthTransactions();
  document.getElementById('transactions').innerHTML = items.length ? (showAllTransactions ? items : items.slice(0, 8)).map(t => {
    const isIncome = t.type === 'income';
    const category = state.categories.find(c => c.name === t.category);
    const icon = isIncome ? '↗' : (category?.icon || '•');
    const date = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(`${t.date}T12:00:00`));
    return `<div class="transaction"><div class="transaction-icon">${icon}</div><div class="transaction-info"><div class="transaction-title">${escapeHtml(t.note || (isIncome ? `${t.payer}投入` : t.category))}</div><div class="transaction-meta">${date} · ${escapeHtml(t.payer || '共同基金')}${!isIncome ? ` · ${escapeHtml(t.category)}` : ''}</div></div><div class="transaction-amount ${isIncome ? 'income' : ''}">${isIncome ? '+' : '−'}${money(amountOf(t), 2)}</div><button class="transaction-delete" type="button" data-delete-transaction="${escapeHtml(t.id)}" aria-label="删除这笔记录" title="删除这笔记录">×</button></div>`;
  }).join('') : '<div class="empty">还没有本月记录。投入或花费后，会显示在这里。</div>';
  document.getElementById('seeAll').textContent = showAllTransactions ? '收起' : '查看全部';
  document.getElementById('expenseCategory').innerHTML = state.categories.map(c => `<option>${escapeHtml(c.name)}</option>`).join('');
}

function today() { return new Date().toISOString().slice(0, 10); }
function transactionDate() {
  const actualMonth = new Date().toISOString().slice(0, 7);
  return selectedMonth === actualMonth ? today() : `${selectedMonth}-01`;
}
function addTransaction(type, amount, category, payer, date, note = '') {
  state.transactions.push({ id: crypto.randomUUID(), type, amount: Number(amount), category, payer, note: note.trim(), date, createdAt: Date.now() });
  save();
}
function openExpenseDialog(categoryName = '') {
  const dialog = document.getElementById('expenseDialog');
  if (dialog.open) return;
  const categorySelect = document.getElementById('expenseCategory');
  document.getElementById('expenseAmount').value = '';
  document.getElementById('expenseNote').value = '';
  document.getElementById('expenseDate').value = transactionDate();
  document.getElementById('expensePayer').selectedIndex = 0;
  if (categoryName && state.categories.some(category => category.name === categoryName)) categorySelect.value = categoryName;
  dialog.showModal();
}

document.getElementById('monthInput').addEventListener('change', e => { if (e.target.value) { selectedMonth = e.target.value; render(); } });
document.getElementById('addExpense').addEventListener('click', () => openExpenseDialog());
document.getElementById('categoryList').addEventListener('click', event => {
  const categoryButton = event.target.closest('[data-expense-category]');
  if (categoryButton) openExpenseDialog(categoryButton.dataset.expenseCategory);
});
document.getElementById('addMoney').addEventListener('click', event => {
  event.preventDefault();
  const dialog = document.getElementById('incomeDialog');
  if (dialog.open) return;
  document.getElementById('incomeDate').value = transactionDate();
  dialog.showModal();
  requestAnimationFrame(() => document.getElementById('incomeAmount').focus({ preventScroll: true }));
});
document.getElementById('settingsButton').addEventListener('click', openSettings);
document.getElementById('seeAll').addEventListener('click', () => { showAllTransactions = !showAllTransactions; render(); });
document.getElementById('transactions').addEventListener('click', event => {
  const button = event.target.closest('[data-delete-transaction]');
  if (!button) return;
  const transaction = state.transactions.find(item => item.id === button.dataset.deleteTransaction);
  if (!transaction) return;
  const label = transaction.type === 'income' ? `${transaction.payer}投入` : `${transaction.category}开销`;
  if (!window.confirm(`确定删除「${label}」${money(amountOf(transaction), 2)} 这笔记录吗？`)) return;
  state.transactions = state.transactions.filter(item => item.id !== transaction.id);
  save();
  haptic();
  showToast('这笔记录已删除');
});
document.getElementById('syncButton').addEventListener('click', () => {
  try {
    const saved = JSON.parse(localStorage.getItem('yi-qi-yong-sync-config-v1') || 'null');
    document.getElementById('syncUrl').value = saved?.url || window.FundSync.defaults.url;
    document.getElementById('syncKey').value = saved?.anonKey || window.FundSync.defaults.anonKey;
    document.getElementById('syncEmail').value = saved?.email || '';
  } catch (_) {}
  document.getElementById('syncDialog').showModal();
});
document.getElementById('syncForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (e.submitter?.value === 'cancel') return document.getElementById('syncDialog').close();
  const submit = e.submitter;
  submit.disabled = true; submit.textContent = '正在连接…';
  try {
    await window.FundSync.connect({ url: document.getElementById('syncUrl').value, anonKey: document.getElementById('syncKey').value, email: document.getElementById('syncEmail').value, password: document.getElementById('syncPassword').value }, state);
    document.getElementById('syncPassword').value = '';
    document.getElementById('syncDialog').close();
  } catch (error) {
    alert(`连接失败：${error.message || error}`);
  } finally { submit.disabled = false; submit.textContent = '连接并同步'; }
});
document.getElementById('disconnectSync').addEventListener('click', async () => { await window.FundSync.disconnect(); document.getElementById('syncDialog').close(); });

document.getElementById('expenseForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (e.submitter?.value === 'cancel') return document.getElementById('expenseDialog').close();
  const amount = Number(document.getElementById('expenseAmount').value);
  if (!amount || amount <= 0) return;
  const cat = document.getElementById('expenseCategory').value;
  const used = thisMonthTransactions().filter(t => t.type === 'expense' && t.category === cat).reduce((s, t) => s + amountOf(t), 0);
  const cap = Number(state.categories.find(c => c.name === cat)?.budget || 0);
  const warnings = [];
  if (WEEKLY_TRACKED.has(cat)) {
    const date = document.getElementById('expenseDate').value || transactionDate();
    const weeklyUsed = thisMonthTransactions().filter(t => t.type === 'expense' && t.category === cat && weekKey(t.date) === weekKey(date)).reduce((s, t) => s + amountOf(t), 0);
    const weeklyLimit = cap / 4;
    if (weeklyUsed + amount > weeklyLimit) warnings.push(`${cat} 本周会超过参考额度 ${money(weeklyLimit, weeklyLimit % 1 ? 2 : 0)}（预计本周 ${money(weeklyUsed + amount)}）`);
  }
  if (used + amount > cap) warnings.push(`${cat} 会超过本月预算 ${money(cap)}（预计 ${money(used + amount)}）`);
  if (amount > currentBalance()) warnings.push('这笔开销会让共同基金余额变成负数');
  const warning = warnings.length ? `${warnings.join('；')}。仍要记录吗？` : '';
  if (warning && !(await askBudgetWarning(warning))) return;
  addTransaction('expense', amount, cat, document.getElementById('expensePayer').value, document.getElementById('expenseDate').value || transactionDate(), document.getElementById('expenseNote').value);
  e.target.reset(); document.getElementById('expenseDialog').close();
  haptic(); showToast('共同开销已记下');
});
document.getElementById('incomeForm').addEventListener('submit', e => {
  e.preventDefault();
  if (e.submitter?.value === 'cancel') return document.getElementById('incomeDialog').close();
  const amount = Number(document.getElementById('incomeAmount').value);
  if (!amount || amount <= 0) return;
  addTransaction('income', amount, '', document.getElementById('incomePayer').value, document.getElementById('incomeDate').value || transactionDate());
  e.target.reset(); document.getElementById('incomeDialog').close();
  haptic(); showToast('投入已记下');
});

function openSettings() {
  document.getElementById('budgetFields').innerHTML = state.categories.map((c, i) => `<label class="budget-row"><span>${escapeHtml(c.icon || '')} ${escapeHtml(c.name)}</span><input type="number" min="0" step="1" data-index="${i}" value="${Number(c.budget)}"></label>`).join('');
  const update = () => {
    const n = [...document.querySelectorAll('#budgetFields input')].reduce((s, i) => s + Number(i.value || 0), 0);
    document.getElementById('settingsTotal').textContent = money(n);
  };
  document.querySelectorAll('#budgetFields input').forEach(i => i.addEventListener('input', update));
  update(); document.getElementById('settingsDialog').showModal();
}
document.getElementById('settingsForm').addEventListener('submit', e => {
  e.preventDefault();
  if (e.submitter?.value === 'cancel') return document.getElementById('settingsDialog').close();
  document.querySelectorAll('#budgetFields input').forEach(input => { state.categories[Number(input.dataset.index)].budget = Number(input.value || 0); });
  save(); document.getElementById('settingsDialog').close(); showToast('预算更新好了');
});
render();
const splash = document.getElementById('splash');
const hideSplash = () => {
  if (!splash.classList.contains('show')) return;
  splash.classList.add('leaving');
  splash.classList.remove('show');
  document.querySelector('main').inert = false;
  sessionStorage.setItem('yi-qi-yong-splash-seen', '1');
  setTimeout(() => { splash.hidden = true; }, 460);
};
if (!sessionStorage.getItem('yi-qi-yong-splash-seen')) {
  splash.classList.add('show');
  document.querySelector('main').inert = true;
  document.getElementById('enterApp').addEventListener('click', () => { haptic(); hideSplash(); });
  setTimeout(hideSplash, 3200);
} else {
  splash.hidden = true;
}
window.FundSync.setCallbacks({
  onRemoteState: remote => window.dispatchEvent(new CustomEvent('fund-sync-state', { detail: remote })),
  onStatus: (label, connected) => {
    document.getElementById('syncLabel').textContent = label;
    document.querySelector('.sync-light').classList.toggle('connected', connected);
  }
});
window.FundSync.restore(state).catch(() => window.FundSync.status('同步暂时离线', false));
window.FundSync.prepareRecovery().then(result => {
  if (result.recovery) document.getElementById('recoveryDialog').showModal();
  else if (result.invalid) document.getElementById('recoveryErrorDialog').showModal();
}).catch(() => document.getElementById('recoveryErrorDialog').showModal());
document.getElementById('recoveryForm').addEventListener('submit', async event => {
  event.preventDefault();
  const password = document.getElementById('recoveryPassword').value;
  const confirm = document.getElementById('recoveryPasswordConfirm').value;
  if (password !== confirm) return alert('两次输入的密码不一样，请再检查一次。');
  const button = event.submitter;
  button.disabled = true; button.textContent = '正在更新…';
  try {
    await window.FundSync.updatePassword(password);
    document.getElementById('recoveryDialog').close();
    showToast('密码更新好了');
  } catch (error) {
    alert(`更新失败：${error.message || error}`);
  } finally { button.disabled = false; button.textContent = '更新密码'; }
});
window.addEventListener('fund-sync-state', event => {
  const remote = applyDefaultBudgetsIfBlank(event.detail);
  if (!remote || !Array.isArray(remote.categories) || !Array.isArray(remote.transactions)) return;
  state = remote;
  localStorage.setItem(KEY, JSON.stringify(state));
  render();
  if (remote !== event.detail) window.FundSync?.push(state);
});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
document.addEventListener('pointerdown', event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  button.classList.add('ripple-target');
  const rect = button.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 1.6;
  const wave = document.createElement('span');
  wave.className = 'ripple-wave';
  wave.style.width = `${size}px`; wave.style.height = `${size}px`;
  wave.style.left = `${event.clientX - rect.left - size / 2}px`;
  wave.style.top = `${event.clientY - rect.top - size / 2}px`;
  button.append(wave);
  wave.addEventListener('animationend', () => wave.remove(), { once: true });
});

