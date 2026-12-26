import { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { OwnershipAsset, WorkspaceState } from '../types';
import { SystemIcon } from './SystemIcon';

interface OwnershipViewProps {
  state: WorkspaceState;
  onRequestOwnershipTransfer: (asset: OwnershipAsset, newOwnerId: string) => void;
}

const STATUS_META: Record<OwnershipAsset['status'], { label: string; cls: string }> = {
  orphaned: { label: 'ไม่มีเจ้าของ', cls: 'bg-[#F43F5E]/12 border-[#F43F5E]/30 text-[#FB7185]' },
  transfer_pending: { label: 'รอโอนความเป็นเจ้าของ', cls: 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#FBBF24]' },
  active: { label: 'มีผู้ดูแลปกติ', cls: 'bg-[#10B981]/12 border-[#10B981]/30 text-[#34D399]' },
  transferred: { label: 'โอนเรียบร้อยแล้ว', cls: 'bg-[#3B82F6]/12 border-[#3B82F6]/30 text-[#60A5FA]' },
};

export function OwnershipView({ state, onRequestOwnershipTransfer }: OwnershipViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'orphaned' | 'transfer_pending' | 'transferred'>('all');
  const [selectedOwners, setSelectedOwners] = useState<Record<string, string>>({});

  const filtered = state.assets.filter((asset) => {
    if (statusFilter === 'all') return true;
    return asset.status === statusFilter;
  });

  const activeCandidates = state.employees.filter(
    (e) => e.status !== 'offboarding' && e.status !== 'deprovisioned'
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">โอนความเป็นเจ้าของทรัพย์สินข้อมูล</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          ระบุและโอนย้ายผู้ดูแลหลักสำหรับไฟล์ OneDrive, SharePoint, Teams, Shared Mailbox, Power BI Dataset และ GitHub Repository
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="กรองตามสถานะทรัพย์สิน">
        {[
          { id: 'all', label: `ทั้งหมด (${state.assets.length})` },
          { id: 'orphaned', label: `ไม่มีเจ้าของ (${state.assets.filter((a) => a.status === 'orphaned').length})` },
          { id: 'transfer_pending', label: `รอโอน (${state.assets.filter((a) => a.status === 'transfer_pending').length})` },
          { id: 'transferred', label: `โอนแล้ว (${state.assets.filter((a) => a.status === 'transferred').length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === tab.id
                ? 'bg-[#6366F1]/20 border-[#6366F1]/60 text-[#C7D2FE]'
                : 'bg-[#11141E] border-[#2F364E] text-[#94A3B8] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#94A3B8]">
            ไม่มีรายการทรัพย์สินในสถานะนี้
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23283A] bg-[#171B28] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-6 whitespace-nowrap">ทรัพย์สิน / ระบบ</th>
                  <th className="py-3 px-4 whitespace-nowrap">เจ้าของปัจจุบัน</th>
                  <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  <th className="py-3 px-4 whitespace-nowrap">เลือกผู้รับช่วงต่อ</th>
                  <th className="py-3 px-6 whitespace-nowrap text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2334] text-[13px]">
                {filtered.map((asset) => {
                  const owner = state.employees.find((e) => e.id === asset.currentOwnerId);
                  const meta = STATUS_META[asset.status];
                  const selectedTargetId =
                    selectedOwners[asset.id] ?? asset.proposedOwnerId ?? '';
                  const pendingApproval = state.approvals.some(
                    (a) => a.assetId === asset.id && a.status === 'pending'
                  );

                  return (
                    <tr key={asset.id} className="hover:bg-[#191E2D] transition-colors">
                      <td className="py-4 px-6 min-w-[260px]">
                        <div className="flex items-start gap-3">
                          <SystemIcon system={asset.system} />
                          <div>
                            <div className="font-medium text-[#F1F5F9]">{asset.name}</div>
                            <div className="text-[11px] text-[#94A3B8] mt-0.5">
                              {asset.system} · {asset.department} · ความสำคัญ
                              {asset.criticality === 'high' ? 'สูง' : asset.criticality === 'medium' ? 'ปานกลาง' : 'ต่ำ'}
                            </div>
                            <div className="text-[11px] text-[#64748B] mt-1">{asset.impactNote}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        {owner ? (
                          <span className="text-[#E2E8F0]">{owner.name}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#FB7185] text-xs font-semibold">
                            <AlertCircle className="w-3.5 h-3.5" />
                            ไม่มีผู้ดูแล ({asset.previousOwnerName ?? 'ลาออกแล้ว'})
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${meta.cls}`}>
                          {meta.label}
                        </span>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums mt-1">
                          {asset.lastModified}
                        </div>
                      </td>
                      <td className="py-4 px-4 min-w-[200px]">
                        <select
                          aria-label={`เลือกเจ้าของใหม่สำหรับ ${asset.name}`}
                          value={selectedTargetId}
                          disabled={asset.status === 'transferred'}
                          onChange={(e) =>
                            setSelectedOwners((prev) => ({ ...prev, [asset.id]: e.target.value }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-xs text-[#F1F5F9] disabled:opacity-40"
                        >
                          <option value="">เลือกผู้รับช่วงต่อ...</option>
                          {activeCandidates.map((cand) => (
                            <option key={cand.id} value={cand.id}>
                              {cand.name} ({cand.department})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-4 px-6 whitespace-nowrap text-right">
                        {asset.status === 'transferred' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34D399]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            โอนแล้ว
                          </span>
                        ) : pendingApproval ? (
                          <span className="text-xs font-medium text-[#FBBF24]">
                            อยู่ในศูนย์อนุมัติ
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!selectedTargetId}
                            onClick={() => onRequestOwnershipTransfer(asset, selectedTargetId)}
                            className="px-3 py-1.5 rounded-lg bg-[#6366F1] text-white text-xs font-medium hover:bg-[#4F46E5] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            ส่งคำขอโอน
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
