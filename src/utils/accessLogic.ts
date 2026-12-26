import type {
  AccessEntitlement,
  ApprovalRequest,
  ApprovalStep,
  ApproverRole,
  AuditLogEntry,
  ChecklistItem,
  Employee,
  EnterpriseSystem,
  OwnershipAsset,
  TransferActionType,
  WorkspaceState,
} from '../types';

export type PermissionDiffCategory =
  | 'transfer_recommended'
  | 'already_granted'
  | 'revoke_privileged'
  | 'review_required';

export interface PermissionComparisonRow {
  entitlement: AccessEntitlement;
  category: PermissionDiffCategory;
  targetCurrentRole: string | null;
  recommendation: string;
}

export interface RiskSummary {
  pendingTransfers: number;
  pendingApprovals: number;
  highRiskResidual: number;
  orphanedAssets: number;
  systemBreakdown: Array<{
    system: EnterpriseSystem;
    total: number;
    risky: number;
    orphanedAssets: number;
  }>;
}

export interface CaseBlocker {
  code: 'mandatory_checklist' | 'pending_approvals' | 'residual_entitlements' | 'critical_assets';
  label: string;
  detail: string;
  count: number;
}

export interface ContinuityImpact {
  id: string;
  system: EnterpriseSystem;
  severity: 'high' | 'medium';
  title: string;
  detail: string;
}

export interface ApprovalDecisionOutcome {
  state: WorkspaceState;
  changed: boolean;
  stepped: boolean;
  error?: string;
}

/**
 * Simulated demo role directory. In production this must be replaced by
 * server-verified Microsoft Entra ID SSO claims and backend RBAC.
 */
export const DEMO_APPROVER_ROLES: Record<string, ApproverRole[]> = {
  'เอกชัย บุญมี': ['IT Security', 'เจ้าของระบบ'],
  'นพดล รัตนชัย': ['หัวหน้าสายงาน', 'เจ้าของระบบ'],
  'พิมพ์ลภัส ทรงธรรม': ['หัวหน้าสายงาน'],
};

export function getDemoApproverRoles(approverName: string): ApproverRole[] {
  return DEMO_APPROVER_ROLES[approverName] ?? [];
}

export function canApproverDecide(
  request: ApprovalRequest,
  approverName: string
): { allowed: boolean; reason?: string } {
  if (request.status !== 'pending') {
    return { allowed: false, reason: 'คำขอนี้ถูกพิจารณาไปแล้ว' };
  }
  if (request.requestedBy && request.requestedBy === approverName) {
    return {
      allowed: false,
      reason: 'ไม่อนุญาตให้ผู้ยื่นคำขออนุมัติคำขอของตนเอง (Segregation of Duties)',
    };
  }
  const activeRole = getActiveApprovalRole(request);
  const roles = getDemoApproverRoles(approverName);
  // Fail-closed: unknown approver or empty role set is ALWAYS denied.
  if (roles.length === 0) {
    return {
      allowed: false,
      reason: `ไม่พบสิทธิ์บทบาทผู้อนุมัติสำหรับ "${approverName}" — ปฏิเสธโดยอัตโนมัติ (Fail-Closed)`,
    };
  }
  if (!roles.includes(activeRole)) {
    return {
      allowed: false,
      reason: `ขั้นตอนนี้ต้องพิจารณาโดย "${activeRole}" เท่านั้น`,
    };
  }
  return { allowed: true };
}

/**
 * Coarse permission rank used to prevent accidental privilege downgrades
 * when a successor already holds equal or higher access on the same resource.
 */
export function getPermissionRank(role: string): number {
  const normalized = role.toLowerCase();
  if (/(global|breakglass|workspace admin|repository admin|\badmin\b|\bowner\b)/.test(normalized)) {
    return 5;
  }
  if (/(approver|full access|send as)/.test(normalized)) {
    return 4;
  }
  if (/(edit|write|maintainer|member)/.test(normalized)) {
    return 3;
  }
  if (/(entry|contributor)/.test(normalized)) {
    return 2;
  }
  if (/(read|viewer|delegate read)/.test(normalized)) {
    return 1;
  }
  return 0;
}

