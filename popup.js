ExtLogger.attachGlobalHandlers('popup');

const RESTRICTED_URL_RE = /^(chrome|edge|about|chrome-extension|devtools|view-source):/i;
const CANNOT_ACCESS_RE = /Cannot access|ExtensionsSettings|chrome:\/\/|edge:\/\//i;

const STOPWORDS = new Set([
  'terlaksananya', 'teraksananya', 'tersedianya', 'tersusunnya', 'tercapainya',
  'meningkatnya', 'pelaksanaan', 'kegiatan', 'laporan', 'dokumen', 'bukti', 'dukung',
  'dan', 'di', 'ke', 'dari', 'yang', 'pada', 'untuk', 'dengan', 'dalam', 'atau'
]);

const listEl = document.getElementById('list');
const statusEl = document.getElementById('status');
const driveBadgeEl = document.getElementById('driveBadge');
const monthSelectEl = document.getElementById('monthSelect');
const fillModeEl = document.getElementById('fillMode');
const autoSubmitEl = document.getElementById('autoSubmit');
const openModalBannerEl = document.getElementById('openModalBanner');
const fillAllBtn = document.getElementById('fillAllBtn');
const scanBtn = document.getElementById('scanBtn');
const reloadDriveBtn = document.getElementById('reloadDriveBtn');
const settingsPanelEl = document.getElementById('settingsPanel');
const sourceInput = document.getElementById('sourceUrl');
const skpFolderInput = document.getElementById('skpFolderUrl');
const logSummaryEl = document.getElementById('logSummary');
const logOutputEl = document.getElementById('logOutput');

const state = {
  months: [],
  selectedMonthId: '',
  driveFolders: [],
  tableFound: false,
  openModal: false,
  restrictedTab: false,
  ekinerjaRows: [],
  activeFrameId: 0,
  activeTabId: null,
  savedFolderMap: {},
  savedTitleMap: {},
  done: {},
  busy: false
};

function setStatus(message, kind = 'info') {
  statusEl.textContent = message || '';
  statusEl.className = kind === 'error' ? 'error' : kind === 'success' ? 'success' : '';
}

function setBusy(isBusy) {
  state.busy = isBusy;
  scanBtn.disabled = isBusy;
  reloadDriveBtn.disabled = isBusy;
  fillAllBtn.disabled = isBusy || !state.tableFound || state.ekinerjaRows.length === 0;
  monthSelectEl.disabled = isBusy || state.months.length === 0;
  for (const btn of listEl.querySelectorAll('button')) {
    btn.disabled = isBusy;
  }
}

function extractDriveId(url) {
  const s = String(url || '').trim();
  const mFolder = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (mFolder) return mFolder[1];
  const mFile = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (mFile) return mFile[1];
  const mId = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (mId) return mId[1];
  return '';
}

function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/^\s*[-•*]?\s*\d+[.)-\s]*/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeCore(text) {
  const raw = normalizeForMatch(text).split(' ').filter(Boolean);
  const filtered = raw.filter((tok) => tok.length > 1 && !STOPWORDS.has(tok));
  return filtered.length > 0 ? filtered : raw;
}

function computeSimilarity(rhkText, folderName) {
  const tokensA = tokenizeCore(rhkText);
  const tokensB = tokenizeCore(folderName);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const coreA = tokensA.join(' ');
  const coreB = tokensB.join(' ');
  if (coreA === coreB) return 1;

  if (coreA.length >= 8 && coreB.length >= 8) {
    if (coreA.includes(coreB) || coreB.includes(coreA)) {
      const shorter = Math.min(coreA.length, coreB.length);
      const longer = Math.max(coreA.length, coreB.length);
      return 0.88 + 0.12 * (shorter / longer);
    }
  }

  const setB = new Set(tokensB);
  let matchedWeight = 0;
  let totalWeightA = 0;
  for (const tok of tokensA) {
    const w = tok.length;
    totalWeightA += w;
    if (setB.has(tok)) {
      matchedWeight += w;
    } else {
      for (const bTok of setB) {
        if (tok.length >= 5 && bTok.length >= 5 && (tok.startsWith(bTok) || bTok.startsWith(tok))) {
          matchedWeight += w * 0.8;
          break;
        }
      }
    }
  }

  const setA = new Set(tokensA);
  let matchedWeightB = 0;
  let totalWeightB = 0;
  for (const tok of tokensB) {
    const w = tok.length;
    totalWeightB += w;
    if (setA.has(tok)) matchedWeightB += w;
  }

  const recallA = totalWeightA > 0 ? matchedWeight / totalWeightA : 0;
  const recallB = totalWeightB > 0 ? matchedWeightB / totalWeightB : 0;
  if (recallA + recallB === 0) return 0;
  return (2 * recallA * recallB) / (recallA + recallB);
}

