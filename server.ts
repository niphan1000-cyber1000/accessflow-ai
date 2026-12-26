import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeText(value: unknown, maxLen = 600): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

function formatAiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return {
      status: 403,
      message:
        'ไม่สามารถเชื่อมต่อ Gemini API ได้ กรุณาตรวจสอบ GEMINI_API_KEY ในเมนู Settings > Secrets',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message:
        'โควตาการใช้งาน Gemini API เต็มชั่วคราว กรุณารอสักครู่หรือตรวจสอบแผนการใช้งานใน Settings > Secrets',
    };
  }
  return {
    status: 500,
    message: `เกิดข้อผิดพลาดในการวิเคราะห์ด้วย AI: ${raw.slice(0, 200)}`,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.json({ ok: true, aiConfigured: hasKey });
  });

  app.post('/api/ai/analyze-transfer', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ กรุณากำหนดค่าใน Settings > Secrets เพื่อใช้งานการวิเคราะห์ด้วย AI',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const sourceEmployee = sanitizeText(body.sourceEmployee, 120);
      const sourceRole = sanitizeText(body.sourceRole, 120);
      const targetEmployee = sanitizeText(body.targetEmployee, 120);
      const targetRole = sanitizeText(body.targetRole, 120);
      const department = sanitizeText(body.department, 120);
      const entitlements = Array.isArray(body.entitlements)
        ? body.entitlements.slice(0, 60)
        : [];
      const assets = Array.isArray(body.assets) ? body.assets.slice(0, 40) : [];

      if (!sourceEmployee || !targetEmployee) {
        res.status(400).json({ error: 'กรุณาระบุพนักงานต้นทางและผู้รับช่วงต่อ' });
        return;
      }

      const prompt = [
        `วิเคราะห์แผนการโอนย้ายสิทธิ์และความเป็นเจ้าของข้อมูลอย่างปลอดภัย (Least Privilege & Zero Automatic Privileged Transfer)`,
        `พนักงานเดิม: ${sourceEmployee} (${sourceRole}, แผนก ${department})`,
        `ผู้รับช่วงต่อ: ${targetEmployee} (${targetRole})`,
        `รายการสิทธิ์ปัจจุบันของพนักงานเดิม (JSON): ${JSON.stringify(entitlements)}`,
        `รายการทรัพย์สิน/ระบบที่เป็นเจ้าของ (JSON): ${JSON.stringify(assets)}`,
        `โปรดตอบเป็น JSON ตามโครงสร้างที่กำหนด เป็นภาษาไทยที่ชัดเจน กระชับ เหมาะสำหรับทีม IT Security, HR และผู้จัดการ และห้ามอนุมัติสิทธิ์เอง`,
      ].join('\n\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'คุณคือผู้เชี่ยวชาญด้าน Enterprise Identity Governance (IAM) ของระบบ AccessFlow AI วิเคราะห์ตามหลัก Least Privilege แยกแยะสิทธิ์ที่ควรโอน สิทธิ์ระดับสูงที่ควรเพิกถอน ผลกระทบหากปิดบัญชีทันที และรายการเช็กลิสต์ที่ต้องให้มนุษย์อนุมัติเท่านั้น',
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: {
                type: 'string',
                description: 'สรุปภาพรวมการโอนย้ายสิทธิ์และข้อควรระวังหลัก 2-3 ประโยค',
              },
              riskLevel: {
                type: 'string',
                description: 'ระดับความเสี่ยง: สูง, ปานกลาง หรือ ต่ำ',
              },
              impactAnalysis: {
                type: 'array',
                items: { type: 'string' },
                description: 'ผลกระทบสำคัญหากปิดบัญชีพนักงานเดิมทันที',
              },
              revokeImmediately: {
                type: 'array',
                items: { type: 'string' },
                description: 'สิทธิ์ระดับสูงหรือกลุ่มที่ต้องนำออกและไม่ควรโอนอัตโนมัติ',
              },
              recommendedTransfers: {
                type: 'array',
                items: { type: 'string' },
                description: 'สิทธิ์หรือความเป็นเจ้าของที่เหมาะสมสำหรับผู้รับช่วงต่อ',
              },
              checklistSuggestions: {
                type: 'array',
                items: { type: 'string' },
                description: 'รายการตรวจสอบเพิ่มเติมตามตำแหน่งและแผนก',
              },
            },
            required: [
              'summary',
              'riskLevel',
              'impactAnalysis',
              'revokeImmediately',
              'recommendedTransfers',
              'checklistSuggestions',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI ไม่สามารถส่งผลลัพธ์การวิเคราะห์ได้ในขณะนี้' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ analysis: parsed, model: MODEL_NAME });
    } catch (error) {
      const formatted = formatAiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/assistant', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ กรุณากำหนดค่าใน Settings > Secrets เพื่อใช้งานผู้ช่วย AI',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const question = sanitizeText(body.question, 1200);
      const contextSnapshot =
        body.context && typeof body.context === 'object' ? body.context : {};

      if (!question) {
        res.status(400).json({ error: 'กรุณาพิมพ์คำถามหรือคำสั่งที่ต้องการให้ AI วิเคราะห์' });
        return;
      }

      const prompt = [
        `คำถามจากผู้ใช้งาน: ${question}`,
        `ข้อมูลสถานะปัจจุบันในระบบ AccessFlow AI (ข้อมูลจำลองสำหรับ Demo):`,
        JSON.stringify(contextSnapshot).slice(0, 12000),
        `โปรดตอบเป็นภาษาไทยอย่างเป็นมืออาชีพ ชัดเจน มีหัวข้อย่อยอ่านง่าย ระบุชื่อพนักงาน ระบบ และขั้นตอนที่ต้องให้หัวหน้าหรือเจ้าของระบบอนุมัติ (ห้ามระบุว่า AI อนุมัติสิทธิ์ให้เอง) ไม่ต้องใส่ Markdown code block ที่ไม่จำเป็น`,
      ].join('\n\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'คุณคือ AI Assistant ของแพลตฟอร์ม AccessFlow AI สำหรับบริหารจัดการวงจรชีวิตพนักงาน การโอนสิทธิ์เข้าถึง และการโอนความเป็นเจ้าของข้อมูล ตอบอ้างอิงเฉพาะข้อมูลที่ได้รับในคำขอเท่านั้น หากข้อมูลไม่เพียงพอให้แจ้งตรงๆ และเน้นย้ำหลัก Least Privilege กับ Human-in-the-Loop Approval เสมอ',
        store: false,
        generation_config: { thinking_level: 'low' },
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'ไม่ได้รับคำตอบจาก Gemini กรุณาลองใหม่อีกครั้ง' });
        return;
      }

      res.json({ answer, model: MODEL_NAME });
    } catch (error) {
      const formatted = formatAiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Fail-safe: the Vite dev server (which serves source files) runs only when asked for.
  const isDev = process.argv.includes('--dev');
  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.use((error: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 500;
    res.status(status).json({
      error: status === 500 ? 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' : 'คำขอไม่ถูกต้อง',
    });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AccessFlow AI server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
