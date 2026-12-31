import React from 'react';
import { useMeeting } from '../context/MeetingContext';
import { Settings as SettingsIcon, Search, AlertCircle, X } from 'lucide-react';

interface HeaderProps {
  onOpenSettings?: () => void;
  onOpenSearch?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenSettings, onOpenSearch }) => {
  const { 
    view, 
    setView, 
    leaveRoom,
    user, 
    room, 
    firebaseUser, 
    signInWithGoogleAuth, 
    signOutFirebaseAuth,
    isSigningIn,
    authError,
    clearAuthError,
    atmosphere,
  } = useMeeting();

  const isDark = atmosphere === 'obsidian';

  const handleBrandClick = () => {
    if (view === 'meeting') return;
    if (view === 'pre-join' || view === 'waiting-room') {
      leaveRoom(false);
    } else {
      setView('home');
    }
  };

  return (
    <header className={`w-full border-b-[1.5px] bg-[#F6F3EC]/85 backdrop-blur-md px-4 sm:px-8 py-3.5 z-40 transition-colors ${
      isDark ? 'border-[#2B4647] bg-[#111515]/85' : 'border-[#10383A]/15'
    }`}>
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        {/* Left: Brand Mark */}
        <div
          onClick={handleBrandClick}
          className={`flex items-center space-x-3 select-none group shrink-0 ${view !== 'meeting' ? 'cursor-pointer' : ''}`}
        >
          <img
            src="/room-logo-120.png"
            alt="ROOM"
            referrerPolicy="no-referrer"
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border-[1.5px] flex-shrink-0 transition-transform group-hover:scale-[1.03] ${
              isDark ? 'border-[#3D6B6D] shadow-[0_2px_0_#071213]' : 'border-[#10383A] shadow-[0_2px_0_#10383A]'
            }`}
          />
          <span className={`text-[10px] font-mono tracking-[0.16em] uppercase hidden sm:inline-block transition-colors ${
            isDark ? 'text-[#89A2A3]' : 'text-[#4C686A]'
          }`}>
            by Armen GlobalWorks
          </span>
        </div>

        {/* Center/Right: Unified Search & Profile & Settings */}
        <div className="flex items-center space-x-2 sm:space-x-2.5 shrink-0">
          {/* Quick Search Button */}
          {onOpenSearch && view !== 'meeting' && (
            <button
              onClick={onOpenSearch}
              className={`flex items-center space-x-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                isDark
                  ? 'bg-[#181E1E] border-[#3D6B6D] text-[#A8BABA] hover:border-[#6CC0C3] hover:text-[#EAE6DC]'
                  : 'bg-[#FCFBF7] border-[#10383A] text-[#10383A]/85 hover:bg-[#E6F2F2] shadow-[0_2px_0_#10383A]'
              }`}
              title="Search across Chat, Keep, and Meeting archives"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Search everything</span>
              <kbd className={`hidden lg:inline text-[10px] px-1.5 py-0.5 rounded-full border font-mono ${
                isDark ? 'bg-[#121717] border-[#2E4F51] text-[#8FA8A9]' : 'bg-[#F6F3EC] border-[#10383A]/25 text-[#3A5759]'
              }`}>
                ⌘K
              </kbd>
            </button>
          )}

          {/* Settings Trigger */}
          <button
            onClick={() => (onOpenSettings ? onOpenSettings() : setView('settings'))}
            className={`p-2 rounded-full border transition-colors shrink-0 cursor-pointer ${
              isDark
                ? 'border-transparent text-[#9FB2B2] hover:text-[#EAE6DC] hover:bg-[#1B2424] hover:border-[#3D6B6D]'
                : 'border-transparent text-[#3A5759] hover:text-[#10383A] hover:bg-[#FCFBF7] hover:border-[#10383A]'
            }`}
            title="Settings"
            aria-label="Settings"
          >
            <SettingsIcon className="w-4 h-4" strokeWidth={1.75} />
          </button>

          {/* User Profile */}
          <div className={`flex items-center space-x-2.5 pl-2 border-l transition-colors shrink-0 ${
            isDark ? 'border-[#2E4F51]' : 'border-[#10383A]/15'
          }`}>
            {firebaseUser ? (
              <div className="flex items-center space-x-2">
                <img
                  src={user.avatar || firebaseUser.photoURL || undefined}
                  alt={user.name}
                  className={`w-7 h-7 rounded-full object-cover border shrink-0 ${
                    isDark ? 'border-[#4BA3A6]' : 'border-[#10383A]'
                  }`}
                />
                <span className={`hidden lg:inline text-xs font-semibold whitespace-nowrap truncate max-w-[140px] ${
                  isDark ? 'text-[#EAE6DC]' : 'text-[#10383A]'
                }`}>
                  {user.name}
                </span>
                <button
                  onClick={signOutFirebaseAuth}
                  className={`text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isDark ? 'text-[#89A2A3] hover:text-[#EAE6DC]' : 'text-[#4C686A] hover:text-[#10383A]'
                  }`}
                  title="Sign out"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={signInWithGoogleAuth}
                className="neo-btn-primary text-xs px-4 py-1.5 disabled:opacity-60"
              >
                {isSigningIn ? 'Signing in…' : 'Sign in'}
              </button>
            )}
          </div>
        </div>
      </div>

      {authError && (
        <div
          role="alert"
          className={`max-w-7xl mx-auto mt-2.5 px-3.5 py-2.5 rounded-2xl border-[1.5px] flex items-start justify-between gap-3 text-xs ${
            isDark
              ? 'bg-red-950/40 border-red-500/40 text-red-200'
              : 'bg-red-50 border-red-700 text-red-900 shadow-[0_2px_0_#7f1d1d]'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{authError}</span>
          </div>
          <button
            type="button"
            onClick={clearAuthError}
            aria-label="Dismiss sign-in error"
            className="p-0.5 rounded-full hover:bg-red-500/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </header>
  );
};
