import { useEffect } from 'react';
import { Icon } from './components/ui';
import { ExerciseScreen } from './screens/ExerciseScreen';
import { FinishScreen } from './screens/FinishScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StatsScreen } from './screens/StatsScreen';
import { TodayScreen } from './screens/TodayScreen';
import { useAppState } from './state/AppContext';
import { applyUpdate, dismissUpdate, usePwa } from './state/pwa';
import { routeHref, useRoute, type Route } from './state/router';

const TABS: { name: 'today' | 'stats' | 'settings'; label: string; icon: 'today' | 'stats' | 'settings' }[] = [
  { name: 'today', label: 'Тренировка', icon: 'today' },
  { name: 'stats', label: 'Статистика', icon: 'stats' },
  { name: 'settings', label: 'Настройки', icon: 'settings' },
];

function activeTab(route: Route) {
  if (route.name === 'stats' || route.name === 'settings') return route.name;
  return 'today';
}

export function App() {
  const state = useAppState();
  const route = useRoute();
  const pwa = usePwa();
  const tab = activeTab(route);
  const focusMode = route.name === 'exercise';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.name, route.name === 'exercise' ? route.id : null]);

  return (
    <div className={`app${focusMode ? ' app--focus' : ''}`}>
      <nav className="nav" aria-label="Разделы">
        <div className="nav__brand">
          <span className="nav__logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22">
              <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            </svg>
          </span>
          Голос
        </div>
        {TABS.map((t) => (
          <a key={t.name} href={routeHref({ name: t.name })} className={`nav__item${tab === t.name ? ' is-active' : ''}`} aria-current={tab === t.name ? 'page' : undefined}>
            <Icon name={t.icon} />
            <span>{t.label}</span>
          </a>
        ))}
      </nav>

      <main className="main">
        {pwa.needRefresh && (
          <div className="banner" role="status">
            <span>Доступна новая версия приложения.</span>
            <button type="button" className="btn btn--sm btn--primary" onClick={() => void applyUpdate()}>
              Обновить
            </button>
            <button type="button" className="btn btn--sm btn--ghost" onClick={dismissUpdate}>
              Позже
            </button>
          </div>
        )}
        {state.status === 'loading' && <div className="loading" aria-busy="true">Загрузка…</div>}
        {state.status === 'error' && (
          <div className="screen screen--narrow">
            <div className="empty">
              <h2>Не удалось запустить</h2>
              <p>{state.message}</p>
              {state.issues.length > 0 && (
                <ul className="issues-list">
                  {state.issues.map((i, idx) => (
                    <li key={idx}>
                      <code>{i.path}</code> {i.message}
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="btn btn--primary" onClick={() => location.reload()}>
                Повторить
              </button>
            </div>
          </div>
        )}
        {state.status === 'ready' && <Screen route={route} />}
      </main>
    </div>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'today':
      return <TodayScreen />;
    case 'exercise':
      return <ExerciseScreen key={route.id} id={route.id} />;
    case 'done':
      return <FinishScreen />;
    case 'stats':
      return <StatsScreen date={route.date} />;
    case 'settings':
      return <SettingsScreen />;
  }
}
