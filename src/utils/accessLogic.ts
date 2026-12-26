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
  code:
    | 'mandatory_checklist'
    | 'pending_approvals'
    | 'residual_entitlements'
    | 'active_entitlements'
    | 'critical_assets';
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

export type RoleComparison = 'higher' | 'equal' | 'lower' | 'incomparable' | 'unknown';

/**
 * Simulated demo role directory. In production this must be replaced by
 * server-verified Microsoft Entra ID SSO claims and backend RBAC.
 */
export const DEMO_APPROVER_ROLES: Record<string, ApproverRole[]> = {
  'เอกชัย บุญมี': ['IT Security', 'เจ้าของระบบ'],
  'นพดล รัตนชัย': ['หัวหน้าสายงาน', 'เจ้าของระบบ'],
  'พิมพ์ลภัส ทรงธรรม': ['หัวหน้าสายงาน'],
  // Second IT Security approver so a 3-step chain can always use 3 different people.
  'สุดารัตน์ แก้วมณี': ['IT Security'],
};

/**
 * System-scoped permission catalog. Roles from different systems are never
 * compared directly, and unrecognized roles always fail-safe to manual review.
 */
export const SYSTEM_PERMISSION_CATALOG: Record<EnterpriseSystem, Record<string, number>> = {
  SharePoint: {
    'read only': 1,
    read: 1,
    viewer: 1,
    edit: 2,
    owner: 3,
  },
  OneDrive: {
    'read only': 1,
    read: 1,
    edit: 2,
    owner: 3,
  },
  Teams: {
    member: 1,
    owner: 2,
  },
  'Shared Mailbox': {
    'delegate read': 1,
    'full access': 2,
    'full access & send as': 3,
  },
  ERP: {
    'entry / viewer': 1,
    viewer: 1,
    'approver (ไม่เกิน 500,000 บาท)': 2,
  },
  'Power BI': {
    viewer: 1,
    'workspace admin': 2,
  },
  'Entra ID': {
    'group member': 1,
    'privileged group member': 2,
    'global breakglass': 3,
  },
  GitHub: {
    'write / maintainer': 1,
    'repository admin': 2,
  },
};

export function compareSystemRoles(
  system: EnterpriseSystem,
  targetCurrentRole: string,
  requestedRole: string
): RoleComparison {
  const catalog = SYSTEM_PERMISSION_CATALOG[system];
  if (!catalog) return 'unknown';

  const tgtKey = targetCurrentRole.trim().toLowerCase();
  const reqKey = requestedRole.trim().toLowerCase();

  if (tgtKey === reqKey) return 'equal';

  const tgtRank = catalog[tgtKey];
  const reqRank = catalog[reqKey];
  if (tgtRank === undefined || reqRank === undefined) {
    return 'unknown';
  }

  if (tgtRank > reqRank) return 'higher';
  if (tgtRank < reqRank) return 'lower';
  return 'incomparable';
}

export function getDemoApproverRoles(approverName: string): ApproverRole[] {
  return DEMO_APPROVER_ROLES[approverName] ?? [];
}

