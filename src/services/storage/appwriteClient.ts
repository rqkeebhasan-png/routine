import { Account, Client, TablesDB } from 'appwrite';
import { APPWRITE_CONFIG } from './appwriteConfig';

let cachedClient: Client | null = null;
let cachedAccount: Account | null = null;
let cachedTablesDB: TablesDB | null = null;

export function getAppwriteClient(): Client {
  if (!cachedClient) {
    cachedClient = new Client()
      .setEndpoint(APPWRITE_CONFIG.endpoint)
      .setProject(APPWRITE_CONFIG.projectId);
  }
  return cachedClient;
}

export function getAppwriteAccount(): Account {
  if (!cachedAccount) {
    cachedAccount = new Account(getAppwriteClient());
  }
  return cachedAccount;
}

export function getAppwriteTablesDB(): TablesDB {
  if (!cachedTablesDB) {
    cachedTablesDB = new TablesDB(getAppwriteClient());
  }
  return cachedTablesDB;
}
