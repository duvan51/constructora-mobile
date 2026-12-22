import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import {
  AgendaEvent,
  AppUser,
  PaymentMilestone,
  ProgressLog,
  ProgressMediaItem,
  Project,
  ProjectPhase,
} from '../types/models';
import { calculateProjectProgressAndStatus } from '../utils/schedule';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn(
    '[Supabase] Faltan EXPO_PUBLIC_SUPABASE_URL o EXPO_PUBLIC_SUPABASE_ANON_KEY en .env'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

const SCHEDULE_COLUMNS_WITH_PLAN =
  'id,name,client_name,client_phone,client_email,location,status,total_cost,start_date,end_date,progress,manager_name,manager_phone,phases,payment_plan,created_at';

const SCHEDULE_COLUMNS_ULTRA_LIGHT =
  'id,name,client_name,client_phone,client_email,location,status,total_cost,start_date,end_date,progress,manager_name,manager_phone,phases,created_at';

let storageBucketUnavailable = false;

function mapProjectRow(row: any): Project {
  return {
    id: String(row.id),
    name: row.name || 'Obra sin nombre',
    clientName: row.client_name || '',
    clientPhone: row.client_phone || null,
    clientEmail: row.client_email || null,
    location: row.location || { address: '' },
    status: row.status || 'planning',
    totalCost: Number(row.total_cost) || 0,
    startDate: row.start_date || null,
    endDate: row.end_date || null,
    progress: Number(row.progress) || 0,
    managerName: row.manager_name || null,
    managerPhone: row.manager_phone || null,
    phases: Array.isArray(row.phases) ? row.phases : [],
    paymentPlan: Array.isArray(row.payment_plan) ? row.payment_plan : [],
    createdAt: row.created_at,
  };
}

function mapProgressLogRow(row: any): ProgressLog {
  const rawMedia = Array.isArray(row.media) ? row.media : [];
  const media: ProgressMediaItem[] = rawMedia.map((m: any) => ({
    fileBase64: m.fileBase64 || m.file_base64 || '',
    fileType: m.fileType === 'video' || m.file_type === 'video' ? 'video' : 'image',
  }));
  return {
    localId: `remote_${row.id}`,
    remoteId: Number(row.id),
    projectId: String(row.project_id),
    description: row.description || '',
    uploadDate: row.upload_date || '',
    media,
    createdAt: row.created_at,
    pendingSync: false,
  };
}

function mapAgendaRow(row: any): AgendaEvent {
  return {
    id: String(row.id),
    title: row.title || '',
    type: row.type || 'visita',
    date: row.date || '',
    time: row.time || '08:00',
    duration: Number(row.duration) || 60,
    projectId: row.project_id || null,
    projectName: row.project_name || '',
    location: row.location || '',
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    notes: row.notes || '',
    priority: row.priority || 'normal',
    status: row.status || 'scheduled',
    attendees: Array.isArray(row.attendees) ? row.attendees : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pendingSync: false,
  };
}

// --- Auth (Same custom `users` table + 4-digit PIN as web app) ---

export async function loginWithPinRemote(email: string, pin: string): Promise<AppUser> {
  const normalized = email.trim().toLowerCase();
  const { data, error } = await supabase
    .from('users')
    .select('email,name,role,pin')
    .eq('email', normalized)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      throw new Error('Usuario no encontrado en la base de datos.');
    }
    throw new Error(error.message || 'Error de conexión con Supabase.');
  }

  if (String(data.pin) !== String(pin)) {
    throw new Error('PIN incorrecto.');
  }

  return {
    email: data.email,
    name: data.name,
    role: data.role,
  };
}

// --- Projects (Batched lightweight fetch avoiding 57014 statement timeouts) ---

