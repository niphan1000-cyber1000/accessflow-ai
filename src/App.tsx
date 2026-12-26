/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Menu, Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import type {
  AccessEntitlement,
  ApprovalRequest,
  ChatMessage,
  ChecklistItem,
  EnterpriseSystem,
  NavSection,
  OwnershipAsset,
  TransferCase,
  WorkspaceState,
} from './types';
import { INITIAL_WORKSPACE_STATE } from './data/seedData';
import {
  buildApprovalSteps,
  comparePermissions,
  evaluateApprovalDecision,
  evaluateBulkDecision,
  formatCurrentTimestamp,
  getCaseCompletionBlockers,
  hasDuplicatePendingApproval,
} from './utils/accessLogic';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { DiscoveryView } from './components/DiscoveryView';
import { OwnershipView } from './components/OwnershipView';
import { MappingView } from './components/MappingView';
import { ApprovalsView } from './components/ApprovalsView';
import { ChecklistView } from './components/ChecklistView';
import { AssistantView } from './components/AssistantView';
import { AuditView } from './components/AuditView';
import { CreateTransferModal } from './components/CreateTransferModal';

const STORAGE_KEY = 'accessflow_ai_workspace_v4';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

function loadInitialState(): WorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_WORKSPACE_STATE;
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (
      Array.isArray(parsed.employees) &&
      Array.isArray(parsed.entitlements) &&
      Array.isArray(parsed.approvals)
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupted storage
  }
  return INITIAL_WORKSPACE_STATE;
}

function findActiveCaseForEmployee(cases: TransferCase[], employeeId: string): TransferCase | undefined {
  return cases.find((c) => c.sourceEmployeeId === employeeId && c.status !== 'completed');
}

