export type DownloadStatus =
  | 'queued'
  | 'analyzing'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'canceled';

export type DownloadPriority = 'high' | 'normal' | 'low';

export interface DownloadSegment {
  index: number;
  start: number;
  end: number;
  downloaded: number;
  completed: boolean;
}

export interface DownloadItem {
  id: string;
  url: string;
  finalUrl: string;
  filename: string;
  mimeType: string;
  category: string;
  totalBytes: number;
  downloadedBytes: number;
  status: DownloadStatus;
  priority: DownloadPriority;
  queueOrder: number;
  supportsRange: boolean;
  connections: number;
  segments: DownloadSegment[];
  speedBps: number;
  avgSpeedBps: number;
  etaSeconds: number | null;
  errorMessage: string | null;
  retryCount: number;
  maxRetries: number;
  sha256Actual: string | null;
  etag: string | null;
  lastModified: string | null;
  destinationDir: string;
  filePath: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AnalyzedLink {
  id: string;
  url: string;
  finalUrl: string;
  filename: string;
  mimeType: string;
  category: string;
  totalBytes: number;
  supportsRange: boolean;
  packageName: string;
  isDuplicate: boolean;
  reachable: boolean;
  statusCode: number | null;
  error: string | null;
}

export interface CategoryRule {
  id: string;
  name: string;
  folderName: string;
  extensions: string[];
  isDefault: boolean;
}

export interface ScheduleRule {
  id: string;
  name: string;
  enabled: boolean;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  days: number[];    // 0 (Sun) - 6 (Sat)
  action: 'start_queue' | 'pause_queue';
  daily: boolean;
  lastTriggeredDate: string | null;
}

export interface GeneralSettings {
  defaultDownloadDir: string;
  startWithWindows: boolean;
  minimizeToTray: boolean;
  language: string;
  theme: 'harmonai-dark' | 'midnight-contrast';
  notificationsEnabled: boolean;
}

export interface DownloadEngineSettings {
  maxSimultaneousDownloads: number;
  connectionsPerDownload: number;
  maxSpeedKbps: number; // 0 = unlimited
  retryCount: number;
  retryDelaySec: number;
  autoResume: boolean;
  defaultCategory: string;
  autoOrganizeByCategory: boolean;
}

export interface WidgetSettings {
  alwaysOnTop: boolean;
  defaultMode: 'compact' | 'expanded';
  opacity: number; // 0.4 - 1.0
  x: number;
  y: number;
  visible: boolean;
  startupVisibility: boolean;
}

export interface NetworkSettings {
  proxyUrl: string;
  connectionTimeoutMs: number;
  userAgent: string;
}

export interface PrivacySettings {
  clipboardMonitoring: boolean;
  retainHistoryDays: number;
}

export interface AppSettings {
  general: GeneralSettings;
  download: DownloadEngineSettings;
  widget: WidgetSettings;
  network: NetworkSettings;
  privacy: PrivacySettings;
}

export interface NotificationItem {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error' | 'clipboard';
  title: string;
  message: string;
  url?: string;
  read: boolean;
  createdAt: string;
}

export interface QueueState {
  running: boolean;
  paused: boolean;
  activeCount: number;
  queuedCount: number;
  globalSpeedBps: number;
}

export interface DiskStats {
  downloadRoot: string;
  freeBytes: number;
  totalBytes: number;
}

export interface DashboardSnapshot {
  downloads: DownloadItem[];
  categories: CategoryRule[];
  schedules: ScheduleRule[];
  settings: AppSettings;
  notifications: NotificationItem[];
  queue: QueueState;
  disk: DiskStats;
  stats: {
    activeDownloads: number;
    completedDownloads: number;
    totalDownloadedBytes: number;
    currentGlobalSpeedBps: number;
    averageSpeedBps: number;
    speedHistory: number[];
  };
}
