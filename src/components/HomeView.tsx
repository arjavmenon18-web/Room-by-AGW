import React, { useState, useEffect } from 'react';
import { useMeeting } from '../context/MeetingContext';
import { AgwEmblem } from './AgwEmblem';
import { HeroPreviewStack } from './HeroPreviewStack';
import { Plus, ArrowRight, ArrowUpRight, Copy, Check, BadgeCheck, Lock, Search, Hash } from 'lucide-react';

interface HomeViewProps {
  onOpenCreate?: () => void;
  onOpenJoin?: () => void;
  onCreateRoom?: () => void;
  onJoinRoom?: () => void;
}

interface SavedRoom {
  id: string;
  title: string;
  timestamp: number;
}

const ROADMAP_ITEMS = [
  {
    index: '01',
    title: 'Invoice generator',
    description:
      'Create and send brand-ready invoices directly from your workspace without switching tools.',
  },
  {
    index: '02',
    title: 'Custom-domain email hosting',
    description:
      'Send and receive external email under your brand domain with shared aliases and consistent HTML signatures.',
  },
  {
    index: '03',
    title: 'Client feedback, review & approval tools',
    description:
      'Structured feedback rounds, deliverable review, and sign-off workflows synced clearly between teams and clients.',
  },
  {
    index: '04',
    title: 'More brand-management utilities',
    description:
      'Additional everyday management tools shaped around the founders and teams building inside ROOM.',
  },
];

