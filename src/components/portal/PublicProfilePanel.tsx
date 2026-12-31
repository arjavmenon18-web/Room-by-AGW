import React, { useEffect, useState } from 'react';
import { EyeOff, Globe, CheckCircle2, AlertCircle } from 'lucide-react';
import { portalApi } from '../../services/portalApi';
import type { PublicProfile } from '../../types/portal';

interface PublicProfilePanelProps {
  isDark: boolean;
}

export const PublicProfilePanel: React.FC<PublicProfilePanelProps> = ({ isDark }) => {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cardClass = isDark
    ? 'bg-[#1a1816] border-[#2d2923] text-[#f5f1ea]'
    : 'bg-[#fdfcf9] border-[#e2dcd0] text-[#1a1917]';
  const inputClass = isDark
    ? 'bg-[#141312] border-[#312d26] text-[#f5f1ea] placeholder:text-[#7a7366]'
    : 'bg-white border-[#d9d2c4] text-[#1a1917] placeholder:text-[#968e82]';

  useEffect(() => {
    let active = true;
    portalApi
      .getMyPublicProfile()
      .then((res) => {
        if (active) setProfile(res.profile);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Could not load profile settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await portalApi.updateMyPublicProfile(profile);
      setProfile(res.profile);
      setNotice('Profile privacy preferences saved.');
    } catch (err: any) {
      setError(err?.message || 'Could not save profile settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-xs font-mono text-[#8a8479] py-8 text-center">Loading profile settings…</div>;
  }

  if (!profile) {
    return (
      <div className={`p-6 rounded-2xl border text-xs text-[#8a8479] ${cardClass}`}>
        {error || 'Profile settings are unavailable.'}
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className={`p-6 rounded-2xl border space-y-5 max-w-2xl ${cardClass}`}>
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-[#148b94]">
          {profile.visibility === 'public' ? <Globe className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          <span className="text-[11px] font-mono uppercase tracking-[0.16em]">
            Optional Profile · {profile.visibility === 'public' ? 'Opted in' : 'Unlisted by default'}
          </span>
        </div>
        <h2 className="font-serif text-2xl font-normal">Public Profile Controls</h2>
        <p className="text-xs text-[#8a8479] leading-relaxed">
          Your profile is unlisted by default. Even if enabled, your email address, workspace memberships, activity, messages, notes, and files are never shown publicly.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#148b94]/30 bg-[#148b94]/10 text-[#148b94] text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-xs">
          <span className="text-[#8a8479]">Visibility</span>
          <select
            value={profile.visibility}
            onChange={(e) =>
              setProfile({ ...profile, visibility: e.target.value === 'public' ? 'public' : 'unlisted' })
            }
            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
          >
            <option value="unlisted">Unlisted (default — private)</option>
            <option value="public">Public (show only checked fields)</option>
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-[#8a8479]">Profile link handle</span>
          <input
            value={profile.slug}
            onChange={(e) => setProfile({ ...profile, slug: e.target.value })}
            className={`w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none ${inputClass}`}
          />
        </label>
      </div>

      <div className="space-y-3 border-t pt-4 border-[#8a8479]/20">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8a8479]">
          Field-level opt-in
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={profile.showDisplayName}
              onChange={(e) => setProfile({ ...profile, showDisplayName: e.target.checked })}
            />
            <span>Show display name</span>
          </label>
          <input
            placeholder="Display name"
            value={profile.displayName}
            onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={profile.showRole}
              onChange={(e) => setProfile({ ...profile, showRole: e.target.checked })}
            />
            <span>Show role title</span>
          </label>
          <input
            placeholder="e.g. Founder or Creative Director"
            value={profile.roleTitle}
            onChange={(e) => setProfile({ ...profile, roleTitle: e.target.value })}
            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={profile.showWebsite}
              onChange={(e) => setProfile({ ...profile, showWebsite: e.target.checked })}
            />
            <span>Show website (https:// only)</span>
          </label>
          <input
            placeholder="https://yourbrand.com"
            value={profile.website}
            onChange={(e) => setProfile({ ...profile, website: e.target.value })}
            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={profile.showBio}
              onChange={(e) => setProfile({ ...profile, showBio: e.target.checked })}
            />
            <span>Show short bio</span>
          </label>
          <textarea
            rows={2}
            placeholder="Short bio (optional)"
            value={profile.bio}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-5 py-2.5 rounded-xl bg-[#148b94] text-white text-xs font-medium hover:bg-[#10777f] transition-colors disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save privacy settings'}
      </button>
    </form>
  );
};
