import { create } from 'zustand';
import { NAV_ITEMS } from '../lib/constants';

const STORAGE_KEY = 'evercare_pinned_routes_v1';

const DEFAULT_PINNED = NAV_ITEMS.filter((item) => item.important).map((item) => item.to);

function loadPinned(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PINNED;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PINNED;
}

interface FavoritesState {
  pinned: string[];
  togglePin: (to: string) => void;
  isPinned: (to: string) => boolean;
  resetPins: () => void;
}

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  pinned: loadPinned(),
  togglePin: (to: string) =>
    set((s) => {
      const exists = s.pinned.includes(to);
      const next = exists ? s.pinned.filter((p) => p !== to) : [...s.pinned, to];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return { pinned: next };
    }),
  isPinned: (to: string) => get().pinned.includes(to),
  resetPins: () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_PINNED));
    } catch {
      // ignore
    }
    set({ pinned: DEFAULT_PINNED });
  },
}));
