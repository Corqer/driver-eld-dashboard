/// <reference types="vite/client" />
import type { DayRecord } from './types';

export interface ElectronAPI {
  isDesktop: boolean;
  writeDailyLog: (dateKey: string, payload: DayRecord, textSummary: string) => Promise<unknown>;
  openLogsFolder: () => Promise<unknown>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
