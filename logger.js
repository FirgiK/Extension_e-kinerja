(() => {
  if (globalThis.ExtLogger) return;

  const STORAGE_KEY = 'logs';
  const MAX_LOGS = 100;
  let writeQueue = Promise.resolve();

  function serializeDetail(detail) {
    if (detail === undefined) return undefined;
    if (detail instanceof Error) {
      return {
        name: detail.name,
        message: detail.message,
        stack: detail.stack
      };
    }
    try {
      return JSON.parse(JSON.stringify(detail, (_, value) => {
        if (value instanceof Error) {
          return { name: value.name, message: value.message, stack: value.stack };
        }
        return value;
      }));
    } catch {
      return String(detail);
    }
  }

  function log(level, source, message, detail) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      source,
      message: String(message),
      ...(detail !== undefined ? { detail: serializeDetail(detail) } : {})
    };

    const consoleFn = console[level] || console.log;
    if (detail !== undefined) {
      consoleFn(`[IsiLaporan:${source}] ${entry.message}`, entry.detail);
    } else {
      consoleFn(`[IsiLaporan:${source}] ${entry.message}`);
    }

    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      return Promise.resolve(entry);
    }

    writeQueue = writeQueue
      .then(async () => {
        const { [STORAGE_KEY]: existing = [] } = await chrome.storage.local.get(STORAGE_KEY);
        const list = Array.isArray(existing) ? existing : [];
        list.push(entry);
        const trimmed = list.length > MAX_LOGS ? list.slice(-MAX_LOGS) : list;
        await chrome.storage.local.set({ [STORAGE_KEY]: trimmed });
        return entry;
      })
      .catch((err) => {
        console.error('[IsiLaporan:logger] Gagal menyimpan log:', err);
      });

    return writeQueue;
  }

  async function getLogs() {
    const { [STORAGE_KEY]: existing = [] } = await chrome.storage.local.get(STORAGE_KEY);
    return Array.isArray(existing) ? existing : [];
  }

  async function clearLogs() {
    await chrome.storage.local.set({ [STORAGE_KEY]: [] });
  }

  function attachGlobalHandlers(source) {
    if (typeof globalThis.addEventListener !== 'function') return;

    globalThis.addEventListener('error', (event) => {
      log('error', source, event.message || 'Uncaught error', {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error
      });
    });

    globalThis.addEventListener('unhandledrejection', (event) => {
      log('error', source, 'Unhandled promise rejection', event.reason);
    });
  }

  globalThis.ExtLogger = {
    log,
    info: (source, message, detail) => log('info', source, message, detail),
    warn: (source, message, detail) => log('warn', source, message, detail),
    error: (source, message, detail) => log('error', source, message, detail),
    getLogs,
    clearLogs,
    attachGlobalHandlers
  };
})();
