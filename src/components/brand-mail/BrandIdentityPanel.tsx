import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Monitor,
  Smartphone,
  Upload,
  Code2,
  Eye,
  CheckCircle2,
  Save,
} from 'lucide-react';
import type { BrandIdentity } from '../../types/brandMail';
import {
  buildSignaturePreviewDocument,
  generateEmailSignatureHtml,
  getBrandAddress,
  normalizeHexColor,
  sanitizeHandle,
} from '../../utils/brandSignature';

interface BrandIdentityPanelProps {
  identity: BrandIdentity;
  isDark: boolean;
  onSave: (next: Partial<BrandIdentity>) => Promise<void>;
  saving: boolean;
}

const PRESET_COLORS = ['#148b94', '#1a1917', '#2c4a52', '#5b4b43', '#3b4f7a', '#3c6348'];

export const BrandIdentityPanel: React.FC<BrandIdentityPanelProps> = ({
  identity,
  isDark,
  onSave,
  saving,
}) => {
  const [handle, setHandle] = useState(identity.handle);
  const [brandName, setBrandName] = useState(identity.brandName);
  const [tagline, setTagline] = useState(identity.tagline);
  const [primaryColor, setPrimaryColor] = useState(identity.primaryColor);
  const [website, setWebsite] = useState(identity.website);
  const [logoUrl, setLogoUrl] = useState(identity.logoUrl);
  const [senderName, setSenderName] = useState(identity.senderName);
  const [senderRole, setSenderRole] = useState(identity.senderRole);
  const [videoRoomUrl, setVideoRoomUrl] = useState(identity.videoRoomUrl);
  const [aliases, setAliases] = useState(identity.aliases);

  const [previewAlias, setPreviewAlias] = useState<'primary' | 'hello' | 'billing' | 'support'>('primary');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [showRawHtml, setShowRawHtml] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const normalizedHandle = sanitizeHandle(handle) || 'brand';
  const liveIdentity: BrandIdentity = useMemo(
    () => ({
      ...identity,
      handle: normalizedHandle,
      brandName,
      tagline,
      primaryColor: normalizeHexColor(primaryColor, '#148b94'),
      website,
      logoUrl,
      senderName,
      senderRole,
      videoRoomUrl,
      aliases,
    }),
    [
      identity,
      normalizedHandle,
      brandName,
      tagline,
      primaryColor,
      website,
      logoUrl,
      senderName,
      senderRole,
      videoRoomUrl,
      aliases,
    ]
  );

  const signatureHtml = useMemo(
    () => generateEmailSignatureHtml(liveIdentity, previewAlias),
    [liveIdentity, previewAlias]
  );

  const previewDoc = useMemo(
    () => buildSignaturePreviewDocument(liveIdentity, previewAlias, previewDevice, isDark),
    [liveIdentity, previewAlias, previewDevice, isDark]
  );

  const primaryAddress = getBrandAddress(liveIdentity, 'primary');

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload a PNG, JPG, GIF, or WebP image.');
      return;
    }
    if (file.size > 250 * 1024) {
      setUploadError('Logo file must be under 250 KB for reliable email rendering.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopySignature = async () => {
    try {
      await navigator.clipboard.writeText(signatureHtml);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 2000);
    } catch {
      setCopiedHtml(false);
    }
  };

  const handleCopyAddress = async (addr: string) => {
    try {
      await navigator.clipboard.writeText(addr);
      setCopiedAddress(addr);
      setTimeout(() => setCopiedAddress(null), 1800);
    } catch {
      setCopiedAddress(null);
    }
  };

  const handleToggleAlias = (key: 'hello' | 'billing' | 'support') => {
    setAliases((prev) => prev.map((a) => (a.key === key ? { ...a, enabled: !a.enabled } : a)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      handle: normalizedHandle,
      brandName,
      tagline,
      primaryColor: normalizeHexColor(primaryColor, '#148b94'),
      website,
      logoUrl,
      senderName,
      senderRole,
      videoRoomUrl,
      aliases,
    });
  };

  const hairline = isDark ? 'border-[#292620]' : 'border-[#e3ddd0]';
  const surface = isDark ? 'bg-[#1a1816]' : 'bg-[#fdfcf9]';
  const surfaceMuted = isDark ? 'bg-[#141312]' : 'bg-[#f4f0e7]';
  const heading = isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]';
  const muted = isDark ? 'text-[#9e9688]' : 'text-[#666056]';
  const subtle = isDark ? 'text-[#7f776a]' : 'text-[#847c6f]';
  const inputCls = isDark
    ? 'bg-[#141312] border-[#312d26] text-[#f5f1ea] placeholder:text-[#6f685c] focus:border-[#148b94]'
    : 'bg-white border-[#d9d2c4] text-[#1a1917] placeholder:text-[#9c9488] focus:border-[#148b94]';

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Column: Handle Claim + Brand Kit Setup */}
      <div className="xl:col-span-6 space-y-6">
        {/* Section 1: Instant Brand Handle & Address Setup */}
        <section className={`rounded-2xl border p-6 space-y-5 ${surface} ${hairline}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className={`font-serif text-2xl font-normal tracking-tight ${heading}`}>
                Brand email handle
              </h2>
              <p className={`text-xs leading-relaxed ${muted}`}>
                Claim your address under <span className="font-mono">{identity.domain}</span> with department aliases routed to this inbox.
              </p>
            </div>
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 ${
                isDark
                  ? 'bg-[#148b94]/15 text-[#5fd1d9]'
                  : 'bg-[#148b94]/10 text-[#0f7279]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Active · Connected</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className={`text-xs font-medium ${heading}`}>Primary brand handle</label>
            <div className="flex items-stretch">
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="acme"
                className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-l-xl border text-sm font-mono outline-none transition-colors ${inputCls}`}
              />
              <span
                className={`px-3.5 py-2.5 rounded-r-xl border border-l-0 text-xs font-mono flex items-center whitespace-nowrap shrink-0 ${surfaceMuted} ${hairline} ${muted}`}
              >
                @{identity.domain}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className={`font-mono truncate ${subtle}`}>
                Claimed: <strong className={heading}>{primaryAddress}</strong>
              </span>
              <button
                type="button"
                onClick={() => handleCopyAddress(primaryAddress)}
                className="inline-flex items-center gap-1 text-[#148b94] hover:underline whitespace-nowrap shrink-0"
              >
                {copiedAddress === primaryAddress ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Department Aliases */}
          <div className={`pt-4 border-t space-y-2.5 ${hairline}`}>
            <div className="flex items-center justify-between">
              <span className={`text-xs font-medium ${heading}`}>Department aliases</span>
              <span className={`text-[11px] ${subtle}`}>Routed to shared inbox</span>
            </div>
            <div className={`divide-y rounded-xl border overflow-hidden ${hairline} ${isDark ? 'divide-[#26231e]' : 'divide-[#ece6da]'}`}>
              {aliases.map((alias) => {
                const fullAddr = getBrandAddress(liveIdentity, alias.key);
                return (
                  <div
                    key={alias.key}
                    className={`px-3.5 py-3 flex items-center justify-between gap-3 ${surfaceMuted}`}
                  >
                    <div className="min-w-0">
                      <div className={`text-xs font-mono truncate ${heading}`}>
                        {fullAddr}
                      </div>
                      <div className={`text-[11px] truncate ${subtle}`}>{alias.label}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyAddress(fullAddr)}
                        className={`p-1.5 rounded-lg transition-colors ${muted} hover:text-[#148b94]`}
                        title={`Copy ${fullAddr}`}
                        aria-label={`Copy ${fullAddr}`}
                      >
                        {copiedAddress === fullAddr ? (
                          <Check className="w-3.5 h-3.5 text-[#148b94]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={alias.enabled}
                        onClick={() => handleToggleAlias(alias.key)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          alias.enabled
                            ? 'bg-[#148b94]/15 text-[#148b94]'
                            : isDark
                            ? 'bg-[#23201b] text-[#7a7366]'
                            : 'bg-[#e6e0d4] text-[#787166]'
                        }`}
                      >
                        {alias.enabled ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 2: Brand Kit Details */}
        <section className={`rounded-2xl border p-6 space-y-5 ${surface} ${hairline}`}>
          <div className="space-y-1">
            <h2 className={`font-serif text-2xl font-normal tracking-tight ${heading}`}>
              Brand kit &amp; sender identity
            </h2>
            <p className={`text-xs ${muted}`}>
              Updates automatically refresh your HTML email signature and outgoing composer preview.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Brand name</label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                required
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputCls}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Primary hex color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={normalizeHexColor(primaryColor, '#148b94')}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className={`w-10 h-10 rounded-lg border cursor-pointer bg-transparent shrink-0 ${hairline}`}
                  aria-label="Pick brand color"
                />
                <input
                  type="text"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-sm font-mono outline-none ${inputCls}`}
                />
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                {PRESET_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setPrimaryColor(hex)}
                    className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 ${
                      normalizeHexColor(primaryColor) === hex
                        ? 'ring-2 ring-offset-1 ring-[#148b94] border-white'
                        : 'border-black/10'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select color ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Tagline</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Independent brand & design direction"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputCls}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Sender name</label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                required
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputCls}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Sender role</label>
              <input
                type="text"
                value={senderRole}
                onChange={(e) => setSenderRole(e.target.value)}
                placeholder="Founder"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputCls}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Website</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://yourbrand.com"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputCls}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Instant video room link</label>
              <input
                type="text"
                value={videoRoomUrl}
                onChange={(e) => setVideoRoomUrl(e.target.value)}
                placeholder="https://room.armenworks.com/join/..."
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono outline-none ${inputCls}`}
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className={`text-xs font-medium ${heading}`}>Logo URL or upload</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={logoUrl.startsWith('data:') ? '' : logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder={logoUrl.startsWith('data:') ? 'Uploaded image active' : 'https://... or /room-logo-120.png'}
                  className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputCls}`}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${surfaceMuted} ${hairline} ${heading} hover:border-[#148b94]`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload logo</span>
                </button>
              </div>
              {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
            </div>
          </div>

          <div className={`pt-4 border-t flex items-center justify-between gap-4 ${hairline}`}>
            <span className={`text-xs ${subtle}`}>
              Workspace: <strong className={heading}>{identity.connectedWorkspace}</strong>
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#148b94] hover:bg-[#107880] disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save brand identity'}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Right Column: Live Responsive Signature Preview & HTML Export */}
      <div className="xl:col-span-6 xl:sticky xl:top-6 space-y-4">
        <section className={`rounded-2xl border p-6 space-y-5 ${surface} ${hairline}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className={`font-serif text-2xl font-normal tracking-tight ${heading}`}>
                Email signature preview
              </h2>
              <p className={`text-xs ${muted}`}>
                Responsive table-based HTML compatible with Gmail, Outlook, and Apple Mail.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySignature}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#148b94] hover:bg-[#107880] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {copiedHtml ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedHtml ? 'Copied HTML' : 'Copy HTML Signature'}</span>
              </button>
            </div>
          </div>

          {/* Preview Controls: Alias Selector + Desktop / Mobile + Raw HTML */}
          <div className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${hairline}`}>
            <div className={`inline-flex items-center p-1 rounded-lg ${surfaceMuted}`}>
              {(['primary', 'hello', 'billing', 'support'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPreviewAlias(key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    previewAlias === key
                      ? isDark
                        ? 'bg-[#26221c] text-[#f5f1ea]'
                        : 'bg-white text-[#1a1917] shadow-xs'
                      : `${muted} hover:text-[#148b94]`
                  }`}
                >
                  {key === 'primary' ? 'Primary' : `${key}@`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className={`inline-flex items-center p-1 rounded-lg ${surfaceMuted}`}>
                <button
                  type="button"
                  onClick={() => {
                    setShowRawHtml(false);
                    setPreviewDevice('desktop');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    !showRawHtml && previewDevice === 'desktop'
                      ? isDark
                        ? 'bg-[#26221c] text-[#f5f1ea]'
                        : 'bg-white text-[#1a1917] shadow-xs'
                      : muted
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRawHtml(false);
                    setPreviewDevice('mobile');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    !showRawHtml && previewDevice === 'mobile'
                      ? isDark
                        ? 'bg-[#26221c] text-[#f5f1ea]'
                        : 'bg-white text-[#1a1917] shadow-xs'
                      : muted
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowRawHtml((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${hairline} ${
                  showRawHtml ? 'text-[#148b94] border-[#148b94]/50' : muted
                }`}
              >
                {showRawHtml ? <Eye className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
                <span>{showRawHtml ? 'Preview' : 'HTML'}</span>
              </button>
            </div>
          </div>

          {showRawHtml ? (
            <pre
              className={`rounded-xl border p-4 text-[11px] font-mono leading-relaxed overflow-auto max-h-[380px] whitespace-pre-wrap break-all ${hairline} ${surfaceMuted} ${muted}`}
            >
              {signatureHtml}
            </pre>
          ) : (
            <div
              className={`rounded-xl border overflow-hidden mx-auto transition-all duration-200 ${hairline} ${
                previewDevice === 'mobile' ? 'max-w-[375px]' : 'w-full'
              }`}
            >
              <div
                className={`px-4 py-2 border-b text-[11px] font-mono flex items-center justify-between ${hairline} ${surfaceMuted} ${subtle}`}
              >
                <span className="truncate">From: {getBrandAddress(liveIdentity, previewAlias)}</span>
                <span className="whitespace-nowrap shrink-0 ml-2">
                  {previewDevice === 'mobile' ? '375px' : 'Desktop'}
                </span>
              </div>
              <iframe
                title="Email signature live preview"
                sandbox=""
                srcDoc={previewDoc}
                className="w-full h-[270px] border-0 bg-white dark:bg-[#181715]"
              />
            </div>
          )}

          <p className={`text-[11px] leading-relaxed ${subtle}`}>
            Automatically appended to every outgoing message sent from ROOM Brand Mail, with your one-click private video room link included.
          </p>
        </section>
      </div>
    </form>
  );
};
