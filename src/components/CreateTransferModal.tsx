import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Employee, TransferCase } from '../types';

interface CreateTransferModalProps {
  open: boolean;
  onClose: () => void;
  employees: Employee[];
  activeCases?: TransferCase[];
  initialSourceId?: string;
  onCreate: (payload: {
    caseType: 'offboarding' | 'internal_transfer';
    sourceEmployeeId: string;
    targetEmployeeId: string;
    effectiveDate: string;
    summary: string;
  }) => void;
}

export function CreateTransferModal({
  open,
  onClose,
  employees,
  activeCases = [],
  initialSourceId,
  onCreate,
}: CreateTransferModalProps) {
  const [caseType, setCaseType] = useState<'offboarding' | 'internal_transfer'>('offboarding');
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('2027-01-15');
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setSourceId(initialSourceId ?? '');
      setTargetId('');
      setSummary('');
      setError('');
    }
  }, [open, initialSourceId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!sourceId || !targetId) {
      setError('กรุณาเลือกทั้งพนักงานต้นทางและผู้รับช่วงต่อ');
      return;
    }
    if (sourceId === targetId) {
      setError('พนักงานต้นทางและผู้รับช่วงต่อต้องไม่เป็นบุคคลเดียวกัน');
      return;
    }
    if (!effectiveDate) {
      setError('กรุณาระบุวันที่มีผล');
      return;
    }
    const duplicate = activeCases.find((c) => c.sourceEmployeeId === sourceId);
    if (duplicate) {
      setError(`พนักงานรายนี้มีเคสที่กำลังดำเนินการอยู่แล้ว (${duplicate.caseCode}) กรุณาปิดเคสเดิมก่อน`);
      return;
    }
    onCreate({
      caseType,
      sourceEmployeeId: sourceId,
      targetEmployeeId: targetId,
      effectiveDate,
      summary: summary.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-transfer-title"
    >
      <div className="w-full max-w-lg bg-[#11141E] border border-[#23283A] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#23283A] bg-[#141824]">
          <h2 id="create-transfer-title" className="text-base font-semibold text-[#F8FAFC]">
            สร้างคำขอโอนย้ายสิทธิ์และงาน
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 -mr-2 text-[#94A3B8] hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <span className="block text-xs font-medium text-[#CBD5E1] mb-2">
              ประเภทกระบวนการ
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0A0C12] border border-[#23283A] rounded-lg">
              <button
                type="button"
                onClick={() => setCaseType('offboarding')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  caseType === 'offboarding'
                    ? 'bg-[#6366F1] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                พนักงานลาออก
              </button>
              <button
                type="button"
                onClick={() => setCaseType('internal_transfer')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  caseType === 'internal_transfer'
                    ? 'bg-[#6366F1] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                ย้ายแผนกภายใน
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="transfer-source" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                พนักงานต้นทาง
              </label>
              <select
                id="transfer-source"
                value={sourceId}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setError('');
                }}
                className="w-full h-10 px-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9]"
              >
                <option value="">เลือกพนักงาน...</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.department})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="transfer-target" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                ผู้รับช่วงต่อ
              </label>
              <select
                id="transfer-target"
                value={targetId}
                onChange={(e) => {
                  setTargetId(e.target.value);
                  setError('');
                }}
                className="w-full h-10 px-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9]"
              >
                <option value="">เลือกผู้รับช่วงต่อ...</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="transfer-date" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              วันที่มีผลบังคับใช้
            </label>
            <input
              id="transfer-date"
              type="date"
              value={effectiveDate}
              onChange={(e) => {
                setEffectiveDate(e.target.value);
                setError('');
              }}
              className="w-full h-10 px-3 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm font-mono tabular-nums text-[#F1F5F9]"
            />
          </div>

          <div>
            <label htmlFor="transfer-summary" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              ขอบเขตงานและหมายเหตุสำหรับ AI / ผู้อนุมัติ
            </label>
            <textarea
              id="transfer-summary"
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="เช่น โอนดูแลไฟล์ OneDrive ปิดงบ Q4, กล่องอีเมลลูกค้า และตรวจสอบสิทธิ์ Admin ตกค้าง"
              className="w-full px-3 py-2 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9] placeholder:text-[#64748B]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#FB7185] font-medium">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#23283A]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#94A3B8] hover:text-white hover:bg-[#1F2537] cursor-pointer whitespace-nowrap"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#6366F1] text-white text-sm font-medium hover:bg-[#4F46E5] cursor-pointer whitespace-nowrap"
            >
              เปิดเคสและสร้างเช็กลิสต์
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
