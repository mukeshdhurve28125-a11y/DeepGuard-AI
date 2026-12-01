import { useState } from 'react';
import { Info, Loader2, Lock, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import type { ToastMessage } from '../types/detection';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

export function AuthModal({ open, onClose, onToast }: AuthModalProps) {
  const { authUser, signInWithGoogle, signInWithEmail, registerWithEmail, logout } = useFirebase();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const authenticated = await signInWithGoogle();
      onToast({
        type: 'success',
        title: 'Signed In with Google',
        description: `Authenticated as ${authenticated.email}`,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const authenticated =
        mode === 'login'
          ? await signInWithEmail(email, password)
          : await registerWithEmail(email, fullName, password);

      onToast({
        type: authenticated.emailVerified ? 'success' : 'warning',
        title: mode === 'login' ? 'Signed In' : 'Account Registered',
        description: authenticated.emailVerified
          ? `Authenticated as ${authenticated.email}`
          : `Verification email sent to ${authenticated.email}. Verify your email before saving records to Firestore.`,
      });
      setPassword('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password provider is not enabled in Firebase Console yet. Use "Continue with Google" or enable Email/Password under Authentication -> Sign-in method.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    await logout();
    setSubmitting(false);
    onToast({
      type: 'info',
      title: 'Signed Out',
      description: 'Firebase session signed out.',
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700/60 bg-[#141F30] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-[#10B981]" />
            <h3 id="auth-modal-title" className="text-base font-semibold text-[#F8FAFC]">
              {authUser
                ? 'Firebase Analyst Session'
                : mode === 'login'
                  ? 'Sign In to DeepGuard AI'
                  : 'Create Analyst Account'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-slate-800 hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {authUser ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <UserCheck className="h-4 w-4 text-[#10B981]" />
                <span>{authUser.displayName}</span>
              </div>
              <p className="text-[#94A3B8]">{authUser.email}</p>
              <p className="font-mono text-[11px] text-[#34D399]">
                Role: {authUser.role} ·{' '}
                {authUser.emailVerified ? 'Email Verified' : 'Email Unverified'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-[#F8FAFC] hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleLogout}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#EF4444] px-4 py-2 text-sm font-semibold text-white hover:bg-[#dc2626] disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="flex w-full min-h-[44px] items-center justify-center gap-2.5 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Continue with Google
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-800" />
              <span className="mx-3 text-[11px] text-[#94A3B8]">or email &amp; password</span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#101827] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === 'login' ? 'bg-[#141F30] text-[#10B981]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === 'register'
                    ? 'bg-[#141F30] text-[#10B981]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#F8FAFC]">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Security Analyst"
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#F8FAFC]">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@example.com"
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#F8FAFC]">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]"
                >
                  {error}
                </div>
              )}

              <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-[#101827] px-3 py-2 text-[11px] text-[#94A3B8]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span>
                  Google Sign-In is pre-configured. Email/Password requires enabling Email/Password
                  in Firebase Console.
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-[#F8FAFC] hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700 bg-[#101827] px-4 py-2 text-sm font-semibold text-[#F8FAFC] hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {mode === 'login' ? 'Sign In' : 'Register'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
