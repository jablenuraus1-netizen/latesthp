import { create } from 'zustand';

interface UiState {
  darkMode: boolean;
  sidebarOpen: boolean;
  toggleDarkMode: () => void;
  setSidebarOpen: (open: boolean) => void;
}

const initialDark = localStorage.getItem('hms_dark') === 'true';
if (initialDark) document.documentElement.classList.add('dark');

export const useUiStore = create<UiState>((set) => ({
  darkMode: initialDark,
  sidebarOpen: true,
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode;
      localStorage.setItem('hms_dark', String(next));
      document.documentElement.classList.toggle('dark', next);
      return { darkMode: next };
    }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
}));