export function getActiveApprovalRole(request: ApprovalRequest): ApproverRole {
  if (request.approvalSteps && request.approvalSteps.length > 0) {
    const idx = Math.min(request.currentStepIndex ?? 0, request.approvalSteps.length - 1);
    return request.approvalSteps[idx].role;
  }
  return request.approverRole;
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
  if (request.toEmployeeName === approverName) {
    return {
      allowed: false,
      reason: 'ไม่อนุญาตให้ผู้รับสิทธิ์อนุมัติคำขอให้ตนเอง (Segregation of Duties)',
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
  if (request.approvalSteps?.some((step) => step.decidedBy === approverName)) {
    return {
      allowed: false,
      reason: 'ผู้อนุมัติคนเดียวกันพิจารณาได้เพียงขั้นเดียว (Segregation of Duties)',
    };
  }
  return { allowed: true };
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
 * and their successor using system-scoped permission catalogs.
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
      const comparison = compareSystemRoles(src.system, match.permissionRole, src.permissionRole);
      if (comparison === 'equal' || comparison === 'higher') {
        return {
          entitlement: src,
          category: 'already_granted',
          targetCurrentRole: match.permissionRole,
          recommendation:
            comparison === 'equal'
              ? 'ผู้รับช่วงต่อมีสิทธิ์เทียบเท่าอยู่แล้ว ไม่ต้องสร้างคำขอซ้ำ'
              : `ผู้รับช่วงต่อมีสิทธิ์ "${match.permissionRole}" ซึ่งสูงกว่า "${src.permissionRole}" อยู่แล้ว (ไม่ลดสิทธิ์)`,
        };
      }
      if (comparison === 'unknown' || comparison === 'incomparable') {
        return {
          entitlement: src,
          category: 'review_required',
          targetCurrentRole: match.permissionRole,
          recommendation: `ไม่สามารถเทียบสิทธิ์ "${match.permissionRole}" กับ "${src.permissionRole}" บนระบบ ${src.system} อัตโนมัติได้ — กรุณาให้เจ้าของระบบตรวจสอบ`,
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
 * For offboarding, ALL remaining active entitlements on the departing employee
 * (including standard read/member access) block closing until removed.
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
    const remainingActiveEnts = state.entitlements.filter(
      (e) => e.employeeId === targetCase.sourceEmployeeId
    );
    if (remainingActiveEnts.length > 0) {
      blockers.push({
        code: 'active_entitlements',
        label: `ยังมีสิทธิ์ที่ Active อยู่กับพนักงานลาออก ${remainingActiveEnts.length} รายการ`,
        detail: remainingActiveEnts
          .map((e) => `${e.system}: ${e.resourceName}`)
          .slice(0, 5)
          .join(', ') + (remainingActiveEnts.length > 5 ? ` และอีก ${remainingActiveEnts.length - 5} รายการ` : ''),
        count: remainingActiveEnts.length,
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
    // Prevent Privilege Accumulation on internal transfers too!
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

/**
 * Generates an honest, deterministic (non-AI) rule-based summary from current
 * workspace state — works offline and on static hosts like GitHub Pages.
 */
export function buildRuleBasedSummary(
  state: WorkspaceState,
  systems: EnterpriseSystem[]
): string {
  const risk = computeRiskSummary(state, systems);
  const lines: string[] = [
    `สรุปสถานะจากกฎในเครื่อง (ไม่ใช่คำตอบจาก AI)`,
    `• เคสที่ยังไม่ปิด: ${risk.pendingTransfers} เคส | คำขอรออนุมัติ: ${risk.pendingApprovals} รายการ`,
    `• สิทธิ์เสี่ยง/ตกค้าง: ${risk.highRiskResidual} รายการ | ทรัพย์สินไม่มีเจ้าของ: ${risk.orphanedAssets} รายการ`,
    '',
    'รายละเอียดเงื่อนไขบล็อกแยกตามเคส:',
  ];

  for (const c of state.cases.filter((x) => x.status !== 'completed')) {
    const src = state.employees.find((e) => e.id === c.sourceEmployeeId);
    const tgt = state.employees.find((e) => e.id === c.targetEmployeeId);
    const blockers = getCaseCompletionBlockers(state, c.id);
    const impacts = computeContinuityImpacts(state, c.sourceEmployeeId);
    lines.push(
      `• ${c.caseCode} (${src?.name ?? c.sourceEmployeeId} → ${tgt?.name ?? c.targetEmployeeId}): ติดเงื่อนไข ${blockers.length} ข้อ, จุดเสี่ยงหากปิดบัญชีทันที ${impacts.length} จุด`
    );
    for (const b of blockers) {
      lines.push(`  - ${b.label}`);
    }
  }

  const residualActive = state.entitlements.filter(
    (e) => e.riskFlag === 'residual' || e.riskFlag === 'excess'
  );
  if (residualActive.length > 0) {
    lines.push('', 'รายการสิทธิ์ที่ควรเร่งทบทวน/เพิกถอน:');
    for (const ent of residualActive.slice(0, 8)) {
      const owner = state.employees.find((e) => e.id === ent.employeeId);
      lines.push(
        `  - ${ent.system} · ${ent.resourceName} (${ent.permissionRole}) — ${owner?.name ?? ent.employeeId}`
      );
    }
  }

  return lines.join('\n');
}

/**
 * Neutralizes CSV cells against formula injection including leading whitespace
 * (e.g., "   =HYPERLINK(...)", "\t+1+1").
 */
export function neutralizeCsvCell(value: string): string {
  const str = String(value ?? '');
  const singleLine = str.replace(/\r?\n/g, ' ');
  const safe = /^\s*[=+\-@\t\r]/.test(singleLine) ? `'${singleLine}` : singleLine;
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

function releasePendingAsset(assets: OwnershipAsset[], assetId: string): OwnershipAsset[] {
  return assets.map((asset): OwnershipAsset =>
    asset.id === assetId && asset.status === 'transfer_pending'
      ? {
          ...asset,
          status: asset.currentOwnerId ? 'active' : 'orphaned',
          proposedOwnerId: undefined,
        }
      : asset
  );
}

function executeApprovedAccessChange(
  state: WorkspaceState,
  target: ApprovalRequest,
  timestamp: string
): { entitlements: AccessEntitlement[]; assets: OwnershipAsset[] } {
  let updatedEntitlements = state.entitlements;
  let updatedAssets = state.assets;

  // P1-1: Resolve target strictly by immutable targetEmployeeId (never by mutable display name).
  const targetEmp = target.targetEmployeeId
    ? state.employees.find((emp) => emp.id === target.targetEmployeeId)
    : undefined;

  if (target.actionType === 'revoke_access' && target.entitlementId) {
    updatedEntitlements = state.entitlements.filter((e) => e.id !== target.entitlementId);
  } else if (
    target.entitlementId &&
    (target.actionType === 'grant_edit' || target.actionType === 'transfer_access')
  ) {
    const sourceEnt = state.entitlements.find((e) => e.id === target.entitlementId);

    // 1. Annotate the source. Keep its riskFlag: the source still holds this access until revoked.
    updatedEntitlements = state.entitlements.map((e) =>
      e.id === target.entitlementId
        ? {
            ...e,
            remediationNote: targetEmp
              ? `ดำเนินการโอนสิทธิ์ตามคำขอ ${target.requestCode} ให้ ${targetEmp.name} (${targetEmp.id}) แล้ว`
              : `ไม่พบ targetEmployeeId สำหรับคำขอ ${target.requestCode} — ยังไม่ได้เพิ่มสิทธิ์ให้ผู้รับช่วงต่อ`,
          }
        : e
    );

    // 2. Grant/upgrade entitlement on successor using system-scoped catalog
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
        const comparison = compareSystemRoles(
          sourceEnt.system,
          existing.permissionRole,
          desiredRole
        );

        if (comparison === 'higher' || comparison === 'equal') {
          updatedEntitlements = updatedEntitlements.map((e, i) =>
            i === existingIdx
              ? {
                  ...existing,
                  riskFlag: 'normal',
                  lastUsed: timestamp.slice(0, 10),
                  remediationNote: `คงสิทธิ์ "${existing.permissionRole}" ไว้ (ครอบคลุมหรือสูงกว่า "${desiredRole}" ใน ${target.requestCode})`,
                }
              : e
          );
        } else if (comparison === 'unknown' || comparison === 'incomparable') {
          // Safe stop: do not overwrite existing role when comparison is ambiguous
          updatedEntitlements = updatedEntitlements.map((e, i) =>
            i === existingIdx
              ? {
                  ...existing,
                  remediationNote: `ต้องตรวจสอบด้วยตนเอง: ไม่สามารถเทียบ "${existing.permissionRole}" กับ "${desiredRole}" ในระบบ ${sourceEnt.system} (${target.requestCode})`,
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

  if (target.actionType === 'transfer_owner' && target.assetId && targetEmp) {
    updatedAssets = state.assets.map((asset): OwnershipAsset =>
      asset.id === target.assetId
        ? {
            ...asset,
            currentOwnerId: targetEmp.id,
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
 * Evaluates a single approval decision with MANDATORY fail-closed guardrails
 * (no opt-out flag), multi-step approval progression, and immutable ID-based execution.
 */
export function evaluateApprovalDecision(
  state: WorkspaceState,
  approvalId: string,
  decision: 'approved' | 'rejected',
  decidedBy: string,
  note: string,
  timestamp: string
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

  // Mandatory fail-closed authorization & SoD check
  const check = canApproverDecide(target, decidedBy);
  if (!check.allowed) {
    return {
      state,
      changed: false,
      stepped: false,
      error: check.reason,
    };
  }

  // Require immutable targetEmployeeId for transfer/grant/owner actions on approval
  if (
    decision === 'approved' &&
    target.actionType !== 'revoke_access' &&
    (!target.targetEmployeeId ||
      !state.employees.some((e) => e.id === target.targetEmployeeId))
  ) {
    return {
      state,
      changed: false,
      stepped: false,
      error: `คำขอ ${target.requestCode} ไม่มีรหัสพนักงานผู้รับช่วงต่อ (targetEmployeeId) ที่ถูกต้อง`,
    };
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
      : {
          entitlements: state.entitlements,
          assets:
            target.actionType === 'transfer_owner' && target.assetId
              ? releasePendingAsset(state.assets, target.assetId)
              : state.assets,
        };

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

export function isChecklistLocked(state: WorkspaceState, itemId: string): boolean {
  const item = state.checklists.find((i) => i.id === itemId);
  return state.cases.some((c) => c.id === item?.caseId && c.status === 'completed');
}

/**
 * Ticks or unticks a checklist item and records it in the audit log.
 * Items of a completed case are read-only.
 */
export function toggleChecklistItem(
  state: WorkspaceState,
  itemId: string,
  actor: string,
  timestamp: string
): { state: WorkspaceState; changed: boolean; error?: string } {
  const target = state.checklists.find((i) => i.id === itemId);
  if (!target) return { state, changed: false, error: 'ไม่พบรายการเช็กลิสต์' };
  if (isChecklistLocked(state, itemId)) {
    return { state, changed: false, error: 'เคสปิดแล้ว ไม่สามารถแก้ไขเช็กลิสต์ได้' };
  }

  const completed = !target.completed;
  const updated: ChecklistItem = {
    ...target,
    completed,
    completedAt: completed ? timestamp : undefined,
    evidenceStatus: completed ? target.evidenceStatus ?? 'pending' : undefined,
    verifiedAt: completed ? target.verifiedAt : undefined,
    verifiedBy: completed ? target.verifiedBy : undefined,
  };
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actor,
    actorRole: 'Demo Session',
    action: completed ? 'ทำเครื่องหมายเช็กลิสต์ว่าเสร็จ' : 'ยกเลิกเครื่องหมายเช็กลิสต์',
    category: 'checklist',
    system: 'Workflow',
    targetEmployee: target.assignee,
    detail:
      !completed && target.evidenceStatus === 'verified'
        ? `${target.title} — ยกเลิกการยืนยันหลักฐานด้วย`
        : target.title,
  };

  return {
    state: {
      ...state,
      checklists: state.checklists.map((i) => (i.id === itemId ? updated : i)),
      auditLogs: [entry, ...state.auditLogs],
    },
    changed: true,
  };
}

/**
 * Applies one decision to several requests, feeding each result into the next.
 */
export function evaluateBulkDecision(
  state: WorkspaceState,
  approvalIds: string[],
  decision: 'approved' | 'rejected',
  decidedBy: string,
  notes: Record<string, string>,
  timestamp: string
): { state: WorkspaceState; decided: number; skipped: number } {
  let next = state;
  let decided = 0;
  for (const id of approvalIds) {
    const result = evaluateApprovalDecision(
      next,
      id,
      decision,
      decidedBy,
      notes[id] ?? '',
      timestamp
    );
    if (result.changed) {
      next = result.state;
      decided += 1;
    }
  }
  return { state: next, decided, skipped: approvalIds.length - decided };
}

/**
 * Convenience wrapper enforcing the exact same mandatory guardrails.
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
