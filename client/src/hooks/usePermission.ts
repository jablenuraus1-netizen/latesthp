import { useAuthStore } from '../store/auth.store';

export function usePermission() {
  const roles = useAuthStore((s) => s.user?.roles ?? []);
  const hasRole = (...allowed: string[]) =>
    roles.includes('SUPER_ADMIN') || allowed.some((r) => roles.includes(r));
  return { roles, hasRole };
}