export function getActiveApprovalRole(request: ApprovalRequest): ApproverRole {
  if (request.approvalSteps && request.approvalSteps.length > 0) {
    const idx = Math.min(request.currentStepIndex ?? 0, request.approvalSteps.length - 1);
    return request.approvalSteps[idx].role;
  }
  return request.approverRole;
}

export function buildApprovalSteps(
  riskLevel: 'high' | 'medium' | 'low',
  primaryRole: ApproverRole,
  actionType: TransferActionType
): ApprovalStep[] {
  let roles: ApproverRole[];
  if (actionType === 'revoke_access') {
    roles = ['IT Security'];
  } else if (riskLevel === 'high') {
    roles = ['หัวหน้าสายงาน', 'เจ้าของระบบ', 'IT Security'];
  } else if (actionType === 'transfer_owner' && riskLevel === 'medium') {
    roles = ['หัวหน้าสายงาน', 'เจ้าของระบบ'];
  } else {
    roles = [primaryRole];
  }
  return roles.map((role) => ({ role, status: 'pending' }));
}

export function hasDuplicatePendingApproval(
  approvals: ApprovalRequest[],
  params: {
    caseId: string;
    actionType: TransferActionType;
    entitlementId?: string;
    assetId?: string;
  }
): boolean {
  return approvals.some((a) => {
    if (a.status !== 'pending') return false;
    if (a.actionType !== params.actionType) return false;
    if (params.entitlementId && a.entitlementId === params.entitlementId) {
      return a.caseId === params.caseId || !params.caseId;
    }
    if (params.assetId && a.assetId === params.assetId) {
      return true;
    }
    return false;
  });
}

/**
 * Pure least-privilege comparison between an outgoing/transferring employee
 * and their successor. Never recommends auto-transferring admin or residual access.
 */
export function comparePermissions(
  sourceEntitlements: AccessEntitlement[],
  targetEntitlements: AccessEntitlement[]
): PermissionComparisonRow[] {
  return sourceEntitlements.map((src) => {
    const match = targetEntitlements.find(
      (t) =>
        t.system === src.system &&
        t.resourceName.toLowerCase() === src.resourceName.toLowerCase()
    );

    if (src.privilegeLevel === 'admin' || src.riskFlag === 'residual') {
      return {
        entitlement: src,
        category: 'revoke_privileged',
        targetCurrentRole: match?.permissionRole ?? null,
        recommendation:
          src.riskFlag === 'residual'
            ? 'เพิกถอนทันที ไม่โอนให้ผู้รับช่วงต่อ'
            : 'ห้ามโอนสิทธิ์ Admin อัตโนมัติ ต้องให้ IT Security และเจ้าของระบบพิจารณาแยก',
      };
    }

    if (match) {
      const sameName = match.permissionRole.toLowerCase() === src.permissionRole.toLowerCase();
      const srcRank = getPermissionRank(src.permissionRole);
      const tgtRank = getPermissionRank(match.permissionRole);
      if (sameName || (srcRank > 0 && tgtRank >= srcRank)) {
        return {
          entitlement: src,
          category: 'already_granted',
          targetCurrentRole: match.permissionRole,
          recommendation: sameName
            ? 'ผู้รับช่วงต่อมีสิทธิ์เทียบเท่าอยู่แล้ว ไม่ต้องสร้างคำขอซ้ำ'
            : `ผู้รับช่วงต่อมีสิทธิ์ "${match.permissionRole}" ซึ่งสูงกว่า "${src.permissionRole}" อยู่แล้ว (ไม่ลดสิทธิ์)`,
        };
      }
    }

    if (!src.transferable || src.riskFlag === 'excess' || src.privilegeLevel === 'elevated') {
      return {
        entitlement: src,
        category: 'review_required',
        targetCurrentRole: match?.permissionRole ?? null,
        recommendation: match
          ? `ผู้รับช่วงต่อมีสิทธิ์ "${match.permissionRole}" ต้องให้เจ้าของระบบอนุมัติปรับเป็น "${src.permissionRole}"`
          : 'สิทธิ์ระดับสูงกว่าปกติ ต้องผ่านการอนุมัติจากเจ้าของระบบ',
      };
    }

    return {
      entitlement: src,
      category: 'transfer_recommended',
      targetCurrentRole: match?.permissionRole ?? null,
      recommendation: match
        ? `แนะนำปรับสิทธิ์จาก "${match.permissionRole}" เป็น "${src.permissionRole}"`
        : `แนะนำโอนสิทธิ์ "${src.permissionRole}" เพื่อความต่อเนื่องของงาน`,
    };
  });
}

