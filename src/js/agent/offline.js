import { emit } from '../core/store.js';
import { collectionsService } from '../services/index.js';

const OFFLINE_KEY = 'monieway_agent_offline';
let memoryOffline = false;

export function isOfflineMode() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(OFFLINE_KEY) === '1';
    }
  } catch {
    // Ignore storage error
  }
  return memoryOffline;
}

export function setOfflineMode(offline) {
  const next = Boolean(offline);
  memoryOffline = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(OFFLINE_KEY, next ? '1' : '0');
    }
  } catch {
    // Ignore storage error
  }
  emit('agent:offline_changed', { offline: next });
  return next;
}

export async function getPendingSyncCount(agentId) {
  if (!agentId) return 0;
  const res = await collectionsService.list({
    filters: { agentId, syncState: 'queued' },
    pageSize: 1
  });
  return Number(res.total || 0);
}

export async function syncAgentQueue(agentId) {
  if (isOfflineMode()) {
    throw new Error('Switch back online before syncing queued entries.');
  }
  const res = await collectionsService.syncQueued(agentId);
  emit('agent:queue_synced', res);
  return res;
}
