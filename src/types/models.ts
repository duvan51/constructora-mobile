export interface ProjectPhase {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  progress: number; // 0-100
}

export interface PaymentMilestone {
  id: string;
  name: string;
  percentage?: number;
  amount: number;
  dueDate?: string; // YYYY-MM-DD
  status: 'pending' | 'partial' | 'paid' | string;
  paidDate?: string | null;
  payments?: Array<{
    id: string;
    amount: number;
    date: string;
    method?: string;
    files?: Array<{ fileName?: string; fileType?: string; fileBase64?: string }>;
  }>;
}

export interface ProjectLocation {
  lat?: number;
  lng?: number;
  address?: string;
}

export interface Project {
  id: string;
  name: string;
  clientName: string;
  clientPhone?: string | null;
  clientEmail?: string | null;
  location: ProjectLocation;
  status: 'planning' | 'active' | 'completed' | string;
  totalCost: number;
  startDate?: string | null;
  endDate?: string | null;
  progress: number;
  managerName?: string | null;
  managerPhone?: string | null;
  phases: ProjectPhase[];
  paymentPlan: PaymentMilestone[];
  createdAt?: string;
  pendingSync?: boolean;
}

export interface ProgressMediaItem {
  fileBase64: string; // Public URL or data URI when synced; may be empty until uploaded
  fileType: 'image' | 'video';
  localUri?: string; // Local file:// path on device for offline display & upload
}

export interface ProgressLog {
  localId: string; // Always unique on device (e.g. "remote_42" or "local_171...")
  remoteId?: number | null; // BIGSERIAL id in Supabase progress_logs
  projectId: string;
  description: string;
  uploadDate: string; // YYYY-MM-DD
  media: ProgressMediaItem[];
  createdAt?: string;
  pendingSync?: boolean;
}

export interface AgendaEvent {
  id: string;
  title: string;
  type: string; // visita | cliente | comite | materiales | entrega | tramite | otro
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  duration: number; // minutes
  projectId?: string | null;
  projectName?: string;
  location?: string;
  contactName?: string;
  contactPhone?: string;
  notes?: string;
  priority: 'baja' | 'normal' | 'alta' | 'urgente' | 'low' | 'medium' | 'high' | string;
  status: 'scheduled' | 'pending' | 'completed' | 'cancelled' | string;
  attendees?: any[];
  createdAt?: string;
  updatedAt?: string;
  pendingSync?: boolean;
}

export interface AppUser {
  email: string;
  name: string;
  role: 'admin' | 'editor' | 'viewer' | 'seller' | 'design' | 'disign' | string;
}

export type SyncEntity =
  | 'project_phases'
  | 'project_milestone'
  | 'progress_log'
  | 'agenda_event';

export type SyncAction = 'UPSERT' | 'DELETE';

export interface SyncQueueItem {
  id: number;
  entity: SyncEntity;
  action: SyncAction;
  recordId: string;
  payload: string;
  createdAt: number;
  attempts: number;
  lastError?: string | null;
}

export interface SyncResult {
  success: boolean;
  pushed: number;
  failed: number;
  pulledProjects: number;
  pulledLogs: number;
  pulledAgenda: number;
  timestamp: number;
  error?: string;
}