function getRowStorageKey(row) {
  const monthPart = state.selectedMonthId || 'default';
  return `${monthPart}::${row.section || ''}::${row.no || ''}::${row.rencanaHasilKerja}`;
}

function resolveBestFolderForRow(row) {
  if (state.driveFolders.length === 0) return '';

  const rowKey = getRowStorageKey(row);
  const savedId = state.savedFolderMap[rowKey];
  if (savedId && state.driveFolders.some((f) => f.id === savedId)) {
    return savedId;
  }

  for (const asp of row.aspects || []) {
    for (const item of asp.existingItems || []) {
      const existingDriveId = extractDriveId(item.href);
      if (existingDriveId) {
        const found = state.driveFolders.find(
          (f) => f.id === existingDriveId || extractDriveId(f.link) === existingDriveId
        );
        if (found) return found.id;
      }
    }
  }

  let bestId = '';
  let bestScore = 0;
  for (const folder of state.driveFolders) {
    const score = computeSimilarity(row.rencanaHasilKerja, folder.name);
    if (score > bestScore) {
      bestScore = score;
      bestId = folder.id;
    }
  }

  return bestScore >= 0.42 ? bestId : '';
}

function normalizeFolderList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object' && typeof (item.link || item.url) === 'string')
    .map((item, idx) => {
      const name = String(item.name || item.judul || `Folder ${idx + 1}`).trim();
      const link = String(item.link || item.url).trim();
      const id = String(item.id || extractDriveId(link) || `${name}-${idx}`);
      return { id, name, judul: name, link };
    });
}

function buildAppsScriptUrl(baseUrl, params = {}) {
  const u = new URL(baseUrl);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      u.searchParams.set(k, v);
    }
  }
  return u.toString();
}

async function fetchDriveData({ monthId = '' } = {}) {
  const {
    sourceUrl = '',
    skpFolderUrl = '',
    selectedMonthId: storedMonthId = ''
  } = await chrome.storage.local.get(['sourceUrl', 'skpFolderUrl', 'selectedMonthId']);

  sourceInput.value = sourceUrl;
  skpFolderInput.value = skpFolderUrl;

  if (!sourceUrl) {
    state.months = [];
    state.driveFolders = [];
    driveBadgeEl.textContent = 'Atur Drive';
    driveBadgeEl.className = 'badge warn';
    settingsPanelEl.open = true;
    renderMonthSelect();
    return;
  }

  driveBadgeEl.textContent = 'Memuat...';
  driveBadgeEl.className = 'badge';

  const reqUrl = monthId
    ? buildAppsScriptUrl(sourceUrl, { action: 'folders', folder: skpFolderUrl, monthId })
    : buildAppsScriptUrl(sourceUrl, {
        action: 'init',
        folder: skpFolderUrl,
        preferredMonthId: storedMonthId
      });

  const res = await fetch(reqUrl);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
  }
  const payload = await res.json();

  if (Array.isArray(payload)) {
    state.months = [];
    state.selectedMonthId = 'flat';
    state.driveFolders = normalizeFolderList(payload);
    driveBadgeEl.textContent = `${state.driveFolders.length} folder`;
    driveBadgeEl.className = 'badge ok';
    renderMonthSelect();
    return;
  }

  if (!payload || payload.ok === false) {
    throw new Error(payload?.error || 'Respons Apps Script tidak valid');
  }

  if (Array.isArray(payload.months)) {
    state.months = payload.months;
  }

  if (monthId) {
    state.selectedMonthId = monthId;
  } else if (payload.selectedMonthId) {
    state.selectedMonthId = payload.selectedMonthId;
  } else if (state.months.length > 0) {
    state.selectedMonthId = state.months[0].id;
  } else {
    state.selectedMonthId = '';
  }

  if (state.selectedMonthId) {
    await chrome.storage.local.set({ selectedMonthId: state.selectedMonthId });
  }

  state.driveFolders = normalizeFolderList(payload.folders || []);
  renderMonthSelect();

  driveBadgeEl.textContent = `${state.driveFolders.length} folder`;
  driveBadgeEl.className = state.driveFolders.length > 0 ? 'badge ok' : 'badge warn';
}

