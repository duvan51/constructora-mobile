import * as FileSystem from 'expo-file-system';
import {
  AgendaEvent,
  PaymentMilestone,
  ProgressLog,
  Project,
  ProjectPhase,
  SyncResult,
} from '../types/models';
import { calculateProjectProgressAndStatus } from '../utils/schedule';
import {
  clearProjectPendingFlagIfSynced,
  enqueueSyncItem,
  getMeta,
  getSyncQueue,
  hardDeleteLocalAgendaEvent,
  hardDeleteLocalProgressLog,
  markLocalAgendaEventDeleted,
  markLocalProgressLogDeleted,
  mergeRemoteAgendaIntoLocal,
  mergeRemoteLogsIntoLocal,
  mergeRemoteProjectsIntoLocal,
  recordSyncQueueFailure,
  removePendingQueueItemsForRecord,
  removeSyncQueueItem,
  replaceLocalProgressLogAfterSync,
  setMeta,
  upsertLocalAgendaEvent,
  upsertLocalProgressLog,
  upsertLocalProject,
} from './localDb';
import {
  deleteAgendaEventRemote,
  deleteProgressLogRemote,
  fetchRemoteAgendaEvents,
  fetchRemoteProgressLogs,
  fetchRemoteProjectsLight,
  pushAgendaEventToRemote,
  pushProgressLogToRemote,
  pushProjectMilestoneToRemote,
  pushProjectPhasesToRemote,
} from './supabaseClient';

let isSyncRunning = false;

/**
 * Copies a camera/gallery image into persistent local storage so it survives
 * app restarts while waiting for internet connectivity to sync.
 */
export async function persistPhotoLocally(sourceUri: string): Promise<string> {
  if (!FileSystem.documentDirectory) return sourceUri;
  const dir = `${FileSystem.documentDirectory}habitech_offline_media/`;
  const dirInfo = await FileSystem.getInfoAsync(dir);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  const dest = `${dir}photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  return dest;
}

// ============================================================================
// OFFLINE-FIRST MUTATIONS (Write to SQLite first, queue for Supabase sync)
// ============================================================================

export async function saveProjectPhasesOfflineFirst(
  project: Project,
  updatedPhases: ProjectPhase[]
): Promise<Project> {
  const { progress, status } = calculateProjectProgressAndStatus(project, updatedPhases);
  const updatedProject: Project = {
    ...project,
    phases: updatedPhases,
    progress,
    status,
    pendingSync: true,
  };

  await upsertLocalProject(updatedProject, true);
  await enqueueSyncItem('project_phases', 'UPSERT', project.id, {
    projectId: project.id,
    phases: updatedPhases,
  });

  return updatedProject;
}

export async function updateMilestoneOfflineFirst(
  project: Project,
  milestoneId: string,
  patch: Partial<Pick<PaymentMilestone, 'status' | 'paidDate' | 'dueDate'>>
): Promise<Project> {
  const updatedPlan = (project.paymentPlan || []).map((m) =>
    m.id === milestoneId ? { ...m, ...patch } : m
  );

  const updatedProject: Project = {
    ...project,
    paymentPlan: updatedPlan,
    pendingSync: true,
  };

  await upsertLocalProject(updatedProject, true);
  await enqueueSyncItem(
    'project_milestone',
    'UPSERT',
    `${project.id}::${milestoneId}`,
    {
      projectId: project.id,
      milestoneId,
      patch,
    }
  );

  return updatedProject;
}

export async function saveProgressLogOfflineFirst(
  logInput: Omit<ProgressLog, 'localId'> & { localId?: string }
): Promise<ProgressLog> {
  const localId =
    logInput.localId ||
    (logInput.remoteId
      ? `remote_${logInput.remoteId}`
      : `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  const log: ProgressLog = {
    ...logInput,
    localId,
    createdAt: logInput.createdAt || new Date().toISOString(),
    pendingSync: true,
  };

  await upsertLocalProgressLog(log, true);
  await enqueueSyncItem('progress_log', 'UPSERT', localId, log);
  return log;
}

export async function deleteProgressLogOfflineFirst(log: ProgressLog): Promise<void> {
  if (!log.remoteId) {
    // Created offline and never reached Supabase: clean local row and any queued UPSERT immediately
    await hardDeleteLocalProgressLog(log.localId);
    await removePendingQueueItemsForRecord('progress_log', log.localId);
    return;
  }

  await markLocalProgressLogDeleted(log.localId);
  await enqueueSyncItem('progress_log', 'DELETE', log.localId, {
    localId: log.localId,
    remoteId: log.remoteId,
  });
}

