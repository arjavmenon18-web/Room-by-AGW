import React from 'react';
import { Home, Building2, Mail, MessageSquare, Bookmark, Video } from 'lucide-react';
import { useMeeting } from '../context/MeetingContext';
import type { AppView } from '../types';

const DOCK_ITEMS: Array<{
  id: AppView;
  label: string;
  path: string;
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: 'home', label: 'Home', path: '/', title: 'Home', icon: Home },
  { id: 'portal', label: 'Portal', path: '/portal', title: 'Brand Portal', icon: Building2 },
  {
    id: 'mail',
    label: 'Mail',
    path: '/mail',
    title: 'Custom-domain email hosting — Planned sample preview',
    icon: Mail,
  },
  { id: 'chat', label: 'Chat', path: '/chat', title: 'Chat', icon: MessageSquare },
  { id: 'keep', label: 'Keep', path: '/keep', title: 'Keep', icon: Bookmark },
  { id: 'rooms', label: 'Rooms', path: '/rooms', title: 'Video Rooms', icon: Video },
];

export const FloatingBottomDock: React.FC = () => {
  const { view, setView, atmosphere } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const handleNavigate = (id: AppView, path: string) => {
    try {
      window.history.pushState(null, '', path);
    } catch {
      // Ignore history API restrictions
    }
    setView(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <nav
      aria-label="Primary quick navigation"
      className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)]"
    >
      <div className="neo-dock flex items-center gap-0.5 sm:gap-1 p-1.5">
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id, item.path)}
              title={item.title}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A7A7E] ${
                isActive
                  ? isDark
                    ? 'bg-[#1E8286] text-white border border-[#71C2C5]'
                    : 'bg-[#1A7A7E] text-white border border-[#10383A] shadow-[0_2px_0_#10383A]'
                  : isDark
                  ? 'text-[#B8C4C4] hover:text-white hover:bg-[#243233] border border-transparent'
                  : 'text-[#10383A]/80 hover:text-[#10383A] hover:bg-[#E6F2F2] border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={isActive ? 2 : 1.75} />
              <span className="hidden sm:inline">{item.label}</span>
              <span className="sr-only sm:hidden">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
