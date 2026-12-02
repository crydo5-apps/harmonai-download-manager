import { useState } from 'react';

interface HarmonLogoProps {
  variant?: 'full' | 'compact';
  className?: string;
}

const LOGO_SRC = '/assets/aistudio/harmonai-logo_c8d85d88.jpg';

export function HarmonLogo({ variant = 'compact', className = '' }: HarmonLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <div className="w-9 h-9 rounded-lg bg-[#071226] border border-[#00D5FF]/30 flex items-center justify-center font-display font-bold text-[#00D5FF]">
          H
        </div>
        <span className="font-display font-semibold text-[#F5F8FF] tracking-tight whitespace-nowrap">
          HarmonAI
        </span>
      </div>
    );
  }

  if (variant === 'full') {
    return (
      <div className={`overflow-hidden rounded-xl border border-[#00D5FF]/20 bg-[#050C1B] ${className}`}>
        <img
          src={LOGO_SRC}
          alt="HarmonAI Official Logo"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-auto object-contain block"
        />
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-3 min-w-0 ${className}`}>
      <div className="w-12 h-8 rounded-lg overflow-hidden border border-[#00D5FF]/25 bg-[#050C1B] shrink-0 flex items-center justify-center">
        <img
          src={LOGO_SRC}
          alt="HarmonAI Logo"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-center"
        />
      </div>
      <div className="min-w-0">
        <div className="font-display font-bold text-[15px] leading-tight tracking-tight text-[#F5F8FF] whitespace-nowrap">
          Harmon<span className="text-[#00D5FF]">AI</span>
        </div>
        <div className="text-[11px] text-[#9AAFC8] truncate">
          Download Manager
        </div>
      </div>
    </div>
  );
}
