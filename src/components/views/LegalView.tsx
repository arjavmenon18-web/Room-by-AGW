import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useMeeting } from '../../context/MeetingContext';
import { AgwEmblem } from '../AgwEmblem';

interface LegalViewProps {
  page: 'privacy' | 'terms';
}

const LAST_UPDATED = 'December 30, 2026';

export const LegalView: React.FC<LegalViewProps> = ({ page }) => {
  const { setView, atmosphere } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const navigate = (target: 'home' | 'privacy' | 'terms') => {
    const path = target === 'home' ? '/' : `/${target}`;
    try {
      window.history.pushState(null, '', path);
    } catch {
      // Ignore history API restrictions
    }
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const title =
      page === 'privacy'
        ? 'Privacy Policy — ROOM by Armen GlobalWorks'
        : 'Terms of Service — ROOM by Armen GlobalWorks';
    document.title = title;
    return () => {
      document.title = 'ROOM by Armen GlobalWorks';
    };
  }, [page]);

  const cardClass = isDark
    ? 'neo-card text-[#EAE6DC]'
    : 'neo-card text-[#10383A]';
  const mutedClass = isDark ? 'text-[#9FB2B2]' : 'text-[#3E5A5C]';
  const dividerClass = isDark ? 'border-[#2B4647]' : 'border-[#10383A]/15';

  return (
    <div className="min-h-[calc(100vh-4rem)] room-surface-depth flex flex-col">
      <main className="max-w-3xl w-full mx-auto px-6 py-10 sm:py-14 flex-1 space-y-8">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('home')}
            className={`inline-flex items-center space-x-2 text-xs font-medium transition-colors hover:text-[#148b94] cursor-pointer ${mutedClass}`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to ROOM</span>
          </button>

          <nav className="flex items-center space-x-4 text-xs">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigate('privacy');
              }}
              className={`transition-colors hover:text-[#148b94] ${
                page === 'privacy' ? 'text-[#148b94] font-medium' : mutedClass
              }`}
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigate('terms');
              }}
              className={`transition-colors hover:text-[#148b94] ${
                page === 'terms' ? 'text-[#148b94] font-medium' : mutedClass
              }`}
            >
              Terms of Service
            </a>
          </nav>
        </div>

        <header className={`space-y-3 pb-6 border-b ${dividerClass}`}>
          <p className={`text-[10px] font-mono uppercase tracking-[0.22em] ${mutedClass}`}>
            Armen GlobalWorks
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight leading-tight">
            {page === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
          </h1>
          <p className={`text-xs font-mono ${mutedClass}`}>
            Last updated: {LAST_UPDATED}
          </p>
        </header>

        {page === 'privacy' ? (
          <article className={`rounded-2xl border p-6 sm:p-8 space-y-7 text-[15px] leading-relaxed ${cardClass}`}>
            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">1. Overview</h2>
              <p className={mutedClass}>
                ROOM is a communication, video conferencing, and client workspace platform operated by
                Armen GlobalWorks (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) and
                available at{' '}
                <a
                  href="https://room.armenworks.com"
                  className="text-[#148b94] hover:underline"
                >
                  room.armenworks.com
                </a>
                . This Privacy Policy explains what information we collect, how we use it, and the
                choices available to you when using ROOM.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">2. Information We Collect</h2>
              <ul className={`list-disc pl-5 space-y-2 ${mutedClass}`}>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Account &amp; Google Sign-In Information:
                  </strong>{' '}
                  Standard Google Sign-In via Firebase Authentication requests only your basic
                  profile: name, email address, email verification status, profile image URL, and
                  unique user identifier.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Optional Google Meet Space Access:
                  </strong>{' '}
                  Google Meet space permission (
                  <code className="text-xs font-mono">meetings.space.created</code>) is never
                  requested during default sign-in. It is requested only on demand if you explicitly
                  choose to create a Google Meet space from ROOM.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Rooms, Messages &amp; Workspace Content:
                  </strong>{' '}
                  Content you voluntarily submit in ROOM, including room titles, chat messages,
                  meeting notes, Keep items, project metadata, deliverable references, and approval
                  records.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Optional Public Profiles:
                  </strong>{' '}
                  Public profiles are disabled (&ldquo;unlisted&rdquo;) by default. Only fields you
                  explicitly opt in to share (such as display name, role, bio, or selected links)
                  are visible on a public profile URL. Your email address, workspace memberships,
                  messages, notes, files, and activity are never shown publicly.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Live Audio &amp; Video:
                  </strong>{' '}
                  Real-time audio, video, and screen-sharing streams inside ROOM sessions are routed
                  using WebRTC. Signaling metadata (such as room codes, session identifiers, and
                  media toggle states) is processed to establish and maintain live connections.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Security &amp; Audit Metadata:
                  </strong>{' '}
                  Administrative actions, access checks, invitation events, and AGW verification
                  code events are logged with actor identifiers, timestamps, and outcomes. Message
                  bodies, raw invitation tokens, and raw verification codes are excluded from audit
                  logs.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">3. How We Use Information</h2>
              <ul className={`list-disc pl-5 space-y-2 ${mutedClass}`}>
                <li>Authenticate users and enforce role-based access across private brand workspaces.</li>
                <li>Create, join, and synchronize rooms, chat, Keep items, and optional client channels.</li>
                <li>Manage selective invitations, optional AGW code verification, and approvals.</li>
                <li>Generate meeting summaries or search assistance when triggered by a user.</li>
                <li>Prevent unauthorized access, abuse, and service disruptions.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">
                4. Google API Services &amp; Limited Use
              </h2>
              <p className={mutedClass}>
                ROOM&rsquo;s use and transfer of information received from Google APIs will adhere to
                the{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#148b94] hover:underline"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements. We do not sell Google user data, use it
                for targeted advertising, or share it with third parties except as necessary to
                provide and secure the ROOM service requested by you.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">
                5. Workspace Separation, Verification &amp; Current Limitations
              </h2>
              <p className={mutedClass}>
                Portal API workspaces are isolated server-side by explicit membership and role
                permissions, with encrypted transport (HTTPS/WSS), Firebase ID token verification,
                and SHA-256 hashing for invitation tokens and AGW client verification codes. Creating
                a general brand workspace does not add you to Armen GlobalWorks or share workspace
                data with AGW staff; a verified AGW client channel opens only after manually
                redeeming an AGW-issued verification code for that workspace.
              </p>
              <p className={mutedClass}>
                <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                  Transparency note on active hardening:
                </strong>{' '}
                Room creation, AI helper endpoints, Feedback &amp; Approvals, and Invoices require
                verified authentication and workspace-scoped authorization. Client Firestore rules
                have been tightened to require signed-in ownership or membership and passed static
                security linting, though live emulator testing, composite indexes, and production
                rule deployment remain pending. Workspace, Brand Mail, Feedback, and Invoice data
                are currently stored in single-instance server files rather than a replicated
                managed database. Testimonial consent records are standalone, strictly opt-in, and
                can be withdrawn at any time. Avoid uploading regulated, highly sensitive, or
                irreplaceable production records until full production deployment and legal review
                are completed.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">6. Data Retention, Export &amp; Deletion</h2>
              <p className={mutedClass}>
                Workspace owners can export workspace records as JSON or request immediate workspace
                disabling and deletion directly inside the Portal. Redacted security audit metadata
                is retained where needed for abuse prevention and recordkeeping. We retain account
                and workspace records while active or as required by applicable law, and you may
                revoke ROOM&rsquo;s access to your Google account at any time via your{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#148b94] hover:underline"
                >
                  Google Account permissions
                </a>{' '}
                page. Formal retention schedules and cross-border compliance terms remain subject
                to review by a qualified UAE legal and tax adviser before general public launch.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">7. Changes &amp; Contact</h2>
              <p className={mutedClass}>
                We may update this Privacy Policy as ROOM evolves. Updates will be reflected by the
                &ldquo;Last updated&rdquo; date above. For privacy inquiries or data requests,
                please reach Armen GlobalWorks via{' '}
                <a
                  href="https://armenworks.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#148b94] hover:underline"
                >
                  armenworks.com
                </a>{' '}
                or through your assigned ROOM workspace administrator.
              </p>
            </section>
          </article>
        ) : (
          <article className={`rounded-2xl border p-6 sm:p-8 space-y-7 text-[15px] leading-relaxed ${cardClass}`}>
            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">1. Acceptance of Terms</h2>
              <p className={mutedClass}>
                By accessing or using ROOM at{' '}
                <a
                  href="https://room.armenworks.com"
                  className="text-[#148b94] hover:underline"
                >
                  room.armenworks.com
                </a>
                , operated by Armen GlobalWorks, you agree to these Terms of Service and our{' '}
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('privacy');
                  }}
                  className="text-[#148b94] hover:underline"
                >
                  Privacy Policy
                </a>
                . If you are using ROOM on behalf of an organization or brand, you confirm that you
                have authority to bind that entity to these terms.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">2. Accounts &amp; Access</h2>
              <p className={mutedClass}>
                Certain features—including client portals, workspaces, approvals, and saved
                content—require an individual verified account. You are responsible for maintaining
                the security of your sign-in credentials and for activity under your account. Do not
                share invitations, room links, or workspace content with unauthorized parties.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">3. Acceptable Use</h2>
              <p className={mutedClass}>You agree not to:</p>
              <ul className={`list-disc pl-5 space-y-2 ${mutedClass}`}>
                <li>Attempt to access workspaces, rooms, or data for which you lack permission.</li>
                <li>Interfere with, disrupt, or reverse-engineer ROOM&rsquo;s real-time signaling or API services.</li>
                <li>Upload unlawful, infringing, or malicious content or impersonate another person.</li>
                <li>Record meetings or capture participant data without required notice and consent.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">4. Workspaces, Limits &amp; Optional AGW Client Channel</h2>
              <p className={mutedClass}>
                Each free brand workspace supports up to 10 people (counting active members and
                non-expired pending invitations). Creating a brand workspace does not establish a
                client relationship with Armen GlobalWorks. Verified client status and direct AGW
                communication open only after redeeming a single-use AGW verification code for that
                workspace; normal ROOM meeting links do not grant client verification. Deliverable
                approvals apply only to the exact version referenced at the time of approval and
                reopen for review if a newer version is submitted.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">5. Intellectual Property &amp; Content</h2>
              <p className={mutedClass}>
                You retain ownership of the content, messages, and files you submit to ROOM, while
                granting Armen GlobalWorks the limited rights necessary to host, transmit, and
                display that content solely to operate the service. The ROOM software, interface,
                and branding remain the property of Armen GlobalWorks.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">6. Availability, Response Expectations &amp; Disclaimers</h2>
              <p className={mutedClass}>
                ROOM is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without
                warranties of uninterrupted uptime or 24/7 response times. Messages sent when Armen
                GlobalWorks staff are away or offline remain queued for review. Beta modules
                (including Feedback, Review &amp; Versioned Approvals and the Invoice Generator with
                immutable printable snapshots) remain in active testing and do not apply hardcoded
                jurisdiction-specific tax or UAE VAT rules; tax labels, rates, and IDs are strictly
                user-configured pending qualified tax review. Brand Mail outbound sending requires
                server-side email provider credentials and DNS verification (currently marked
                Configuration Required) and does not provide hosted IMAP/mailbox storage. Expanded
                brand-management utilities remain Planned. These terms are operational terms and
                remain subject to review by a qualified UAE legal and tax adviser prior to
                commercial expansion. To the fullest extent permitted by law, Armen GlobalWorks is
                not liable for indirect, incidental, or consequential damages arising from your use
                of ROOM.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">7. Changes &amp; Termination</h2>
              <p className={mutedClass}>
                We may update these Terms of Service or suspend access if necessary to protect users
                or enforce these terms. Continued use of ROOM after changes are posted constitutes
                acceptance of the revised terms. Questions may be directed to Armen GlobalWorks at{' '}
                <a
                  href="https://armenworks.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#148b94] hover:underline"
                >
                  armenworks.com
                </a>
                .
              </p>
            </section>
          </article>
        )}
      </main>

      <footer className={`max-w-3xl w-full mx-auto px-6 py-8 text-[11px] border-t flex items-center justify-between select-none ${dividerClass} ${mutedClass}`}>
        <span className="font-serif text-sm tracking-tight">ROOM</span>
        <AgwEmblem className="h-5 w-auto opacity-80" />
      </footer>
    </div>
  );
};
