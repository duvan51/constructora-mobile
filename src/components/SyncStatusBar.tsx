import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Cloud,
  CloudOff,
  Database,
  LogOut,
  RefreshCw,
  UploadCloud,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme/colors';
import { formatRelativeTime } from '../utils/schedule';

function entityLabel(entity: string): string {
  switch (entity) {
    case 'project_phases':
      return 'Cronograma de Fases';
    case 'project_milestone':
      return 'Hito del Gantt';
    case 'progress_log':
      return 'Registro en Bitácora';
    case 'agenda_event':
      return 'Cita en Agenda';
    default:
      return entity;
  }
}

export default function SyncStatusBar() {
  const {
    user,
    isOnline,
    isSyncing,
    pendingCount,
    pendingQueue,
    lastSyncAt,
    syncError,
    projects,
    progressLogs,
    agendaEvents,
    syncNow,
    logout,
  } = useApp();

  const [modalVisible, setModalVisible] = useState(false);

  const barBg = !isOnline
    ? 'rgba(245, 158, 11, 0.16)'
    : pendingCount > 0
      ? 'rgba(255, 109, 0, 0.16)'
      : 'rgba(16, 185, 129, 0.12)';

  const barBorder = !isOnline
    ? 'rgba(245, 158, 11, 0.35)'
    : pendingCount > 0
      ? 'rgba(255, 109, 0, 0.4)'
      : 'rgba(16, 185, 129, 0.3)';

  const accentColor = !isOnline
    ? colors.amber
    : pendingCount > 0
      ? colors.orange
      : colors.teal;

  const statusText = isSyncing
    ? 'Sincronizando con Supabase...'
    : !isOnline
      ? pendingCount > 0
        ? `Sin internet · ${pendingCount} cambio(s) en copia local`
        : 'Sin internet · Usando copia local del celular'
      : pendingCount > 0
        ? `${pendingCount} cambio(s) por subir · Toca para sincronizar`
        : `En línea · Sincronizado ${formatRelativeTime(lastSyncAt).toLowerCase()}`;

  return (
    <>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => setModalVisible(true)}
        style={[
          styles.bar,
          { backgroundColor: barBg, borderBottomColor: barBorder },
        ]}
      >
        <View style={styles.barLeft}>
          {isSyncing ? (
            <ActivityIndicator size="small" color={colors.orange} />
          ) : !isOnline ? (
            <CloudOff size={15} color={colors.amber} />
          ) : pendingCount > 0 ? (
            <UploadCloud size={15} color={colors.orange} />
          ) : (
            <Cloud size={15} color={colors.teal} />
          )}
          <Text style={[styles.barText, { color: accentColor }]} numberOfLines={1}>
            {statusText}
          </Text>
        </View>

        {isOnline && !isSyncing && (
          <TouchableOpacity
            onPress={() => syncNow()}
            hitSlop={10}
            style={styles.refreshBtn}
          >
            <RefreshCw size={14} color={accentColor} />
          </TouchableOpacity>
        )}
      </TouchableOpacity>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setModalVisible(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Database size={20} color={colors.orange} />
                <Text style={styles.modalTitle}>Estado y Copia Local</Text>
              </View>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                style={styles.closeBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {/* Connectivity Card */}
              <View style={styles.infoBox}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Conexión actual</Text>
                  <View style={styles.badge}>
                    {isOnline ? (
                      <CheckCircle2 size={13} color={colors.teal} />
                    ) : (
                      <CloudOff size={13} color={colors.amber} />
                    )}
                    <Text
                      style={[
                        styles.badgeText,
                        { color: isOnline ? colors.teal : colors.amber },
                      ]}
                    >
                      {isOnline ? 'En línea (Supabase)' : 'Sin conexión (Offline)'}
                    </Text>
                  </View>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Última sincronización</Text>
                  <Text style={styles.infoValue}>
                    {formatRelativeTime(lastSyncAt)}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Usuario activo</Text>
                  <Text style={styles.infoValue}>
                    {user?.name} ({user?.role})
                  </Text>
                </View>
              </View>

              {/* Local SQLite Mirror Stats */}
              <Text style={styles.sectionHeading}>Copia guardada en este celular</Text>
              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{projects.length}</Text>
                  <Text style={styles.statLabel}>Obras</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{progressLogs.length}</Text>
                  <Text style={styles.statLabel}>Bitácora</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{agendaEvents.length}</Text>
                  <Text style={styles.statLabel}>Citas</Text>
                </View>
              </View>

              {/* Pending Sync Queue */}
              <Text style={styles.sectionHeading}>
                Cola de sincronización ({pendingCount} pendientes)
              </Text>
              {pendingQueue.length === 0 ? (
                <View style={styles.emptyQueue}>
                  <CheckCircle2 size={18} color={colors.teal} />
                  <Text style={styles.emptyQueueText}>
                    Todos los cambios locales están sincronizados con Supabase.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  {pendingQueue.map((item) => (
                    <View key={item.id} style={styles.queueItem}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.queueTitle}>
                          {entityLabel(item.entity)} · {item.action}
                        </Text>
                        <Text style={styles.queueSub}>
                          Guardado {formatRelativeTime(item.createdAt)}
                        </Text>
                        {item.lastError ? (
                          <Text style={styles.queueError} numberOfLines={2}>
                            Reintentos ({item.attempts}): {item.lastError}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {syncError ? (
                <View style={styles.errorBox}>
                  <AlertCircle size={15} color={colors.red} />
                  <Text style={styles.errorText}>{syncError}</Text>
                </View>
              ) : null}
            </ScrollView>

            {/* Footer Actions */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                disabled={!isOnline || isSyncing}
                onPress={async () => {
                  await syncNow();
                }}
                style={[
                  styles.syncButton,
                  (!isOnline || isSyncing) && { opacity: 0.5 },
                ]}
              >
                {isSyncing ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <RefreshCw size={16} color={colors.white} />
                )}
                <Text style={styles.syncButtonText}>
                  {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={async () => {
                  setModalVisible(false);
                  await logout();
                }}
                style={styles.logoutButton}
              >
                <LogOut size={16} color={colors.red} />
                <Text style={styles.logoutButtonText}>Cerrar sesión</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  barLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  barText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  refreshBtn: {
    padding: 4,
    marginLeft: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.bgSecondary,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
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
  closeBtn: {
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  infoBox: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  infoValue: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionHeading: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: 'center',
  },
  statNumber: {
    color: colors.orange,
    fontSize: 20,
    fontWeight: '800',
  },
  statLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  emptyQueue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.tealSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  emptyQueueText: {
    color: colors.teal,
    fontSize: 13,
    flex: 1,
  },
  queueItem: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderActive,
    padding: spacing.md,
  },
  queueTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  queueSub: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  queueError: {
    color: colors.red,
    fontSize: 11,
    marginTop: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: spacing.md,
    backgroundColor: colors.redSoft,
    padding: spacing.md,
    borderRadius: radius.sm,
  },
  errorText: {
    color: colors.red,
    fontSize: 12,
    flex: 1,
  },
  modalActions: {
    gap: 10,
    marginTop: spacing.sm,
  },
  syncButton: {
    backgroundColor: colors.orange,
    borderRadius: radius.md,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  syncButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  logoutButton: {
    backgroundColor: colors.redSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.3)',
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutButtonText: {
    color: colors.red,
    fontSize: 14,
    fontWeight: '600',
  },
});
