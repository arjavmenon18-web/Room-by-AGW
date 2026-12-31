import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Send,
  Video,
  RefreshCw,
  Search,
  MessageSquare,
  Plus,
  ArrowRight,
} from 'lucide-react';
import { portalApi } from '../../services/portalApi';
import { useMeeting } from '../../context/MeetingContext';
import { AgwEmblem } from '../AgwEmblem';
import { getAuthHeaders } from '../../utils/authHeaders';
import type {
  InboxThreadSummary,
  PortalMessage,
  PortalUser,
} from '../../types/portal';

interface PortalInboxProps {
  currentUser: PortalUser;
  isStaffView: boolean;
  initialWorkspaceId?: string | null;
  onSelectWorkspace?: (wsId: string) => void;
  onOpenNewCompany?: () => void;
  onError?: (msg: string) => void;
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export const PortalInbox: React.FC<PortalInboxProps> = ({
  currentUser,
  isStaffView,
  initialWorkspaceId,
  onSelectWorkspace,
  onOpenNewCompany,
  onError,
}) => {
  const { atmosphere, joinRoomById } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const [threads, setThreads] = useState<InboxThreadSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialWorkspaceId || null);
  const [messages, setMessages] = useState<PortalMessage[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [startingCall, setStartingCall] = useState(false);
  const [draft, setDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevMsgCountRef = useRef(0);

  const loadThreads = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingThreads(true);
    try {
      const res = await portalApi.getInbox();
      const list: InboxThreadSummary[] = Array.isArray(res.threads) ? (res.threads as InboxThreadSummary[]) : [];
      setThreads(list);
      setSelectedId((prev) => {
        if (prev && list.some((t) => t.workspace.id === prev)) return prev;
        if (initialWorkspaceId && list.some((t) => t.workspace.id === initialWorkspaceId)) {
          return initialWorkspaceId;
        }
        return list[0]?.workspace.id || null;
      });
    } catch (err: any) {
      if (!quiet) onError?.(err?.message || 'Could not load conversations.');
    } finally {
      if (!quiet) setLoadingThreads(false);
    }
  }, [initialWorkspaceId, onError]);

  const loadMessages = useCallback(async (wsId: string, quiet = false) => {
    if (!quiet) setLoadingMessages(true);
    try {
      const res = await portalApi.getMessages(wsId);
      const list: PortalMessage[] = Array.isArray(res.messages) ? (res.messages as PortalMessage[]) : [];
      setMessages(list);
      const hasUnread = list.some(
        (m) => m.senderId !== currentUser.id && !(Array.isArray(m.readBy) && m.readBy.includes(currentUser.id))
      );
      if (hasUnread) {
        await portalApi.markMessagesRead(wsId).catch(() => {});
        setThreads((prev) =>
          prev.map((t) => (t.workspace.id === wsId ? { ...t, unreadCount: 0 } : t))
        );
      }
    } catch (err: any) {
      if (!quiet) onError?.(err?.message || 'Could not load messages.');
    } finally {
      if (!quiet) setLoadingMessages(false);
    }
  }, [currentUser.id, onError]);

  useEffect(() => {
    loadThreads(false);
  }, [loadThreads]);

  useEffect(() => {
    if (selectedId) {
      prevMsgCountRef.current = 0;
      loadMessages(selectedId, false);
      onSelectWorkspace?.(selectedId);
    } else {
      setMessages([]);
    }
  }, [selectedId, loadMessages, onSelectWorkspace]);

