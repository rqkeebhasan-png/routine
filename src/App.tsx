import React from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthModal } from './components/AuthModal';
import { ExamsView } from './components/ExamsView';
import { Layout } from './components/Layout';
import { ScheduleView } from './components/ScheduleView';
import { SettingsView } from './components/SettingsView';
import { TimerView } from './components/TimerView';
import { UpdateBanner } from './components/UpdateBanner';
import { ZenOverlay } from './components/ZenOverlay';
import { AppProvider, useApp } from './context/AppContext';

const AppContent: React.FC = () => {
  const { route } = useApp();

  return (
    <>
      <UpdateBanner />
      <Layout>
        {route === 'timer' && <TimerView />}
        {route === 'schedule' && <ScheduleView />}
        {route === 'exams' && <ExamsView />}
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