export function computeRiskSummary(
  state: WorkspaceState,
  systems: EnterpriseSystem[]
): RiskSummary {
  const pendingTransfers = state.cases.filter((c) => c.status !== 'completed').length;
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending').length;
  const highRiskResidual = state.entitlements.filter(
    (e) =>
      e.riskFlag === 'residual' ||
      e.riskFlag === 'excess' ||
      (e.privilegeLevel === 'admin' && e.riskFlag !== 'normal')
  ).length;
  const orphanedAssets = state.assets.filter(
    (a) => a.status === 'orphaned' || a.currentOwnerId === null
  ).length;

  const systemBreakdown = systems.map((system) => {
    const sysEnts = state.entitlements.filter((e) => e.system === system);
    const risky = sysEnts.filter(
      (e) => e.riskFlag !== 'normal' || e.privilegeLevel === 'admin'
    ).length;
    const orphaned = state.assets.filter(
      (a) => a.system === system && (a.status === 'orphaned' || a.status === 'transfer_pending')
    ).length;
    return {
      system,
      total: sysEnts.length,
      risky,
      orphanedAssets: orphaned,
    };
  });

  return {
    pendingTransfers,
    pendingApprovals,
    highRiskResidual,
    orphanedAssets,
    systemBreakdown,
  };
}

export function computeChecklistProgress(items: ChecklistItem[]): {
  total: number;
  completed: number;
  percent: number;
  mandatoryRemaining: number;
} {
  const total = items.length;
  const completed = items.filter((i) => i.completed).length;
  const mandatoryRemaining = items.filter((i) => i.mandatory && !i.completed).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, percent, mandatoryRemaining };
}

/**
 * Evaluates all mandatory conditions before an offboarding or transfer case
 * can be marked completed / deprovisioned.
 */