export async function fetchRemoteProjectsLight(): Promise<Project[]> {
  const { data: idRows, error: idError } = await supabase
    .from('projects')
    .select('id')
    .order('created_at', { ascending: false });

  if (idError) throw idError;
  if (!idRows || idRows.length === 0) return [];

  const allIds: string[] = idRows.map((r: any) => String(r.id));
  const batchSize = 4;
  const rows: any[] = [];

  for (let i = 0; i < allIds.length; i += batchSize) {
    const chunk = allIds.slice(i, i + batchSize);
    const { data: chunkData, error: chunkError } = await supabase
      .from('projects')
      .select(SCHEDULE_COLUMNS_WITH_PLAN)
      .in('id', chunk);

    if (!chunkError && chunkData) {
      rows.push(...chunkData);
      continue;
    }

    // Fallback: 1 by 1 so one heavy project with base64 receipts never breaks the whole list
    for (const singleId of chunk) {
      const { data: singleRow, error: singleErr } = await supabase
        .from('projects')
        .select(SCHEDULE_COLUMNS_WITH_PLAN)
        .eq('id', singleId)
        .maybeSingle();

      if (!singleErr && singleRow) {
        rows.push(singleRow);
      } else {
        const { data: ultraLight, error: ultraErr } = await supabase
          .from('projects')
          .select(SCHEDULE_COLUMNS_ULTRA_LIGHT)
          .eq('id', singleId)
          .maybeSingle();
        if (!ultraErr && ultraLight) {
          rows.push({ ...ultraLight, payment_plan: [] });
        }
      }
    }
  }

  const rowMap = new Map<string, any>(rows.map((r) => [String(r.id), r]));
  return allIds
    .map((id) => rowMap.get(id))
    .filter(Boolean)
    .map(mapProjectRow);
}

/**
 * Surgical update for project phases ONLY.
 * Avoids overwriting budget_items, payment_plan, notes, or contacts modified from the web app.
 */
export async function pushProjectPhasesToRemote(
  projectId: string,
  phases: ProjectPhase[]
): Promise<void> {
  const { data: current, error: readErr } = await supabase
    .from('projects')
    .select('status,progress,phases')
    .eq('id', projectId)
    .maybeSingle();

  if (readErr) throw readErr;

  const { progress, status } = calculateProjectProgressAndStatus(
    {
      progress: current?.progress ?? 0,
      status: current?.status ?? 'planning',
      phases: current?.phases ?? [],
    },
    phases
  );

  const { error: updateErr } = await supabase
    .from('projects')
    .update({
      phases,
      progress,
      status,
    })
    .eq('id', projectId);

  if (updateErr) throw updateErr;
}

/**
 * Surgical update for a single milestone inside payment_plan (used by Gantt screen).
 * Preserves all receipts/payments inside payment_plan that may have been edited on the web.
 */
export async function pushProjectMilestoneToRemote(
  projectId: string,
  milestoneId: string,
  patch: Partial<Pick<PaymentMilestone, 'status' | 'paidDate' | 'dueDate'>>
): Promise<void> {
  const { data: current, error: readErr } = await supabase
    .from('projects')
    .select('payment_plan')
    .eq('id', projectId)
    .maybeSingle();

  if (readErr) throw readErr;

  const plan: PaymentMilestone[] = Array.isArray(current?.payment_plan)
    ? current.payment_plan
    : [];

  const updatedPlan = plan.map((m) =>
    m.id === milestoneId ? { ...m, ...patch } : m
  );

  const { error: updateErr } = await supabase
    .from('projects')
    .update({ payment_plan: updatedPlan })
    .eq('id', projectId);

  if (updateErr) throw updateErr;
}

// --- Media Upload (Supabase Storage `habitech-media` with Base64 fallback) ---

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/=+$/, '');
  const bufferLength = (clean.length * 3) / 4;
  const bytes = new Uint8Array(Math.floor(bufferLength));
  let p = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const encoded1 = chars.indexOf(clean[i]);
    const encoded2 = chars.indexOf(clean[i + 1]);
    const encoded3 = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : 0;
    const encoded4 = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : 0;

    bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
    if (i + 2 < clean.length) {
      bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);
    }
    if (i + 3 < clean.length) {
      bytes[p++] = ((encoded3 & 3) << 6) | (encoded4 & 63);
    }
  }
  return bytes.buffer;
}

