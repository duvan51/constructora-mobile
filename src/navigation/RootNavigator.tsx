import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Calendar,
  CalendarRange,
  Camera,
  HardHat,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import SyncStatusBar from '../components/SyncStatusBar';
import LoginScreen from '../screens/LoginScreen';
import ProjectsListScreen from '../screens/ProjectsListScreen';
import ProjectScheduleScreen from '../screens/ProjectScheduleScreen';
import GanttScreen from '../screens/GanttScreen';
import BitacoraScreen from '../screens/BitacoraScreen';
import AgendaScreen from '../screens/AgendaScreen';
import { colors } from '../theme/colors';

export type ProjectsStackParamList = {
  ProjectsList: undefined;
  ProjectSchedule: { projectId: string; projectName: string };
};

export type RootTabParamList = {
  ObrasTab: undefined;
  GanttTab: undefined;
  BitacoraTab: undefined;
  AgendaTab: undefined;
};

const ProjectsStack = createNativeStackNavigator<ProjectsStackParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();

const HabitechNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.orange,
    background: colors.bgPrimary,
    card: colors.bgSecondary,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.orange,
  },
};

function ProjectsNavigator() {
  return (
    <ProjectsStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bgSecondary },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700', fontSize: 16 },
        headerShadowVisible: false,
      }}
    >
      <ProjectsStack.Screen
        name="ProjectsList"
        component={ProjectsListScreen}
        options={{ title: 'HABITECH · Obras' }}
      />
      <ProjectsStack.Screen
        name="ProjectSchedule"
        component={ProjectScheduleScreen}
        options={({ route }) => ({
          title: route.params.projectName || 'Cronograma',
        })}
      />
    </ProjectsStack.Navigator>
  );
}

export default function RootNavigator() {
  const { user, authReady } = useApp();

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={colors.orange} />
        <Text style={styles.loadingText}>Cargando copia local...</Text>
      </View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <SyncStatusBar />
      <NavigationContainer theme={HabitechNavTheme}>
        <Tab.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.bgSecondary },
            headerTintColor: colors.textPrimary,
            headerTitleStyle: { fontWeight: '700', fontSize: 16 },
            headerShadowVisible: false,
            tabBarStyle: {
              backgroundColor: colors.bgSecondary,
              borderTopColor: colors.border,
              height: 62,
              paddingBottom: 8,
              paddingTop: 6,
            },
            tabBarActiveTintColor: colors.orange,
            tabBarInactiveTintColor: colors.textMuted,
            tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
          }}
        >
          <Tab.Screen
            name="ObrasTab"
            component={ProjectsNavigator}
            options={{
              title: 'Obras',
              headerShown: false,
              tabBarIcon: ({ color, size }) => (
                <HardHat color={color} size={size} />
              ),
            }}
          />
          <Tab.Screen
            name="GanttTab"
            component={GanttScreen}
            options={{
              title: 'Gantt',
              headerTitle: 'Cronograma General (Gantt)',
              tabBarIcon: ({ color, size }) => (
                <CalendarRange color={color} size={size} />
              ),
            }}
          />
          <Tab.Screen
            name="BitacoraTab"
            component={BitacoraScreen}
            options={{
              title: 'Bitácora',
              headerTitle: 'Bitácora Fotográfica',
              tabBarIcon: ({ color, size }) => (
                <Camera color={color} size={size} />
              ),
            }}
          />
          <Tab.Screen
            name="AgendaTab"
            component={AgendaScreen}
            options={{
              title: 'Agenda',
              headerTitle: 'Agenda de Obra',
              tabBarIcon: ({ color, size }) => (
                <Calendar color={color} size={size} />
              ),
            }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 14,
  },
});