export function getCaseCompletionBlockers(
  state: WorkspaceState,
  caseId: string
): CaseBlocker[] {
  const targetCase = state.cases.find((c) => c.id === caseId);
  if (!targetCase) {
    return [
      {
        code: 'mandatory_checklist',
        label: 'ไม่พบเคสที่ต้องการปิด',
        detail: 'ไม่พบข้อมูลเคสในระบบ',
        count: 1,
      },
    ];
  }

  const blockers: CaseBlocker[] = [];
  const srcEmp = state.employees.find((e) => e.id === targetCase.sourceEmployeeId);

  const checklistItems = state.checklists.filter((i) => i.caseId === caseId);
  const progress = computeChecklistProgress(checklistItems);
  if (progress.mandatoryRemaining > 0) {
    blockers.push({
      code: 'mandatory_checklist',
      label: `รายการเช็กลิสต์บังคับยังไม่ครบ ${progress.mandatoryRemaining} รายการ`,
      detail: 'ต้องดำเนินการและติ๊กยืนยันงานบังคับครบทุกกลุ่ม (HR, IT Admin, หัวหน้างาน, Security)',
      count: progress.mandatoryRemaining,
    });
  }

  const unverifiedMandatory = checklistItems.filter(
    (i) => i.mandatory && i.completed && i.evidenceStatus !== 'verified'
  );
  if (unverifiedMandatory.length > 0) {
    blockers.push({
      code: 'mandatory_checklist',
      label: `รายการบังคับที่ยังไม่มีหลักฐานยืนยัน ${unverifiedMandatory.length} รายการ`,
      detail: 'กรุณาแนบและยืนยันหลักฐาน (Evidence) สำหรับงานบังคับทุกข้อก่อนปิดเคส',
      count: unverifiedMandatory.length,
    });
  }

  const pendingApprovals = state.approvals.filter(
    (a) => a.caseId === caseId && a.status === 'pending'
  );
  if (pendingApprovals.length > 0) {
    blockers.push({
      code: 'pending_approvals',
      label: `ยังมีคำขอรออนุมัติค้างอยู่ ${pendingApprovals.length} รายการ`,
      detail: pendingApprovals.map((a) => a.requestCode).join(', '),
      count: pendingApprovals.length,
    });
  }

  if (targetCase.caseType === 'offboarding') {
    const unresolvedRiskEnts = state.entitlements.filter(
      (e) =>
        e.employeeId === targetCase.sourceEmployeeId &&
        (e.riskFlag === 'residual' || e.riskFlag === 'excess' || e.privilegeLevel === 'admin')
    );
    if (unresolvedRiskEnts.length > 0) {
      blockers.push({
        code: 'residual_entitlements',
        label: `ยังมีสิทธิ์ระดับสูง/ตกค้างของพนักงานเดิม ${unresolvedRiskEnts.length} รายการ`,
        detail: unresolvedRiskEnts.map((e) => e.resourceName).join(', '),
        count: unresolvedRiskEnts.length,
      });
    }

    const criticalAssets = state.assets.filter(
      (a) =>
        a.criticality === 'high' &&
        (a.currentOwnerId === targetCase.sourceEmployeeId ||
          (a.status === 'orphaned' && srcEmp && a.previousOwnerName === srcEmp.name))
    );
    if (criticalAssets.length > 0) {
      blockers.push({
        code: 'critical_assets',
        label: `ยังมีทรัพย์สินสำคัญที่ไม่ได้โอนเจ้าของ ${criticalAssets.length} รายการ`,
        detail: criticalAssets.map((a) => a.name).join(', '),
        count: criticalAssets.length,
      });
    }
  } else {
    // P1-3: Prevent Privilege Accumulation on internal transfers too!
    const residualTransferEnts = state.entitlements.filter(
      (e) =>
        e.employeeId === targetCase.sourceEmployeeId &&
        (e.riskFlag === 'residual' || e.riskFlag === 'excess')
    );
    if (residualTransferEnts.length > 0) {
      blockers.push({
        code: 'residual_entitlements',
        label: `ยังมีสิทธิ์เดิมเกินความจำเป็นหลังย้ายแผนก ${residualTransferEnts.length} รายการ`,
        detail: residualTransferEnts.map((e) => e.resourceName).join(', '),
        count: residualTransferEnts.length,
      });
    }

    const orphanedBySource = state.assets.filter(
      (a) => a.status === 'orphaned' && srcEmp && a.previousOwnerName === srcEmp.name
    );
    if (orphanedBySource.length > 0) {
      blockers.push({
        code: 'critical_assets',
        label: `ยังมีทรัพย์สินไม่มีเจ้าของ ${orphanedBySource.length} รายการ`,
        detail: orphanedBySource.map((a) => a.name).join(', '),
        count: orphanedBySource.length,
      });
    }
  }

  return blockers;
}

/**
 * Business Continuity Impact Analysis — flags what stops working if the
 * departing/transferring employee's account is disabled immediately.
 */
