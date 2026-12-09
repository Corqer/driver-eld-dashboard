import { invoke } from '@tauri-apps/api/core';

export function isDesktopApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function writeDailyLogToDisk(
  dateKey: string,
  payload: unknown,
  textSummary: string
): Promise<void> {
  if (!isDesktopApp()) return;
  try {
    await invoke('write_daily_log', { dateKey, payload, textSummary });
  } catch {
    // Silently ignore IPC errors outside desktop runtime
  }
}

export async function openLogsFolderOnDisk(): Promise<void> {
  if (!isDesktopApp()) return;
  try {
    await invoke('open_logs_folder');
  } catch {
    // Silently ignore IPC errors outside desktop runtime
  }
}
