import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppProvider } from './state/AppContext';
import { initPwa } from './state/pwa';
import './styles.css';

initPwa();

if (navigator.storage?.persist) {
  void navigator.storage.persisted().then((persisted) => {
    if (!persisted) void navigator.storage.persist();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
