import React from 'react';
import { SignInPage } from './ui/sign-in-flow-1';
import type { SignUpOutcome } from '../lib/auth-flows';
import { isGooglePilot } from '../lib/google-pilot';
import GooglePilotAuth from './GooglePilotAuth';

interface AuthProps {
  onSignInSuccess: () => void;
  onSignUp: (email: string, password: string, name: string) => Promise<SignUpOutcome>;
  onDemoLogin?: () => Promise<void>;
  onAuthenticate?: (email: string, password: string) => Promise<{ error?: string }>;
  isLoading: boolean;
  initialAuthError?: string | null;
}

export default function Auth({ onSignInSuccess, onSignUp, onDemoLogin, onAuthenticate, isLoading, initialAuthError }: AuthProps) {
  if (import.meta.env.VITE_ORKTO_READINESS_PREVIEW === '1') {
    return <main className="orkto-access">
      <div className="orkto-access-layout">
        <section aria-labelledby="readiness-preview-title" className="orkto-access-panel" role="status">
          <h1 id="readiness-preview-title">Prévia local de validação</h1>
          <p className="orkto-access-description">
            Este build usa uma chave sintética. Senhas, login e dados da conta não funcionam neste endereço.
          </p>
          <p className="orkto-access-notice">
            Para entrar na ORKTO, abra o staging protegido e use a conta Google autorizada.
          </p>
          <a className="orkto-access-google" href="https://orkto-staging-peixoto-s-projects1.vercel.app">
            Abrir staging da ORKTO
          </a>
        </section>
      </div>
    </main>;
  }
  if (isGooglePilot(import.meta.env.VITE_ORKTO_AUTH_MODE)) return <GooglePilotAuth initialError={initialAuthError} />;
  return <SignInPage onSignInSuccess={onSignInSuccess} onSignUp={onSignUp} onDemoLogin={onDemoLogin} onAuthenticate={onAuthenticate} />;
}
