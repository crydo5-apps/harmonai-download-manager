import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FolderKanban,
  HardDrive,
  Info,
  Layers,
  Link2,
  ListOrdered,
  ListPlus,
  Loader2,
  Menu,
  PauseCircle,
  PictureInPicture2,
  Search,
  Settings as SettingsIcon,
  X,
} from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { DownloadCard } from './components/DownloadCard';
import { DownloadDetailsModal } from './components/DownloadDetailsModal';
import { HarmonLogo } from './components/HarmonLogo';
import { SpeedChart } from './components/SpeedChart';
import { CategoriesView } from './pages/CategoriesView';
import { LinkGrabberView } from './pages/LinkGrabberView';
import { QueueView } from './pages/QueueView';
import { SchedulerView } from './pages/SchedulerView';
import { SettingsView } from './pages/SettingsView';
import { api, subscribeToEngineEvents } from './services/api';
import type {
  AnalyzedLink,
  AppSettings,
  DashboardSnapshot,
  DownloadItem,
  DownloadPriority,
  WidgetSettings,
} from './types/download';
import { formatBytes, formatRelativeTime, formatSpeed, isSafeHttpUrl } from './utils/format';
import { FloatingMonitor } from './widgets/FloatingMonitor';

type NavSection =
  | 'dashboard'
  | 'all'
  | 'active'
  | 'queue'
  | 'grabber'
  | 'completed'
  | 'failed'
  | 'paused'
  | 'categories'
  | 'scheduler'
  | 'settings';

