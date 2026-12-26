import { useState } from 'react';
import { CheckCircle2, Circle, FileCheck2 } from 'lucide-react';
import type { ChecklistGroup, WorkspaceState } from '../types';
import { computeChecklistProgress } from '../utils/accessLogic';

interface ChecklistViewProps {
  state: WorkspaceState;
  onToggleItem: (itemId: string) => void;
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
  onToggleItem,
  onCompleteCase,
}: ChecklistViewProps) {
  const [selectedCaseId, setSelectedCaseId] = useState(state.cases[0]?.id ?? '');

  const currentCase =
    state.cases.find((c) => c.id === selectedCaseId) ?? state.cases[0];
  const srcEmp = state.employees.find((e) => e.id === currentCase?.sourceEmployeeId);
  const tgtEmp = state.employees.find((e) => e.id === currentCase?.targetEmployeeId);

  const items = state.checklists.filter((i) => i.caseId === currentCase?.id);
  const progress = computeChecklistProgress(items);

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
            ตรวจสอบความครบถ้วนของงานทั้ง 6 ขั้นตอนก่อนปิดบัญชีเดิมและออกรายงาน Audit
          </p>
        </div>

        <select
          aria-label="เลือกเคสโอนย้าย"
          value={currentCase.id}
          onChange={(e) => setSelectedCaseId(e.target.value)}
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
              progress.percent === 100 ? 'bg-[#10B981]' : 'bg-[#6366F1]'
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

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#23283A]">
          <span className="text-xs text-[#94A3B8]">
            {currentCase.status === 'completed'
              ? 'เคสนี้ปิดบัญชีและออกรายงาน Audit เรียบร้อยแล้ว'
              : progress.mandatoryRemaining > 0
              ? `เหลือรายการบังคับอีก ${progress.mandatoryRemaining} รายการก่อนปิดบัญชีได้`
              : 'รายการบังคับครบถ้วนแล้ว สามารถยืนยันปิดบัญชีได้'}
          </span>

          {currentCase.status !== 'completed' && (
            <button
              type="button"
              disabled={progress.mandatoryRemaining > 0}
              onClick={() => onCompleteCase(currentCase.id)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] text-[#052E16] text-xs font-semibold hover:bg-[#34D399] disabled:bg-[#1E2436] disabled:text-[#64748B] disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileCheck2 className="w-4 h-4" />
              ยืนยันปิดบัญชีและออกรายงาน Audit
            </button>
          )}
        </div>
      </section>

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
                {groupItems.map((item) => (
                  <li key={item.id} className="p-4 hover:bg-[#191E2D] transition-colors">
                    <button
                      type="button"
                      onClick={() => onToggleItem(item.id)}
                      className="w-full text-left flex items-start gap-3 cursor-pointer group"
                    >
                      {item.completed ? (
                        <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-[#475569] group-hover:text-[#818CF8] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-medium ${
                            item.completed ? 'line-through text-[#64748B]' : 'text-[#F1F5F9]'
                          }`}
                        >
                          {item.title}
                        </div>
                        <p className="text-xs text-[#94A3B8] mt-0.5">{item.description}</p>
                        <div className="text-[11px] text-[#64748B] mt-1.5 font-mono tabular-nums">
                          ผู้รับผิดชอบ: {item.assignee} · กำหนด {item.dueDate}
                          {item.completedAt ? ` · เสร็จเมื่อ ${item.completedAt}` : ''}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