function renderMonthSelect() {
  monthSelectEl.innerHTML = '';
  if (state.months.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = state.driveFolders.length > 0 ? 'Semua folder' : '-- Belum dimuat --';
    monthSelectEl.append(opt);
    monthSelectEl.disabled = true;
    return;
  }

  monthSelectEl.disabled = state.busy;
  for (const m of state.months) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.name;
    if (m.id === state.selectedMonthId) opt.selected = true;
    monthSelectEl.append(opt);
  }
}

async function scanActiveTab() {
  state.tableFound = false;
  state.openModal = false;
  state.restrictedTab = false;
  state.ekinerjaRows = [];
  openModalBannerEl.style.display = 'none';

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  state.activeTabId = tab.id;

  if (tab.url && RESTRICTED_URL_RE.test(tab.url)) {
    state.restrictedTab = true;
    return;
  }

  let injections;
  try {
    injections = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ['logger.js', 'content.js']
    });
  } catch (err) {
    if (CANNOT_ACCESS_RE.test(err?.message || '')) {
      state.restrictedTab = true;
      return;
    }
    throw err;
  }

  let bestScan = null;
  let bestFrameId = 0;

  for (const { frameId } of injections) {
    try {
      const reply = await chrome.tabs.sendMessage(tab.id, { type: 'scan-ekinerja' }, { frameId });
      if (!reply || !reply.ok) continue;
      if (reply.tableFound) {
        bestScan = reply;
        bestFrameId = frameId;
        break;
      }
      if (reply.openModal && !bestScan) {
        bestScan = reply;
        bestFrameId = frameId;
      }
    } catch {
      // Abaikan frame cross-origin
    }
  }

  state.activeFrameId = bestFrameId;
  state.tableFound = Boolean(bestScan?.tableFound);
  state.openModal = Boolean(bestScan?.openModal);
  state.ekinerjaRows = bestScan?.rows || [];
  openModalBannerEl.style.display = state.openModal ? 'block' : 'none';
}

function summarizeRowBukti(row) {
  const total = row.aspects?.length || 0;
  let filled = 0;
  for (const asp of row.aspects || []) {
    if ((asp.existingItems && asp.existingItems.length > 0) || asp.hasEditBtn) {
      filled++;
    }
  }
  return { filled, total };
}

