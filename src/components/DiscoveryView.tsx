import { useState } from 'react';
import { Search, ShieldX, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { AccessEntitlement, EnterpriseSystem, WorkspaceState } from '../types';
import { ALL_SYSTEMS } from '../data/seedData';
import { SystemIcon } from './SystemIcon';

interface DiscoveryViewProps {
  state: WorkspaceState;
  initialSystemFilter: EnterpriseSystem | 'all';
  onRequestRevoke: (entitlement: AccessEntitlement) => void;
}

const RISK_STYLE: Record<AccessEntitlement['riskFlag'], { label: string; cls: string }> = {
  normal: { label: 'ปกติ', cls: 'bg-[#10B981]/12 border-[#10B981]/30 text-[#34D399]' },
  orphaned: { label: 'ไม่มีผู้รับช่วง', cls: 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#FBBF24]' },
  excess: { label: 'เกินความจำเป็น', cls: 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#FBBF24]' },
  residual: { label: 'ตกค้างหลังพ้นสภาพ', cls: 'bg-[#F43F5E]/12 border-[#F43F5E]/30 text-[#FB7185]' },
};

export function DiscoveryView({
  state,
  initialSystemFilter,
  onRequestRevoke,
}: DiscoveryViewProps) {
  const [query, setQuery] = useState('');
  const [systemFilter, setSystemFilter] = useState<string>(initialSystemFilter);
  const [riskFilter, setRiskFilter] = useState<string>('all');

  const filtered = state.entitlements.filter((ent) => {
    const emp = state.employees.find((e) => e.id === ent.employeeId);
    if (systemFilter !== 'all' && ent.system !== systemFilter) return false;
    if (riskFilter === 'risky' && ent.riskFlag === 'normal' && ent.privilegeLevel !== 'admin') {
      return false;
    }
    if (riskFilter !== 'all' && riskFilter !== 'risky' && ent.riskFlag !== riskFilter) {
      return false;
    }
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      ent.resourceName.toLowerCase().includes(q) ||
      ent.permissionRole.toLowerCase().includes(q) ||
      ent.system.toLowerCase().includes(q) ||
      (emp?.name.toLowerCase().includes(q) ?? false)
    );
  });

  const hasPendingRevoke = (entId: string) =>
    state.approvals.some(
      (a) => a.entitlementId === entId && a.actionType === 'revoke_access' && a.status === 'pending'
    );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">ตรวจสอบสิทธิ์ข้ามระบบ</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          สำรวจสิทธิ์ทั้งหมดใน SharePoint, OneDrive, Teams, Shared Mailbox, ERP, Power BI, Entra ID และ GitHub
        </p>
      </div>

      {/* System Filter Chips */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="กรองตามระบบ">
        <button
          type="button"
          onClick={() => setSystemFilter('all')}
          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            systemFilter === 'all'
              ? 'bg-[#6366F1]/20 border-[#6366F1]/60 text-[#C7D2FE]'
              : 'bg-[#11141E] border-[#2F364E] text-[#94A3B8] hover:text-white'
          }`}
        >
          ทุกระบบ ({state.entitlements.length})
        </button>
        {ALL_SYSTEMS.map((sys) => {
          const count = state.entitlements.filter((e) => e.system === sys).length;
          return (
            <button
              key={sys}
              type="button"
              onClick={() => setSystemFilter(sys)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                systemFilter === sys
                  ? 'bg-[#6366F1]/20 border-[#6366F1]/60 text-[#C7D2FE]'
                  : 'bg-[#11141E] border-[#2F364E] text-[#94A3B8] hover:text-white'
              }`}
            >
              {sys} <span className="font-mono tabular-nums opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#23283A] bg-[#141824] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="disc-search" className="sr-only">
              ค้นหาสิทธิ์หรือชื่อพนักงาน
            </label>
            <input
              id="disc-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อระบบ, ทรัพยากร, Role หรือพนักงาน..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9] placeholder:text-[#64748B]"
            />
          </div>

          <select
            aria-label="กรองตามความเสี่ยง"
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#2F364E] bg-[#11141E] text-xs text-[#E2E8F0]"
          >
            <option value="all">ทุกระดับความเสี่ยง</option>
            <option value="risky">เฉพาะรายการเสี่ยง / Admin</option>
            <option value="residual">ตกค้างหลังพ้นสภาพ</option>
            <option value="orphaned">ไม่มีผู้รับช่วง</option>
            <option value="excess">สิทธิ์เกินความจำเป็น</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#94A3B8]">
            ไม่พบรายการสิทธิ์ที่ตรงกับตัวกรองที่เลือก
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23283A] bg-[#171B28] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-5 whitespace-nowrap">ระบบ / ทรัพยากร</th>
                  <th className="py-3 px-4 whitespace-nowrap">ผู้ถือสิทธิ์</th>
                  <th className="py-3 px-4 whitespace-nowrap">Role / ระดับสิทธิ์</th>
                  <th className="py-3 px-4 whitespace-nowrap">สถานะความเสี่ยง</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">ใช้งานล่าสุด</th>
                  <th className="py-3 px-5 whitespace-nowrap text-right">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2334] text-[13px]">
                {filtered.map((ent) => {
                  const emp = state.employees.find((e) => e.id === ent.employeeId);
                  const risk = RISK_STYLE[ent.riskFlag];
                  const pending = hasPendingRevoke(ent.id);
                  return (
                    <tr key={ent.id} className="hover:bg-[#191E2D] transition-colors">
                      <td className="py-3 px-5 min-w-[260px]">
                        <div className="flex items-center gap-3">
                          <SystemIcon system={ent.system} />
                          <div>
                            <div className="font-medium text-[#F1F5F9]">{ent.resourceName}</div>
                            <div className="text-[11px] text-[#94A3B8]">
                              {ent.system} · เจ้าของระบบ: {ent.systemOwner}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#CBD5E1]">
                        {emp?.name ?? '-'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-[#E2E8F0]">{ent.permissionRole}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            ent.privilegeLevel === 'admin'
                              ? 'text-[#FB7185] font-semibold'
                              : ent.privilegeLevel === 'elevated'
                              ? 'text-[#FBBF24]'
                              : 'text-[#64748B]'
                          }`}
                        >
                          {ent.privilegeLevel === 'admin'
                            ? 'Admin (ห้ามโอนอัตโนมัติ)'
                            : ent.privilegeLevel === 'elevated'
                            ? 'Elevated'
                            : 'Standard'}
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[180px]">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${risk.cls}`}>
                          {ent.riskFlag !== 'normal' && <AlertTriangle className="w-3 h-3" />}
                          {risk.label}
                        </span>
                        {ent.remediationNote && (
                          <div className="text-[11px] text-[#64748B] mt-1 line-clamp-1">
                            {ent.remediationNote}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums text-xs text-[#94A3B8]">
                        {ent.lastUsed}
                      </td>
                      <td className="py-3 px-5 whitespace-nowrap text-right">
                        {pending ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FBBF24]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            ส่งรออนุมัติแล้ว
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRequestRevoke(ent)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#FB7185] hover:underline cursor-pointer"
                          >
                            <ShieldX className="w-3.5 h-3.5" />
                            ขอเพิกถอน
                          </button>
                        )}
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
