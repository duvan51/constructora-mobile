import * as SQLite from 'expo-sqlite';
import {
  AgendaEvent,
  AppUser,
  ProgressLog,
  Project,
  SyncAction,
  SyncEntity,
  SyncQueueItem,
} from '../types/models';

const DB_NAME = 'habitech_cronograma_v1.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (!initPromise) {
    initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY NOT NULL,
          data TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          pending_sync INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS progress_logs (
          local_id TEXT PRIMARY KEY NOT NULL,
          remote_id INTEGER,
          project_id TEXT NOT NULL,
          upload_date TEXT NOT NULL,
          data TEXT NOT NULL,
          pending_sync INTEGER NOT NULL DEFAULT 0,
          deleted INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_logs_project ON progress_logs(project_id, upload_date DESC);

        CREATE TABLE IF NOT EXISTS agenda_events (
          id TEXT PRIMARY KEY NOT NULL,
          date TEXT NOT NULL,
          time TEXT NOT NULL DEFAULT '08:00',
          data TEXT NOT NULL,
          pending_sync INTEGER NOT NULL DEFAULT 0,
          deleted INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_agenda_date ON agenda_events(date ASC, time ASC);

        CREATE TABLE IF NOT EXISTS sync_queue (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entity TEXT NOT NULL,
          action TEXT NOT NULL,
          record_id TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT
        );

        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
      dbInstance = db;
      return db;
    })();
  }
  return initPromise;
}

// --- Metadata & Offline Auth Cache ---

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)',
    [key, value]
  );
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_meta WHERE key = ?',
    [key]
  );
  return row ? row.value : null;
}

export async function deleteMeta(key: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync('DELETE FROM app_meta WHERE key = ?', [key]);
}

export async function saveUserSessionLocal(user: AppUser, pin?: string): Promise<void> {
  await setMeta('user_session', JSON.stringify(user));
  if (pin) {
    // Cache verified credentials locally so the user can re-authenticate even without signal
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
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ data: string; pending_sync: number }>(
    'SELECT data, pending_sync FROM projects ORDER BY updated_at DESC'
  );
  return rows.map((r) => ({
    ...(JSON.parse(r.data) as Project),
    pendingSync: r.pending_sync === 1,
  }));
}

export async function getLocalProjectById(id: string): Promise<Project | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ data: string; pending_sync: number }>(
    'SELECT data, pending_sync FROM projects WHERE id = ?',
    [id]
  );
  if (!row) return null;
  return {
    ...(JSON.parse(row.data) as Project),
    pendingSync: row.pending_sync === 1,
  };
}

export async function upsertLocalProject(
  project: Project,
  pendingSync: boolean
): Promise<void> {
  const db = await getLocalDb();
  const cleanProject: Project = { ...project, pendingSync };
  await db.runAsync(
    'INSERT OR REPLACE INTO projects (id, data, updated_at, pending_sync) VALUES (?, ?, ?, ?)',
    [project.id, JSON.stringify(cleanProject), Date.now(), pendingSync ? 1 : 0]
  );
}

/**
 * Replaces remote-synced projects while preserving any local projects that still have unsynced changes.
 */
export async function mergeRemoteProjectsIntoLocal(remoteProjects: Project[]): Promise<void> {
  const db = await getLocalDb();
  const pendingRows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM projects WHERE pending_sync = 1'
  );
  const pendingIds = new Set(pendingRows.map((r) => r.id));

  const remoteIds = new Set(remoteProjects.map((p) => p.id));

  await db.withTransactionAsync(async () => {
    const now = Date.now();
    for (let i = 0; i < remoteProjects.length; i++) {
      const proj = remoteProjects[i];
      if (pendingIds.has(proj.id)) {
        // Skip overwriting while local edits are queued; next push will reconcile
        continue;
      }
      await db.runAsync(
        'INSERT OR REPLACE INTO projects (id, data, updated_at, pending_sync) VALUES (?, ?, ?, 0)',
        [proj.id, JSON.stringify({ ...proj, pendingSync: false }), now - i]
      );
    }

    // Remove deleted remote projects only if they have no pending local changes
    const allLocal = await db.getAllAsync<{ id: string; pending_sync: number }>(
      'SELECT id, pending_sync FROM projects'
    );
    for (const row of allLocal) {
      if (row.pending_sync === 0 && !remoteIds.has(row.id)) {
        await db.runAsync('DELETE FROM projects WHERE id = ?', [row.id]);
      }
    }
  });
}

// --- Progress Logs Local Store ---

