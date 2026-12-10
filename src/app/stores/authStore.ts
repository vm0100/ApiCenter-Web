import { create } from 'zustand';

const SECRET_STORAGE_KEY = 'apicenter_admin_secret';

function readInitialSecret(): string | null {
  try {
    return (
      sessionStorage.getItem(SECRET_STORAGE_KEY) ??
      localStorage.getItem(SECRET_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

function writeSecretStorage(secret: string, persistLocal: boolean): void {
  try {
    sessionStorage.removeItem(SECRET_STORAGE_KEY);
    localStorage.removeItem(SECRET_STORAGE_KEY);
    (persistLocal ? localStorage : sessionStorage).setItem(SECRET_STORAGE_KEY, secret);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function clearSecretStorage(): void {
  try {
    sessionStorage.removeItem(SECRET_STORAGE_KEY);
    localStorage.removeItem(SECRET_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export interface AuthState {
  adminSecret: string | null;
  unlocked: boolean;
  unlockModalOpen: boolean;
  pendingResolvers: Array<(unlocked: boolean) => void>;

  setSecret: (secret: string, persistLocal?: boolean) => void;
  clearSecret: () => void;
  markUnlocked: () => void;
  openUnlockModal: () => void;
  requestUnlock: () => Promise<boolean>;
  resolveUnlock: (unlocked: boolean) => void;
  cancelUnlock: () => void;
}

const initialSecret = readInitialSecret();

export const useAuthStore = create<AuthState>((set, get) => ({
  adminSecret: initialSecret,
  unlocked: Boolean(initialSecret),
  unlockModalOpen: false,
  pendingResolvers: [],

  setSecret: (secret, persistLocal = false) => {
    const trimmed = secret.trim();
    writeSecretStorage(trimmed, persistLocal);
    const resolvers = get().pendingResolvers;
    set({
      adminSecret: trimmed,
      unlocked: true,
      unlockModalOpen: false,
      pendingResolvers: [],
    });
    for (const resolve of resolvers) {
      resolve(true);
    }
  },

  clearSecret: () => {
    clearSecretStorage();
    set({
      adminSecret: null,
      unlocked: false,
    });
  },

  markUnlocked: () => {
    const resolvers = get().pendingResolvers;
    set({
      unlocked: true,
      unlockModalOpen: false,
      pendingResolvers: [],
    });
    for (const resolve of resolvers) {
      resolve(true);
    }
  },

  openUnlockModal: () => {
    set({ unlockModalOpen: true });
  },

  requestUnlock: () => {
    return new Promise<boolean>((resolve) => {
      set((state) => ({
        unlocked: false,
        unlockModalOpen: true,
        pendingResolvers: [...state.pendingResolvers, resolve],
      }));
    });
  },

  resolveUnlock: (unlocked) => {
    const resolvers = get().pendingResolvers;
    set({
      unlocked,
      unlockModalOpen: false,
      pendingResolvers: [],
    });
    for (const resolve of resolvers) {
      resolve(unlocked);
    }
  },

  cancelUnlock: () => {
    get().resolveUnlock(false);
  },
}));
