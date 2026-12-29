import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Shield,
  Users,
  Megaphone,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  Send,
  Video,
  KeyRound,
  AlertCircle,
  FileCheck2,
  History,
  UserPlus,
  Ban,
  MessageSquare,
} from 'lucide-react';
import { useMeeting } from '../../context/MeetingContext';
import { portalApi } from '../../services/portalApi';
import { PortalInbox } from '../portal/PortalInbox';
import type {
  AnnouncementAudienceType,
  ClientFacingAnnouncement,
  OnboardingRequest,
  PortalAnnouncement,
  PortalBrand,
  PortalMeResponse,
  PortalMembership,
  PortalOrganization,
  PortalProject,
  PortalWorkspace,
  WorkRequest,
  WorkspaceRole,
  AuditEvent,
} from '../../types/portal';

interface WorkspaceSummary {
  workspace: PortalWorkspace;
  brand: PortalBrand;
  organization: PortalOrganization;
  role: string;
  actorType: 'agw_staff' | 'client' | 'emergency';
  capabilities: string[];
  isEmergencyAccess?: boolean;
  projects: PortalProject[];
  requests: WorkRequest[];
  members: Array<{
    id: string;
    userId: string;
    displayName: string;
    actorType: 'agw_staff' | 'client';
    role: WorkspaceRole;
    createdAt: string;
  }>;
  announcements: ClientFacingAnnouncement[];
}

