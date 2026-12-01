import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type { AuthUser, WorkspaceSettings } from '../types/detection';

interface FirebaseContextValue {
  firebaseUser: User | null;
  authUser: AuthUser | null;
  authReady: boolean;
  workspaceSettings: WorkspaceSettings;
  signInWithGoogle: () => Promise<AuthUser>;
  signInWithEmail: (email: string, password: string) => Promise<AuthUser>;
  registerWithEmail: (email: string, fullName: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  saveWorkspaceSettings: (next: Partial<WorkspaceSettings>) => Promise<void>;
}

const DEFAULT_SETTINGS: WorkspaceSettings = {
  id: 'default',
  ownerId: '',
  visualModelName: 'ResNet18 Visual Forensic Backbone',
  visualModelConfigured: false,
  visualEndpointUrl: '',
  audioModelName: 'CNN Mel-Spectrogram Classifier',
  audioModelConfigured: false,
  audioEndpointUrl: '',
  avSyncModelName: 'Cross-Modal AV-Sync Correlator',
  avSyncModelConfigured: false,
  avSyncEndpointUrl: '',
  geminiContextEnabled: true,
  maxUploadMb: 50,
};

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function sanitizeSettingsUrl(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().slice(0, 512);
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);

  const syncUserProfileDoc = useCallback(async (user: User): Promise<AuthUser> => {
    const profileRef = doc(db, 'users', user.uid);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Analyst').slice(0, 120);
    const email = (user.email || 'unknown@example.com').slice(0, 254);

    if (user.emailVerified) {
      try {
        const snap = await getDoc(profileRef);
        if (!snap.exists()) {
          await setDoc(profileRef, {
            uid: user.uid,
            email,
            displayName,
            role: 'analyst',
            organization: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const data = snap.data() as Record<string, unknown>;
          return {
            uid: user.uid,
            email: typeof data.email === 'string' ? data.email : email,
            displayName: typeof data.displayName === 'string' ? data.displayName : displayName,
            emailVerified: user.emailVerified,
            role: data.role === 'admin' ? 'admin' : 'analyst',
            organization: typeof data.organization === 'string' ? data.organization : undefined,
          };
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    }

    return {
      uid: user.uid,
      email,
      displayName,
      emailVerified: user.emailVerified,
      role: 'analyst',
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAuthUser(null);
        setWorkspaceSettings(DEFAULT_SETTINGS);
        setAuthReady(true);
        return;
      }

      try {
        const profile = await syncUserProfileDoc(user);
        setAuthUser(profile);
      } catch {
        setAuthUser({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || 'Analyst',
          emailVerified: user.emailVerified,
          role: 'analyst',
        });
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [syncUserProfileDoc]);

  // Subscribe to user's settings document only when authenticated & verified
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const settingsPath = `settings/${firebaseUser.uid}`;
    const settingsRef = doc(db, 'settings', firebaseUser.uid);

    const unsubscribe = onSnapshot(
      settingsRef,
      (snap) => {
        if (!snap.exists()) {
          setWorkspaceSettings({
            ...DEFAULT_SETTINGS,
            id: firebaseUser.uid,
            ownerId: firebaseUser.uid,
          });
          return;
        }
        const d = snap.data() as Record<string, unknown>;
        setWorkspaceSettings({
          id: firebaseUser.uid,
          ownerId: firebaseUser.uid,
          visualModelName:
            typeof d.visualModelName === 'string'
              ? d.visualModelName
              : DEFAULT_SETTINGS.visualModelName,
          visualModelConfigured: Boolean(d.visualModelConfigured),
          visualEndpointUrl: typeof d.visualEndpointUrl === 'string' ? d.visualEndpointUrl : '',
          audioModelName:
            typeof d.audioModelName === 'string'
              ? d.audioModelName
              : DEFAULT_SETTINGS.audioModelName,
          audioModelConfigured: Boolean(d.audioModelConfigured),
          audioEndpointUrl: typeof d.audioEndpointUrl === 'string' ? d.audioEndpointUrl : '',
          avSyncModelName:
            typeof d.avSyncModelName === 'string'
              ? d.avSyncModelName
              : DEFAULT_SETTINGS.avSyncModelName,
          avSyncModelConfigured: Boolean(d.avSyncModelConfigured),
          avSyncEndpointUrl: typeof d.avSyncEndpointUrl === 'string' ? d.avSyncEndpointUrl : '',
          geminiContextEnabled:
            typeof d.geminiContextEnabled === 'boolean' ? d.geminiContextEnabled : true,
          maxUploadMb:
            typeof d.maxUploadMb === 'number' && d.maxUploadMb >= 1 && d.maxUploadMb <= 500
              ? d.maxUploadMb
              : 50,
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, settingsPath);
      }
    );

    return () => unsubscribe();
  }, [authReady, firebaseUser]);

  const signInWithGoogle = useCallback(async (): Promise<AuthUser> => {
    const cred = await signInWithPopup(auth, googleProvider);
    const profile = await syncUserProfileDoc(cred.user);
    setAuthUser(profile);
    return profile;
  }, [syncUserProfileDoc]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await syncUserProfileDoc(cred.user);
      setAuthUser(profile);
      return profile;
    },
    [syncUserProfileDoc]
  );

  const registerWithEmail = useCallback(
    async (email: string, fullName: string, password: string): Promise<AuthUser> => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 120) });
      await sendEmailVerification(cred.user).catch(() => undefined);
      const profile = await syncUserProfileDoc(cred.user);
      setAuthUser(profile);
      return profile;
    },
    [syncUserProfileDoc]
  );

