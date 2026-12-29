import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useMeeting } from '../../context/MeetingContext';
import { AgwEmblem } from '../AgwEmblem';

interface LegalViewProps {
  page: 'privacy' | 'terms';
}

const LAST_UPDATED = 'December 29, 2026';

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
    ? 'bg-[#181715] border-[#292620] text-[#eae5dc]'
    : 'bg-[#fdfcf9] border-[#e2dcd0] text-[#1a1917]';
  const mutedClass = isDark ? 'text-[#9e9688]' : 'text-[#6e685d]';
  const dividerClass = isDark ? 'border-[#27231e]' : 'border-[#e8e2d5]';

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col">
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
                  When you sign in with Google via Firebase Authentication, we receive your name,
                  email address, email verification status, profile image URL, and a unique user
                  identifier.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Google Meet Space Access:
                  </strong>{' '}
                  If you grant optional Google Meet permission (
                  <code className="text-xs font-mono">meetings.space.created</code>), it is used
                  solely to create or manage Google Meet spaces you explicitly request from ROOM.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Rooms, Messages &amp; Workspace Content:
                  </strong>{' '}
                  Content you voluntarily enter in ROOM, including room titles, chat messages,
                  meeting notes, Keep items, project metadata, onboarding requests, deliverable
                  references, and approval records.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Live Audio &amp; Video:
                  </strong>{' '}
                  Real-time audio, video, and screen-sharing streams inside ROOM sessions are routed
                  between session participants using WebRTC. Signaling metadata (such as room codes,
                  session identifiers, and media toggle states) is processed to establish and
                  maintain live connections.
                </li>
                <li>
                  <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>
                    Security &amp; Audit Metadata:
                  </strong>{' '}
                  Administrative actions, workspace access checks, and sign-in/invitation events may
                  be logged with actor identifiers, timestamps, and outcomes to protect client
                  spaces. Message bodies and secrets are excluded from audit logs.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">3. How We Use Information</h2>
              <ul className={`list-disc pl-5 space-y-2 ${mutedClass}`}>
                <li>Authenticate users and enforce role-based access across client workspaces.</li>
                <li>Create, join, and synchronize real-time video rooms, chat, and Keep items.</li>
                <li>Manage client onboarding, invitations, deliverable reviews, and approvals.</li>
                <li>Generate meeting summaries or search assistance when triggered by an authorized user.</li>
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
              <h2 className="font-serif text-2xl tracking-tight">5. Workspace Isolation &amp; Security</h2>
              <p className={mutedClass}>
                Client workspaces are logically separated by explicit membership permissions. Access
                to workspace data requires an authorized user account and active assignment to that
                workspace. We use encrypted transport (HTTPS/WSS), hashed invitation tokens, and
                server-side token verification to help protect account and workspace data.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-serif text-2xl tracking-tight">6. Data Retention &amp; Deletion</h2>
              <p className={mutedClass}>
                We retain account and workspace records for as long as your account or client
                engagement remains active, or as needed to meet security, legal, or recordkeeping
                obligations. You may request access, correction, or deletion of your personal data,
                and you may revoke ROOM&rsquo;s access to your Google account at any time via your{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#148b94] hover:underline"
                >
                  Google Account permissions
                </a>{' '}
                page.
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
              <h2 className="font-serif text-2xl tracking-tight">4. Client Workspaces &amp; Approvals</h2>
              <p className={mutedClass}>
                Workspace access, staff assignments, and approval permissions are managed by
                authorized administrators. Approvals recorded in ROOM apply to the specific
                deliverable version referenced at the time of approval. When a newer deliverable
                version is submitted, prior approvals may be superseded and reopened for review.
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
              <h2 className="font-serif text-2xl tracking-tight">6. Availability &amp; Disclaimers</h2>
              <p className={mutedClass}>
                We aim to keep ROOM reliable and secure, but the service is provided &ldquo;as
                is&rdquo; and &ldquo;as available&rdquo; without warranties of uninterrupted
                availability or fitness for a particular purpose. To the fullest extent permitted by
                law, Armen GlobalWorks is not liable for indirect, incidental, or consequential
                damages arising from your use of ROOM.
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
