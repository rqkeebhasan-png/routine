import React from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthModal } from './components/AuthModal';
import { ExamsView } from './components/ExamsView';
import { Layout } from './components/Layout';
import { RecallView } from './components/RecallView';
import { ScheduleView } from './components/ScheduleView';
import { SettingsView } from './components/SettingsView';
import { TimerView } from './components/TimerView';
import { ZenOverlay } from './components/ZenOverlay';
import { AppProvider, useApp } from './context/AppContext';

const AppContent: React.FC = () => {
  const { route } = useApp();

  return (
    <>
      <Layout>
        {route === 'timer' && <TimerView />}
        {route === 'schedule' && <ScheduleView />}
        {route === 'exams' && <ExamsView />}
        {route === 'recall' && <RecallView />}
        {route === 'analytics' && <AnalyticsView />}
        {route === 'settings' && <SettingsView />}
      </Layout>
      <ZenOverlay />
      <AuthModal />
    </>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
};

export default App;
