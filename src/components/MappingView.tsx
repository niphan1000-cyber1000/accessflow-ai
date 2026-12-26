import { useMemo, useState } from 'react';
import {
  Sparkles,
  Send,
  ShieldAlert,
  CheckCircle2,
  ArrowRight,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import type { AiAnalysisResult, WorkspaceState } from '../types';
import {
  comparePermissions,
  computeContinuityImpacts,
  type PermissionDiffCategory,
} from '../utils/accessLogic';
import { Avatar } from './Avatar';
import { SystemIcon } from './SystemIcon';

interface MappingViewProps {
  state: WorkspaceState;
  sourceId: string;
  targetId: string;
  onChangePair: (sourceId: string, targetId: string) => void;
  onSubmitPlan: (sourceId: string, targetId: string, count: number) => void;
  onRecordAiAudit: (sourceName: string, targetName: string, riskLevel: string) => void;
}

const CATEGORY_META: Record<PermissionDiffCategory, { label: string; color: string }> = {
  transfer_recommended: { label: 'แนะนำโอนสิทธิ์', color: 'text-[#60A5FA]' },
  already_granted: { label: 'มีสิทธิ์อยู่แล้ว', color: 'text-[#34D399]' },
  review_required: { label: 'รอเจ้าของระบบอนุมัติ', color: 'text-[#FBBF24]' },
  revoke_privileged: { label: 'ห้ามโอนอัตโนมัติ (เพิกถอน)', color: 'text-[#FB7185]' },
};

export function MappingView({
  state,
  sourceId,
  targetId,
  onChangePair,
  onSubmitPlan,
  onRecordAiAudit,
}: MappingViewProps) {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [planSubmitted, setPlanSubmitted] = useState(false);

  const sourceEmp = state.employees.find((e) => e.id === sourceId) ?? state.employees[0];
  const targetEmp = state.employees.find((e) => e.id === targetId) ?? state.employees[1];

  const sourceEnts = useMemo(
    () => state.entitlements.filter((e) => e.employeeId === sourceEmp?.id),
    [state.entitlements, sourceEmp?.id]
  );
  const targetEnts = useMemo(
    () => state.entitlements.filter((e) => e.employeeId === targetEmp?.id),
    [state.entitlements, targetEmp?.id]
  );
  const sourceAssets = useMemo(
    () => state.assets.filter((a) => a.currentOwnerId === sourceEmp?.id),
    [state.assets, sourceEmp?.id]
  );

  const rows = useMemo(
    () => comparePermissions(sourceEnts, targetEnts),
    [sourceEnts, targetEnts]
  );

  const activeSourceCase = useMemo(
    () =>
      state.cases.find(
        (c) => c.sourceEmployeeId === sourceEmp?.id && c.status !== 'completed'
      ),
    [state.cases, sourceEmp?.id]
  );

  const hasTargetConflict = Boolean(
    activeSourceCase && activeSourceCase.targetEmployeeId !== targetEmp?.id
  );
  const linkedCase =
    activeSourceCase && activeSourceCase.targetEmployeeId === targetEmp?.id
      ? activeSourceCase
      : undefined;
  const conflictTargetEmp = hasTargetConflict
    ? state.employees.find((e) => e.id === activeSourceCase?.targetEmployeeId)
    : undefined;

  const continuityImpacts = useMemo(
    () => (sourceEmp ? computeContinuityImpacts(state, sourceEmp.id) : []),
    [state, sourceEmp]
  );

  const counts = {
    transfer: rows.filter((r) => r.category === 'transfer_recommended').length,
    already: rows.filter((r) => r.category === 'already_granted').length,
    review: rows.filter((r) => r.category === 'review_required').length,
    revoke: rows.filter((r) => r.category === 'revoke_privileged').length,
  };

  const handleAnalyzeWithAi = async () => {
    if (!sourceEmp || !targetEmp) return;
    setAiLoading(true);
    setAiError('');
    setAiResult(null);

    try {
      const response = await fetch('/api/ai/analyze-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceEmployee: sourceEmp.name,
          sourceRole: sourceEmp.role,
          targetEmployee: targetEmp.name,
          targetRole: targetEmp.role,
          department: sourceEmp.department,
          entitlements: sourceEnts.map((e) => ({
            system: e.system,
            resource: e.resourceName,
            role: e.permissionRole,
            privilege: e.privilegeLevel,
            risk: e.riskFlag,
          })),
          assets: sourceAssets.map((a) => ({
            system: a.system,
            name: a.name,
            criticality: a.criticality,
          })),
        }),
      });

      const data = (await response.json()) as {
        analysis?: AiAnalysisResult;
        error?: string;
      };

      if (!response.ok || !data.analysis) {
        setAiError(data.error ?? 'ไม่สามารถวิเคราะห์ด้วย AI ได้ในขณะนี้');
        return;
      }

      setAiResult(data.analysis);
      onRecordAiAudit(sourceEmp.name, targetEmp.name, data.analysis.riskLevel);
    } catch {
      setAiError('เกิดปัญหาในการเชื่อมต่อเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmitPlan = () => {
    if (!sourceEmp || !targetEmp) return;
    const actionable = rows.filter((r) => r.category !== 'already_granted').length;
    onSubmitPlan(sourceEmp.id, targetEmp.id, actionable);
    setPlanSubmitted(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            เทียบสิทธิ์การใช้งาน (Least Privilege)
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            เปรียบเทียบสิทธิ์ระหว่างพนักงานเดิมกับผู้รับช่วงต่อ โดยไม่โอนสิทธิ์ Admin หรือสิทธิ์ตกค้างโดยอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleAnalyzeWithAi}
            disabled={aiLoading || sourceEmp?.id === targetEmp?.id}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#2F364E] bg-[#171B28] text-sm font-medium text-[#E2E8F0] hover:bg-[#1F2537] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#A5B4FC]" />}
            วิเคราะห์ด้วย AI (Gemini)
          </button>

          <button
            type="button"
            onClick={handleSubmitPlan}
            disabled={rows.length === 0 || sourceEmp?.id === targetEmp?.id || hasTargetConflict}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6366F1] text-white text-sm font-medium hover:bg-[#4F46E5] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            ส่งแผนเข้าศูนย์อนุมัติ
          </button>
        </div>
      </div>

      {/* Employee Pair Selector */}
      <div className="bg-[#11141E] border border-[#23283A] rounded-xl p-5 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-center">
        <div>
          <label htmlFor="map-source" className="block text-xs font-medium text-[#94A3B8] mb-2">
            พนักงานเดิม (ลาออก / ย้ายแผนก)
          </label>
          <div className="flex items-center gap-3">
            <Avatar
              name={sourceEmp?.name ?? ''}
              initials={sourceEmp?.initials ?? '?'}
              src={sourceEmp?.avatarUrl}
              size="md"
            />
            <select
              id="map-source"
              value={sourceEmp?.id ?? ''}
              onChange={(e) => {
                onChangePair(e.target.value, targetEmp?.id ?? '');
                setAiResult(null);
                setPlanSubmitted(false);
              }}
              className="flex-1 h-10 px-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9]"
            >
              {state.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} — {emp.role}
                </option>
              ))}
            </select>
          </div>
        </div>

        <ArrowRight className="w-5 h-5 text-[#64748B] hidden md:block mx-2 md:mt-6" aria-hidden="true" />

        <div>
          <label htmlFor="map-target" className="block text-xs font-medium text-[#94A3B8] mb-2">
            ผู้รับช่วงต่อ (คนใหม่)
          </label>
          <div className="flex items-center gap-3">
            <Avatar
              name={targetEmp?.name ?? ''}
              initials={targetEmp?.initials ?? '?'}
              src={targetEmp?.avatarUrl}
              size="md"
            />
            <select
              id="map-target"
              value={targetEmp?.id ?? ''}
              onChange={(e) => {
                onChangePair(sourceEmp?.id ?? '', e.target.value);
                setAiResult(null);
                setPlanSubmitted(false);
              }}
              className="flex-1 h-10 px-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9]"
            >
              {state.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} — {emp.role}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#11141E] border border-[#23283A] rounded-xl p-4">
          <div className="text-xs text-[#94A3B8]">แนะนำโอนสิทธิ์</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#60A5FA]">
            {counts.transfer}
          </div>
        </div>
        <div className="bg-[#11141E] border border-[#23283A] rounded-xl p-4">
          <div className="text-xs text-[#94A3B8]">มีสิทธิ์เทียบเท่าอยู่แล้ว</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#34D399]">
            {counts.already}
          </div>
        </div>
        <div className="bg-[#11141E] border border-[#23283A] rounded-xl p-4">
          <div className="text-xs text-[#94A3B8]">รอเจ้าของระบบพิจารณา</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#FBBF24]">
            {counts.review}
          </div>
        </div>
        <div className="bg-[#11141E] border border-[#23283A] rounded-xl p-4">
          <div className="text-xs text-[#94A3B8]">ห้ามโอนอัตโนมัติ (เพิกถอน)</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#FB7185]">
            {counts.revoke}
          </div>
        </div>
      </div>

      {/* Linked Case & Business Continuity Summary */}
      <div
        className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs border ${
          hasTargetConflict
            ? 'bg-[#251319] border-[#F43F5E]/40'
            : 'bg-[#141824] border-[#23283A]'
        }`}
      >
        <div className="text-[#CBD5E1]">
          <span className="text-[#94A3B8]">เคสที่จะผูกคำขออนุมัติ: </span>
          {hasTargetConflict ? (
            <span className="text-[#FB7185] font-medium">
              ขัดแย้งกับเคส {activeSourceCase?.caseCode} (ระบุผู้รับช่วงต่อเป็น {conflictTargetEmp?.name ?? activeSourceCase?.targetEmployeeId}) — กรุณาเลือกผู้รับช่วงต่อให้ตรงกันก่อนส่งแผน
            </span>
          ) : linkedCase ? (
            <span className="font-mono font-semibold text-[#A5B4FC]">
              {linkedCase.caseCode} ({linkedCase.caseType === 'offboarding' ? 'Offboarding' : 'Internal Transfer'})
            </span>
          ) : (
            <span className="text-[#FBBF24]">
              ยังไม่มีเคสเปิดอยู่ — ระบบจะสร้างเคสใหม่ผูกกับพนักงานคู่นี้อัตโนมัติเมื่อส่งแผน
            </span>
          )}
        </div>
        {continuityImpacts.length > 0 && (
          <div className="flex items-center gap-2 text-[#FBBF24] shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              พบผลกระทบหากปิดบัญชีทันที <strong className="font-mono tabular-nums">{continuityImpacts.length}</strong> จุด ({continuityImpacts[0].title})
            </span>
          </div>
        )}
      </div>

      {planSubmitted && (
        <div
          role="status"
          className="bg-[#10B981]/10 border border-[#10B981]/30 rounded-xl p-4 flex items-center gap-3 text-sm text-[#34D399]"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>
            ส่งแผนโอนย้ายสิทธิ์และคำขอเพิกถอนเข้าสู่ศูนย์อนุมัติแล้ว ระบบไม่ดำเนินการเปลี่ยนสิทธิ์ใดๆ จนกว่าหัวหน้าและเจ้าของระบบจะอนุมัติ
          </span>
        </div>
      )}

      {aiError && (
        <div
          role="alert"
          className="bg-[#F43F5E]/10 border border-[#F43F5E]/30 rounded-xl p-4 flex items-start gap-3 text-sm text-[#FB7185]"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{aiError}</span>
        </div>
      )}

      {aiResult && (
        <section
          aria-label="ผลการวิเคราะห์จาก Gemini AI"
          className="bg-[#11141E] border border-[#6366F1]/40 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#23283A]">
            <h2 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#818CF8]" />
              บทวิเคราะห์สิทธิ์และความเสี่ยงจาก AI
            </h2>
            <span className="text-xs font-semibold text-[#FBBF24]">
              ระดับความเสี่ยงโดยรวม: {aiResult.riskLevel}
            </span>
          </div>

          <p className="text-sm text-[#CBD5E1] leading-relaxed">{aiResult.summary}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div>
              <h3 className="text-xs font-semibold text-[#FB7185] mb-2">
                สิทธิ์ที่ต้องเพิกถอนและห้ามโอนอัตโนมัติ
              </h3>
              <ul className="space-y-1.5 text-sm text-[#CBD5E1] list-disc pl-5">
                {aiResult.revokeImmediately.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#34D399] mb-2">
                สิทธิ์และทรัพย์สินที่แนะนำให้โอน
              </h3>
              <ul className="space-y-1.5 text-sm text-[#CBD5E1] list-disc pl-5">
                {aiResult.recommendedTransfers.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#FBBF24] mb-2">
                ผลกระทบหากปิดบัญชีทันที (Impact Analysis)
              </h3>
              <ul className="space-y-1.5 text-sm text-[#CBD5E1] list-disc pl-5">
                {aiResult.impactAnalysis.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#60A5FA] mb-2">
                ข้อเสนอแนะเพิ่มเติมสำหรับเช็กลิสต์
              </h3>
              <ul className="space-y-1.5 text-sm text-[#CBD5E1] list-disc pl-5">
                {aiResult.checklistSuggestions.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Comparison Table */}
      <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#94A3B8]">
            พนักงานต้นทางไม่มีรายการสิทธิ์ที่ต้องเปรียบเทียบ
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23283A] bg-[#171B28] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-6 whitespace-nowrap">ระบบ / ทรัพยากร</th>
                  <th className="py-3 px-4 whitespace-nowrap">สิทธิ์คนเดิม</th>
                  <th className="py-3 px-4 whitespace-nowrap">สิทธิ์คนใหม่ปัจจุบัน</th>
                  <th className="py-3 px-6 whitespace-nowrap">ข้อเสนอแนะ (Least Privilege)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2334] text-[13px]">
                {rows.map((row) => {
                  const meta = CATEGORY_META[row.category];
                  return (
                    <tr key={row.entitlement.id} className="hover:bg-[#191E2D] transition-colors">
                      <td className="py-4 px-6 min-w-[240px]">
                        <div className="flex items-center gap-3">
                          <SystemIcon system={row.entitlement.system} />
                          <div>
                            <div className="font-medium text-[#F1F5F9]">
                              {row.entitlement.resourceName}
                            </div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">
                              {row.entitlement.system} · {row.entitlement.businessContext}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="text-[#E2E8F0]">{row.entitlement.permissionRole}</span>
                        {row.entitlement.privilegeLevel === 'admin' && (
                          <span className="flex items-center gap-1 text-[11px] text-[#FB7185] font-semibold mt-0.5">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Admin
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap text-[#94A3B8]">
                        {row.targetCurrentRole ?? 'ยังไม่มีสิทธิ์'}
                      </td>
                      <td className="py-4 px-6 min-w-[240px]">
                        <div className={`text-xs font-semibold ${meta.color}`}>{meta.label}</div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5">{row.recommendation}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
