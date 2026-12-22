import { Project, ProjectPhase } from '../types/models';

/**
 * Generates default construction phases matching the web app's ProjectDetail.jsx
 */
export function generateDefaultPhases(
  startDateStr?: string | null,
  endDateStr?: string | null
): ProjectPhase[] {
  const phaseNames = ['Obra Gris', 'Obra Blanca', 'Terminados'];
  const phases: ProjectPhase[] = [];
  const now = Date.now();

  if (startDateStr && endDateStr) {
    const start = parseISODateSafe(startDateStr);
    const end = parseISODateSafe(endDateStr);
    if (end.getTime() > start.getTime()) {
      const durationMs = end.getTime() - start.getTime();
      const stepMs = durationMs / phaseNames.length;
      for (let i = 0; i < phaseNames.length; i++) {
        const pStart = new Date(start.getTime() + stepMs * i);
        const pEnd = new Date(start.getTime() + stepMs * (i + 1));
        phases.push({
          id: `phase_${i}_${now}`,
          name: phaseNames[i],
          startDate: toISODate(pStart),
          endDate: toISODate(pEnd),
          progress: 0,
        });
      }
      return phases;
    }
  }

  for (let i = 0; i < phaseNames.length; i++) {
    phases.push({
      id: `phase_${i}_${now}`,
      name: phaseNames[i],
      startDate: startDateStr || '',
      endDate: endDateStr || '',
      progress: 0,
    });
  }
  return phases;
}

/**
 * Recalculates global physical progress and status dynamically from project phases.
 * Exact parity with calculateProjectProgressAndStatus in constructora-habitech/src/components/ProjectDetail.jsx
 */
export function calculateProjectProgressAndStatus(
  project: Pick<Project, 'progress' | 'status' | 'phases'>,
  updatedPhases?: ProjectPhase[] | null,
  explicitStatus?: string | null
): { progress: number; status: string } {
  const phases = updatedPhases ?? project.phases ?? [];
  let calculatedProgress = Number(project.progress) || 0;

  if (phases.length > 0) {
    const totalPhaseProgress = phases.reduce(
      (acc, p) => acc + (Number(p.progress) || 0),
      0
    );
    calculatedProgress = Math.round(totalPhaseProgress / phases.length);
  }

  let nextStatus = explicitStatus || project.status || 'planning';

  if (!explicitStatus) {
    if (calculatedProgress === 100) {
      nextStatus = 'completed';
    } else if (calculatedProgress > 0) {
      nextStatus = 'active';
    } else if (project.status === 'completed' && calculatedProgress < 100) {
      nextStatus = 'active';
    }
  }

  return {
    progress: Math.max(0, Math.min(100, calculatedProgress)),
    status: nextStatus,
  };
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function toISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseISODateSafe(dateStr?: string | null): Date {
  if (!dateStr) return new Date();
  const clean = dateStr.trim().slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && !parts.some(isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  }
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function isValidISODate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return false;
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return 'Sin fecha';
  const d = parseISODateSafe(dateStr);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateDayMonth(d: Date): string {
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function formatCurrencyCOP(value: number): string {
  const num = Number(value) || 0;
  try {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(num);
  } catch {
    return `$${Math.round(num).toLocaleString('es-CO')}`;
  }
}

export function getStatusMeta(status?: string): {
  label: string;
  color: string;
  bg: string;
} {
  switch (status) {
    case 'completed':
      return { label: 'Completada', color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)' };
    case 'active':
      return { label: 'En ejecución', color: '#FF6D00', bg: 'rgba(255, 109, 0, 0.15)' };
    case 'paused':
      return { label: 'Pausada', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)' };
    default:
      return { label: 'Planeación', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)' };
  }
}

export function getPhaseDelayStatus(phase: ProjectPhase): 'completed' | 'delayed' | 'active' | 'upcoming' {
  if (phase.progress >= 100) return 'completed';
  const today = getTodayISO();
  if (phase.endDate && phase.endDate < today) return 'delayed';
  if (phase.startDate && phase.startDate > today) return 'upcoming';
  return 'active';
}

export function formatRelativeTime(timestamp?: number | null): string {
  if (!timestamp) return 'Nunca';
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 15) return 'Hace unos segundos';
  if (diffSec < 60) return `Hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `Hace ${diffHrs} h`;
  const d = new Date(timestamp);
  return `${formatDateDayMonth(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