function renderList() {
  listEl.innerHTML = '';
  fillAllBtn.disabled = state.busy || !state.tableFound || state.ekinerjaRows.length === 0;

  if (state.tableFound && state.ekinerjaRows.length > 0) {
    for (const row of state.ekinerjaRows) {
      const rowKey = getRowStorageKey(row);
      const selectedFolderId = resolveBestFolderForRow(row);
      const selectedFolder = state.driveFolders.find((f) => f.id === selectedFolderId) || null;
      const judulValue = state.savedTitleMap[rowKey] !== undefined
        ? state.savedTitleMap[rowKey]
        : row.rencanaHasilKerja;

      const { filled, total } = summarizeRowBukti(row);
      const isDone = Boolean(state.done[rowKey]) || (total > 0 && filled === total);

      const card = document.createElement('div');
      card.className = 'card' + (isDone ? ' done' : '');

      const head = document.createElement('div');
      head.className = 'card-head';

      const meta = document.createElement('div');
      meta.className = 'card-meta';

      const numBadge = document.createElement('span');
      numBadge.className = 'badge';
      numBadge.textContent = `#${row.no} ${row.section}`;

      const statusBadge = document.createElement('span');
      statusBadge.className = 'badge ' + (filled === total && total > 0 ? 'ok' : filled > 0 ? 'warn' : '');
      statusBadge.textContent = `${filled}/${total}`;
      statusBadge.title = `${filled} dari ${total} kotak Bukti Dukung sudah terisi`;

      meta.append(numBadge, statusBadge);

      const btns = document.createElement('div');
      btns.className = 'card-btns';

      const namaInput = document.createElement('input');
      namaInput.type = 'text';
      namaInput.value = judulValue;
      namaInput.placeholder = 'Nama Bukti Dukung';
      namaInput.onchange = async () => {
        const val = namaInput.value.trim();
        if (!val || val === row.rencanaHasilKerja) {
          delete state.savedTitleMap[rowKey];
        } else {
          state.savedTitleMap[rowKey] = val;
        }
        await chrome.storage.local.set({ savedTitleMap: state.savedTitleMap });
      };

      const folderSelect = document.createElement('select');
      const emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = state.driveFolders.length > 0
        ? '-- Pilih folder Drive --'
        : '-- Drive belum dimuat --';
      folderSelect.append(emptyOpt);

      for (const f of state.driveFolders) {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.name;
        if (f.id === selectedFolderId) opt.selected = true;
        folderSelect.append(opt);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'sm';
      copyBtn.textContent = 'Salin';
      copyBtn.disabled = !selectedFolder;
      copyBtn.onclick = async () => {
        const curFolder = state.driveFolders.find((f) => f.id === folderSelect.value);
        if (!curFolder) return;
        await navigator.clipboard.writeText(curFolder.link);
        setStatus(`Link "${curFolder.name}" disalin.`, 'success');
      };

      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.className = 'sm primary';
      fillBtn.textContent = 'Isi';
      fillBtn.onclick = async () => {
        const curFolder = state.driveFolders.find((f) => f.id === folderSelect.value);
        if (!curFolder) {
          setStatus(`Pilih folder Drive untuk baris #${row.no}.`, 'error');
          return;
        }
        const judulToUse = namaInput.value.trim() || row.rencanaHasilKerja;
        if (state.openModal) {
          await fillCurrentlyOpenModal(judulToUse, curFolder.link, rowKey);
        } else {
          await fillSingleRhkRow(row, judulToUse, curFolder, rowKey);
        }
      };

      folderSelect.onchange = async () => {
        const val = folderSelect.value;
        if (val) {
          state.savedFolderMap[rowKey] = val;
        } else {
          delete state.savedFolderMap[rowKey];
        }
        await chrome.storage.local.set({ savedFolderMap: state.savedFolderMap });
        copyBtn.disabled = !state.driveFolders.some((f) => f.id === val);
      };

      btns.append(copyBtn, fillBtn);
      head.append(meta, btns);
      card.append(head, namaInput, folderSelect);
      listEl.append(card);
    }
    return;
  }

  if (state.driveFolders.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = sourceInput.value
      ? 'Buka halaman Penilaian e-Kinerja lalu klik Baca Tabel.'
      : 'Isi Pengaturan Drive di bawah terlebih dahulu.';
    listEl.append(empty);
    return;
  }

  for (const folder of state.driveFolders) {
    const card = document.createElement('div');
    card.className = 'card';

    const head = document.createElement('div');
    head.className = 'card-head';

    const title = document.createElement('span');
    title.style.fontWeight = '600';
    title.style.overflow = 'hidden';
    title.style.textOverflow = 'ellipsis';
    title.style.whiteSpace = 'nowrap';
    title.title = folder.name;
    title.textContent = folder.name;

    const btns = document.createElement('div');
    btns.className = 'card-btns';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'sm';
    copyBtn.textContent = 'Salin';
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(folder.link);
      setStatus(`Link "${folder.name}" disalin.`, 'success');
    };

    const fillBtn = document.createElement('button');
    fillBtn.type = 'button';
    fillBtn.className = 'sm primary';
    fillBtn.textContent = 'Isi';
    fillBtn.onclick = () => fillCurrentlyOpenModal(folder.name, folder.link, `drive::${folder.id}`);

    btns.append(copyBtn, fillBtn);
    head.append(title, btns);
    card.append(head);
    listEl.append(card);
  }
}

