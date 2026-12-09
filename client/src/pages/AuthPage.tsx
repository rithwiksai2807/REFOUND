import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, KeyRound, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useToast } from '../components/ToastProvider';
import { useAuth } from '../context/AuthContext';
import { firebaseAuth } from '../lib/firebase';

type AuthMode = 'login' | 'register' | 'reset';

export const AuthPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { firebaseReady, refreshProfile } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!firebaseAuth) {
      const msg = 'Set VITE_FIREBASE_API_KEY and VITE_FIREBASE_PROJECT_ID in .env to enable Firebase Auth.';
      setFormError(msg);
      pushToast({ title: 'Firebase Auth not configured', description: msg, variant: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
        await refreshProfile();
        pushToast({ title: 'Welcome back to RE:FOUND', variant: 'success' });
        navigate(redirectTo);
      } else if (mode === 'register') {
        if (fullName.trim().length < 2) {
          throw new Error('Full name must be at least 2 characters.');
        }
        const cred = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
        await updateProfile(cred.user, { displayName: fullName.trim() });
        await refreshProfile();
        pushToast({ title: 'Account created successfully', variant: 'success' });
        navigate(redirectTo);
      } else {
        await sendPasswordResetEmail(firebaseAuth, email.trim());
        pushToast({
          title: 'Password reset link sent',
          description: 'Check your inbox for instructions to reset your password.',
          variant: 'success',
        });
        setMode('login');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please check your credentials.';
      setFormError(msg);
      pushToast({ title: 'Authentication failed', description: msg, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#F8F8F4] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center">
          <Link to="/" className="inline-block focus-visible:outline-2 focus-visible:outline-[#176B4D] rounded-xl">
            <BrandLogo size="lg" />
          </Link>
          <h1 className="font-display text-2xl font-bold text-[#202522] mt-5">
            {mode === 'login'
              ? 'Sign in to your recovery workspace'
              : mode === 'register'
              ? 'Create your RE:FOUND account'
              : 'Reset your password'}
          </h1>
          <p className="text-sm text-[#59605A] mt-1.5">Every Lost Thing Deserves a Way Back.</p>
        </div>

        {!firebaseReady && (
          <div
            role="status"
            className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-2"
          >
            <p className="font-bold">Firebase Web Configuration Required for Live Auth</p>
            <p>
              Add <code className="bg-white px-1 py-0.5 rounded">VITE_FIREBASE_API_KEY</code> and{' '}
              <code className="bg-white px-1 py-0.5 rounded">VITE_FIREBASE_PROJECT_ID</code> to your{' '}
              <code className="bg-white px-1 py-0.5 rounded">.env</code> file to enable user registration and Firestore persistence.
            </p>
            <Link
              to="/demo"
              className="inline-flex items-center gap-1.5 font-semibold text-[#176B4D] hover:underline"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Explore Interactive AI Demo without signing in
            </Link>
          </div>
        )}

        <div className="bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-card">
          {mode !== 'reset' && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setFormError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === 'login' ? 'bg-white text-[#202522] shadow-subtle' : 'text-[#59605A]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setFormError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === 'register' ? 'bg-white text-[#202522] shadow-subtle' : 'text-[#59605A]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {formError && (
            <div
              id="auth-form-error"
              role="alert"
              className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[#202522] mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#59605A] absolute left-3.5 top-3" aria-hidden="true" />
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    aria-invalid={Boolean(formError)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#202522] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#59605A] absolute left-3.5 top-3" aria-hidden="true" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  aria-describedby={formError ? 'auth-form-error' : undefined}
                  aria-invalid={Boolean(formError)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="text-xs font-semibold text-[#202522]">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="text-xs font-medium text-[#176B4D] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#59605A] absolute left-3.5 top-3" aria-hidden="true" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    aria-invalid={Boolean(formError)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !firebaseReady}
              className="w-full py-3 rounded-xl bg-[#176B4D] text-white font-semibold text-sm hover:bg-[#11513A] disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-subtle"
            >
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create Account'
                : 'Send Reset Email'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full py-2 text-xs font-semibold text-[#59605A] hover:text-[#202522]"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <div className="mt-6 pt-5 border-t border-[#E8EBE7] flex items-center gap-2 text-xs text-[#59605A]">
            <ShieldCheck className="w-4 h-4 text-[#176B4D] shrink-0" aria-hidden="true" />
            <span>Protected by Firebase Authentication &amp; Firestore Security Rules.</span>
          </div>
        </div>
      </div>
    </main>
  );
};