  // Smooth scroll to bottom when new messages arrive
  useEffect(() => {
    if (messages.length > prevMsgCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: prevMsgCountRef.current === 0 ? 'auto' : 'smooth' });
    }
    prevMsgCountRef.current = messages.length;
  }, [messages.length]);

  // Modest visibility-aware polling (8s) for near-real-time two-way messaging
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      loadThreads(true);
      if (selectedId) loadMessages(selectedId, true);
    }, 8000);
    return () => clearInterval(timer);
  }, [selectedId, loadThreads, loadMessages]);

  const activeThread = threads.find((t) => t.workspace.id === selectedId) || null;
  const filteredThreads = searchQuery.trim()
    ? threads.filter((t) => {
        const q = searchQuery.toLowerCase();
        return (
          t.brand.name.toLowerCase().includes(q) ||
          t.organizationName.toLowerCase().includes(q) ||
          (t.contactEmail || '').toLowerCase().includes(q)
        );
      })
    : threads;

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedId || !draft.trim() || sending) return;
    setSending(true);
    try {
      const content = draft.trim();
      setDraft('');
      const res = await portalApi.sendMessage(selectedId, { content, kind: 'message' });
      setMessages((prev) => [...prev, res.message]);
      await loadThreads(true);
    } catch (err: any) {
      onError?.(err?.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleStartVideoCall = async () => {
    if (!activeThread || startingCall) return;
    setStartingCall(true);
    try {
      const roomRes = await fetch('/api/rooms', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          name: `${activeThread.brand.name} — ROOM Call`,
          hostId: currentUser.id,
          hostName: currentUser.displayName,
          workspaceId: activeThread.workspace.id,
          brandId: activeThread.brand.id,
        }),
      });
      const data = await roomRes.json();
      if (!roomRes.ok || !data?.room?.id) {
        throw new Error(data?.error || 'Could not create video room.');
      }
      const roomId: string = data.room.id;
      const msgRes = await portalApi.sendMessage(activeThread.workspace.id, {
        content: `Started a live video call with ${activeThread.brand.name}.`,
        kind: 'room_invite',
        roomId,
      });
      setMessages((prev) => [...prev, msgRes.message]);
      await loadThreads(true);
      joinRoomById(roomId);
    } catch (err: any) {
      onError?.(err?.message || 'Could not start video room.');
    } finally {
      setStartingCall(false);
    }
  };

  const cardClass = isDark
    ? 'bg-[#181715] border-[#2a2620] text-[#f5f1ea]'
    : 'bg-[#fdfcf9] border-[#e2dcd0] text-[#1a1917]';
  const subtleText = isDark ? 'text-[#9e9688]' : 'text-[#736c60]';
  const divider = isDark ? 'border-[#27231e]' : 'border-[#e8e2d5]';
  const inputClass = isDark
    ? 'bg-[#141312] border-[#312d26] text-[#f5f1ea] placeholder:text-[#7a7366]'
    : 'bg-white border-[#d9d2c4] text-[#1a1917] placeholder:text-[#968e82]';

  const showSidebar = isStaffView || threads.length > 1;

  if (loadingThreads) {
    return (
      <div className={`rounded-2xl border p-12 text-center text-xs font-mono ${cardClass} ${subtleText}`}>
        Loading conversations…
      </div>
    );
  }

  if (threads.length === 0) {
    return (
      <div className={`rounded-2xl border p-10 sm:p-14 text-center space-y-4 ${cardClass}`}>
        <div className="w-10 h-10 rounded-full border border-[#148b94]/30 bg-[#148b94]/10 text-[#148b94] mx-auto flex items-center justify-center">
          <MessageSquare className="w-4 h-4" />
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h3 className="font-serif text-2xl font-normal">
            {isStaffView ? 'No registered companies yet' : 'No active conversation yet'}
          </h3>
          <p className={`text-xs leading-relaxed ${subtleText}`}>
            {isStaffView
              ? 'When a company registers on ROOM and starts a conversation, their private thread will appear here automatically.'
              : 'Register your company to open a private conversation directly with Armen GlobalWorks.'}
          </p>
        </div>
        {!isStaffView && onOpenNewCompany && (
          <button
            type="button"
            onClick={onOpenNewCompany}
            className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-[#148b94] text-white text-xs font-medium hover:bg-[#10777f] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register your company</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border overflow-hidden grid ${showSidebar ? 'grid-cols-1 md:grid-cols-[300px_1fr]' : 'grid-cols-1'} min-h-[540px] max-h-[72vh] ${cardClass}`}>
      {/* Left: Registered Company Thread List (AGW Team / Multi-company users) */}
      {showSidebar && (
        <aside className={`flex flex-col border-b md:border-b-0 md:border-r min-h-0 ${divider}`}>
          <div className={`p-3.5 border-b space-y-2.5 ${divider}`}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#148b94]">
                {isStaffView ? `Clients (${threads.length})` : `Your Companies (${threads.length})`}
              </span>
              <div className="flex items-center space-x-1">
                {!isStaffView && onOpenNewCompany && (
                  <button
                    type="button"
                    onClick={onOpenNewCompany}
                    className={`p-1.5 rounded-lg transition-colors ${isDark ? 'hover:bg-[#24211c]' : 'hover:bg-[#f1ede3]'}`}
                    title="Register another company"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    loadThreads(true);
                    if (selectedId) loadMessages(selectedId, true);
                  }}
                  className={`p-1.5 rounded-lg transition-colors ${isDark ? 'hover:bg-[#24211c]' : 'hover:bg-[#f1ede3]'}`}
                  title="Refresh"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {threads.length > 2 && (
              <div className="relative">
                <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${subtleText}`} />
                <input
                  placeholder="Search companies…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`}
                />
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#8a8479]/15">
            {filteredThreads.map((t) => {
              const active = t.workspace.id === selectedId;
              return (
                <button
                  key={t.workspace.id}
                  type="button"
                  onClick={() => setSelectedId(t.workspace.id)}
                  className={`w-full text-left p-3.5 transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? isDark
                        ? 'bg-[#23201b]'
                        : 'bg-[#f1ece2]'
                      : isDark
                        ? 'hover:bg-[#1e1c18]'
                        : 'hover:bg-[#f7f3eb]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5 flex-1">
                    <div className="flex items-center space-x-1.5">
                      <span className="text-xs font-medium truncate">{t.brand.name}</span>
                      {t.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#148b94] text-white text-[10px] font-mono leading-none">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                    {isStaffView && t.contactEmail && (
                      <div className={`text-[10px] truncate font-mono ${subtleText}`}>
                        {t.contactEmail}
                      </div>
                    )}
                    <div className={`text-[11px] truncate ${subtleText}`}>
                      {t.lastMessage
                        ? `${t.lastMessage.senderName}: ${t.lastMessage.content}`
                        : 'No messages yet'}
                    </div>
                  </div>
                  <span className={`text-[10px] font-mono flex-shrink-0 ${subtleText}`}>
                    {t.lastMessage ? formatTime(t.lastMessage.createdAt) : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* Right: Live Direct Conversation Pane */}
      <section className="flex flex-col min-h-0">
        {activeThread && (
          <>
            {/* Thread Header */}
            <header className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 ${divider}`}>
              <div className="flex items-center space-x-3 min-w-0">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 text-[#148b94] ${
                  isDark ? 'bg-[#22201c] border-[#332e26]' : 'bg-[#f4f0e7] border-[#ded8cc]'
                }`}>
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">
                    {activeThread.actorType === 'client'
                      ? 'Armen GlobalWorks'
                      : activeThread.brand.name}
                  </div>
                  <div className={`text-[11px] truncate ${subtleText}`}>
                    {activeThread.actorType === 'client'
                      ? `Private channel for ${activeThread.brand.name}`
                      : `${activeThread.organizationName}${activeThread.contactEmail ? ` · ${activeThread.contactEmail}` : ''}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => loadMessages(activeThread.workspace.id, true)}
                  className={`p-2 rounded-xl border transition-colors ${
                    isDark
                      ? 'border-[#2f2b24] hover:bg-[#22201c] text-[#a69e90]'
                      : 'border-[#ded8cc] hover:bg-[#f4f0e7] text-[#6e685d]'
                  }`}
                  title="Refresh messages"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleStartVideoCall}
                  disabled={startingCall}
                  className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-[#148b94] text-white text-xs font-medium hover:bg-[#10777f] transition-colors disabled:opacity-60"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{startingCall ? 'Starting…' : 'Start call'}</span>
                </button>
              </div>
            </header>

            {/* Message History */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              {loadingMessages && (
                <div className={`text-xs font-mono text-center py-8 ${subtleText}`}>
                  Loading messages…
                </div>
              )}

              {!loadingMessages && messages.length === 0 && (
                <div className={`text-center py-12 space-y-1.5 ${subtleText}`}>
                  <div className="font-serif text-xl text-current opacity-80">
                    {activeThread.actorType === 'client'
                      ? 'Say hello to Armen GlobalWorks'
                      : `Start the conversation with ${activeThread.brand.name}`}
                  </div>
                  <p className="text-xs">
                    Messages in this thread are private to your company and assigned team members.
                  </p>
                </div>
              )}

              {messages.map((msg) => {
                const isMine = msg.senderId === currentUser.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div className={`text-[10px] mb-1 px-1 flex items-center space-x-1.5 ${subtleText}`}>
                      <span className="font-medium">{isMine ? 'You' : msg.senderName}</span>
                      <span>·</span>
                      {msg.senderType === 'agw_staff' ? (
                        <AgwEmblem className="h-3.5 w-auto opacity-85" alt="Armen GlobalWorks" />
                      ) : (
                        <span>Client</span>
                      )}
                      <span>·</span>
                      <span className="font-mono">{formatTime(msg.createdAt)}</span>
                    </div>

                    {msg.kind === 'room_invite' && msg.roomId ? (
                      <div
                        className={`max-w-sm rounded-2xl border p-4 space-y-2.5 ${
                          isDark
                            ? 'bg-[#201d18] border-[#38332a]'
                            : 'bg-[#f4f0e7] border-[#d8d0c0]'
                        }`}
                      >
                        <div className="flex items-center space-x-2 text-[#148b94]">
                          <Video className="w-4 h-4" />
                          <span className="text-[11px] font-mono uppercase tracking-wider">
                            Live Video Call
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed">{msg.content}</p>
                        <button
                          type="button"
                          onClick={() => joinRoomById(msg.roomId!)}
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#148b94] text-white text-xs font-medium hover:bg-[#10777f] transition-colors"
                        >
                          <span>Join room</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isMine
                            ? 'bg-[#148b94] text-white rounded-br-md'
                            : isDark
                              ? 'bg-[#23201b] text-[#f5f1ea] border border-[#312d26] rounded-bl-md'
                              : 'bg-[#f4f0e7] text-[#1a1917] border border-[#e2dcd0] rounded-bl-md'
                        }`}
                      >
                        {msg.content}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className={`p-3.5 border-t flex items-end gap-2.5 ${divider}`}>
              <textarea
                rows={1}
                placeholder={
                  activeThread.actorType === 'client'
                    ? 'Write a message to Armen GlobalWorks…'
                    : `Reply to ${activeThread.brand.name}…`
                }
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                className={`flex-1 resize-none px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-[#148b94] transition-colors max-h-32 ${inputClass}`}
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#148b94] text-white text-xs font-medium hover:bg-[#10777f] transition-colors disabled:opacity-40 inline-flex items-center space-x-1.5 flex-shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
};