export default function App() {
  const [state, setState] = useState<WorkspaceState>(loadInitialState);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Cross-view contextual states
  const [discoverySystem, setDiscoverySystem] = useState<EnterpriseSystem | 'all'>('all');
  const [mappingPair, setMappingPair] = useState<{ sourceId: string; targetId: string }>({
    sourceId: 'emp-01',
    targetId: 'emp-02',
  });
  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    () => loadInitialState().cases[0]?.id ?? ''
  );
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Modal & toast
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [modalInitialSourceId, setModalInitialSourceId] = useState<string | undefined>();
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage quota fallback
    }
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string, tone: 'success' | 'error' = 'success') =>
    setToast({ message, tone });

  const pendingApprovalsCount = state.approvals.filter((a) => a.status === 'pending').length;
  const activeNavMeta = NAV_ITEMS.find((i) => i.id === activeSection) ?? NAV_ITEMS[0];

  const handleResetDemo = () => {
    setState(INITIAL_WORKSPACE_STATE);
    setChatMessages([]);
    setDiscoverySystem('all');
    setMappingPair({ sourceId: 'emp-01', targetId: 'emp-02' });
    setSelectedCaseId(INITIAL_WORKSPACE_STATE.cases[0]?.id ?? '');
    setActiveSection('dashboard');
    window.localStorage.removeItem(STORAGE_KEY);
    showToast('รีเซ็ตข้อมูลตัวอย่างกลับสู่สถานะเริ่มต้นแล้ว');
  };

  const handleRequestRevoke = (ent: AccessEntitlement) => {
    const emp = state.employees.find((e) => e.id === ent.employeeId);
    const linkedCase = findActiveCaseForEmployee(state.cases, ent.employeeId);
    const caseId = linkedCase?.id ?? '';

    if (
      hasDuplicatePendingApproval(state.approvals, {
        caseId,
        actionType: 'revoke_access',
        entitlementId: ent.id,
      })
    ) {
      showToast('รายการนี้มีคำขอเพิกถอนรออนุมัติอยู่ในศูนย์อนุมัติแล้ว', 'error');
      return;
    }

    const ts = formatCurrentTimestamp();
    const code = `APR-${Math.floor(9100 + Math.random() * 800)}`;
    const riskLevel = ent.privilegeLevel === 'admin' || ent.riskFlag === 'residual' ? 'high' : 'medium';

    const newApproval: ApprovalRequest = {
      id: `apr-${Date.now()}`,
      requestCode: code,
      caseId,
      actionType: 'revoke_access',
      system: ent.system,
      itemName: ent.resourceName,
      fromEmployeeName: emp?.name ?? '-',
      toEmployeeName: 'ไม่โอนต่อ (เพิกถอน)',
      sourceEmployeeId: emp?.id ?? ent.employeeId,
      targetEmployeeId: null,
      permissionDetail: `นำออกสิทธิ์ ${ent.permissionRole}`,
      riskLevel,
      approverRole: 'IT Security',
      justification: ent.remediationNote ?? 'ส่งคำขอตรวจสอบและเพิกถอนสิทธิ์จากหน้า Access Discovery',
      status: 'pending',
      requestedAt: ts,
      requestedBy: 'พิมพ์ลภัส ทรงธรรม',
      entitlementId: ent.id,
      approvalSteps: buildApprovalSteps(riskLevel, 'IT Security', 'revoke_access'),
      currentStepIndex: 0,
    };

    setState((prev) => ({
      ...prev,
      approvals: [newApproval, ...prev.approvals],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'พิมพ์ลภัส ทรงธรรม',
          actorRole: 'HR Operations',
          action: `สร้างคำขอเพิกถอนสิทธิ์ ${code}`,
          category: 'revoke',
          system: ent.system,
          targetEmployee: emp?.name ?? '-',
          detail: `ส่งคำขอเพิกถอน ${ent.resourceName} (${ent.permissionRole}) เข้าศูนย์อนุมัติ${
            linkedCase ? ` · เคส ${linkedCase.caseCode}` : ' · Ad-hoc Review'
          }`,
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(`สร้างคำขอเพิกถอน ${code} ในศูนย์อนุมัติแล้ว`);
  };

  const handleRequestOwnershipTransfer = (asset: OwnershipAsset, newOwnerId: string) => {
    const oldOwner = state.employees.find((e) => e.id === asset.currentOwnerId);
    const newOwner = state.employees.find((e) => e.id === newOwnerId);
    if (!newOwner) return;

    const linkedCase = asset.currentOwnerId
      ? findActiveCaseForEmployee(state.cases, asset.currentOwnerId)
      : undefined;
    const caseId = linkedCase?.id ?? '';

    if (
      hasDuplicatePendingApproval(state.approvals, {
        caseId,
        actionType: 'transfer_owner',
        assetId: asset.id,
      })
    ) {
      showToast('ทรัพย์สินนี้มีคำขอโอนเจ้าของรออนุมัติอยู่แล้ว', 'error');
      return;
    }

    const ts = formatCurrentTimestamp();
    const code = `APR-${Math.floor(9100 + Math.random() * 800)}`;
    const riskLevel = asset.criticality === 'high' ? 'medium' : 'low';
    const steps = buildApprovalSteps(riskLevel, 'หัวหน้าสายงาน', 'transfer_owner');

    const newApproval: ApprovalRequest = {
      id: `apr-${Date.now()}`,
      requestCode: code,
      caseId,
      actionType: 'transfer_owner',
      system: asset.system,
      itemName: asset.name,
      fromEmployeeName: oldOwner?.name ?? asset.previousOwnerName ?? 'ไม่มีเจ้าของ',
      toEmployeeName: newOwner.name,
      sourceEmployeeId: asset.currentOwnerId ?? undefined,
      targetEmployeeId: newOwner.id,
      permissionDetail: `โอนความเป็นเจ้าของ ${asset.assetType}`,
      riskLevel,
      approverRole: steps[0].role,
      justification: `รักษาความต่อเนื่องของข้อมูล: ${asset.impactNote}`,
      status: 'pending',
      requestedAt: ts,
      requestedBy: 'พิมพ์ลภัส ทรงธรรม',
      assetId: asset.id,
      approvalSteps: steps,
      currentStepIndex: 0,
    };

    setState((prev) => ({
      ...prev,
      assets: prev.assets.map((a) =>
        a.id === asset.id
          ? { ...a, status: 'transfer_pending', proposedOwnerId: newOwnerId }
          : a
      ),
      approvals: [newApproval, ...prev.approvals],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'พิมพ์ลภัส ทรงธรรม',
          actorRole: 'HR Operations',
          action: `ส่งคำขอโอนความเป็นเจ้าของ ${code}`,
          category: 'transfer',
          system: asset.system,
          targetEmployee: newOwner.name,
          detail: `ขอโอน ${asset.name} ให้กับ ${newOwner.name}${
            linkedCase ? ` · เคส ${linkedCase.caseCode}` : ''
          }`,
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(`ส่งคำขอโอน ${asset.name} เข้าศูนย์อนุมัติแล้ว`);
  };

  const handleSubmitMappingPlan = (sourceId: string, targetId: string) => {
    const sourceEmp = state.employees.find((e) => e.id === sourceId);
    const targetEmp = state.employees.find((e) => e.id === targetId);
    if (!sourceEmp || !targetEmp) return;

    const srcEnts = state.entitlements.filter((e) => e.employeeId === sourceId);
    const tgtEnts = state.entitlements.filter((e) => e.employeeId === targetId);
    const diff = comparePermissions(srcEnts, tgtEnts);
    const ts = formatCurrentTimestamp();

    // P0-2 Fix: Match active case by BOTH source AND target employee!
    // Block submitting a conflicting plan if source already has an active case for someone else.
    const existingForSource = findActiveCaseForEmployee(state.cases, sourceId);
    if (existingForSource && existingForSource.targetEmployeeId !== targetId) {
      const currentTarget = state.employees.find(
        (e) => e.id === existingForSource.targetEmployeeId
      );
      showToast(
        `ไม่สามารถส่งแผนได้: ${sourceEmp.name} มีเคส ${existingForSource.caseCode} ที่ระบุผู้รับช่วงต่อเป็น "${
          currentTarget?.name ?? existingForSource.targetEmployeeId
        }" อยู่แล้ว กรุณาเปลี่ยนผู้รับช่วงต่อให้ตรงกัน`,
        'error'
      );
      return;
    }

    let targetCase = existingForSource;
    let createdCase: TransferCase | null = null;
    let createdChecklists: ChecklistItem[] = [];

    if (!targetCase) {
      const newCaseId = `case-${Date.now()}`;
      const newCaseCode = `TR-2026-${Math.floor(100 + Math.random() * 899)}`;
      targetCase = {
        id: newCaseId,
        caseCode: newCaseCode,
        caseType: sourceEmp.status === 'offboarding' ? 'offboarding' : 'internal_transfer',
        sourceEmployeeId: sourceEmp.id,
        targetEmployeeId: targetEmp.id,
        department: sourceEmp.department,
        effectiveDate: sourceEmp.effectiveDate ?? ts.slice(0, 10),
        currentStage: 4,
        status: 'awaiting_approval',
        riskLevel: srcEnts.some((e) => e.privilegeLevel === 'admin' || e.riskFlag === 'residual')
          ? 'high'
          : 'medium',
        summary: `สร้างอัตโนมัติจากหน้าเทียบสิทธิ์: ${sourceEmp.name} → ${targetEmp.name}`,
        createdAt: ts.slice(0, 16),
      };
      createdCase = targetCase;
      createdChecklists = [
        {
          id: `chk-${Date.now()}-map-1`,
          caseId: newCaseId,
          stage: 4,
          group: 'หัวหน้างาน',
          title: 'อนุมัติแผนโอนย้ายสิทธิ์และตรวจสอบความต่อเนื่อง',
          description: `พิจารณาคำขอทั้งหมดของเคส ${newCaseCode} ในศูนย์อนุมัติ`,
          assignee: sourceEmp.managerName,
          dueDate: targetCase.effectiveDate,
          mandatory: true,
          completed: false,
        },
        {
          id: `chk-${Date.now()}-map-2`,
          caseId: newCaseId,
          stage: 5,
          group: 'Security',
          title: 'ยืนยันการเพิกถอนสิทธิ์ Admin/ตกค้างทั้งหมด',
          description: 'ตรวจสอบก่อนปิดเคสและออกรายงาน Audit',
          assignee: 'เอกชัย บุญมี',
          dueDate: targetCase.effectiveDate,
          mandatory: true,
          completed: false,
        },
      ];
    }

    const newApprovals: ApprovalRequest[] = [];
    for (const row of diff) {
      if (row.category === 'already_granted') continue;
      const isRevoke = row.category === 'revoke_privileged';
      const actionType = isRevoke
        ? 'revoke_access'
        : row.targetCurrentRole
        ? 'grant_edit'
        : 'transfer_access';

      if (
        hasDuplicatePendingApproval(state.approvals, {
          caseId: targetCase.id,
          actionType,
          entitlementId: row.entitlement.id,
        })
      ) {
        continue;
      }

      const riskLevel = isRevoke ? 'high' : row.category === 'review_required' ? 'medium' : 'low';
      const primaryRole = isRevoke ? 'IT Security' : 'เจ้าของระบบ';
      const steps = buildApprovalSteps(riskLevel, primaryRole, actionType);

      newApprovals.push({
        id: `apr-${Date.now()}-${row.entitlement.id}`,
        requestCode: `APR-${Math.floor(9200 + Math.random() * 700)}`,
        caseId: targetCase.id,
        actionType,
        system: row.entitlement.system,
        itemName: row.entitlement.resourceName,
        fromEmployeeName: sourceEmp.name,
        toEmployeeName: isRevoke ? 'ไม่โอนต่อ (เพิกถอน)' : targetEmp.name,
        sourceEmployeeId: sourceEmp.id,
        targetEmployeeId: isRevoke ? null : targetEmp.id,
        permissionDetail: isRevoke
          ? `เพิกถอนสิทธิ์ ${row.entitlement.permissionRole}`
          : row.targetCurrentRole
          ? `ปรับจาก ${row.targetCurrentRole} → ${row.entitlement.permissionRole}`
          : `มอบสิทธิ์ ${row.entitlement.permissionRole}`,
        riskLevel,
        approverRole: steps[0].role,
        justification: row.recommendation,
        status: 'pending',
        requestedAt: ts,
        requestedBy: 'AccessFlow Planner',
        entitlementId: row.entitlement.id,
        requestedRole: isRevoke ? undefined : row.entitlement.permissionRole,
        approvalSteps: steps,
        currentStepIndex: 0,
      });
    }

    setState((prev) => ({
      ...prev,
      cases: createdCase ? [createdCase, ...prev.cases] : prev.cases,
      checklists: createdChecklists.length > 0 ? [...createdChecklists, ...prev.checklists] : prev.checklists,
      approvals: [...newApprovals, ...prev.approvals],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'AccessFlow Planner',
          actorRole: 'Least Privilege Draft',
          action: `ส่งแผนเทียบสิทธิ์เข้าศูนย์อนุมัติ (${targetCase.caseCode})`,
          category: 'transfer',
          system: 'Workflow',
          targetEmployee: `${sourceEmp.name} → ${targetEmp.name}`,
          detail: `ผูกกับเคส ${targetCase.caseCode} และสร้างคำขอรออนุมัติใหม่ ${newApprovals.length} รายการ`,
        },
        ...prev.auditLogs,
      ],
    }));

    if (createdCase) {
      setSelectedCaseId(createdCase.id);
    }

    showToast(
      newApprovals.length > 0
        ? `ผูกกับเคส ${targetCase.caseCode} และสร้างคำขอใหม่ ${newApprovals.length} รายการแล้ว`
        : `รายการสิทธิ์ทั้งหมดในเคส ${targetCase.caseCode} มีคำขออยู่แล้ว`,
      newApprovals.length > 0 ? 'success' : 'error'
    );
  };

  const handleRecordAiAudit = (sourceName: string, targetName: string, riskLevel: string) => {
    const ts = formatCurrentTimestamp();
    setState((prev) => ({
      ...prev,
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'Gemini AI Engine',
          actorRole: 'AI Analysis',
          action: 'วิเคราะห์แผนโอนย้ายสิทธิ์ด้วย AI',
          category: 'ai_analysis',
          system: 'Workflow',
          targetEmployee: `${sourceName} → ${targetName}`,
          detail: `ประเมินระดับความเสี่ยง: ${riskLevel} และสร้างคำแนะนำ Least Privilege (ไม่ดำเนินการอนุมัติเอง)`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const handleDecideApproval = (
    approvalId: string,
    decision: 'approved' | 'rejected',
    approverName: string,
    note: string
  ) => {
    const ts = formatCurrentTimestamp();
    const outcome = evaluateApprovalDecision(
      state,
      approvalId,
      decision,
      approverName,
      note,
      ts
    );

    if (!outcome.changed) {
      showToast(outcome.error ?? 'ไม่สามารถดำเนินการอนุมัติได้', 'error');
      return;
    }

    setState(outcome.state);
    if (outcome.stepped) {
      const updated = outcome.state.approvals.find((a) => a.id === approvalId);
      showToast(
        `อนุมัติขั้นปัจจุบันแล้ว — ส่งต่อให้ "${updated?.approverRole ?? ''}" พิจารณาในขั้นถัดไป`
      );
    } else {
      showToast(
        decision === 'approved'
          ? 'อนุมัติสำเร็จ อัปเดตสิทธิ์/เจ้าของข้อมูลและบันทึก Audit แล้ว'
          : 'ปฏิเสธคำขอและบันทึก Audit แล้ว'
      );
    }
  };

  const handleBulkDecide = (
    approvalIds: string[],
    decision: 'approved' | 'rejected',
    approverName: string,
    notes: Record<string, string>
  ) => {
    const result = evaluateBulkDecision(
      state,
      approvalIds,
      decision,
      approverName,
      notes,
      formatCurrentTimestamp()
    );
    if (result.decided > 0) setState(result.state);
    const verb = decision === 'approved' ? 'อนุมัติ' : 'ปฏิเสธ';
    showToast(
      `${verb}สำเร็จ ${result.decided} รายการ${
        result.skipped > 0 ? ` · ข้าม ${result.skipped} รายการที่ไม่มีสิทธิ์พิจารณา` : ''
      }`,
      result.decided > 0 ? 'success' : 'error'
    );
  };

  const handleBulkApproveLowRisk = (approverName: string) => {
    const ts = formatCurrentTimestamp();
    const targets = state.approvals.filter(
      (a) => a.status === 'pending' && a.riskLevel === 'low'
    );
    if (targets.length === 0) return;

    let next = state;
    let approvedCount = 0;
    let skippedCount = 0;

    for (const t of targets) {
      const res = evaluateApprovalDecision(
        next,
        t.id,
        'approved',
        approverName,
        'อนุมัติชุดคำขอความเสี่ยงต่ำตามเกณฑ์มาตรฐาน',
        ts
      );
      if (res.changed) {
        next = res.state;
        approvedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    if (approvedCount === 0) {
      showToast(
        `ไม่มีรายการความเสี่ยงต่ำที่ "${approverName}" มีสิทธิ์อนุมัติได้ (ข้าม ${skippedCount} รายการ)`,
        'error'
      );
      return;
    }

    setState(next);
    showToast(
      `อนุมัติรายการความเสี่ยงต่ำแล้ว ${approvedCount} รายการ${
        skippedCount > 0 ? ` (ข้าม ${skippedCount} รายการที่อยู่นอกบทบาทหรือเป็นผู้ยื่นเอง)` : ''
      }`
    );
  };

  const handleToggleChecklistItem = (itemId: string) => {
    const ts = formatCurrentTimestamp();
    setState((prev) => ({
      ...prev,
      checklists: prev.checklists.map((item) =>
        item.id === itemId
          ? {
              ...item,
              completed: !item.completed,
              completedAt: !item.completed ? ts : undefined,
              evidenceStatus: !item.completed ? item.evidenceStatus ?? 'pending' : undefined,
              verifiedAt: !item.completed ? item.verifiedAt : undefined,
              verifiedBy: !item.completed ? item.verifiedBy : undefined,
            }
          : item
      ),
    }));
  };

  const handleVerifyChecklistEvidence = (
    itemId: string,
    evidenceNote: string,
    verifiedBy: string
  ) => {
    const note = evidenceNote.trim();
    if (!note) {
      showToast('กรุณาระบุเลขอ้างอิงหรือรายละเอียดหลักฐานก่อนยืนยัน', 'error');
      return;
    }
    const ts = formatCurrentTimestamp();
    const targetItem = state.checklists.find((i) => i.id === itemId);
    if (!targetItem) return;

    setState((prev) => ({
      ...prev,
      checklists: prev.checklists.map((item) =>
        item.id === itemId
          ? {
              ...item,
              completed: true,
              completedAt: item.completedAt ?? ts,
              evidenceStatus: 'verified',
              evidenceNote: note,
              verifiedBy,
              verifiedAt: ts,
            }
          : item
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: verifiedBy,
          actorRole: 'Evidence Verification',
          action: `ยืนยันหลักฐานเช็กลิสต์`,
          category: 'checklist',
          system: 'Workflow',
          targetEmployee: targetItem.assignee,
          detail: `${targetItem.title} — หลักฐาน: ${note}`,
        },
        ...prev.auditLogs,
      ],
    }));

    showToast('ยืนยันหลักฐาน (Evidence) และบันทึก Audit เรียบร้อยแล้ว');
  };

  const handleCompleteCase = (caseId: string) => {
    const ts = formatCurrentTimestamp();
    const targetCase = state.cases.find((c) => c.id === caseId);
    const srcEmp = state.employees.find((e) => e.id === targetCase?.sourceEmployeeId);
    if (!targetCase) return;

    // P0-2 Fix: Hard-block closing any case while mandatory items, approvals,
    // high-risk entitlements, or critical assets remain unresolved.
    const blockers = getCaseCompletionBlockers(state, caseId);
    if (blockers.length > 0) {
      showToast(
        `ยังไม่สามารถปิดเคส ${targetCase.caseCode} ได้: ${blockers[0].label}`,
        'error'
      );
      return;
    }

    setState((prev) => ({
      ...prev,
      cases: prev.cases.map((c) =>
        c.id === caseId ? { ...c, currentStage: 6, status: 'completed' } : c
      ),
      employees: prev.employees.map((e) =>
        e.id === targetCase.sourceEmployeeId && targetCase.caseType === 'offboarding'
          ? { ...e, status: 'deprovisioned' }
          : e
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'เอกชัย บุญมี',
          actorRole: 'IT Security Director',
          action: `ปิดเคส ${targetCase.caseCode} และออกรายงาน Audit`,
          category: 'checklist',
          system: 'Workflow',
          targetEmployee: srcEmp?.name ?? '-',
          detail: 'ผ่านการตรวจสอบเงื่อนไขบังคับครบถ้วน (เช็กลิสต์, คำขออนุมัติ, สิทธิ์ระดับสูง และทรัพย์สินสำคัญ)',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(`ปิดเคส ${targetCase.caseCode} เรียบร้อยแล้ว`);
  };

  const handleCreateTransferCase = (payload: {
    caseType: 'offboarding' | 'internal_transfer';
    sourceEmployeeId: string;
    targetEmployeeId: string;
    effectiveDate: string;
    summary: string;
  }) => {
    const src = state.employees.find((e) => e.id === payload.sourceEmployeeId);
    const tgt = state.employees.find((e) => e.id === payload.targetEmployeeId);
    if (!src || !tgt) return;

    const existingActive = findActiveCaseForEmployee(state.cases, src.id);
    if (existingActive) {
      showToast(`พนักงาน ${src.name} มีเคสที่กำลังดำเนินการอยู่แล้ว (${existingActive.caseCode})`, 'error');
      return;
    }

    const ts = formatCurrentTimestamp();
    const caseId = `case-${Date.now()}`;
    const caseCode = `TR-2026-${Math.floor(100 + Math.random() * 899)}`;

    const newCase: TransferCase = {
      id: caseId,
      caseCode,
      caseType: payload.caseType,
      sourceEmployeeId: src.id,
      targetEmployeeId: tgt.id,
      department: src.department,
      effectiveDate: payload.effectiveDate,
      currentStage: 1,
      status: 'in_progress',
      riskLevel: 'medium',
      summary:
        payload.summary ||
        `โอนย้ายความรับผิดชอบและตรวจสอบสิทธิ์จาก ${src.name} ไปยัง ${tgt.name}`,
      createdAt: ts.slice(0, 16),
    };

    const newChecklists: ChecklistItem[] = [
      {
        id: `chk-${Date.now()}-1`,
        caseId,
        stage: 1,
        group: 'HR',
        title: `ยืนยันวันที่มีผล (${payload.effectiveDate}) และผู้รับช่วงต่อ`,
        description: `มอบหมาย ${tgt.name} รับช่วงงานต่อจาก ${src.name}`,
        assignee: 'พิมพ์ลภัส ทรงธรรม',
        dueDate: payload.effectiveDate,
        mandatory: true,
        completed: true,
        completedAt: ts.slice(0, 16),
      },
      {
        id: `chk-${Date.now()}-2`,
        caseId,
        stage: 2,
        group: 'IT Admin',
        title: 'สแกนสิทธิ์และทรัพย์สินข้าม 8 ระบบ',
        description: 'ตรวจสอบบัญชี Entra ID, ไฟล์, ทีม, รายงาน และ Repository ทั้งหมด',
        assignee: 'เอกชัย บุญมี',
        dueDate: payload.effectiveDate,
        mandatory: true,
        completed: false,
      },
      {
        id: `chk-${Date.now()}-3`,
        caseId,
        stage: 4,
        group: 'หัวหน้างาน',
        title: 'อนุมัติแผนโอนย้ายสิทธิ์และเจ้าของข้อมูล',
        description: 'พิจารณาอนุมัติผ่านศูนย์อนุมัติด้วยตนเอง',
        assignee: src.managerName,
        dueDate: payload.effectiveDate,
        mandatory: true,
        completed: false,
      },
      {
        id: `chk-${Date.now()}-4`,
        caseId,
        stage: 5,
        group: 'Security',
        title: 'ตรวจสอบว่าไม่มีสิทธิ์ Admin หรือสิทธิ์ตกค้าง',
        description: 'ยืนยันการเพิกถอนสิทธิ์ระดับสูงและปิดบัญชีเดิม',
        assignee: 'เอกชัย บุญมี',
        dueDate: payload.effectiveDate,
        mandatory: true,
        completed: false,
      },
    ];

    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) =>
        e.id === src.id
          ? {
              ...e,
              status: payload.caseType === 'offboarding' ? 'offboarding' : 'transferring',
              effectiveDate: payload.effectiveDate,
            }
          : e
      ),
      cases: [newCase, ...prev.cases],
      checklists: [...newChecklists, ...prev.checklists],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'พิมพ์ลภัส ทรงธรรม',
          actorRole: 'HR Operations',
          action: `เปิดเคสโอนย้าย ${caseCode}`,
          category: 'checklist',
          system: 'Workflow',
          targetEmployee: src.name,
          detail: `ประเภท: ${payload.caseType === 'offboarding' ? 'ลาออก' : 'ย้ายแผนก'} · ผู้รับช่วงต่อ: ${tgt.name} · มีผล ${payload.effectiveDate}`,
        },
        ...prev.auditLogs,
      ],
    }));

    setMappingPair({ sourceId: src.id, targetId: tgt.id });
    setSelectedCaseId(caseId);
    setActiveSection('checklist');
    showToast(`เปิดเคส ${caseCode} และสร้างเช็กลิสต์เริ่มต้นแล้ว`);
  };

  return (
    <div className="min-h-screen flex bg-[#0A0C12] text-[#F1F5F9]">
      <Sidebar
        active={activeSection}
        onSelect={setActiveSection}
        pendingApprovalsCount={pendingApprovalsCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onResetDemo={handleResetDemo}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left + 1 Primary Action on right */}
        <header className="sticky top-0 z-30 h-16 bg-[#0F121B]/95 backdrop-blur border-b border-[#23283A] px-4 sm:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนูนำทาง"
              className="lg:hidden p-2 -ml-2 text-[#94A3B8] hover:text-white rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="text-[#64748B] hidden sm:inline">AccessFlow AI</span>
              <span className="text-[#334155] hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#F1F5F9] truncate">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setModalInitialSourceId(undefined);
                setCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6366F1] text-white text-xs font-medium hover:bg-[#4F46E5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              สร้างคำขอโอนย้าย
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-7 py-6 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              state={state}
              onNavigate={setActiveSection}
              onInspectMapping={(sourceId, targetId) => {
                setMappingPair({ sourceId, targetId });
                setActiveSection('mapping');
              }}
              onFilterDiscoveryBySystem={(sys) => {
                setDiscoverySystem(sys);
                setActiveSection('discovery');
              }}
              onAskAiFromDashboard={(question) => {
                setPendingAiPrompt(question);
                setActiveSection('assistant');
              }}
            />
          )}

          {activeSection === 'employees' && (
            <EmployeesView
              state={state}
              onStartTransferForEmployee={(empId) => {
                setModalInitialSourceId(empId);
                setCreateModalOpen(true);
              }}
            />
          )}

          {activeSection === 'discovery' && (
            <DiscoveryView
              key={discoverySystem}
              state={state}
              initialSystemFilter={discoverySystem}
              onRequestRevoke={handleRequestRevoke}
            />
          )}

          {activeSection === 'ownership' && (
            <OwnershipView
              state={state}
              onRequestOwnershipTransfer={handleRequestOwnershipTransfer}
            />
          )}

          {activeSection === 'mapping' && (
            <MappingView
              state={state}
              sourceId={mappingPair.sourceId}
              targetId={mappingPair.targetId}
              onChangePair={(sourceId, targetId) => setMappingPair({ sourceId, targetId })}
              onSubmitPlan={handleSubmitMappingPlan}
              onRecordAiAudit={handleRecordAiAudit}
            />
          )}

          {activeSection === 'approvals' && (
            <ApprovalsView
              state={state}
              onDecide={handleDecideApproval}
              onBulkDecide={handleBulkDecide}
              onBulkApproveLowRisk={handleBulkApproveLowRisk}
            />
          )}

          {activeSection === 'checklist' && (
            <ChecklistView
              state={state}
              selectedCaseId={selectedCaseId}
              onSelectCaseId={setSelectedCaseId}
              onToggleItem={handleToggleChecklistItem}
              onVerifyEvidence={handleVerifyChecklistEvidence}
              onCompleteCase={handleCompleteCase}
            />
          )}

          {activeSection === 'assistant' && (
            <AssistantView
              state={state}
              pendingPrompt={pendingAiPrompt}
              onConsumePendingPrompt={() => setPendingAiPrompt(null)}
              messages={chatMessages}
              onAppendMessage={(msg) => setChatMessages((prev) => [...prev, msg])}
            />
          )}

          {activeSection === 'audit' && <AuditView state={state} />}
        </main>
      </div>

      <CreateTransferModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        employees={state.employees}
        activeCases={state.cases.filter((c) => c.status !== 'completed')}
        initialSourceId={modalInitialSourceId}
        onCreate={handleCreateTransferCase}
      />

      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-sm max-w-md border ${
            toast.tone === 'error'
              ? 'bg-[#251319] border-[#F43F5E]/40 text-[#FECDD3]'
              : 'bg-[#171B28] border-[#2F364E] text-[#F8FAFC]'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-[#FB7185] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
