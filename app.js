'use strict';

const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SETTINGS_KEY = 'kakeibo-pwa-settings-v1';
const FILE_KEY = 'kakeibo-pwa-selected-file-v1';
const CACHE_KEY = 'kakeibo-pwa-summary-cache-v1';
const PRIVACY_KEY = 'kakeibo-pwa-privacy-mode-v1';

const state = {
  accessToken: null,
  tokenExpiresAt: 0,
  tokenClient: null,
  pickerReady: false,
  currentSource: 'dummy',
};

const elements = Object.fromEntries([
  'periodLabel', 'sourceBadge', 'allowanceRemaining', 'allowanceProgress',
  'allowanceDetail', 'balance', 'incomeExpense', 'generatedAt', 'categoryList',
  'status', 'refreshButton', 'pickButton', 'dummyButton', 'privacyButton', 'settingsButton',
  'settingsDialog', 'settingsForm', 'clientId', 'apiKey', 'appId',
].map((id) => [id, document.getElementById(id)]));

function yen(value) {
  if (value === null || value === undefined) return '未入力';
  return `${value < 0 ? '-' : ''}¥${Math.abs(value).toLocaleString('ja-JP')}`;
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00+09:00`);
  return new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric' }).format(date);
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('ja-JP', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle('error', isError);
}

function setBusy(busy) {
  for (const button of [elements.refreshButton, elements.pickButton, elements.dummyButton]) {
    button.disabled = busy;
  }
}

function loadJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getSettings() {
  return loadJson(SETTINGS_KEY) || { clientId: '', apiKey: '', appId: '' };
}

function requireSettings() {
  const settings = getSettings();
  if (!settings.clientId || !settings.apiKey || !settings.appId) {
    openSettings();
    throw new Error('先にGoogle接続設定を入力してください');
  }
  return settings;
}

function render(snapshot, sourceLabel) {
  const errors = window.KakeiboSnapshot.validateSnapshot(snapshot);
  if (errors.length) throw new Error(errors.join(' / '));

  const period = snapshot.current_period;
  const allowance = period.allowance;
  elements.periodLabel.textContent = `${formatDate(period.start)} 〜 ${formatDate(period.end)}`;
  elements.sourceBadge.textContent = sourceLabel;
  elements.allowanceRemaining.textContent = yen(allowance.remaining_jpy);
  elements.allowanceProgress.style.width = `${window.KakeiboSnapshot.allowanceUsagePercent(allowance)}%`;
  elements.allowanceDetail.textContent = allowance.remaining_jpy === null
    ? '給与が未入力のため、小遣い予算は未確定です'
    : `使用率 ${Math.round(window.KakeiboSnapshot.allowanceUsagePercent(allowance))}%`;
  const balance = period.balance_jpy ?? (period.income_jpy - period.expense_jpy);
  elements.balance.textContent = yen(balance);
  elements.incomeExpense.textContent = `支出 ${yen(period.expense_jpy)} · うち小遣い ${yen(period.personal_jpy)}`;
  elements.generatedAt.textContent = `生成 ${formatDateTime(snapshot.generated_at)}`;

  const transactionsByCategory = new Map();
  for (const transaction of period.transactions) {
    const list = transactionsByCategory.get(transaction.category) || [];
    list.push(transaction);
    transactionsByCategory.set(transaction.category, list);
  }

  elements.categoryList.replaceChildren();
  const categories = [...period.categories].sort((a, b) => b.amount_jpy - a.amount_jpy);
  if (!categories.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'カテゴリ集計はまだありません';
    elements.categoryList.append(empty);
    return;
  }

  for (const category of categories) {
    const details = document.createElement('details');
    details.className = 'category';
    const summary = document.createElement('summary');
    const nameWrap = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'category-name';
    name.textContent = category.name;
    const meta = document.createElement('span');
    meta.className = 'category-meta';
    meta.textContent = category.personal_jpy > 0
      ? `うち小遣い ${yen(category.personal_jpy)}`
      : '家計枠';
    nameWrap.append(name, meta);
    const amount = document.createElement('span');
    amount.className = 'category-amount';
    amount.textContent = yen(category.amount_jpy);
    summary.append(nameWrap, amount);
    details.append(summary);

    const list = document.createElement('div');
    list.className = 'transactions';
    const transactions = transactionsByCategory.get(category.name) || [];
    if (!transactions.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = snapshot.cache_summary_only
        ? '明細はキャッシュしていません。更新すると表示します。'
        : 'このカテゴリの明細サンプルはありません';
      list.append(empty);
    }
    for (const transaction of transactions) {
      const row = document.createElement('div');
      row.className = 'transaction';
      const left = document.createElement('div');
      const merchant = document.createElement('strong');
      merchant.textContent = transaction.merchant;
      left.append(merchant);
      if (transaction.budget_scope === 'personal') {
        const tag = document.createElement('span');
        tag.className = 'personal-tag';
        tag.textContent = '小遣い';
        left.append(tag);
      }
      const small = document.createElement('small');
      const itemText = Array.isArray(transaction.items) && transaction.items.length
        ? ` · ${transaction.items.map((item) => item.name).join('、')}`
        : '';
      small.textContent = `${formatDate(transaction.date)} · ${transaction.payment_method || '支払方法未確認'}${itemText}`;
      left.append(small);
      const txAmount = document.createElement('strong');
      txAmount.textContent = yen(transaction.amount_jpy);
      row.append(left, txAmount);
      list.append(row);
    }
    details.append(list);
    elements.categoryList.append(details);
  }
}

async function loadDummy() {
  setBusy(true);
  try {
    const response = await fetch('./dummy-snapshot.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('ダミースナップショットを読めませんでした');
    const snapshot = await response.json();
    state.currentSource = 'dummy';
    render(snapshot, 'ダミーデータ');
    setStatus('架空データで表示しています。本番データには接続していません。');
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

function waitForGoogleLibraries() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (window.google?.accounts?.oauth2 && window.gapi) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > 10000) {
        clearInterval(timer);
        reject(new Error('Googleの認証ライブラリを読み込めませんでした'));
      }
    }, 100);
  });
}

async function ensureTokenClient() {
  const settings = requireSettings();
  await waitForGoogleLibraries();
  if (!state.tokenClient || state.tokenClientClientId !== settings.clientId) {
    state.tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: settings.clientId,
      scope: DRIVE_FILE_SCOPE,
      callback: () => {},
      error_callback: () => {},
    });
    state.tokenClientClientId = settings.clientId;
  }
  return settings;
}

async function requestAccessToken(prompt = '') {
  if (state.accessToken && Date.now() < state.tokenExpiresAt - 60_000) {
    return state.accessToken;
  }
  await ensureTokenClient();
  return new Promise((resolve, reject) => {
    state.tokenClient.callback = (response) => {
      if (response.error) {
        reject(new Error(`Google認証に失敗しました: ${response.error}`));
        return;
      }
      state.accessToken = response.access_token;
      state.tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
      resolve(state.accessToken);
    };
    state.tokenClient.error_callback = (error) => {
      reject(new Error(`Google認証が完了しませんでした: ${error.type || 'unknown'}`));
    };
    state.tokenClient.requestAccessToken({ prompt });
  });
}

async function ensurePicker() {
  await ensureTokenClient();
  if (state.pickerReady) return;
  await new Promise((resolve, reject) => {
    window.gapi.load('picker', {
      callback: () => {
        state.pickerReady = true;
        resolve();
      },
      onerror: () => reject(new Error('Google Pickerを読み込めませんでした')),
      timeout: 10000,
      ontimeout: () => reject(new Error('Google Pickerの読み込みがタイムアウトしました')),
    });
  });
}

async function pickDriveFile() {
  setBusy(true);
  try {
    const settings = requireSettings();
    const token = await requestAccessToken('consent');
    await ensurePicker();
    const view = new window.google.picker.View(window.google.picker.ViewId.DOCS);
    view.setMimeTypes('application/json,text/plain,application/octet-stream');
    const picker = new window.google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(settings.apiKey)
      .setAppId(settings.appId)
      .setTitle('家計簿スナップショットを選択')
      .setCallback(async (data) => {
        if (data.action === window.google.picker.Action.CANCEL) {
          setStatus('ファイル選択をキャンセルしました。');
          setBusy(false);
          return;
        }
        if (data.action !== window.google.picker.Action.PICKED) return;
        const doc = data.docs?.[0];
        if (!doc?.id) {
          setStatus('選択したファイルのIDを取得できませんでした。', true);
          setBusy(false);
          return;
        }
        saveJson(FILE_KEY, { id: doc.id, name: doc.name || 'snapshot' });
        await refreshFromDrive();
      })
      .build();
    picker.setVisible(true);
  } catch (error) {
    setStatus(error.message, true);
    setBusy(false);
  }
}

async function refreshFromDrive() {
  setBusy(true);
  try {
    const selected = loadJson(FILE_KEY);
    if (!selected?.id) throw new Error('先にDriveファイルを選択してください');
    const token = await requestAccessToken('');
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(selected.id)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    if (!response.ok) {
      throw new Error(`Driveファイルを取得できませんでした（HTTP ${response.status}）`);
    }
    const snapshot = await response.json();
    state.currentSource = 'drive';
    render(snapshot, 'Drive');
    saveJson(CACHE_KEY, {
      fetched_at: new Date().toISOString(),
      snapshot: window.KakeiboSnapshot.summarizeForCache(snapshot),
    });
    setStatus(`${selected.name} を読み込みました。集計だけを端末にキャッシュしています。`);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

function openSettings() {
  const settings = getSettings();
  elements.clientId.value = settings.clientId;
  elements.apiKey.value = settings.apiKey;
  elements.appId.value = settings.appId;
  if (!elements.settingsDialog.open) elements.settingsDialog.showModal();
}

function setPrivacyMode(enabled) {
  document.body.classList.toggle('privacy-mode', enabled);
  elements.privacyButton.textContent = enabled ? '金額を表示' : '金額を隠す';
  elements.privacyButton.setAttribute('aria-pressed', String(enabled));
  localStorage.setItem(PRIVACY_KEY, enabled ? '1' : '0');
}

elements.privacyButton.addEventListener('click', () => {
  setPrivacyMode(!document.body.classList.contains('privacy-mode'));
});
elements.dummyButton.addEventListener('click', loadDummy);
elements.pickButton.addEventListener('click', pickDriveFile);
elements.refreshButton.addEventListener('click', () => {
  if (loadJson(FILE_KEY)?.id) refreshFromDrive();
  else loadDummy();
});
elements.settingsButton.addEventListener('click', openSettings);
elements.settingsForm.addEventListener('submit', (event) => {
  if (event.submitter?.value === 'cancel') return;
  saveJson(SETTINGS_KEY, {
    clientId: elements.clientId.value.trim(),
    apiKey: elements.apiKey.value.trim(),
    appId: elements.appId.value.trim(),
  });
  state.tokenClient = null;
  state.accessToken = null;
  state.tokenExpiresAt = 0;
  setStatus('Google接続設定をこの端末に保存しました。');
});

async function init() {
  setPrivacyMode(localStorage.getItem(PRIVACY_KEY) === '1');
  const cached = loadJson(CACHE_KEY);
  if (cached?.snapshot) {
    try {
      render(cached.snapshot, '前回集計');
      setStatus(`前回取得した集計を表示しています（${formatDateTime(cached.fetched_at)}）。更新で最新化できます。`);
      return;
    } catch {
      localStorage.removeItem(CACHE_KEY);
    }
  }
  await loadDummy();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ローカルファイル表示など、Service Workerが使えない環境でも画面は動かす。
    });
  });
}

init();
