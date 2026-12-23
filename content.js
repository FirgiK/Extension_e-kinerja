if (!window.__isiLaporanV2Ready) {
  window.__isiLaporanV2Ready = true;

  const ALLOWED_INPUT_TYPES = new Set(['', 'text', 'url', 'search']);

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function pollUntil(fn, timeoutMs = 5000, intervalMs = 120) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const res = fn();
      if (res) return res;
      await sleep(intervalMs);
    }
    return fn() || null;
  }

  function normalizeSpace(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function normalizeHeader(str) {
    return normalizeSpace(str).toUpperCase().replace(/\s*\.\s*$/, '');
  }

  function extractDriveId(url) {
    const s = String(url || '').trim();
    const mFolder = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (mFolder) return `folder:${mFolder[1]}`;
    const mFile = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (mFile) return `file:${mFile[1]}`;
    const mId = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (mId) return `id:${mId[1]}`;
    return s;
  }

  function isSameLink(a, b) {
    if (!a || !b) return false;
    return extractDriveId(a) === extractDriveId(b);
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isFillable(el) {
    if (!el || el.disabled || el.readOnly) return false;
    const tag = el.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (!ALLOWED_INPUT_TYPES.has(type)) return false;
    }
    return isVisible(el);
  }

  function setReactValue(el, value) {
    el.focus();
    const previousValue = el.value;
    const proto = el.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    if (el._valueTracker) {
      el._valueTracker.setValue(previousValue);
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // Bangun matriks 2D tabel dengan memperhitungkan rowspan & colspan
  function buildTableGrid(table) {
    const rows = [...table.rows];
    const grid = [];

    for (let r = 0; r < rows.length; r++) {
      if (!grid[r]) grid[r] = [];
      const tr = rows[r];
      let c = 0;

      for (const cell of tr.cells) {
        while (grid[r][c] !== undefined) c++;
        const rowSpan = Math.max(1, cell.rowSpan || 1);
        const colSpan = Math.max(1, cell.colSpan || 1);

        for (let dr = 0; dr < rowSpan; dr++) {
          const targetRow = r + dr;
          if (!grid[targetRow]) grid[targetRow] = [];
          for (let dc = 0; dc < colSpan; dc++) {
            grid[targetRow][c + dc] = cell;
          }
        }
        c += colSpan;
      }
    }

    return grid;
  }

  function findHasilKerjaTable() {
    const tables = [...document.querySelectorAll('table')].filter(isVisible);

    for (const table of tables) {
      const grid = buildTableGrid(table);
      const maxHeaderCheck = Math.min(grid.length, 6);

      for (let r = 0; r < maxHeaderCheck; r++) {
        const row = grid[r] || [];
        let colNo = -1;
        let colRhk = -1;
        let colRencanaAksi = -1;
        let colAspek = -1;
        let colIndikator = -1;
        let colBukti = -1;

        for (let c = 0; c < row.length; c++) {
          const cell = row[c];
          if (!cell) continue;
          const h = normalizeHeader(cell.textContent);
          if (colNo === -1 && h === 'NO') colNo = c;
          if (colRhk === -1 && h === 'RENCANA HASIL KERJA') colRhk = c;
          if (colRencanaAksi === -1 && h === 'RENCANA AKSI') colRencanaAksi = c;
          if (colAspek === -1 && h === 'ASPEK') colAspek = c;
          if (colIndikator === -1 && h.includes('INDIKATOR KINERJA')) colIndikator = c;
          if (colBukti === -1 && h === 'BUKTI DUKUNG') colBukti = c;
        }

        if (colRhk !== -1 && colBukti !== -1) {
          return {
            table,
            grid,
            headerRowIdx: r,
            cols: { colNo, colRhk, colRencanaAksi, colAspek, colIndikator, colBukti }
          };
        }
      }
    }

    return null;
  }

  function findBuktiCellButtons(buktiCell, targetText) {
    if (!buktiCell) return [];
    const wanted = targetText.toLowerCase();

    const primaryCandidates = [...buktiCell.querySelectorAll('button, a, [role="button"], .btn')]
      .filter((el) => isVisible(el) && normalizeSpace(el.textContent).toLowerCase() === wanted);
    if (primaryCandidates.length > 0) return primaryCandidates;

    return [...buktiCell.querySelectorAll('.badge, span, div')]
      .filter((el) => {
        if (!isVisible(el)) return false;
        if (normalizeSpace(el.textContent).toLowerCase() !== wanted) return false;
        const hasChildSameText = [...el.children].some(
          (ch) => normalizeSpace(ch.textContent).toLowerCase() === wanted
        );
        return !hasChildSameText;
      });
  }

  function extractExistingBuktiItems(buktiCell) {
    if (!buktiCell) return [];
    const anchors = [...buktiCell.querySelectorAll('a[href]')].filter((a) => {
      if (!isVisible(a)) return false;
      const t = normalizeSpace(a.textContent).toLowerCase();
      if (!t || t === 'tambah' || t === 'edit' || t === 'hapus') return false;
      const href = a.getAttribute('href') || '';
      if (!href || href === '#' || href.startsWith('javascript:')) return false;
      return true;
    });

    return anchors.map((a) => ({
      title: normalizeSpace(a.textContent),
      href: a.href
    }));
  }

  function parseHasilKerjaRows() {
    const parsed = findHasilKerjaTable();
    if (!parsed) return null;

    const { grid, headerRowIdx, cols } = parsed;
    const groupsByCell = new Map();
    const groups = [];
    let currentSection = 'Utama';

    for (let r = headerRowIdx + 1; r < grid.length; r++) {
      const row = grid[r];
      if (!row || row.length === 0) continue;

      const rhkCell = row[cols.colRhk];
      if (!rhkCell) continue;

      // Baris sub-judul kategori seperti "Utama" atau "Tambahan" biasanya colspan penuh
      const uniqueCellsInRow = new Set(row.filter(Boolean));
      if (uniqueCellsInRow.size <= 2 && (rhkCell.colSpan || 1) > 2) {
        const secText = normalizeSpace(rhkCell.textContent);
        if (secText) currentSection = secText;
        continue;
      }

      const rhkText = normalizeSpace(rhkCell.textContent);
      if (!rhkText) continue;

      let group = groupsByCell.get(rhkCell);
      if (!group) {
        const noCell = cols.colNo !== -1 ? row[cols.colNo] : null;
        const aksiCell = cols.colRencanaAksi !== -1 ? row[cols.colRencanaAksi] : null;
        group = {
          rhkIndex: groups.length,
          section: currentSection,
          no: noCell ? normalizeSpace(noCell.textContent) : String(groups.length + 1),
          rencanaHasilKerja: rhkText,
          rencanaAksi: aksiCell ? normalizeSpace(aksiCell.textContent) : '',
          aspects: [],
          _seenBuktiCells: new Set()
        };
        groupsByCell.set(rhkCell, group);
        groups.push(group);
      }

      const buktiCell = row[cols.colBukti];
      if (!buktiCell || group._seenBuktiCells.has(buktiCell)) continue;
      group._seenBuktiCells.add(buktiCell);

      const aspekCell = cols.colAspek !== -1 ? row[cols.colAspek] : null;
      const indikatorCell = cols.colIndikator !== -1 ? row[cols.colIndikator] : null;
      const tambahBtns = findBuktiCellButtons(buktiCell, 'Tambah');
      const editBtns = findBuktiCellButtons(buktiCell, 'Edit');
      const existingItems = extractExistingBuktiItems(buktiCell);

      group.aspects.push({
        aspectIndex: group.aspects.length,
        aspek: aspekCell ? normalizeSpace(aspekCell.textContent) : `Baris ${group.aspects.length + 1}`,
        indikator: indikatorCell ? normalizeSpace(indikatorCell.textContent) : '',
        hasTambahBtn: tambahBtns.length > 0,
        hasEditBtn: editBtns.length > 0,
        existingItems,
        _buktiCell: buktiCell,
        _tambahBtns: tambahBtns,
        _editBtns: editBtns
      });
    }

    return groups;
  }

  function serializeRowsForPopup(groups) {
    return groups.map((g) => ({
      rhkIndex: g.rhkIndex,
      section: g.section,
      no: g.no,
      rencanaHasilKerja: g.rencanaHasilKerja,
      rencanaAksi: g.rencanaAksi,
      aspects: g.aspects.map((a) => ({
        aspectIndex: a.aspectIndex,
        aspek: a.aspek,
        indikator: a.indikator,
        hasTambahBtn: a.hasTambahBtn,
        hasEditBtn: a.hasEditBtn,
        existingItems: a.existingItems
      }))
    }));
  }

  // Deteksi kotak putih "Tambah Bukti Dukung" / "Edit Bukti Dukung"
  function findBuktiModal() {
    const selectors = [
      '.modal.show .modal-content',
      '.modal.in .modal-content',
      '.ant-modal-content',
      '[role="dialog"]',
      '.modal-content',
      '.swal2-popup'
    ];

    for (const sel of selectors) {
      const candidates = [...document.querySelectorAll(sel)].filter(isVisible);
      for (const el of candidates) {
        const text = normalizeSpace(el.textContent).toUpperCase();
        if (
          text.includes('NAMA BUKTI DUKUNG') ||
          text.includes('EDIT BUKTI DUKUNG') ||
          text.includes('TAMBAH BUKTI DUKUNG')
        ) {
          return el;
        }
      }
    }

    // Fallback untuk komponen custom tanpa class modal standar
    const allLabels = [...document.querySelectorAll('label, div, span')].filter(
      (el) => isVisible(el) && normalizeSpace(el.textContent).toUpperCase() === 'NAMA BUKTI DUKUNG'
    );
    for (const lbl of allLabels) {
      let cur = lbl.parentElement;
      let depth = 0;
      while (cur && cur !== document.body && depth < 8) {
        const inputs = [...cur.querySelectorAll('input, textarea')].filter(isFillable);
        const t = normalizeSpace(cur.textContent).toUpperCase();
        if (inputs.length >= 2 && (t.includes('BUKTI DUKUNG') && (t.includes('OK') || t.includes('SIMPAN')))) {
          return cur;
        }
        cur = cur.parentElement;
        depth++;
      }
    }

    return null;
  }

  function findInputByLabelText(container, matcherFn, excludeEl = null) {
    const nodes = [...container.querySelectorAll('label, div, span, p')].filter((el) => {
      if (!isVisible(el)) return false;
      const t = normalizeSpace(el.textContent).toUpperCase();
      if (!matcherFn(t)) return false;
      // Pilih elemen terdalam yang cocok dengan teks label
      return ![...el.children].some((ch) => matcherFn(normalizeSpace(ch.textContent).toUpperCase()));
    });

    for (const node of nodes) {
      if (node.tagName === 'LABEL' && node.htmlFor) {
        const byFor = container.querySelector(`#${CSS.escape(node.htmlFor)}`);
        if (isFillable(byFor) && byFor !== excludeEl) return byFor;
      }

      let group = node.parentElement;
      for (let depth = 0; depth < 3 && group && group !== container; depth++) {
        const inputs = [...group.querySelectorAll('input, textarea')].filter(
          (i) => isFillable(i) && i !== excludeEl
        );
        if (inputs.length === 1) return inputs[0];
        group = group.parentElement;
      }
    }

    return null;
  }

  function resolveModalControls(modalEl) {
    if (!modalEl) return null;

    let namaInput = findInputByLabelText(
      modalEl,
      (t) => t === 'NAMA BUKTI DUKUNG' || t.startsWith('NAMA BUKTI DUKUNG')
    );

    let linkInput = findInputByLabelText(
      modalEl,
      (t) => t.includes('LINK KE FILE') || t.includes('GOOGLE DRIVE') || t.startsWith('BUKTI DUKUNG (LINK'),
      namaInput
    );

    const allInputs = [...modalEl.querySelectorAll('input, textarea')].filter(isFillable);
    if (!namaInput && allInputs.length >= 1) {
      namaInput = allInputs[0];
    }
    if (!linkInput && allInputs.length >= 2) {
      linkInput = allInputs.find((el) => el !== namaInput) || null;
    }

    const buttons = [...modalEl.querySelectorAll('button, a.btn, [role="button"], input[type="submit"]')]
      .filter(isVisible);
    const okButton = buttons.find((b) => {
      const t = normalizeSpace(b.textContent || b.value).toUpperCase();
      return t === 'OK' || t === 'SIMPAN' || t === 'SUBMIT';
    }) || null;

    return { namaInput, linkInput, okButton };
  }

  async function fillOpenBuktiModal(judul, link, autoSubmit = false) {
    const modal = findBuktiModal();
    if (!modal) {
      // Fallback form umum jika dipakai di luar modal Bukti Dukung
      const fields = [...document.querySelectorAll('input, textarea')].filter(isFillable);
      const findByKeywords = (keywords, exclude) =>
        fields.find((el) => {
          if (el === exclude) return false;
          const labelsText = el.labels ? [...el.labels].map((l) => l.textContent).join(' ') : '';
          const text = [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), labelsText]
            .join(' ')
            .toLowerCase();
          return keywords.some((k) => text.includes(k));
        });

      const judulEl = findByKeywords(['nama bukti', 'judul', 'laporan', 'kegiatan', 'uraian'], null);
      const linkEl = findByKeywords(['link', 'url', 'drive', 'dropbox'], judulEl);
      if (!judulEl || !linkEl) {
        return {
          ok: false,
          reason: 'modal_not_open',
          message: 'Kotak Tambah/Edit Bukti Dukung belum terbuka di halaman ini.'
        };
      }

      setReactValue(judulEl, judul ?? '');
      setReactValue(linkEl, link ?? '');
      return { ok: true, submitted: false };
    }

    const controls = resolveModalControls(modal);
    if (!controls || !controls.namaInput || !controls.linkInput) {
      return {
        ok: false,
        reason: 'modal_inputs_not_found',
        foundJudul: Boolean(controls?.namaInput),
        foundLink: Boolean(controls?.linkInput),
        message: 'Kolom Nama Bukti Dukung atau Link tidak ditemukan di dalam kotak.'
      };
    }

    setReactValue(controls.namaInput, judul ?? '');
    await sleep(60);
    setReactValue(controls.linkInput, link ?? '');
    await sleep(280);

    if (autoSubmit) {
      if (!controls.okButton || controls.okButton.disabled) {
        return {
          ok: false,
          reason: 'ok_button_unavailable',
          message: 'Kolom sudah terisi, tetapi tombol OK tidak ditemukan atau belum aktif.'
        };
      }
      controls.okButton.click();
      const closed = await pollUntil(() => !findBuktiModal(), 8000, 150);
      if (!closed) {
        return {
          ok: false,
          reason: 'modal_not_closed',
          message: 'Tombol OK sudah diklik tetapi kotak belum tertutup (cek format link Drive).'
        };
      }
      await sleep(250);
      return { ok: true, submitted: true };
    }

    return { ok: true, submitted: false };
  }

  function locateTargetGroup(groups, rhkIndex, rhkText) {
    if (!groups || groups.length === 0) return null;
    const normTarget = normalizeSpace(rhkText);

    if (typeof rhkIndex === 'number' && groups[rhkIndex]) {
      const candidate = groups[rhkIndex];
      if (!normTarget || candidate.rencanaHasilKerja === normTarget) {
        return candidate;
      }
    }

    if (normTarget) {
      return groups.find((g) => g.rencanaHasilKerja === normTarget) || null;
    }

    return null;
  }

  async function fillRhkRow(options) {
    const {
      rhkIndex,
      rhkText,
      judul,
      link,
      mode = 'edit-or-add', // 'edit-or-add' | 'empty-only' | 'always-add'
      autoSubmit = true
    } = options || {};

    if (findBuktiModal()) {
      if (!autoSubmit) {
        const directRes = await fillOpenBuktiModal(judul, link, false);
        return {
          ...directRes,
          filledCount: directRes.ok ? 1 : 0,
          partialManual: true
        };
      }
      return {
        ok: false,
        reason: 'modal_already_open',
        message: 'Tutup dulu kotak Bukti Dukung yang sedang terbuka sebelum menjalankan isi otomatis.'
      };
    }

    const initialGroups = parseHasilKerjaRows();
    if (!initialGroups) {
      return {
        ok: false,
        reason: 'table_not_found',
        message: 'Tabel HASIL KERJA tidak ditemukan di halaman ini.'
      };
    }

    const initialGroup = locateTargetGroup(initialGroups, rhkIndex, rhkText);
    if (!initialGroup) {
      return {
        ok: false,
        reason: 'row_not_found',
        message: 'Baris Rencana Hasil Kerja tidak ditemukan di tabel.'
      };
    }

    const totalAspects = initialGroup.aspects.length;
    if (totalAspects === 0) {
      return {
        ok: false,
        reason: 'no_bukti_cells',
        message: 'Kolom BUKTI DUKUNG tidak ditemukan pada baris ini.'
      };
    }

    let filledCount = 0;
    let alreadyMatchedCount = 0;
    let skippedCount = 0;
    const normJudul = normalizeSpace(judul);

    for (let aspectIdx = 0; aspectIdx < totalAspects; aspectIdx++) {
      const liveGroups = parseHasilKerjaRows();
      const liveGroup = locateTargetGroup(liveGroups, rhkIndex, rhkText || initialGroup.rencanaHasilKerja);
      if (!liveGroup || !liveGroup.aspects[aspectIdx]) {
        return {
          ok: false,
          reason: 'row_lost_after_refresh',
          message: `Baris tabel berubah saat memproses kotak ke-${aspectIdx + 1}.`,
          filledCount
        };
      }

      const aspect = liveGroup.aspects[aspectIdx];
      const exactSameExists = aspect.existingItems.some(
        (it) => normalizeSpace(it.title) === normJudul && isSameLink(it.href, link)
      );

      if (exactSameExists && mode !== 'always-add') {
        alreadyMatchedCount++;
        continue;
      }

      if (mode === 'empty-only' && aspect.existingItems.length > 0) {
        skippedCount++;
        continue;
      }

      let targetBtn = null;
      if (mode === 'edit-or-add') {
        if (aspect._editBtns.length > 0) {
          targetBtn = aspect._editBtns[0];
        } else if (aspect._tambahBtns.length > 0) {
          targetBtn = aspect._tambahBtns[0];
        }
      } else {
        targetBtn = aspect._tambahBtns[0] || null;
      }

      if (!targetBtn) {
        skippedCount++;
        continue;
      }

      targetBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
      await sleep(80);
      targetBtn.click();

      const modal = await pollUntil(() => {
        const m = findBuktiModal();
        if (!m) return null;
        const ctrl = resolveModalControls(m);
        return ctrl && ctrl.namaInput && ctrl.linkInput ? m : null;
      }, 5000, 120);

      if (!modal) {
        return {
          ok: false,
          reason: 'modal_open_timeout',
          message: `Kotak Bukti Dukung tidak muncul setelah klik tombol pada aspek ${aspect.aspek}.`,
          filledCount
        };
      }

      const fillRes = await fillOpenBuktiModal(normJudul, link, autoSubmit);
      if (!fillRes.ok) {
        return { ...fillRes, filledCount };
      }

      filledCount++;

      // Jika autoSubmit dimatikan, biarkan kotak terbuka agar user cek manual lalu klik OK sendiri
      if (!autoSubmit) {
        return {
          ok: true,
          partialManual: true,
          filledCount,
          alreadyMatchedCount,
          skippedCount,
          totalAspects
        };
      }
    }

    return {
      ok: true,
      partialManual: false,
      filledCount,
      alreadyMatchedCount,
      skippedCount,
      totalAspects
    };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;

    if (msg.type === 'scan-ekinerja') {
      try {
        const groups = parseHasilKerjaRows();
        const openModal = Boolean(findBuktiModal());
        sendResponse({
          ok: true,
          url: location.href,
          tableFound: Boolean(groups),
          openModal,
          rows: groups ? serializeRowsForPopup(groups) : []
        });
      } catch (err) {
        if (globalThis.ExtLogger) {
          ExtLogger.error('content', 'Gagal memindai tabel e-Kinerja', err);
        }
        sendResponse({ ok: false, error: err.message, url: location.href });
      }
      return;
    }

    if (msg.type === 'fill-rhk-row') {
      fillRhkRow(msg)
        .then((res) => sendResponse({ ...res, url: location.href }))
        .catch((err) => {
          if (globalThis.ExtLogger) {
            ExtLogger.error('content', 'Error saat fillRhkRow', err);
          }
          sendResponse({ ok: false, reason: 'exception', error: err.message, url: location.href });
        });
      return true; // async response
    }

    if (msg.type === 'isi-form') {
      fillOpenBuktiModal(msg.judul, msg.link, Boolean(msg.autoSubmit))
        .then((res) => sendResponse({ ...res, url: location.href }))
        .catch((err) => {
          if (globalThis.ExtLogger) {
            ExtLogger.error('content', 'Error saat isi-form', err);
          }
          sendResponse({ ok: false, reason: 'exception', error: err.message, url: location.href });
        });
      return true; // async response
    }
  });
}
