import fs from 'fs/promises';
import path from 'path';

export interface UserPreferences {
  userId: string;
  languages: string[]; // ISO language codes (e.g., ['en', 'es', 'fr'])
  transcriptionChannelId?: string; // Channel ID for transcriptions
}

const PREFS_FILE = path.join(process.cwd(), 'user-preferences.json');

let preferences: Map<string, UserPreferences> = new Map();

export async function loadPreferences(): Promise<void> {
  try {
    const data = await fs.readFile(PREFS_FILE, 'utf-8');
    const prefsArray: UserPreferences[] = JSON.parse(data);
    preferences = new Map(prefsArray.map(p => [p.userId, p]));
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      // File doesn't exist yet, that's fine
      preferences = new Map();
    } else {
      console.error('Error loading preferences:', error);
    }
  }
}

export async function savePreferences(): Promise<void> {
  try {
    const prefsArray = Array.from(preferences.values());
    await fs.writeFile(PREFS_FILE, JSON.stringify(prefsArray, null, 2));
  } catch (error) {
    console.error('Error saving preferences:', error);
  }
}

export function getUserPreferences(userId: string): UserPreferences | undefined {
  return preferences.get(userId);
}

export function setUserPreferences(userId: string, prefs: Partial<UserPreferences>): void {
  const existing = preferences.get(userId) || { userId, languages: [] };
  preferences.set(userId, { ...existing, ...prefs });
  savePreferences().catch(console.error);
}

export function addLanguage(userId: string, language: string): void {
  const existing = preferences.get(userId) || { userId, languages: [] };
  if (!existing.languages.includes(language)) {
    existing.languages.push(language);
    preferences.set(userId, existing);
    savePreferences().catch(console.error);
  }
}

export function removeLanguage(userId: string, language: string): void {
  const existing = preferences.get(userId);
  if (existing) {
    existing.languages = existing.languages.filter(l => l !== language);
    preferences.set(userId, existing);
    savePreferences().catch(console.error);
  }
}

export function setTranscriptionChannel(userId: string, channelId: string): void {
  const existing = preferences.get(userId) || { userId, languages: [] };
  preferences.set(userId, { ...existing, transcriptionChannelId: channelId });
  savePreferences().catch(console.error);
}

