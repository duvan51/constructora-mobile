import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ChevronLeft,
  Cloud,
  CloudOff,
  RefreshCw,
  UploadCloud,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { useSyncModal } from './SyncStatusBar';
import { colors, radius } from '../theme/colors';

interface AppHeaderProps {
  title: string;
  showBrand?: boolean;
  canGoBack?: boolean;
  onBack?: () => void;
}

function formatCompactSyncLabel(
  isSyncing: boolean,
  isOnline: boolean,
  pendingCount: number,
  lastSyncAt?: number | null
): string {
  if (isSyncing) return 'Sincronizando';
  if (!isOnline) {
    return pendingCount > 0 ? `Offline · ${pendingCount}` : 'Offline';
  }
  if (pendingCount > 0) {
    return `${pendingCount} pend.`;
  }
  if (!lastSyncAt) return 'En línea';
  const diffSec = Math.floor((Date.now() - lastSyncAt) / 1000);
  if (diffSec < 60) return 'Al día';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin}m`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `Hace ${diffHrs}h`;
  return 'En línea';
}

export default function AppHeader({
  title,
  showBrand = false,
  canGoBack = false,
  onBack,
}: AppHeaderProps) {
  const { isOnline, isSyncing, pendingCount, lastSyncAt, syncNow } = useApp();
  const { openSyncModal } = useSyncModal();

  const { pillBg, pillBorder, accentColor } = useMemo(() => {
    if (!isOnline) {
      return {
        pillBg: 'rgba(245, 158, 11, 0.14)',
        pillBorder: 'rgba(245, 158, 11, 0.35)',
        accentColor: colors.amber,
      };
    }
    if (isSyncing || pendingCount > 0) {
      return {
        pillBg: 'rgba(255, 109, 0, 0.14)',
        pillBorder: 'rgba(255, 109, 0, 0.38)',
        accentColor: colors.orange,
      };
    }
    return {
      pillBg: 'rgba(16, 185, 129, 0.12)',
      pillBorder: 'rgba(16, 185, 129, 0.3)',
      accentColor: colors.teal,
    };
  }, [isOnline, isSyncing, pendingCount]);

  const statusLabel = formatCompactSyncLabel(
    isSyncing,
    isOnline,
    pendingCount,
    lastSyncAt
  );

  return (
    <View style={styles.header}>
      <View style={styles.left}>
        {canGoBack && onBack ? (
          <TouchableOpacity
            onPress={onBack}
            hitSlop={10}
            activeOpacity={0.75}
            style={styles.backBtn}
          >
            <ChevronLeft size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}

        {showBrand ? (
          <View style={styles.brandRow}>
            <Text style={styles.brandText}>HABITECH</Text>
            <View style={styles.brandDot} />
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          </View>
        ) : (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        )}
      </View>

      <View style={styles.right}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={openSyncModal}
          style={[
            styles.syncPill,
            { backgroundColor: pillBg, borderColor: pillBorder },
          ]}
        >
          {isSyncing ? (
            <ActivityIndicator size={12} color={colors.orange} />
          ) : !isOnline ? (
            <CloudOff size={13} color={colors.amber} />
          ) : pendingCount > 0 ? (
            <UploadCloud size={13} color={colors.orange} />
          ) : (
            <Cloud size={13} color={colors.teal} />
          )}
          <Text
            style={[styles.syncText, { color: accentColor }]}
            numberOfLines={1}
          >
            {statusLabel}
          </Text>
        </TouchableOpacity>

        {isOnline && !isSyncing ? (
          <TouchableOpacity
            onPress={() => syncNow()}
            hitSlop={8}
            activeOpacity={0.75}
            style={styles.refreshBtn}
          >
            <RefreshCw size={14} color={accentColor} />
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 48,
    backgroundColor: colors.bgSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  backBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  brandText: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  brandDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.textMuted,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  syncText: {
    fontSize: 11,
    fontWeight: '700',
  },
  refreshBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
