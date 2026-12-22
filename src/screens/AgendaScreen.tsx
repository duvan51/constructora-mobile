import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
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
  Circle,
  Clock,
  CloudOff,
  Edit3,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme/colors';
import { AgendaEvent } from '../types/models';
import { formatDateShort, getTodayISO, isValidISODate } from '../utils/schedule';

const EVENT_TYPES = [
  { id: 'visita', label: 'Visita de Obra', color: '#06b6d4' },
  { id: 'cliente', label: 'Reunión Cliente', color: '#10b981' },
  { id: 'comite', label: 'Comité / Cuadrilla', color: '#f59e0b' },
  { id: 'materiales', label: 'Materiales', color: '#a855f7' },
  { id: 'entrega', label: 'Entrega de Fase', color: '#ec4899' },
  { id: 'tramite', label: 'Trámite / Licencia', color: '#38bdf8' },
  { id: 'otro', label: 'Otro', color: '#94a3b8' },
];

const PRIORITIES = [
  { id: 'baja', label: 'Baja', color: '#94a3b8' },
  { id: 'normal', label: 'Normal', color: '#38bdf8' },
  { id: 'alta', label: 'Alta', color: '#f59e0b' },
  { id: 'urgente', label: 'Urgente', color: '#f43f5e' },
];

