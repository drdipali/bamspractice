import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/context/AppContext';
import { WelcomeScreen } from './src/components/auth/WelcomeScreen';
import { BuilderScreen } from './src/components/builder/BuilderScreen';
import { QuizScreen } from './src/components/quiz/QuizScreen';
import { ResultsScreen } from './src/components/results/ResultsScreen';
import { AdminDashboard } from './src/components/admin/AdminDashboard';
import { SubscriptionLockScreen } from './src/components/student/SubscriptionLockScreen';
import { backend, isUserAdmin } from './src/services/backend';
import { THEME } from './src/constants/theme';

const MainNavigator: React.FC = () => {
  const { view, currentUser } = useApp();
  const [serverTime, setServerTime] = useState<number>(Date.now());

  useEffect(() => {
    backend.getServerTime().then((t) => setServerTime(t));
  }, [currentUser]);

  if (!currentUser || view === 'auth') {
    return <WelcomeScreen />;
  }

  // Check student access (if not admin/staff)
  const isStaff = isUserAdmin(currentUser);
  const studentAccess = backend.checkStudentAccess(currentUser, serverTime);

  // If student access expired/locked, lock builder/quiz/results screens and show SubscriptionLockScreen
  if (!isStaff && !studentAccess.hasAccess && view !== 'admin') {
    return <SubscriptionLockScreen />;
  }

  return (
    <View style={styles.appContainer}>
      {view === 'build' && <BuilderScreen />}
      {view === 'quiz' && <QuizScreen />}
      {view === 'result' && <ResultsScreen />}
      {view === 'admin' && <AdminDashboard />}
    </View>
  );
};

export default function App() {
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      let style = document.getElementById('overflow-lock-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'overflow-lock-style';
        style.innerHTML = `
          html, body, #root {
            overflow-x: hidden !important;
            max-width: 100vw !important;
            width: 100% !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-text-size-adjust: 100%;
          }
          *, *::before, *::after {
            box-sizing: border-box !important;
          }
          #root > div {
            max-width: 100vw !important;
            overflow-x: hidden !important;
            width: 100% !important;
          }
        `;
        document.head.appendChild(style);
      }
    }
  }, []);

  return (
    <SafeAreaProvider>
      <AppProvider>
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
          <StatusBar style="dark" backgroundColor={THEME.colors.surface} />
          <MainNavigator />
        </SafeAreaView>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.surface,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  appContainer: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
});