export default function App() {
  const isStandaloneWidget =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('widget') === '1';

  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Quick URL Bar state
  const [urlInput, setUrlInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Auto');
  const [analyzingUrl, setAnalyzingUrl] = useState(false);
  const [analyzedPreview, setAnalyzedPreview] = useState<AnalyzedLink | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Modals & Popovers
  const [detailsItem, setDetailsItem] = useState<DownloadItem | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [widgetOpen, setWidgetOpen] = useState(false);

  // Clipboard banner
  const [clipboardBannerUrl, setClipboardBannerUrl] = useState<string | null>(null);
  const lastSeenClipboardRef = useRef<string>('');
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getState()
      .then((initial) => {
        if (!active) return;
        setSnapshot(initial);
        if (initial.settings.widget.startupVisibility || initial.settings.widget.visible) {
          setWidgetOpen(true);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to connect to download engine.');
      });

    const unsubscribe = subscribeToEngineEvents((next) => {
      if (active) setSnapshot(next);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Optional clipboard monitoring on window focus
  useEffect(() => {
    if (!snapshot?.settings.privacy.clipboardMonitoring || isStandaloneWidget) return;

    const inspectClipboard = async () => {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (
          text &&
          text !== lastSeenClipboardRef.current &&
          isSafeHttpUrl(text) &&
          text.length <= 2048
        ) {
          lastSeenClipboardRef.current = text;
          setClipboardBannerUrl(text);
          api.reportClipboardLink(text).then((res) => setSnapshot(res.snapshot)).catch(() => {});
        }
      } catch {
        // Ignore denied clipboard permissions silently
      }
    };

    window.addEventListener('focus', inspectClipboard);
    return () => window.removeEventListener('focus', inspectClipboard);
  }, [snapshot?.settings.privacy.clipboardMonitoring, isStandaloneWidget]);

  const handlePasteUrl = async () => {
    setUrlError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) {
        setUrlInput(text);
        setAnalyzedPreview(null);
      } else {
        setUrlError('Clipboard does not contain text.');
      }
    } catch {
      setUrlError('Clipboard permission unavailable in browser. Use Ctrl+V inside the URL box.');
      urlInputRef.current?.focus();
    }
  };

  const handleAnalyzeSingle = async () => {
    if (!urlInput.trim()) return;
    setAnalyzingUrl(true);
    setUrlError(null);
    setAnalyzedPreview(null);
    try {
      const res = await api.analyzeUrls({ url: urlInput.trim() });
      const first = res.links[0];
      if (!first) {
        setUrlError('No valid HTTP/HTTPS URL detected.');
      } else if (!first.reachable) {
        setUrlError(first.error || 'Unable to probe target URL.');
      } else {
        setAnalyzedPreview(first);
        setSelectedCategory(first.category);
      }
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'URL analysis failed.');
    } finally {
      setAnalyzingUrl(false);
    }
  };

  const handleStartOrQueueSingle = async (startImmediately: boolean) => {
    const raw = (analyzedPreview?.finalUrl || urlInput).trim();
    if (!raw) return;
    setUrlError(null);
    try {
      const res = await api.addDownloads({
        url: raw,
        filename: analyzedPreview?.filename,
        category: selectedCategory,
        startImmediately,
      });
      setSnapshot(res.snapshot);
      setUrlInput('');
      setAnalyzedPreview(null);
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Failed to start download.');
    }
  };

  const handleUpdateWidgetSettings = useCallback(
    async (partial: Partial<WidgetSettings>) => {
      if (!snapshot) return;
      const res = await api.updateSettings({
        widget: { ...snapshot.settings.widget, ...partial },
      });
      setSnapshot(res.snapshot);
    },
    [snapshot]
  );

  const toggleFloatingWidget = () => {
    const nextVisible = !widgetOpen;
    setWidgetOpen(nextVisible);
    handleUpdateWidgetSettings({ visible: nextVisible }).catch(() => {});
  };

  const filteredDownloads = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();

    return snapshot.downloads.filter((d) => {
      if (nav === 'active' && d.status !== 'downloading' && d.status !== 'analyzing') return false;
      if (nav === 'completed' && d.status !== 'completed') return false;
      if (nav === 'failed' && d.status !== 'failed') return false;
      if (nav === 'paused' && d.status !== 'paused') return false;
      if (categoryFilter !== 'All' && d.category !== categoryFilter) return false;
      if (q) {
        return (
          d.filename.toLowerCase().includes(q) ||
          d.url.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [snapshot, nav, searchQuery, categoryFilter]);

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#030712] flex items-center justify-center p-6">
        <div className="harmonai-glass-elevated rounded-2xl max-w-md w-full p-6 text-center space-y-4">
          <HarmonLogo variant="full" />
          <p className="text-sm text-rose-300">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="harmonai-primary-btn px-5 py-2 rounded-xl text-sm"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-[#030712] flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center space-y-5">
          <HarmonLogo variant="full" />
          <div className="flex items-center justify-center gap-2.5 text-sm text-[#9AAFC8]">
            <Loader2 className="w-4 h-4 text-[#00D5FF] animate-spin" />
            <span>Initializing HarmonAI Download Engine...</span>
          </div>
        </div>
      </div>
    );
  }

  if (isStandaloneWidget) {
    return (
      <FloatingMonitor
        snapshot={snapshot}
        standalone
        onPause={(id) => api.pauseDownload(id).then((r) => setSnapshot(r.snapshot))}
        onResume={(id) => api.resumeDownload(id).then((r) => setSnapshot(r.snapshot))}
        onPauseAll={() => api.pauseAll().then((r) => setSnapshot(r.snapshot))}
        onResumeAll={() => api.resumeAll().then((r) => setSnapshot(r.snapshot))}
        onOpenMain={() => {
          window.location.href = '/';
        }}
        onClose={() => {}}
        onUpdateWidgetSettings={handleUpdateWidgetSettings}
      />
    );
  }

  const unreadNotifs = snapshot.notifications.filter((n) => !n.read).length;

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Activity; count?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Activity },
    { id: 'all', label: 'All Downloads', icon: Layers, count: snapshot.downloads.length },
    {
      id: 'active',
      label: 'Active Downloads',
      icon: Download,
      count: snapshot.downloads.filter((d) => d.status === 'downloading' || d.status === 'analyzing').length,
    },
    { id: 'queue', label: 'Download Queue', icon: ListOrdered, count: snapshot.queue.queuedCount },
    { id: 'grabber', label: 'Link Grabber', icon: Link2 },
    {
      id: 'completed',
      label: 'Completed',
      icon: CheckCircle2,
      count: snapshot.downloads.filter((d) => d.status === 'completed').length,
    },
    {
      id: 'failed',
      label: 'Failed',
      icon: AlertTriangle,
      count: snapshot.downloads.filter((d) => d.status === 'failed').length,
    },
    {
      id: 'paused',
      label: 'Paused',
      icon: PauseCircle,
      count: snapshot.downloads.filter((d) => d.status === 'paused').length,
    },
    { id: 'categories', label: 'Categories', icon: FolderKanban },
    { id: 'scheduler', label: 'Scheduler', icon: CalendarClock },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  const currentNavTitle = navItems.find((i) => i.id === nav)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#030712] text-[#F5F8FF] relative overflow-x-hidden flex">
      {/* Subtle atmospheric HarmonAI glow accents matching design reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-40 right-0 w-[620px] h-[620px] rounded-full bg-[#087BFF]/12 blur-[140px]" />
        <div className="absolute top-1/3 left-52 w-[420px] h-[420px] rounded-full bg-[#00D5FF]/6 blur-[130px]" />
        <div className="absolute -bottom-48 right-1/4 w-[520px] h-[520px] rounded-full bg-[#853EFF]/10 blur-[150px]" />
      </div>

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 bg-[#071226]/95 backdrop-blur-xl border-r border-[#00D5FF]/15 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
          <HarmonLogo variant="compact" />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF]"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNav(item.id);
                  if (item.id !== 'all') setCategoryFilter('All');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-[#087BFF]/85 to-[#00D5FF]/35 text-white border border-[#00D5FF]/40'
                    : 'text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#00D5FF]' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[11px] tabular-nums opacity-85">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={toggleFloatingWidget}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
              widgetOpen
                ? 'bg-[#00D5FF]/15 border-[#00D5FF]/40 text-[#00D5FF]'
                : 'border-white/10 text-[#F5F8FF] hover:border-[#00D5FF]/35'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <PictureInPicture2 className="w-4 h-4" />
              Floating Monitor
            </span>
            <span className="font-mono text-[11px]">{widgetOpen ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/[0.04] whitespace-nowrap"
          >
            <Info className="w-4 h-4" />
            About HarmonAI
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-16 px-4 lg:px-7 bg-[#030712]/80 backdrop-blur-xl border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <h1 className="font-display font-semibold text-base lg:text-lg text-[#F5F8FF] whitespace-nowrap shrink-0">
              {currentNavTitle}
            </h1>

            <div className="hidden sm:flex items-center relative max-w-sm w-full ml-2">
              <Search className="w-4 h-4 text-[#9AAFC8] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search downloads, URLs, categories..."
                aria-label="Search downloads"
                className="w-full bg-[#071226]/90 border border-white/10 rounded-xl pl-9 pr-3 py-1.5 text-xs text-[#F5F8FF] placeholder:text-[#9AAFC8]/60 focus:outline-none focus:border-[#00D5FF]/50"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-3 text-xs font-mono tabular-nums text-[#9AAFC8] pr-2 border-r border-white/10">
              <span>
                Speed:{' '}
                <strong className="text-[#00D5FF] font-semibold">
                  {formatSpeed(snapshot.stats.currentGlobalSpeedBps)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Active: <strong className="text-[#F5F8FF]">{snapshot.stats.activeDownloads}</strong>
              </span>
            </div>

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  if (!notifOpen && unreadNotifs > 0) {
                    api.markAllNotificationsRead().then((r) => setSnapshot(r.snapshot)).catch(() => {});
                  }
                }}
                className="p-2 rounded-xl border border-white/10 text-[#9AAFC8] hover:text-[#F5F8FF] hover:border-[#00D5FF]/40 relative"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#00D5FF] text-[#030712] font-mono text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 harmonai-glass-elevated rounded-2xl p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <span className="text-xs font-semibold text-[#F5F8FF]">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[#9AAFC8] hover:text-[#F5F8FF]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/5 mt-1">
                    {snapshot.notifications.length === 0 ? (
                      <p className="text-xs text-[#9AAFC8] py-4 text-center">No notifications yet.</p>
                    ) : (
                      snapshot.notifications.map((n) => (
                        <div key={n.id} className="py-2.5 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#F5F8FF]">{n.title}</span>
                            <span className="text-[11px] text-[#9AAFC8] font-mono">
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-[#9AAFC8] break-words">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setNav('dashboard');
                setTimeout(() => urlInputRef.current?.focus(), 50);
              }}
              className="harmonai-primary-btn px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              New Download
            </button>
          </div>
        </header>

        {/* Clipboard Link Detected Toast */}
        {clipboardBannerUrl && (
          <div className="mx-4 lg:mx-7 mt-4 harmonai-glass-elevated rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#00D5FF]">Link Detected in Clipboard</div>
              <div className="text-xs font-mono text-[#F5F8FF] truncate">{clipboardBannerUrl}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setUrlInput(clipboardBannerUrl);
                  setClipboardBannerUrl(null);
                  setNav('dashboard');
                }}
                className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#F5F8FF] hover:border-[#00D5FF]/40"
              >
                Inspect
              </button>
              <button
                type="button"
                onClick={() => {
                  api
                    .addDownloads({ url: clipboardBannerUrl, startImmediately: true })
                    .then((r) => setSnapshot(r.snapshot))
                    .catch(() => {});
                  setClipboardBannerUrl(null);
                }}
                className="harmonai-primary-btn px-3 py-1.5 rounded-lg text-xs"
              >
                Download Now
              </button>
              <button
                type="button"
                onClick={() => setClipboardBannerUrl(null)}
                className="p-1 text-[#9AAFC8] hover:text-[#F5F8FF]"
                aria-label="Dismiss clipboard notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Scrollable Viewport */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto space-y-6">
          {nav === 'dashboard' && (
            <>
              {/* Quick URL Input Bar */}
              <section className="harmonai-glass rounded-2xl p-5 space-y-4" aria-label="Add download URL">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#F5F8FF]">
                      Download Smarter. Take Control.
                    </h2>
                    <p className="text-xs text-[#9AAFC8] mt-0.5">
                      Paste a direct HTTP/HTTPS file link to analyze headers, probe Range support, and start segmented transfer.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNav('grabber')}
                    className="text-xs font-medium text-[#00D5FF] hover:underline whitespace-nowrap"
                  >
                    Need multiple URLs? Open Link Grabber →
                  </button>
                </div>

                <div className="flex flex-col xl:flex-row gap-2.5">
                  <div className="flex-1 flex items-center gap-2 bg-[#030712]/85 border border-white/15 rounded-xl px-3 focus-within:border-[#00D5FF]/70">
                    <Link2 className="w-4 h-4 text-[#00D5FF] shrink-0" />
                    <input
                      ref={urlInputRef}
                      type="url"
                      value={urlInput}
                      onChange={(e) => {
                        setUrlInput(e.target.value);
                        setAnalyzedPreview(null);
                        setUrlError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleStartOrQueueSingle(true);
                      }}
                      placeholder="https://example.com/release-package.zip"
                      aria-label="Download URL"
                      className="w-full py-2.5 bg-transparent text-sm font-mono text-[#F5F8FF] placeholder:text-[#9AAFC8]/50 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handlePasteUrl}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#F5F8FF] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                      title="Paste URL from clipboard"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-[#00D5FF]" />
                      Paste
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      aria-label="Destination category folder"
                      className="bg-[#030712]/85 border border-white/15 rounded-xl px-3 py-2.5 text-xs text-[#F5F8FF]"
                    >
                      <option value="Auto">Auto Folder</option>
                      {snapshot.categories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={analyzingUrl || !urlInput.trim()}
                      onClick={handleAnalyzeSingle}
                      className="px-3.5 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-[#F5F8FF] hover:border-[#00D5FF]/50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {analyzingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5 text-[#00D5FF]" />}
                      Analyze URL
                    </button>

                    <button
                      type="button"
                      disabled={!urlInput.trim()}
                      onClick={() => handleStartOrQueueSingle(false)}
                      className="px-3.5 py-2.5 rounded-xl border border-[#00D5FF]/35 text-xs font-medium text-[#00D5FF] hover:bg-[#00D5FF]/10 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      Add to Queue
                    </button>

                    <button
                      type="button"
                      disabled={!urlInput.trim()}
                      onClick={() => handleStartOrQueueSingle(true)}
                      className="harmonai-primary-btn px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Start Download
                    </button>
                  </div>
                </div>

                {urlError && (
                  <p className="text-xs text-rose-300">{urlError}</p>
                )}

                {analyzedPreview && (
                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-[#F5F8FF]">
                      <span className="font-semibold text-[#00D5FF]">{analyzedPreview.filename}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {analyzedPreview.totalBytes > 0 ? formatBytes(analyzedPreview.totalBytes) : 'Unknown size'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{analyzedPreview.mimeType}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {analyzedPreview.supportsRange
                          ? `HTTP Range supported (${snapshot.settings.download.connectionsPerDownload} segments)`
                          : 'Single-stream fallback'}
                      </span>
                    </div>
                    <span className="font-mono text-[#9AAFC8]">HTTP {analyzedPreview.statusCode}</span>
                  </div>
                )}
              </section>

              {/* 4-Column Metric Strip */}
              <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Download metrics">
                <div className="harmonai-glass rounded-2xl p-4 xl:col-span-2 flex flex-col justify-between gap-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#9AAFC8]">Current Global Speed</div>
                      <div className="font-mono text-2xl font-bold text-[#00D5FF] tabular-nums mt-0.5">
                        {formatSpeed(snapshot.stats.currentGlobalSpeedBps)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-[#9AAFC8]">Average Speed</div>
                      <div className="font-mono text-sm font-semibold text-[#F5F8FF] tabular-nums mt-0.5">
                        {formatSpeed(snapshot.stats.averageSpeedBps)}
                      </div>
                    </div>
                  </div>
                  <SpeedChart
                    samples={snapshot.stats.speedHistory}
                    currentSpeedBps={snapshot.stats.currentGlobalSpeedBps}
                  />
                </div>

                <div className="harmonai-glass rounded-2xl p-4 flex flex-col justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#9AAFC8]">Active & Queued</div>
                    <div className="font-mono text-2xl font-bold text-[#F5F8FF] tabular-nums mt-1">
                      {snapshot.stats.activeDownloads} active
                    </div>
                    <p className="text-xs text-[#9AAFC8] mt-1 font-mono tabular-nums">
                      {snapshot.queue.queuedCount} queued · {snapshot.stats.completedDownloads} completed
                    </p>
                  </div>
                  <div className="pt-3 border-t border-white/10">
                    <div className="text-xs text-[#9AAFC8]">Total Downloaded Data</div>
                    <div className="font-mono text-lg font-semibold text-[#00D5FF] tabular-nums mt-0.5">
                      {formatBytes(snapshot.stats.totalDownloadedBytes)}
                    </div>
                  </div>
                </div>

                <div className="harmonai-glass rounded-2xl p-4 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-[#9AAFC8]">Available Disk Space</div>
                      <div className="font-mono text-2xl font-bold text-[#F5F8FF] tabular-nums mt-1">
                        {formatBytes(snapshot.disk.freeBytes)}
                      </div>
                    </div>
                    <HardDrive className="w-5 h-5 text-[#00D5FF] shrink-0" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-[#030712] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#087BFF] to-[#853EFF]"
                        style={{
                          width: `${
                            snapshot.disk.totalBytes > 0
                              ? Math.min(
                                  100,
                                  ((snapshot.disk.totalBytes - snapshot.disk.freeBytes) /
                                    snapshot.disk.totalBytes) *
                                    100
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-[#9AAFC8] truncate" title={snapshot.disk.downloadRoot}>
                      {snapshot.disk.downloadRoot}
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}

          {/* Downloads List (Dashboard + Filtered List Views) */}
          {(nav === 'dashboard' ||
            nav === 'all' ||
            nav === 'active' ||
            nav === 'completed' ||
            nav === 'failed' ||
            nav === 'paused') && (
            <section className="space-y-3" aria-label="Downloads list">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="font-display text-base font-semibold text-[#F5F8FF]">
                    {nav === 'dashboard' ? 'Recent & Active Transfers' : currentNavTitle}
                  </h2>
                  {categoryFilter !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('All')}
                      className="text-xs text-[#00D5FF] hover:underline"
                    >
                      Filter: {categoryFilter} ×
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => api.pauseAll().then((r) => setSnapshot(r.snapshot))}
                    className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#9AAFC8] hover:text-[#F5F8FF] whitespace-nowrap"
                  >
                    Pause All
                  </button>
                  <button
                    type="button"
                    onClick={() => api.resumeAll().then((r) => setSnapshot(r.snapshot))}
                    className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#00D5FF] hover:border-[#00D5FF]/40 whitespace-nowrap"
                  >
                    Resume All
                  </button>
                </div>
              </div>

              {filteredDownloads.length === 0 ? (
                <div className="harmonai-glass rounded-2xl p-10 text-center space-y-3">
                  <p className="text-sm font-medium text-[#F5F8FF]">
                    No downloads match the current view.
                  </p>
                  <p className="text-xs text-[#9AAFC8] max-w-md mx-auto">
                    Paste any direct HTTP/HTTPS file link above, or open the Link Grabber to analyze multiple URLs at once.
                  </p>
                  <div className="pt-1 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setNav('grabber')}
                      className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs"
                    >
                      Open Link Grabber
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredDownloads.map((item) => (
                    <DownloadCard
                      key={item.id}
                      item={item}
                      onPause={(id) => api.pauseDownload(id).then((r) => setSnapshot(r.snapshot))}
                      onResume={(id) => api.resumeDownload(id).then((r) => setSnapshot(r.snapshot))}
                      onCancel={(id) => api.cancelDownload(id).then((r) => setSnapshot(r.snapshot))}
                      onRestart={(id) => api.restartDownload(id).then((r) => setSnapshot(r.snapshot))}
                      onDelete={(id, deleteFile) =>
                        api.deleteDownload(id, deleteFile).then((r) => setSnapshot(r.snapshot))
                      }
                      onRename={(id, newName) =>
                        api.updateDownload(id, { filename: newName }).then((r) => setSnapshot(r.snapshot))
                      }
                      onViewDetails={(d) => setDetailsItem(d)}
                      onCopyUrl={(url) => {
                        navigator.clipboard.writeText(url).catch(() => {});
                      }}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {nav === 'grabber' && (
            <LinkGrabberView
              categories={snapshot.categories}
              onAnalyze={async (text) => {
                const res = await api.analyzeUrls({ text });
                return res.links;
              }}
              onEnqueueLinks={async (links, startImmediately) => {
                const res = await api.addDownloads({ items: links, startImmediately });
                setSnapshot(res.snapshot);
                setNav(startImmediately ? 'active' : 'queue');
              }}
            />
          )}

          {nav === 'queue' && (
            <QueueView
              downloads={snapshot.downloads}
              queue={snapshot.queue}
              maxSimultaneous={snapshot.settings.download.maxSimultaneousDownloads}
              onStartQueue={() => api.startQueue().then((r) => setSnapshot(r.snapshot))}
              onPauseQueue={() => api.pauseQueue().then((r) => setSnapshot(r.snapshot))}
              onStopQueue={() => api.stopQueue().then((r) => setSnapshot(r.snapshot))}
              onReorderQueue={(ids) => api.reorderQueue(ids).then((r) => setSnapshot(r.snapshot))}
              onChangePriority={(id: string, priority: DownloadPriority) =>
                api.updateDownload(id, { priority }).then((r) => setSnapshot(r.snapshot))
              }
              onResume={(id) => api.resumeDownload(id).then((r) => setSnapshot(r.snapshot))}
              onPause={(id) => api.pauseDownload(id).then((r) => setSnapshot(r.snapshot))}
            />
          )}

          {nav === 'categories' && (
            <CategoriesView
              categories={snapshot.categories}
              downloads={snapshot.downloads}
              onCreateCategory={async (payload) => {
                const res = await api.createCategory(payload);
                setSnapshot(res.snapshot);
              }}
              onDeleteCategory={async (id) => {
                const res = await api.deleteCategory(id);
                setSnapshot(res.snapshot);
              }}
              onSelectCategoryFilter={(catName) => {
                setCategoryFilter(catName);
                setNav('all');
              }}
            />
          )}

          {nav === 'scheduler' && (
            <SchedulerView
              schedules={snapshot.schedules}
              onCreateSchedule={async (rule) => {
                const res = await api.createSchedule(rule);
                setSnapshot(res.snapshot);
              }}
              onToggleSchedule={async (id, enabled) => {
                const res = await api.updateSchedule(id, { enabled });
                setSnapshot(res.snapshot);
              }}
              onDeleteSchedule={async (id) => {
                const res = await api.deleteSchedule(id);
                setSnapshot(res.snapshot);
              }}
            />
          )}

          {nav === 'settings' && (
            <SettingsView
              settings={snapshot.settings}
              categories={snapshot.categories}
              onSaveSettings={async (partial: Partial<AppSettings>) => {
                const res = await api.updateSettings(partial);
                setSnapshot(res.snapshot);
              }}
              onClearHistory={async () => {
                const res = await api.clearHistory();
                setSnapshot(res.snapshot);
                return res.removed;
              }}
            />
          )}
        </main>
      </div>

      {/* Floating Download Monitor Overlay */}
      {widgetOpen && (
        <FloatingMonitor
          snapshot={snapshot}
          onPause={(id) => api.pauseDownload(id).then((r) => setSnapshot(r.snapshot))}
          onResume={(id) => api.resumeDownload(id).then((r) => setSnapshot(r.snapshot))}
          onPauseAll={() => api.pauseAll().then((r) => setSnapshot(r.snapshot))}
          onResumeAll={() => api.resumeAll().then((r) => setSnapshot(r.snapshot))}
          onOpenMain={() => setNav('dashboard')}
          onClose={toggleFloatingWidget}
          onUpdateWidgetSettings={handleUpdateWidgetSettings}
        />
      )}

      <DownloadDetailsModal item={detailsItem} onClose={() => setDetailsItem(null)} />
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
