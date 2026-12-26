import {
  LayoutDashboard,
  Users,
  ShieldAlert,
  FolderKey,
  GitCompareArrows,
  CheckSquare,
  ListChecks,
  Sparkles,
  FileText,
  X,
  RotateCcw,
  Building2,
  ChevronsUpDown,
} from 'lucide-react';
import type { NavSection } from '../types';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  enLabel: string;
  group: 'main' | 'entities' | 'governance';
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'ภาพรวมผู้บริหาร', enLabel: 'Dashboard', group: 'main', icon: LayoutDashboard },
  { id: 'checklist', label: 'เช็กลิสต์ปิดบัญชี', enLabel: 'My Tasks', group: 'main', icon: ListChecks },
  { id: 'mapping', label: 'เทียบสิทธิ์การใช้งาน', enLabel: 'Permission Mapping', group: 'main', icon: GitCompareArrows },
  { id: 'approvals', label: 'ศูนย์อนุมัติ', enLabel: 'Access Reviews', group: 'main', icon: CheckSquare },
  { id: 'assistant', label: 'ผู้ช่วย AI', enLabel: 'Impact Analyzer', group: 'main', icon: Sparkles },

  { id: 'employees', label: 'ทำเนียบพนักงาน', enLabel: 'Identities', group: 'entities', icon: Users },
  { id: 'discovery', label: 'ตรวจสอบสิทธิ์', enLabel: 'Access Discovery', group: 'entities', icon: ShieldAlert },
  { id: 'ownership', label: 'โอนความเป็นเจ้าของ', enLabel: 'Resources', group: 'entities', icon: FolderKey },

  { id: 'audit', label: 'บันทึกตรวจสอบ', enLabel: 'Audit & Compliance', group: 'governance', icon: FileText },
];

const GROUP_LABELS: Record<NavItemConfig['group'], string> = {
  main: 'เมนูหลัก',
  entities: 'ข้อมูลและสิทธิ์',
  governance: 'ธรรมาภิบาล',
};

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  pendingApprovalsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onResetDemo: () => void;
}

export function Sidebar({
  active,
  onSelect,
  pendingApprovalsCount,
  mobileOpen,
  onCloseMobile,
  onResetDemo,
}: SidebarProps) {
  const groups: NavItemConfig['group'][] = ['main', 'entities', 'governance'];

  const navContent = (
    <div className="flex h-full flex-col bg-[#11141E] border-r border-[#23283A]">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#23283A] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span
            className="h-7 w-7 rounded-full border-2 border-[#6366F1] flex items-center justify-center bg-[#6366F1]/15"
            aria-hidden="true"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#818CF8]" />
          </span>
          <span className="text-[16px] font-bold tracking-tight text-[#F8FAFC]">
            AccessFlow AI
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="ปิดเมนูนำทาง"
          className="lg:hidden p-2 -mr-2 text-[#94A3B8] hover:text-white rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tenant Switcher Card (matching reference console structure) */}
      <div className="px-3 pt-4 pb-2 shrink-0">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#171B28] border border-[#23283A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-7 w-7 rounded-full bg-[#23283A] border border-[#333B54] flex items-center justify-center shrink-0">
              <Building2 className="w-3.5 h-3.5 text-[#A5B4FC]" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-[10px] text-[#64748B]">Tenant</div>
              <div className="text-xs font-semibold text-[#E2E8F0] truncate">
                AccessFlow-Demo-TH
              </div>
            </div>
          </div>
          <ChevronsUpDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav aria-label="เมนูหลัก" className="flex-1 overflow-y-auto py-3 px-3 space-y-5">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group);
          return (
            <div key={group}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#64748B]">
                {GROUP_LABELS[group]}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = active === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        onCloseMobile();
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#6366F1]/15 text-[#A5B4FC] font-semibold'
                          : 'text-[#CBD5E1] hover:bg-[#1A1F2E] hover:text-white font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#818CF8]' : 'text-[#64748B]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'approvals' && pendingApprovalsCount > 0 && (
                        <span
                          className={`font-mono tabular-nums text-[11px] shrink-0 px-1.5 py-0.5 rounded ${
                            isActive
                              ? 'bg-[#6366F1]/25 text-[#C7D2FE]'
                              : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                          }`}
                        >
                          {pendingApprovalsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer Demo Notice & Reset */}
      <div className="p-3.5 border-t border-[#23283A] space-y-2.5 shrink-0">
        <div className="text-[11px] text-[#64748B] leading-relaxed px-1">
          <p className="font-medium text-[#94A3B8]">โหมดสาธิตข้อมูลจำลอง</p>
          <p className="mt-0.5">ข้อมูลพนักงานและสิทธิ์ทั้งหมดเป็นข้อมูลจำลอง</p>
        </div>
        <button
          type="button"
          onClick={onResetDemo}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#2F364E] bg-[#171B28] text-xs font-medium text-[#CBD5E1] hover:bg-[#1F2537] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          รีเซ็ตข้อมูลตัวอย่าง
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
