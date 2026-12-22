import { create } from 'zustand';

interface UiState {
  darkMode: boolean;
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  toggleDarkMode: () => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebarCollapsed: () => void;
}

const initialDark = localStorage.getItem('hms_dark') === 'true';
if (initialDark) document.documentElement.classList.add('dark');
const initialCollapsed = localStorage.getItem('hms_sidebar_collapsed') === 'true';

export const useUiStore = create<UiState>((set) => ({
  darkMode: initialDark,
  sidebarOpen: true,
  sidebarCollapsed: initialCollapsed,
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode;
      localStorage.setItem('hms_dark', String(next));
      document.documentElement.classList.toggle('dark', next);
      return { darkMode: next };
    }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleSidebarCollapsed: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      localStorage.setItem('hms_sidebar_collapsed', String(next));
      return { sidebarCollapsed: next };
    }),
}));
