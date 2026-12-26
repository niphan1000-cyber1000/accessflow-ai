import { useState } from 'react';
import { Search, ArrowRightLeft } from 'lucide-react';
import type { EmployeeStatus, WorkspaceState } from '../types';
import { filterEmployees } from '../utils/accessLogic';
import { Avatar } from './Avatar';

interface EmployeesViewProps {
  state: WorkspaceState;
  onStartTransferForEmployee: (employeeId: string) => void;
}

const STATUS_LABEL: Record<EmployeeStatus, { label: string; cls: string }> = {
  active: { label: 'ปฏิบัติงานปกติ', cls: 'text-[#34D399]' },
  offboarding: { label: 'รอพ้นสภาพ (Offboarding)', cls: 'text-[#FB7185]' },
  transferring: { label: 'ย้ายแผนกภายใน', cls: 'text-[#FBBF24]' },
  onboarding: { label: 'พนักงานใหม่ / รับช่วง', cls: 'text-[#60A5FA]' },
  deprovisioned: { label: 'ปิดบัญชีแล้ว', cls: 'text-[#94A3B8]' },
};

export function EmployeesView({ state, onStartTransferForEmployee }: EmployeesViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');

  const departments = Array.from(new Set(state.employees.map((e) => e.department)));
  const filtered = filterEmployees(state.employees, query, statusFilter, deptFilter);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">ทำเนียบพนักงาน</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          ค้นหาข้อมูลพนักงาน แผนก ตำแหน่ง จำนวนสิทธิ์ และทรัพย์สินในความดูแล พร้อมเริ่มกระบวนการโอนย้ายได้ทันที
        </p>
      </div>

      <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#23283A] bg-[#141824] flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="emp-search" className="sr-only">
              ค้นหาพนักงาน
            </label>
            <input
              id="emp-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อ, รหัสพนักงาน, อีเมล หรือตำแหน่ง..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9] placeholder:text-[#64748B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="กรองตามแผนก"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#2F364E] bg-[#11141E] text-xs text-[#E2E8F0]"
            >
              <option value="all">ทุกแผนก</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="กรองตามสถานะพนักงาน"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#2F364E] bg-[#11141E] text-xs text-[#E2E8F0]"
            >
              <option value="all">ทุกสถานะ</option>
              <option value="offboarding">รอพ้นสภาพ</option>
              <option value="transferring">ย้ายแผนก</option>
              <option value="onboarding">ผู้รับช่วงต่อ / มาใหม่</option>
              <option value="active">ปฏิบัติงานปกติ</option>
              <option value="deprovisioned">ปิดบัญชีแล้ว</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#E2E8F0]">ไม่พบพนักงานที่ตรงกับเงื่อนไขการค้นหา</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
                setDeptFilter('all');
              }}
              className="mt-3 text-sm font-medium text-[#A5B4FC] hover:underline cursor-pointer"
            >
              ล้างตัวกรองทั้งหมด
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23283A] bg-[#171B28] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-6 whitespace-nowrap">พนักงาน</th>
                  <th className="py-3 px-4 whitespace-nowrap">แผนก / ตำแหน่ง</th>
                  <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">สิทธิ์</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">ทรัพย์สิน</th>
                  <th className="py-3 px-6 whitespace-nowrap text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2334] text-[13px]">
                {filtered.map((emp) => {
                  const entCount = state.entitlements.filter((e) => e.employeeId === emp.id).length;
                  const assetCount = state.assets.filter((a) => a.currentOwnerId === emp.id).length;
                  const meta = STATUS_LABEL[emp.status];
                  return (
                    <tr key={emp.id} className="hover:bg-[#191E2D] transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <Avatar
                            name={emp.name}
                            initials={emp.initials}
                            src={emp.avatarUrl}
                            size="md"
                          />
                          <div>
                            <div className="font-medium text-[#F1F5F9]">{emp.name}</div>
                            <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
                              {emp.employeeCode} · {emp.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 min-w-[180px]">
                        <div className="text-[#E2E8F0]">{emp.role}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {emp.department} · หัวหน้า: {emp.managerName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className={`text-xs font-semibold ${meta.cls}`}>{meta.label}</div>
                        {emp.effectiveDate && (
                          <div className="text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                            มีผล {emp.effectiveDate}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#F1F5F9]">
                        {entCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#F1F5F9]">
                        {assetCount}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onStartTransferForEmployee(emp.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2F364E] bg-[#171B28] text-xs font-medium text-[#E2E8F0] hover:bg-[#1F2537] transition-colors cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5 text-[#818CF8]" />
                          เริ่มโอนสิทธิ์
                        </button>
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
