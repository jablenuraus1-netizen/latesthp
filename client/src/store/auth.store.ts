import { create } from 'zustand';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  twoFactorEnabled?: boolean;
  roles: string[];
  employeeId?: string | null;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  setSession: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  setAccessToken: (token: string) => void;
  logout: () => void;
}

export const DEFAULT_SUPER_USER: AuthUser = {
  id: 'default-super-admin',
  email: 'super_admin@hospital.com',
  firstName: 'Super',
  lastName: 'User',
  roles: ['SUPER_ADMIN'],
  employeeId: null,
};

function readStoredUser(): AuthUser {
  try {
    const raw = localStorage.getItem('hms_user');
    if (raw) {
      const parsed = JSON.parse(raw) as AuthUser;
      if (parsed && Array.isArray(parsed.roles) && parsed.roles.length > 0) {
        return parsed;
      }
    }
  } catch {
    localStorage.removeItem('hms_user');
  }
  return DEFAULT_SUPER_USER;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: readStoredUser(),
  accessToken: localStorage.getItem('hms_access_token'),
  refreshToken: localStorage.getItem('hms_refresh_token'),
  setSession: (user, accessToken, refreshToken) => {
    localStorage.setItem('hms_user', JSON.stringify(user));
    localStorage.setItem('hms_access_token', accessToken);
    localStorage.setItem('hms_refresh_token', refreshToken);
    set({ user, accessToken, refreshToken });
  },
  setAccessToken: (accessToken) => {
    localStorage.setItem('hms_access_token', accessToken);
    set({ accessToken });
  },
  logout: () => {
    localStorage.removeItem('hms_user');
    localStorage.removeItem('hms_access_token');
    localStorage.removeItem('hms_refresh_token');
    set({ user: DEFAULT_SUPER_USER, accessToken: null, refreshToken: null });
  },
}));