  const logout = useCallback(async (): Promise<void> => {
    await signOut(auth);
    setAuthUser(null);
  }, []);

  const getIdToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      if (!auth.currentUser) return null;
      return auth.currentUser.getIdToken(forceRefresh);
    },
    []
  );

  const saveWorkspaceSettings = useCallback(
    async (next: Partial<WorkspaceSettings>): Promise<void> => {
      if (!firebaseUser) {
        throw new Error('Sign in required to save workspace model registry settings.');
      }
      if (!firebaseUser.emailVerified) {
        throw new Error('Please verify your email address before persisting settings to Firestore.');
      }

      const settingId = firebaseUser.uid;
      const settingsPath = `settings/${settingId}`;
      const ref = doc(db, 'settings', settingId);

      const merged: WorkspaceSettings = {
        ...workspaceSettings,
        ...next,
        id: settingId,
        ownerId: firebaseUser.uid,
        visualModelName: (next.visualModelName ?? workspaceSettings.visualModelName).trim().slice(0, 120) || DEFAULT_SETTINGS.visualModelName,
        visualEndpointUrl: sanitizeSettingsUrl(next.visualEndpointUrl ?? workspaceSettings.visualEndpointUrl),
        audioModelName: (next.audioModelName ?? workspaceSettings.audioModelName).trim().slice(0, 120) || DEFAULT_SETTINGS.audioModelName,
        audioEndpointUrl: sanitizeSettingsUrl(next.audioEndpointUrl ?? workspaceSettings.audioEndpointUrl),
        avSyncModelName: (next.avSyncModelName ?? workspaceSettings.avSyncModelName).trim().slice(0, 120) || DEFAULT_SETTINGS.avSyncModelName,
        avSyncEndpointUrl: sanitizeSettingsUrl(next.avSyncEndpointUrl ?? workspaceSettings.avSyncEndpointUrl),
        maxUploadMb: Math.min(500, Math.max(1, Number(next.maxUploadMb ?? workspaceSettings.maxUploadMb) || 50)),
      };

      const visualConfigured = Boolean(merged.visualEndpointUrl);
      const audioConfigured = Boolean(merged.audioEndpointUrl);
      const avSyncConfigured = Boolean(merged.avSyncEndpointUrl);

      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            id: settingId,
            ownerId: firebaseUser.uid,
            visualModelName: merged.visualModelName,
            visualModelConfigured: visualConfigured,
            visualEndpointUrl: merged.visualEndpointUrl || '',
            audioModelName: merged.audioModelName,
            audioModelConfigured: audioConfigured,
            audioEndpointUrl: merged.audioEndpointUrl || '',
            avSyncModelName: merged.avSyncModelName,
            avSyncModelConfigured: avSyncConfigured,
            avSyncEndpointUrl: merged.avSyncEndpointUrl || '',
            geminiContextEnabled: merged.geminiContextEnabled,
            maxUploadMb: merged.maxUploadMb,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            visualModelName: merged.visualModelName,
            visualModelConfigured: visualConfigured,
            visualEndpointUrl: merged.visualEndpointUrl || '',
            audioModelName: merged.audioModelName,
            audioModelConfigured: audioConfigured,
            audioEndpointUrl: merged.audioEndpointUrl || '',
            avSyncModelName: merged.avSyncModelName,
            avSyncModelConfigured: avSyncConfigured,
            avSyncEndpointUrl: merged.avSyncEndpointUrl || '',
            geminiContextEnabled: merged.geminiContextEnabled,
            maxUploadMb: merged.maxUploadMb,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, settingsPath);
      }
    },
    [firebaseUser, workspaceSettings]
  );

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authUser,
        authReady,
        workspaceSettings,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        logout,
        getIdToken,
        saveWorkspaceSettings,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider.');
  }
  return ctx;
}
