export type NavSection =
  | 'dashboard'
  | 'employees'
  | 'discovery'
  | 'ownership'
  | 'mapping'
  | 'approvals'
  | 'checklist'
  | 'assistant'
  | 'audit';

export type EnterpriseSystem =
  | 'SharePoint'
  | 'OneDrive'
  | 'Teams'
  | 'Shared Mailbox'
  | 'ERP'
  | 'Power BI'
  | 'Entra ID'
  | 'GitHub';

export type EmployeeStatus = 'active' | 'offboarding' | 'transferring' | 'onboarding' | 'deprovisioned';

export type PrivilegeLevel = 'standard' | 'elevated' | 'admin';

export type EntitlementRisk = 'normal' | 'residual' | 'excess' | 'orphaned';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type ApproverRole = 'หัวหน้าสายงาน' | 'เจ้าของระบบ' | 'IT Security';

export type TransferActionType =
  | 'transfer_access'
  | 'grant_edit'
  | 'revoke_access'
  | 'transfer_owner';

export type ChecklistGroup = 'HR' | 'IT Admin' | 'หัวหน้างาน' | 'Security';

export interface Employee {
  id: string;
  employeeCode: string;
  name: string;
  nameEn: string;
  email: string;
  department: string;
  role: string;
  managerName: string;
  status: EmployeeStatus;
  effectiveDate?: string;
  avatarUrl?: string;
  initials: string;
  location: string;
  lastActive: string;
}

export interface AccessEntitlement {
  id: string;
  employeeId: string;
  system: EnterpriseSystem;
  resourceName: string;
  permissionRole: string;
  privilegeLevel: PrivilegeLevel;
  riskFlag: EntitlementRisk;
  businessContext: string;
  lastUsed: string;
  systemOwner: string;
  transferable: boolean;
  remediationNote?: string;
}

export interface OwnershipAsset {
  id: string;
  system: EnterpriseSystem;
  name: string;
  assetType: string;
  currentOwnerId: string | null;
  previousOwnerName?: string;
  department: string;
  criticality: 'high' | 'medium' | 'low';
  impactNote: string;
  status: 'active' | 'orphaned' | 'transfer_pending' | 'transferred';
  proposedOwnerId?: string;
  lastModified: string;
}

export interface TransferCase {
  id: string;
  caseCode: string;
  caseType: 'offboarding' | 'internal_transfer';
  sourceEmployeeId: string;
  targetEmployeeId: string;
  department: string;
  effectiveDate: string;
  currentStage: 1 | 2 | 3 | 4 | 5 | 6;
  status: 'in_progress' | 'awaiting_approval' | 'completed';
  riskLevel: 'high' | 'medium' | 'low';
  summary: string;
  createdAt: string;
}

export interface ApprovalStep {
  role: ApproverRole;
  status: ApprovalStatus;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export interface ApprovalRequest {
  id: string;
  requestCode: string;
  caseId: string;
  actionType: TransferActionType;
  system: EnterpriseSystem;
  itemName: string;
  fromEmployeeName: string;
  toEmployeeName: string;
  permissionDetail: string;
  riskLevel: 'high' | 'medium' | 'low';
  approverRole: ApproverRole;
  justification: string;
  status: ApprovalStatus;
  requestedAt: string;
  requestedBy?: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
  entitlementId?: string;
  assetId?: string;
  sourceEmployeeId?: string;
  targetEmployeeId?: string | null;
  requestedRole?: string;
  approvalSteps?: ApprovalStep[];
  currentStepIndex?: number;
}

export interface ChecklistItem {
  id: string;
  caseId: string;
  stage: 1 | 2 | 3 | 4 | 5 | 6;
  group: ChecklistGroup;
  title: string;
  description: string;
  assignee: string;
  dueDate: string;
  mandatory: boolean;
  completed: boolean;
  completedAt?: string;
  evidenceStatus?: 'pending' | 'verified' | 'rejected';
  evidenceNote?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: string;
  action: string;
  category: 'approval' | 'transfer' | 'revoke' | 'checklist' | 'ai_analysis' | 'system';
  system: EnterpriseSystem | 'Workflow';
  targetEmployee: string;
  detail: string;
}

export interface AiAnalysisResult {
  summary: string;
  riskLevel: string;
  impactAnalysis: string[];
  revokeImmediately: string[];
  recommendedTransfers: string[];
  checklistSuggestions: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  model?: string;
}

export interface WorkspaceState {
  employees: Employee[];
  entitlements: AccessEntitlement[];
  assets: OwnershipAsset[];
  cases: TransferCase[];
  approvals: ApprovalRequest[];
  checklists: ChecklistItem[];
  auditLogs: AuditLogEntry[];
}
