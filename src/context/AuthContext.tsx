import { useCallback, useEffect, useState, type ReactNode, createContext, useContext } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase.ts';
import type { RiskLevel, TransactionRecord } from '../types.ts';

export interface CloudScenario {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  amountUsd: number;
  location: string;
  riskScore: number;
  riskLevel: RiskLevel;
  createdAtLabel: string;
}

export interface CloudDecision {
  id: string;
  ownerId: string;
  transactionId: string;
  action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent';
  status: 'Approved' | 'Rejected' | 'Legitimate' | 'Blocked';
  riskScore: number;
  amountUsd: number;
  notes: string;
  reviewerName: string;
  createdAtLabel: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  isAdmin: boolean;
  gmailAccessToken: string | null;
  voicePreference: 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';
  savedScenarios: CloudScenario[];
  syncedDecisions: CloudDecision[];
  signInWithGoogle: () => Promise<string | null>;
  clearGmailToken: () => void;
  signOut: () => Promise<void>;
  syncCurrencyPreference: (code: string) => Promise<void>;
  syncVoicePreference: (voice: 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir') => Promise<void>;
  saveScenarioToCloud: (input: {
    title: string;
    category: string;
    amountUsd: number;
    location: string;
    riskScore: number;
    riskLevel: RiskLevel;
  }) => Promise<void>;
  deleteScenarioFromCloud: (scenarioId: string) => Promise<void>;
  syncDecisionToCloud: (input: {
    transaction: TransactionRecord;
    action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent';
    status: 'Approved' | 'Rejected' | 'Legitimate' | 'Blocked';
    notes: string;
  }) => Promise<void>;
  refreshCloudRecords: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Module-scope in-memory cache ONLY (never persisted to localStorage or sessionStorage)
let cachedGmailAccessToken: string | null = null;

function formatFirestoreDate(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function AuthProvider({
  children,
  onLoadedPreferredCurrency,
}: {
  children: ReactNode;
  onLoadedPreferredCurrency?: (code: string) => void;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(cachedGmailAccessToken);
  const [voicePreference, setVoicePreference] = useState<'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir'>('Zephyr');
  const [savedScenarios, setSavedScenarios] = useState<CloudScenario[]>([]);
  const [syncedDecisions, setSyncedDecisions] = useState<CloudDecision[]>([]);

  const isAdmin = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  const ensureUserProfile = useCallback(async (activeUser: User) => {
    if (!activeUser.emailVerified) return;
    const uid = activeUser.uid;
    const prefPath = `users/${uid}`;
    const privatePath = `users/${uid}/private/profile`;

    try {
      const prefRef = doc(db, 'users', uid);
      const prefSnap = await getDoc(prefRef);
      if (!prefSnap.exists()) {
        await setDoc(prefRef, {
          ownerId: uid,
          displayName: (activeUser.displayName || 'Fraud Analyst').slice(0, 80),
          preferredCurrency: 'USD',
          voicePreference: 'Zephyr',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = prefSnap.data();
        if (typeof data.preferredCurrency === 'string' && onLoadedPreferredCurrency) {
          onLoadedPreferredCurrency(data.preferredCurrency);
        }
        if (
          data.voicePreference === 'Zephyr' ||
          data.voicePreference === 'Puck' ||
          data.voicePreference === 'Charon' ||
          data.voicePreference === 'Kore' ||
          data.voicePreference === 'Fenrir'
        ) {
          setVoicePreference(data.voicePreference);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, prefPath);
    }

    try {
      const privRef = doc(db, 'users', uid, 'private', 'profile');
      const privSnap = await getDoc(privRef);
      if (!privSnap.exists() && activeUser.email) {
        await setDoc(privRef, {
          ownerId: uid,
          email: activeUser.email.slice(0, 180),
          role: 'analyst',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privatePath);
    }
  }, [onLoadedPreferredCurrency]);

  const loadCloudRecords = useCallback(async (uid: string) => {
    const scenariosPath = `users/${uid}/scenarios`;
    const decisionsPath = `users/${uid}/decisions`;
    try {
      const sQuery = query(
        collection(db, 'users', uid, 'scenarios'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(25)
      );
      const sSnap = await getDocs(sQuery);
      setSavedScenarios(
        sSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: String(x.ownerId),
            title: String(x.title || ''),
            category: String(x.category || ''),
            amountUsd: Number(x.amountUsd || 0),
            location: String(x.location || ''),
            riskScore: Number(x.riskScore || 0),
            riskLevel: (x.riskLevel as RiskLevel) || 'Low Risk',
            createdAtLabel: formatFirestoreDate(x.createdAt),
          };
        })
      );
    } catch (err) {
      console.warn('Unable to load saved scenarios:', err);
      if (err instanceof Error && err.message.includes('permission')) {
        handleFirestoreError(err, OperationType.LIST, scenariosPath);
      }
    }

    try {
      const dQuery = query(
        collection(db, 'users', uid, 'decisions'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      );
      const dSnap = await getDocs(dQuery);
      setSyncedDecisions(
        dSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: String(x.ownerId),
            transactionId: String(x.transactionId || ''),
            action: x.action as CloudDecision['action'],
            status: x.status as CloudDecision['status'],
            riskScore: Number(x.riskScore || 0),
            amountUsd: Number(x.amountUsd || 0),
            notes: String(x.notes || ''),
            reviewerName: String(x.reviewerName || 'Analyst'),
            createdAtLabel: formatFirestoreDate(x.createdAt),
          };
        })
      );
    } catch (err) {
      console.warn('Unable to load synced decisions:', err);
      if (err instanceof Error && err.message.includes('permission')) {
        handleFirestoreError(err, OperationType.LIST, decisionsPath);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
          await loadCloudRecords(nextUser.uid);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to sync account workspace.');
        }
      } else {
        cachedGmailAccessToken = null;
        setGmailAccessToken(null);
        setSavedScenarios([]);
        setSyncedDecisions([]);
      }
    });
    return unsubscribe;
  }, [ensureUserProfile, loadCloudRecords]);

  const signInWithGoogle = useCallback(async (): Promise<string | null> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken ?? null;
      cachedGmailAccessToken = token;
      setGmailAccessToken(token);
      return token;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const clearGmailToken = useCallback(() => {
    cachedGmailAccessToken = null;
    setGmailAccessToken(null);
  }, []);

  const signOut = useCallback(async () => {
    cachedGmailAccessToken = null;
    setGmailAccessToken(null);
    await firebaseSignOut(auth);
  }, []);

  const syncCurrencyPreference = useCallback(async (code: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid || !auth.currentUser?.emailVerified || !/^[A-Z]{3}$/.test(code)) return;
    const prefPath = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        preferredCurrency: code,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, prefPath);
    }
  }, []);

  const syncVoicePreference = useCallback(
    async (voice: 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir') => {
      setVoicePreference(voice);
      const uid = auth.currentUser?.uid;
      if (!uid || !auth.currentUser?.emailVerified) return;
      const prefPath = `users/${uid}`;
      try {
        await updateDoc(doc(db, 'users', uid), {
          voicePreference: voice,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, prefPath);
      }
    },
    []
  );

  const saveScenarioToCloud = useCallback(
    async (input: {
      title: string;
      category: string;
      amountUsd: number;
      location: string;
      riskScore: number;
      riskLevel: RiskLevel;
    }) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !auth.currentUser?.emailVerified) {
        throw new Error('Sign in with Google to save scenarios to your cloud workspace.');
      }
      const scenarioId = `scn_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const path = `users/${uid}/scenarios/${scenarioId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'scenarios', scenarioId), {
          ownerId: uid,
          title: input.title.trim().slice(0, 100) || 'Custom Scenario',
          category: input.category.trim().slice(0, 40) || 'Electronics',
          amountUsd: Math.max(1, Math.min(10_000_000, Number(input.amountUsd))),
          location: input.location.trim().slice(0, 80) || 'Unknown',
          riskScore: Math.max(0, Math.min(100, Math.round(input.riskScore))),
          riskLevel: input.riskLevel,
          createdAt: serverTimestamp(),
        });
        await loadCloudRecords(uid);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [loadCloudRecords]
  );