export const HomeView: React.FC<HomeViewProps> = ({
  onOpenCreate,
  onOpenJoin,
  onCreateRoom,
  onJoinRoom,
}) => {
  const handleOpenCreate = onOpenCreate || onCreateRoom || (() => {});
  const handleOpenJoin = onOpenJoin || onJoinRoom || (() => {});

  const { joinRoomById, atmosphere, setView, firebaseUser } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const [recentRoomsList, setRecentRoomsList] = useState<SavedRoom[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('room_user_history');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setRecentRoomsList(parsed.slice(0, 5));
        }
      }
    } catch {
      setRecentRoomsList([]);
    }
  }, []);

  const navigateTo = (
    target: 'portal' | 'mail' | 'chat' | 'keep' | 'rooms' | 'privacy' | 'terms',
    path: string
  ) => {
    try {
      window.history.pushState(null, '', path);
    } catch {}
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopy = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}/join/${id}`;
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const hairline = isDark ? 'border-[#2B4647]' : 'border-[#10383A]/15';
  const mutedText = isDark ? 'text-[#A2B4B4]' : 'text-[#395557]';
  const subtleText = isDark ? 'text-[#839B9C]' : 'text-[#4E6B6D]';
  const headingText = isDark ? 'text-[#F5F1EA]' : 'text-[#10383A]';

  return (
    <div
      className={`min-h-[calc(100vh-65px)] room-surface-depth flex flex-col justify-between transition-colors duration-200 ${
        isDark
          ? 'text-[#EAE6DC] selection:bg-[#1A7A7E]/30 selection:text-[#F5F1EA]'
          : 'text-[#10383A] selection:bg-[#1A7A7E]/20 selection:text-[#10383A]'
      }`}
    >
      <main className="w-full max-w-6xl mx-auto px-5 sm:px-8 lg:px-10">
        {/* Hero: Honest Brand Management & Two-Way Communication Proposition */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch pt-10 sm:pt-14 lg:pt-16 pb-16 sm:pb-24">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-10">
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2.5">
                  <AgwEmblem className="h-5 w-auto opacity-90" />
                  <span className={`text-xs font-medium tracking-[0.14em] uppercase ${subtleText}`}>
                    Armen GlobalWorks
                  </span>
                </div>
                <span className="neo-pill-badge">Free to register</span>
              </div>

              <div className="space-y-4">
                <h1
                  className={`font-serif font-normal tracking-[-0.03em] leading-[1.02] [text-wrap:balance] ${headingText}`}
                  style={{ fontSize: 'clamp(2.75rem, 5vw, 4.35rem)' }}
                >
                  A calmer way to run your brand and stay close to us.
                </h1>

                <p className={`text-[15px] sm:text-base leading-[1.68] max-w-[52ch] ${mutedText}`}>
                  ROOM is a general workspace for founders and brands — not just a client portal or video-call app. Register a private workspace for free (up to 10 people) for messaging, notes, and brand tools, with an optional code-gated channel for Armen GlobalWorks clients.
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => navigateTo('portal', '/portal')}
                  className="neo-btn-primary px-6 py-3.5 text-sm"
                >
                  <span>
                    {firebaseUser ? 'Open your workspace' : 'Register your company — Free'}
                  </span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className="neo-btn-secondary px-5 py-3.5 text-sm"
                >
                  <span>Explore features</span>
                </button>
              </div>

              <div
                className={`pt-5 border-t ${hairline} flex flex-wrap items-center gap-2.5 text-xs`}
              >
                <button
                  type="button"
                  onClick={() => scrollToSection('who-its-for')}
                  className="neo-pill-badge cursor-pointer hover:bg-[#d8ecec] transition-colors"
                >
                  Up to 10 people · Live
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('roadmap')}
                  className="neo-pill-badge neo-pill-badge-cream cursor-pointer hover:bg-[#E6F2F2] transition-colors"
                >
                  4 planned additions
                </button>
                <button
                  type="button"
                  onClick={handleOpenJoin}
                  className="neo-pill-badge neo-pill-badge-cream cursor-pointer hover:bg-[#E6F2F2] transition-colors"
                >
                  Join with a room code
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <HeroPreviewStack isDark={isDark} />
          </div>
        </section>

        {/* Two Paths: Open Free Registration + Verified AGW Client Badge */}
        <section
          id="who-its-for"
          className={`py-16 sm:py-24 border-t ${hairline} scroll-mt-6`}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 sm:mb-12">
            <div className="space-y-3 max-w-xl">
              <span className="neo-pill-badge neo-pill-badge-cream uppercase tracking-[0.1em] text-[10px]">
                How ROOM fits
              </span>
              <h2
                className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
                style={{ fontSize: 'clamp(2rem, 3.6vw, 2.85rem)' }}
              >
                Open to every founder. Connected for our clients.
              </h2>
            </div>
            <p className={`text-sm leading-relaxed max-w-[40ch] ${mutedText}`}>
              Armen GlobalWorks is a small team building ROOM carefully — keeping everyday brand management free and accessible while staying closely connected to the companies we work with.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Path 1: Independent Founders / Companies */}
            <div className="neo-card p-7 sm:p-9 space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono text-xs font-semibold tabular-nums ${subtleText}`}>
                    01 · Free company registration
                  </span>
                  <span className="neo-pill-badge">Free to register</span>
                </div>
                <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                  For founders managing a brand
                </h3>
                <p className={`text-[15px] leading-relaxed max-w-[48ch] ${mutedText}`}>
                  Create a private brand workspace for free with up to 10 people. You are never auto-added to Armen GlobalWorks, your workspace data is not shared with us, and you control exactly who joins through single-use invite links.
                </p>
              </div>
              <div className={`pt-4 border-t ${hairline} text-xs font-medium ${subtleText}`}>
                Private by default · Up to 10 members &amp; pending invites
              </div>
            </div>

            {/* Path 2: Verified Armen GlobalWorks Clients */}
            <div className="neo-card p-7 sm:p-9 space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono text-xs font-semibold tabular-nums ${subtleText}`}>
                    02 · Optional client channel
                  </span>
                  <span className="neo-pill-badge">
                    <BadgeCheck className="w-3.5 h-3.5 text-[#1A7A7E] shrink-0" strokeWidth={2} />
                    <span>Verified Client</span>
                  </span>
                </div>
                <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                  For companies working with us
                </h3>
                <p className={`text-[15px] leading-relaxed max-w-[48ch] ${mutedText}`}>
                  Active clients only receive a verified badge and direct Armen GlobalWorks channel after manually redeeming a one-time AGW verification code for their chosen workspace. Meeting room codes never unlock client verification.
                </p>
              </div>
              <div className={`pt-4 border-t ${hairline} flex items-center justify-between text-xs font-medium ${subtleText}`}>
                <span>Code-gated · Separate from normal room links</span>
                <AgwEmblem className="h-4 w-auto opacity-85" />
              </div>
            </div>
          </div>
        </section>

        {/* Scroll-to-Discover Features: What Is Live Now */}
        <section
          id="features"
          className={`py-16 sm:py-24 border-t ${hairline} scroll-mt-6`}
        >
          <div className="space-y-3 max-w-2xl mb-10 sm:mb-12">
            <span className="neo-pill-badge neo-pill-badge-cream uppercase tracking-[0.1em] text-[10px]">
              Current foundation
            </span>
            <h2
              className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
              style={{ fontSize: 'clamp(2rem, 3.6vw, 2.85rem)' }}
            >
              Built for brand management, not just meetings.
            </h2>
            <p className={`text-[15px] leading-relaxed max-w-[60ch] ${mutedText}`}>
              Private brand workspaces (up to 10 people) and the AGW client-code flow are verified on the Portal backend. Chat, Keep, and Video Rooms form the working base and remain labeled Beta while database durability and security rules hardening continue.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Marquee 1: Client Portal & Two-Way Communication */}
            <article
              onClick={() => navigateTo('portal', '/portal')}
              className="md:col-span-2 group neo-card neo-card-interactive p-6 sm:p-8 flex flex-col justify-between gap-8"
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono text-xs tabular-nums ${subtleText}`}>
                    01 · Private Brand Portal &amp; AGW Code Flow
                  </span>
                  <span className="neo-pill-badge">Live</span>
                </div>

                {/* Architectural Workspace Isolation Preview (No Image) */}
                <div
                  aria-hidden="true"
                  className={`neo-card-inset p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 ${
                    isDark ? 'bg-[#121717]' : 'bg-[#F6F3EC]'
                  }`}
                >
                  <div className={`rounded-xl border p-3.5 space-y-2 ${isDark ? 'bg-[#181E1E] border-[#2E4F51]' : 'bg-[#FCFBF7] border-[#10383A]/25'}`}>
                    <div className={`flex items-center justify-between text-xs font-semibold ${headingText}`}>
                      <span>Independent brand</span>
                      <Lock className="w-3.5 h-3.5 text-[#1A7A7E]" strokeWidth={2} />
                    </div>
                    <div className={`text-[11px] font-mono tabular-nums ${subtleText}`}>
                      Up to 10 seats · Private by default
                    </div>
                    <div className={`text-[11px] ${mutedText}`}>
                      Not shared with Armen GlobalWorks
                    </div>
                  </div>

                  <div className={`rounded-xl border p-3.5 space-y-2 ${isDark ? 'bg-[#181E1E] border-[#4BA3A6]/50' : 'bg-[#E6F2F2]/75 border-[#10383A]'}`}>
                    <div className={`flex items-center justify-between text-xs font-semibold ${headingText}`}>
                      <span>AGW client channel</span>
                      <BadgeCheck className="w-3.5 h-3.5 text-[#1A7A7E]" strokeWidth={2} />
                    </div>
                    <div className={`text-[11px] font-mono ${subtleText}`}>
                      One-time verification code
                    </div>
                    <div className={`text-[11px] ${mutedText}`}>
                      Separate from room meeting links
                    </div>
                  </div>
                </div>

                <div className="space-y-2 max-w-[56ch]">
                  <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                    Isolated workspaces with optional AGW verification
                  </h3>
                  <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                    Each registered brand gets its own isolated workspace for up to 10 people. Direct messaging with Armen GlobalWorks unlocks only after redeeming a one-time AGW verification code for that workspace.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A7A7E] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                  <span>Open Portal</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </span>
              </div>
            </article>

            {/* Focused 2: Selective Private Invites */}
            <article
              onClick={() => navigateTo('portal', '/portal')}
              className="md:col-span-1 group neo-card neo-card-interactive p-6 sm:p-8 flex flex-col justify-between gap-8"
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono text-xs tabular-nums ${subtleText}`}>
                    02 · Access Control
                  </span>
                  <span className="neo-pill-badge">Live</span>
                </div>

                <div aria-hidden="true" className="neo-card-inset p-4 space-y-2.5">
                  <div className={`border-b pb-2 text-xs font-semibold ${hairline} ${headingText}`}>
                    Private invite links
                  </div>
                  <div className={`flex items-center justify-between text-xs ${mutedText}`}>
                    <span>Single-use link</span>
                    <span className="font-mono text-[11px] font-medium text-[#1A7A7E]">Selective</span>
                  </div>
                  <div className={`flex items-center justify-between text-xs ${mutedText}`}>
                    <span>Verified partner badge</span>
                    <BadgeCheck className="w-3.5 h-3.5 text-[#1A7A7E]" strokeWidth={2} />
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className={`font-serif text-2xl font-normal tracking-tight ${headingText}`}>
                    Invite only who belongs
                  </h3>
                  <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                    Bring teammates or a selective set of clients into your brand space with single-use invite links and role-based visibility.
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A7A7E] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                <span>Manage access</span>
                <ArrowRight className="w-4 h-4" strokeWidth={2} />
              </span>
            </article>

            {/* Focused 3: Keep & Brand Memory */}
            <article
              onClick={() => navigateTo('keep', '/keep')}
              className="md:col-span-1 group neo-card neo-card-interactive p-6 sm:p-8 flex flex-col justify-between gap-8"
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono text-xs tabular-nums ${subtleText}`}>
                    03 · Keep &amp; Notes
                  </span>
                  <span className="neo-pill-badge neo-pill-badge-cream">Beta</span>
                </div>

                <div aria-hidden="true" className="neo-card-inset p-4 space-y-2.5">
                  <div className={`border-b pb-2 text-xs font-semibold ${hairline} ${headingText}`}>
                    Saved brand decisions
                  </div>
                  <div className={`text-xs ${mutedText}`}>Briefs and action items</div>
                  <div className={`text-xs ${mutedText}`}>Shared notes with your team</div>
                </div>

                <div className="space-y-2">
                  <h3 className={`font-serif text-2xl font-normal tracking-tight ${headingText}`}>
                    Keep your context together
                  </h3>
                  <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                    Save notes, action items, and key decisions so your brand history stays easy to revisit instead of buried across chat apps.
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A7A7E] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                <span>Open Keep</span>
                <ArrowRight className="w-4 h-4" strokeWidth={2} />
              </span>
            </article>

            {/* Marquee 4: Team Chat & Spaces */}
            <article
              onClick={() => navigateTo('chat', '/chat')}
              className="md:col-span-2 group neo-card neo-card-interactive p-6 sm:p-8 flex flex-col justify-between gap-8"
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono text-xs tabular-nums ${subtleText}`}>
                    04 · Chat &amp; Search
                  </span>
                  <span className="neo-pill-badge neo-pill-badge-cream">Beta</span>
                </div>

                {/* Architectural Channels & Unified Search Preview (No Image) */}
                <div aria-hidden="true" className="neo-card-inset p-4 sm:p-5 space-y-3">
                  <div
                    className={`rounded-full border px-3.5 py-2 flex items-center justify-between gap-2 text-xs ${
                      isDark ? 'bg-[#181E1E] border-[#2E4F51] text-[#8FA8A9]' : 'bg-[#FCFBF7] border-[#10383A]/30 text-[#4E6B6D]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Search className="w-3.5 h-3.5 text-[#1A7A7E]" strokeWidth={2} />
                      <span>Search chats, Keep notes, and rooms…</span>
                    </span>
                    <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full border ${isDark ? 'border-[#2E4F51]' : 'border-[#10383A]/20'}`}>
                      ⌘K
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    {[
                      { name: 'direct-threads', meta: 'Private' },
                      { name: 'project-spaces', meta: 'Organized' },
                      { name: 'brand-groups', meta: 'Team' },
                    ].map((space) => (
                      <div
                        key={space.name}
                        className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                          isDark ? 'bg-[#181E1E] border-[#2E4F51]' : 'bg-[#FCFBF7] border-[#10383A]/25'
                        }`}
                      >
                        <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] truncate ${headingText}`}>
                          <Hash className="w-3 h-3 text-[#1A7A7E] shrink-0" strokeWidth={2} />
                          <span className="truncate">{space.name}</span>
                        </span>
                        <span className={`text-[10px] shrink-0 ${subtleText}`}>{space.meta}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 max-w-[56ch]">
                  <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                    Spaces for everyday brand work
                  </h3>
                  <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                    Group discussions by project or client without losing track of earlier messages. Press ⌘K anywhere in ROOM to search across chats, notes, and rooms instantly.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A7A7E] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                  <span>Open Chat</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </span>
              </div>
            </article>
          </div>

          {/* Secondary Card 05: Brand Mail & Identity (Planned Sample Preview) */}
          <div className="mt-6 neo-card p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`font-mono text-xs tabular-nums ${subtleText}`}>
                  05 · Custom-domain email hosting (Brand Mail)
                </span>
                <span className="neo-pill-badge">Planned · Sample Preview</span>
              </div>
              <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                Custom-domain email hosting is planned and not yet live. You can open the sample preview to explore brand addresses, team aliases, and responsive HTML signatures.
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('mail', '/mail')}
              className="neo-btn-secondary px-5 py-2.5 text-xs self-start lg:self-auto"
            >
              <span>Open preview</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#1A7A7E]" strokeWidth={2} />
            </button>
          </div>

          {/* Secondary Card 06: Video Rooms as One Supporting Feature */}
          <div className="mt-5 neo-card p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`font-mono text-xs tabular-nums ${subtleText}`}>
                  06 · Live video rooms
                </span>
                <span className="neo-pill-badge neo-pill-badge-cream">Beta</span>
              </div>
              <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                When a conversation is easier face to face, spin up a private video room with waiting room controls — or jump into one straight from your portal thread.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleOpenCreate}
                className="neo-btn-primary px-4 py-2.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.25} />
                <span>Create a room</span>
              </button>
              <button
                type="button"
                onClick={handleOpenJoin}
                className="neo-btn-secondary px-4 py-2.5 text-xs"
              >
                <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Join a room</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('rooms', '/rooms')}
                className="inline-flex items-center gap-1 px-2 py-2 text-xs font-semibold text-[#1A7A7E] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>View Rooms</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>

          {/* Recent Rooms — only displayed when real saved history exists */}
          {recentRoomsList.length > 0 && (
            <div className="mt-8 space-y-3">
              <p className={`text-xs font-medium ${subtleText}`}>Your recent rooms</p>
              <div className={`neo-card divide-y overflow-hidden ${isDark ? 'divide-[#2B4647]' : 'divide-[#10383A]/12'}`}>
                {recentRoomsList.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => joinRoomById(r.id)}
                    className={`p-4 sm:px-6 flex items-center justify-between transition-colors cursor-pointer group ${
                      isDark ? 'hover:bg-[#1E2727]' : 'hover:bg-[#E6F2F2]/55'
                    }`}
                  >
                    <div className="space-y-0.5 truncate pr-4">
                      <div className={`text-sm font-semibold group-hover:text-[#1A7A7E] transition-colors truncate ${headingText}`}>
                        {r.title || 'Room'}
                      </div>
                      <div className={`text-xs font-mono tabular-nums ${subtleText}`}>
                        {r.id}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleCopy(r.id, e)}
                        className={`p-2 rounded-full transition-colors ${
                          isDark
                            ? 'hover:bg-[#243233] text-[#8FA8A9] hover:text-[#EAE6DC]'
                            : 'hover:bg-[#E6F2F2] text-[#4E6B6D] hover:text-[#10383A]'
                        }`}
                        title="Copy invite link"
                        aria-label="Copy invite link"
                      >
                        {copiedId === r.id ? (
                          <Check className="w-4 h-4 text-[#1A7A7E]" strokeWidth={2.25} />
                        ) : (
                          <Copy className="w-4 h-4" strokeWidth={1.75} />
                        )}
                      </button>
                      <span className="text-xs text-[#1A7A7E] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                        <span>Enter</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Transparent Roadmap: Honestly Planned Tools */}
        <section
          id="roadmap"
          className={`py-16 sm:py-24 border-t ${hairline} scroll-mt-6`}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 sm:mb-12">
            <div className="space-y-3 max-w-xl">
              <span className="neo-pill-badge uppercase tracking-[0.1em] text-[10px]">
                Planned additions
              </span>
              <h2
                className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
                style={{ fontSize: 'clamp(2rem, 3.6vw, 2.85rem)' }}
              >
                Planned tools after the foundation.
              </h2>
            </div>
            <p className={`text-sm leading-relaxed max-w-[42ch] ${mutedText}`}>
              These four additions stay labeled Planned until each one is verified on the running backend and passes tests.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {ROADMAP_ITEMS.map((item) => (
              <div
                key={item.index}
                className="neo-card p-6 sm:p-8 space-y-3.5 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-xs font-semibold tabular-nums ${subtleText}`}>
                      {item.index}.
                    </span>
                    <span className="neo-pill-badge">Planned</span>
                  </div>
                  <h3 className={`text-lg font-semibold tracking-tight ${headingText}`}>
                    {item.title}
                  </h3>
                  <p className={`text-[15px] leading-relaxed max-w-[48ch] ${mutedText}`}>
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Closing Registration CTA */}
        <section className={`py-16 sm:py-24 border-t ${hairline}`}>
          <div className="neo-card p-8 sm:p-12 lg:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="space-y-4 max-w-xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <AgwEmblem className="h-5 w-auto opacity-90" />
                <span className="neo-pill-badge">Free to register</span>
              </div>
              <h2
                className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
                style={{ fontSize: 'clamp(1.9rem, 3.4vw, 2.75rem)' }}
              >
                Bring your company into ROOM today.
              </h2>
              <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                Sign in with Google (name, email, and profile picture only) to create a private workspace for up to 10 people. If you are an active Armen GlobalWorks client, redeem your one-time AGW verification code inside your workspace to unlock the verified badge and direct channel.
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('portal', '/portal')}
              className="neo-btn-primary px-7 py-3.5 text-sm self-start lg:self-auto"
            >
              <span>
                {firebaseUser ? 'Open your workspace' : 'Register your company — Free'}
              </span>
              <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer with AGW Emblem & bottom clearance for floating dock */}
      <footer
        className={`w-full max-w-6xl mx-auto px-5 sm:px-8 lg:px-10 pt-8 pb-10 text-xs border-t flex flex-col sm:flex-row items-center justify-between gap-4 select-none ${hairline} ${subtleText}`}
      >
        <div className="flex items-center gap-4">
          <span className={`font-serif text-base tracking-tight ${headingText}`}>
            ROOM
          </span>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <button
            type="button"
            onClick={() => scrollToSection('who-its-for')}
            className="hover:text-[#1A7A7E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            How it fits
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('features')}
            className="hover:text-[#1A7A7E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('roadmap')}
            className="hover:text-[#1A7A7E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Roadmap
          </button>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('privacy', '/privacy');
            }}
            className="hover:text-[#1A7A7E] transition-colors whitespace-nowrap shrink-0"
          >
            Privacy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('terms', '/terms');
            }}
            className="hover:text-[#1A7A7E] transition-colors whitespace-nowrap shrink-0"
          >
            Terms
          </a>
        </nav>

        <AgwEmblem className="h-6 w-auto opacity-85" />
      </footer>
    </div>
  );
};
