import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AgendaEvent,
  AppUser,
  ProgressLog,
  Project,
  SyncAction,
  SyncEntity,
  SyncQueueItem,
} from '../types/models';

const STORAGE_KEY = 'habitech_cronograma_web_db_v1';

interface ProjectRecord {
  id: string;
  data: Project;
  updatedAt: number;
  pendingSync: boolean;
}

interface ProgressLogRecord {
  localId: string;
  remoteId: number | null;
  projectId: string;
  uploadDate: string;
  data: ProgressLog;
  pendingSync: boolean;
  deleted: boolean;
}

interface AgendaEventRecord {
  id: string;
  date: string;
  time: string;
  data: AgendaEvent;
  pendingSync: boolean;
  deleted: boolean;
}

interface WebStore {
  projects: Record<string, ProjectRecord>;
  progressLogs: Record<string, ProgressLogRecord>;
  agendaEvents: Record<string, AgendaEventRecord>;
  syncQueue: SyncQueueItem[];
  nextQueueId: number;
  meta: Record<string, string>;
}

const DEFAULT_STORE: WebStore = {
  projects: {},
  progressLogs: {},
  agendaEvents: {},
  syncQueue: [],
  nextQueueId: 1,
  meta: {},
};

let memoryStore: WebStore | null = null;

async function loadStore(): Promise<WebStore> {
  if (memoryStore) return memoryStore;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WebStore>;
      memoryStore = {
        projects: parsed.projects || {},
        progressLogs: parsed.progressLogs || {},
        agendaEvents: parsed.agendaEvents || {},
        syncQueue: Array.isArray(parsed.syncQueue) ? parsed.syncQueue : [],
        nextQueueId: typeof parsed.nextQueueId === 'number' ? parsed.nextQueueId : 1,
        meta: parsed.meta || {},
      };
      return memoryStore;
    }
  } catch {
    // Fallback to empty in-memory store
  }
  memoryStore = {
    ...DEFAULT_STORE,
    projects: {},
    progressLogs: {},
    agendaEvents: {},
    syncQueue: [],
    meta: {},
  };
  return memoryStore;
}

async function persistStore(store: WebStore): Promise<void> {
  memoryStore = store;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('[WebLocalDb] Could not persist to AsyncStorage:', err);
  }
}

export async function getLocalDb(): Promise<null> {
  await loadStore();
  return null;
}

// --- Metadata & Offline Auth Cache ---

export async function setMeta(key: string, value: string): Promise<void> {
  const store = await loadStore();
  store.meta[key] = value;
  await persistStore(store);
}

export async function getMeta(key: string): Promise<string | null> {
  const store = await loadStore();
  return Object.prototype.hasOwnProperty.call(store.meta, key)
    ? store.meta[key]
    : null;
}

export async function deleteMeta(key: string): Promise<void> {
  const store = await loadStore();
  delete store.meta[key];
  await persistStore(store);
}

export async function saveUserSessionLocal(user: AppUser, pin?: string): Promise<void> {
  await setMeta('user_session', JSON.stringify(user));
  if (pin) {
    const raw = await getMeta('offline_credentials');
    const creds: Record<string, { pin: string; user: AppUser }> = raw ? JSON.parse(raw) : {};
    creds[user.email.trim().toLowerCase()] = { pin, user };
    await setMeta('offline_credentials', JSON.stringify(creds));
  }
}

export async function getUserSessionLocal(): Promise<AppUser | null> {
  const raw = await getMeta('user_session');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AppUser;
  } catch {
    return null;
  }
}

export async function clearUserSessionLocal(): Promise<void> {
  await deleteMeta('user_session');
}

export async function verifyOfflineLogin(email: string, pin: string): Promise<AppUser | null> {
  const raw = await getMeta('offline_credentials');
  if (!raw) return null;
  try {
    const creds: Record<string, { pin: string; user: AppUser }> = JSON.parse(raw);
    const entry = creds[email.trim().toLowerCase()];
    if (entry && String(entry.pin) === String(pin)) {
      return entry.user;
    }
    return null;
  } catch {
    return null;
  }
}

// --- Projects Local Store ---

export async function getLocalProjects(): Promise<Project[]> {
  const store = await loadStore();
  return Object.values(store.projects)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => ({ ...r.data, pendingSync: r.pendingSync }));
}

