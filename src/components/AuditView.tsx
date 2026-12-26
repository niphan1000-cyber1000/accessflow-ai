import { useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import type { AuditLogEntry, WorkspaceState } from '../types';
import { buildAuditCsv } from '../utils/accessLogic';

interface AuditViewProps {
  state: WorkspaceState;
}

const CATEGORY_LABELS: Record<AuditLogEntry['category'], string> = {
  approval: 'การอนุมัติ',
  transfer: 'การโอนย้าย',
  revoke: 'การเพิกถอน',
  checklist: 'เช็กลิสต์',
  ai_analysis: 'วิเคราะห์ด้วย AI',
  system: 'ตรวจจับโดยระบบ',
};

export function AuditView({ state }: AuditViewProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const filtered = state.auditLogs.filter((log) => {
    if (categoryFilter !== 'all' && log.category !== categoryFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.actor.toLowerCase().includes(q) ||
      log.targetEmployee.toLowerCase().includes(q) ||
      log.detail.toLowerCase().includes(q) ||
      log.system.toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const csv = buildAuditCsv(filtered);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `accessflow-audit-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">บันทึกตรวจสอบ (Audit & Compliance)</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            หลักฐานย้อนหลังว่าใครอนุมัติ โอนย้าย หรือเพิกถอนสิทธิ์อะไร เมื่อไร สำหรับ IT, HR และผู้ตรวจสอบภายใน
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#2F364E] bg-[#171B28] text-xs font-medium text-[#E2E8F0] hover:bg-[#1F2537] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            พิมพ์รายงาน
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6366F1] text-white text-xs font-medium hover:bg-[#4F46E5] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            ส่งออก CSV
          </button>
        </div>
      </div>

      <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#23283A] bg-[#141824] flex flex-col sm:flex-row gap-3 sm:items-center justify-between print:hidden">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="audit-search" className="sr-only">
              ค้นหาบันทึกตรวจสอบ
            </label>
            <input
              id="audit-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อผู้ทำรายการ, ระบบ, พนักงาน หรือรายละเอียด..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9] placeholder:text-[#64748B]"
            />
          </div>

          <select
            aria-label="กรองตามประเภทเหตุการณ์"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#2F364E] bg-[#11141E] text-xs text-[#E2E8F0]"
          >
            <option value="all">ทุกประเภทเหตุการณ์ ({state.auditLogs.length})</option>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#94A3B8]">
            ไม่พบบันทึกตรวจสอบที่ตรงกับเงื่อนไข
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23283A] bg-[#171B28] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-6 whitespace-nowrap">เวลา (Timestamp)</th>
                  <th className="py-3 px-4 whitespace-nowrap">ผู้ดำเนินการ</th>
                  <th className="py-3 px-4 whitespace-nowrap">กิจกรรม / ระบบ</th>
                  <th className="py-3 px-6">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2334] text-[13px]">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#191E2D] transition-colors">
                    <td className="py-3.5 px-6 whitespace-nowrap font-mono tabular-nums text-xs text-[#94A3B8]">
                      {log.timestamp}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-[#F1F5F9]">{log.actor}</div>
                      <div className="text-[11px] text-[#64748B]">{log.actorRole}</div>
                    </td>
                    <td className="py-3.5 px-4 min-w-[200px]">
                      <div className="font-medium text-[#E2E8F0]">{log.action}</div>
                      <div className="text-[11px] text-[#94A3B8]">
                        {CATEGORY_LABELS[log.category]} · {log.system} · {log.targetEmployee}
                      </div>
                    </td>
                    <td className="py-3.5 px-6 text-xs text-[#CBD5E1] leading-relaxed min-w-[260px]">
                      {log.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