export function computeContinuityImpacts(
  state: WorkspaceState,
  sourceEmployeeId: string
): ContinuityImpact[] {
  const impacts: ContinuityImpact[] = [];

  const ownedAssets = state.assets.filter(
    (a) => a.currentOwnerId === sourceEmployeeId && a.status !== 'transferred'
  );
  for (const asset of ownedAssets) {
    impacts.push({
      id: `imp-asset-${asset.id}`,
      system: asset.system,
      severity: asset.criticality === 'high' ? 'high' : 'medium',
      title: `${asset.name} ไม่มีผู้ดูแลหลัก`,
      detail: asset.impactNote,
    });
  }

  const criticalEnts = state.entitlements.filter(
    (e) =>
      e.employeeId === sourceEmployeeId &&
      (e.privilegeLevel === 'admin' ||
        e.privilegeLevel === 'elevated' ||
        e.riskFlag === 'orphaned')
  );
  for (const ent of criticalEnts) {
    if (ent.system === 'ERP') {
      impacts.push({
        id: `imp-ent-${ent.id}`,
        system: ent.system,
        severity: 'high',
        title: `กระบวนการอนุมัติ ${ent.resourceName} อาจหยุดชะงัก`,
        detail: ent.businessContext,
      });
    } else if (ent.system === 'GitHub') {
      impacts.push({
        id: `imp-ent-${ent.id}`,
        system: ent.system,
        severity: 'high',
        title: `Repository ${ent.resourceName} ขาด Maintainer/Admin`,
        detail: ent.businessContext,
      });
    } else if (ent.riskFlag === 'residual') {
      impacts.push({
        id: `imp-ent-${ent.id}`,
        system: ent.system,
        severity: 'high',
        title: `พบสิทธิ์ตกค้างเสี่ยงสูง: ${ent.resourceName}`,
        detail: ent.businessContext,
      });
    }
  }

  return impacts;
}