export async function getLocalProjectById(id: string): Promise<Project | null> {
  const store = await loadStore();
  const row = store.projects[id];
  if (!row) return null;
  return { ...row.data, pendingSync: row.pendingSync };
}

export async function upsertLocalProject(
  project: Project,
  pendingSync: boolean
): Promise<void> {
  const store = await loadStore();
  const cleanProject: Project = { ...project, pendingSync };
  store.projects[project.id] = {
    id: project.id,
    data: cleanProject,
    updatedAt: Date.now(),
    pendingSync,
  };
  await persistStore(store);
}

export async function mergeRemoteProjectsIntoLocal(remoteProjects: Project[]): Promise<void> {
  const store = await loadStore();
  const remoteIds = new Set(remoteProjects.map((p) => p.id));
  const now = Date.now();

  for (let i = 0; i < remoteProjects.length; i++) {
    const proj = remoteProjects[i];
    const existing = store.projects[proj.id];
    if (existing?.pendingSync) continue;
    store.projects[proj.id] = {
      id: proj.id,
      data: { ...proj, pendingSync: false },
      updatedAt: now - i,
      pendingSync: false,
    };
  }

  for (const [id, row] of Object.entries(store.projects)) {
    if (!row.pendingSync && !remoteIds.has(id)) {
      delete store.projects[id];
    }
  }

  await persistStore(store);
}

// --- Progress Logs Local Store ---

export async function getLocalProgressLogs(projectId?: string): Promise<ProgressLog[]> {
  const store = await loadStore();
  return Object.values(store.progressLogs)
    .filter((r) => !r.deleted && (!projectId || r.projectId === projectId))
    .sort((a, b) => {
      const dateCmp = b.uploadDate.localeCompare(a.uploadDate);
      if (dateCmp !== 0) return dateCmp;
      return b.localId.localeCompare(a.localId);
    })
    .map((r) => ({ ...r.data, pendingSync: r.pendingSync }));
}

export async function upsertLocalProgressLog(
  log: ProgressLog,
  pendingSync: boolean
): Promise<void> {
  const store = await loadStore();
  const clean: ProgressLog = { ...log, pendingSync };
  store.progressLogs[log.localId] = {
    localId: log.localId,
    remoteId: log.remoteId ?? null,
    projectId: log.projectId,
    uploadDate: log.uploadDate,
    data: clean,
    pendingSync,
    deleted: false,
  };
  await persistStore(store);
}

export async function replaceLocalProgressLogAfterSync(
  oldLocalId: string,
  syncedLog: ProgressLog
): Promise<void> {
  const store = await loadStore();
  delete store.progressLogs[oldLocalId];
  store.progressLogs[syncedLog.localId] = {
    localId: syncedLog.localId,
    remoteId: syncedLog.remoteId ?? null,
    projectId: syncedLog.projectId,
    uploadDate: syncedLog.uploadDate,
    data: { ...syncedLog, pendingSync: false },
    pendingSync: false,
    deleted: false,
  };
  await persistStore(store);
}

export async function markLocalProgressLogDeleted(localId: string): Promise<void> {
  const store = await loadStore();
  if (store.progressLogs[localId]) {
    store.progressLogs[localId].deleted = true;
    await persistStore(store);
  }
}

export async function hardDeleteLocalProgressLog(localId: string): Promise<void> {
  const store = await loadStore();
  delete store.progressLogs[localId];
  await persistStore(store);
}

export async function mergeRemoteLogsIntoLocal(remoteLogs: ProgressLog[]): Promise<void> {
  const store = await loadStore();
  const remoteLocalIds = new Set(remoteLogs.map((l) => l.localId));

  for (const log of remoteLogs) {
    const existing = store.progressLogs[log.localId];
    if (existing && (existing.pendingSync || existing.deleted)) continue;
    store.progressLogs[log.localId] = {
      localId: log.localId,
      remoteId: log.remoteId ?? null,
      projectId: log.projectId,
      uploadDate: log.uploadDate,
      data: { ...log, pendingSync: false },
      pendingSync: false,
      deleted: false,
    };
  }

  for (const [localId, row] of Object.entries(store.progressLogs)) {
    if (!row.deleted && !row.pendingSync && !remoteLocalIds.has(localId)) {
      delete store.progressLogs[localId];
    }
  }

  await persistStore(store);
}

// --- Agenda Events Local Store ---

