import { useEffect, type ReactNode } from 'react';
import { createHashRouter, RouterProvider, Link } from 'react-router';
import { AppProvider, useApp } from './context';
import { ToastProvider } from '../ui/toast';
import { Layout, MorePage } from './Layout';
import { Dashboard } from './pages/Dashboard';
import { LibraryPage } from './pages/Library';
import { SettingsPage } from './pages/Settings';
import { BackupPage } from './pages/Backup';
import { PrivacyPage, HelpPage } from './pages/Docs';
import { InstallPage } from './pages/Install';
import { HabitsPage } from '../modules/habits/HabitsPage';
import { FinancePage } from '../modules/finance/FinancePage';
import { WeddingPage } from '../modules/wedding/WeddingPage';
import { GroceryPage, GroceryListPage } from '../modules/grocery/GroceryPage';
import { useModules } from './store';
import type { ModuleId } from '../db/types';
import { t } from '../i18n';
import { EmptyState, Button } from '../ui/kit';
import { generateRecurring } from '../modules/finance/repo';
import { TimelinePage } from '../features/timeline/TimelinePage';
import { ShagunPage } from '../features/shagun/ShagunPage';
import { FamilyPage } from '../features/family/FamilyPage';
import { TodayPage, WidgetSync } from '../features/widgets/TodayPage';

function Guard({ id, children }: { id: ModuleId; children: ReactNode }) {
  const mods = useModules();
  if (!mods) return null;
  const m = mods.find((x) => x.id === id);
  if (m?.status !== 'active')
    return (
      <EmptyState
        title={t('guard.title', { name: t(`module.${id}.name`) })}
        body={t(m?.status === 'hidden' ? 'guard.hiddenBody' : 'guard.inactiveBody')}
        action={
          <Link to="/library">
            <Button variant="primary">{t('guard.open')}</Button>
          </Link>
        }
      />
    );
  return <>{children}</>;
}

function Background() {
  const { today } = useApp();
  const mods = useModules();
  const financeActive = mods?.some((m) => m.id === 'finance' && m.status === 'active');
  useEffect(() => {
    if (financeActive) void generateRecurring(today).catch(() => {});
  }, [today, financeActive]);
  return null;
}

function NotFound() {
  return <EmptyState title={t('notFound.title')} action={<Link to="/" className="underline">{t('nav.dashboard')}</Link>} />;
}

const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <NotFound />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'library', element: <LibraryPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'backup', element: <BackupPage /> },
      { path: 'privacy', element: <PrivacyPage /> },
      { path: 'install', element: <InstallPage /> },
      { path: 'help', element: <HelpPage /> },
      { path: 'more', element: <MorePage /> },
      { path: 'timeline', element: <TimelinePage /> },
      { path: 'shagun', element: <ShagunPage /> },
      { path: 'family', element: <FamilyPage /> },
      { path: 'today', element: <TodayPage /> },
      { path: 'habits', element: <Guard id="habits"><HabitsPage /></Guard> },
      { path: 'finance', element: <Guard id="finance"><FinancePage /></Guard> },
      { path: 'wedding', element: <Guard id="wedding"><WeddingPage /></Guard> },
      { path: 'grocery', element: <Guard id="grocery"><GroceryPage /></Guard> },
      { path: 'grocery/:listId', element: <Guard id="grocery"><GroceryListPage /></Guard> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <Background />
        <WidgetSync />
        <RouterProvider router={router} />
      </ToastProvider>
    </AppProvider>
  );
}
