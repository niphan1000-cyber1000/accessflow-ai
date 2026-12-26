import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { ChecklistGroup, WorkspaceState } from '../types';
import {
  computeChecklistProgress,
  computeContinuityImpacts,
  getCaseCompletionBlockers,
} from '../utils/accessLogic';
import { SystemIcon } from './SystemIcon';

interface ChecklistViewProps {
  state: WorkspaceState;
  selectedCaseId: string;
  onSelectCaseId: (caseId: string) => void;
  onToggleItem: (itemId: string) => void;
  onVerifyEvidence: (itemId: string, evidenceNote: string, verifiedBy: string) => void;
  onCompleteCase: (caseId: string) => void;
}

const WORKFLOW_STAGES = [
  { step: 1, label: '1. HR แจ้งลาออก/ย้าย' },
  { step: 2, label: '2. ตรวจสอบสิทธิ์และทรัพย์สิน' },
  { step: 3, label: '3. AI เสนอแผน' },
  { step: 4, label: '4. หัวหน้า/เจ้าของอนุมัติ' },
  { step: 5, label: '5. โอนและตรวจผล' },
  { step: 6, label: '6. ปิดบัญชีและออกรายงาน' },
];

const GROUPS: ChecklistGroup[] = ['HR', 'IT Admin', 'หัวหน้างาน', 'Security'];