async function fillCurrentlyOpenModal(judul, link, doneKey) {
  if (!state.activeTabId || state.restrictedTab) {
    setStatus('Buka tab e-Kinerja terlebih dahulu.', 'error');
    return;
  }
  setBusy(true);
  setStatus('Mengisi kotak Bukti Dukung...');
  try {
    const reply = await chrome.tabs.sendMessage(
      state.activeTabId,
      {
        type: 'isi-form',
        judul,
        link,
        autoSubmit: autoSubmitEl.checked
      },
      { frameId: state.activeFrameId }
    );

    if (reply && reply.ok) {
      state.done[doneKey] = true;
      await chrome.storage.local.set({ done: state.done });
      setStatus(reply.submitted ? 'Berhasil diisi & disimpan.' : 'Terisi. Cek lalu klik OK.', 'success');
      await scanActiveTab();
      renderList();
    } else {
      setStatus(reply?.message || 'Kotak Bukti Dukung belum terbuka.', 'error');
      await ExtLogger.warn('popup', 'Gagal isi kotak terbuka', reply);
    }
  } catch (err) {
    setStatus(`Gagal: ${err.message}`, 'error');
    await ExtLogger.error('popup', 'Exception saat isi kotak terbuka', err);
  } finally {
    setBusy(false);
    await renderLogs();
  }
}

async function fillSingleRhkRow(row, judul, folder, rowKey, silentScanAfter = false) {
  if (!state.activeTabId || state.restrictedTab) {
    setStatus('Buka tab e-Kinerja terlebih dahulu.', 'error');
    return false;
  }

  setBusy(true);
  setStatus(`Mengisi baris #${row.no}...`);
  try {
    const reply = await chrome.tabs.sendMessage(
      state.activeTabId,
      {
        type: 'fill-rhk-row',
        rhkIndex: row.rhkIndex,
        rhkText: row.rencanaHasilKerja,
        judul,
        link: folder.link,
        mode: fillModeEl.value,
        autoSubmit: autoSubmitEl.checked
      },
      { frameId: state.activeFrameId }
    );

    if (reply && reply.ok) {
      if (!reply.partialManual) {
        state.done[rowKey] = true;
        await chrome.storage.local.set({ done: state.done });
      }
      await ExtLogger.info('popup', `Berhasil isi baris #${row.no}`, {
        filledCount: reply.filledCount,
        alreadyMatchedCount: reply.alreadyMatchedCount
      });

      if (reply.partialManual) {
        setStatus(`Baris #${row.no} terisi. Cek lalu klik OK.`, 'success');
      } else if (reply.filledCount === 0 && reply.alreadyMatchedCount > 0) {
        setStatus(`Baris #${row.no} sudah sesuai (${reply.alreadyMatchedCount} kotak).`, 'success');
      } else {
        setStatus(`Baris #${row.no} selesai (${reply.filledCount} kotak diisi).`, 'success');
      }

      if (!silentScanAfter) {
        await scanActiveTab();
        renderList();
      }
      return true;
    }

    setStatus(`Baris #${row.no}: ${reply?.message || reply?.error || 'Gagal'}`, 'error');
    await ExtLogger.warn('popup', `Gagal isi baris #${row.no}`, reply);
    return false;
  } catch (err) {
    setStatus(`Gagal baris #${row.no}: ${err.message}`, 'error');
    await ExtLogger.error('popup', `Exception saat isi baris #${row.no}`, err);
    return false;
  } finally {
    if (!silentScanAfter) {
      setBusy(false);
      await renderLogs();
    }
  }
}

