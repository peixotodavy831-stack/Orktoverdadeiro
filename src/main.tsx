import * as Sentry from '@sentry/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary';
import TodayPrototype from './components/prototype/TodayPrototype';
import './index.css';
import { installNativeApiBase, isBundledApp } from './lib/native-api-base';
import { installNativeAuthListener } from './lib/native-auth';
import { installNativeUpdateCheck } from './lib/native-update';
import { installLiveUpdateCheck } from './lib/native-live-update';
import { installNativePushListeners } from './lib/native-push';
import { installOfflineNotice, markNativeDocument } from './lib/native-shell';

installNativeApiBase();
installNativeAuthListener();
installNativeUpdateCheck();
installLiveUpdateCheck();
installNativePushListeners();
markNativeDocument();
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', () => installOfflineNotice(), { once: true }); else installOfflineNotice();

const isTodayPrototype = new URLSearchParams(window.location.search).get('prototype') === 'hoje';

if (isTodayPrototype) {
  document.querySelectorAll('link[rel="icon"]').forEach(icon => icon.remove());
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.type = 'image/svg+xml';
  icon.href = '/wia-favicon.svg';
  document.head.appendChild(icon);
  document.title = 'ORKTO · Protótipo';
}

const sentryDsn = import.meta.env.VITE_APP_ENV === 'staging' ? undefined : import.meta.env.VITE_SENTRY_DSN;

if (!isTodayPrototype && sentryDsn) Sentry.init({
  dsn: sentryDsn,
  integrations: [
    Sentry.browserTracingIntegration(),
    // Replay records only around an error, with every text, input and media
    // masked, so it never captures customer data on screen.
    Sentry.replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }),
  ],
  // 100% das sessões gerava custo e ruído; a taxa vem do ambiente (padrão 5%).
  tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0.05),
  tracePropagationTargets: ["localhost", /^https:\/\/orkto\.vercel\.app/],
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  enableLogs: true,
  sendDefaultPii: false,
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        {isTodayPrototype ? <TodayPrototype /> : <App />}
      </MotionConfig>
    </ErrorBoundary>
  </StrictMode>,
);

// PWA: registra o service worker mínimo (só tela "sem conexão"). Apenas em produção.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isBundledApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
