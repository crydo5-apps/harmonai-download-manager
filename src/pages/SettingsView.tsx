import { useEffect, useState } from 'react';
import { Check, Save, Trash2 } from 'lucide-react';
import type { AppSettings, CategoryRule } from '../types/download';

interface SettingsViewProps {
  settings: AppSettings;
  categories: CategoryRule[];
  onSaveSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onClearHistory: () => Promise<number>;
}

type SettingsTab = 'general' | 'download' | 'widget' | 'network' | 'privacy';

export function SettingsView({
  settings,
  categories,
  onSaveSettings,
  onClearHistory,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedCount, setClearedCount] = useState<number | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmClear = async () => {
    const count = await onClearHistory();
    setClearedCount(count);
    setConfirmClear(false);
    setTimeout(() => setClearedCount(null), 3000);
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'general', label: 'General' },
    { id: 'download', label: 'Download Engine' },
    { id: 'widget', label: 'Floating Widget' },
    { id: 'network', label: 'Network' },
    { id: 'privacy', label: 'Privacy & Data' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#071226] border border-white/10">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#087BFF] text-white'
                  : 'text-[#9AAFC8] hover:text-[#F5F8FF]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          {savedNotice ? 'Settings Saved' : saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div className="harmonai-glass rounded-2xl p-6 space-y-5">
        {tab === 'general' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Default Download Directory</label>
              <input
                type="text"
                readOnly
                value={draft.general.defaultDownloadDir}
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-xs font-mono text-[#9AAFC8]"
              />
              <p className="text-[11px] text-[#9AAFC8]/80 mt-1">
                Confined to local application downloads root for filesystem safety.
              </p>
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Interface Language</label>
              <select
                value={draft.general.language}
                onChange={(e) =>
                  setDraft({ ...draft, general: { ...draft.general, language: e.target.value } })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-[#F5F8FF]"
              >
                <option value="en-US">English (US)</option>
                <option value="de-CH">Deutsch (Schweiz)</option>
              </select>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Start with Windows</div>
                <div className="text-xs text-[#9AAFC8]">Launch HarmonAI automatically at desktop login (Tauri)</div>
              </div>
              <input
                type="checkbox"
                checked={draft.general.startWithWindows}
                onChange={(e) =>
                  setDraft({ ...draft, general: { ...draft.general, startWithWindows: e.target.checked } })
                }
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Minimize to System Tray</div>
                <div className="text-xs text-[#9AAFC8]">Keep downloads running in tray when main window closes</div>
              </div>
              <input
                type="checkbox"
                checked={draft.general.minimizeToTray}
                onChange={(e) =>
                  setDraft({ ...draft, general: { ...draft.general, minimizeToTray: e.target.checked } })
                }
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Desktop Notifications</div>
                <div className="text-xs text-[#9AAFC8]">Alert on completion, errors, and schedule triggers</div>
              </div>
              <input
                type="checkbox"
                checked={draft.general.notificationsEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, general: { ...draft.general, notificationsEnabled: e.target.checked } })
                }
              />
            </label>
          </div>
        )}

        {tab === 'download' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">
                Max Simultaneous Downloads (1–10)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={draft.download.maxSimultaneousDownloads}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, maxSimultaneousDownloads: Number(e.target.value) },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">
                Connections per Download (1–16)
              </label>
              <input
                type="number"
                min={1}
                max={16}
                value={draft.download.connectionsPerDownload}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, connectionsPerDownload: Number(e.target.value) },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">
                Global Speed Limit (KB/s, 0 = Unlimited)
              </label>
              <input
                type="number"
                min={0}
                step={128}
                value={draft.download.maxSpeedKbps}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, maxSpeedKbps: Number(e.target.value) },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Default Category</label>
              <select
                value={draft.download.defaultCategory}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, defaultCategory: e.target.value },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-[#F5F8FF]"
              >
                <option value="Auto">Auto Detect</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Automatic Retries</label>
              <input
                type="number"
                min={0}
                max={20}
                value={draft.download.retryCount}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, retryCount: Number(e.target.value) },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Retry Delay (seconds)</label>
              <input
                type="number"
                min={1}
                max={300}
                value={draft.download.retryDelaySec}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, retryDelaySec: Number(e.target.value) },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Auto-Resume Interrupted Transfers</div>
                <div className="text-xs text-[#9AAFC8]">Automatically re-queue unfinished downloads after restart</div>
              </div>
              <input
                type="checkbox"
                checked={draft.download.autoResume}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, autoResume: e.target.checked },
                  })
                }
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Organize into Category Folders</div>
                <div className="text-xs text-[#9AAFC8]">Store files inside category subdirectories</div>
              </div>
              <input
                type="checkbox"
                checked={draft.download.autoOrganizeByCategory}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    download: { ...draft.download, autoOrganizeByCategory: e.target.checked },
                  })
                }
              />
            </label>
          </div>
        )}

        {tab === 'widget' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Default Widget Mode</label>
              <select
                value={draft.widget.defaultMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    widget: { ...draft.widget, defaultMode: e.target.value as 'compact' | 'expanded' },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-[#F5F8FF]"
              >
                <option value="compact">Compact Mode</option>
                <option value="expanded">Expanded Mode</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">
                Opacity ({Math.round(draft.widget.opacity * 100)}%)
              </label>
              <input
                type="range"
                min={0.45}
                max={1}
                step={0.05}
                value={draft.widget.opacity}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    widget: { ...draft.widget, opacity: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#00D5FF]"
              />
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Always on Top</div>
                <div className="text-xs text-[#9AAFC8]">Pin floating monitor above active windows</div>
              </div>
              <input
                type="checkbox"
                checked={draft.widget.alwaysOnTop}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    widget: { ...draft.widget, alwaysOnTop: e.target.checked },
                  })
                }
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Show Widget on Startup</div>
                <div className="text-xs text-[#9AAFC8]">Open floating monitor automatically when launching app</div>
              </div>
              <input
                type="checkbox"
                checked={draft.widget.startupVisibility}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    widget: { ...draft.widget, startupVisibility: e.target.checked },
                  })
                }
              />
            </label>
          </div>
        )}

        {tab === 'network' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Connection Timeout (ms)</label>
              <input
                type="number"
                min={3000}
                max={120000}
                step={1000}
                value={draft.network.connectionTimeoutMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    network: { ...draft.network, connectionTimeoutMs: Number(e.target.value) },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9AAFC8] mb-1.5">Proxy URL (Optional)</label>
              <input
                type="text"
                placeholder="http://127.0.0.1:8080"
                value={draft.network.proxyUrl}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    network: { ...draft.network, proxyUrl: e.target.value },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs text-[#9AAFC8] mb-1.5">User-Agent String</label>
              <input
                type="text"
                value={draft.network.userAgent}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    network: { ...draft.network, userAgent: e.target.value },
                  })
                }
                className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm font-mono text-[#F5F8FF]"
              />
            </div>
          </div>
        )}

        {tab === 'privacy' && (
          <div className="space-y-5">
            <label className="flex items-center justify-between p-4 rounded-xl bg-[#030712]/50 border border-white/10 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Clipboard Link Monitoring</div>
                <div className="text-xs text-[#9AAFC8]">
                  Inspect clipboard on window focus for HTTP/HTTPS URLs (never stored or transmitted externally)
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.privacy.clipboardMonitoring}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    privacy: { ...draft.privacy, clipboardMonitoring: e.target.checked },
                  })
                }
              />
            </label>

            <div className="p-4 rounded-xl bg-[#030712]/50 border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[#F5F8FF]">Clear Download History</div>
                <div className="text-xs text-[#9AAFC8]">
                  Remove completed, failed, and canceled entries from SQLite history (files remain on disk).
                </div>
              </div>
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-3.5 py-2 rounded-xl border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear History
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#9AAFC8]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmClear}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200"
                  >
                    Confirm Clear
                  </button>
                </div>
              )}
            </div>

            {clearedCount !== null && (
              <p className="text-xs text-emerald-400">
                Cleared {clearedCount} historical record{clearedCount === 1 ? '' : 's'} from SQLite.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
