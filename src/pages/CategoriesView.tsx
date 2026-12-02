import { useState } from 'react';
import { FolderPlus, Trash2 } from 'lucide-react';
import type { CategoryRule, DownloadItem } from '../types/download';
import { formatBytes } from '../utils/format';

interface CategoriesViewProps {
  categories: CategoryRule[];
  downloads: DownloadItem[];
  onCreateCategory: (payload: { name: string; folderName: string; extensions: string[] }) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onSelectCategoryFilter: (categoryName: string) => void;
}

export function CategoriesView({
  categories,
  downloads,
  onCreateCategory,
  onDeleteCategory,
  onSelectCategoryFilter,
}: CategoriesViewProps) {
  const [name, setName] = useState('');
  const [folderName, setFolderName] = useState('');
  const [extensions, setExtensions] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      await onCreateCategory({
        name: name.trim(),
        folderName: (folderName || name).trim(),
        extensions: extensions
          .split(',')
          .map((s) => s.trim().replace(/^\./, '').toLowerCase())
          .filter(Boolean),
      });
      setName('');
      setFolderName('');
      setExtensions('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create category');
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Custom Category */}
      <form onSubmit={handleSubmit} className="harmonai-glass rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F5F8FF]">
            File Categories & Folder Rules
          </h2>
          <p className="text-xs text-[#9AAFC8] mt-0.5">
            Automatically sort downloaded files into organized subdirectories by file extension or MIME type.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Category name (e.g. Datasets)"
            className="bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-[#F5F8FF] focus:outline-none focus:border-[#00D5FF]"
          />
          <input
            type="text"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Folder name (e.g. Datasets)"
            className="bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-[#F5F8FF] focus:outline-none focus:border-[#00D5FF]"
          />
          <input
            type="text"
            value={extensions}
            onChange={(e) => setExtensions(e.target.value)}
            placeholder="Extensions (e.g. parquet, csv, sqlite)"
            className="bg-[#030712]/80 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-[#F5F8FF] focus:outline-none focus:border-[#00D5FF]"
          />
        </div>

        {error && <p className="text-xs text-rose-300">{error}</p>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!name.trim()}
            className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            Add Custom Category
          </button>
        </div>
      </form>

      {/* Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const items = downloads.filter((d) => d.category === cat.name);
          const totalBytes = items.reduce((s, d) => s + d.downloadedBytes, 0);

          return (
            <div key={cat.id} className="harmonai-glass rounded-xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-[#F5F8FF]">
                      {cat.name}
                    </h3>
                    <p className="text-xs text-[#9AAFC8] mt-0.5 font-mono tabular-nums">
                      Folder: /{cat.folderName} · {items.length} files · {formatBytes(totalBytes)}
                    </p>
                  </div>
                  {!cat.isDefault && (
                    <button
                      type="button"
                      onClick={() => onDeleteCategory(cat.id)}
                      className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-rose-400 hover:bg-rose-400/10"
                      title="Delete custom category"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="mt-3 text-xs text-[#9AAFC8] leading-relaxed">
                  {cat.extensions.length > 0
                    ? cat.extensions.map((ext) => `.${ext}`).join(' · ')
                    : 'Catch-all fallback category for unmatched extensions'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onSelectCategoryFilter(cat.name)}
                className="text-left text-xs font-medium text-[#00D5FF] hover:underline"
              >
                View {cat.name} downloads →
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
