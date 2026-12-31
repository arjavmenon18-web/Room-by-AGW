import React from 'react';
import { FileText, Mail, FileCheck2, LayoutGrid } from 'lucide-react';
import { useMeeting } from '../context/MeetingContext';
import type { AppView } from '../types';

interface HeroPreviewStackProps {
  isDark?: boolean;
}

const MODULE_ADDITIONS: Array<{
  index: string;
  title: string;
  description: string;
  badge: string;
  route?: { view: AppView; path: string };
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  offsetClass: string;
}> = [
  {
    index: '01',
    title: 'Invoice generator',
    description: 'Decimal-safe invoices, configurable tax fields, and immutable PDF snapshots.',
    badge: 'Beta',
    route: { view: 'invoices', path: '/invoices' },
    icon: FileText,
    offsetClass: 'sm:mr-4 neo-float-a',
  },
  {
    index: '02',
    title: 'Custom-domain email hosting',
    description: 'DNS verification & provider adapters ready. Outbound API keys not yet connected.',
    badge: 'Config req.',
    route: { view: 'mail', path: '/mail' },
    icon: Mail,
    offsetClass: 'sm:ml-4 neo-float-b',
  },
  {
    index: '03',
    title: 'Client feedback, review & approval tools',
    description: 'Versioned revisions with SHA-256 hashes, partitioned notes, and consent records.',
    badge: 'Beta',
    route: { view: 'feedback', path: '/feedback' },
    icon: FileCheck2,
    offsetClass: 'sm:mr-3 neo-float-c',
  },
  {
    index: '04',
    title: 'More brand-management utilities',
    description: 'Everyday management tools built around founders and teams.',
    badge: 'Planned',
    icon: LayoutGrid,
    offsetClass: 'sm:ml-2 neo-float-a',
  },
];

export const HeroPreviewStack: React.FC<HeroPreviewStackProps> = ({ isDark = false }) => {
  const { setView } = useMeeting();
  const strongLine = isDark ? 'border-[#3D6B6D]' : 'border-[#10383A]';
  const heading = isDark ? 'text-[#F5F1EA]' : 'text-[#10383A]';
  const muted = isDark ? 'text-[#9FB2B2]' : 'text-[#395557]';
  const subtle = isDark ? 'text-[#7F9697]' : 'text-[#526D6F]';
  const gridBg = isDark
    ? 'bg-[linear-gradient(to_right,rgba(75,163,166,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(75,163,166,0.08)_1px,transparent_1px)]'
    : 'bg-[linear-gradient(to_right,rgba(16,56,58,0.055)_1px,transparent_1px),linear-gradient(to_bottom,rgba(16,56,58,0.055)_1px,transparent_1px)]';

  const handleOpen = (route?: { view: AppView; path: string }) => {
    if (!route) return;
    try {
      window.history.pushState(null, '', route.path);
    } catch {}
    setView(route.view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className={`relative w-full h-full min-h-[400px] rounded-[24px] border-[1.5px] p-5 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden ${strongLine} ${
        isDark ? 'bg-[#141A1A] shadow-[0_4px_0_#071213]' : 'bg-[#EFEBE2] shadow-[0_4px_0_#10383A]'
      }`}
    >
      {/* Architectural hairline drafting grid behind cards */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${gridBg} bg-[size:24px_24px]`}
      />

      {/* Top row: section label */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <span className={`font-mono text-[10px] tracking-[0.14em] uppercase ${subtle}`}>
          Major-update modules
        </span>
        <span className="neo-pill-badge">2 beta · 1 config req. · 1 planned</span>
      </div>

      {/* Stacked floating cards */}
      <div className="relative z-10 flex flex-col gap-3 my-auto">
        {MODULE_ADDITIONS.map((item) => {
          const Icon = item.icon;
          const Tag = item.route ? 'button' : 'div';
          return (
            <Tag
              key={item.index}
              type={item.route ? 'button' : undefined}
              onClick={item.route ? () => handleOpen(item.route) : undefined}
              className={`neo-card w-full text-left p-3.5 sm:p-4 flex items-start justify-between gap-3 ${
                item.route ? 'neo-card-interactive cursor-pointer' : ''
              } ${item.offsetClass}`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl border-[1.25px] flex items-center justify-center shrink-0 mt-0.5 ${strongLine} ${
                    isDark ? 'bg-[#1A3132] text-[#CBEAEA]' : 'bg-[#E6F2F2] text-[#10383A]'
                  }`}
                >
                  <Icon className="w-4 h-4 text-[#1A7A7E]" strokeWidth={1.75} />
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className={`font-mono text-[10px] font-semibold tabular-nums ${subtle}`}>
                      {item.index}.
                    </span>
                    <h3 className={`text-xs sm:text-[13px] font-semibold leading-snug ${heading}`}>
                      {item.title}
                    </h3>
                  </div>
                  <p className={`text-[11px] sm:text-xs leading-relaxed ${muted}`}>
                    {item.description}
                  </p>
                </div>
              </div>

              <span className="neo-pill-badge text-[10px] py-0.5 px-2.5 shrink-0">
                {item.badge}
              </span>
            </Tag>
          );
        })}
      </div>

      {/* Footer note */}
      <div className="relative z-10 flex items-center justify-between text-[10px] font-mono">
        <span className={subtle}>Click any active card to open</span>
        <span className={subtle}>room.armenworks.com</span>
      </div>
    </div>
  );
};
