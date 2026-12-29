import React, { useState, useEffect } from 'react';
import { useMeeting } from '../context/MeetingContext';
import { AgwEmblem } from './AgwEmblem';
import { Plus, ArrowRight, ArrowUpRight, Copy, Check, BadgeCheck } from 'lucide-react';
import heroSpaceImg from '../assets/images/room_hero_space_1798551100852.jpg';
import featurePortalImg from '../assets/images/room_feature_portal_1798551101649.jpg';
import featureCollaborationImg from '../assets/images/room_feature_collaboration_1798551102419.jpg';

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
      'Create and send clean, brand-ready invoices directly from your registered company workspace without switching tools.',
  },
  {
    index: '02',
    title: 'Client feedback & reviews',
    description:
      'Structured feedback workflows synced directly between verified clients and Armen GlobalWorks so revisions stay organized.',
  },
  {
    index: '03',
    title: 'Expanded brand utilities',
    description:
      'Additional everyday management tools shaped directly by the founders and clients using ROOM.',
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
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [portalImgFailed, setPortalImgFailed] = useState(false);
  const [collabImgFailed, setCollabImgFailed] = useState(false);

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
    target: 'portal' | 'chat' | 'keep' | 'rooms' | 'privacy' | 'terms',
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

  const hairline = isDark ? 'border-[#27231e]' : 'border-[#e3ddd0]';
  const mutedText = isDark ? 'text-[#a39b8e]' : 'text-[#625c52]';
  const subtleText = isDark ? 'text-[#847c6f]' : 'text-[#787166]';
  const headingText = isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]';
  const surfaceBg = isDark ? 'bg-[#1a1816]' : 'bg-[#fdfcf9]';
  const surfaceAltBg = isDark ? 'bg-[#161513]' : 'bg-[#f4f0e7]';

  return (
    <div
      className={`min-h-[calc(100vh-65px)] room-surface-depth flex flex-col justify-between transition-colors duration-200 ${
        isDark
          ? 'text-[#eae5dc] selection:bg-[#148b94]/30 selection:text-[#f5f1ea]'
          : 'text-[#1a1917] selection:bg-[#148b94]/20 selection:text-[#1a1917]'
      }`}
    >
      <main className="w-full max-w-6xl mx-auto px-5 sm:px-8 lg:px-10">
        {/* Hero: Honest Brand Management & Two-Way Communication Proposition */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch pt-10 sm:pt-14 lg:pt-16 pb-16 sm:pb-24">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-10">
            <div className="space-y-6">
              <div className="flex items-center gap-2.5">
                <AgwEmblem className="h-5 w-auto opacity-85" />
                <span className={`text-xs tracking-[0.14em] uppercase ${subtleText}`}>
                  Armen GlobalWorks
                </span>
              </div>

              <div className="space-y-4">
                <h1
                  className={`font-serif font-normal tracking-[-0.03em] leading-[1.02] [text-wrap:balance] ${headingText}`}
                  style={{ fontSize: 'clamp(2.75rem, 5vw, 4.35rem)' }}
                >
                  A calmer way to run your brand and stay close to us.
                </h1>

                <p className={`text-[15px] sm:text-base leading-[1.68] max-w-[52ch] ${mutedText}`}>
                  ROOM is built for founders, teams, and Armen GlobalWorks clients. Register your company for free to bring management tools, selective client invites, and direct two-way communication into one place.
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigateTo('portal', '/portal')}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#148b94] hover:bg-[#117981] text-white text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#148b94] focus-visible:ring-offset-2"
                >
                  <span>
                    {firebaseUser ? 'Open your workspace' : 'Register your company — Free'}
                  </span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className={`inline-flex items-center gap-1.5 px-2 py-3 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 underline underline-offset-4 decoration-transparent hover:decoration-current ${headingText}`}
                >
                  <span>Explore features</span>
                </button>
              </div>

              <div
                className={`pt-5 border-t ${hairline} flex flex-wrap items-center gap-x-5 gap-y-2 text-xs ${subtleText}`}
              >
                <button
                  type="button"
                  onClick={() => scrollToSection('who-its-for')}
                  className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
                >
                  Free for any company
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => scrollToSection('roadmap')}
                  className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
                >
                  Tools in progress
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleOpenJoin}
                  className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
                >
                  Join with a room code
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div
              className={`relative w-full min-h-[300px] sm:min-h-[380px] lg:min-h-full lg:h-full rounded-2xl overflow-hidden border ${hairline} ${
                isDark
                  ? 'bg-gradient-to-br from-[#23201b] to-[#141312]'
                  : 'bg-gradient-to-br from-[#ebe5d8] to-[#dcd4c4]'
              }`}
            >
              {!heroImgFailed ? (
                <img
                  src={heroSpaceImg}
                  alt="Quiet sunlit studio room with a solid oak table and warm plaster walls"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex flex-col justify-end p-8 gap-2">
                  <AgwEmblem className="h-8 w-auto self-start" />
                  <span className={`font-serif text-4xl ${headingText}`}>ROOM</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Two Paths: Open Free Registration + Verified AGW Client Badge */}
        <section
          id="who-its-for"
          className={`py-16 sm:py-24 border-t ${hairline} scroll-mt-6`}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12 sm:mb-14">
            <div className="space-y-3 max-w-xl">
              <p className={`text-xs tracking-[0.12em] uppercase ${subtleText}`}>
                How ROOM fits
              </p>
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

          <div className={`grid grid-cols-1 md:grid-cols-2 border-t ${hairline}`}>
            {/* Path 1: Independent Founders / Companies */}
            <div className={`py-8 md:py-10 md:pr-10 space-y-5 flex flex-col justify-between`}>
              <div className="space-y-4">
                <p className={`font-mono text-xs tabular-nums ${subtleText}`}>
                  01 · Free company registration
                </p>
                <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                  For founders managing a brand
                </h3>
                <p className={`text-[15px] leading-relaxed max-w-[48ch] ${mutedText}`}>
                  Even if you are not currently working with Armen GlobalWorks, you can register your company for free. Bring your team and a selective group of your own clients into one private space with shareable invite links, organized notes, and upcoming management tools.
                </p>
              </div>
              <div className={`pt-4 border-t ${hairline} text-xs ${subtleText}`}>
                Free to register · Invite only the people you choose
              </div>
            </div>

            {/* Path 2: Verified Armen GlobalWorks Clients */}
            <div
              className={`py-8 md:py-10 md:pl-10 border-t md:border-t-0 md:border-l ${hairline} space-y-5 flex flex-col justify-between`}
            >
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs text-[#148b94] font-medium">
                  <BadgeCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>Verified Armen GlobalWorks Client</span>
                </div>
                <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                  For companies working with us
                </h3>
                <p className={`text-[15px] leading-relaxed max-w-[48ch] ${mutedText}`}>
                  Partnered clients receive a verified badge on their company workspace and stay synced directly with our main workflow — unlocking two-way communication, shared project updates, and direct feedback channels as new client tools go live.
                </p>
              </div>
              <div className={`pt-4 border-t ${hairline} flex items-center justify-between text-xs ${subtleText}`}>
                <span>Direct line to our team · Verified partner status</span>
                <AgwEmblem className="h-4 w-auto opacity-80" />
              </div>
            </div>
          </div>
        </section>

        {/* Scroll-to-Discover Features: What Is Live Now */}
        <section
          id="features"
          className={`py-16 sm:py-24 border-t ${hairline} scroll-mt-6`}
        >
          <div className="space-y-3 max-w-2xl mb-12 sm:mb-14">
            <p className={`text-xs tracking-[0.12em] uppercase ${subtleText}`}>
              Available now
            </p>
            <h2
              className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
              style={{ fontSize: 'clamp(2rem, 3.6vw, 2.85rem)' }}
            >
              Built for brand management, not just meetings.
            </h2>
            <p className={`text-[15px] leading-relaxed max-w-[58ch] ${mutedText}`}>
              Registering once unlocks every live feature inside ROOM. Video calls are simply one option inside a broader workspace.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Marquee 1: Client Portal & Two-Way Communication */}
            <article
              onClick={() => navigateTo('portal', '/portal')}
              className={`md:col-span-2 group cursor-pointer rounded-2xl border overflow-hidden flex flex-col justify-between transition-colors duration-150 ${surfaceBg} ${hairline} ${
                isDark ? 'hover:border-[#3d382f]' : 'hover:border-[#c9c0b0]'
              }`}
            >
              <div
                className={`relative aspect-[16/9] w-full overflow-hidden ${
                  isDark ? 'bg-[#22201c]' : 'bg-[#ebe4d7]'
                }`}
              >
                {!portalImgFailed ? (
                  <img
                    src={featurePortalImg}
                    alt="Minimalist travertine desk with a dark charcoal laptop and linen notebook"
                    referrerPolicy="no-referrer"
                    onError={() => setPortalImgFailed(true)}
                    className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-8">
                    <span className={`font-serif text-3xl ${mutedText}`}>Brand Portal</span>
                  </div>
                )}
              </div>

              <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                <div className="space-y-2 max-w-[52ch]">
                  <p className={`text-xs ${subtleText}`}>
                    01 · Company Portal &amp; Inbox
                  </p>
                  <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                    Two-way communication in one thread
                  </h3>
                  <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                    Every registered company gets its own isolated portal with direct messaging, unread tracking, request handling, and approvals synced cleanly with our team.
                  </p>
                </div>

                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#148b94] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                  <span>Open Portal</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
            </article>

            {/* Focused 2: Selective Private Invites */}
            <article
              onClick={() => navigateTo('portal', '/portal')}
              className={`md:col-span-1 group cursor-pointer rounded-2xl border p-6 sm:p-8 flex flex-col justify-between gap-10 transition-colors duration-150 ${surfaceAltBg} ${hairline} ${
                isDark ? 'hover:border-[#3d382f]' : 'hover:border-[#c9c0b0]'
              }`}
            >
              <div className="space-y-6">
                <p className={`text-xs ${subtleText}`}>
                  02 · Access Control
                </p>

                <div
                  aria-hidden="true"
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    isDark ? 'bg-[#1a1816] border-[#2d2923]' : 'bg-[#fdfcf9] border-[#e2dcd0]'
                  }`}
                >
                  <div className={`border-b pb-2 text-xs font-medium ${hairline} ${headingText}`}>
                    Private invite links
                  </div>
                  <div className={`flex items-center justify-between text-xs ${mutedText}`}>
                    <span>Single-use link</span>
                    <span className="font-mono text-[11px] text-[#148b94]">Selective</span>
                  </div>
                  <div className={`flex items-center justify-between text-xs ${mutedText}`}>
                    <span>Verified partner badge</span>
                    <BadgeCheck className="w-3.5 h-3.5 text-[#148b94]" strokeWidth={1.75} />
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

              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#148b94] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                <span>Manage access</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </article>

            {/* Focused 3: Keep & Brand Memory */}
            <article
              onClick={() => navigateTo('keep', '/keep')}
              className={`md:col-span-1 group cursor-pointer rounded-2xl border p-6 sm:p-8 flex flex-col justify-between gap-10 transition-colors duration-150 ${surfaceAltBg} ${hairline} ${
                isDark ? 'hover:border-[#3d382f]' : 'hover:border-[#c9c0b0]'
              }`}
            >
              <div className="space-y-6">
                <p className={`text-xs ${subtleText}`}>
                  03 · Keep &amp; Notes
                </p>

                <div
                  aria-hidden="true"
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    isDark ? 'bg-[#1a1816] border-[#2d2923]' : 'bg-[#fdfcf9] border-[#e2dcd0]'
                  }`}
                >
                  <div className={`border-b pb-2 text-xs font-medium ${hairline} ${headingText}`}>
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

              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#148b94] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                <span>Open Keep</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </article>

            {/* Marquee 4: Team Chat & Spaces */}
            <article
              onClick={() => navigateTo('chat', '/chat')}
              className={`md:col-span-2 group cursor-pointer rounded-2xl border overflow-hidden flex flex-col justify-between transition-colors duration-150 ${surfaceBg} ${hairline} ${
                isDark ? 'hover:border-[#3d382f]' : 'hover:border-[#c9c0b0]'
              }`}
            >
              <div
                className={`relative aspect-[16/9] w-full overflow-hidden ${
                  isDark ? 'bg-[#22201c]' : 'bg-[#ebe4d7]'
                }`}
              >
                {!collabImgFailed ? (
                  <img
                    src={featureCollaborationImg}
                    alt="Two business partners talking across a sunlit stone table in a minimalist studio"
                    referrerPolicy="no-referrer"
                    onError={() => setCollabImgFailed(true)}
                    className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-8">
                    <span className={`font-serif text-3xl ${mutedText}`}>Chat &amp; Spaces</span>
                  </div>
                )}
              </div>

              <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                <div className="space-y-2 max-w-[52ch]">
                  <p className={`text-xs ${subtleText}`}>
                    04 · Chat &amp; Search
                  </p>
                  <h3 className={`font-serif text-2xl sm:text-3xl font-normal tracking-tight ${headingText}`}>
                    Spaces for everyday brand work
                  </h3>
                  <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                    Group discussions by project or client without losing track of earlier messages. Press ⌘K anywhere in ROOM to search across chats, notes, and rooms instantly.
                  </p>
                </div>

                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#148b94] whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform duration-150">
                  <span>Open Chat</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
            </article>
          </div>

          {/* Secondary Strip: Video Rooms as One Supporting Feature */}
          <div
            className={`mt-10 pt-8 border-t ${hairline} flex flex-col lg:flex-row lg:items-center justify-between gap-6`}
          >
            <div className="space-y-1.5 max-w-xl">
              <p className={`text-xs ${subtleText}`}>
                05 · Also included — Live video rooms
              </p>
              <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                When a conversation is easier face to face, spin up a private video room with waiting room controls — or jump into one straight from your portal thread.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleOpenCreate}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${surfaceBg} ${hairline} ${headingText} ${
                  isDark ? 'hover:bg-[#22201c]' : 'hover:bg-[#f4f0e7]'
                }`}
              >
                <Plus className="w-3.5 h-3.5 text-[#148b94]" strokeWidth={2} />
                <span>Create a room</span>
              </button>
              <button
                type="button"
                onClick={handleOpenJoin}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${surfaceAltBg} ${hairline} ${headingText} ${
                  isDark ? 'hover:bg-[#22201c]' : 'hover:bg-[#eae3d5]'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Join a room</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('rooms', '/rooms')}
                className="inline-flex items-center gap-1 px-2 py-2 text-xs font-medium text-[#148b94] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                <span>View Rooms</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Recent Rooms — only displayed when real saved history exists */}
          {recentRoomsList.length > 0 && (
            <div className="mt-8 space-y-3">
              <p className={`text-xs ${subtleText}`}>Your recent rooms</p>
              <div
                className={`divide-y rounded-2xl border overflow-hidden ${surfaceBg} ${
                  isDark ? 'divide-[#24211c] border-[#292620]' : 'divide-[#ebe4d7] border-[#ded7ca]'
                }`}
              >
                {recentRoomsList.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => joinRoomById(r.id)}
                    className={`p-4 sm:px-5 flex items-center justify-between transition-colors cursor-pointer group ${
                      isDark ? 'hover:bg-[#201d19]' : 'hover:bg-[#f3efe6]/80'
                    }`}
                  >
                    <div className="space-y-0.5 truncate pr-4">
                      <div className={`text-sm font-medium group-hover:text-[#148b94] transition-colors truncate ${headingText}`}>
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
                        className={`p-2 rounded-lg transition-colors ${
                          isDark
                            ? 'hover:bg-[#27231e] text-[#847c6f] hover:text-[#f5f1ea]'
                            : 'hover:bg-[#eae3d5] text-[#787166] hover:text-[#1a1917]'
                        }`}
                        title="Copy invite link"
                        aria-label="Copy invite link"
                      >
                        {copiedId === r.id ? (
                          <Check className="w-4 h-4 text-[#148b94]" strokeWidth={2} />
                        ) : (
                          <Copy className="w-4 h-4" strokeWidth={1.5} />
                        )}
                      </button>
                      <span className="text-xs text-[#148b94] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                        <span>Enter</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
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
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="space-y-3 max-w-xl">
              <p className={`text-xs tracking-[0.12em] uppercase ${subtleText}`}>
                Coming next
              </p>
              <h2
                className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
                style={{ fontSize: 'clamp(2rem, 3.6vw, 2.85rem)' }}
              >
                Tools we are building next.
              </h2>
            </div>
            <p className={`text-sm leading-relaxed max-w-[40ch] ${mutedText}`}>
              ROOM is actively growing. These features are planned — not yet live — so you know clearly where the platform is heading.
            </p>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-3 border-t ${hairline}`}>
            {ROADMAP_ITEMS.map((item, i) => (
              <div
                key={item.index}
                className={`py-8 md:py-10 space-y-3 ${
                  i > 0 ? `md:border-l md:pl-8 ${hairline}` : 'md:pr-8'
                } ${i === 1 ? 'md:pr-8' : ''} ${
                  i > 0 ? `border-t md:border-t-0 ${hairline}` : ''
                }`}
              >
                <div className={`flex items-center justify-between text-xs ${subtleText}`}>
                  <span className="font-mono tabular-nums">{item.index}.</span>
                  <span>Planned</span>
                </div>
                <h3 className={`text-lg font-semibold tracking-tight ${headingText}`}>
                  {item.title}
                </h3>
                <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Closing Registration CTA */}
        <section className={`py-16 sm:py-24 border-t ${hairline}`}>
          <div
            className={`rounded-2xl border p-8 sm:p-12 lg:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8 ${surfaceAltBg} ${hairline}`}
          >
            <div className="space-y-3 max-w-xl">
              <div className="flex items-center gap-2.5">
                <AgwEmblem className="h-5 w-auto opacity-85" />
                <span className={`text-xs ${subtleText}`}>Free to register</span>
              </div>
              <h2
                className={`font-serif font-normal tracking-[-0.025em] leading-[1.08] [text-wrap:balance] ${headingText}`}
                style={{ fontSize: 'clamp(1.9rem, 3.4vw, 2.75rem)' }}
              >
                Bring your company into ROOM today.
              </h2>
              <p className={`text-[15px] leading-relaxed ${mutedText}`}>
                Sign in with Google to set up your brand space for free — and if you are an active Armen GlobalWorks client, we will connect your verified badge.
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('portal', '/portal')}
              className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#148b94] hover:bg-[#117981] text-white text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#148b94] focus-visible:ring-offset-2 self-start lg:self-auto"
            >
              <span>
                {firebaseUser ? 'Open your workspace' : 'Register your company — Free'}
              </span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer with AGW Emblem */}
      <footer
        className={`w-full max-w-6xl mx-auto px-5 sm:px-8 lg:px-10 py-8 text-xs border-t flex flex-col sm:flex-row items-center justify-between gap-4 select-none ${hairline} ${subtleText}`}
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
            className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
          >
            How it fits
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('features')}
            className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('roadmap')}
            className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
          >
            Roadmap
          </button>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('privacy', '/privacy');
            }}
            className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
          >
            Privacy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('terms', '/terms');
            }}
            className="hover:text-[#148b94] transition-colors whitespace-nowrap shrink-0"
          >
            Terms
          </a>
        </nav>

        <AgwEmblem className="h-6 w-auto opacity-80" />
      </footer>
    </div>
  );
};
