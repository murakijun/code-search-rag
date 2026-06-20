import type { AppSettings } from '../types';
import { DEFAULT_SETTINGS } from '../types';

const KEY = 'code-rag-settings';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: AppSettings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
