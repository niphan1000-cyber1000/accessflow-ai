import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, Loader2, Sparkles, AlertTriangle, ClipboardList, Info } from 'lucide-react';
import type { ChatMessage, WorkspaceState } from '../types';
import { ALL_SYSTEMS } from '../data/seedData';
import { buildRuleBasedSummary, formatCurrentTimestamp } from '../utils/accessLogic';
import { isStaticHostWithoutBackend, postJsonApi } from '../utils/apiClient';

interface AssistantViewProps {
  state: WorkspaceState;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
  messages: ChatMessage[];
  onAppendMessage: (msg: ChatMessage) => void;
}

const QUICK_PROMPTS = [
  'โอนงานของกนกวรรณให้ธนกฤต และช่วยร่างแผนสิทธิ์ขั้นต่ำ',
  'ตรวจสอบสิทธิ์ระดับสูงที่ยังตกค้างหลังพนักงานลาออก',
  'ถ้าปิดบัญชีศิริพรทันที จะกระทบระบบใดบ้าง',
  'ค้นหา Teams, Power BI และ GitHub ที่ยังไม่มีผู้ดูแล',
];

export function AssistantView({
  state,
  pendingPrompt,
  onConsumePendingPrompt,
  messages,
  onAppendMessage,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isStaticDemo = isStaticHostWithoutBackend();

  const handleRuleBasedSummary = () => {
    const ts = formatCurrentTimestamp();
    onAppendMessage({
      id: `msg-u-rule-${Date.now()}`,
      role: 'user',
      content: 'สรุปสถานะและเงื่อนไขบล็อกปัจจุบันด้วยกฎในเครื่อง',
      timestamp: ts,
    });
    onAppendMessage({
      id: `msg-a-rule-${Date.now() + 1}`,
      role: 'assistant',
      content: buildRuleBasedSummary(state, ALL_SYSTEMS),
      timestamp: ts,
      model: 'rule-based-local',
    });
  };

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    onAppendMessage({
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: formatCurrentTimestamp(),
    });
    setInput('');
    setLoading(true);

    try {
      const contextSnapshot = {
        employees: state.employees.map((e) => ({
          name: e.name,
          role: e.role,
          department: e.department,
          status: e.status,
          effectiveDate: e.effectiveDate,
        })),
        entitlements: state.entitlements.map((ent) => ({
          employee: state.employees.find((e) => e.id === ent.employeeId)?.name,
          system: ent.system,
          resource: ent.resourceName,
          role: ent.permissionRole,
          privilege: ent.privilegeLevel,
          risk: ent.riskFlag,
        })),
        assets: state.assets.map((a) => ({
          system: a.system,
          name: a.name,
          owner: state.employees.find((e) => e.id === a.currentOwnerId)?.name ?? 'ไม่มีเจ้าของ',
          status: a.status,
          criticality: a.criticality,
          impact: a.impactNote,
        })),
        pendingApprovals: state.approvals
          .filter((a) => a.status === 'pending')
          .map((a) => ({
            code: a.requestCode,
            item: a.itemName,
            system: a.system,
            action: a.actionType,
            risk: a.riskLevel,
          })),
      };

      const result = await postJsonApi<{
        answer?: string;
        model?: string;
        error?: string;
      }>('/api/ai/assistant', { question, context: contextSnapshot });

      if (!result.ok || !result.data?.answer) {
        onAppendMessage({
          id: `msg-e-${Date.now()}`,
          role: 'error',
          content: result.error ?? 'ไม่สามารถเรียกใช้ผู้ช่วย AI ได้ในขณะนี้',
          timestamp: formatCurrentTimestamp(),
        });
      } else {
        onAppendMessage({
          id: `msg-a-${Date.now()}`,
          role: 'assistant',
          content: result.data.answer,
          timestamp: formatCurrentTimestamp(),
          model: result.data.model,
        });
      }
    } catch {
      onAppendMessage({
        id: `msg-e-${Date.now()}`,
        role: 'error',
        content: 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์ AI กรุณาลองใหม่อีกครั้ง',
        timestamp: formatCurrentTimestamp(),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt) {
      void sendQuestion(pendingPrompt);
      onConsumePendingPrompt?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="space-y-5 flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px]">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">ผู้ช่วย AI (AccessFlow Assistant)</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          ถามคำถามด้วยภาษาธรรมชาติเพื่อวิเคราะห์สิทธิ์ตกค้าง ผลกระทบการปิดบัญชี และร่างแผนโอนย้ายงานจากข้อมูลในระบบ
        </p>
      </div>

      {isStaticDemo && (
        <div
          role="note"
          className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#FDE68A] flex items-start gap-2"
        >
          <Info className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
          <span>
            กำลังรันบน GitHub Pages (Static Hosting) ซึ่งไม่มี Backend สำหรับเรียก Gemini AI — สามารถกดปุ่ม{' '}
            <strong className="text-[#FEF3C7]">“สรุปด้วยกฎในเครื่อง (ไม่ใช่ AI)”</strong> เพื่อดูสรุปจริงจากข้อมูลปัจจุบัน หรือกำหนด{' '}
            <code className="font-mono text-[#FEF3C7]">VITE_API_BASE_URL</code> เพื่อเชื่อมต่อ Backend
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={handleRuleBasedSummary}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#10B981]/40 bg-[#10B981]/12 text-xs font-medium text-[#6EE7B7] hover:bg-[#10B981]/20 disabled:opacity-50 transition-colors cursor-pointer text-left"
        >
          <ClipboardList className="w-3.5 h-3.5" />
          สรุปด้วยกฎในเครื่อง (ไม่ใช่ AI)
        </button>
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => void sendQuestion(q)}
            className="px-3 py-1.5 rounded-full border border-[#2F364E] bg-[#11141E] text-xs text-[#CBD5E1] hover:bg-[#1A1F2E] hover:border-[#6366F1]/50 hover:text-white disabled:opacity-50 transition-colors cursor-pointer text-left"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="flex-1 bg-[#11141E] border border-[#23283A] rounded-xl flex flex-col overflow-hidden min-h-0">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-12">
              <Sparkles className="w-8 h-8 text-[#818CF8] mb-3" />
              <p className="text-sm font-semibold text-[#F1F5F9]">
                พร้อมช่วยวิเคราะห์สิทธิ์และความรับผิดชอบ
              </p>
              <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
                เลือกคำถามแนะนำด้านบนหรือพิมพ์คำสั่งของคุณเอง AI จะวิเคราะห์ข้อมูลพนักงาน สิทธิ์ และทรัพย์สินปัจจุบัน โดยยึดหลัก Least Privilege เสมอ
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#6366F1] text-white'
                      : msg.role === 'error'
                      ? 'bg-[#F43F5E]/12 border border-[#F43F5E]/30 text-[#FB7185] flex items-start gap-2'
                      : 'bg-[#171B28] border border-[#23283A] text-[#E2E8F0]'
                  }`}
                >
                  {msg.role === 'error' && (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{msg.content}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#64748B] mt-1 px-1">
                  {msg.role === 'user'
                    ? 'คุณ'
                    : msg.role === 'error'
                    ? 'ระบบ'
                    : msg.model === 'rule-based-local'
                    ? 'Rule-Based Engine (ไม่ใช่ AI)'
                    : 'AccessFlow AI'}{' '}
                  · {msg.timestamp}
                </span>
              </div>
            ))
          )}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#94A3B8] px-1">
              <Loader2 className="w-4 h-4 animate-spin text-[#818CF8]" />
              กำลังวิเคราะห์ข้อมูลสิทธิ์และทรัพย์สินด้วย Gemini...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-[#23283A] bg-[#141824] flex gap-2.5"
        >
          <label htmlFor="ai-chat-input" className="sr-only">
            ข้อความถึงผู้ช่วย AI
          </label>
          <input
            id="ai-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="พิมพ์คำถามหรือคำสั่ง เช่น สรุปงานค้างของทีมการเงินที่ต้องโอนก่อนสิ้นปี..."
            disabled={loading}
            className="flex-1 h-11 px-4 rounded-lg border border-[#2F364E] bg-[#0A0C12] text-sm text-[#F1F5F9] placeholder:text-[#64748B]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-[#6366F1] text-white text-sm font-medium hover:bg-[#4F46E5] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            ส่ง
          </button>
        </form>
      </div>
    </div>
  );
}
