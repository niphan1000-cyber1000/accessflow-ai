import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  Clock,
  FolderX,
  Users,
  Sparkles,
} from 'lucide-react';
import type { EnterpriseSystem, NavSection, WorkspaceState } from '../types';
import { ALL_SYSTEMS } from '../data/seedData';
import { computeRiskSummary } from '../utils/accessLogic';
import { Avatar } from './Avatar';
import { SystemIcon } from './SystemIcon';

interface DashboardViewProps {
  state: WorkspaceState;
  onNavigate: (section: NavSection) => void;
  onInspectMapping: (sourceId: string, targetId: string) => void;
  onFilterDiscoveryBySystem: (system: EnterpriseSystem) => void;
  onAskAiFromDashboard: (question: string) => void;
}

const STAGE_LABELS: Record<number, string> = {
  1: '1. แจ้งลาออก/ย้าย',
  2: '2. ตรวจสอบสิทธิ์',
  3: '3. AI เสนอแผน',
  4: '4. รอการอนุมัติ',
  5: '5. โอนและตรวจผล',
  6: '6. ปิดบัญชีแล้ว',
};

export function DashboardView({
  state,
  onNavigate,
  onInspectMapping,
  onFilterDiscoveryBySystem,
  onAskAiFromDashboard,
}: DashboardViewProps) {
  const [quickPrompt, setQuickPrompt] = useState('');
  const summary = computeRiskSummary(state, ALL_SYSTEMS);
  const maxSystemTotal = Math.max(...summary.systemBreakdown.map((s) => s.total), 1);

  const handleQuickAsk = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed) return;
    onAskAiFromDashboard(trimmed);
    setQuickPrompt('');
  };

  const kpis = [
    {
      label: 'เคสที่รอโอนสิทธิ์',
      value: summary.pendingTransfers,
      sub: 'Offboarding และย้ายแผนก',
      icon: Users,
      tone: 'text-[#F8FAFC]',
      iconColor: 'text-[#818CF8]',
      target: 'checklist' as NavSection,
    },
    {
      label: 'คำขอรออนุมัติ',
      value: summary.pendingApprovals,
      sub: 'รอหัวหน้า / เจ้าของระบบ',
      icon: Clock,
      tone: summary.pendingApprovals > 0 ? 'text-[#FBBF24]' : 'text-[#34D399]',
      iconColor: summary.pendingApprovals > 0 ? 'text-[#FBBF24]' : 'text-[#34D399]',
      target: 'approvals' as NavSection,
    },
    {
      label: 'สิทธิ์เสี่ยง / ตกค้าง',
      value: summary.highRiskResidual,
      sub: 'Admin หรือเกินความจำเป็น',
      icon: AlertTriangle,
      tone: summary.highRiskResidual > 0 ? 'text-[#FB7185]' : 'text-[#34D399]',
      iconColor: summary.highRiskResidual > 0 ? 'text-[#FB7185]' : 'text-[#34D399]',
      target: 'discovery' as NavSection,
    },
    {
      label: 'ทรัพย์สินไม่มีเจ้าของ',
      value: summary.orphanedAssets,
      sub: 'ไฟล์ / ทีม / รายงานตกค้าง',
      icon: FolderX,
      tone: summary.orphanedAssets > 0 ? 'text-[#FB7185]' : 'text-[#34D399]',
      iconColor: summary.orphanedAssets > 0 ? 'text-[#FB7185]' : 'text-[#34D399]',
      target: 'ownership' as NavSection,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            ภาพรวมการโอนย้ายสิทธิ์และความรับผิดชอบ
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8] max-w-2xl">
            ติดตามสถานะ Offboarding การย้ายแผนก สิทธิ์ระดับสูงที่ต้องเพิกถอน และทรัพย์สินข้อมูลที่รอผู้รับช่วงต่อ
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('approvals')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#2F364E] bg-[#171B28] text-sm font-medium text-[#E2E8F0] hover:bg-[#1F2537] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          เปิดศูนย์อนุมัติสิทธิ์
          <ArrowRight className="w-4 h-4 text-[#818CF8]" />
        </button>
      </div>

      {/* KPI Summary Grid */}
      <section aria-label="ตัวชี้วัดสำคัญ" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.target)}
              className="text-left bg-[#11141E] border border-[#23283A] rounded-xl p-5 hover:border-[#6366F1]/50 hover:bg-[#151926] transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#94A3B8]">{kpi.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${kpi.iconColor}`} />
              </div>
              <div className={`mt-3 text-3xl font-bold font-mono tabular-nums ${kpi.tone}`}>
                {kpi.value}
              </div>
              <div className="mt-1.5 text-xs text-[#64748B] flex items-center justify-between">
                <span>{kpi.sub}</span>
                <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#A5B4FC]" />
              </div>
            </button>
          );
        })}
      </section>

      {/* Main Balanced Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          <section
            aria-label="รายการเคสโอนย้ายที่กำลังดำเนินการ"
            className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#23283A] bg-[#141824] flex items-center justify-between gap-4">
              <h2 className="text-sm font-semibold text-[#F1F5F9]">เคสโอนย้ายที่กำลังดำเนินการ</h2>
              <button
                type="button"
                onClick={() => onNavigate('checklist')}
                className="text-xs font-medium text-[#A5B4FC] hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                ดูเช็กลิสต์ทั้งหมด
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#23283A] text-xs font-medium text-[#94A3B8] bg-[#171B28]">
                    <th className="py-3 px-6 whitespace-nowrap">พนักงานต้นทาง</th>
                    <th className="py-3 px-4 whitespace-nowrap">ผู้รับช่วงต่อ</th>
                    <th className="py-3 px-4 whitespace-nowrap">ขั้นตอนปัจจุบัน</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">วันที่มีผล</th>
                    <th className="py-3 px-6 whitespace-nowrap text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2334] text-sm">
                  {state.cases.map((c) => {
                    const src = state.employees.find((e) => e.id === c.sourceEmployeeId);
                    const tgt = state.employees.find((e) => e.id === c.targetEmployeeId);
                    return (
                      <tr key={c.id} className="hover:bg-[#191E2D] transition-colors">
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3 min-w-[180px]">
                            <Avatar
                              name={src?.name ?? '-'}
                              initials={src?.initials ?? '?'}
                              src={src?.avatarUrl}
                              size="sm"
                            />
                            <div>
                              <div className="font-medium text-[#F1F5F9] whitespace-nowrap">
                                {src?.name ?? 'ไม่พบข้อมูล'}
                              </div>
                              <div className="text-xs text-[#64748B] whitespace-nowrap">
                                {c.caseCode} · {c.caseType === 'offboarding' ? 'ลาออก' : 'ย้ายแผนก'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[#CBD5E1]">
                          {tgt?.name ?? '-'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-[#E2E8F0] font-medium text-xs">
                            {STAGE_LABELS[c.currentStage] ?? c.status}
                          </div>
                          <div
                            className={`text-xs mt-0.5 ${
                              c.riskLevel === 'high'
                                ? 'text-[#FB7185]'
                                : c.riskLevel === 'medium'
                                ? 'text-[#FBBF24]'
                                : 'text-[#34D399]'
                            }`}
                          >
                            ความเสี่ยง{c.riskLevel === 'high' ? 'สูง' : c.riskLevel === 'medium' ? 'ปานกลาง' : 'ต่ำ'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-right font-mono tabular-nums text-xs text-[#94A3B8]">
                          {c.effectiveDate}
                        </td>
                        <td className="py-3.5 px-6 whitespace-nowrap text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (src && tgt) onInspectMapping(src.id, tgt.id);
                            }}
                            className="text-xs font-medium text-[#A5B4FC] hover:text-white hover:underline cursor-pointer"
                          >
                            เทียบสิทธิ์
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Quick AI Command Strip */}
          <section className="bg-[#11141E] border border-[#23283A] rounded-xl p-5">
            <div className="mb-3">
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                ถามผู้ช่วย AI เพื่อวางแผนโอนย้ายหรือค้นหาความเสี่ยง
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                AI ช่วยวิเคราะห์จากข้อมูลในระบบเท่านั้น และไม่สามารถอนุมัติหรือแก้สิทธิ์แทนมนุษย์ได้
              </p>
            </div>
            <form onSubmit={handleQuickAsk} className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="dashboard-ai-prompt" className="sr-only">
                คำสั่งสำหรับผู้ช่วย AI
              </label>
              <input
                id="dashboard-ai-prompt"
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="เช่น โอนงานของกนกวรรณให้ธนกฤต และช่วยสรุปสิทธิ์ระดับสูงที่ห้ามโอนอัตโนมัติ"
                className="flex-1 h-10 px-3.5 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9] placeholder:text-[#64748B]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#6366F1] text-white text-sm font-medium hover:bg-[#4F46E5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                วิเคราะห์ด้วย AI
              </button>
            </form>
          </section>
        </div>

        {/* Cross-System Risk Distribution */}
        <section
          aria-label="ภาพรวมสิทธิ์และความเสี่ยงแยกตามระบบ"
          className="xl:col-span-4 bg-[#11141E] border border-[#23283A] rounded-xl p-5"
        >
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">สิทธิ์แยกตาม 8 ระบบ</h2>
            <span className="text-xs text-[#64748B]">คลิกเพื่อกรอง</span>
          </div>

          <div className="space-y-3">
            {summary.systemBreakdown.map((row) => {
              const totalPct = Math.max(Math.round((row.total / maxSystemTotal) * 100), row.total > 0 ? 12 : 0);
              const riskyPct =
                row.total > 0 ? Math.round((row.risky / row.total) * totalPct) : 0;
              return (
                <button
                  key={row.system}
                  type="button"
                  onClick={() => onFilterDiscoveryBySystem(row.system)}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="flex items-center gap-2 font-medium text-[#E2E8F0] group-hover:text-[#A5B4FC] transition-colors">
                      <SystemIcon system={row.system} />
                      <span>{row.system}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#94A3B8]">
                      {row.total} รายการ
                      {row.risky > 0 && (
                        <span className="text-[#FB7185]"> · เสี่ยง {row.risky}</span>
                      )}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#1C2233] rounded-full overflow-hidden flex">
                    {riskyPct > 0 && (
                      <div
                        className="h-full bg-[#F43F5E]"
                        style={{ width: `${riskyPct}%` }}
                      />
                    )}
                    <div
                      className="h-full bg-[#6366F1]"
                      style={{ width: `${Math.max(totalPct - riskyPct, 0)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-4 pt-3.5 border-t border-[#23283A] flex items-center gap-5 text-xs text-[#94A3B8]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#6366F1] inline-block" aria-hidden="true" />
              สิทธิ์ทั่วไป
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#F43F5E] inline-block" aria-hidden="true" />
              เสี่ยง / Admin
            </span>
          </div>
        </section>
      </div>

      {/* Recent Audit Snapshot */}
      <section className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#23283A] bg-[#141824] flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-[#F1F5F9]">ความเคลื่อนไหวล่าสุด (Audit Trail)</h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-medium text-[#A5B4FC] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            ดูบันทึกทั้งหมด
          </button>
        </div>
        <ul className="divide-y divide-[#1E2334]">
          {state.auditLogs.slice(0, 4).map((log) => (
            <li key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm hover:bg-[#191E2D] transition-colors">
              <div className="min-w-0">
                <div className="font-medium text-[#E2E8F0]">{log.action}</div>
                <div className="text-xs text-[#64748B] mt-0.5 truncate">
                  {log.actor} · {log.system} · {log.targetEmployee}
                </div>
              </div>
              <time className="font-mono tabular-nums text-xs text-[#94A3B8] whitespace-nowrap shrink-0">
                {log.timestamp}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
