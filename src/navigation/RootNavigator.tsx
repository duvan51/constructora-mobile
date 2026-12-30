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
import { StatusBar } from 'expo-status-bar';
import { useApp } from '../context/AppContext';
import AppHeader from '../components/AppHeader';
import { SyncModalProvider } from '../components/SyncStatusBar';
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
    <ProjectsStack.Navigator>
      <ProjectsStack.Screen
        name="ProjectsList"
        component={ProjectsListScreen}
        options={{
          header: () => <AppHeader title="Obras" showBrand />,
        }}
      />
      <ProjectsStack.Screen
        name="ProjectSchedule"
        component={ProjectScheduleScreen}
        options={({ route, navigation }) => ({
          header: () => (
            <AppHeader
              title={route.params.projectName || 'Cronograma'}
              canGoBack={navigation.canGoBack()}
              onBack={() => navigation.goBack()}
            />
          ),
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
      <StatusBar style="light" backgroundColor={colors.bgSecondary} />
      <SyncModalProvider>
        <NavigationContainer theme={HabitechNavTheme}>
          <Tab.Navigator
            screenOptions={{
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
                header: () => <AppHeader title="Cronograma Gantt" />,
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
                header: () => <AppHeader title="Bitácora" />,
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
                header: () => <AppHeader title="Agenda" />,
                tabBarIcon: ({ color, size }) => (
                  <Calendar color={color} size={size} />
                ),
              }}
            />
          </Tab.Navigator>
        </NavigationContainer>
      </SyncModalProvider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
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
