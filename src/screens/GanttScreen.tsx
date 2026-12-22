import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Layers,
  X,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme/colors';
import { PaymentMilestone, Project, ProjectPhase } from '../types/models';
import {
  formatCurrencyCOP,
  formatDateDayMonth,
  getTodayISO,
  isValidISODate,
  parseISODateSafe,
} from '../utils/schedule';

type GanttMode = 'phases' | 'milestones';
type ScaleMode = 'semanal' | 'mensual';

interface GanttRow {
  id: string;
  type: 'project' | 'phase' | 'milestone';
  name: string;
  subtitle?: string;
  startDate: Date;
  endDate: Date;
  progress?: number;
  status?: string;
  project: Project;
  phase?: ProjectPhase;
  milestone?: PaymentMilestone;
}

const LEFT_COL_WIDTH = 148;
const ROW_HEIGHT = 54;
const HEADER_HEIGHT = 40;

export default function GanttScreen() {
  const { projects, canEdit, updateProjectPhases, updateProjectMilestone } = useApp();

  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [ganttMode, setGanttMode] = useState<GanttMode>('phases');
  const [scale, setScale] = useState<ScaleMode>('semanal');

  // Quick edit modal for milestone or phase tapped in Gantt
  const [editingRow, setEditingRow] = useState<GanttRow | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editProgress, setEditProgress] = useState('0');

  const ganttData = useMemo(() => {
    const filtered =
      selectedProjectId === 'all'
        ? projects
        : projects.filter((p) => p.id === selectedProjectId);

    const allDates: number[] = [];
    filtered.forEach((p) => {
      if (p.startDate) allDates.push(parseISODateSafe(p.startDate).getTime());
      if (p.endDate) allDates.push(parseISODateSafe(p.endDate).getTime());
      if (ganttMode === 'phases') {
        (p.phases || []).forEach((ph) => {
          if (ph.startDate) allDates.push(parseISODateSafe(ph.startDate).getTime());
          if (ph.endDate) allDates.push(parseISODateSafe(ph.endDate).getTime());
        });
      } else {
        (p.paymentPlan || []).forEach((m) => {
          if (m.dueDate) allDates.push(parseISODateSafe(m.dueDate).getTime());
        });
      }
    });

    let globalMin = new Date();
    let globalMax = new Date();
    globalMax.setDate(globalMax.getDate() + 90);

    if (allDates.length > 0) {
      globalMin = new Date(Math.min(...allDates));
      globalMax = new Date(Math.max(...allDates));
      globalMin.setDate(globalMin.getDate() - 7);
      globalMax.setDate(globalMax.getDate() + 14);
    }

    const totalMs = Math.max(
      24 * 60 * 60 * 1000 * 14,
      globalMax.getTime() - globalMin.getTime()
    );
    const totalDays = Math.ceil(totalMs / (24 * 60 * 60 * 1000));

    const stepDays = scale === 'mensual' ? 30 : totalDays > 140 ? 14 : 7;
    const cols: Date[] = [];
    const cursor = new Date(globalMin.getTime());
    while (cursor <= globalMax) {
      cols.push(new Date(cursor.getTime()));
      cursor.setDate(cursor.getDate() + stepDays);
    }

    const colWidth = scale === 'mensual' ? 76 : 64;
    const chartWidth = Math.max(520, cols.length * colWidth);

    const rows: GanttRow[] = [];

    filtered.forEach((project) => {
      const pStart = project.startDate
        ? parseISODateSafe(project.startDate)
        : new Date();
      const pEnd = project.endDate
        ? parseISODateSafe(project.endDate)
        : new Date(pStart.getTime() + 90 * 24 * 60 * 60 * 1000);

      rows.push({
        id: `proj_${project.id}`,
        type: 'project',
        name: project.name,
        subtitle: `${project.progress || 0}% · ${project.clientName}`,
        startDate: pStart,
        endDate: pEnd > pStart ? pEnd : new Date(pStart.getTime() + 86400000),
        progress: project.progress || 0,
        status: project.status,
        project,
      });

      if (ganttMode === 'phases') {
        (project.phases || []).forEach((ph) => {
          const s = ph.startDate ? parseISODateSafe(ph.startDate) : pStart;
          let e = ph.endDate
            ? parseISODateSafe(ph.endDate)
            : new Date(s.getTime() + 21 * 86400000);
          if (e <= s) e = new Date(s.getTime() + 86400000 * 3);

          rows.push({
            id: `phase_${project.id}_${ph.id}`,
            type: 'phase',
            name: ph.name,
            subtitle: `${ph.progress || 0}%`,
            startDate: s,
            endDate: e,
            progress: ph.progress || 0,
            project,
            phase: ph,
          });
        });
      } else {
        const sorted = [...(project.paymentPlan || [])].sort((a, b) => {
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return a.dueDate.localeCompare(b.dueDate);
        });

        sorted.forEach((m, idx) => {
          const mStart =
            idx > 0 && sorted[idx - 1].dueDate
              ? parseISODateSafe(sorted[idx - 1].dueDate)
              : pStart;
          let mEnd = m.dueDate
            ? parseISODateSafe(m.dueDate)
            : new Date(mStart.getTime() + 20 * 86400000);
          if (mEnd <= mStart) mEnd = new Date(mStart.getTime() + 86400000 * 3);

          rows.push({
            id: `ms_${project.id}_${m.id}`,
            type: 'milestone',
            name: m.name,
            subtitle: formatCurrencyCOP(m.amount),
            startDate: mStart,
            endDate: mEnd,
            status: m.status,
            project,
            milestone: m,
          });
        });
      }
    });

    const todayX =
      ((Date.now() - globalMin.getTime()) / totalMs) * chartWidth;

    return { rows, cols, colWidth, chartWidth, globalMin, totalMs, todayX };
  }, [projects, selectedProjectId, ganttMode, scale]);

  const handleRowPress = (row: GanttRow) => {
    if (!canEdit || row.type === 'project') return;
    setEditingRow(row);
    if (row.type === 'phase' && row.phase) {
      setEditDate(row.phase.endDate || '');
      setEditProgress(String(row.phase.progress || 0));
    } else if (row.type === 'milestone' && row.milestone) {
      setEditDate(row.milestone.dueDate || '');
    }
  };

  const handleSaveQuickEdit = async () => {
    if (!editingRow) return;
    if (editDate.trim() && !isValidISODate(editDate)) {
      Alert.alert('Fecha inválida', 'Usa el formato AAAA-MM-DD.');
      return;
    }

    if (editingRow.type === 'phase' && editingRow.phase) {
      const prog = Math.max(0, Math.min(100, parseInt(editProgress, 10) || 0));
      const updatedPhases = (editingRow.project.phases || []).map((ph) =>
        ph.id === editingRow.phase!.id
          ? { ...ph, endDate: editDate.trim() || ph.endDate, progress: prog }
          : ph
      );
      await updateProjectPhases(editingRow.project, updatedPhases);
    } else if (editingRow.type === 'milestone' && editingRow.milestone) {
      await updateProjectMilestone(editingRow.project, editingRow.milestone.id, {
        dueDate: editDate.trim() || editingRow.milestone.dueDate,
      });
    }
    setEditingRow(null);
  };

  const handleToggleMilestoneStatus = async () => {
    if (!editingRow || !editingRow.milestone) return;
    const isPaid = editingRow.milestone.status === 'paid';
    await updateProjectMilestone(editingRow.project, editingRow.milestone.id, {
      status: isPaid ? 'pending' : 'paid',
      paidDate: isPaid ? null : getTodayISO(),
    });
    setEditingRow(null);
  };

  return (
    <View style={styles.container}>
      {/* Mode & Scale Controls */}
      <View style={styles.controlsBar}>
        <View style={styles.segmented}>
          <TouchableOpacity
            onPress={() => setGanttMode('phases')}
            style={[
              styles.segBtn,
              ganttMode === 'phases' && styles.segBtnActive,
            ]}
          >
            <Layers
              size={13}
              color={
                ganttMode === 'phases' ? colors.bgPrimary : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.segText,
                ganttMode === 'phases' && styles.segTextActive,
              ]}
            >
              Fases
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setGanttMode('milestones')}
            style={[
              styles.segBtn,
              ganttMode === 'milestones' && styles.segBtnActive,
            ]}
          >
            <Clock
              size={13}
              color={
                ganttMode === 'milestones'
                  ? colors.bgPrimary
                  : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.segText,
                ganttMode === 'milestones' && styles.segTextActive,
              ]}
            >
              Hitos
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.segmented}>
          <TouchableOpacity
            onPress={() => setScale('semanal')}
            style={[styles.segBtn, scale === 'semanal' && styles.segBtnActive]}
          >
            <Text
              style={[
                styles.segText,
                scale === 'semanal' && styles.segTextActive,
              ]}
            >
              Semanal
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setScale('mensual')}
            style={[styles.segBtn, scale === 'mensual' && styles.segBtnActive]}
          >
            <Text
              style={[
                styles.segText,
                scale === 'mensual' && styles.segTextActive,
              ]}
            >
              Mensual
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Project Filter Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.projectPillsWrap}
        contentContainerStyle={styles.projectPillsContent}
      >
        <TouchableOpacity
          onPress={() => setSelectedProjectId('all')}
          style={[
            styles.projPill,
            selectedProjectId === 'all' && styles.projPillActive,
          ]}
        >
          <Text
            style={[
              styles.projPillText,
              selectedProjectId === 'all' && styles.projPillTextActive,
            ]}
          >
            Todas ({projects.length})
          </Text>
        </TouchableOpacity>
        {projects.map((p) => {
          const active = selectedProjectId === p.id;
          return (
            <TouchableOpacity
              key={p.id}
              onPress={() => setSelectedProjectId(p.id)}
              style={[styles.projPill, active && styles.projPillActive]}
            >
              <Text
                style={[styles.projPillText, active && styles.projPillTextActive]}
                numberOfLines={1}
              >
                {p.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Legend */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.orange }]} />
          <Text style={styles.legendText}>Obra / En curso</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.teal }]} />
          <Text style={styles.legendText}>Completado</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.red }]} />
          <Text style={styles.legendText}>Hoy</Text>
        </View>
      </View>

      {/* Gantt Chart Matrix */}
      {ganttData.rows.length === 0 ? (
        <View style={styles.emptyBox}>
          <Calendar size={36} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Sin datos de cronograma</Text>
          <Text style={styles.emptySub}>
            Sincroniza o crea fases en tus obras para visualizarlas aquí.
          </Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }}>
          <View style={styles.ganttTable}>
            {/* Left Fixed Labels Column */}
            <View style={styles.leftColumn}>
              <View style={styles.leftHeader}>
                <Text style={styles.headerText}>Obra / Actividad</Text>
              </View>
              {ganttData.rows.map((row) => (
                <TouchableOpacity
                  key={row.id}
                  activeOpacity={row.type === 'project' ? 1 : 0.7}
                  onPress={() => handleRowPress(row)}
                  style={[
                    styles.leftCell,
                    row.type === 'project' && styles.projectRowBg,
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    {row.type === 'project' ? (
                      <Building2 size={12} color={colors.orange} />
                    ) : null}
                    <Text
                      style={[
                        styles.rowLabel,
                        row.type === 'project' && styles.rowLabelProject,
                      ]}
                      numberOfLines={1}
                    >
                      {row.name}
                    </Text>
                  </View>
                  {row.subtitle ? (
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {row.subtitle}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>

            {/* Right Horizontally Scrollable Timeline */}
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={{ width: ganttData.chartWidth, position: 'relative' }}>
                {/* Dates Header */}
                <View style={styles.timelineHeader}>
                  {ganttData.cols.map((col, idx) => (
                    <View
                      key={idx}
                      style={[styles.dateColHeader, { width: ganttData.colWidth }]}
                    >
                      <Text style={styles.dateColText}>
                        {formatDateDayMonth(col)}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* Today vertical line */}
                {ganttData.todayX >= 0 && ganttData.todayX <= ganttData.chartWidth && (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.todayLine,
                      {
                        left: ganttData.todayX,
                        height: HEADER_HEIGHT + ganttData.rows.length * ROW_HEIGHT,
                      },
                    ]}
                  >
                    <View style={styles.todayTag}>
                      <Text style={styles.todayTagText}>Hoy</Text>
                    </View>
                  </View>
                )}

                {/* Rows & Bars */}
                {ganttData.rows.map((row) => {
                  const leftPx = Math.max(
                    0,
                    ((row.startDate.getTime() - ganttData.globalMin.getTime()) /
                      ganttData.totalMs) *
                      ganttData.chartWidth
                  );
                  const endPx =
                    ((row.endDate.getTime() - ganttData.globalMin.getTime()) /
                      ganttData.totalMs) *
                    ganttData.chartWidth;
                  const barWidth = Math.max(26, endPx - leftPx);

                  const isDone =
                    row.type === 'phase'
                      ? (row.progress || 0) >= 100
                      : row.type === 'milestone'
                        ? row.status === 'paid'
                        : (row.progress || 0) >= 100;

                  return (
                    <View
                      key={row.id}
                      style={[
                        styles.timelineRow,
                        row.type === 'project' && styles.projectRowBg,
                      ]}
                    >
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => handleRowPress(row)}
                        style={[
                          styles.ganttBar,
                          {
                            left: leftPx,
                            width: barWidth,
                            backgroundColor:
                              row.type === 'project'
                                ? colors.orange
                                : isDone
                                  ? 'rgba(16, 185, 129, 0.22)'
                                  : 'rgba(255, 109, 0, 0.2)',
                            borderColor:
                              row.type === 'project'
                                ? colors.orangeDark
                                : isDone
                                  ? colors.teal
                                  : colors.orange,
                            borderWidth: row.type === 'project' ? 0 : 1.5,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.barText,
                            {
                              color:
                                row.type === 'project'
                                  ? colors.white
                                  : isDone
                                    ? colors.teal
                                    : colors.orange,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {row.type === 'project'
                            ? `${row.name} (${row.progress || 0}%)`
                            : row.type === 'phase'
                              ? `${row.name} · ${row.progress || 0}%`
                              : row.name}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </ScrollView>
      )}

      {/* Quick Edit Modal */}
      <Modal
        visible={Boolean(editingRow)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingRow(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setEditingRow(null)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {editingRow?.name}
              </Text>
              <TouchableOpacity
                onPress={() => setEditingRow(null)}
                style={styles.closeBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 12 }}>
              <View style={{ gap: 6 }}>
                <Text style={styles.inputLabel}>
                  {editingRow?.type === 'phase'
                    ? 'Fecha fin de fase (AAAA-MM-DD)'
                    : 'Fecha de vencimiento del hito (AAAA-MM-DD)'}
                </Text>
                <TextInput
                  style={styles.input}
                  value={editDate}
                  onChangeText={setEditDate}
                  placeholder="2026-08-30"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              {editingRow?.type === 'phase' && (
                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Porcentaje de avance (0 - 100)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    maxLength={3}
                    value={editProgress}
                    onChangeText={(t) => setEditProgress(t.replace(/[^0-9]/g, ''))}
                  />
                </View>
              )}

              {editingRow?.type === 'milestone' && editingRow.milestone && (
                <TouchableOpacity
                  onPress={handleToggleMilestoneStatus}
                  style={styles.toggleStatusBtn}
                >
                  <CheckCircle2 size={16} color={colors.teal} />
                  <Text style={styles.toggleStatusText}>
                    {editingRow.milestone.status === 'paid'
                      ? 'Marcar hito como Pendiente'
                      : 'Marcar hito como Completado / Pagado'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              onPress={handleSaveQuickEdit}
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>Guardar cambios</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  controlsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: 10,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
  },
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  segBtnActive: {
    backgroundColor: colors.orange,
  },
  segText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  segTextActive: {
    color: colors.bgPrimary,
  },
  projectPillsWrap: {
    maxHeight: 48,
    marginTop: spacing.sm,
  },
  projectPillsContent: {
    paddingHorizontal: spacing.lg,
    gap: 8,
    alignItems: 'center',
  },
  projPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 190,
  },
  projPillActive: {
    backgroundColor: colors.orangeSoft,
    borderColor: colors.orange,
  },
  projPillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  projPillTextActive: {
    color: colors.orange,
    fontWeight: '700',
  },
  legendRow: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  legendText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  ganttTable: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
  },
  leftColumn: {
    width: LEFT_COL_WIDTH,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    backgroundColor: colors.bgPrimary,
  },
  leftHeader: {
    height: HEADER_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  leftCell: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 2,
  },
  projectRowBg: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  rowLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  rowLabelProject: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  rowSub: {
    color: colors.textMuted,
    fontSize: 10,
  },
  timelineHeader: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dateColHeader: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.04)',
  },
  dateColText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  todayLine: {
    position: 'absolute',
    top: 0,
    width: 2,
    backgroundColor: colors.red,
    zIndex: 5,
  },
  todayTag: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: colors.red,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  todayTagText: {
    color: colors.white,
    fontSize: 9,
    fontWeight: '800',
  },
  timelineRow: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    position: 'relative',
  },
  ganttBar: {
    position: 'absolute',
    height: 26,
    borderRadius: 8,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  barText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.bgSecondary,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    flex: 1,
  },
  closeBtn: {
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  inputLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 14,
  },
  toggleStatusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  toggleStatusText: {
    color: colors.teal,
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: colors.orange,
    borderRadius: radius.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveBtnText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
