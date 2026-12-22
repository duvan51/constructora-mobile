import React, { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AlertTriangle,
  Calendar,
  ChevronRight,
  CloudOff,
  HardHat,
  MapPin,
  Search,
  User,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme/colors';
import { Project } from '../types/models';
import {
  formatDateShort,
  getPhaseDelayStatus,
  getStatusMeta,
} from '../utils/schedule';
import { ProjectsStackParamList } from '../navigation/RootNavigator';

type NavProp = NativeStackNavigationProp<ProjectsStackParamList, 'ProjectsList'>;

const STATUS_FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'active', label: 'En ejecución' },
  { id: 'planning', label: 'Planeación' },
  { id: 'completed', label: 'Completadas' },
];

export default function ProjectsListScreen() {
  const navigation = useNavigation<NavProp>();
  const { projects, isOnline, isSyncing, syncNow } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q) ||
        (p.managerName || '').toLowerCase().includes(q) ||
        (p.location?.address || '').toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  const metrics = useMemo(() => {
    const active = projects.filter((p) => p.status === 'active').length;
    const avgProgress =
      projects.length > 0
        ? Math.round(
            projects.reduce((acc, p) => acc + (Number(p.progress) || 0), 0) /
              projects.length
          )
        : 0;
    const delayedPhases = projects.reduce((count, p) => {
      const delayed = (p.phases || []).filter(
        (ph) => getPhaseDelayStatus(ph) === 'delayed'
      ).length;
      return count + delayed;
    }, 0);
    return { active, avgProgress, delayedPhases };
  }, [projects]);

  const renderProjectCard = ({ item }: { item: Project }) => {
    const statusMeta = getStatusMeta(item.status);
    const phases = item.phases || [];
    const completedPhases = phases.filter((ph) => ph.progress >= 100).length;
    const delayedCount = phases.filter(
      (ph) => getPhaseDelayStatus(ph) === 'delayed'
    ).length;

    const progressVal =
      phases.length > 0
        ? Math.round(
            phases.reduce((acc, ph) => acc + (Number(ph.progress) || 0), 0) /
              phases.length
          )
        : Math.max(0, Math.min(100, Number(item.progress) || 0));

    return (
      <TouchableOpacity
        activeOpacity={0.82}
        style={styles.card}
        onPress={() =>
          navigation.navigate('ProjectSchedule', {
            projectId: item.id,
            projectName: item.name,
          })
        }
      >
        {/* Top Row: Title + Status */}
        <View style={styles.cardHeader}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {item.name}
              </Text>
            </View>
            <View style={styles.clientRow}>
              <User size={12} color={colors.textMuted} />
              <Text style={styles.clientText} numberOfLines={1}>
                {item.clientName || 'Sin cliente'}
                {item.managerName ? ` · PM: ${item.managerName}` : ''}
              </Text>
            </View>
          </View>

          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.statusText, { color: statusMeta.color }]}>
                {statusMeta.label}
              </Text>
            </View>
            {item.pendingSync ? (
              <View style={styles.pendingPill}>
                <CloudOff size={10} color={colors.amber} />
                <Text style={styles.pendingText}>Pendiente</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Dates & Location */}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Calendar size={12} color={colors.orange} />
            <Text style={styles.metaText}>
              {formatDateShort(item.startDate)} → {formatDateShort(item.endDate)}
            </Text>
          </View>
        </View>
        {item.location?.address ? (
          <View style={styles.metaItem}>
            <MapPin size={12} color={colors.textMuted} />
            <Text style={styles.metaTextMuted} numberOfLines={1}>
              {item.location.address}
            </Text>
          </View>
        ) : null}

        {/* Progress Bar */}
        <View style={styles.progressSection}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>
              Fases: {completedPhases}/{phases.length}
            </Text>
            <Text
              style={[
                styles.progressPercent,
                { color: progressVal >= 100 ? colors.teal : colors.orange },
              ]}
            >
              {progressVal}%
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, progressVal)}%`,
                  backgroundColor:
                    progressVal >= 100 ? colors.teal : colors.orange,
                },
              ]}
            />
          </View>
        </View>

        {/* Footer: Delay alert + Open schedule hint */}
        <View style={styles.cardFooter}>
          {delayedCount > 0 ? (
            <View style={styles.delayChip}>
              <AlertTriangle size={12} color={colors.red} />
              <Text style={styles.delayText}>
                {delayedCount} fase(s) vencida(s)
              </Text>
            </View>
          ) : (
            <Text style={styles.okHint}>
              {phases.length === 0
                ? 'Sin fases definidas aún'
                : 'Cronograma al día'}
            </Text>
          )}
          <View style={styles.openHint}>
            <Text style={styles.openHintText}>Ver cronograma</Text>
            <ChevronRight size={15} color={colors.orange} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Summary KPIs */}
      <View style={styles.kpiRow}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiValue}>{metrics.active}</Text>
          <Text style={styles.kpiLabel}>Obras Activas</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={[styles.kpiValue, { color: colors.teal }]}>
            {metrics.avgProgress}%
          </Text>
          <Text style={styles.kpiLabel}>Avance Prom.</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text
            style={[
              styles.kpiValue,
              {
                color:
                  metrics.delayedPhases > 0 ? colors.red : colors.textPrimary,
              },
            ]}
          >
            {metrics.delayedPhases}
          </Text>
          <Text style={styles.kpiLabel}>Fases Vencidas</Text>
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchWrap}>
        <Search size={17} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar obra, cliente o residente..."
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Filter Chips */}
      <View style={styles.filterRow}>
        {STATUS_FILTERS.map((f) => {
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

      {/* Projects List */}
      <FlatList
        data={filteredProjects}
        keyExtractor={(item) => item.id}
        renderItem={renderProjectCard}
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
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <HardHat size={40} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>No hay obras para mostrar</Text>
            <Text style={styles.emptySub}>
              {isOnline
                ? 'Desliza hacia abajo para sincronizar con la base de datos de Supabase.'
                : 'Sin conexión y sin obras coincidentes en la copia local.'}
            </Text>
          </View>
        }
      />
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
    paddingHorizontal: 8,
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
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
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
    paddingBottom: 28,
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
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  clientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  clientText: {
    color: colors.textSecondary,
    fontSize: 12,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  pendingText: {
    color: colors.amber,
    fontSize: 10,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  metaTextMuted: {
    color: colors.textMuted,
    fontSize: 12,
    flex: 1,
  },
  progressSection: {
    gap: 6,
    marginTop: 2,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  progressPercent: {
    fontSize: 14,
    fontWeight: '800',
  },
  progressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  delayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.redSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  delayText: {
    color: colors.red,
    fontSize: 11,
    fontWeight: '700',
  },
  okHint: {
    color: colors.textMuted,
    fontSize: 12,
  },
  openHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  openHintText: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 56,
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
});
