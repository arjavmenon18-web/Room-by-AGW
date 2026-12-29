/**
 * ROOM by Armen GlobalWorks (AGW)
 * Authenticated client API helper for /api/portal/*
 */

import { auth } from './firebase';
import type {
  AnnouncementAudienceType,
  LifecycleStatus,
  PlatformRole,
  PortalMeResponse,
  WorkRequestStatus,
  WorkspaceRole,
} from '../types/portal';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Leave unauthenticated header if token retrieval fails
    }
  }
  return headers;
}

async function request<T = any>(path: string, init?: RequestInit): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`/api/portal${path}`, {
    ...init,
    headers: {
      ...authHeaders,
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const portalApi = {
  getMe: () => request<PortalMeResponse & { success: boolean }>('/me'),

  bootstrapOwner: () =>
    request('/bootstrap-owner', { method: 'POST' }),

  registerCompany: (payload: {
    companyName: string;
    brandName?: string;
    contactName?: string;
    introMessage?: string;
  }) =>
    request('/register-company', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getInbox: () =>
    request<{ success: boolean; threads: import('../types/portal').InboxThreadSummary[] }>('/inbox'),

  getMessages: (workspaceId: string) =>
    request<{ success: boolean; messages: import('../types/portal').PortalMessage[] }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/messages`
    ),

  sendMessage: (
    workspaceId: string,
    payload: { content: string; kind?: 'message' | 'room_invite'; roomId?: string }
  ) =>
    request<{ success: boolean; message: import('../types/portal').PortalMessage }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/messages`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  markMessagesRead: (workspaceId: string) =>
    request(`/workspaces/${encodeURIComponent(workspaceId)}/messages/read`, {
      method: 'POST',
    }),

  submitOnboarding: (payload: {
    organizationName: string;
    brandName: string;
    contactName: string;
    contactEmail: string;
    engagementSummary?: string;
  }) =>
    request('/onboarding/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reviewOnboarding: (id: string, decision: 'approve' | 'reject', note?: string) =>
    request(`/onboarding/requests/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, note }),
    }),

  createInvitation: (payload: {
    email: string;
    scopeType: 'platform' | 'workspace';
    scopeId: string;
    actorType: 'agw_staff' | 'client';
    role: PlatformRole | WorkspaceRole;
  }) =>
    request('/invitations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  acceptInvitation: (token: string) =>
    request('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  getAdminOverview: () => request('/admin/overview'),

  createOrganization: (payload: { name: string; primaryContactEmail?: string }) =>
    request('/admin/organizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createBrand: (payload: {
    organizationId: string;
    name: string;
    description?: string;
    assignCreatorAsLead?: boolean;
  }) =>
    request('/admin/brands', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateWorkspaceStatus: (workspaceId: string, status: LifecycleStatus) =>
    request(`/admin/workspaces/${encodeURIComponent(workspaceId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  assignMembership: (payload: {
    workspaceId: string;
    userId: string;
    actorType: 'agw_staff' | 'client';
    role: WorkspaceRole;
  }) =>
    request('/admin/memberships', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeMembership: (membershipId: string) =>
    request(`/memberships/${encodeURIComponent(membershipId)}`, {
      method: 'DELETE',
    }),

  requestEmergencyAccess: (workspaceId: string, reason: string, durationMinutes = 30) =>
    request('/admin/emergency-access', {
      method: 'POST',
      body: JSON.stringify({ workspaceId, reason, durationMinutes }),
    }),

  getAuditLog: (limit = 100) => request(`/admin/audit?limit=${limit}`),

  getAdminAnnouncements: () => request('/admin/announcements'),

  previewAnnouncement: (audienceType: AnnouncementAudienceType, targetIds: string[]) =>
    request('/admin/announcements/preview', {
      method: 'POST',
      body: JSON.stringify({ audienceType, targetIds }),
    }),

  createAnnouncement: (payload: {
    title: string;
    body: string;
    kind: 'service_notice' | 'update';
    audienceType: AnnouncementAudienceType;
    targetIds: string[];
    expectsResponse: boolean;
    publishNow: boolean;
  }) =>
    request('/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  retractAnnouncement: (id: string) =>
    request(`/admin/announcements/${encodeURIComponent(id)}/retract`, {
      method: 'POST',
    }),

  getWorkspaceSummary: (workspaceId: string) =>
    request(`/workspaces/${encodeURIComponent(workspaceId)}/summary`),

  createProject: (workspaceId: string, payload: { title: string; description?: string; engagementType?: string }) =>
    request(`/workspaces/${encodeURIComponent(workspaceId)}/projects`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createRequest: (
    workspaceId: string,
    payload: {
      title: string;
      description?: string;
      requestType?: string;
      projectId?: string;
      responsibleSide?: 'agw' | 'client';
      dueDate?: string;
      visibility?: 'shared' | 'internal';
      initialDeliverable?: { label?: string; fileName?: string; externalRef?: string; state?: 'draft' | 'final' };
    }
  ) =>
    request(`/workspaces/${encodeURIComponent(workspaceId)}/requests`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addDeliverableVersion: (
    workspaceId: string,
    requestId: string,
    payload: { label?: string; fileName?: string; externalRef?: string; state?: 'draft' | 'final' }
  ) =>
    request(
      `/workspaces/${encodeURIComponent(workspaceId)}/requests/${encodeURIComponent(requestId)}/versions`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  approveRequest: (
    workspaceId: string,
    requestId: string,
    payload: { versionId?: string; decision: 'approved' | 'changes_requested'; comment?: string }
  ) =>
    request(
      `/workspaces/${encodeURIComponent(workspaceId)}/requests/${encodeURIComponent(requestId)}/approve`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateRequestStatus: (workspaceId: string, requestId: string, status: WorkRequestStatus) =>
    request(
      `/workspaces/${encodeURIComponent(workspaceId)}/requests/${encodeURIComponent(requestId)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    ),

  replyToAnnouncement: (workspaceId: string, announcementId: string, content: string) =>
    request(
      `/workspaces/${encodeURIComponent(workspaceId)}/announcements/${encodeURIComponent(announcementId)}/reply`,
      { method: 'POST', body: JSON.stringify({ content }) }
    ),

  searchPortal: (query: string) => request(`/search?q=${encodeURIComponent(query)}`),
};
