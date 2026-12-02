import type {
  AnalyzedLink,
  AppSettings,
  DashboardSnapshot,
  DownloadPriority,
  DownloadStatus,
  ScheduleRule,
} from '../types/download';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getState: () => requestJson<DashboardSnapshot>('/api/state'),

  analyzeUrls: (payload: { text?: string; url?: string }) =>
    requestJson<{ links: AnalyzedLink[] }>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addDownloads: (payload: {
    items?: Array<{
      url: string;
      filename?: string;
      category?: string;
      priority?: DownloadPriority;
    }>;
    url?: string;
    filename?: string;
    category?: string;
    priority?: DownloadPriority;
    startImmediately?: boolean;
  }) =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/downloads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pauseDownload: (id: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/downloads/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
    }),

  resumeDownload: (id: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/downloads/${encodeURIComponent(id)}/resume`, {
      method: 'POST',
    }),

  cancelDownload: (id: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/downloads/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    }),

  restartDownload: (id: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/downloads/${encodeURIComponent(id)}/restart`, {
      method: 'POST',
    }),

  updateDownload: (id: string, body: { filename?: string; priority?: DownloadPriority }) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/downloads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteDownload: (id: string, deleteFile = false) =>
    requestJson<{ snapshot: DashboardSnapshot }>(
      `/api/downloads/${encodeURIComponent(id)}?deleteFile=${deleteFile ? 'true' : 'false'}`,
      { method: 'DELETE' }
    ),

  startQueue: () =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/queue/start', { method: 'POST' }),

  pauseQueue: () =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/queue/pause', { method: 'POST' }),

  stopQueue: () =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/queue/stop', { method: 'POST' }),

  pauseAll: () =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/queue/pause-all', { method: 'POST' }),

  resumeAll: () =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/queue/resume-all', { method: 'POST' }),

  reorderQueue: (orderedIds: string[]) =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/queue/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  createCategory: (payload: { name: string; folderName: string; extensions: string[] }) =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCategory: (id: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createSchedule: (payload: Omit<ScheduleRule, 'id' | 'lastTriggeredDate'>) =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSchedule: (id: string, payload: Partial<ScheduleRule>) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/schedules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSchedule: (id: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>(`/api/schedules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  updateSettings: (payload: Partial<AppSettings>) =>
    requestJson<{ settings: AppSettings; snapshot: DashboardSnapshot }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  markAllNotificationsRead: () =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/notifications/read-all', {
      method: 'POST',
    }),

  reportClipboardLink: (url: string) =>
    requestJson<{ snapshot: DashboardSnapshot }>('/api/notifications/clipboard', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  clearHistory: (statuses?: DownloadStatus[]) =>
    requestJson<{ removed: number; snapshot: DashboardSnapshot }>('/api/history/clear', {
      method: 'POST',
      body: JSON.stringify({ statuses }),
    }),
};

export function subscribeToEngineEvents(
  onSnapshot: (snapshot: DashboardSnapshot) => void
): () => void {
  const source = new EventSource('/api/events');
  source.addEventListener('state', (event) => {
    try {
      const parsed = JSON.parse((event as MessageEvent).data) as DashboardSnapshot;
      onSnapshot(parsed);
    } catch {
      // Ignore malformed SSE payload
    }
  });
  return () => {
    source.close();
  };
}
