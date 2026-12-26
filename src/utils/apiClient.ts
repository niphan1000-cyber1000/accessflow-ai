const rawBase =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || '';

export const API_BASE_URL = rawBase.replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export function isStaticHostWithoutBackend(): boolean {
  if (API_BASE_URL) return false;
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('.github.io');
}

export async function postJsonApi<T>(
  path: string,
  payload: unknown
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  if (isStaticHostWithoutBackend()) {
    return {
      ok: false,
      status: 503,
      error:
        'หน้าเว็บนี้รันแบบ Static บน GitHub Pages จึงไม่มี Backend สำหรับเรียก Gemini AI — กรุณาใช้ปุ่ม "สรุปด้วยกฎในเครื่อง" หรือเชื่อมต่อ Backend ผ่าน VITE_API_BASE_URL',
    };
  }

  try {
    const response = await fetch(resolveApiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: response.status,
        error:
          'ไม่พบ API Backend สำหรับ Gemini AI ในสภาพแวดล้อมนี้ — กรุณารันผ่าน Node.js server (npm run dev) หรือกำหนด VITE_API_BASE_URL',
      };
    }

    const body = (await response.json()) as T & { error?: string };
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: body.error ?? 'ไม่สามารถเรียกบริการ AI ได้ในขณะนี้',
      };
    }

    return { ok: true, status: response.status, data: body };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'ไม่สามารถเชื่อมต่อ API Backend ได้ กรุณาตรวจสอบเซิร์ฟเวอร์หรือใช้ปุ่ม "สรุปด้วยกฎในเครื่อง"',
    };
  }
}
