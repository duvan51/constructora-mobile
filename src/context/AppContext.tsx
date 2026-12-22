import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  AgendaEvent,
  AppUser,
  PaymentMilestone,
  ProgressLog,
  Project,
  ProjectPhase,
  SyncQueueItem,
  SyncResult,
} from '../types/models';
import {
  clearUserSessionLocal,
  getLocalAgendaEvents,
  getLocalProgressLogs,
  getLocalProjects,
  getPendingSyncCount,
  getSyncQueue,
  getUserSessionLocal,
  saveUserSessionLocal,
  verifyOfflineLogin,
} from '../db/localDb';
import { loginWithPinRemote } from '../db/supabaseClient';
import {
  deleteAgendaEventOfflineFirst,
  deleteProgressLogOfflineFirst,
  getLastSyncTimestamp,
  saveAgendaEventOfflineFirst,
  saveProgressLogOfflineFirst,
  saveProjectPhasesOfflineFirst,
  syncWithSupabase,
  updateMilestoneOfflineFirst,
} from '../db/syncEngine';

interface AppContextValue {
  user: AppUser | null;
  authReady: boolean;
  canEdit: boolean;

  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  pendingQueue: SyncQueueItem[];
  lastSyncAt: number | null;
  syncError: string | null;

  projects: Project[];
  progressLogs: ProgressLog[];
  agendaEvents: AgendaEvent[];

  login: (email: string, pin: string) => Promise<void>;
  logout: () => Promise<void>;
  syncNow: () => Promise<SyncResult | null>;
  refreshLocalState: () => Promise<void>;

  updateProjectPhases: (project: Project, updatedPhases: ProjectPhase[]) => Promise<Project>;
  updateProjectMilestone: (
    project: Project,
    milestoneId: string,
    patch: Partial<Pick<PaymentMilestone, 'status' | 'paidDate' | 'dueDate'>>
  ) => Promise<Project>;
  saveProgressLog: (
    logInput: Omit<ProgressLog, 'localId'> & { localId?: string }
  ) => Promise<ProgressLog>;
  deleteProgressLog: (log: ProgressLog) => Promise<void>;
  saveAgendaEvent: (
    eventInput: Omit<AgendaEvent, 'id'> & { id?: string }
  ) => Promise<AgendaEvent>;
  deleteAgendaEvent: (eventId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingQueue, setPendingQueue] = useState<SyncQueueItem[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [progressLogs, setProgressLogs] = useState<ProgressLog[]>([]);
  const [agendaEvents, setAgendaEvents] = useState<AgendaEvent[]>([]);

  const isOnlineRef = useRef(true);
  const wasOfflineRef = useRef(false);
  const userRef = useRef<AppUser | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refreshLocalState = useCallback(async () => {
    try {
      const [localProj, localLogs, localAgenda, count, queue, lastSync] =
        await Promise.all([
          getLocalProjects(),
          getLocalProgressLogs(),
          getLocalAgendaEvents(),
          getPendingSyncCount(),
          getSyncQueue(),
          getLastSyncTimestamp(),
        ]);

      setProjects(localProj);
      setProgressLogs(localLogs);
      setAgendaEvents(localAgenda);
      setPendingCount(count);
      setPendingQueue(queue);
      setLastSyncAt(lastSync);
    } catch (err) {
      console.error('[AppContext] Failed reading local SQLite state:', err);
    }
  }, []);

  const syncNow = useCallback(async (): Promise<SyncResult | null> => {
    if (!isOnlineRef.current) {
      return null;
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const result = await syncWithSupabase();
      await refreshLocalState();
      if (result.error) {
        setSyncError(result.error);
      }
      return result;
    } catch (err: any) {
      const msg = err?.message || 'Error al sincronizar con Supabase';
      setSyncError(msg);
      return null;
    } finally {
      setIsSyncing(false);
    }
  }, [refreshLocalState]);

  // 1. Restore session & local SQLite copy immediately on launch (works 100% offline)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const netState = await NetInfo.fetch();
        const online = Boolean(
          netState.isConnected && netState.isInternetReachable !== false
        );
        if (mounted) {
          isOnlineRef.current = online;
          setIsOnline(online);
          wasOfflineRef.current = !online;
        }

        const savedUser = await getUserSessionLocal();
        await refreshLocalState();

        if (mounted) {
          if (savedUser) {
            setUser(savedUser);
          }
          setAuthReady(true);
        }

        if (savedUser && online) {
          await syncNow();
        }
      } catch (err) {
        console.error('[AppContext] Init error:', err);
        if (mounted) setAuthReady(true);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [refreshLocalState, syncNow]);

  // 2. Listen for network connectivity changes -> Auto-sync when connection returns!
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(
        state.isConnected && state.isInternetReachable !== false
      );
      isOnlineRef.current = online;
      setIsOnline(online);

