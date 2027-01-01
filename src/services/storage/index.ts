import type { DataAdapter } from './DataAdapter';
import { LocalStorageAdapter } from './LocalStorageAdapter';

// Phase 1 uses LocalStorageAdapter exclusively.
// Phase 2 will introduce AppwriteSyncAdapter (write-through offline cache + Appwrite Databases)
// behind this exact DataAdapter interface once the frontend is reviewed and approved.
export const dataAdapter: DataAdapter = new LocalStorageAdapter();
export { APPWRITE_CONFIG, DEFAULT_SETTINGS } from './appwriteConfig';