export async function saveAgendaEventOfflineFirst(
  eventInput: Omit<AgendaEvent, 'id'> & { id?: string }
): Promise<AgendaEvent> {
  const id =
    eventInput.id ||
    `ag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const event: AgendaEvent = {
    ...eventInput,
    id,
    updatedAt: new Date().toISOString(),
    createdAt: eventInput.createdAt || new Date().toISOString(),
    pendingSync: true,
  };

  await upsertLocalAgendaEvent(event, true);
  await enqueueSyncItem('agenda_event', 'UPSERT', id, event);
  return event;
}

export async function deleteAgendaEventOfflineFirst(eventId: string): Promise<void> {
  await markLocalAgendaEventDeleted(eventId);
  await enqueueSyncItem('agenda_event', 'DELETE', eventId, { id: eventId });
}

// ============================================================================
// BIDIRECTIONAL SYNC ENGINE (Push pending queue -> Pull fresh Supabase state)
// ============================================================================

export async function getLastSyncTimestamp(): Promise<number | null> {
  const raw = await getMeta('last_sync_at');
  if (!raw) return null;
  const num = Number(raw);
  return isNaN(num) ? null : num;
}

export async function syncWithSupabase(): Promise<SyncResult> {
  if (isSyncRunning) {
    return {
      success: true,
      pushed: 0,
      failed: 0,
      pulledProjects: 0,
      pulledLogs: 0,
      pulledAgenda: 0,
      timestamp: Date.now(),
    };
  }

  isSyncRunning = true;
  let pushed = 0;
  let failed = 0;
  let pulledProjects = 0;
  let pulledLogs = 0;
  let pulledAgenda = 0;
  let lastError: string | undefined;

  try {
    // 1. PUSH PENDING LOCAL QUEUE FIRST
    const queue = await getSyncQueue();
    for (const item of queue) {
      try {
        const payload = JSON.parse(item.payload);

        if (item.entity === 'project_phases' && item.action === 'UPSERT') {
          await pushProjectPhasesToRemote(payload.projectId, payload.phases);
          await removeSyncQueueItem(item.id);
          await clearProjectPendingFlagIfSynced(payload.projectId);
          pushed++;
        } else if (item.entity === 'project_milestone' && item.action === 'UPSERT') {
          await pushProjectMilestoneToRemote(
            payload.projectId,
            payload.milestoneId,
            payload.patch
          );
          await removeSyncQueueItem(item.id);
          await clearProjectPendingFlagIfSynced(payload.projectId);
          pushed++;
        } else if (item.entity === 'progress_log' && item.action === 'UPSERT') {
          const syncedLog = await pushProgressLogToRemote(payload as ProgressLog);
          await replaceLocalProgressLogAfterSync(item.recordId, syncedLog);
          await removeSyncQueueItem(item.id);
          pushed++;
        } else if (item.entity === 'progress_log' && item.action === 'DELETE') {
          if (!payload.skipRemote && payload.remoteId) {
            await deleteProgressLogRemote(Number(payload.remoteId));
          }
          await hardDeleteLocalProgressLog(item.recordId);
          await removeSyncQueueItem(item.id);
          pushed++;
        } else if (item.entity === 'agenda_event' && item.action === 'UPSERT') {
          const syncedEvent = await pushAgendaEventToRemote(payload as AgendaEvent);
          await upsertLocalAgendaEvent(syncedEvent, false);
          await removeSyncQueueItem(item.id);
          pushed++;
        } else if (item.entity === 'agenda_event' && item.action === 'DELETE') {
          await deleteAgendaEventRemote(item.recordId);
          await hardDeleteLocalAgendaEvent(item.recordId);
          await removeSyncQueueItem(item.id);
          pushed++;
        } else {
          await removeSyncQueueItem(item.id);
        }
      } catch (itemErr: any) {
        failed++;
        const msg = itemErr?.message || String(itemErr);
        lastError = msg;
        await recordSyncQueueFailure(item.id, msg);
      }
    }

    // 2. PULL FRESH DATA FROM SUPABASE INTO LOCAL SQLITE MIRROR
    try {
      const remoteProjects = await fetchRemoteProjectsLight();
      await mergeRemoteProjectsIntoLocal(remoteProjects);
      pulledProjects = remoteProjects.length;
    } catch (err: any) {
      lastError = err?.message || 'Error descargando obras';
    }

    try {
      const remoteLogs = await fetchRemoteProgressLogs();
      await mergeRemoteLogsIntoLocal(remoteLogs);
      pulledLogs = remoteLogs.length;
    } catch (err: any) {
      // Non-fatal: keep local cache
      console.warn('[Sync] progress_logs pull warning:', err?.message);
    }

    try {
      const remoteAgenda = await fetchRemoteAgendaEvents();
      await mergeRemoteAgendaIntoLocal(remoteAgenda);
      pulledAgenda = remoteAgenda.length;
    } catch (err: any) {
      console.warn('[Sync] agenda pull warning:', err?.message);
    }

    const now = Date.now();
    await setMeta('last_sync_at', String(now));

    return {
      success: failed === 0 && !lastError,
      pushed,
      failed,
      pulledProjects,
      pulledLogs,
      pulledAgenda,
      timestamp: now,
      error: lastError,
    };
  } finally {
    isSyncRunning = false;
  }
}