export async function getLocalAgendaEvents(): Promise<AgendaEvent[]> {
  const store = await loadStore();
  return Object.values(store.agendaEvents)
    .filter((r) => !r.deleted)
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.time.localeCompare(b.time);
    })
    .map((r) => ({ ...r.data, pendingSync: r.pendingSync }));
}

export async function upsertLocalAgendaEvent(
  event: AgendaEvent,
  pendingSync: boolean
): Promise<void> {
  const store = await loadStore();
  const clean: AgendaEvent = { ...event, pendingSync };
  store.agendaEvents[event.id] = {
    id: event.id,
    date: event.date,
    time: event.time || '08:00',
    data: clean,
    pendingSync,
    deleted: false,
  };
  await persistStore(store);
}

export async function markLocalAgendaEventDeleted(id: string): Promise<void> {
  const store = await loadStore();
  if (store.agendaEvents[id]) {
    store.agendaEvents[id].deleted = true;
    await persistStore(store);
  }
}

export async function hardDeleteLocalAgendaEvent(id: string): Promise<void> {
  const store = await loadStore();
  delete store.agendaEvents[id];
  await persistStore(store);
}

export async function mergeRemoteAgendaIntoLocal(remoteEvents: AgendaEvent[]): Promise<void> {
  const store = await loadStore();
  const remoteIds = new Set(remoteEvents.map((e) => e.id));

  for (const ev of remoteEvents) {
    const existing = store.agendaEvents[ev.id];
    if (existing && (existing.pendingSync || existing.deleted)) continue;
    store.agendaEvents[ev.id] = {
      id: ev.id,
      date: ev.date,
      time: ev.time || '08:00',
      data: { ...ev, pendingSync: false },
      pendingSync: false,
      deleted: false,
    };
  }

  for (const [id, row] of Object.entries(store.agendaEvents)) {
    if (!row.deleted && !row.pendingSync && !remoteIds.has(id)) {
      delete store.agendaEvents[id];
    }
  }

  await persistStore(store);
}

// --- Sync Queue ---

export async function enqueueSyncItem(
  entity: SyncEntity,
  action: SyncAction,
  recordId: string,
  payload: unknown
): Promise<void> {
  const store = await loadStore();
  const serialized = JSON.stringify(payload);
  const now = Date.now();

  if (action === 'UPSERT') {
    const existing = store.syncQueue.find(
      (i) => i.entity === entity && i.action === 'UPSERT' && i.recordId === recordId
    );
    if (existing) {
      existing.payload = serialized;
      existing.createdAt = now;
      existing.lastError = null;
      await persistStore(store);
      return;
    }
  } else if (action === 'DELETE') {
    store.syncQueue = store.syncQueue.filter(
      (i) => !(i.entity === entity && i.recordId === recordId)
    );
  }

  store.syncQueue.push({
    id: store.nextQueueId++,
    entity,
    action,
    recordId,
    payload: serialized,
    createdAt: now,
    attempts: 0,
    lastError: null,
  });
  await persistStore(store);
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const store = await loadStore();
  return [...store.syncQueue].sort((a, b) => a.id - b.id);
}

export async function getPendingSyncCount(): Promise<number> {
  const store = await loadStore();
  return store.syncQueue.length;
}

export async function removeSyncQueueItem(id: number): Promise<void> {
  const store = await loadStore();
  store.syncQueue = store.syncQueue.filter((i) => i.id !== id);
  await persistStore(store);
}

export async function removePendingQueueItemsForRecord(
  entity: SyncEntity,
  recordId: string
): Promise<void> {
  const store = await loadStore();
  store.syncQueue = store.syncQueue.filter(
    (i) => !(i.entity === entity && i.recordId === recordId)
  );
  await persistStore(store);
}

export async function recordSyncQueueFailure(id: number, errorMessage: string): Promise<void> {
  const store = await loadStore();
  const item = store.syncQueue.find((i) => i.id === id);
  if (item) {
    item.attempts += 1;
    item.lastError = errorMessage;
    await persistStore(store);
  }
}

export async function clearProjectPendingFlagIfSynced(projectId: string): Promise<void> {
  const store = await loadStore();
  const hasRemaining = store.syncQueue.some(
    (i) =>
      (i.entity === 'project_phases' && i.recordId === projectId) ||
      (i.entity === 'project_milestone' && i.recordId.startsWith(`${projectId}::`))
  );
  if (!hasRemaining) {
    const proj = await getLocalProjectById(projectId);
    if (proj) {
      await upsertLocalProject(proj, false);
    }
  }
}
