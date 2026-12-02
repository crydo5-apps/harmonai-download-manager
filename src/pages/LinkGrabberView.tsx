import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ClipboardPaste,
  Download,
  ListPlus,
  Loader2,
  Package,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import type { AnalyzedLink, CategoryRule, DownloadPriority } from '../types/download';
import { formatBytes } from '../utils/format';

interface LinkGrabberViewProps {
  categories: CategoryRule[];
  onAnalyze: (text: string) => Promise<AnalyzedLink[]>;
  onEnqueueLinks: (
    links: Array<{ url: string; filename: string; category: string; priority: DownloadPriority }>,
    startImmediately: boolean
  ) => Promise<void>;
}

const PUBLIC_TEST_URLS = [
  'https://www.ietf.org/rfc/rfc9110.txt',
  'https://raw.githubusercontent.com/tauri-apps/tauri/dev/README.md',
  'https://proof.ovh.net/files/1Mb.dat',
].join('\n');

export function LinkGrabberView({
  categories,
  onAnalyze,
  onEnqueueLinks,
}: LinkGrabberViewProps) {
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<AnalyzedLink[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [priority, setPriority] = useState<DownloadPriority>('normal');

  const packages = useMemo(() => {
    const groups = new Map<string, AnalyzedLink[]>();
    for (const link of links) {
      const list = groups.get(link.packageName) || [];
      list.push(link);
      groups.set(link.packageName, list);
    }
    return Array.from(groups.entries());
  }, [links]);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRawText((prev) => (prev ? `${prev}\n${text}` : text));
      }
    } catch {
      setError('Clipboard permission unavailable in this browser context. Paste with Ctrl+V.');
    }
  };

  const handleAnalyze = async () => {
    if (!rawText.trim()) return;
    setAnalyzing(true);
    setError(null);
    try {
      const found = await onAnalyze(rawText);
      setLinks(found);
      const nextSelected = new Set<string>();
      for (const l of found) {
        if (l.reachable && !l.isDuplicate) {
          nextSelected.add(l.id);
        }
      }
      if (nextSelected.size === 0) {
        for (const l of found) {
          if (l.reachable) nextSelected.add(l.id);
        }
      }
      setSelectedIds(nextSelected);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze links.');
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleAll = () => {
    if (selectedIds.size === links.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(links.map((l) => l.id)));
    }
  };

  const toggleOne = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const updateCategory = (id: string, category: string) => {
    setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, category } : l)));
  };

  const removeLink = (id: string) => {
    setLinks((prev) => prev.filter((l) => l.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleCommit = async (startImmediately: boolean) => {
    const chosen = links.filter((l) => selectedIds.has(l.id));
    if (chosen.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await onEnqueueLinks(
        chosen.map((l) => ({
          url: l.finalUrl || l.url,
          filename: l.filename,
          category: l.category,
          priority,
        })),
        startImmediately
      );
      setLinks((prev) => prev.filter((l) => !selectedIds.has(l.id)));
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue selected links.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Extraction input panel */}
      <div className="harmonai-glass rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F8FF]">
              Link Grabber & Batch Analyzer
            </h2>
            <p className="text-xs text-[#9AAFC8] mt-0.5">
              Paste one or more HTTP/HTTPS URLs or arbitrary text containing download links.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRawText(PUBLIC_TEST_URLS)}
              className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#9AAFC8] hover:text-[#F5F8FF] hover:border-[#00D5FF]/40 whitespace-nowrap"
            >
              Insert Public Sample URLs
            </button>
            <button
              type="button"
              onClick={handlePasteClipboard}
              className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#F5F8FF] hover:border-[#00D5FF]/40 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[#00D5FF]" />
              Paste Clipboard
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="https://example.com/archive.zip&#10;https://example.com/installer.exe&#10;Or paste mixed web page text to extract all direct links..."
          className="w-full rounded-xl bg-[#030712]/80 border border-white/10 p-3.5 text-sm font-mono text-[#F5F8FF] placeholder:text-[#9AAFC8]/50 focus:outline-none focus:border-[#00D5FF]/60"
        />

        {error && (
          <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#9AAFC8]">
            Direct HTTP/HTTPS links supported · Redirects & Range capabilities probed automatically
          </div>
          <button
            type="button"
            disabled={analyzing || !rawText.trim()}
            onClick={handleAnalyze}
            className="harmonai-primary-btn px-5 py-2.5 rounded-xl text-sm inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {analyzing ? 'Probing Links...' : 'Analyze Links'}
          </button>
        </div>
      </div>

      {/* Analyzed Packages */}
      {links.length > 0 && (
        <div className="harmonai-glass rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleAll}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#F5F8FF] hover:text-[#00D5FF]"
              >
                {selectedIds.size === links.length ? (
                  <CheckSquare className="w-4 h-4 text-[#00D5FF]" />
                ) : (
                  <Square className="w-4 h-4 text-[#9AAFC8]" />
                )}
                Select All ({selectedIds.size}/{links.length})
              </button>

              <label className="inline-flex items-center gap-2 text-xs text-[#9AAFC8]">
                Priority:
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as DownloadPriority)}
                  className="bg-[#030712] border border-white/10 rounded-lg px-2 py-1 text-xs text-[#F5F8FF]"
                >
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                  <option value="low">Low</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedIds.size === 0 || submitting}
                onClick={() => handleCommit(false)}
                className="px-4 py-2 rounded-xl border border-[#00D5FF]/35 text-xs font-medium text-[#00D5FF] hover:bg-[#00D5FF]/10 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <ListPlus className="w-4 h-4" />
                Add Selected to Queue
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0 || submitting}
                onClick={() => handleCommit(true)}
                className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Start Selected Now
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {packages.map(([pkgName, pkgLinks]) => (
              <div key={pkgName} className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#9AAFC8]">
                  <Package className="w-3.5 h-3.5 text-[#00D5FF]" />
                  <span>{pkgName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{pkgLinks.length} links</span>
                </div>

                <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#030712]/50 overflow-hidden">
                  {pkgLinks.map((link) => (
                    <div
                      key={link.id}
                      className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-3.5 py-2.5 text-sm hover:bg-white/[0.02]"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => toggleOne(link.id)}
                          className="mt-0.5 text-[#00D5FF] shrink-0"
                          aria-label={`Select ${link.filename}`}
                        >
                          {selectedIds.has(link.id) ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4 text-[#9AAFC8]" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[#F5F8FF] truncate">{link.filename}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#9AAFC8]">
                            <span className="font-mono tabular-nums">
                              {link.totalBytes > 0 ? formatBytes(link.totalBytes) : 'Unknown size'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{link.supportsRange ? 'Segmented ready' : 'Single stream'}</span>
                            {link.isDuplicate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300">Duplicate in history</span>
                              </>
                            )}
                            {!link.reachable && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-rose-300">{link.error || 'Unreachable'}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={link.category}
                          onChange={(e) => updateCategory(link.id, e.target.value)}
                          aria-label={`Category for ${link.filename}`}
                          className="bg-[#071226] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-[#F5F8FF]"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => removeLink(link.id)}
                          className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-rose-400 hover:bg-rose-400/10"
                          title="Remove link"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
