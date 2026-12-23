/**
 * Google Apps Script - Pembaca Struktur Folder Bukti Dukung SKP di Google Drive
 * Struktur Drive:
 *   Folder Induk (SKP)
 *     └── Folder Bulan (mis. Januari, Februari, ...)
 *           └── Folder Nama Bukti (link folder ini yang dipakai di e-Kinerja)
 *                 └── (file-file bukti di dalamnya)
 *
 * Cara pakai:
 * 1. Buka https://script.google.com -> Proyek Baru -> tempel seluruh kode ini.
 * 2. (Opsional) Isi DEFAULT_SKP_FOLDER di bawah dengan link/ID folder SKP,
 *    atau kosongkan saja dan tempel link folder SKP langsung di pengaturan ekstensi.
 * 3. Klik Terapkan (Deploy) -> Deployment baru -> Jenis: Aplikasi Web (Web App):
 *    - Jalankan sebagai (Execute as): Saya (Me)
 *    - Siapa yang memiliki akses (Who has access): Siapa saja (Anyone)
 * 4. Klik Terapkan -> Izinkan akses Google Drive -> salin URL Web App (/exec) ke ekstensi.
 */

const DEFAULT_SKP_FOLDER = ''; // Boleh diisi link/ID folder SKP, atau diisi dari ekstensi

const MONTH_ORDER = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember'
];

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = (params.action || 'init').toLowerCase();
    const folderInput = (params.folder || DEFAULT_SKP_FOLDER || '').trim();
    const monthId = (params.monthId || '').trim();

    if (action === 'months' || (!monthId && action === 'init')) {
      const rootFolder = resolveRootFolder(folderInput);
      const months = listChildFolders(rootFolder, true);
      const result = {
        ok: true,
        root: {
          id: rootFolder.getId(),
          name: rootFolder.getName(),
          url: buildFolderShareUrl(rootFolder.getId())
        },
        months: months,
        folders: []
      };

      // Jika hanya ingin langsung memuat bulan pertama saat init
      if (action === 'init' && months.length > 0) {
        const targetMonthId = params.preferredMonthId && months.some(function (m) { return m.id === params.preferredMonthId; })
          ? params.preferredMonthId
          : months[0].id;
        const firstMonthFolder = DriveApp.getFolderById(targetMonthId);
        result.selectedMonthId = targetMonthId;
        result.folders = listBuktiFolders(firstMonthFolder);
      }

      return jsonOutput(result);
    }

    if (monthId) {
      const monthFolder = DriveApp.getFolderById(monthId);
      const buktiFolders = listBuktiFolders(monthFolder);
      return jsonOutput({
        ok: true,
        month: {
          id: monthFolder.getId(),
          name: monthFolder.getName(),
          url: buildFolderShareUrl(monthFolder.getId())
        },
        folders: buktiFolders
      });
    }

    return jsonOutput({ ok: false, error: 'Parameter action atau monthId tidak dikenali.' });
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function extractFolderId(input) {
  if (!input) return '';
  const trimmed = String(input).trim();
  const matchUrl = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (matchUrl && matchUrl[1]) return matchUrl[1];
  const matchIdParam = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchIdParam && matchIdParam[1]) return matchIdParam[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) return trimmed;
  return '';
}

function resolveRootFolder(folderInput) {
  const folderId = extractFolderId(folderInput);
  if (folderId) {
    return DriveApp.getFolderById(folderId);
  }

  // Fallback: cari folder bernama "SKP" di Google Drive
  const iter = DriveApp.getFoldersByName('SKP');
  if (iter.hasNext()) {
    return iter.next();
  }

  throw new Error(
    'Folder induk SKP belum ditentukan. Tempel link folder SKP Google Drive di Pengaturan Ekstensi.'
  );
}

function buildFolderShareUrl(id) {
  return 'https://drive.google.com/drive/folders/' + id + '?usp=sharing';
}

function getMonthRank(name) {
  const lower = String(name || '').toLowerCase();
  const numMatch = lower.match(/^0*(\d{1,2})\b/);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 1 && n <= 12) return n;
  }
  for (var i = 0; i < MONTH_ORDER.length; i++) {
    if (lower.indexOf(MONTH_ORDER[i]) !== -1) {
      return i + 1;
    }
  }
  return 999;
}

function listChildFolders(parentFolder, sortByMonth) {
  const list = [];
  const iter = parentFolder.getFolders();
  while (iter.hasNext()) {
    const f = iter.next();
    if (f.isTrashed()) continue;
    const id = f.getId();
    const name = f.getName();
    list.push({
      id: id,
      name: name,
      url: buildFolderShareUrl(id)
    });
  }

  list.sort(function (a, b) {
    if (sortByMonth) {
      const rankA = getMonthRank(a.name);
      const rankB = getMonthRank(b.name);
      if (rankA !== rankB) return rankA - rankB;
    }
    return a.name.localeCompare(b.name, 'id');
  });

  return list;
}

function listBuktiFolders(monthFolder) {
  const children = listChildFolders(monthFolder, false);
  return children.map(function (item) {
    return {
      id: item.id,
      judul: item.name,
      name: item.name,
      link: item.url
    };
  });
}

function jsonOutput(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
