import { Fragment, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  MessageSquare,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { ApprovalRequest, ApprovalStatus, EnterpriseSystem, WorkspaceState } from '../types';
import {
  buildAuditCsv,
  canApproverDecide,
  DEMO_APPROVER_ROLES,
  getActiveApprovalRole,
  getDemoApproverRoles,
} from '../utils/accessLogic';
import { SystemIcon } from './SystemIcon';
import { Avatar } from './Avatar';

interface ApprovalsViewProps {
  state: WorkspaceState;
  onDecide: (
    approvalId: string,
    decision: 'approved' | 'rejected',
    approverName: string,
    note: string
  ) => void;
  onBulkDecide: (
    approvalIds: string[],
    decision: 'approved' | 'rejected',
    approverName: string,
    notes: Record<string, string>
  ) => void;
  onBulkApproveLowRisk: (approverName: string) => void;
}

const ACTION_LABEL: Record<ApprovalRequest['actionType'], string> = {
  transfer_access: 'โอนสิทธิ์',
  grant_edit: 'ปรับเป็น Edit',
  revoke_access: 'เพิกถอนสิทธิ์',
  transfer_owner: 'โอนเจ้าของ',
};

const APPROVER_BADGE: Record<string, { initials: string; tone: 'indigo' | 'rose' | 'violet' | 'emerald' }> = {
  'IT Security': { initials: 'อบ', tone: 'indigo' },
  'หัวหน้าสายงาน': { initials: 'นร', tone: 'rose' },
  'เจ้าของระบบ': { initials: 'พท', tone: 'violet' },
};

export function ApprovalsView({
  state,
  onDecide,
  onBulkDecide,
  onBulkApproveLowRisk,
}: ApprovalsViewProps) {
  const [viewMode, setViewMode] = useState<'granular' | 'aggregated'>('granular');
  const [statusFilter, setStatusFilter] = useState<'all' | ApprovalStatus>('pending');
  const [savedFilter, setSavedFilter] = useState<'all' | 'high' | 'revoke' | 'owner'>('all');
  const [activeApprover, setActiveApprover] = useState('เอกชัย บุญมี');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    return state.approvals.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (savedFilter === 'high' && a.riskLevel !== 'high') return false;
      if (savedFilter === 'revoke' && a.actionType !== 'revoke_access') return false;
      if (savedFilter === 'owner' && a.actionType !== 'transfer_owner') return false;
      return true;
    });
  }, [state.approvals, statusFilter, savedFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const pendingLowRiskCount = state.approvals.filter(
    (a) => a.status === 'pending' && a.riskLevel === 'low'
  ).length;

  const pendingRowIdsOnPage = pageRows.filter((r) => r.status === 'pending').map((r) => r.id);
  const allPendingSelected =
    pendingRowIdsOnPage.length > 0 && pendingRowIdsOnPage.every((id) => selectedIds.includes(id));

  const aggregatedBySystem = useMemo(() => {
    const map = new Map<
      EnterpriseSystem,
      { system: EnterpriseSystem; total: number; pending: number; highRisk: number; approved: number }
    >();
    for (const a of state.approvals) {
      const existing = map.get(a.system) ?? {
        system: a.system,
        total: 0,
        pending: 0,
        highRisk: 0,
        approved: 0,
      };
      existing.total += 1;
      if (a.status === 'pending') existing.pending += 1;
      if (a.status === 'approved') existing.approved += 1;
      if (a.riskLevel === 'high' && a.status === 'pending') existing.highRisk += 1;
      map.set(a.system, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.pending - a.pending);
  }, [state.approvals]);

  const toggleSelectAll = () => {
    if (allPendingSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pendingRowIdsOnPage.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pendingRowIdsOnPage])));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkDecision = (decision: 'approved' | 'rejected') => {
    onBulkDecide(selectedIds, decision, activeApprover, notes);
    setSelectedIds([]);
  };

  const handleExport = () => {
    const csv = buildAuditCsv(
      filtered.map((a) => ({
        id: a.id,
        timestamp: a.requestedAt,
        actor: a.approverRole,
        actorRole: a.requestCode,
        action: ACTION_LABEL[a.actionType],
        category: 'approval',
        system: a.system,
        targetEmployee: a.toEmployeeName,
        detail: `${a.itemName} (${a.permissionDetail}) - ${a.status}`,
      }))
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `accessflow-reviews-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header matching BalkanID Access Reviews */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            ศูนย์อนุมัติสิทธิ์ (Access Reviews)
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            รายการคำขอโอนย้ายและเพิกถอนสิทธิ์ทั้งหมด — อนุมัติโดยหัวหน้าสายงาน เจ้าของระบบ และ IT Security เท่านั้น
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            aria-label="ส่งออกรายการอนุมัติเป็น CSV"
            title="ส่งออก CSV"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#2F364E] bg-[#171B28] text-[#CBD5E1] hover:bg-[#1F2537] hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Underline View Tabs */}
      <div className="border-b border-[#23283A] flex items-center gap-6" role="tablist" aria-label="มุมมองตารางอนุมัติ">
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'granular'}
          onClick={() => setViewMode('granular')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            viewMode === 'granular'
              ? 'border-[#6366F1] text-[#A5B4FC]'
              : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0]'
          }`}
        >
          มุมมองรายรายการ (Granular)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'aggregated'}
          onClick={() => setViewMode('aggregated')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            viewMode === 'aggregated'
              ? 'border-[#6366F1] text-[#A5B4FC]'
              : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0]'
          }`}
        >
          มุมมองสรุปตามระบบ (Aggregated)
        </button>
      </div>

      {viewMode === 'granular' ? (
        <>
          {/* Status Toggle Buttons (Pending / Approved / Rejected / All) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="กรองตามสถานะคำขอ">
              {[
                { id: 'pending', label: `รออนุมัติ (${state.approvals.filter((a) => a.status === 'pending').length})` },
                { id: 'approved', label: `อนุมัติแล้ว (${state.approvals.filter((a) => a.status === 'approved').length})` },
                { id: 'rejected', label: `ปฏิเสธ (${state.approvals.filter((a) => a.status === 'rejected').length})` },
                { id: 'all', label: `ทั้งหมด (${state.approvals.length})` },
              ].map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id as typeof statusFilter);
                      setPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#6366F1]/18 border-[#6366F1]/60 text-[#C7D2FE]'
                        : 'bg-[#11141E] border-[#2F364E] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#475569]'
                    }`}
                  >
                    <Check className={`w-3.5 h-3.5 ${active ? 'text-[#818CF8]' : 'text-[#64748B]'}`} />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-[#F59E0B]/25 bg-[#F59E0B]/8">
                <label htmlFor="approver-identity" className="text-[11px] text-[#FBBF24] whitespace-nowrap font-medium">
                  โหมดสาธิต (จำลองบทบาท):
                </label>
                <select
                  id="approver-identity"
                  value={activeApprover}
                  onChange={(e) => setActiveApprover(e.target.value)}
                  className="h-7 px-2 rounded border border-[#2F364E] bg-[#171B28] text-xs text-[#E2E8F0]"
                >
                  {Object.keys(DEMO_APPROVER_ROLES).map((name) => (
                    <option key={name} value={name}>
                      {name} ({getDemoApproverRoles(name).join(', ')})
                    </option>
                  ))}
                </select>
              </div>
              {pendingLowRiskCount > 0 && (
                <button
                  type="button"
                  onClick={() => onBulkApproveLowRisk(activeApprover)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#10B981]/35 bg-[#10B981]/12 text-[#34D399] text-xs font-medium hover:bg-[#10B981]/20 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  อนุมัติความเสี่ยงต่ำ ({pendingLowRiskCount})
                </button>
              )}
            </div>
          </div>

          {/* Table Card with BalkanID Toolbar */}
          <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
            {/* Compact Toolbar */}
            <div className="px-4 py-3 border-b border-[#23283A] flex flex-wrap items-center justify-between gap-3 bg-[#141824]">
              <div className="flex flex-wrap items-center gap-2.5">
                <Filter className="w-4 h-4 text-[#818CF8]" aria-hidden="true" />
                <select
                  aria-label="ตัวกรองที่บันทึกไว้"
                  value={savedFilter}
                  onChange={(e) => {
                    setSavedFilter(e.target.value as typeof savedFilter);
                    setPage(1);
                  }}
                  className="h-8 px-2.5 rounded-md border border-[#2F364E] bg-[#11141E] text-xs text-[#E2E8F0]"
                >
                  <option value="all">ตัวกรอง: ทั้งหมด</option>
                  <option value="high">เฉพาะความเสี่ยงสูง</option>
                  <option value="revoke">เฉพาะคำขอเพิกถอนสิทธิ์</option>
                  <option value="owner">เฉพาะคำขอโอนเจ้าของ</option>
                </select>

                {selectedIds.length > 0 && (
                  <div className="flex items-center gap-2 pl-2 border-l border-[#2F364E]">
                    <span className="text-xs text-[#A5B4FC] font-mono tabular-nums">
                      เลือก {selectedIds.length} รายการ
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBulkDecision('approved')}
                      className="h-7 px-2.5 rounded bg-[#6366F1] text-white text-xs font-medium hover:bg-[#4F46E5] cursor-pointer"
                    >
                      อนุมัติที่เลือก
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkDecision('rejected')}
                      className="h-7 px-2.5 rounded border border-[#F43F5E]/40 bg-[#F43F5E]/15 text-[#FB7185] text-xs font-medium hover:bg-[#F43F5E]/25 cursor-pointer"
                    >
                      ปฏิเสธที่เลือก
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
                <label className="flex items-center gap-1.5">
                  <span>แสดง:</span>
                  <select
                    aria-label="จำนวนแถวต่อหน้า"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="h-7 px-1.5 rounded border border-[#2F364E] bg-[#11141E] text-[#E2E8F0] font-mono tabular-nums"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>
                <span className="font-mono tabular-nums">
                  {filtered.length === 0 ? '0' : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filtered.length)}`} จาก {filtered.length}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="หน้าก่อนหน้า"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1 rounded hover:bg-[#23283A] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="หน้าถัดไป"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1 rounded hover:bg-[#23283A] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* High-Density Data Table */}
            {pageRows.length === 0 ? (
              <div className="p-12 text-center text-sm text-[#94A3B8]">
                ไม่มีคำขออนุมัติที่ตรงกับตัวกรองในขณะนี้
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#23283A] bg-[#171B28] text-[12px] font-medium text-[#94A3B8]">
                      <th className="py-3 pl-4 pr-2 w-9">
                        <input
                          type="checkbox"
                          aria-label="เลือกคำขอรออนุมัติทั้งหมดในหน้านี้"
                          checked={allPendingSelected}
                          onChange={toggleSelectAll}
                          className="rounded border-[#475569] bg-[#11141E] accent-[#6366F1] cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-2.5 whitespace-nowrap">พนักงาน (Entity)</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">ระบบและทรัพยากร</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">การดำเนินการ</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">เคส</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">สถานะ</th>
                      <th className="py-3 px-2 whitespace-nowrap text-center">ผู้อนุมัติ</th>
                      <th className="py-3 px-2 whitespace-nowrap text-center">หมายเหตุ</th>
                      <th className="py-3 pl-2 pr-4 whitespace-nowrap text-right">ตัดสินใจ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2334] text-[13px]">
                    {pageRows.map((item) => {
                      const srcEmp = state.employees.find((e) => e.name === item.fromEmployeeName);
                      const activeRole = getActiveApprovalRole(item);
                      const badge = APPROVER_BADGE[activeRole] ?? {
                        initials: 'IT',
                        tone: 'indigo' as const,
                      };
                      const eligibility = canApproverDecide(item, activeApprover);
                      const isExpanded = expandedId === item.id;
                      const isChecked = selectedIds.includes(item.id);
                      const targetCase = state.cases.find((c) => c.id === item.caseId);
                      const hasSteps = Boolean(item.approvalSteps && item.approvalSteps.length > 1);
                      const stepIdx = (item.currentStepIndex ?? 0) + 1;
                      const stepTotal = item.approvalSteps?.length ?? 1;

                      return (
                        <Fragment key={item.id}>
                          <tr
                            className={`transition-colors ${
                              isChecked ? 'bg-[#6366F1]/10' : 'hover:bg-[#191E2D]'
                            }`}
                          >
                            <td className="py-3 pl-4 pr-2">
                              <input
                                type="checkbox"
                                disabled={item.status !== 'pending'}
                                checked={isChecked}
                                aria-label={`เลือกคำขอ ${item.requestCode}`}
                                onChange={() => toggleRow(item.id)}
                                className="rounded border-[#475569] bg-[#11141E] accent-[#6366F1] disabled:opacity-30 cursor-pointer"
                              />
                            </td>

                            {/* Entity */}
                            <td className="py-3 px-2.5 min-w-[160px] max-w-[180px]">
                              <div className="flex items-center gap-2">
                                <Avatar
                                  name={item.fromEmployeeName}
                                  initials={srcEmp?.initials ?? item.fromEmployeeName.slice(0, 2)}
                                  src={srcEmp?.avatarUrl}
                                  size="sm"
                                />
                                <div className="min-w-0 leading-snug">
                                  <div className="font-medium text-[#F1F5F9] truncate">
                                    {item.fromEmployeeName}
                                  </div>
                                  <div className="text-[11px] text-[#94A3B8] truncate">
                                    → {item.toEmployeeName}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Has Access To */}
                            <td className="py-3 px-2.5 min-w-[190px] max-w-[230px]">
                              <div className="flex items-center gap-2">
                                <SystemIcon system={item.system} />
                                <div className="min-w-0 leading-snug">
                                  <div className="font-medium text-[#E2E8F0] truncate">
                                    {item.itemName}
                                  </div>
                                  <div className="text-[11px] text-[#94A3B8] truncate">
                                    {item.system} · {item.permissionDetail}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Permission / Action */}
                            <td className="py-3 px-2.5 whitespace-nowrap text-[#CBD5E1] text-xs font-medium">
                              {ACTION_LABEL[item.actionType]}
                            </td>

                            {/* Campaign / Case */}
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              <div className="text-xs font-mono tabular-nums text-[#CBD5E1]">
                                {targetCase?.caseCode ?? 'Ad-hoc'}
                              </div>
                              <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                                {item.requestCode}
                              </div>
                            </td>

                            {/* Review Status */}
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              {item.status === 'pending' ? (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border ${
                                    item.riskLevel === 'high'
                                      ? 'bg-[#F43F5E]/12 border-[#F43F5E]/30 text-[#FB7185]'
                                      : item.riskLevel === 'medium'
                                      ? 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#FBBF24]'
                                      : 'bg-[#3B82F6]/12 border-[#3B82F6]/30 text-[#60A5FA]'
                                  }`}
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  {item.riskLevel === 'high'
                                    ? 'รออนุมัติ · สูง'
                                    : item.riskLevel === 'medium'
                                    ? 'รออนุมัติ · กลาง'
                                    : 'รออนุมัติ · ต่ำ'}
                                </span>
                              ) : item.status === 'approved' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[#10B981]/12 border border-[#10B981]/30 text-[#34D399]">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  อนุมัติแล้ว
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[#64748B]/20 border border-[#64748B]/35 text-[#CBD5E1]">
                                  <XCircle className="w-3 h-3 shrink-0" />
                                  ปฏิเสธแล้ว
                                </span>
                              )}
                            </td>

                            {/* Reviewer circular initials badge + step count */}
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex flex-col items-center justify-center gap-0.5" title={activeRole}>
                                <Avatar
                                  name={activeRole}
                                  initials={badge.initials}
                                  size="sm"
                                  tone={badge.tone}
                                />
                                {hasSteps && item.status === 'pending' && (
                                  <span className="text-[10px] font-mono tabular-nums text-[#94A3B8]">
                                    ขั้น {stepIdx}/{stepTotal}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Comments Toggle */}
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                aria-label={`เปิดหมายเหตุและเหตุผล ${item.requestCode}`}
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedId(isExpanded ? null : item.id)}
                                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                                  isExpanded
                                    ? 'bg-[#6366F1]/20 text-[#A5B4FC]'
                                    : 'text-[#64748B] hover:text-[#E2E8F0] hover:bg-[#23283A]'
                                }`}
                              >
                                <MessageSquare className="w-4 h-4" />
                              </button>
                            </td>

                            {/* Quick Approve / Reject Actions */}
                            <td className="py-3 pl-2 pr-4 whitespace-nowrap text-right">
                              {item.status === 'pending' ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label={`อนุมัติ ${item.requestCode}`}
                                    title={eligibility.allowed ? `อนุมัติในฐานะ ${activeApprover}` : eligibility.reason}
                                    onClick={() =>
                                      onDecide(item.id, 'approved', activeApprover, notes[item.id] ?? '')
                                    }
                                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                                      eligibility.allowed
                                        ? 'bg-[#6366F1] text-white hover:bg-[#4F46E5]'
                                        : 'bg-[#1E2436] text-[#64748B] border border-[#2F364E] hover:text-[#CBD5E1]'
                                    }`}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    อนุมัติ
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`ปฏิเสธ ${item.requestCode}`}
                                    title={eligibility.allowed ? 'ปฏิเสธคำขอ' : eligibility.reason}
                                    onClick={() =>
                                      onDecide(item.id, 'rejected', activeApprover, notes[item.id] ?? '')
                                    }
                                    className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-[#2F364E] bg-[#171B28] text-[#FB7185] hover:bg-[#F43F5E]/15 transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-[#64748B] font-mono tabular-nums">
                                  {item.decidedBy ?? '-'}
                                </span>
                              )}
                            </td>
                          </tr>

                          {/* Expandable Justification, Multi-Step Chain & Comment Row */}
                          {isExpanded && (
                            <tr className="bg-[#151926]">
                              <td colSpan={9} className="px-4 py-4">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                  <div className="space-y-2 text-xs min-w-0">
                                    <div className="text-[#E2E8F0] font-medium">
                                      เหตุผลคำขอ: <span className="font-normal text-[#94A3B8]">{item.justification}</span>
                                    </div>
                                    <div className="text-[#64748B] font-mono tabular-nums">
                                      ส่งคำขอเมื่อ {item.requestedAt}
                                      {item.requestedBy ? ` โดย ${item.requestedBy}` : ''}
                                      {` · ขั้นตอนปัจจุบัน: ${activeRole}`}
                                      {item.decidedAt ? ` · ตัดสินใจเมื่อ ${item.decidedAt} โดย ${item.decidedBy}` : ''}
                                    </div>

                                    {item.approvalSteps && item.approvalSteps.length > 1 && (
                                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                        {item.approvalSteps.map((step, i) => (
                                          <div key={i} className="inline-flex items-center gap-1.5">
                                            <span
                                              className={`px-2 py-0.5 rounded text-[11px] border ${
                                                step.status === 'approved'
                                                  ? 'bg-[#10B981]/12 border-[#10B981]/30 text-[#34D399]'
                                                  : step.status === 'rejected'
                                                  ? 'bg-[#F43F5E]/12 border-[#F43F5E]/30 text-[#FB7185]'
                                                  : i === (item.currentStepIndex ?? 0) && item.status === 'pending'
                                                  ? 'bg-[#6366F1]/20 border-[#6366F1]/50 text-[#C7D2FE]'
                                                  : 'bg-[#11141E] border-[#2F364E] text-[#64748B]'
                                              }`}
                                            >
                                              {i + 1}. {step.role}
                                              {step.decidedBy ? ` (${step.decidedBy})` : ''}
                                            </span>
                                            {i < (item.approvalSteps?.length ?? 0) - 1 && (
                                              <span className="text-[#475569]">→</span>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {!eligibility.allowed && item.status === 'pending' && (
                                      <div className="text-[#FBBF24] flex items-center gap-1.5">
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                        {eligibility.reason}
                                      </div>
                                    )}

                                    {item.decisionNote && (
                                      <div className="text-[#A5B4FC]">
                                        บันทึกการพิจารณา: "{item.decisionNote}"
                                      </div>
                                    )}
                                  </div>

                                  {item.status === 'pending' && (
                                    <div className="flex items-center gap-2 shrink-0">
                                      <input
                                        type="text"
                                        aria-label={`หมายเหตุการพิจารณา ${item.requestCode}`}
                                        placeholder="เพิ่มหมายเหตุการพิจารณา..."
                                        value={notes[item.id] ?? ''}
                                        onChange={(e) =>
                                          setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                                        }
                                        className="h-8 w-48 px-3 rounded-md border border-[#2F364E] bg-[#0F121B] text-xs text-[#F1F5F9]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onDecide(item.id, 'approved', activeApprover, notes[item.id] ?? '')
                                        }
                                        className="h-8 px-3 rounded-md bg-[#6366F1] text-white text-xs font-medium hover:bg-[#4F46E5] cursor-pointer whitespace-nowrap"
                                      >
                                        อนุมัติ
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Aggregated System Summary View */
        <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23283A] bg-[#171B28] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-6">ระบบ</th>
                  <th className="py-3 px-4 text-right">คำขอทั้งหมด</th>
                  <th className="py-3 px-4 text-right">รออนุมัติ</th>
                  <th className="py-3 px-4 text-right">ความเสี่ยงสูง</th>
                  <th className="py-3 px-4 text-right">อนุมัติแล้ว</th>
                  <th className="py-3 px-6 text-right">ดูรายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2334] text-sm">
                {aggregatedBySystem.map((row) => (
                  <tr key={row.system} className="hover:bg-[#191E2D] transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-3">
                        <SystemIcon system={row.system} />
                        <span className="font-medium text-[#F1F5F9]">{row.system}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#CBD5E1]">
                      {row.total}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#FBBF24]">
                      {row.pending}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#FB7185]">
                      {row.highRisk}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#34D399]">
                      {row.approved}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('granular');
                          setStatusFilter('all');
                        }}
                        className="text-xs font-medium text-[#A5B4FC] hover:underline cursor-pointer"
                      >
                        เปิดรายการ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
