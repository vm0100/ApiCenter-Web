import { create } from 'zustand';

export type ControlPlaneRole = 'SuperAdmin' | 'Developer' | 'Viewer';

export interface AuthUser {
  id: string;
  userName: string;
  displayName: string;
  email: string | null;
  roles: string[];
  permissions: string[];
  lastLoginAt: string | null;
}

export type AuthStatus = 'unknown' | 'authenticated' | 'unauthenticated';

export const CONTROL_PLANE_PERMISSIONS = {
  read: 'ControlPlane.Read',
  writeAssets: 'ControlPlane.WriteAssets',
  manageSystem: 'ControlPlane.ManageSystem',
} as const;

export function hasPermission(user: AuthUser | null, permission: string): boolean {
  return Boolean(user?.permissions.includes(permission));
}

export function isSuperAdmin(user: AuthUser | null): boolean {
  return Boolean(user?.roles.includes('SuperAdmin'));
}

export function canWriteAssets(user: AuthUser | null): boolean {
  return hasPermission(user, CONTROL_PLANE_PERMISSIONS.writeAssets);
}

export interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
  reauthModalOpen: boolean;
  pendingResolvers: Array<(reauthenticated: boolean) => void>;

  setUser: (user: AuthUser) => void;
  clearUser: () => void;
  requestReauth: () => Promise<boolean>;
  resolveReauth: (reauthenticated: boolean) => void;
  cancelReauth: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  status: 'unknown',
  reauthModalOpen: false,
  pendingResolvers: [],

  setUser: (user) => {
    const resolvers = get().pendingResolvers;
    set({
      user,
      status: 'authenticated',
      reauthModalOpen: false,
      pendingResolvers: [],
    });
    for (const resolve of resolvers) {
      resolve(true);
    }
  },

  clearUser: () => {
    const resolvers = get().pendingResolvers;
    set({
      user: null,
      status: 'unauthenticated',
      reauthModalOpen: false,
      pendingResolvers: [],
    });
    for (const resolve of resolvers) {
      resolve(false);
    }
  },

  requestReauth: () => {
    return new Promise<boolean>((resolve) => {
      set((state) => ({
        reauthModalOpen: true,
        pendingResolvers: [...state.pendingResolvers, resolve],
      }));
    });
  },

  resolveReauth: (reauthenticated) => {
    const resolvers = get().pendingResolvers;
    set({
      reauthModalOpen: false,
      pendingResolvers: [],
      status: reauthenticated ? 'authenticated' : get().status,
    });
    for (const resolve of resolvers) {
      resolve(reauthenticated);
    }
  },

  cancelReauth: () => {
    const resolvers = get().pendingResolvers;
    set({
      user: null,
      status: 'unauthenticated',
      reauthModalOpen: false,
      pendingResolvers: [],
    });
    for (const resolve of resolvers) {
      resolve(false);
    }
  },
}));