  const deleteScenarioFromCloud = useCallback(async (scenarioId: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid || !auth.currentUser?.emailVerified) return;
    const path = `users/${uid}/scenarios/${scenarioId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'scenarios', scenarioId));
      setSavedScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, []);

  const syncDecisionToCloud = useCallback(
    async (input: {
      transaction: TransactionRecord;
      action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent';
      status: 'Approved' | 'Rejected' | 'Legitimate' | 'Blocked';
      notes: string;
    }) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !auth.currentUser?.emailVerified) return;
      const decisionId = `dec_${input.transaction.id}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '');
      const path = `users/${uid}/decisions/${decisionId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'decisions', decisionId), {
          ownerId: uid,
          transactionId: input.transaction.id,
          action: input.action,
          status: input.status,
          riskScore: Math.max(0, Math.min(100, Math.round(input.transaction.riskScore))),
          amountUsd: Math.max(0.01, Math.min(10_000_000, Number(input.transaction.amount))),
          notes: input.notes.trim().slice(0, 500),
          reviewerName: (auth.currentUser?.displayName || 'Fraud Analyst').slice(0, 80),
          createdAt: serverTimestamp(),
        });
        await loadCloudRecords(uid);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [loadCloudRecords]
  );

  const refreshCloudRecords = useCallback(async () => {
    if (user?.uid) {
      await loadCloudRecords(user.uid);
    }
  }, [loadCloudRecords, user?.uid]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        isAdmin,
        gmailAccessToken,
        voicePreference,
        savedScenarios,
        syncedDecisions,
        signInWithGoogle,
        clearGmailToken,
        signOut,
        syncCurrencyPreference,
        syncVoicePreference,
        saveScenarioToCloud,
        deleteScenarioFromCloud,
        syncDecisionToCloud,
        refreshCloudRecords,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
