export type OrganizationRole = 'owner' | 'admin' | 'member' | 'viewer';

export type DocumentStatus = 'uploaded' | 'processing' | 'indexed' | 'failed';

export type ConnectedSourceType =
  | 'manual_upload'
  | 'mycelium_graph'
  | 'notion'
  | 'google_drive'
  | 'slack'
  | 'custom';

export type ConnectedSourceStatus = 'active' | 'pending_setup' | 'error' | 'disabled';

export type ProjectStatus =
  | 'planning'
  | 'active'
  | 'at_risk'
  | 'on_hold'
  | 'completed'
  | 'archived';

export type DecisionStatus = 'proposed' | 'approved' | 'superseded' | 'reverted';

export type ProcessStatus = 'draft' | 'active' | 'deprecated';

export type EvidenceClassification = 'sourced' | 'inferred' | 'missing';

export interface Profile {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  jobTitle: string | null;
  department: string | null;
  onboardingCompleted: boolean;
  defaultOrganizationId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  companySize: string | null;
  industry: string | null;
  onboardingMetadata: Record<string, unknown>;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationRole;
  department: string | null;
  joinedAt: string;
}

export interface DocumentRecord {
  id: string;
  organizationId: string;
  sourceId: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storagePath: string;
  category: string | null;
  tags: string[];
  status: DocumentStatus;
  processingError: string | null;
  chunkCount: number;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CitationReference {
  documentId: string;
  documentTitle: string;
  chunkId: string | null;
  excerpt: string;
  relevanceScore?: number;
  canOpenDocument: boolean;
}

export interface StructuredAssistantClaim {
  classification: EvidenceClassification;
  statement: string;
  citations: CitationReference[];
}

export interface ProjectRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string | null;
  description: string | null;
  status: ProjectStatus;
  ownerId: string | null;
  startDate: string | null;
  targetDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecisionRecord {
  id: string;
  organizationId: string;
  projectId: string | null;
  title: string;
  description: string;
  decisionDate: string;
  ownerId: string | null;
  rationale: string;
  expectedOutcome: string | null;
  status: DecisionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessRecord {
  id: string;
  organizationId: string;
  title: string;
  category: string;
  summary: string;
  steps: string[];
  ownerId: string | null;
  status: ProcessStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}