fillAllBtn.onclick = async () => {
  if (!state.tableFound || state.ekinerjaRows.length === 0) return;

  if (!autoSubmitEl.checked) {
    setStatus('Centang "Auto OK" untuk mengisi semua sekaligus.', 'error');
    return;
  }

  const queue = [];
  for (const row of state.ekinerjaRows) {
    const rowKey = getRowStorageKey(row);
    const folderId = resolveBestFolderForRow(row);
    const folder = state.driveFolders.find((f) => f.id === folderId);
    if (!folder) continue;
    const judul = state.savedTitleMap[rowKey] !== undefined
      ? state.savedTitleMap[rowKey]
      : row.rencanaHasilKerja;
    queue.push({ row, judul, folder, rowKey });
  }

  if (queue.length === 0) {
    setStatus('Belum ada baris yang punya pasangan folder Drive.', 'error');
    return;
  }

  setBusy(true);
  let successRows = 0;
  try {
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      setStatus(`Mengisi (${i + 1}/${queue.length}) baris #${item.row.no}...`);
      const ok = await fillSingleRhkRow(item.row, item.judul, item.folder, item.rowKey, true);
      if (!ok) {
        await scanActiveTab();
        renderList();
        return;
      }
      successRows++;
    }
    await scanActiveTab();
    renderList();
    setStatus(`Selesai (${successRows} baris diproses).`, 'success');
  } finally {
    setBusy(false);
    await renderLogs();
  }
};

monthSelectEl.onchange = async () => {
  const monthId = monthSelectEl.value;
  if (!monthId) return;
  setBusy(true);
  setStatus('Memuat folder...');
  try {
    await fetchDriveData({ monthId });
    renderList();
    setStatus(`${state.driveFolders.length} folder bukti dimuat.`, 'success');
  } catch (err) {
    setStatus(`Gagal: ${err.message}`, 'error');
    await ExtLogger.error('popup', 'Gagal ganti bulan Drive', err);
  } finally {
    setBusy(false);
    await renderLogs();
  }
};

reloadDriveBtn.onclick = async () => {
  if (!sourceInput.value.trim()) {
    settingsPanelEl.open = true;
    setStatus('Isi URL Apps Script terlebih dahulu.', 'error');
    return;
  }
  setBusy(true);
  setStatus('Memuat ulang Drive...');
  try {
    await fetchDriveData({ monthId: state.selectedMonthId });
    renderList();
    setStatus(`Drive dimuat (${state.driveFolders.length} folder).`, 'success');
  } catch (err) {
    setStatus(`Gagal: ${err.message}`, 'error');
    await ExtLogger.error('popup', 'Gagal muat ulang Drive', err);
  } finally {
    setBusy(false);
    await renderLogs();
  }
};

scanBtn.onclick = async () => {
  setBusy(true);
  setStatus('');
  try {
    await scanActiveTab();
    renderList();
    if (state.restrictedTab) {
      setStatus('Buka tab halaman e-Kinerja terlebih dahulu.', 'error');
    } else if (state.tableFound) {
      setStatus(`${state.ekinerjaRows.length} baris Rencana Hasil Kerja terbaca.`, 'success');
    } else {
      setStatus('Tabel HASIL KERJA tidak ditemukan di tab ini.', 'error');
    }
  } catch (err) {
    setStatus(`Gagal membaca halaman: ${err.message}`, 'error');
    await ExtLogger.error('popup', 'Gagal scan halaman e-Kinerja', err);
  } finally {
    setBusy(false);
    await renderLogs();
  }
};

fillModeEl.onchange = () => {
  chrome.storage.local.set({ fillMode: fillModeEl.value });
};

autoSubmitEl.onchange = () => {
  chrome.storage.local.set({ autoSubmit: autoSubmitEl.checked });
};