export async function uploadLocalPhotoToSupabase(
  folderPath: string,
  localUri: string
): Promise<string> {
  const base64 = await FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const dataUri = `data:image/jpeg;base64,${base64}`;

  if (storageBucketUnavailable) {
    return dataUri;
  }

  try {
    const filename = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.jpg`;
    const fullPath = `${folderPath}/${filename}`;
    const arrayBuffer = base64ToArrayBuffer(base64);

    const { error } = await supabase.storage
      .from('habitech-media')
      .upload(fullPath, arrayBuffer, {
        contentType: 'image/jpeg',
        cacheControl: '3600',
        upsert: true,
      });

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (msg.includes('bucket not found') || (error as any).statusCode === '404') {
        storageBucketUnavailable = true;
      }
      return dataUri;
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from('habitech-media').getPublicUrl(fullPath);

    return publicUrl || dataUri;
  } catch {
    return dataUri;
  }
}

// --- Progress Logs (Bitácora de obra) ---

export async function fetchRemoteProgressLogs(): Promise<ProgressLog[]> {
  const { data: idRows, error: idErr } = await supabase
    .from('progress_logs')
    .select('id')
    .order('upload_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(120);

  if (idErr) throw idErr;
  if (!idRows || idRows.length === 0) return [];

  const ids = idRows.map((r: any) => r.id);
  const rows: any[] = [];
  const batchSize = 8;

  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const { data, error } = await supabase
      .from('progress_logs')
      .select('id,project_id,description,upload_date,media,created_at')
      .in('id', chunk);

    if (!error && data) {
      rows.push(...data);
    } else {
      for (const singleId of chunk) {
        const { data: single } = await supabase
          .from('progress_logs')
          .select('id,project_id,description,upload_date,media,created_at')
          .eq('id', singleId)
          .maybeSingle();
        if (single) rows.push(single);
      }
    }
  }

  const map = new Map(rows.map((r) => [r.id, r]));
  return ids
    .map((id) => map.get(id))
    .filter(Boolean)
    .map(mapProgressLogRow);
}

export async function pushProgressLogToRemote(
  log: ProgressLog
): Promise<ProgressLog> {
  // Upload any offline-captured local photos first
  const processedMedia: Array<{ fileBase64: string; fileType: 'image' | 'video' }> = [];

  for (const item of log.media || []) {
    if (item.localUri && (!item.fileBase64 || item.fileBase64.startsWith('file://'))) {
      const uploadedUrlOrBase64 = await uploadLocalPhotoToSupabase(
        `progress/${log.projectId}`,
        item.localUri
      );
      processedMedia.push({
        fileBase64: uploadedUrlOrBase64,
        fileType: item.fileType || 'image',
      });
    } else if (item.fileBase64) {
      processedMedia.push({
        fileBase64: item.fileBase64,
        fileType: item.fileType || 'image',
      });
    }
  }

  const payload: any = {
    project_id: log.projectId,
    description: log.description,
    upload_date: log.uploadDate,
    media: processedMedia,
  };

  if (log.remoteId) {
    payload.id = log.remoteId;
  }

  const { data, error } = await supabase
    .from('progress_logs')
    .upsert(payload)
    .select('id,project_id,description,upload_date,media,created_at')
    .single();

  if (error) throw error;
  return mapProgressLogRow(data);
}

export async function deleteProgressLogRemote(remoteId: number): Promise<void> {
  const { error } = await supabase
    .from('progress_logs')
    .delete()
    .eq('id', remoteId);

  if (error) throw error;
}

// --- Agenda (Visitas y Citas de Obra) ---

export async function fetchRemoteAgendaEvents(): Promise<AgendaEvent[]> {
  const { data, error } = await supabase
    .from('agenda')
    .select('*')
    .order('date', { ascending: true })
    .order('time', { ascending: true });

  if (error) throw error;
  return (data || []).map(mapAgendaRow);
}

export async function pushAgendaEventToRemote(event: AgendaEvent): Promise<AgendaEvent> {
  const payload = {
    id: event.id,
    title: event.title,
    type: event.type || 'visita',
    date: event.date,
    time: event.time || '08:00',
    duration: Number(event.duration) || 60,
    project_id: event.projectId && event.projectId !== 'general' ? event.projectId : null,
    project_name: event.projectName || '',
    location: event.location || '',
    contact_name: event.contactName || '',
    contact_phone: event.contactPhone || '',
    notes: event.notes || '',
    priority: event.priority || 'normal',
    status: event.status || 'scheduled',
    attendees: event.attendees || [],
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('agenda')
    .upsert(payload)
    .select('*')
    .single();

  if (error) throw error;
  return mapAgendaRow(data);
}

export async function deleteAgendaEventRemote(id: string): Promise<void> {
  const { error } = await supabase.from('agenda').delete().eq('id', id);
  if (error) throw error;
}