export function ChecklistView({
  state,
  selectedCaseId,
  onSelectCaseId,
  onToggleItem,
  onVerifyEvidence,
  onCompleteCase,
}: ChecklistViewProps) {
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, string>>({});
  const [verifierName, setVerifierName] = useState('เอกชัย บุญมี');

  const currentCase =
    state.cases.find((c) => c.id === selectedCaseId) ?? state.cases[0];
  const srcEmp = state.employees.find((e) => e.id === currentCase?.sourceEmployeeId);
  const tgtEmp = state.employees.find((e) => e.id === currentCase?.targetEmployeeId);

  const items = state.checklists.filter((i) => i.caseId === currentCase?.id);
  const progress = computeChecklistProgress(items);
  const blockers = currentCase ? getCaseCompletionBlockers(state, currentCase.id) : [];
  const continuityImpacts =
    currentCase && currentCase.status !== 'completed'
      ? computeContinuityImpacts(state, currentCase.sourceEmployeeId)
      : [];

  if (!currentCase) {
    return (
      <div className="bg-[#11141E] border border-[#23283A] rounded-xl p-12 text-center text-sm text-[#94A3B8]">
        ยังไม่มีเคสโอนย้ายที่กำลังดำเนินการ
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">เช็กลิสต์ปิดบัญชีและส่งมอบงาน</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            ตรวจสอบความครบถ้วนและยืนยันหลักฐาน (Evidence) ทั้ง 6 ขั้นตอนก่อนปิดบัญชีเดิมและออกรายงาน Audit
          </p>
        </div>

        <select
          aria-label="เลือกเคสโอนย้าย"
          value={currentCase.id}
          onChange={(e) => onSelectCaseId(e.target.value)}
          className="h-10 px-3 rounded-lg border border-[#2F364E] bg-[#11141E] text-sm text-[#F1F5F9] min-w-[260px]"
        >
          {state.cases.map((c) => {
            const emp = state.employees.find((e) => e.id === c.sourceEmployeeId);
            return (
              <option key={c.id} value={c.id}>
                {c.caseCode} — {emp?.name ?? c.id} ({c.status === 'completed' ? 'เสร็จสิ้น' : 'กำลังดำเนินการ'})
              </option>
            );
          })}
        </select>
      </div>

      {/* Progress & 6-Stage Strip */}
      <section className="bg-[#11141E] border border-[#23283A] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[#94A3B8]">
              {currentCase.caseCode} · {currentCase.caseType === 'offboarding' ? 'Offboarding' : 'Internal Transfer'} · มีผล{' '}
              <span className="font-mono tabular-nums">{currentCase.effectiveDate}</span>
            </div>
            <h2 className="text-lg font-semibold text-[#F8FAFC] mt-0.5">
              {srcEmp?.name} → {tgtEmp?.name}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-1">{currentCase.summary}</p>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <div className="text-3xl font-bold font-mono tabular-nums text-[#F8FAFC]">
              {progress.percent}%
            </div>
            <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
              {progress.completed} / {progress.total} รายการเสร็จสิ้น
            </div>
          </div>
        </div>

        <div className="h-2.5 w-full bg-[#1C2233] rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              progress.percent === 100 && blockers.length === 0 ? 'bg-[#10B981]' : 'bg-[#6366F1]'
            }`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          {WORKFLOW_STAGES.map((st) => {
            const done = st.step < currentCase.currentStage || currentCase.status === 'completed';
            const active = st.step === currentCase.currentStage && currentCase.status !== 'completed';
            return (
              <div
                key={st.step}
                className={`px-3 py-2 rounded-lg border text-xs ${
                  done
                    ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399] font-medium'
                    : active
                    ? 'border-[#6366F1]/70 bg-[#6366F1]/20 text-[#C7D2FE] font-semibold'
                    : 'border-[#23283A] bg-[#171B28] text-[#64748B]'
                }`}
              >
                {st.label}
              </div>
            );
          })}
        </div>

        {/* P0-2 Case Completion Blockers Panel */}
        {currentCase.status !== 'completed' && blockers.length > 0 && (
          <div
            role="region"
            aria-label="เงื่อนไขที่ยังบล็อกการปิดเคส"
            className="rounded-lg border border-[#F43F5E]/30 bg-[#F43F5E]/8 p-4 space-y-2"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FB7185]">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              ไม่สามารถปิดเคสได้จนกว่าจะแก้ไขเงื่อนไขบังคับครบทั้ง {blockers.length} ข้อ
            </div>
            <ul className="space-y-1.5 text-xs text-[#FECDD3] pl-6 list-disc">
              {blockers.map((b, idx) => (
                <li key={`${b.code}-${idx}`}>
                  <span className="font-medium">{b.label}</span>
                  <span className="text-[#FDA4AF]/80"> — {b.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#23283A]">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8]">
            <span>
              {currentCase.status === 'completed'
                ? 'เคสนี้ปิดบัญชีและออกรายงาน Audit เรียบร้อยแล้ว'
                : blockers.length > 0
                ? `ยังติดเงื่อนไขบังคับ ${blockers.length} ข้อก่อนปิดบัญชีได้`
                : 'เงื่อนไขบังคับและหลักฐานทั้งหมดครบถ้วนแล้ว สามารถยืนยันปิดบัญชีได้'}
            </span>
            {currentCase.status !== 'completed' && (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2.5 py-1.5 text-[11px] text-[#FDE68A]">
                <span className="font-semibold text-[#FBBF24]">
                  โหมดสาธิต (Simulated Verification):
                </span>
                <label className="inline-flex items-center gap-1.5">
                  <span>ผู้ตรวจหลักฐาน:</span>
                  <select
                    aria-label="ผู้ยืนยันหลักฐาน"
                    value={verifierName}
                    onChange={(e) => setVerifierName(e.target.value)}
                    className="h-7 px-2 rounded border border-[#F59E0B]/40 bg-[#171B28] text-xs text-[#E2E8F0]"
                  >
                    <option value="เอกชัย บุญมี">เอกชัย บุญมี</option>
                    <option value="นพดล รัตนชัย">นพดล รัตนชัย</option>
                    <option value="พิมพ์ลภัส ทรงธรรม">พิมพ์ลภัส ทรงธรรม</option>
                  </select>
                </label>
                <span className="text-[#FDE68A]/80">
                  (ระบบจริงจะดึงตัวตนจาก SSO และหลักฐานจากระบบต้นทางอัตโนมัติ)
                </span>
              </div>
            )}
          </div>

          {currentCase.status !== 'completed' && (
            <button
              type="button"
              disabled={blockers.length > 0}
              onClick={() => onCompleteCase(currentCase.id)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] text-[#052E16] text-xs font-semibold hover:bg-[#34D399] disabled:bg-[#1E2436] disabled:text-[#64748B] disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileCheck2 className="w-4 h-4" />
              ยืนยันปิดบัญชีและออกรายงาน Audit
            </button>
          )}
        </div>
      </section>

      {/* Business Continuity Impact Analysis */}
      {continuityImpacts.length > 0 && (
        <section
          aria-label="การวิเคราะห์ผลกระทบต่อความต่อเนื่องทางธุรกิจ"
          className="bg-[#11141E] border border-[#F59E0B]/30 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-[#F59E0B]/20 bg-[#F59E0B]/8 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#FBBF24]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              ผลกระทบหากปิดบัญชีทันที (Business Continuity Impact)
            </div>
            <span className="text-xs font-mono tabular-nums text-[#FDE68A]">
              {continuityImpacts.length} จุดเสี่ยง
            </span>
          </div>
          <div className="divide-y divide-[#1E2334]">
            {continuityImpacts.map((imp) => (
              <div key={imp.id} className="px-5 py-3 flex items-start gap-3 text-xs">
                <SystemIcon system={imp.system} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[#F1F5F9]">{imp.title}</div>
                  <div className="text-[#94A3B8] mt-0.5">{imp.detail}</div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-medium border ${
                    imp.severity === 'high'
                      ? 'bg-[#F43F5E]/12 border-[#F43F5E]/30 text-[#FB7185]'
                      : 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#FBBF24]'
                  }`}
                >
                  {imp.severity === 'high' ? 'กระทบสูง' : 'กระทบกลาง'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {GROUPS.map((group) => {
          const groupItems = items.filter((i) => i.group === group);
          if (groupItems.length === 0) return null;
          return (
            <section
              key={group}
              className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[#23283A] bg-[#171B28] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F1F5F9]">{group}</h3>
                <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                  {groupItems.filter((i) => i.completed).length}/{groupItems.length}
                </span>
              </div>
              <ul className="divide-y divide-[#1E2334]">
                {groupItems.map((item) => {
                  const verified = item.evidenceStatus === 'verified';
                  return (
                    <li key={item.id} className="p-4 hover:bg-[#191E2D] transition-colors space-y-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleItem(item.id)}
                        disabled={currentCase.status === 'completed'}
                        className="w-full text-left flex items-start gap-3 cursor-pointer disabled:cursor-default group"
                      >
                        {item.completed ? (
                          <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-5 h-5 text-[#475569] group-hover:text-[#818CF8] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-medium ${
                                item.completed ? 'line-through text-[#64748B]' : 'text-[#F1F5F9]'
                              }`}
                            >
                              {item.title}
                            </span>
                            {item.mandatory && verified && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#10B981]/12 border border-[#10B981]/30 text-[#34D399]">
                                <ShieldCheck className="w-3 h-3" />
                                ยืนยันหลักฐานแล้ว
                              </span>
                            )}
                            {item.mandatory && item.completed && !verified && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F59E0B]/12 border border-[#F59E0B]/30 text-[#FBBF24]">
                                รอหลักฐานยืนยัน
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#94A3B8] mt-0.5">{item.description}</p>
                          <div className="text-[11px] text-[#64748B] mt-1.5 font-mono tabular-nums">
                            ผู้รับผิดชอบ: {item.assignee} · กำหนด {item.dueDate}
                            {item.completedAt ? ` · เสร็จเมื่อ ${item.completedAt}` : ''}
                          </div>
                        </div>
                      </button>

                      {/* P1-2 Evidence Verification Box */}
                      {item.mandatory && verified && item.evidenceNote && (
                        <div className="ml-8 text-[11px] text-[#94A3B8] bg-[#0F121B] border border-[#23283A] rounded-md px-3 py-1.5">
                          <span className="text-[#34D399] font-medium">หลักฐาน:</span> {item.evidenceNote}
                          {item.verifiedBy ? ` · ตรวจโดย ${item.verifiedBy}` : ''}
                          {item.verifiedAt ? ` (${item.verifiedAt})` : ''}
                        </div>
                      )}

                      {currentCase.status !== 'completed' && item.mandatory && item.completed && !verified && (
                        <div className="ml-8 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label={`ระบุหลักฐานสำหรับ ${item.title}`}
                            placeholder="ระบุเลขอ้างอิง/หลักฐาน เช่น ENTRA-LOG-992"
                            value={evidenceDrafts[item.id] ?? ''}
                            onChange={(e) =>
                              setEvidenceDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="flex-1 h-8 px-2.5 rounded-md border border-[#2F364E] bg-[#0F121B] text-xs text-[#F1F5F9] placeholder:text-[#64748B]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onVerifyEvidence(item.id, evidenceDrafts[item.id] ?? '', verifierName);
                              setEvidenceDrafts((prev) => ({ ...prev, [item.id]: '' }));
                            }}
                            className="h-8 px-3 rounded-md bg-[#6366F1] text-white text-xs font-medium hover:bg-[#4F46E5] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            ยืนยันหลักฐาน
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