export default function AgendaScreen() {
  const {
    projects,
    agendaEvents,
    canEdit,
    isOnline,
    isSyncing,
    syncNow,
    saveAgendaEvent,
    deleteAgendaEvent,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'pending' | 'completed' | 'all'>('pending');
  const today = getTodayISO();

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState('visita');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('09:00');
  const [projectId, setProjectId] = useState<string>('general');
  const [location, setLocation] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [priority, setPriority] = useState('normal');
  const [notes, setNotes] = useState('');

  const metrics = useMemo(() => {
    const todayCount = agendaEvents.filter(
      (e) => e.date === today && e.status !== 'completed'
    ).length;
    const pendingCount = agendaEvents.filter(
      (e) => e.status !== 'completed' && e.status !== 'cancelled'
    ).length;
    const completedCount = agendaEvents.filter(
      (e) => e.status === 'completed'
    ).length;
    return { todayCount, pendingCount, completedCount };
  }, [agendaEvents, today]);

  const filteredEvents = useMemo(() => {
    return agendaEvents.filter((e) => {
      if (statusFilter === 'pending') {
        return e.status !== 'completed' && e.status !== 'cancelled';
      }
      if (statusFilter === 'completed') {
        return e.status === 'completed';
      }
      return true;
    });
  }, [agendaEvents, statusFilter]);

  const openNewModal = () => {
    setEditingId(null);
    setTitle('');
    setType('visita');
    setDate(today);
    setTime('09:00');
    setProjectId('general');
    setLocation('');
    setContactName('');
    setContactPhone('');
    setPriority('normal');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (ev: AgendaEvent) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setType(ev.type || 'visita');
    setDate(ev.date || today);
    setTime(ev.time || '09:00');
    setProjectId(ev.projectId || 'general');
    setLocation(ev.location || '');
    setContactName(ev.contactName || '');
    setContactPhone(ev.contactPhone || '');
    setPriority(ev.priority || 'normal');
    setNotes(ev.notes || '');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Título requerido', 'Ingresa un título para la cita o visita.');
      return;
    }
    if (!isValidISODate(date)) {
      Alert.alert('Fecha inválida', 'Usa el formato AAAA-MM-DD.');
      return;
    }

    const proj = projects.find((p) => p.id === projectId);
    await saveAgendaEvent({
      id: editingId || undefined,
      title: title.trim(),
      type,
      date: date.trim(),
      time: time.trim() || '09:00',
      duration: 60,
      projectId: projectId === 'general' ? null : projectId,
      projectName: proj ? proj.name : 'General',
      location: location.trim(),
      contactName: contactName.trim(),
      contactPhone: contactPhone.trim(),
      priority,
      status: 'scheduled',
      notes: notes.trim(),
    });
    setModalOpen(false);
  };

  const handleToggleDone = async (ev: AgendaEvent) => {
    if (!canEdit) return;
    await saveAgendaEvent({
      ...ev,
      status: ev.status === 'completed' ? 'scheduled' : 'completed',
    });
  };

  const handleDelete = (ev: AgendaEvent) => {
    Alert.alert('Eliminar cita', `¿Eliminar "${ev.title}" de la agenda?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => deleteAgendaEvent(ev.id),
      },
    ]);
  };

  const openCall = (phone: string) => {
    const clean = phone.replace(/\D/g, '');
    if (clean) Linking.openURL(`tel:${clean}`);
  };

  const openWhatsApp = (phone: string, evTitle: string, evDate: string) => {
    const clean = phone.replace(/\D/g, '');
    if (!clean) return;
    const full = clean.length === 10 ? `57${clean}` : clean;
    const msg = encodeURIComponent(
      `Hola, te escribo de Constructora Habitech respecto a: "${evTitle}" (${evDate}).`
    );
    Linking.openURL(`https://wa.me/${full}?text=${msg}`);
  };

  return (
    <View style={styles.container}>
      {/* KPI Strip */}
      <View style={styles.kpiRow}>
        <View style={styles.kpiCard}>
          <Text style={[styles.kpiValue, { color: colors.red }]}>
            {metrics.todayCount}
          </Text>
          <Text style={styles.kpiLabel}>Hoy</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiValue}>{metrics.pendingCount}</Text>
          <Text style={styles.kpiLabel}>Pendientes</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={[styles.kpiValue, { color: colors.teal }]}>
            {metrics.completedCount}
          </Text>
          <Text style={styles.kpiLabel}>Completadas</Text>
        </View>
      </View>

      {/* Filter Bar */}
      <View style={styles.filterRow}>
        {(
          [
            { id: 'pending', label: 'Pendientes' },
            { id: 'completed', label: 'Completadas' },
            { id: 'all', label: 'Todas' },
          ] as const
        ).map((f) => {
          const active = statusFilter === f.id;
          return (
            <TouchableOpacity
              key={f.id}
              onPress={() => setStatusFilter(f.id)}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text
                style={[styles.filterText, active && styles.filterTextActive]}
              >
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Events List */}
      <FlatList
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => {
              if (isOnline) syncNow();
            }}
            tintColor={colors.orange}
            colors={[colors.orange]}
          />
        }
        renderItem={({ item }) => {
          const typeMeta =
            EVENT_TYPES.find((t) => t.id === item.type) || EVENT_TYPES[0];
          const isDone = item.status === 'completed';
          const isToday = item.date === today;

          return (
            <View
              style={[
                styles.card,
                isToday && !isDone && { borderColor: colors.borderActive },
              ]}
            >
              <View style={styles.cardTop}>
                <TouchableOpacity
                  disabled={!canEdit}
                  onPress={() => handleToggleDone(item)}
                  style={{ paddingTop: 2 }}
                >
                  {isDone ? (
                    <CheckCircle2 size={21} color={colors.teal} />
                  ) : (
                    <Circle size={21} color={colors.textMuted} />
                  )}
                </TouchableOpacity>

                <View style={{ flex: 1, gap: 4 }}>
                  <Text
                    style={[styles.eventTitle, isDone && styles.eventTitleDone]}
                  >
                    {item.title}
                  </Text>
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.typeBadge,
                        { backgroundColor: `${typeMeta.color}22` },
                      ]}
                    >
                      <Text
                        style={[styles.typeBadgeText, { color: typeMeta.color }]}
                      >
                        {typeMeta.label}
                      </Text>
                    </View>
                    {isToday && !isDone && (
                      <View style={styles.todayPill}>
                        <Text style={styles.todayPillText}>HOY</Text>
                      </View>
                    )}
                    {item.pendingSync ? (
                      <View style={styles.offlineChip}>
                        <CloudOff size={10} color={colors.amber} />
                        <Text style={styles.offlineChipText}>Offline</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {canEdit && (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <TouchableOpacity
                      onPress={() => openEditModal(item)}
                      style={styles.iconBtn}
                    >
                      <Edit3 size={14} color={colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(item)}
                      style={[styles.iconBtn, { backgroundColor: colors.redSoft }]}
                    >
                      <Trash2 size={14} color={colors.red} />
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <View style={styles.metaGroup}>
                <View style={styles.metaRow}>
                  <Calendar size={12} color={colors.orange} />
                  <Text style={styles.metaText}>
                    {formatDateShort(item.date)}
                  </Text>
                  <Clock size={12} color={colors.textMuted} style={{ marginLeft: 8 }} />
                  <Text style={styles.metaText}>{item.time || '09:00'}</Text>
                </View>

                {item.projectName ? (
                  <View style={styles.metaRow}>
                    <Building2 size={12} color={colors.textMuted} />
                    <Text style={styles.metaTextMuted}>{item.projectName}</Text>
                  </View>
                ) : null}

                {item.location ? (
                  <View style={styles.metaRow}>
                    <MapPin size={12} color={colors.textMuted} />
                    <Text style={styles.metaTextMuted}>{item.location}</Text>
                  </View>
                ) : null}

                {item.notes ? (
                  <Text style={styles.notesText}>{item.notes}</Text>
                ) : null}
              </View>

              {item.contactPhone ? (
                <View style={styles.contactFooter}>
                  <Text style={styles.contactName} numberOfLines={1}>
                    {item.contactName || item.contactPhone}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => openCall(item.contactPhone!)}
                      style={styles.contactActionBtn}
                    >
                      <Phone size={13} color={colors.sky} />
                      <Text style={[styles.contactActionText, { color: colors.sky }]}>
                        Llamar
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        openWhatsApp(item.contactPhone!, item.title, item.date)
                      }
                      style={[
                        styles.contactActionBtn,
                        { backgroundColor: colors.tealSoft },
                      ]}
                    >
                      <MessageCircle size={13} color={colors.teal} />
                      <Text style={[styles.contactActionText, { color: colors.teal }]}>
                        WhatsApp
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Calendar size={40} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Sin citas programadas</Text>
            <Text style={styles.emptySub}>
              Crea visitas de obra, entregas o comités. Funciona sin internet y sincroniza al reconectar.
            </Text>
          </View>
        }
      />

      {canEdit && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openNewModal}
          style={styles.fab}
        >
          <Plus size={22} color={colors.white} />
        </TouchableOpacity>
      )}

      {/* Event Editor Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingId ? 'Editar Cita' : 'Nueva Cita / Visita de Obra'}
              </Text>
              <TouchableOpacity
                onPress={() => setModalOpen(false)}
                style={styles.iconBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 460 }}>
              <View style={{ gap: 12 }}>
                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Título *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ej: Visita técnica fundición losa"
                    placeholderTextColor={colors.textMuted}
                    value={title}
                    onChangeText={setTitle}
                  />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Tipo de evento</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {EVENT_TYPES.map((t) => {
                      const active = type === t.id;
                      return (
                        <TouchableOpacity
                          key={t.id}
                          onPress={() => setType(t.id)}
                          style={[
                            styles.filterChip,
                            active && styles.filterChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.filterText,
                              active && styles.filterTextActive,
                            ]}
                          >
                            {t.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={styles.inputLabel}>Fecha (AAAA-MM-DD)</Text>
                    <TextInput
                      style={styles.input}
                      value={date}
                      onChangeText={setDate}
                    />
                  </View>
                  <View style={{ width: 105, gap: 6 }}>
                    <Text style={styles.inputLabel}>Hora (HH:mm)</Text>
                    <TextInput
                      style={styles.input}
                      value={time}
                      onChangeText={setTime}
                      placeholder="09:00"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Obra relacionada</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    <TouchableOpacity
                      onPress={() => setProjectId('general')}
                      style={[
                        styles.filterChip,
                        projectId === 'general' && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterText,
                          projectId === 'general' && styles.filterTextActive,
                        ]}
                      >
                        General
                      </Text>
                    </TouchableOpacity>
                    {projects.map((p) => {
                      const active = projectId === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          onPress={() => setProjectId(p.id)}
                          style={[
                            styles.filterChip,
                            active && styles.filterChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.filterText,
                              active && styles.filterTextActive,
                            ]}
                          >
                            {p.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Prioridad</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {PRIORITIES.map((pr) => {
                      const active = priority === pr.id;
                      return (
                        <TouchableOpacity
                          key={pr.id}
                          onPress={() => setPriority(pr.id)}
                          style={[
                            styles.filterChip,
                            { flex: 1, alignItems: 'center' },
                            active && styles.filterChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.filterText,
                              active && styles.filterTextActive,
                            ]}
                          >
                            {pr.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Ubicación</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Dirección o frente de obra"
                    placeholderTextColor={colors.textMuted}
                    value={location}
                    onChangeText={setLocation}
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={styles.inputLabel}>Contacto</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Nombre"
                      placeholderTextColor={colors.textMuted}
                      value={contactName}
                      onChangeText={setContactName}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={styles.inputLabel}>Teléfono</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="phone-pad"
                      placeholder="300 000 0000"
                      placeholderTextColor={colors.textMuted}
                      value={contactPhone}
                      onChangeText={setContactPhone}
                    />
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Notas</Text>
                  <TextInput
                    style={[styles.input, { height: 74, textAlignVertical: 'top' }]}
                    multiline
                    placeholder="Observaciones adicionales..."
                    placeholderTextColor={colors.textMuted}
                    value={notes}
                    onChangeText={setNotes}
                  />
                </View>
              </View>
            </ScrollView>

            <TouchableOpacity onPress={handleSave} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>Guardar Cita</Text>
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
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: 'center',
  },
  kpiValue: {
    color: colors.orange,
    fontSize: 19,
    fontWeight: '800',
  },
  kpiLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.orangeSoft,
    borderColor: colors.orange,
  },
  filterText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  filterTextActive: {
    color: colors.orange,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 90,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  eventTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  eventTitleDone: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  todayPill: {
    backgroundColor: colors.redSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  todayPillText: {
    color: colors.red,
    fontSize: 10,
    fontWeight: '800',
  },
  offlineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  offlineChipText: {
    color: colors.amber,
    fontSize: 10,
    fontWeight: '700',
  },
  iconBtn: {
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  metaGroup: {
    gap: 5,
    paddingLeft: 31,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  metaTextMuted: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  notesText: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
    marginTop: 2,
  },
  contactFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  contactName: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  contactActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.skySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  contactActionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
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
    lineHeight: 19,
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
