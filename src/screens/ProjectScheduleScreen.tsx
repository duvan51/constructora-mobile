import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import {
  Calendar,
  Camera,
  CheckCircle2,
  Circle,
  CloudOff,
  Edit3,
  Image as ImageIcon,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { persistPhotoLocally } from '../db/syncEngine';
import { colors, radius, spacing } from '../theme/colors';
import { ProgressLog, ProgressMediaItem, ProjectPhase } from '../types/models';
import {
  formatDateShort,
  generateDefaultPhases,
  getPhaseDelayStatus,
  getStatusMeta,
  getTodayISO,
  isValidISODate,
} from '../utils/schedule';
import { ProjectsStackParamList } from '../navigation/RootNavigator';

type ScreenRouteProp = RouteProp<ProjectsStackParamList, 'ProjectSchedule'>;

const QUICK_STEPS = [0, 25, 50, 75, 100];

export default function ProjectScheduleScreen() {
  const route = useRoute<ScreenRouteProp>();
  const { projectId } = route.params;

  const {
    projects,
    progressLogs,
    canEdit,
    updateProjectPhases,
    saveProgressLog,
    deleteProgressLog,
  } = useApp();

  const project = useMemo(
    () => projects.find((p) => p.id === projectId),
    [projects, projectId]
  );

  const projectLogs = useMemo(
    () => progressLogs.filter((l) => l.projectId === projectId),
    [progressLogs, projectId]
  );

  const [subTab, setSubTab] = useState<'phases' | 'logs'>('phases');

  // --- Phase Modal State ---
  const [phaseModalOpen, setPhaseModalOpen] = useState(false);
  const [editingPhaseId, setEditingPhaseId] = useState<string | null>(null);
  const [phaseName, setPhaseName] = useState('');
  const [phaseStart, setPhaseStart] = useState('');
  const [phaseEnd, setPhaseEnd] = useState('');
  const [phaseProgress, setPhaseProgress] = useState('0');

  // --- Bitácora Log Modal State ---
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<ProgressLog | null>(null);
  const [logDesc, setLogDesc] = useState('');
  const [logDate, setLogDate] = useState(getTodayISO());
  const [logMedia, setLogMedia] = useState<ProgressMediaItem[]>([]);
  const [previewUri, setPreviewUri] = useState<string | null>(null);

  if (!project) {
    return (
      <View style={styles.centerEmpty}>
        <Text style={styles.emptyTitle}>Obra no encontrada en la copia local.</Text>
      </View>
    );
  }

  const phases = project.phases || [];
  const statusMeta = getStatusMeta(project.status);
  const computedProgress =
    phases.length > 0
      ? Math.round(
          phases.reduce((acc, ph) => acc + (Number(ph.progress) || 0), 0) /
            phases.length
        )
      : Math.max(0, Math.min(100, Number(project.progress) || 0));

  // --- Phase Actions ---

  const handleTogglePhaseComplete = async (phase: ProjectPhase) => {
    if (!canEdit) return;
    const nextProgress = phase.progress >= 100 ? 0 : 100;
    const updated = phases.map((p) =>
      p.id === phase.id ? { ...p, progress: nextProgress } : p
    );
    await updateProjectPhases(project, updated);
  };

  const handleSetPhaseProgress = async (phase: ProjectPhase, value: number) => {
    if (!canEdit) return;
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    const updated = phases.map((p) =>
      p.id === phase.id ? { ...p, progress: clamped } : p
    );
    await updateProjectPhases(project, updated);
  };

  const handleGenerateDefaults = async () => {
    if (!canEdit) return;
    const defaults = generateDefaultPhases(project.startDate, project.endDate);
    await updateProjectPhases(project, defaults);
  };

  const openNewPhaseModal = () => {
    setEditingPhaseId(null);
    setPhaseName('');
    setPhaseStart(project.startDate || getTodayISO());
    setPhaseEnd(project.endDate || getTodayISO());
    setPhaseProgress('0');
    setPhaseModalOpen(true);
  };

  const openEditPhaseModal = (phase: ProjectPhase) => {
    setEditingPhaseId(phase.id);
    setPhaseName(phase.name);
    setPhaseStart(phase.startDate || '');
    setPhaseEnd(phase.endDate || '');
    setPhaseProgress(String(phase.progress || 0));
    setPhaseModalOpen(true);
  };

  const handleSavePhaseModal = async () => {
    if (!phaseName.trim()) {
      Alert.alert('Campo requerido', 'Ingresa el nombre de la fase o actividad.');
      return;
    }
    if (phaseStart.trim() && !isValidISODate(phaseStart)) {
      Alert.alert('Fecha inválida', 'Usa el formato AAAA-MM-DD para la fecha de inicio.');
      return;
    }
    if (phaseEnd.trim() && !isValidISODate(phaseEnd)) {
      Alert.alert('Fecha inválida', 'Usa el formato AAAA-MM-DD para la fecha de fin.');
      return;
    }
    const parsedProg = Math.max(0, Math.min(100, parseInt(phaseProgress, 10) || 0));

    let updated: ProjectPhase[];
    if (editingPhaseId) {
      updated = phases.map((p) =>
        p.id === editingPhaseId
          ? {
              ...p,
              name: phaseName.trim(),
              startDate: phaseStart.trim(),
              endDate: phaseEnd.trim(),
              progress: parsedProg,
            }
          : p
      );
    } else {
      updated = [
        ...phases,
        {
          id: `phase_${Date.now()}`,
          name: phaseName.trim(),
          startDate: phaseStart.trim(),
          endDate: phaseEnd.trim(),
          progress: parsedProg,
        },
      ];
    }

    await updateProjectPhases(project, updated);
    setPhaseModalOpen(false);
  };

  const handleDeletePhase = (phase: ProjectPhase) => {
    Alert.alert(
      'Eliminar fase',
      `¿Eliminar "${phase.name}" del cronograma?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            const updated = phases.filter((p) => p.id !== phase.id);
            await updateProjectPhases(project, updated);
            setPhaseModalOpen(false);
          },
        },
      ]
    );
  };

  // --- Progress Log (Bitácora) Actions ---

  const openNewLogModal = () => {
    setEditingLog(null);
    setLogDesc('');
    setLogDate(getTodayISO());
    setLogMedia([]);
    setLogModalOpen(true);
  };

  const openEditLogModal = (log: ProgressLog) => {
    setEditingLog(log);
    setLogDesc(log.description);
    setLogDate(log.uploadDate || getTodayISO());
    setLogMedia(log.media || []);
    setLogModalOpen(true);
  };

  const pickPhoto = async (source: 'camera' | 'gallery') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permiso requerido', 'Habilita el permiso de cámara para tomar fotos.');
          return;
        }
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.65,
        });
        if (!res.canceled && res.assets?.[0]?.uri) {
          const savedUri = await persistPhotoLocally(res.assets[0].uri);
          setLogMedia((prev) => [
            ...prev,
            { fileBase64: savedUri, localUri: savedUri, fileType: 'image' },
          ]);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permiso requerido', 'Habilita el permiso de galería para elegir fotos.');
          return;
        }
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          quality: 0.65,
        });
        if (!res.canceled && res.assets?.length) {
          const added: ProgressMediaItem[] = [];
          for (const asset of res.assets) {
            const savedUri = await persistPhotoLocally(asset.uri);
            added.push({
              fileBase64: savedUri,
              localUri: savedUri,
              fileType: 'image',
            });
          }
          setLogMedia((prev) => [...prev, ...added]);
        }
      }
    } catch (err: any) {
      Alert.alert('Error con la imagen', err?.message || 'No se pudo adjuntar la foto.');
    }
  };

  const handleSaveLog = async () => {
    if (!logDesc.trim()) {
      Alert.alert('Descripción requerida', 'Describe el avance registrado en obra.');
      return;
    }
    if (!isValidISODate(logDate)) {
      Alert.alert('Fecha inválida', 'Usa el formato AAAA-MM-DD.');
      return;
    }

    await saveProgressLog({
      localId: editingLog?.localId,
      remoteId: editingLog?.remoteId ?? null,
      projectId: project.id,
      description: logDesc.trim(),
      uploadDate: logDate.trim(),
      media: logMedia,
      createdAt: editingLog?.createdAt,
    });
    setLogModalOpen(false);
  };

  const handleDeleteLog = (log: ProgressLog) => {
    Alert.alert(
      'Eliminar avance',
      '¿Seguro que deseas eliminar este registro de bitácora?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            await deleteProgressLog(log);
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Project Overview Header Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.heroTitle}>{project.name}</Text>
              <View style={styles.heroMetaRow}>
                <User size={13} color={colors.textMuted} />
                <Text style={styles.heroMetaText}>
                  {project.clientName}
                  {project.managerName ? ` · Residente: ${project.managerName}` : ''}
                </Text>
              </View>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.statusText, { color: statusMeta.color }]}>
                {statusMeta.label}
              </Text>
            </View>
          </View>

          <View style={styles.heroDates}>
            <Calendar size={13} color={colors.orange} />
            <Text style={styles.heroDateText}>
              {formatDateShort(project.startDate)} → {formatDateShort(project.endDate)}
            </Text>
            {project.pendingSync ? (
              <View style={styles.pendingChip}>
                <CloudOff size={11} color={colors.amber} />
                <Text style={styles.pendingChipText}>Pendiente sync</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.heroProgressWrap}>
            <View style={styles.heroProgressRow}>
              <Text style={styles.heroProgressLabel}>Progreso Físico Global</Text>
              <Text
                style={[
                  styles.heroProgressValue,
                  { color: computedProgress >= 100 ? colors.teal : colors.orange },
                ]}
              >
                {computedProgress}%
              </Text>
            </View>
            <View style={styles.progressTrackLarge}>
              <View
                style={[
                  styles.progressFillLarge,
                  {
                    width: `${computedProgress}%`,
                    backgroundColor:
                      computedProgress >= 100 ? colors.teal : colors.orange,
                  },
                ]}
              />
            </View>
          </View>
        </View>

        {/* Sub-tab Switcher: Fases vs Bitácora */}
        <View style={styles.subTabBar}>
          <TouchableOpacity
            onPress={() => setSubTab('phases')}
            style={[styles.subTabBtn, subTab === 'phases' && styles.subTabBtnActive]}
          >
            <Layers
              size={15}
              color={subTab === 'phases' ? colors.bgPrimary : colors.textSecondary}
            />
            <Text
              style={[
                styles.subTabText,
                subTab === 'phases' && styles.subTabTextActive,
              ]}
            >
              Fases ({phases.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setSubTab('logs')}
            style={[styles.subTabBtn, subTab === 'logs' && styles.subTabBtnActive]}
          >
            <Camera
              size={15}
              color={subTab === 'logs' ? colors.bgPrimary : colors.textSecondary}
            />
            <Text
              style={[
                styles.subTabText,
                subTab === 'logs' && styles.subTabTextActive,
              ]}
            >
              Bitácora ({projectLogs.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* TAB 1: CRONOGRAMA DE FASES */}
        {subTab === 'phases' && (
          <View style={{ gap: 12 }}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Cronograma de Fases</Text>
              {canEdit && (
                <TouchableOpacity
                  onPress={openNewPhaseModal}
                  style={styles.addBtn}
                >
                  <Plus size={15} color={colors.white} />
                  <Text style={styles.addBtnText}>Nueva Fase</Text>
                </TouchableOpacity>
              )}
            </View>

            {phases.length === 0 ? (
              <View style={styles.emptyCard}>
                <Layers size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>Sin fases planificadas</Text>
                <Text style={styles.emptySub}>
                  Agrega fases manualmente o genera las 3 etapas estándar (Obra Gris, Obra Blanca, Terminados).
                </Text>
                {canEdit && (
                  <TouchableOpacity
                    onPress={handleGenerateDefaults}
                    style={styles.secondaryActionBtn}
                  >
                    <Sparkles size={15} color={colors.orange} />
                    <Text style={styles.secondaryActionText}>
                      Generar fases por defecto
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              phases.map((phase) => {
                const delayState = getPhaseDelayStatus(phase);
                const stateBadge =
                  delayState === 'completed'
                    ? { label: 'Completada', color: colors.teal, bg: colors.tealSoft }
                    : delayState === 'delayed'
                      ? { label: 'Vencida', color: colors.red, bg: colors.redSoft }
                      : delayState === 'upcoming'
                        ? { label: 'Próxima', color: colors.sky, bg: colors.skySoft }
                        : { label: 'En curso', color: colors.orange, bg: colors.orangeSoft };

                return (
                  <View key={phase.id} style={styles.phaseCard}>
                    <View style={styles.phaseTop}>
                      <TouchableOpacity
                        disabled={!canEdit}
                        onPress={() => handleTogglePhaseComplete(phase)}
                        style={styles.checkBtn}
                      >
                        {phase.progress >= 100 ? (
                          <CheckCircle2 size={22} color={colors.teal} />
                        ) : (
                          <Circle size={22} color={colors.textMuted} />
                        )}
                      </TouchableOpacity>

                      <View style={{ flex: 1, gap: 3 }}>
                        <Text
                          style={[
                            styles.phaseName,
                            phase.progress >= 100 && styles.phaseNameDone,
                          ]}
                        >
                          {phase.name}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Calendar size={11} color={colors.textMuted} />
                          <Text style={styles.phaseDates}>
                            {formatDateShort(phase.startDate)} → {formatDateShort(phase.endDate)}
                          </Text>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={[styles.miniBadge, { backgroundColor: stateBadge.bg }]}>
                          <Text style={[styles.miniBadgeText, { color: stateBadge.color }]}>
                            {stateBadge.label}
                          </Text>
                        </View>
                        {canEdit && (
                          <TouchableOpacity
                            onPress={() => openEditPhaseModal(phase)}
                            style={styles.iconBtn}
                          >
                            <Edit3 size={15} color={colors.textSecondary} />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    {/* Phase Progress Bar */}
                    <View style={{ gap: 6 }}>
                      <View style={styles.progressHeader}>
                        <Text style={styles.progressLabel}>Avance reportado</Text>
                        <Text
                          style={[
                            styles.progressPct,
                            {
                              color:
                                phase.progress >= 100
                                  ? colors.teal
                                  : colors.orange,
                            },
                          ]}
                        >
                          {phase.progress || 0}%
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.min(100, phase.progress || 0)}%`,
                              backgroundColor:
                                phase.progress >= 100
                                  ? colors.teal
                                  : delayState === 'delayed'
                                    ? colors.red
                                    : colors.orange,
                            },
                          ]}
                        />
                      </View>
                    </View>

                    {/* Quick 1-tap Progress Controls for Field Work */}
                    {canEdit && (
                      <View style={styles.quickStepsRow}>
                        {QUICK_STEPS.map((pct) => {
                          const selected = (phase.progress || 0) === pct;
                          return (
                            <TouchableOpacity
                              key={pct}
                              onPress={() => handleSetPhaseProgress(phase, pct)}
                              style={[
                                styles.quickStepBtn,
                                selected && styles.quickStepBtnActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.quickStepText,
                                  selected && styles.quickStepTextActive,
                                ]}
                              >
                                {pct}%
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* TAB 2: BITÁCORA FOTOGRÁFICA */}
        {subTab === 'logs' && (
          <View style={{ gap: 12 }}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Bitácora de Avances</Text>
              {canEdit && (
                <TouchableOpacity onPress={openNewLogModal} style={styles.addBtn}>
                  <Camera size={15} color={colors.white} />
                  <Text style={styles.addBtnText}>Registrar Avance</Text>
                </TouchableOpacity>
              )}
            </View>

            {projectLogs.length === 0 ? (
              <View style={styles.emptyCard}>
                <ImageIcon size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>Sin registros fotográficos</Text>
                <Text style={styles.emptySub}>
                  Toma fotos de avance en obra incluso sin señal; se guardarán en el celular y subirán al reconectar.
                </Text>
              </View>
            ) : (
              projectLogs.map((log) => (
                <View key={log.localId} style={styles.logCard}>
                  <View style={styles.logHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={styles.logDate}>
                        {formatDateShort(log.uploadDate)}
                      </Text>
                      {log.pendingSync ? (
                        <View style={styles.pendingChip}>
                          <CloudOff size={10} color={colors.amber} />
                          <Text style={styles.pendingChipText}>Offline</Text>
                        </View>
                      ) : null}
                    </View>
                    {canEdit && (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          onPress={() => openEditLogModal(log)}
                          style={styles.iconBtn}
                        >
                          <Edit3 size={14} color={colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleDeleteLog(log)}
                          style={[styles.iconBtn, { backgroundColor: colors.redSoft }]}
                        >
                          <Trash2 size={14} color={colors.red} />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  <Text style={styles.logDescription}>{log.description}</Text>

                  {log.media && log.media.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8, marginTop: 6 }}
                    >
                      {log.media.map((m, idx) => {
                        const uri = m.localUri || m.fileBase64;
                        if (!uri) return null;
                        return (
                          <TouchableOpacity
                            key={idx}
                            onPress={() => setPreviewUri(uri)}
                          >
                            <Image source={{ uri }} style={styles.logThumb} />
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* PHASE EDITOR MODAL */}
      <Modal
        visible={phaseModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPhaseModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setPhaseModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingPhaseId ? 'Editar Fase' : 'Nueva Fase del Cronograma'}
              </Text>
              <TouchableOpacity
                onPress={() => setPhaseModalOpen(false)}
                style={styles.iconBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 12 }}>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Nombre de la fase *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: Cimentación y estructura"
                  placeholderTextColor={colors.textMuted}
                  value={phaseName}
                  onChangeText={setPhaseName}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Inicio (AAAA-MM-DD)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="2026-01-15"
                    placeholderTextColor={colors.textMuted}
                    value={phaseStart}
                    onChangeText={setPhaseStart}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Fin (AAAA-MM-DD)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="2026-03-30"
                    placeholderTextColor={colors.textMuted}
                    value={phaseEnd}
                    onChangeText={setPhaseEnd}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Avance actual (0 - 100%)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  maxLength={3}
                  value={phaseProgress}
                  onChangeText={(t) => setPhaseProgress(t.replace(/[^0-9]/g, ''))}
                />
              </View>
            </View>

            <View style={styles.modalFooter}>
              {editingPhaseId && (
                <TouchableOpacity
                  onPress={() => {
                    const target = phases.find((p) => p.id === editingPhaseId);
                    if (target) handleDeletePhase(target);
                  }}
                  style={styles.deleteBtn}
                >
                  <Trash2 size={16} color={colors.red} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={handleSavePhaseModal}
                style={[styles.primaryModalBtn, { flex: 1 }]}
              >
                <Text style={styles.primaryModalBtnText}>Guardar Fase</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* BITÁCORA LOG MODAL */}
      <Modal
        visible={logModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setLogModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setLogModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingLog ? 'Editar Avance' : 'Nuevo Registro de Bitácora'}
              </Text>
              <TouchableOpacity
                onPress={() => setLogModalOpen(false)}
                style={styles.iconBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }}>
              <View style={{ gap: 12 }}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Fecha (AAAA-MM-DD)</Text>
                  <TextInput
                    style={styles.input}
                    value={logDate}
                    onChangeText={setLogDate}
                    placeholder="2026-12-22"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Descripción del avance *</Text>
                  <TextInput
                    style={[styles.input, { height: 92, textAlignVertical: 'top' }]}
                    multiline
                    placeholder="Ej: Vaciado de columnas del segundo piso completado..."
                    placeholderTextColor={colors.textMuted}
                    value={logDesc}
                    onChangeText={setLogDesc}
                  />
                </View>

                {/* Camera / Gallery Pickers */}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    onPress={() => pickPhoto('camera')}
                    style={styles.mediaPickerBtn}
                  >
                    <Camera size={16} color={colors.orange} />
                    <Text style={styles.mediaPickerText}>Tomar Foto</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => pickPhoto('gallery')}
                    style={styles.mediaPickerBtn}
                  >
                    <ImageIcon size={16} color={colors.sky} />
                    <Text style={[styles.mediaPickerText, { color: colors.sky }]}>
                      Galería
                    </Text>
                  </TouchableOpacity>
                </View>

                {logMedia.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {logMedia.map((m, idx) => (
                      <View key={idx} style={{ position: 'relative' }}>
                        <Image
                          source={{ uri: m.localUri || m.fileBase64 }}
                          style={styles.logThumb}
                        />
                        <TouchableOpacity
                          onPress={() =>
                            setLogMedia((prev) => prev.filter((_, i) => i !== idx))
                          }
                          style={styles.removePhotoBtn}
                        >
                          <X size={12} color={colors.white} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={handleSaveLog}
              style={styles.primaryModalBtn}
            >
              <Text style={styles.primaryModalBtnText}>
                Guardar en Bitácora (Offline Ready)
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* FULLSCREEN IMAGE PREVIEW */}
      <Modal
        visible={Boolean(previewUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUri(null)}
      >
        <Pressable
          style={styles.previewBackdrop}
          onPress={() => setPreviewUri(null)}
        >
          {previewUri ? (
            <Image
              source={{ uri: previewUri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          ) : null}
          <TouchableOpacity
            onPress={() => setPreviewUri(null)}
            style={styles.previewClose}
          >
            <X size={22} color={colors.white} />
          </TouchableOpacity>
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
  centerEmpty: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: 36,
  },
  heroCard: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 12,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroMetaText: {
    color: colors.textSecondary,
    fontSize: 12,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  heroDates: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  heroDateText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  pendingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  pendingChipText: {
    color: colors.amber,
    fontSize: 10,
    fontWeight: '700',
  },
  heroProgressWrap: {
    gap: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  heroProgressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroProgressLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  heroProgressValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  progressTrackLarge: {
    height: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFillLarge: {
    height: '100%',
    borderRadius: radius.pill,
  },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 6,
  },
  subTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  subTabBtnActive: {
    backgroundColor: colors.orange,
  },
  subTabText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  subTabTextActive: {
    color: colors.bgPrimary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.orange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  addBtnText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: colors.borderActive,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.md,
    marginTop: 4,
  },
  secondaryActionText: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '700',
  },
  phaseCard: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 12,
  },
  phaseTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  checkBtn: {
    paddingTop: 1,
  },
  phaseName: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  phaseNameDone: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  phaseDates: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  miniBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  miniBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  iconBtn: {
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  progressPct: {
    fontSize: 13,
    fontWeight: '800',
  },
  progressTrack: {
    height: 7,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  quickStepsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: 4,
  },
  quickStepBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  quickStepBtnActive: {
    backgroundColor: colors.orangeSoft,
    borderColor: colors.orange,
  },
  quickStepText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  quickStepTextActive: {
    color: colors.orange,
  },
  logCard: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 8,
  },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logDate: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '700',
  },
  logDescription: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  logThumb: {
    width: 96,
    height: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  removePhotoBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 12,
    padding: 4,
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
  },
  modalTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  inputGroup: {
    gap: 6,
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
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  deleteBtn: {
    backgroundColor: colors.redSoft,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.35)',
    borderRadius: radius.md,
    padding: 13,
  },
  primaryModalBtn: {
    backgroundColor: colors.orange,
    borderRadius: radius.md,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryModalBtnText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  mediaPickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mediaPickerText: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '700',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '94%',
    height: '78%',
  },
  previewClose: {
    position: 'absolute',
    top: 48,
    right: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    padding: 10,
    borderRadius: 24,
  },
});
