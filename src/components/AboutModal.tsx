import { ShieldCheck, X } from 'lucide-react';
import { HarmonLogo } from './HarmonLogo';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
    >
      <div className="harmonai-glass-elevated rounded-2xl w-full max-w-lg p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="about-modal-title" className="font-display text-lg font-semibold text-[#F5F8FF]">
            About HarmonAI Download Manager
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5"
            aria-label="Close about dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4">
          <HarmonLogo variant="full" />
        </div>

        <div className="mt-5 space-y-3 text-sm text-[#9AAFC8]">
          <p className="text-[#F5F8FF] font-medium">
            Download Smarter. Take Control.
          </p>
          <p>
            A local-first desktop download manager engineered for high-throughput segmented HTTP/HTTPS transfers, intelligent Link Grabbing, persistent SQLite queue scheduling, and a synchronized floating monitor.
          </p>
          <div className="pt-2 border-t border-white/10 flex items-start gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-[#00D5FF] shrink-0 mt-0.5" />
            <span>
              Local-first privacy: zero cloud accounts, zero download history transmission, strict URL & path confinement, and SHA-256 completion verification.
            </span>
          </div>
          <div className="pt-2 flex items-center justify-between text-xs text-[#9AAFC8]">
            <span>Version 1.1.0 · HarmonAI Switzerland</span>
            <a
              href="https://www.harmonai.ch"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#00D5FF] hover:underline"
            >
              harmonai.ch
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
