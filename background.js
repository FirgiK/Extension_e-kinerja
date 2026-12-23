importScripts('logger.js');

ExtLogger.attachGlobalHandlers('background');

chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    const data = await chrome.storage.local.get(['done', 'logs']);
    const updates = {};
    if (!data.done || typeof data.done !== 'object') updates.done = {};
    if (!Array.isArray(data.logs)) updates.logs = [];
    if (Object.keys(updates).length > 0) {
      await chrome.storage.local.set(updates);
    }
    await ExtLogger.info('background', `Extension ${details.reason}`, {
      version: chrome.runtime.getManifest().version
    });
  } catch (err) {
    ExtLogger.error('background', 'Gagal inisialisasi saat onInstalled', err);
  }
});
