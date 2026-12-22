import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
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
import * as ImagePicker from 'expo-image-picker';
import {
  Building2,
  Camera,
  CloudOff,
  Image as ImageIcon,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { persistPhotoLocally } from '../db/syncEngine';
import { colors, radius, spacing } from '../theme/colors';
import { ProgressLog, ProgressMediaItem } from '../types/models';
import { formatDateShort, getTodayISO, isValidISODate } from '../utils/schedule';

export default function BitacoraScreen() {
  const {
    projects,
    progressLogs,
    canEdit,
    isOnline,
    isSyncing,
    syncNow,
    saveProgressLog,
    deleteProgressLog,
  } = useApp();

  const [filterProjectId, setFilterProjectId] = useState<string>('all');
  const [previewUri, setPreviewUri] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [uploadDate, setUploadDate] = useState(getTodayISO());
  const [media, setMedia] = useState<ProgressMediaItem[]>([]);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const filteredLogs = useMemo(() => {
    if (filterProjectId === 'all') return progressLogs;
    return progressLogs.filter((l) => l.projectId === filterProjectId);
  }, [progressLogs, filterProjectId]);

  const openNewModal = () => {
    const defaultProj =
      filterProjectId !== 'all' ? filterProjectId : projects[0]?.id || '';
    setTargetProjectId(defaultProj);
    setDescription('');
    setUploadDate(getTodayISO());
    setMedia([]);
    setModalOpen(true);
  };

  const pickPhoto = async (source: 'camera' | 'gallery') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permiso denegado', 'Activa la cámara en la configuración.');
          return;
        }
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.65,
        });
        if (!res.canceled && res.assets?.[0]?.uri) {
          const uri = await persistPhotoLocally(res.assets[0].uri);
          setMedia((prev) => [
            ...prev,
            { fileBase64: uri, localUri: uri, fileType: 'image' },
          ]);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permiso denegado', 'Activa el acceso a la galería.');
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
            const uri = await persistPhotoLocally(asset.uri);
            added.push({ fileBase64: uri, localUri: uri, fileType: 'image' });
          }
          setMedia((prev) => [...prev, ...added]);
        }
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'No se pudo cargar la foto.');
    }
  };

  const handleSave = async () => {
    if (!targetProjectId) {
      Alert.alert('Selecciona una obra', 'Debes elegir a qué obra pertenece el avance.');
      return;
    }
    if (!description.trim()) {
      Alert.alert('Descripción requerida', 'Escribe el detalle del avance.');
      return;
    }
    if (!isValidISODate(uploadDate)) {
      Alert.alert('Fecha inválida', 'Usa formato AAAA-MM-DD.');
      return;
    }

    await saveProgressLog({
      projectId: targetProjectId,
      description: description.trim(),
      uploadDate: uploadDate.trim(),
      media,
    });
    setModalOpen(false);
  };

  const handleDelete = (log: ProgressLog) => {
    Alert.alert('Eliminar registro', '¿Eliminar este avance de la bitácora?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => deleteProgressLog(log),
      },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Filter by project */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pillsWrap}
        contentContainerStyle={styles.pillsContent}
      >
        <TouchableOpacity
          onPress={() => setFilterProjectId('all')}
          style={[styles.pill, filterProjectId === 'all' && styles.pillActive]}
        >
          <Text
            style={[
              styles.pillText,
              filterProjectId === 'all' && styles.pillTextActive,
            ]}
          >
            Todas ({progressLogs.length})
          </Text>
        </TouchableOpacity>
        {projects.map((p) => {
          const active = filterProjectId === p.id;
          return (
            <TouchableOpacity
              key={p.id}
              onPress={() => setFilterProjectId(p.id)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text
                style={[styles.pillText, active && styles.pillTextActive]}
                numberOfLines={1}
              >
                {p.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={filteredLogs}
        keyExtractor={(item) => item.localId}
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
          const proj = projectMap.get(item.projectId);
          return (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Building2 size={13} color={colors.orange} />
                    <Text style={styles.projName} numberOfLines={1}>
                      {proj?.name || 'Obra'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.dateText}>
                      {formatDateShort(item.uploadDate)}
                    </Text>
                    {item.pendingSync ? (
                      <View style={styles.offlineChip}>
                        <CloudOff size={10} color={colors.amber} />
                        <Text style={styles.offlineChipText}>Pendiente subir</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {canEdit && (
                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    style={styles.trashBtn}
                  >
                    <Trash2 size={14} color={colors.red} />
                  </TouchableOpacity>
                )}
              </View>

              <Text style={styles.descText}>{item.description}</Text>

              {item.media && item.media.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, marginTop: 4 }}
                >
                  {item.media.map((m, idx) => {
                    const uri = m.localUri || m.fileBase64;
                    if (!uri) return null;
                    return (
                      <TouchableOpacity
                        key={idx}
                        onPress={() => setPreviewUri(uri)}
                      >
                        <Image source={{ uri }} style={styles.thumb} />
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Camera size={40} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Sin registros en bitácora</Text>
            <Text style={styles.emptySub}>
              Captura avances con foto en obra aunque no tengas datos móviles; se sincronizarán apenas vuelvas a tener señal.
            </Text>
          </View>
        }
      />

      {/* FAB */}
      {canEdit && projects.length > 0 && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openNewModal}
          style={styles.fab}
        >
          <Plus size={22} color={colors.white} />
        </TouchableOpacity>
      )}

      {/* New Log Modal */}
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
              <Text style={styles.modalTitle}>Nuevo Avance de Obra</Text>
              <TouchableOpacity
                onPress={() => setModalOpen(false)}
                style={styles.closeBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 440 }}>
              <View style={{ gap: 12 }}>
                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Obra *</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {projects.map((p) => {
                      const active = targetProjectId === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          onPress={() => setTargetProjectId(p.id)}
                          style={[styles.pill, active && styles.pillActive]}
                        >
                          <Text
                            style={[
                              styles.pillText,
                              active && styles.pillTextActive,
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
                  <Text style={styles.inputLabel}>Fecha (AAAA-MM-DD)</Text>
                  <TextInput
                    style={styles.input}
                    value={uploadDate}
                    onChangeText={setUploadDate}
                  />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.inputLabel}>Detalle del avance *</Text>
                  <TextInput
                    style={[styles.input, { height: 90, textAlignVertical: 'top' }]}
                    multiline
                    placeholder="Describe las actividades realizadas hoy..."
                    placeholderTextColor={colors.textMuted}
                    value={description}
                    onChangeText={setDescription}
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    onPress={() => pickPhoto('camera')}
                    style={styles.mediaBtn}
                  >
                    <Camera size={16} color={colors.orange} />
                    <Text style={styles.mediaBtnText}>Cámara</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => pickPhoto('gallery')}
                    style={styles.mediaBtn}
                  >
                    <ImageIcon size={16} color={colors.sky} />
                    <Text style={[styles.mediaBtnText, { color: colors.sky }]}>
                      Galería
                    </Text>
                  </TouchableOpacity>
                </View>

                {media.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {media.map((m, idx) => (
                      <View key={idx} style={{ position: 'relative' }}>
                        <Image
                          source={{ uri: m.localUri || m.fileBase64 }}
                          style={styles.thumb}
                        />
                        <TouchableOpacity
                          onPress={() =>
                            setMedia((prev) => prev.filter((_, i) => i !== idx))
                          }
                          style={styles.removeBtn}
                        >
                          <X size={12} color={colors.white} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
            </ScrollView>

            <TouchableOpacity onPress={handleSave} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>Guardar Avance</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Fullscreen Image Preview */}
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
              style={styles.previewImg}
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
  pillsWrap: {
    maxHeight: 52,
  },
  pillsContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 190,
  },
  pillActive: {
    backgroundColor: colors.orangeSoft,
    borderColor: colors.orange,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  pillTextActive: {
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
    gap: 8,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  projName: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  dateText: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '700',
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
  trashBtn: {
    padding: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.redSoft,
  },
  descText: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  thumb: {
    width: 92,
    height: 92,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 12,
    padding: 4,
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
  mediaBtn: {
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
  mediaBtnText: {
    color: colors.orange,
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
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImg: {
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