export async function getLocalProgressLogs(projectId?: string): Promise<ProgressLog[]> {
  const db = await getLocalDb();
  const rows = projectId
    ? await db.getAllAsync<{ data: string; pending_sync: number }>(
        'SELECT data, pending_sync FROM progress_logs WHERE project_id = ? AND deleted = 0 ORDER BY upload_date DESC, local_id DESC',
        [projectId]
      )
    : await db.getAllAsync<{ data: string; pending_sync: number }>(
        'SELECT data, pending_sync FROM progress_logs WHERE deleted = 0 ORDER BY upload_date DESC, local_id DESC'
      );

  return rows.map((r) => ({
    ...(JSON.parse(r.data) as ProgressLog),
    pendingSync: r.pending_sync === 1,
  }));
}

export async function upsertLocalProgressLog(
  log: ProgressLog,
  pendingSync: boolean
): Promise<void> {
  const db = await getLocalDb();
  const clean: ProgressLog = { ...log, pendingSync };
  await db.runAsync(
    `INSERT OR REPLACE INTO progress_logs
      (local_id, remote_id, project_id, upload_date, data, pending_sync, deleted)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
    [
      log.localId,
      log.remoteId ?? null,
      log.projectId,
      log.uploadDate,
      JSON.stringify(clean),
      pendingSync ? 1 : 0,
    ]
  );
}

export async function replaceLocalProgressLogAfterSync(
  oldLocalId: string,
  syncedLog: ProgressLog
): Promise<void> {
  const db = await getLocalDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM progress_logs WHERE local_id = ?', [oldLocalId]);
    await db.runAsync(
      `INSERT OR REPLACE INTO progress_logs
        (local_id, remote_id, project_id, upload_date, data, pending_sync, deleted)
       VALUES (?, ?, ?, ?, ?, 0, 0)`,
      [
        syncedLog.localId,
        syncedLog.remoteId ?? null,
        syncedLog.projectId,
        syncedLog.uploadDate,
        JSON.stringify({ ...syncedLog, pendingSync: false }),
      ]
    );
  });
}

export async function markLocalProgressLogDeleted(localId: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync('UPDATE progress_logs SET deleted = 1 WHERE local_id = ?', [localId]);
}

export async function hardDeleteLocalProgressLog(localId: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync('DELETE FROM progress_logs WHERE local_id = ?', [localId]);
}

export async function mergeRemoteLogsIntoLocal(remoteLogs: ProgressLog[]): Promise<void> {
  const db = await getLocalDb();
  const pendingRows = await db.getAllAsync<{ local_id: string }>(
    'SELECT local_id FROM progress_logs WHERE pending_sync = 1 OR deleted = 1'
  );
  const protectedIds = new Set(pendingRows.map((r) => r.local_id));
  const remoteLocalIds = new Set(remoteLogs.map((l) => l.localId));

  await db.withTransactionAsync(async () => {
    for (const log of remoteLogs) {
      if (protectedIds.has(log.localId)) continue;
      await db.runAsync(
        `INSERT OR REPLACE INTO progress_logs
          (local_id, remote_id, project_id, upload_date, data, pending_sync, deleted)
         VALUES (?, ?, ?, ?, ?, 0, 0)`,
        [
          log.localId,
          log.remoteId ?? null,
          log.projectId,
          log.uploadDate,
          JSON.stringify({ ...log, pendingSync: false }),
        ]
      );
    }

    const existing = await db.getAllAsync<{ local_id: string; pending_sync: number }>(
      'SELECT local_id, pending_sync FROM progress_logs WHERE deleted = 0'
    );
    for (const row of existing) {
      if (row.pending_sync === 0 && !remoteLocalIds.has(row.local_id)) {
        await db.runAsync('DELETE FROM progress_logs WHERE local_id = ?', [row.local_id]);
      }
    }
  });
}

// --- Agenda Events Local Store ---

export async function getLocalAgendaEvents(): Promise<AgendaEvent[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ data: string; pending_sync: number }>(
    'SELECT data, pending_sync FROM agenda_events WHERE deleted = 0 ORDER BY date ASC, time ASC'
  );
  return rows.map((r) => ({
    ...(JSON.parse(r.data) as AgendaEvent),
    pendingSync: r.pending_sync === 1,
  }));
}

export async function upsertLocalAgendaEvent(
  event: AgendaEvent,
  pendingSync: boolean
): Promise<void> {
  const db = await getLocalDb();
  const clean: AgendaEvent = { ...event, pendingSync };
  await db.runAsync(
    `INSERT OR REPLACE INTO agenda_events (id, date, time, data, pending_sync, deleted)
     VALUES (?, ?, ?, ?, ?, 0)`,
    [event.id, event.date, event.time || '08:00', JSON.stringify(clean), pendingSync ? 1 : 0]
  );
}

export async function markLocalAgendaEventDeleted(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync('UPDATE agenda_events SET deleted = 1 WHERE id = ?', [id]);
}

export async function hardDeleteLocalAgendaEvent(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync('DELETE FROM agenda_events WHERE id = ?', [id]);
}

export async function mergeRemoteAgendaIntoLocal(remoteEvents: AgendaEvent[]): Promise<void> {
  const db = await getLocalDb();
  const protectedRows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM agenda_events WHERE pending_sync = 1 OR deleted = 1'
  );
  const protectedIds = new Set(protectedRows.map((r) => r.id));
  const remoteIds = new Set(remoteEvents.map((e) => e.id));

  await db.withTransactionAsync(async () => {
    for (const ev of remoteEvents) {
      if (protectedIds.has(ev.id)) continue;
      await db.runAsync(
        `INSERT OR REPLACE INTO agenda_events (id, date, time, data, pending_sync, deleted)
         VALUES (?, ?, ?, ?, 0, 0)`,
        [ev.id, ev.date, ev.time || '08:00', JSON.stringify({ ...ev, pendingSync: false })]
      );
    }

    const existing = await db.getAllAsync<{ id: string; pending_sync: number }>(
      'SELECT id, pending_sync FROM agenda_events WHERE deleted = 0'
    );
    for (const row of existing) {
      if (row.pending_sync === 0 && !remoteIds.has(row.id)) {
        await db.runAsync('DELETE FROM agenda_events WHERE id = ?', [row.id]);
      }
    }
  });
}

// --- Sync Queue ---

export async function enqueueSyncItem(
  entity: SyncEntity,
  action: SyncAction,
  recordId: string,
  payload: unknown
): Promise<void> {
  const db = await getLocalDb();
  const serialized = JSON.stringify(payload);
  const now = Date.now();

  // Coalesce repeated UPSERT edits to the same record so we only push the freshest state
  if (action === 'UPSERT') {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM sync_queue WHERE entity = ? AND action = ? AND record_id = ?',
      [entity, 'UPSERT', recordId]
    );
    if (existing) {
      await db.runAsync(
        'UPDATE sync_queue SET payload = ?, created_at = ?, last_error = NULL WHERE id = ?',
        [serialized, now, existing.id]
      );
      return;
    }
  } else if (action === 'DELETE') {
    // If deleting a record that had a pending UPSERT, remove that stale UPSERT first
    await db.runAsync(
      'DELETE FROM sync_queue WHERE entity = ? AND record_id = ?',
      [entity, recordId]
    );
  }

  await db.runAsync(
    'INSERT INTO sync_queue (entity, action, record_id, payload, created_at) VALUES (?, ?, ?, ?, ?)',
    [entity, action, recordId, serialized, now]
  );
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    'SELECT id, entity, action, record_id, payload, created_at, attempts, last_error FROM sync_queue ORDER BY id ASC'
  );
  return rows.map((r) => ({
    id: r.id,
    entity: r.entity as SyncEntity,
    action: r.action as SyncAction,
    recordId: r.record_id,
    payload: r.payload,
    createdAt: r.created_at,
    attempts: r.attempts,
    lastError: r.last_error,
  }));
}

export async function getPendingSyncCount(): Promise<number> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM sync_queue'
  );
  return row?.count ?? 0;
}

export async function removeSyncQueueItem(id: number): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync('DELETE FROM sync_queue WHERE id = ?', [id]);
}

export async function removePendingQueueItemsForRecord(
  entity: SyncEntity,
  recordId: string
): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    'DELETE FROM sync_queue WHERE entity = ? AND record_id = ?',
    [entity, recordId]
  );
}

export async function recordSyncQueueFailure(id: number, errorMessage: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    'UPDATE sync_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?',
    [errorMessage, id]
  );
}

export async function clearProjectPendingFlagIfSynced(projectId: string): Promise<void> {
  const db = await getLocalDb();
  const remaining = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM sync_queue
     WHERE (entity = 'project_phases' AND record_id = ?)
        OR (entity = 'project_milestone' AND record_id LIKE ?)`,
    [projectId, `${projectId}::%`]
  );
  if (!remaining || remaining.count === 0) {
    const proj = await getLocalProjectById(projectId);
    if (proj) {
      await upsertLocalProject(proj, false);
    }
  }
}