      if (!online) {
        wasOfflineRef.current = true;
      } else if (wasOfflineRef.current && userRef.current) {
        wasOfflineRef.current = false;
        syncNow();
      }
    });

    return () => unsubscribe();
  }, [syncNow]);

  // 3. Auto-sync when returning to foreground while online
  useEffect(() => {
    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState === 'active' && isOnlineRef.current && userRef.current) {
        syncNow();
      }
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, [syncNow]);

  // --- Auth Actions ---

  const login = useCallback(
    async (email: string, pin: string) => {
      if (isOnlineRef.current) {
        try {
          const remoteUser = await loginWithPinRemote(email, pin);
          await saveUserSessionLocal(remoteUser, pin);
          setUser(remoteUser);
          await refreshLocalState();
          // Sync in background so user enters immediately
          syncNow();
          return;
        } catch (err: any) {
          // If network unexpectedly dropped, try local cached credentials
          const offlineUser = await verifyOfflineLogin(email, pin);
          if (offlineUser) {
            await saveUserSessionLocal(offlineUser);
            setUser(offlineUser);
            await refreshLocalState();
            return;
          }
          throw err;
        }
      }

      // Offline login using cached credentials from a previous online sign-in
      const offlineUser = await verifyOfflineLogin(email, pin);
      if (!offlineUser) {
        throw new Error(
          'Sin conexión a internet. Debes iniciar sesión al menos una vez con conexión para habilitar el acceso offline.'
        );
      }
      await saveUserSessionLocal(offlineUser);
      setUser(offlineUser);
      await refreshLocalState();
    },
    [refreshLocalState, syncNow]
  );

  const logout = useCallback(async () => {
    await clearUserSessionLocal();
    setUser(null);
  }, []);

  // --- Offline-First Data Mutations ---

  const updateProjectPhases = useCallback(
    async (project: Project, updatedPhases: ProjectPhase[]): Promise<Project> => {
      const updated = await saveProjectPhasesOfflineFirst(project, updatedPhases);
      await refreshLocalState();
      if (isOnlineRef.current) {
        syncNow();
      }
      return updated;
    },
    [refreshLocalState, syncNow]
  );

  const updateProjectMilestone = useCallback(
    async (
      project: Project,
      milestoneId: string,
      patch: Partial<Pick<PaymentMilestone, 'status' | 'paidDate' | 'dueDate'>>
    ): Promise<Project> => {
      const updated = await updateMilestoneOfflineFirst(project, milestoneId, patch);
      await refreshLocalState();
      if (isOnlineRef.current) {
        syncNow();
      }
      return updated;
    },
    [refreshLocalState, syncNow]
  );

  const saveProgressLog = useCallback(
    async (
      logInput: Omit<ProgressLog, 'localId'> & { localId?: string }
    ): Promise<ProgressLog> => {
      const saved = await saveProgressLogOfflineFirst(logInput);
      await refreshLocalState();
      if (isOnlineRef.current) {
        syncNow();
      }
      return saved;
    },
    [refreshLocalState, syncNow]
  );

  const deleteProgressLog = useCallback(
    async (log: ProgressLog): Promise<void> => {
      await deleteProgressLogOfflineFirst(log);
      await refreshLocalState();
      if (isOnlineRef.current) {
        syncNow();
      }
    },
    [refreshLocalState, syncNow]
  );

  const saveAgendaEvent = useCallback(
    async (
      eventInput: Omit<AgendaEvent, 'id'> & { id?: string }
    ): Promise<AgendaEvent> => {
      const saved = await saveAgendaEventOfflineFirst(eventInput);
      await refreshLocalState();
      if (isOnlineRef.current) {
        syncNow();
      }
      return saved;
    },
    [refreshLocalState, syncNow]
  );

  const deleteAgendaEvent = useCallback(
    async (eventId: string): Promise<void> => {
      await deleteAgendaEventOfflineFirst(eventId);
      await refreshLocalState();
      if (isOnlineRef.current) {
        syncNow();
      }
    },
    [refreshLocalState, syncNow]
  );

  const canEdit = Boolean(user && user.role !== 'viewer');

  return (
    <AppContext.Provider
      value={{
        user,
        authReady,
        canEdit,
        isOnline,
        isSyncing,
        pendingCount,
        pendingQueue,
        lastSyncAt,
        syncError,
        projects,
        progressLogs,
        agendaEvents,
        login,
        logout,
        syncNow,
        refreshLocalState,
        updateProjectPhases,
        updateProjectMilestone,
        saveProgressLog,
        deleteProgressLog,
        saveAgendaEvent,
        deleteAgendaEvent,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp debe usarse dentro de <AppProvider>');
  }
  return ctx;
}
