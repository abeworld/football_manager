import { GameState } from "../types";

const AUTO_KEY = "fmlite_autosave";
const MANUAL_KEY = "fmlite_manualsave";

export function loadAutoSave(): GameState | undefined {
  return read(AUTO_KEY);
}

export function loadManualSave(): GameState | undefined {
  return read(MANUAL_KEY);
}

export function manualSave(state: GameState): GameState {
  const saved = { ...state, lastSavedAt: new Date().toISOString() };
  localStorage.setItem(MANUAL_KEY, JSON.stringify(saved));
  localStorage.setItem(AUTO_KEY, JSON.stringify(saved));
  return saved;
}

export function clearSaves() {
  localStorage.removeItem(AUTO_KEY);
  localStorage.removeItem(MANUAL_KEY);
}

function read(key: string): GameState | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as GameState;
    return parsed.version === 2 ? parsed : undefined;
  } catch {
    return undefined;
  }
}
