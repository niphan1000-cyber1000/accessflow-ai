import type {
  AccessEntitlement,
  ApprovalRequest,
  AuditLogEntry,
  ChecklistItem,
  Employee,
  EnterpriseSystem,
  OwnershipAsset,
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

    if (match && match.permissionRole.toLowerCase() === src.permissionRole.toLowerCase()) {
      return {
        entitlement: src,
        category: 'already_granted',
        targetCurrentRole: match.permissionRole,
        recommendation: 'ผู้รับช่วงต่อมีสิทธิ์เทียบเท่าอยู่แล้ว ไม่ต้องสร้างคำขอซ้ำ',
      };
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

export function applyApprovalDecision(
  state: WorkspaceState,
  approvalId: string,
  decision: 'approved' | 'rejected',
  decidedBy: string,
  note: string,
  timestamp: string
): WorkspaceState {
  const target = state.approvals.find((a) => a.id === approvalId);
  if (!target || target.status !== 'pending') return state;

  const updatedApprovals: ApprovalRequest[] = state.approvals.map((a) =>
    a.id === approvalId
      ? {
          ...a,
          status: decision,
          decidedAt: timestamp,
          decidedBy,
          decisionNote: note.trim() || (decision === 'approved' ? 'อนุมัติตามนโยบาย Least Privilege' : 'ปฏิเสธคำขอ'),
        }
      : a
  );

  let updatedEntitlements = state.entitlements;
  let updatedAssets = state.assets;

  if (decision === 'approved') {
    if (target.actionType === 'revoke_access' && target.entitlementId) {
      updatedEntitlements = state.entitlements.filter((e) => e.id !== target.entitlementId);
    } else if (target.entitlementId && (target.actionType === 'grant_edit' || target.actionType === 'transfer_access')) {
      updatedEntitlements = state.entitlements.map((e) =>
        e.id === target.entitlementId
          ? { ...e, riskFlag: 'normal', remediationNote: `ดำเนินการตามคำขอ ${target.requestCode} แล้ว` }
          : e
      );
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
            }
          : asset
      );
    }
  }

  const newAudit: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actor: decidedBy,
    actorRole: target.approverRole,
    action: decision === 'approved' ? `อนุมัติคำขอ ${target.requestCode}` : `ปฏิเสธคำขอ ${target.requestCode}`,
    category: target.actionType === 'revoke_access' && decision === 'approved' ? 'revoke' : 'approval',
    system: target.system,
    targetEmployee: target.toEmployeeName,
    detail: `${target.itemName} (${target.permissionDetail})${note.trim() ? ` — หมายเหตุ: ${note.trim()}` : ''}`,
  };

  return {
    ...state,
    approvals: updatedApprovals,
    entitlements: updatedEntitlements,
    assets: updatedAssets,
    auditLogs: [newAudit, ...state.auditLogs],
  };
}

export function formatCurrentTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
