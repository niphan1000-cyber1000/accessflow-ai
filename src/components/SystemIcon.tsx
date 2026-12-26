import {
  Cloud,
  Database,
  FileSpreadsheet,
  GitBranch,
  Globe,
  Mail,
  Shield,
  Users,
} from 'lucide-react';
import type { EnterpriseSystem } from '../types';

const SYSTEM_STYLE: Record<
  EnterpriseSystem,
  { icon: typeof Cloud; colorClass: string; bgClass: string }
> = {
  SharePoint: {
    icon: Globe,
    colorClass: 'text-[#38BDF8]',
    bgClass: 'bg-[#0EA5E9]/15 border-[#0EA5E9]/30',
  },
  OneDrive: {
    icon: Cloud,
    colorClass: 'text-[#60A5FA]',
    bgClass: 'bg-[#3B82F6]/15 border-[#3B82F6]/30',
  },
  Teams: {
    icon: Users,
    colorClass: 'text-[#A5B4FC]',
    bgClass: 'bg-[#6366F1]/15 border-[#6366F1]/30',
  },
  'Shared Mailbox': {
    icon: Mail,
    colorClass: 'text-[#2DD4BF]',
    bgClass: 'bg-[#14B8A6]/15 border-[#14B8A6]/30',
  },
  ERP: {
    icon: Database,
    colorClass: 'text-[#FBBF24]',
    bgClass: 'bg-[#F59E0B]/15 border-[#F59E0B]/30',
  },
  'Power BI': {
    icon: FileSpreadsheet,
    colorClass: 'text-[#FACC15]',
    bgClass: 'bg-[#EAB308]/15 border-[#EAB308]/30',
  },
  'Entra ID': {
    icon: Shield,
    colorClass: 'text-[#818CF8]',
    bgClass: 'bg-[#6366F1]/15 border-[#6366F1]/30',
  },
  GitHub: {
    icon: GitBranch,
    colorClass: 'text-[#CBD5E1]',
    bgClass: 'bg-[#64748B]/20 border-[#64748B]/35',
  },
};

export function SystemIcon({ system }: { system: EnterpriseSystem }) {
  const cfg = SYSTEM_STYLE[system] ?? SYSTEM_STYLE['Entra ID'];
  const Icon = cfg.icon;
  return (
    <span
      className={`h-7 w-7 rounded-md border inline-flex items-center justify-center shrink-0 ${cfg.bgClass}`}
      aria-hidden="true"
    >
      <Icon className={`w-3.5 h-3.5 ${cfg.colorClass}`} />
    </span>
  );
}