export function neutralizeCsvCell(value: string): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildAuditCsv(logs: AuditLogEntry[]): string {
  const headers = [
    'Timestamp',
    'Actor',
    'Role',
    'Action',
    'System',
    'Target Employee',
    'Detail',
  ];
  const rows = logs.map((l) =>
    [
      l.timestamp,
      l.actor,
      l.actorRole,
      l.action,
      l.system,
      l.targetEmployee,
      l.detail,
    ]
      .map(neutralizeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function filterEmployees(
  employees: Employee[],
  query: string,
  statusFilter: string,
  deptFilter: string
): Employee[] {
  const q = query.trim().toLowerCase();
  return employees.filter((emp) => {
    if (statusFilter !== 'all' && emp.status !== statusFilter) return false;
    if (deptFilter !== 'all' && emp.department !== deptFilter) return false;
    if (!q) return true;
    return (
      emp.name.toLowerCase().includes(q) ||
      emp.nameEn.toLowerCase().includes(q) ||
      emp.email.toLowerCase().includes(q) ||
      emp.employeeCode.toLowerCase().includes(q) ||
      emp.role.toLowerCase().includes(q) ||
      emp.department.toLowerCase().includes(q)
    );
  });
}

function executeApprovedAccessChange(
  state: WorkspaceState,
  target: ApprovalRequest,
  timestamp: string
): { entitlements: AccessEntitlement[]; assets: OwnershipAsset[] } {
  let updatedEntitlements = state.entitlements;
  let updatedAssets = state.assets;

  if (target.actionType === 'revoke_access' && target.entitlementId) {
    updatedEntitlements = state.entitlements.filter((e) => e.id !== target.entitlementId);
  } else if (
    target.entitlementId &&
    (target.actionType === 'grant_edit' || target.actionType === 'transfer_access')
  ) {
    const sourceEnt = state.entitlements.find((e) => e.id === target.entitlementId);
    const targetEmp = state.employees.find((emp) => emp.name === target.toEmployeeName);

    // 1. Mark source entitlement as reviewed/transferred
    updatedEntitlements = state.entitlements.map((e) =>
      e.id === target.entitlementId
        ? {
            ...e,
            riskFlag: 'normal',
            remediationNote: `ดำเนินการโอนสิทธิ์ตามคำขอ ${target.requestCode} ให้ ${target.toEmployeeName} แล้ว`,
          }
        : e
    );

    // 2. Actually grant/upgrade the entitlement on the successor employee in demo state
    if (sourceEnt && targetEmp) {
      const desiredRole = target.requestedRole?.trim() || sourceEnt.permissionRole;
      const existingIdx = updatedEntitlements.findIndex(
        (e) =>
          e.employeeId === targetEmp.id &&
          e.system === sourceEnt.system &&
          e.resourceName.toLowerCase() === sourceEnt.resourceName.toLowerCase()
      );

      if (existingIdx >= 0) {
        const existing = updatedEntitlements[existingIdx];
        const existingRank = getPermissionRank(existing.permissionRole);
        const desiredRank = getPermissionRank(desiredRole);
        // P1-1: Never accidentally downgrade an existing higher-privilege role.
        if (desiredRank > 0 && existingRank > desiredRank) {
          updatedEntitlements = updatedEntitlements.map((e, i) =>
            i === existingIdx
              ? {
                  ...existing,
                  riskFlag: 'normal',
                  lastUsed: timestamp.slice(0, 10),
                  remediationNote: `คงสิทธิ์ "${existing.permissionRole}" ไว้ (สูงกว่า "${desiredRole}" ที่ขอใน ${target.requestCode})`,
                }
              : e
          );
        } else {
          updatedEntitlements = updatedEntitlements.map((e, i) =>
            i === existingIdx
              ? {
                  ...existing,
                  permissionRole: desiredRole,
                  privilegeLevel: sourceEnt.privilegeLevel,
                  riskFlag: 'normal',
                  lastUsed: timestamp.slice(0, 10),
                  remediationNote: `ปรับสิทธิ์ตามคำขอ ${target.requestCode} จาก ${existing.permissionRole} เป็น ${desiredRole}`,
                }
              : e
          );
        }
      } else {
        const grantedEnt: AccessEntitlement = {
          id: `ent-grant-${target.requestCode}-${targetEmp.id}`,
          employeeId: targetEmp.id,
          system: sourceEnt.system,
          resourceName: sourceEnt.resourceName,
          permissionRole: desiredRole,
          privilegeLevel: sourceEnt.privilegeLevel,
          riskFlag: 'normal',
          businessContext: sourceEnt.businessContext,
          lastUsed: timestamp.slice(0, 10),
          systemOwner: sourceEnt.systemOwner,
          transferable: sourceEnt.transferable,
          remediationNote: `ได้รับสิทธิ์จากการอนุมัติคำขอ ${target.requestCode} แทน ${target.fromEmployeeName}`,
        };
        updatedEntitlements = [grantedEnt, ...updatedEntitlements];
      }
    }
  }

  if (target.actionType === 'transfer_owner' && target.assetId) {
    const targetEmp = state.employees.find((emp) => emp.name === target.toEmployeeName);
    updatedAssets = state.assets.map((asset): OwnershipAsset =>
      asset.id === target.assetId
        ? {
            ...asset,
            currentOwnerId: targetEmp?.id ?? asset.currentOwnerId,
            previousOwnerName: target.fromEmployeeName,
            status: 'transferred',
            proposedOwnerId: undefined,
            lastModified: timestamp.slice(0, 10),
          }
        : asset
    );
  }

  return { entitlements: updatedEntitlements, assets: updatedAssets };
}

/**
 * Evaluates a single approval decision with optional self-approval & role guardrails,
 * multi-step approval progression, and real entitlement/asset updates on final approval.
 */
export function evaluateApprovalDecision(
  state: WorkspaceState,
  approvalId: string,
  decision: 'approved' | 'rejected',
  decidedBy: string,
  note: string,
  timestamp: string,
  options?: { enforceGuardrails?: boolean }
): ApprovalDecisionOutcome {
  const target = state.approvals.find((a) => a.id === approvalId);
  if (!target || target.status !== 'pending') {
    return {
      state,
      changed: false,
      stepped: false,
      error: 'ไม่พบคำขอหรือคำขอนี้ถูกพิจารณาไปแล้ว',
    };
  }

  if (options?.enforceGuardrails) {
    const check = canApproverDecide(target, decidedBy);
    if (!check.allowed) {
      return {
        state,
        changed: false,
        stepped: false,
        error: check.reason,
      };
    }
  }

  const trimmedNote =
    note.trim() ||
    (decision === 'approved' ? 'อนุมัติตามนโยบาย Least Privilege' : 'ปฏิเสธคำขอ');
  const activeRole = getActiveApprovalRole(target);
  const steps = target.approvalSteps;
  const currentIdx = target.currentStepIndex ?? 0;

  // Multi-step approval chain progression (non-final approval)
  if (
    decision === 'approved' &&
    steps &&
    steps.length > 0 &&
    currentIdx < steps.length - 1
  ) {
    const updatedSteps = steps.map((step, i) =>
      i === currentIdx
        ? {
            ...step,
            status: 'approved' as const,
            decidedBy,
            decidedAt: timestamp,
            note: trimmedNote,
          }
        : step
    );
    const nextIdx = currentIdx + 1;
    const nextRole = updatedSteps[nextIdx].role;

    const updatedApprovals = state.approvals.map((a) =>
      a.id === approvalId
        ? {
            ...a,
            approvalSteps: updatedSteps,
            currentStepIndex: nextIdx,
            approverRole: nextRole,
            decisionNote: `ขั้นที่ ${currentIdx + 1}/${steps.length} (${activeRole}): ${trimmedNote}`,
          }
        : a
    );

    const stepAudit: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp,
      actor: decidedBy,
      actorRole: activeRole,
      action: `อนุมัติขั้นที่ ${currentIdx + 1}/${steps.length} (${target.requestCode})`,
      category: 'approval',
      system: target.system,
      targetEmployee: target.toEmployeeName,
      detail: `${target.itemName} — ส่งต่อให้ "${nextRole}" พิจารณาในขั้นถัดไป`,
    };

    return {
      state: {
        ...state,
        approvals: updatedApprovals,
        auditLogs: [stepAudit, ...state.auditLogs],
      },
      changed: true,
      stepped: true,
    };
  }

  // Final decision (single-step OR last step OR rejection)
  const finalSteps = steps
    ? steps.map((step, i) =>
        i === currentIdx
          ? {
              ...step,
              status: decision,
              decidedBy,
              decidedAt: timestamp,
              note: trimmedNote,
            }
          : step
      )
    : undefined;

  const updatedApprovals: ApprovalRequest[] = state.approvals.map((a) =>
    a.id === approvalId
      ? {
          ...a,
          status: decision,
          decidedAt: timestamp,
          decidedBy,
          decisionNote: trimmedNote,
          approvalSteps: finalSteps,
        }
      : a
  );

  const applied =
    decision === 'approved'
      ? executeApprovedAccessChange(state, target, timestamp)
      : { entitlements: state.entitlements, assets: state.assets };

  const newAudit: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actor: decidedBy,
    actorRole: activeRole,
    action:
      decision === 'approved'
        ? `อนุมัติคำขอ ${target.requestCode}`
        : `ปฏิเสธคำขอ ${target.requestCode}`,
    category:
      target.actionType === 'revoke_access' && decision === 'approved'
        ? 'revoke'
        : 'approval',
    system: target.system,
    targetEmployee: target.toEmployeeName,
    detail: `${target.itemName} (${target.permissionDetail})${
      decision === 'approved' &&
      (target.actionType === 'grant_edit' || target.actionType === 'transfer_access')
        ? ' — อัปเดตสิทธิ์ให้ผู้รับช่วงต่อแล้ว'
        : ''
    }${note.trim() ? ` — หมายเหตุ: ${note.trim()}` : ''}`,
  };

  return {
    state: {
      ...state,
      approvals: updatedApprovals,
      entitlements: applied.entitlements,
      assets: applied.assets,
      auditLogs: [newAudit, ...state.auditLogs],
    },
    changed: true,
    stepped: false,
  };
}

/**
 * Backward-compatible wrapper returning the updated WorkspaceState directly.
 */
export function applyApprovalDecision(
  state: WorkspaceState,
  approvalId: string,
  decision: 'approved' | 'rejected',
  decidedBy: string,
  note: string,
  timestamp: string
): WorkspaceState {
  return evaluateApprovalDecision(
    state,
    approvalId,
    decision,
    decidedBy,
    note,
    timestamp
  ).state;
}

export function formatCurrentTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