document.getElementById('saveSource').onclick = async () => {
  const url = sourceInput.value.trim();
  const skpFolderUrl = skpFolderInput.value.trim();

  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setStatus('URL harus diawali https://', 'error');
        return;
      }
    } catch {
      setStatus('Format URL tidak valid.', 'error');
      return;
    }
  }

  setBusy(true);
  setStatus('Menghubungkan Drive...');
  try {
    await chrome.storage.local.set({
      sourceUrl: url,
      skpFolderUrl,
      selectedMonthId: ''
    });
    state.selectedMonthId = '';
    await fetchDriveData();
    renderList();
    if (url) {
      settingsPanelEl.open = false;
      setStatus(`Terhubung (${state.driveFolders.length} folder).`, 'success');
    } else {
      setStatus('Pengaturan dikosongkan.');
    }
  } catch (err) {
    driveBadgeEl.textContent = 'Gagal';
    driveBadgeEl.className = 'badge warn';
    setStatus(`Gagal: ${err.message}`, 'error');
    await ExtLogger.error('popup', 'Gagal memuat Drive', { url, skpFolderUrl, error: err });
  } finally {
    setBusy(false);
    await renderLogs();
  }
};

document.getElementById('resetDone').onclick = async () => {
  try {
    state.done = {};
    state.savedFolderMap = {};
    state.savedTitleMap = {};
    await chrome.storage.local.set({
      done: {},
      savedFolderMap: {},
      savedTitleMap: {}
    });
    renderList();
    setStatus('Data pilihan & status direset.', 'success');
  } catch (err) {
    setStatus(`Gagal reset: ${err.message}`, 'error');
  } finally {
    await renderLogs();
  }
};

async function renderLogs() {
  try {
    const logs = await ExtLogger.getLogs();
    const errorCount = logs.filter((entry) => entry.level === 'error').length;
    logSummaryEl.textContent = errorCount > 0 ? `Log (${errorCount} error)` : `Log (${logs.length})`;
    if (logs.length === 0) {
      logOutputEl.textContent = 'Belum ada log.';
      return;
    }
    logOutputEl.textContent = logs
      .slice()
      .reverse()
      .map((entry) => {
        const time = entry.ts.replace('T', ' ').slice(0, 19);
        const detail = entry.detail !== undefined ? `\n  ${JSON.stringify(entry.detail)}` : '';
        return `[${time}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}${detail}`;
      })
      .join('\n');
  } catch (err) {
    console.error('[IsiLaporan:popup] Gagal render log:', err);
  }
}

document.getElementById('copyLogs').onclick = async () => {
  try {
    const logs = await ExtLogger.getLogs();
    await navigator.clipboard.writeText(JSON.stringify(logs, null, 2));
    setStatus('Log disalin.', 'success');
  } catch (err) {
    setStatus(`Gagal salin log: ${err.message}`, 'error');
  }
};

document.getElementById('clearLogs').onclick = async () => {
  try {
    await ExtLogger.clearLogs();
    await renderLogs();
    setStatus('Log dihapus.');
  } catch (err) {
    setStatus(`Gagal hapus log: ${err.message}`, 'error');
  }
};

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.logs) {
    renderLogs();
  }
});

async function init() {
  setBusy(true);
  try {
    const stored = await chrome.storage.local.get([
      'done',
      'savedFolderMap',
      'savedTitleMap',
      'fillMode',
      'autoSubmit'
    ]);
    state.done = stored.done && typeof stored.done === 'object' ? stored.done : {};
    state.savedFolderMap = stored.savedFolderMap && typeof stored.savedFolderMap === 'object'
      ? stored.savedFolderMap
      : {};
    state.savedTitleMap = stored.savedTitleMap && typeof stored.savedTitleMap === 'object'
      ? stored.savedTitleMap
      : {};

    if (stored.fillMode) fillModeEl.value = stored.fillMode;
    if (typeof stored.autoSubmit === 'boolean') autoSubmitEl.checked = stored.autoSubmit;

    await Promise.all([
      scanActiveTab().catch((err) => ExtLogger.warn('popup', 'Scan awal dilewati', err)),
      fetchDriveData().catch(async (err) => {
        driveBadgeEl.textContent = 'Gagal';
        driveBadgeEl.className = 'badge warn';
        setStatus(`Gagal muat Drive: ${err.message}`, 'error');
        await ExtLogger.error('popup', 'Gagal memuat Drive saat init', err);
      })
    ]);

    renderList();
  } finally {
    setBusy(false);
    await renderLogs();
  }
}

init();