export const PortalView: React.FC = () => {
  const { firebaseUser, signInWithGoogleAuth, startMeeting, atmosphere } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const [me, setMe] = useState<PortalMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'messages' | 'space' | 'control' | 'audit'>('messages');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null);
  const [wsSummary, setWsSummary] = useState<WorkspaceSummary | null>(null);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [registering, setRegistering] = useState(false);

  // Admin state
  const [adminOverview, setAdminOverview] = useState<{
    organizations: PortalOrganization[];
    brands: PortalBrand[];
    workspaces: Array<PortalWorkspace & { memberCount: number; openRequestCount: number }>;
    allUsers: Array<{ id: string; email: string; displayName: string; isStaff: boolean; platformRole: string }>;
    memberships: PortalMembership[];
    onboardingRequests: OnboardingRequest[];
    legacyQuarantine: Array<{ id: string; recordType: string; legacyId: string; label: string; status: string }>;
  } | null>(null);
  const [adminAnnouncements, setAdminAnnouncements] = useState<PortalAnnouncement[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  // Public / onboarding forms
  const [orgNameInput, setOrgNameInput] = useState('');
  const [brandNameInput, setBrandNameInput] = useState('');
  const [contactNameInput, setContactNameInput] = useState('');
  const [contactEmailInput, setContactEmailInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [inviteTokenInput, setInviteTokenInput] = useState('');

  // Control plane forms
  const [newOrgName, setNewOrgName] = useState('');
  const [newBrandOrgId, setNewBrandOrgId] = useState('');
  const [newBrandName, setNewBrandName] = useState('');
  const [assignCreator, setAssignCreator] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteScope, setInviteScope] = useState<'workspace' | 'platform'>('workspace');
  const [inviteTargetWs, setInviteTargetWs] = useState('');
  const [inviteActorType, setInviteActorType] = useState<'client' | 'agw_staff'>('client');
  const [inviteRole, setInviteRole] = useState<string>('client_admin');
  const [issuedInviteToken, setIssuedInviteToken] = useState<string | null>(null);
  const [emgReason, setEmgReason] = useState('');

  // Announcement composer
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annKind, setAnnKind] = useState<'update' | 'service_notice'>('update');
  const [annAudienceType, setAnnAudienceType] = useState<AnnouncementAudienceType>('selected_workspaces');
  const [annSelectedIds, setAnnSelectedIds] = useState<string[]>([]);
  const [annExpectsResponse, setAnnExpectsResponse] = useState(false);
  const [annPreview, setAnnPreview] = useState<{ recipientCount: number; workspaceNames: { id: string; name: string }[] } | null>(null);

  // Workspace forms
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectType, setNewProjectType] = useState('campaign');
  const [newRequestTitle, setNewRequestTitle] = useState('');
  const [newRequestDesc, setNewRequestDesc] = useState('');
  const [newRequestVisibility, setNewRequestVisibility] = useState<'shared' | 'internal'>('shared');
  const [newRequestFileLabel, setNewRequestFileLabel] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [approvalComments, setApprovalComments] = useState<Record<string, string>>({});

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadMe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await portalApi.getMe();
      setMe(data);
      if (data.workspaces.length > 0) {
        setSelectedWorkspaceId((prev) =>
          prev && data.workspaces.some((w) => w.workspace.id === prev)
            ? prev
            : data.workspaces[0].workspace.id
        );
      } else {
        setSelectedWorkspaceId(null);
        setWsSummary(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load portal status.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWorkspaceSummary = useCallback(async (wsId: string) => {
    try {
      const data = await portalApi.getWorkspaceSummary(wsId);
      setWsSummary(data);
    } catch (err: any) {
      setError(err?.message || 'Access denied for this space.');
      setWsSummary(null);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!me?.platformCapabilities?.length) return;
    try {
      const [overview, anns] = await Promise.all([
        portalApi.getAdminOverview(),
        me.platformCapabilities.includes('announcements:manage')
          ? portalApi.getAdminAnnouncements()
          : Promise.resolve({ announcements: [] }),
      ]);
      setAdminOverview(overview);
      setAdminAnnouncements(anns.announcements || []);
      if (overview.organizations?.length > 0) {
        setNewBrandOrgId((prev) => prev || overview.organizations[0].id);
      }
      if (overview.workspaces?.length > 0) {
        setInviteTargetWs((prev) => prev || overview.workspaces[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load control plane.');
    }
  }, [me]);

  const loadAudit = useCallback(async () => {
    if (!me?.platformCapabilities?.includes('audit:read')) return;
    try {
      const data = await portalApi.getAuditLog(100);
      setAuditEvents(data.events || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load audit history.');
    }
  }, [me]);

  useEffect(() => {
    loadMe();
  }, [firebaseUser, loadMe]);

  useEffect(() => {
    if (selectedWorkspaceId && me?.authenticated && activeTab === 'space') {
      loadWorkspaceSummary(selectedWorkspaceId);
    }
  }, [selectedWorkspaceId, me?.authenticated, activeTab, loadWorkspaceSummary]);

  useEffect(() => {
    if (activeTab === 'control' && me?.platformCapabilities?.length) {
      loadAdminData();
    }
    if (activeTab === 'audit' && me?.platformCapabilities?.includes('audit:read')) {
      loadAudit();
    }
  }, [activeTab, me, loadAdminData, loadAudit]);

  const cardClass = isDark
    ? 'bg-[#1a1816] border-[#2d2923] text-[#f5f1ea]'
    : 'bg-[#fdfcf9] border-[#e2dcd0] text-[#1a1917]';
  const inputClass = isDark
    ? 'bg-[#141312] border-[#312d26] text-[#f5f1ea] placeholder:text-[#7a7366]'
    : 'bg-white border-[#d9d2c4] text-[#1a1917] placeholder:text-[#968e82]';

  const handleSubmitOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await portalApi.submitOnboarding({
        organizationName: orgNameInput,
        brandName: brandNameInput,
        contactName: contactNameInput,
        contactEmail: contactEmailInput || firebaseUser?.email || '',
        engagementSummary: summaryInput,
      });
      flash(res.message || 'Onboarding request submitted.');
      setOrgNameInput('');
      setBrandNameInput('');
      setContactNameInput('');
      setContactEmailInput('');
      setSummaryInput('');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRegisterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgNameInput.trim() || registering) return;
    setError(null);
    setRegistering(true);
    try {
      const res = await portalApi.registerCompany({
        companyName: orgNameInput.trim(),
        brandName: brandNameInput.trim() || undefined,
        contactName: contactNameInput.trim() || firebaseUser?.displayName || undefined,
        introMessage: summaryInput.trim() || undefined,
      });
      setOrgNameInput('');
      setBrandNameInput('');
      setContactNameInput('');
      setSummaryInput('');
      setShowRegisterModal(false);
      await loadMe();
      if (res?.workspace?.id) {
        setSelectedWorkspaceId(res.workspace.id);
      }
      setActiveTab('messages');
      flash('Your company space is ready. You can message Armen GlobalWorks directly now.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRegistering(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await portalApi.acceptInvitation(inviteTokenInput.trim());
      setInviteTokenInput('');
      flash('Invitation accepted. Loading your authorized space.');
      await loadMe();
      setActiveTab('messages');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleClaimOwner = async () => {
    setError(null);
    try {
      await portalApi.bootstrapOwner();
      flash('AGW Platform Owner role configured for this account.');
      await loadMe();
      setActiveTab('messages');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateOrgAndBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (newOrgName.trim()) {
        const orgRes = await portalApi.createOrganization({ name: newOrgName.trim() });
        setNewOrgName('');
        setNewBrandOrgId(orgRes.organization.id);
        flash(`Created organization "${orgRes.organization.name}".`);
        await loadAdminData();
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await portalApi.createBrand({
        organizationId: newBrandOrgId,
        name: newBrandName.trim(),
        assignCreatorAsLead: assignCreator,
      });
      setNewBrandName('');
      flash(`Provisioned private workspace for "${res.brand.name}".`);
      await Promise.all([loadAdminData(), loadMe()]);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIssuedInviteToken(null);
    try {
      const res = await portalApi.createInvitation({
        email: inviteEmail.trim(),
        scopeType: inviteScope,
        scopeId: inviteScope === 'platform' ? 'platform' : inviteTargetWs,
        actorType: inviteScope === 'platform' ? 'agw_staff' : inviteActorType,
        role: inviteRole as any,
      });
      setIssuedInviteToken(res.rawToken);
      setInviteEmail('');
      flash('Single-use invitation token created. Copy it now — raw tokens are not stored.');
      await loadAdminData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePreviewAnnouncement = async () => {
    setError(null);
    try {
      const res = await portalApi.previewAnnouncement(annAudienceType, annSelectedIds);
      setAnnPreview(res.preview);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePublishAnnouncement = async () => {
    setError(null);
    try {
      await portalApi.createAnnouncement({
        title: annTitle,
        body: annBody,
        kind: annKind,
        audienceType: annAudienceType,
        targetIds: annAudienceType === 'all_active_brands' ? [] : annSelectedIds,
        expectsResponse: annExpectsResponse,
        publishNow: true,
      });
      setAnnTitle('');
      setAnnBody('');
      setAnnPreview(null);
      flash('Announcement published strictly to selected audience.');
      await loadAdminData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspaceId || !newProjectTitle.trim()) return;
    setError(null);
    try {
      await portalApi.createProject(selectedWorkspaceId, {
        title: newProjectTitle.trim(),
        engagementType: newProjectType,
      });
      setNewProjectTitle('');
      await loadWorkspaceSummary(selectedWorkspaceId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspaceId || !newRequestTitle.trim()) return;
    setError(null);
    try {
      await portalApi.createRequest(selectedWorkspaceId, {
        title: newRequestTitle.trim(),
        description: newRequestDesc.trim(),
        responsibleSide: 'client',
        visibility: newRequestVisibility,
        initialDeliverable: newRequestFileLabel.trim()
          ? { label: newRequestFileLabel.trim(), state: 'draft' }
          : undefined,
      });
      setNewRequestTitle('');
      setNewRequestDesc('');
      setNewRequestFileLabel('');
      await loadWorkspaceSummary(selectedWorkspaceId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleApproveRequest = async (reqItem: WorkRequest, decision: 'approved' | 'changes_requested') => {
    if (!selectedWorkspaceId) return;
    setError(null);
    try {
      await portalApi.approveRequest(selectedWorkspaceId, reqItem.id, {
        versionId: reqItem.currentVersionId,
        decision,
        comment: approvalComments[reqItem.id] || '',
      });
      setApprovalComments((p) => ({ ...p, [reqItem.id]: '' }));
      flash(`Recorded ${decision === 'approved' ? 'approval' : 'change request'} on current version.`);
      await loadWorkspaceSummary(selectedWorkspaceId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReplyAnnouncement = async (annId: string) => {
    if (!selectedWorkspaceId) return;
    const content = (replyDrafts[annId] || '').trim();
    if (!content) return;
    setError(null);
    try {
      await portalApi.replyToAnnouncement(selectedWorkspaceId, annId, content);
      setReplyDrafts((p) => ({ ...p, [annId]: '' }));
      flash('Private reply sent to your AGW team.');
      await loadWorkspaceSummary(selectedWorkspaceId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleEmergencyAccess = async (wsId: string) => {
    setError(null);
    try {
      await portalApi.requestEmergencyAccess(wsId, emgReason.trim(), 30);
      setEmgReason('');
      flash('30-minute logged emergency read access granted.');
      await loadMe();
      setSelectedWorkspaceId(wsId);
      setActiveTab('space');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const isPlatformAdmin = Boolean(me?.platformCapabilities && me.platformCapabilities.length > 0);
  const canCreateProject = Boolean(wsSummary?.capabilities.includes('projects:manage'));
  const canCreateRequest = Boolean(wsSummary?.capabilities.includes('requests:create'));
  const canApproveRequest = Boolean(wsSummary?.capabilities.includes('requests:approve'));
  const canSendMessage = Boolean(wsSummary?.capabilities.includes('messages:send'));

  return (
    <div className={`min-h-[calc(100vh-65px)] px-4 sm:px-8 py-8 transition-colors ${isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}`}>
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b pb-5 border-[#8a8479]/20">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#148b94]">
              Client Communication Portal
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight mt-1">
              Portal
            </h1>
          </div>

          {me?.authenticated && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('messages')}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors inline-flex items-center space-x-1.5 ${
                  activeTab === 'messages'
                    ? 'bg-[#148b94] text-white'
                    : isDark
                      ? 'bg-[#1f1d1a] text-[#a69f92] hover:text-white'
                      : 'bg-[#ede7dc] text-[#5e584e] hover:text-[#1a1917]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Messages</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('space')}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  activeTab === 'space'
                    ? 'bg-[#148b94] text-white'
                    : isDark
                      ? 'bg-[#1f1d1a] text-[#a69f92] hover:text-white'
                      : 'bg-[#ede7dc] text-[#5e584e] hover:text-[#1a1917]'
                }`}
              >
                Account
              </button>
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('control')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                    activeTab === 'control'
                      ? 'bg-[#148b94] text-white'
                      : isDark
                        ? 'bg-[#1f1d1a] text-[#a69f92] hover:text-white'
                        : 'bg-[#ede7dc] text-[#5e584e] hover:text-[#1a1917]'
                  }`}
                >
                  Manage
                </button>
              )}
              {me.platformCapabilities.includes('audit:read') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                    activeTab === 'audit'
                      ? 'bg-[#148b94] text-white'
                      : isDark
                        ? 'bg-[#1f1d1a] text-[#a69f92] hover:text-white'
                        : 'bg-[#ede7dc] text-[#5e584e] hover:text-[#1a1917]'
                  }`}
                >
                  Audit
                </button>
              )}
            </div>
          )}
        </div>

        {/* Status Banners */}
        {error && (
          <div className="flex items-center space-x-2 px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-center space-x-2 px-4 py-3 rounded-xl border border-[#148b94]/30 bg-[#148b94]/10 text-[#148b94] text-xs">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {loading && (
          <div className="text-xs text-[#8a8479] py-12 text-center font-mono">Loading portal permissions…</div>
        )}

        {/* Signed-out View: Clear Client Sign-In & Direct Registration Path */}
        {!loading && !me?.authenticated && (
          <div className="max-w-xl mx-auto">
            <div className={`p-8 sm:p-10 rounded-2xl border space-y-6 ${cardClass}`}>
              <div className="space-y-2">
                <div className="flex items-center space-x-2 text-[#148b94]">
                  <MessageSquare className="w-4 h-4" />
                  <span className="text-[11px] font-mono uppercase tracking-[0.18em]">Direct Client Channel</span>
                </div>
                <h2 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight">
                  Talk directly with Armen GlobalWorks
                </h2>
                <p className="text-sm text-[#8a8479] leading-relaxed">
                  Register your company in under a minute to open a private, dedicated message and video call channel with our team.
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-[#8a8479] pt-1">
                <div className="flex items-center space-x-3">
                  <span className="w-5 h-5 rounded-full bg-[#148b94]/10 text-[#148b94] font-mono text-[10px] flex items-center justify-center flex-shrink-0">1</span>
                  <span>Sign in with your Google account</span>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="w-5 h-5 rounded-full bg-[#148b94]/10 text-[#148b94] font-mono text-[10px] flex items-center justify-center flex-shrink-0">2</span>
                  <span>Register your company or brand</span>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="w-5 h-5 rounded-full bg-[#148b94]/10 text-[#148b94] font-mono text-[10px] flex items-center justify-center flex-shrink-0">3</span>
                  <span>Message us or jump into a live video room right away</span>
                </div>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                  type="button"
                  onClick={signInWithGoogleAuth}
                  className="px-5 py-3 rounded-xl bg-[#148b94] text-white text-sm font-medium hover:bg-[#10777f] transition-colors"
                >
                  Continue with Google
                </button>
                <span className="text-[11px] text-[#8a8479]">
                  Private to your company · AGW team members also sign in here
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Messages Tab (Primary Default View for BOTH Clients and AGW Team) */}
        {!loading && me?.authenticated && activeTab === 'messages' && (
          <div className="space-y-5">
            {me.needsOwnerBootstrap && me.canClaimOwner && (
              <div className="p-5 rounded-2xl border border-[#148b94]/40 bg-[#148b94]/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#148b94] flex items-center space-x-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    <span>First-Run Setup</span>
                  </div>
                  <p className="text-xs leading-relaxed">
                    Are you the Armen GlobalWorks team owner? Claim ownership with <strong>{me.user?.email}</strong> to receive all registered company messages in your inbox.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClaimOwner}
                  className="px-4 py-2 rounded-xl bg-[#148b94] text-white text-xs font-medium whitespace-nowrap hover:bg-[#10777f]"
                >
                  Set up as AGW Owner
                </button>
              </div>
            )}

            {/* New client with zero companies -> Immediate Company Registration */}
            {!isPlatformAdmin && (me.workspaces.length === 0 || showRegisterModal) ? (
              <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6">
                <form onSubmit={handleRegisterCompany} className={`p-6 sm:p-8 rounded-2xl border space-y-4 ${cardClass}`}>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2 text-[#148b94]">
                        <Building2 className="w-4 h-4" />
                        <span className="text-[11px] font-mono uppercase tracking-wider">Register Your Company</span>
                      </div>
                      {showRegisterModal && me.workspaces.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowRegisterModal(false)}
                          className="text-xs text-[#8a8479] hover:text-[#148b94]"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <h2 className="font-serif text-3xl font-normal">Start talking with us</h2>
                    <p className="text-xs text-[#8a8479]">
                      Create a private, isolated channel for your company to message and call Armen GlobalWorks directly.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      required
                      placeholder="Company name *"
                      value={orgNameInput}
                      onChange={(e) => setOrgNameInput(e.target.value)}
                      className={`px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-[#148b94] ${inputClass}`}
                    />
                    <input
                      placeholder="Brand name (if different)"
                      value={brandNameInput}
                      onChange={(e) => setBrandNameInput(e.target.value)}
                      className={`px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-[#148b94] ${inputClass}`}
                    />
                  </div>
                  <input
                    placeholder="Your name"
                    value={contactNameInput}
                    onChange={(e) => setContactNameInput(e.target.value)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-[#148b94] ${inputClass}`}
                  />
                  <textarea
                    placeholder="Say hello or tell us what you need help with (optional)"
                    value={summaryInput}
                    onChange={(e) => setSummaryInput(e.target.value)}
                    rows={3}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-[#148b94] ${inputClass}`}
                  />
                  <button
                    type="submit"
                    disabled={registering}
                    className="px-5 py-2.5 rounded-xl bg-[#148b94] text-white text-sm font-medium hover:bg-[#10777f] transition-colors disabled:opacity-50"
                  >
                    {registering ? 'Creating your space…' : 'Register & open chat'}
                  </button>
                </form>

                <form onSubmit={handleAcceptInvite} className={`p-6 rounded-2xl border space-y-3 h-fit ${cardClass}`}>
                  <div className="flex items-center space-x-2 text-[#148b94]">
                    <KeyRound className="w-4 h-4" />
                    <span className="text-[11px] font-mono uppercase tracking-wider">Joining a Team?</span>
                  </div>
                  <p className="text-xs text-[#8a8479] leading-relaxed">
                    If your company or AGW sent you an invitation token, paste it below to join your existing space.
                  </p>
                  <input
                    required
                    placeholder="rm_inv_..."
                    value={inviteTokenInput}
                    onChange={(e) => setInviteTokenInput(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none focus:border-[#148b94] ${inputClass}`}
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl border border-[#148b94]/40 text-[#148b94] text-xs font-medium hover:bg-[#148b94]/10 transition-colors">
                    Join with invite code
                  </button>
                </form>
              </div>
            ) : me.user ? (
              <PortalInbox
                currentUser={me.user}
                isStaffView={isPlatformAdmin || me.user.isStaff}
                initialWorkspaceId={selectedWorkspaceId}
                onSelectWorkspace={setSelectedWorkspaceId}
                onOpenNewCompany={() => setShowRegisterModal(true)}
                onError={(msg) => setError(msg)}
              />
            ) : null}
          </div>
        )}

        {/* Authenticated First-Run Bootstrap + Invite Acceptance (Account / Space Details Tab) */}
        {!loading && me?.authenticated && activeTab === 'space' && (
          <div className="space-y-6">
            {me.needsOwnerBootstrap && me.canClaimOwner && (
              <div className={`p-5 rounded-2xl border border-[#148b94]/40 bg-[#148b94]/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                <div className="space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#148b94] flex items-center space-x-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    <span>First-Run Setup</span>
                  </div>
                  <p className="text-xs leading-relaxed">
                    No AGW Platform Owner has been configured yet. Claim ownership with <strong>{me.user?.email}</strong> to manage brands, staff assignments, and onboarding.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClaimOwner}
                  className="px-4 py-2 rounded-xl bg-[#148b94] text-white text-xs font-medium whitespace-nowrap hover:bg-[#10777f]"
                >
                  Claim Platform Owner
                </button>
              </div>
            )}

            {/* Empty assigned workspaces -> Onboarding + Invite Redemption */}
            {me.workspaces.length === 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form onSubmit={handleAcceptInvite} className={`p-6 rounded-2xl border space-y-3 ${cardClass}`}>
                  <div className="flex items-center space-x-2 text-[#148b94]">
                    <KeyRound className="w-4 h-4" />
                    <span className="text-xs font-mono uppercase tracking-wider">Accept Invitation</span>
                  </div>
                  <p className="text-xs text-[#8a8479]">
                    Paste your single-use invitation token to join your assigned brand workspace or AGW team role.
                  </p>
                  <input
                    required
                    placeholder="rm_inv_..."
                    value={inviteTokenInput}
                    onChange={(e) => setInviteTokenInput(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none ${inputClass}`}
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#148b94] text-white text-xs font-medium">
                    Accept invitation
                  </button>
                </form>

                <form onSubmit={handleSubmitOnboarding} className={`p-6 rounded-2xl border space-y-3 ${cardClass}`}>
                  <div className="flex items-center space-x-2 text-[#148b94]">
                    <Building2 className="w-4 h-4" />
                    <span className="text-xs font-mono uppercase tracking-wider">Request Brand Space</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input required placeholder="Organization name" value={orgNameInput} onChange={(e) => setOrgNameInput(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`} />
                    <input required placeholder="Brand name" value={brandNameInput} onChange={(e) => setBrandNameInput(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`} />
                    <input required placeholder="Contact name" value={contactNameInput} onChange={(e) => setContactNameInput(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`} />
                    <input placeholder="Email (optional, defaults to account)" value={contactEmailInput} onChange={(e) => setContactEmailInput(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`} />
                  </div>
                  <textarea placeholder="What are you working on with AGW?" value={summaryInput} onChange={(e) => setSummaryInput(e.target.value)} rows={2} className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`} />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#148b94] text-white text-xs font-medium">
                    Request activation
                  </button>
                </form>
              </div>
            ) : (
              /* Active Authorized Client Space View */
              <div className="space-y-6">
                {/* Workspace Switcher */}
                <div className="flex flex-wrap items-center gap-2">
                  {me.workspaces.map((item) => {
                    const active = item.workspace.id === selectedWorkspaceId;
                    return (
                      <button
                        key={item.workspace.id}
                        type="button"
                        onClick={() => setSelectedWorkspaceId(item.workspace.id)}
                        className={`px-3.5 py-2 rounded-xl border text-xs flex items-center space-x-2 transition-all ${
                          active
                            ? 'border-[#148b94] bg-[#148b94]/10 text-[#148b94] font-medium'
                            : cardClass
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{item.brand.name}</span>
                        <span className="text-[10px] font-mono opacity-70">{item.role}</span>
                      </button>
                    );
                  })}
                </div>

                {wsSummary && (
                  <div className="space-y-6">
                    {wsSummary.isEmergencyAccess && (
                      <div className="px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs flex items-center space-x-2">
                        <Shield className="w-4 h-4" />
                        <span>Supervised emergency read access is active and logged in the audit trail.</span>
                      </div>
                    )}

                    {/* North-Star Overview Bar */}
                    <div className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${cardClass}`}>
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono uppercase tracking-widest text-[#8a8479]">
                          {wsSummary.organization.name} · Private Space
                        </div>
                        <h2 className="font-serif text-2xl font-normal">{wsSummary.brand.name}</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => startMeeting(`${wsSummary.brand.name} Session`)}
                        className="px-3.5 py-2 rounded-xl border border-[#148b94]/40 text-[#148b94] hover:bg-[#148b94]/10 text-xs font-medium flex items-center space-x-1.5"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Start scoped video room</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      {/* What AGW needs from me — Requests & Versioned Approvals */}
                      <div className={`lg:col-span-2 p-5 rounded-2xl border space-y-4 ${cardClass}`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <FileCheck2 className="w-4 h-4 text-[#148b94]" />
                            <h3 className="text-sm font-medium">Requests &amp; Approvals</h3>
                          </div>
                          <span className="text-[10px] font-mono uppercase text-[#8a8479]">
                            {wsSummary.requests.length} total
                          </span>
                        </div>

                        {canCreateRequest && (
                          <form onSubmit={handleCreateRequest} className="p-3.5 rounded-xl border border-dashed border-[#8a8479]/30 space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input required placeholder="Request title (e.g. Review campaign brief)" value={newRequestTitle} onChange={(e) => setNewRequestTitle(e.target.value)} className={`px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                              <input placeholder="Deliverable label (optional)" value={newRequestFileLabel} onChange={(e) => setNewRequestFileLabel(e.target.value)} className={`px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                            </div>
                            <input placeholder="Description or what is needed" value={newRequestDesc} onChange={(e) => setNewRequestDesc(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                            <div className="flex items-center justify-between">
                              <select value={newRequestVisibility} onChange={(e) => setNewRequestVisibility(e.target.value as 'shared' | 'internal')} className={`px-2.5 py-1 rounded-lg border text-[11px] ${inputClass}`}>
                                <option value="shared">Shared with client</option>
                                <option value="internal">AGW internal only</option>
                              </select>
                              <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#148b94] text-white text-xs font-medium flex items-center space-x-1">
                                <Plus className="w-3 h-3" />
                                <span>Add request</span>
                              </button>
                            </div>
                          </form>
                        )}

                        {wsSummary.requests.length === 0 ? (
                          <p className="text-xs text-[#8a8479] py-4">No open requests yet.</p>
                        ) : (
                          <div className="space-y-3">
                            {wsSummary.requests.map((r) => (
                              <div key={r.id} className={`p-4 rounded-xl border space-y-2.5 ${isDark ? 'border-[#2e2a24] bg-[#141312]' : 'border-[#e6e0d4] bg-[#faf8f5]'}`}>
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="text-xs font-medium flex items-center space-x-2">
                                      <span>{r.title}</span>
                                      <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${r.visibility === 'internal' ? 'border-amber-500/30 text-amber-500' : 'border-[#148b94]/30 text-[#148b94]'}`}>
                                        {r.visibility === 'internal' ? 'Internal' : 'Shared'}
                                      </span>
                                    </div>
                                    {r.description && <p className="text-[11px] text-[#8a8479] mt-1">{r.description}</p>}
                                  </div>
                                  <span className="text-[10px] font-mono uppercase text-[#8a8479] whitespace-nowrap">
                                    {r.status.replace('_', ' ')}
                                  </span>
                                </div>

                                {r.versions.length > 0 && (
                                  <div className="text-[11px] font-mono text-[#8a8479]">
                                    Current version: v{r.versions[r.versions.length - 1].versionNumber} ({r.versions[r.versions.length - 1].label})
                                  </div>
                                )}

                                {r.approvals.length > 0 && (
                                  <div className="text-[11px] text-[#8a8479] border-t pt-2 border-[#8a8479]/15 space-y-1">
                                    {r.approvals.slice(0, 2).map((a) => (
                                      <div key={a.id} className="flex items-center justify-between">
                                        <span>
                                          v{a.versionNumber} · {a.decision === 'approved' ? 'Approved' : 'Changes requested'} by {a.approverName}
                                          {a.supersededByVersionId ? ' (superseded)' : ''}
                                        </span>
                                        <span className="font-mono text-[10px]">{new Date(a.decidedAt).toLocaleDateString()}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {canApproveRequest && r.visibility === 'shared' && r.status === 'awaiting_client' && (
                                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                                    <input
                                      placeholder="Optional approval comment"
                                      value={approvalComments[r.id] || ''}
                                      onChange={(e) => setApprovalComments((p) => ({ ...p, [r.id]: e.target.value }))}
                                      className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`}
                                    />
                                    <button type="button" onClick={() => handleApproveRequest(r, 'approved')} className="px-3 py-1.5 rounded-lg bg-[#148b94] text-white text-xs font-medium">
                                      Approve
                                    </button>
                                    <button type="button" onClick={() => handleApproveRequest(r, 'changes_requested')} className="px-3 py-1.5 rounded-lg border border-[#8a8479]/40 text-xs">
                                      Request changes
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Right Column: Projects & Announcements */}
                      <div className="space-y-6">
                        <div className={`p-5 rounded-2xl border space-y-3 ${cardClass}`}>
                          <h3 className="text-sm font-medium">Projects</h3>
                          {canCreateProject && (
                            <form onSubmit={handleCreateProject} className="space-y-2">
                              <input required placeholder="New project title" value={newProjectTitle} onChange={(e) => setNewProjectTitle(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                              <div className="flex gap-2">
                                <input placeholder="Type (e.g. campaign)" value={newProjectType} onChange={(e) => setNewProjectType(e.target.value)} className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                                <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#148b94] text-white text-xs">Add</button>
                              </div>
                            </form>
                          )}
                          {wsSummary.projects.length === 0 ? (
                            <p className="text-xs text-[#8a8479]">No projects added yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {wsSummary.projects.map((p) => (
                                <div key={p.id} className="text-xs border-b last:border-b-0 pb-2 last:pb-0 border-[#8a8479]/15">
                                  <div className="font-medium">{p.title}</div>
                                  <div className="text-[10px] font-mono uppercase text-[#8a8479]">{p.engagementType} · {p.status}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className={`p-5 rounded-2xl border space-y-3 ${cardClass}`}>
                          <div className="flex items-center space-x-2">
                            <Megaphone className="w-4 h-4 text-[#148b94]" />
                            <h3 className="text-sm font-medium">Announcements</h3>
                          </div>
                          {wsSummary.announcements.length === 0 ? (
                            <p className="text-xs text-[#8a8479]">No updates for this brand space.</p>
                          ) : (
                            <div className="space-y-3">
                              {wsSummary.announcements.map((a) => (
                                <div key={a.id} className="p-3 rounded-xl border border-[#8a8479]/20 space-y-2">
                                  <div className="text-xs font-medium">{a.title}</div>
                                  <p className="text-[11px] text-[#8a8479] whitespace-pre-wrap">{a.body}</p>
                                  <div className="text-[10px] font-mono text-[#8a8479]">
                                    {a.publishedByName} · {a.kind.replace('_', ' ')}
                                  </div>
                                  {a.replies.length > 0 && (
                                    <div className="border-t pt-2 border-[#8a8479]/15 space-y-1">
                                      {a.replies.map((rep) => (
                                        <div key={rep.id} className="text-[11px]">
                                          <span className="font-medium">{rep.authorName}:</span> {rep.content}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {canSendMessage && a.status === 'published' && (
                                    <div className="flex gap-1.5 pt-1">
                                      <input
                                        placeholder="Private reply to AGW..."
                                        value={replyDrafts[a.id] || ''}
                                        onChange={(e) => setReplyDrafts((p) => ({ ...p, [a.id]: e.target.value }))}
                                        className={`flex-1 px-2.5 py-1 rounded-lg border text-[11px] outline-none ${inputClass}`}
                                      />
                                      <button type="button" onClick={() => handleReplyAnnouncement(a.id)} className="px-2.5 py-1 rounded-lg bg-[#148b94] text-white">
                                        <Send className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* AGW Control Plane */}
        {!loading && me?.authenticated && activeTab === 'control' && isPlatformAdmin && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Organizations & Brands */}
            <div className={`p-5 rounded-2xl border space-y-4 ${cardClass}`}>
              <div className="flex items-center space-x-2">
                <Building2 className="w-4 h-4 text-[#148b94]" />
                <h2 className="text-sm font-medium">Organizations &amp; Brands</h2>
              </div>

              <form onSubmit={handleCreateOrgAndBrand} className="flex gap-2">
                <input required placeholder="New client organization" value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} className={`flex-1 px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#148b94] text-white text-xs font-medium">Create Org</button>
              </form>

              {adminOverview?.organizations.length ? (
                <form onSubmit={handleCreateBrand} className="space-y-2 p-3 rounded-xl border border-dashed border-[#8a8479]/30">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select value={newBrandOrgId} onChange={(e) => setNewBrandOrgId(e.target.value)} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                      {adminOverview.organizations.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                    <input required placeholder="New brand name" value={newBrandName} onChange={(e) => setNewBrandName(e.target.value)} className={`px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input type="checkbox" checked={assignCreator} onChange={(e) => setAssignCreator(e.target.checked)} />
                      <span>Explicitly assign me as account lead</span>
                    </label>
                    <button type="submit" className="px-3 py-1 rounded-lg bg-[#148b94] text-white text-xs">Create Brand Space</button>
                  </div>
                </form>
              ) : null}

              <div className="space-y-2">
                {(adminOverview?.workspaces || []).map((w) => (
                  <div key={w.id} className="p-3 rounded-xl border border-[#8a8479]/20 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-medium">{w.name}</div>
                      <div className="text-[10px] font-mono text-[#8a8479]">
                        {w.status} · {w.memberCount} members · {w.openRequestCount} open requests
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {me.platformCapabilities.includes('emergency_access:request') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (emgReason.trim().length >= 10) {
                              handleEmergencyAccess(w.id);
                            } else {
                              setError('Enter a reason (10+ characters) in the Emergency Access box below first.');
                            }
                          }}
                          className="text-[10px] px-2 py-1 rounded-lg border border-amber-500/40 text-amber-500"
                        >
                          Emergency read
                        </button>
                      )}
                      {me.platformCapabilities.includes('brand:manage') && w.status === 'active' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await portalApi.updateWorkspaceStatus(w.id, 'disabled');
                            await loadAdminData();
                          }}
                          className="p-1 text-[#8a8479] hover:text-red-500"
                          title="Disable space"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {me.platformCapabilities.includes('emergency_access:request') && (
                <input
                  placeholder="Emergency access reason (min 10 chars, logged to audit trail)"
                  value={emgReason}
                  onChange={(e) => setEmgReason(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`}
                />
              )}
            </div>

            {/* Invitations & Staff Assignment */}
            <div className={`p-5 rounded-2xl border space-y-4 ${cardClass}`}>
              <div className="flex items-center space-x-2">
                <UserPlus className="w-4 h-4 text-[#148b94]" />
                <h2 className="text-sm font-medium">Invitations &amp; Onboarding Review</h2>
              </div>

              <form onSubmit={handleCreateInvite} className="space-y-2">
                <input required type="email" placeholder="Recipient email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                <div className="grid grid-cols-2 gap-2">
                  <select value={inviteScope} onChange={(e) => {
                    const next = e.target.value as 'workspace' | 'platform';
                    setInviteScope(next);
                    if (next === 'platform') {
                      setInviteActorType('agw_staff');
                      setInviteRole('platform_admin');
                    } else {
                      setInviteActorType('client');
                      setInviteRole('client_admin');
                    }
                  }} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                    <option value="workspace">Brand Workspace</option>
                    {me.platformCapabilities.includes('staff:manage') && (
                      <option value="platform">AGW Platform Role</option>
                    )}
                  </select>
                  {inviteScope === 'workspace' && (
                    <select value={inviteTargetWs} onChange={(e) => setInviteTargetWs(e.target.value)} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                      {(adminOverview?.workspaces || []).map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {inviteScope === 'workspace' && (
                    <select value={inviteActorType} onChange={(e) => {
                      const t = e.target.value as 'client' | 'agw_staff';
                      setInviteActorType(t);
                      setInviteRole(t === 'client' ? 'client_admin' : 'account_lead');
                    }} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                      <option value="client">Client contact</option>
                      <option value="agw_staff">AGW staff</option>
                    </select>
                  )}
                  <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                    {inviteScope === 'platform' ? (
                      <>
                        <option value="platform_admin">Platform Admin</option>
                        <option value="announcements_manager">Announcements Manager</option>
                      </>
                    ) : inviteActorType === 'client' ? (
                      <>
                        <option value="client_admin">Client Admin</option>
                        <option value="client_approver">Approver</option>
                        <option value="client_collaborator">Collaborator</option>
                        <option value="client_readonly">Read-only</option>
                      </>
                    ) : (
                      <>
                        <option value="account_lead">Account Lead</option>
                        <option value="specialist">Specialist</option>
                        <option value="reviewer">Reviewer (Read-only)</option>
                      </>
                    )}
                  </select>
                </div>
                <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-[#148b94] text-white text-xs font-medium">
                  Generate single-use invite token
                </button>
              </form>

              {issuedInviteToken && (
                <div className="p-3 rounded-xl border border-[#148b94]/40 bg-[#148b94]/10 text-[11px] font-mono break-all">
                  Token (shown once): {issuedInviteToken}
                </div>
              )}

              {/* Onboarding Queue */}
              {(adminOverview?.onboardingRequests || []).filter((r) => r.status === 'pending').length > 0 && (
                <div className="border-t pt-3 border-[#8a8479]/20 space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#8a8479]">Pending Brand Requests</div>
                  {adminOverview!.onboardingRequests
                    .filter((r) => r.status === 'pending')
                    .map((r) => (
                      <div key={r.id} className="p-3 rounded-xl border border-[#8a8479]/20 text-xs space-y-1.5">
                        <div className="font-medium">{r.brandName} · {r.organizationName}</div>
                        <div className="text-[11px] text-[#8a8479]">{r.contactName} ({r.contactEmail})</div>
                        <div className="flex gap-2 pt-1">
                          <button type="button" onClick={async () => {
                            const res = await portalApi.reviewOnboarding(r.id, 'approve');
                            if (res.invitationToken) setIssuedInviteToken(res.invitationToken);
                            flash(`Approved ${r.brandName}.`);
                            await loadAdminData();
                          }} className="px-2.5 py-1 rounded-lg bg-[#148b94] text-white text-[11px]">Approve</button>
                          <button type="button" onClick={async () => {
                            await portalApi.reviewOnboarding(r.id, 'reject');
                            await loadAdminData();
                          }} className="px-2.5 py-1 rounded-lg border border-[#8a8479]/30 text-[11px]">Reject</button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Scoped Announcements Composer */}
            {me.platformCapabilities.includes('announcements:manage') && (
              <div className={`lg:col-span-2 p-5 rounded-2xl border space-y-4 ${cardClass}`}>
                <div className="flex items-center space-x-2">
                  <Megaphone className="w-4 h-4 text-[#148b94]" />
                  <h2 className="text-sm font-medium">Scoped Announcements</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input placeholder="Announcement title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className={`sm:col-span-2 px-3 py-1.5 rounded-lg border text-xs outline-none ${inputClass}`} />
                  <select value={annKind} onChange={(e) => setAnnKind(e.target.value as 'update' | 'service_notice')} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                    <option value="update">Update</option>
                    <option value="service_notice">Service Notice</option>
                  </select>
                </div>

                <textarea rows={3} placeholder="Message body (recipients never see other client brands)" value={annBody} onChange={(e) => setAnnBody(e.target.value)} className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputClass}`} />

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <select value={annAudienceType} onChange={(e) => {
                    setAnnAudienceType(e.target.value as AnnouncementAudienceType);
                    setAnnSelectedIds([]);
                    setAnnPreview(null);
                  }} className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputClass}`}>
                    <option value="selected_workspaces">Selected Brand Spaces</option>
                    {me.platformCapabilities.includes('announcements:all_brands') && (
                      <option value="all_active_brands">All Active Brands</option>
                    )}
                  </select>

                  <label className="flex items-center space-x-1.5">
                    <input type="checkbox" checked={annExpectsResponse} onChange={(e) => setAnnExpectsResponse(e.target.checked)} />
                    <span>Expects client response</span>
                  </label>
                </div>

                {annAudienceType === 'selected_workspaces' && (
                  <div className="flex flex-wrap gap-2">
                    {(adminOverview?.workspaces || []).filter((w) => w.status === 'active').map((w) => {
                      const checked = annSelectedIds.includes(w.id);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => {
                            setAnnSelectedIds((prev) => checked ? prev.filter((id) => id !== w.id) : [...prev, w.id]);
                            setAnnPreview(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-xs ${checked ? 'border-[#148b94] bg-[#148b94]/10 text-[#148b94]' : 'border-[#8a8479]/30 text-[#8a8479]'}`}
                        >
                          {w.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={handlePreviewAnnouncement} className="px-3 py-1.5 rounded-lg border border-[#148b94]/40 text-[#148b94] text-xs font-medium">
                    Preview Audience Count
                  </button>
                  {annPreview && (
                    <span className="text-xs font-mono text-[#8a8479]">
                      Will reach {annPreview.recipientCount} brand space(s)
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!annTitle.trim() || !annBody.trim() || !annPreview}
                    onClick={handlePublishAnnouncement}
                    className="px-4 py-1.5 rounded-lg bg-[#148b94] text-white text-xs font-medium disabled:opacity-40"
                  >
                    Publish Announcement
                  </button>
                </div>

                {adminAnnouncements.length > 0 && (
                  <div className="border-t pt-3 border-[#8a8479]/20 space-y-2">
                    {adminAnnouncements.map((a) => (
                      <div key={a.id} className="flex items-center justify-between text-xs p-2.5 rounded-lg border border-[#8a8479]/15">
                        <div>
                          <span className="font-medium">{a.title}</span>{' '}
                          <span className="text-[10px] font-mono text-[#8a8479]">
                            · {a.status} · {a.recipientCount} brands
                          </span>
                        </div>
                        {a.status === 'published' && (
                          <button type="button" onClick={async () => {
                            await portalApi.retractAnnouncement(a.id);
                            await loadAdminData();
                          }} className="text-[11px] text-red-500">Retract</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Audit Log */}
        {!loading && me?.authenticated && activeTab === 'audit' && me.platformCapabilities.includes('audit:read') && (
          <div className={`p-5 rounded-2xl border space-y-3 ${cardClass}`}>
            <div className="flex items-center space-x-2">
              <History className="w-4 h-4 text-[#148b94]" />
              <h2 className="text-sm font-medium">Privacy-Aware Audit Log</h2>
            </div>
            {auditEvents.length === 0 ? (
              <p className="text-xs text-[#8a8479]">No audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#8a8479]/15">
                {auditEvents.map((ev) => (
                  <div key={ev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                    <div>
                      <span className={`font-mono text-[10px] uppercase mr-2 ${ev.outcome === 'deny' ? 'text-red-500' : 'text-[#148b94]'}`}>
                        {ev.outcome}
                      </span>
                      <span className="font-medium">{ev.action}</span>
                      <span className="text-[#8a8479]"> — {ev.summary}</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#8a8479] whitespace-nowrap">
                      {ev.actorEmail || ev.actorId} · {new Date(ev.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
