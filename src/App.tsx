/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Menu, Plus, CheckCircle2 } from 'lucide-react';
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
  applyApprovalDecision,
  comparePermissions,
  formatCurrentTimestamp,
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

const STORAGE_KEY = 'accessflow_ai_workspace_v1';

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
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Modal & toast
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [modalInitialSourceId, setModalInitialSourceId] = useState<string | undefined>();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage quota fallback
    }
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const pendingApprovalsCount = state.approvals.filter((a) => a.status === 'pending').length;
  const activeNavMeta = NAV_ITEMS.find((i) => i.id === activeSection) ?? NAV_ITEMS[0];

  const handleResetDemo = () => {
    setState(INITIAL_WORKSPACE_STATE);
    setChatMessages([]);
    setDiscoverySystem('all');
    setMappingPair({ sourceId: 'emp-01', targetId: 'emp-02' });
    setActiveSection('dashboard');
    window.localStorage.removeItem(STORAGE_KEY);
    showToast('รีเซ็ตข้อมูลตัวอย่างกลับสู่สถานะเริ่มต้นแล้ว');
  };

  const handleRequestRevoke = (ent: AccessEntitlement) => {
    const emp = state.employees.find((e) => e.id === ent.employeeId);
    const ts = formatCurrentTimestamp();
    const code = `APR-${Math.floor(9100 + Math.random() * 800)}`;

    const newApproval: ApprovalRequest = {
      id: `apr-${Date.now()}`,
      requestCode: code,
      caseId: state.cases[0]?.id ?? 'case-01',
      actionType: 'revoke_access',
      system: ent.system,
      itemName: ent.resourceName,
      fromEmployeeName: emp?.name ?? '-',
      toEmployeeName: 'ไม่โอนต่อ (เพิกถอน)',
      permissionDetail: `นำออกสิทธิ์ ${ent.permissionRole}`,
      riskLevel: ent.privilegeLevel === 'admin' || ent.riskFlag === 'residual' ? 'high' : 'medium',
      approverRole: 'IT Security',
      justification: ent.remediationNote ?? 'ส่งคำขอตรวจสอบและเพิกถอนสิทธิ์จากหน้า Access Discovery',
      status: 'pending',
      requestedAt: ts,
      entitlementId: ent.id,
    };

    setState((prev) => ({
      ...prev,
      approvals: [newApproval, ...prev.approvals],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'เอกชัย บุญมี',
          actorRole: 'IT Admin',
          action: `สร้างคำขอเพิกถอนสิทธิ์ ${code}`,
          category: 'revoke',
          system: ent.system,
          targetEmployee: emp?.name ?? '-',
          detail: `ส่งคำขอเพิกถอน ${ent.resourceName} (${ent.permissionRole}) เข้าศูนย์อนุมัติ`,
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

    const ts = formatCurrentTimestamp();
    const code = `APR-${Math.floor(9100 + Math.random() * 800)}`;

    const newApproval: ApprovalRequest = {
      id: `apr-${Date.now()}`,
      requestCode: code,
      caseId: state.cases[0]?.id ?? 'case-01',
      actionType: 'transfer_owner',
      system: asset.system,
      itemName: asset.name,
      fromEmployeeName: oldOwner?.name ?? asset.previousOwnerName ?? 'ไม่มีเจ้าของ',
      toEmployeeName: newOwner.name,
      permissionDetail: `โอนความเป็นเจ้าของ ${asset.assetType}`,
      riskLevel: asset.criticality === 'high' ? 'medium' : 'low',
      approverRole: 'หัวหน้าสายงาน',
      justification: `รักษาความต่อเนื่องของข้อมูล: ${asset.impactNote}`,
      status: 'pending',
      requestedAt: ts,
      assetId: asset.id,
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
          detail: `ขอโอน ${asset.name} ให้กับ ${newOwner.name}`,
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

    const newApprovals: ApprovalRequest[] = [];
    for (const row of diff) {
      if (row.category === 'already_granted') continue;
      const alreadyExists = state.approvals.some(
        (a) =>
          a.status === 'pending' &&
          a.entitlementId === row.entitlement.id &&
          a.fromEmployeeName === sourceEmp.name
      );
      if (alreadyExists) continue;

      const isRevoke = row.category === 'revoke_privileged';
      newApprovals.push({
        id: `apr-${Date.now()}-${row.entitlement.id}`,
        requestCode: `APR-${Math.floor(9200 + Math.random() * 700)}`,
        caseId: state.cases.find((c) => c.sourceEmployeeId === sourceId)?.id ?? 'case-01',
        actionType: isRevoke ? 'revoke_access' : row.targetCurrentRole ? 'grant_edit' : 'transfer_access',
        system: row.entitlement.system,
        itemName: row.entitlement.resourceName,
        fromEmployeeName: sourceEmp.name,
        toEmployeeName: isRevoke ? 'ไม่โอนต่อ (เพิกถอน)' : targetEmp.name,
        permissionDetail: isRevoke
          ? `เพิกถอนสิทธิ์ ${row.entitlement.permissionRole}`
          : row.targetCurrentRole
          ? `ปรับจาก ${row.targetCurrentRole} → ${row.entitlement.permissionRole}`
          : `มอบสิทธิ์ ${row.entitlement.permissionRole}`,
        riskLevel: isRevoke ? 'high' : row.category === 'review_required' ? 'medium' : 'low',
        approverRole: isRevoke ? 'IT Security' : 'เจ้าของระบบ',
        justification: row.recommendation,
        status: 'pending',
        requestedAt: ts,
        entitlementId: row.entitlement.id,
      });
    }

    setState((prev) => ({
      ...prev,
      approvals: [...newApprovals, ...prev.approvals],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: ts,
          actor: 'AccessFlow Planner',
          actorRole: 'Least Privilege Draft',
          action: 'ส่งแผนเทียบสิทธิ์เข้าศูนย์อนุมัติ',
          category: 'transfer',
          system: 'Workflow',
          targetEmployee: `${sourceEmp.name} → ${targetEmp.name}`,
          detail: `สร้างคำขอรออนุมัติใหม่ ${newApprovals.length} รายการ โดยไม่โอนสิทธิ์ Admin อัตโนมัติ`,
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      newApprovals.length > 0
        ? `สร้างคำขอใหม่ ${newApprovals.length} รายการในศูนย์อนุมัติแล้ว`
        : 'รายการสิทธิ์ทั้งหมดมีคำขออยู่ในศูนย์อนุมัติแล้ว'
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
    setState((prev) =>
      applyApprovalDecision(prev, approvalId, decision, approverName, note, ts)
    );
    showToast(decision === 'approved' ? 'อนุมัติและอัปเดตบันทึก Audit แล้ว' : 'ปฏิเสธคำขอและบันทึก Audit แล้ว');
  };

  const handleBulkApproveLowRisk = (approverName: string) => {
    const ts = formatCurrentTimestamp();
    const targets = state.approvals.filter(
      (a) => a.status === 'pending' && a.riskLevel === 'low'
    );
    if (targets.length === 0) return;

    setState((prev) => {
      let next = prev;
      for (const t of targets) {
        next = applyApprovalDecision(
          next,
          t.id,
          'approved',
          approverName,
          'อนุมัติชุดคำขอความเสี่ยงต่ำตามเกณฑ์มาตรฐาน',
          ts
        );
      }
      return next;
    });
    showToast(`อนุมัติรายการความเสี่ยงต่ำจำนวน ${targets.length} รายการแล้ว`);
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
            }
          : item
      ),
    }));
  };

  const handleCompleteCase = (caseId: string) => {
    const ts = formatCurrentTimestamp();
    const targetCase = state.cases.find((c) => c.id === caseId);
    const srcEmp = state.employees.find((e) => e.id === targetCase?.sourceEmployeeId);
    if (!targetCase) return;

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
          detail: 'ตรวจสอบรายการบังคับครบถ้วนทุกกลุ่ม (HR, IT Admin, หัวหน้างาน, Security)',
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
        {/* Top Bar Contract: Breadcrumb on left + 1 Primary Action + Account Avatar on right */}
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
              onBulkApproveLowRisk={handleBulkApproveLowRisk}
            />
          )}

          {activeSection === 'checklist' && (
            <ChecklistView
              state={state}
              onToggleItem={handleToggleChecklistItem}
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
        initialSourceId={modalInitialSourceId}
        onCreate={handleCreateTransferCase}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 bg-[#171B28] border border-[#2F364E] text-[#F8FAFC] px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-sm max-w-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
