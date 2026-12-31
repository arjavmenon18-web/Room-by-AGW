/**
 * ROOM by Armen GlobalWorks
 * Authenticated client API helper for /api/portal/*
 *
 * All responses are normalized defensively so UI views never crash on
 * missing/undefined arrays from older deployments or partial responses.
 */

import { auth } from './firebase';
import type {
  AgwAvailabilityInfo,
  AnnouncementAudienceType,
  LifecycleStatus,
  PlatformRole,
  PortalMeResponse,
  PublicProfile,
  PublicProfileView,
  StaffAvailabilityStatus,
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
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`Portal service unavailable (${res.status}). Please retry shortly.`);
    }
    throw new Error('Unexpected response from portal service. Please refresh.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value : [];
}

function normalizeMe(data: any): PortalMeResponse & { success: boolean } {
  return {
    success: Boolean(data?.success ?? true),
    authenticated: Boolean(data?.authenticated),
    needsOwnerBootstrap: Boolean(data?.needsOwnerBootstrap),
    canClaimOwner: Boolean(data?.canClaimOwner),
    user: data?.user || null,
    platformCapabilities: asArray(data?.platformCapabilities),
    workspaces: asArray<any>(data?.workspaces).map((item) => ({
      ...item,
      capabilities: asArray(item?.capabilities),
    })),
    unreadNotifications: Number(data?.unreadNotifications || 0),
    featureFlags: data?.featureFlags && typeof data.featureFlags === 'object' ? data.featureFlags : undefined,
  };
}

function normalizeSummary(data: any) {
  return {
    ...data,
    capabilities: asArray<string>(data?.capabilities),
    projects: asArray<any>(data?.projects),
    requests: asArray<any>(data?.requests).map((r) => ({
      ...r,
      versions: asArray<any>(r?.versions),
      approvals: asArray<any>(r?.approvals),
    })),
    members: asArray<any>(data?.members),
    pendingInvitations: asArray<any>(data?.pendingInvitations),
    announcements: asArray<any>(data?.announcements).map((a) => ({
      ...a,
      replies: asArray<any>(a?.replies),
    })),
    memberCount: Number(data?.memberCount ?? asArray(data?.members).length),
    pendingInviteCount: Number(data?.pendingInviteCount ?? asArray(data?.pendingInvitations).length),
    memberLimit: Number(data?.memberLimit ?? 10),
  };
}

function normalizeAdminOverview(data: any) {
  return {
    ...data,
    organizations: asArray<any>(data?.organizations),
    brands: asArray<any>(data?.brands),
    workspaces: asArray<any>(data?.workspaces),
    staffUsers: asArray<any>(data?.staffUsers),
    allUsers: asArray<any>(data?.allUsers),
    memberships: asArray<any>(data?.memberships),
    onboardingRequests: asArray<any>(data?.onboardingRequests),
    pendingInvitations: asArray<any>(data?.pendingInvitations),
    legacyQuarantine: asArray<any>(data?.legacyQuarantine),
    verificationCodes: asArray<any>(data?.verificationCodes),
  };
}

export const portalApi = {
  getMe: async () => normalizeMe(await request('/me')),

  getFeatures: () => request<{ success: boolean; features: Record<string, any> }>('/features'),

  getAgwAvailability: () => request<{ success: boolean } & AgwAvailabilityInfo>('/agw-availability'),

  updateMyAvailability: (availability: StaffAvailabilityStatus) =>
    request('/staff/availability', {
      method: 'PATCH',
      body: JSON.stringify({ availability }),
    }),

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

  // Optional AGW client verification codes (distinct from Room meeting codes)
  issueAgwCode: (payload: { label: string; targetBrandHint?: string; expiresInHours?: number }) =>
    request<{
      success: boolean;
      rawCode: string;
      code: { id: string; codeHint: string; label: string; expiresAt: string; status: string };
    }>('/admin/agw-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAgwCodes: async () => {
    const res = await request('/admin/agw-codes');
    return { ...res, codes: asArray<any>(res?.codes) };
  },

  revokeAgwCode: (codeId: string) =>
    request(`/admin/agw-codes/${encodeURIComponent(codeId)}/revoke`, { method: 'POST' }),

  revokeAgwClientAccess: (workspaceId: string) =>
    request(`/admin/workspaces/${encodeURIComponent(workspaceId)}/agw-revoke`, { method: 'POST' }),

  redeemAgwCode: (workspaceId: string, code: string) =>
    request<{ success: boolean; workspace: any; assignedStaffName?: string }>(
      '/agw-codes/redeem',
      {
        method: 'POST',
        body: JSON.stringify({ workspaceId, code }),
      }
    ),

  // Optional unlisted public profiles
  getMyPublicProfile: () =>
    request<{ success: boolean; profile: PublicProfile }>('/profile'),

  updateMyPublicProfile: (payload: Partial<PublicProfile>) =>
    request<{ success: boolean; profile: PublicProfile }>('/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getPublicProfileBySlug: (slug: string) =>
    request<{ success: boolean; profile: PublicProfileView }>(
      `/profiles/${encodeURIComponent(slug)}`
    ),

  // Workspace export & deletion
  exportWorkspace: (workspaceId: string) =>
    request(`/workspaces/${encodeURIComponent(workspaceId)}/export`),

  requestWorkspaceDeletion: (workspaceId: string, confirmName: string) =>
    request(`/workspaces/${encodeURIComponent(workspaceId)}/delete-request`, {
      method: 'POST',
      body: JSON.stringify({ confirmName }),
    }),

  getInbox: async () => {
    const res = await request<{ success: boolean; threads: import('../types/portal').InboxThreadSummary[] }>('/inbox');
    return { ...res, threads: asArray(res?.threads) };
  },

  getMessages: async (workspaceId: string) => {
    const res = await request<{ success: boolean; messages: import('../types/portal').PortalMessage[] }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/messages`
    );
    return { ...res, messages: asArray(res?.messages) };
  },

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

  getAdminOverview: async () => normalizeAdminOverview(await request('/admin/overview')),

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

  getAuditLog: async (limit = 100) => {
    const res = await request(`/admin/audit?limit=${limit}`);
    return { ...res, events: asArray<any>(res?.events) };
  },

  getAdminAnnouncements: async () => {
    const res = await request('/admin/announcements');
    return { ...res, announcements: asArray<any>(res?.announcements) };
  },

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

  getWorkspaceSummary: async (workspaceId: string) =>
    normalizeSummary(await request(`/workspaces/${encodeURIComponent(workspaceId)}/summary`)),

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

  searchPortal: async (query: string) => {
    const res = await request(`/search?q=${encodeURIComponent(query)}`);
    return { ...res, results: asArray<any>(res?.results) };
  },
};
