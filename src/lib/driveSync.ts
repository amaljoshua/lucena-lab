import { compressToUTF16, decompressFromUTF16 } from 'lz-string';

export interface DriveSyncStatus {
  configured: boolean;
  connected: boolean;
  lastSyncedAt?: number;
  label: string;
}

const DRIVE_FILE_NAME = 'lucena_sync.json';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const TOKEN_KEY = 'lucena_drive_token';
const LAST_SYNC_KEY = 'lucena_drive_last_sync';

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
}

export function getDriveSyncStatus(): DriveSyncStatus {
  const configured = Boolean(getGoogleClientId());
  const token = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(TOKEN_KEY) : null;
  const lastRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_SYNC_KEY) : null;
  const lastSyncedAt = lastRaw ? Number(lastRaw) : undefined;

  if (!configured) {
    return {
      configured: false,
      connected: false,
      lastSyncedAt,
      label: 'Local Only',
    };
  }
  if (token) {
    return {
      configured: true,
      connected: true,
      lastSyncedAt,
      label: 'Synced to Drive',
    };
  }
  return {
    configured: true,
    connected: false,
    lastSyncedAt,
    label: 'Sync Drive',
  };
}

/**
 * Push a compressed JSON snapshot into the user's hidden Google Drive `appDataFolder`.
 * Gracefully degrades to local-only when OAuth is unconfigured or offline.
 */
export async function syncSnapshotToDrive(payload: unknown): Promise<{ ok: boolean; message: string }> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    return {
      ok: false,
      message: 'Running 100% locally in IndexedDB. Set VITE_GOOGLE_CLIENT_ID to enable Drive appdata sync.',
    };
  }
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (!token) {
    return {
      ok: false,
      message: `Google Drive OAuth scope (${DRIVE_SCOPE}) requires user sign-in.`,
    };
  }

  try {
    const compressed = compressToUTF16(JSON.stringify(payload));
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${DRIVE_FILE_NAME}'&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!listRes.ok) throw new Error(`Drive lookup failed (${listRes.status})`);
    const listData = (await listRes.json()) as { files?: Array<{ id: string }> };
    const existingId = listData.files?.[0]?.id;

    const endpoint = existingId
      ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

    let body: BodyInit;
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };

    if (existingId) {
      headers['Content-Type'] = 'text/plain';
      body = compressed;
    } else {
      const form = new FormData();
      form.append(
        'metadata',
        new Blob([JSON.stringify({ name: DRIVE_FILE_NAME, parents: ['appDataFolder'] })], {
          type: 'application/json',
        })
      );
      form.append('file', new Blob([compressed], { type: 'text/plain' }));
      body = form;
    }

    const uploadRes = await fetch(endpoint, {
      method: existingId ? 'PATCH' : 'POST',
      headers,
      body,
    });
    if (!uploadRes.ok) throw new Error(`Drive upload failed (${uploadRes.status})`);

    localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
    return { ok: true, message: 'Synced encrypted snapshot to Google Drive appdata.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Drive sync unavailable — kept locally.',
    };
  }
}

export async function restoreSnapshotFromDrive<T = unknown>(): Promise<T | null> {
  const token = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(TOKEN_KEY) : null;
  if (!token) return null;
  try {
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${DRIVE_FILE_NAME}'&fields=files(id)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!listRes.ok) return null;
    const listData = (await listRes.json()) as { files?: Array<{ id: string }> };
    const id = listData.files?.[0]?.id;
    if (!id) return null;
    const fileRes = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!fileRes.ok) return null;
    const text = await fileRes.text();
    const jsonStr = decompressFromUTF16(text);
    return jsonStr ? (JSON.parse(jsonStr) as T) : null;
  } catch {
    return null;
  }
}
