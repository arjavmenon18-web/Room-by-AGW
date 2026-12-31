import { auth } from './firebase';
import type {
  BrandIdentity,
  BrandMailStateResponse,
  DnsCheckResult,
  DomainChallenge,
  MailAttachment,
  MailDeliveryEvent,
  MailDraft,
  MailThread,
  PolishTone,
  SuppressionEntry,
} from '../types/brandMail';

async function getAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = includeJson ? { 'Content-Type': 'application/json' } : {};
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Proceed without token; server will return 401 on protected mutations
    }
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const brandMailApi = {
  async getState(workspaceId?: string): Promise<BrandMailStateResponse> {
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    const res = await fetch(`/api/brand-mail/state${qs}`, {
      headers: workspaceId ? await getAuthHeaders(false) : undefined,
    });
    return parseJson(res);
  },

  async saveIdentity(
    payload: Partial<BrandIdentity>,
    workspaceId?: string
  ): Promise<{ identity: BrandIdentity }> {
    const res = await fetch('/api/brand-mail/identity', {
      method: 'PUT',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson<{ identity: BrandIdentity }>(res);
  },

  async issueDnsChallenge(
    payload: { domain: string; dkimSelector?: string },
    workspaceId?: string
  ): Promise<{ success: boolean; challenge: DomainChallenge }> {
    const res = await fetch('/api/brand-mail/dns/challenge', {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson(res);
  },

  async checkDns(
    payload: { domain?: string; dkimSelector?: string },
    workspaceId?: string
  ): Promise<{ success: boolean; result: DnsCheckResult }> {
    const res = await fetch('/api/brand-mail/dns/check', {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson(res);
  },

  async getEvents(
    workspaceId?: string
  ): Promise<{ success: boolean; events: MailDeliveryEvent[]; suppressions: SuppressionEntry[] }> {
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    const res = await fetch(`/api/brand-mail/events${qs}`, {
      headers: await getAuthHeaders(false),
    });
    return parseJson(res);
  },

  async sendEmail(
    payload: {
      threadId?: string;
      draftId?: string;
      fromAlias: 'primary' | 'hello' | 'billing' | 'support';
      to: string;
      subject: string;
      body: string;
      includeSignature: boolean;
      attachments: MailAttachment[];
    },
    workspaceId?: string
  ): Promise<{
    success: boolean;
    thread: MailThread;
    delivery: {
      provider: 'resend' | 'postmark' | 'preview';
      messageId: string;
      delivered: boolean;
      queued: boolean;
      status: 'delivered' | 'queued' | 'configuration_required' | 'suppressed';
      notice: string;
    };
  }> {
    const res = await fetch('/api/brand-mail/send', {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson(res);
  },

  async saveDraft(
    payload: {
      id?: string;
      fromAlias: 'primary' | 'hello' | 'billing' | 'support';
      to: string;
      subject: string;
      body: string;
      attachments: MailAttachment[];
      includeSignature: boolean;
    },
    workspaceId?: string
  ): Promise<{ success: boolean; draft: MailDraft }> {
    const res = await fetch('/api/brand-mail/drafts', {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson(res);
  },

  async deleteDraft(draftId: string, workspaceId?: string): Promise<{ success: boolean }> {
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    const res = await fetch(`/api/brand-mail/drafts/${encodeURIComponent(draftId)}${qs}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(false),
    });
    return parseJson(res);
  },

  async markRead(
    threadId: string,
    unread = false,
    workspaceId?: string
  ): Promise<{ success: boolean; thread: MailThread }> {
    const res = await fetch(`/api/brand-mail/threads/${encodeURIComponent(threadId)}/read`, {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ unread, workspaceId }),
    });
    return parseJson(res);
  },

  async addInternalNote(
    threadId: string,
    payload: {
      authorName?: string;
      body: string;
      tag: 'Follow-up' | 'Billing' | 'Client Context' | 'Approval';
    },
    workspaceId?: string
  ): Promise<{ success: boolean; thread: MailThread }> {
    const res = await fetch(`/api/brand-mail/threads/${encodeURIComponent(threadId)}/notes`, {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson(res);
  },

  async polishEmail(
    payload: {
      subject: string;
      draft: string;
      tone: PolishTone;
      context?: string;
      consentToExternalAi: boolean;
    },
    workspaceId?: string
  ): Promise<{ success: boolean; subject: string; body: string }> {
    const res = await fetch('/api/brand-mail/polish', {
      method: 'POST',
      headers: await getAuthHeaders(true),
      body: JSON.stringify({ ...payload, workspaceId }),
    });
    return parseJson(res);
  },
};
