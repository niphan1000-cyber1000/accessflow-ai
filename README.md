# AccessFlow AI

ระบบต้นแบบ (Interactive Demo) ธีมมืดสำหรับบริหารจัดการ **การโอนย้ายสิทธิ์การเข้าถึงและความเป็นเจ้าของข้อมูลของพนักงาน** (Employee Access & Ownership Transfer) ครอบคลุมงานลาออก (Offboarding), ย้ายแผนก (Internal Transfer) และรับช่วงต่อ (Handover) ภายใต้หลักการ **Least Privilege** และ **Human-in-the-Loop Approval**

> **หมายเหตุ:** ข้อมูลพนักงาน สิทธิ์ ระบบ และบันทึกทั้งหมดเป็น **ข้อมูลจำลอง (Demo Data)** ที่บันทึกไว้บนเบราว์เซอร์ (`localStorage`) เพื่อการสาธิตแนวคิดเท่านั้น ไม่ได้เชื่อมต่อกับระบบ Identity หรือข้อมูลองค์กรจริง

---

## ความสามารถหลัก

| เมนู | รายละเอียด |
| --- | --- |
| **แดชบอร์ดผู้บริหาร (Executive Dashboard)** | ภาพรวมพนักงานที่รอโอนสิทธิ์ งานค้าง ความเสี่ยงแยกตามระบบ และประวัติกิจกรรมล่าสุด |
| **ทำเนียบพนักงาน (Employee Directory)** | ค้นหาและกรองพนักงานตามแผนก ตำแหน่ง สถานะ และบัญชีผู้ใช้ |
| **ค้นหาสิทธิ์เข้าถึง (Access Discovery)** | ตรวจสอบรายการสิทธิ์และบทบาทของพนักงานข้ามทั้ง 8 ระบบ พร้อมตัวกรองความเสี่ยง |
| **โอนความเป็นเจ้าของ (Ownership Transfer)** | จัดการโอนเจ้าของไฟล์ กลุ่ม Shared Mailbox แดชบอร์ด และระบบงานสำคัญ |
| **เทียบและจับคู่สิทธิ์ (Permission Mapping)** | เปรียบเทียบสิทธิ์ระหว่างพนักงานเดิมกับผู้รับช่วงต่อ และส่งคำขอให้ผู้อนุมัติพิจารณา |
| **ศูนย์อนุมัติ (Approval Center)** | หน้าจอ **Access Reviews** แบบตารางละเอียด พร้อมแท็บ Granular / Aggregated, ตัวกรองสถานะ, การเลือกหลายรายการ (Bulk Approve/Reject), ชื่อย่อผู้อนุมัติ และเหตุผลประกอบ |
| **เช็กลิสต์ปิดบัญชี (Offboarding Checklist)** | ติดตามความคืบหน้าครบ 6 ขั้นตอน เพื่อให้แน่ใจว่าโอนงานและปิดบัญชีได้ครบถ้วน |
| **ผู้ช่วย AI (AI Assistant)** | วิเคราะห์สิทธิ์ที่ควรโอนหรือเพิกถอน ประเมินความเสี่ยง และตอบคำถามจากสถานะปัจจุบันผ่าน Gemini API ฝั่งเซิร์ฟเวอร์ |
| **ตรวจสอบและปฏิบัติตามกฎ (Audit & Compliance)** | บันทึกทุกการอนุมัติ/ปฏิเสธ/เปลี่ยนแปลง พร้อมส่งออกไฟล์ CSV (ป้องกัน Formula Injection) และพิมพ์รายงาน |

### ระบบที่จำลองในแอป (8 ระบบ)
`SharePoint` · `OneDrive` · `Teams` · `Shared Mailbox` · `ERP` · `Power BI` · `Entra ID` · `GitHub`

---

## เทคโนโลยีที่ใช้

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Backend:** Express (`server.ts` รันคู่กับ Vite middleware ในโหมดพัฒนา)
- **AI Integration:** `@google/genai` (เรียกใช้งานผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น ไม่เปิดเผย API Key บนฝั่งไคลเอนต์)
- **Persistence (Demo):** Browser `localStorage`
- **Testing:** `node:test` ผ่าน `tsx --test`

---

## โครงสร้างโปรเจกต์

```text
.
├── server.ts                  # Express server, API routes สำหรับ Gemini AI และเสิร์ฟ Vite/static build
├── index.html                 # หน้า HTML หลัก (กำหนดธีมมืดและฟอนต์ภาษาไทย)
├── src/
│   ├── App.tsx                # โครงหลัก การนำทาง และสถานะรวมของแอป
│   ├── index.css              # Tailwind CSS v4 และสไตล์ธีมมืด
│   ├── types.ts               # TypeScript interfaces และ types
│   ├── data/
│   │   └── seedData.ts        # ข้อมูลจำลองพนักงาน สิทธิ์ ทรัพย์สิน และคำขอ
│   ├── utils/
│   │   ├── accessLogic.ts     # ตรรกะเทียบสิทธิ์ คำนวณความเสี่ยง เช็กลิสต์ การอนุมัติ และสร้าง CSV
│   │   └── accessLogic.test.ts# Unit tests
│   └── components/            # หน้าจอและคอมโพเนนต์ UI ทั้งหมด
│       ├── Sidebar.tsx
│       ├── DashboardView.tsx
│       ├── EmployeesView.tsx
│       ├── DiscoveryView.tsx
│       ├── OwnershipView.tsx
│       ├── MappingView.tsx
│       ├── ApprovalsView.tsx
│       ├── ChecklistView.tsx
│       ├── AssistantView.tsx
│       ├── AuditView.tsx
│       ├── CreateTransferModal.tsx
│       ├── SystemIcon.tsx
│       └── Avatar.tsx
└── .env.example               # ตัวอย่างตัวแปรสภาพแวดล้อม
```

---

## การติดตั้งและใช้งานบนเครื่อง

### 1. ติดตั้งแพ็กเกจ

```bash
npm install
```

### 2. ตั้งค่าตัวแปรสภาพแวดล้อม

คัดลอกไฟล์ `.env.example` เป็น `.env` แล้วใส่ค่า `GEMINI_API_KEY` (จำเป็นเฉพาะเมื่อต้องการใช้งานฟีเจอร์ผู้ช่วย AI)

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
```

### 3. รันโหมดพัฒนา (Full-stack)

```bash
npm run dev
```

เปิดเบราว์เซอร์ไปที่ `http://localhost:3000`

---

## คำสั่งที่ใช้บ่อย

| คำสั่ง | คำอธิบาย |
| --- | --- |
| `npm run dev` | รันเซิร์ฟเวอร์ Express พร้อม Vite dev middleware ที่พอร์ต `3000` |
| `npm run build` | Build ฝั่ง Frontend เป็นไฟล์ static ในโฟลเดอร์ `dist/` |
| `npm run start` | รันเซิร์ฟเวอร์โหมด production (ต้อง `npm run build` ก่อน) |
| `npm run preview` | ดูตัวอย่างไฟล์ static หลัง build |
| `npm run lint` | ตรวจสอบชนิดข้อมูลด้วย `tsc --noEmit` |
| `npx tsx --test src/utils/accessLogic.test.ts` | รันชุดทดสอบ Unit Tests |

---

## API Endpoints

| Method | Path | คำอธิบาย |
| --- | --- | --- |
| `GET` | `/api/health` | ตรวจสอบสถานะเซิร์ฟเวอร์และการตั้งค่า `GEMINI_API_KEY` |
| `POST` | `/api/ai/analyze-transfer` | วิเคราะห์แผนโอนย้ายสิทธิ์และทรัพย์สินตามหลัก Least Privilege |
| `POST` | `/api/ai/assistant` | ถาม-ตอบและสรุปความเสี่ยงจากข้อมูลสถานะปัจจุบันในแอป |

---

## หมายเหตุสำหรับการเผยแพร่บน GitHub Pages

- **GitHub Pages** รองรับเฉพาะเว็บไซต์แบบ **Static** (`dist/` จากคำสั่ง `npm run build`)
- หาก Deploy ขึ้น GitHub Pages หน้าจอการจัดการสิทธิ์ การอนุมัติ เช็กลิสต์ บันทึก Audit และการเก็บข้อมูลบน `localStorage` จะทำงานได้ครบถ้วน
- ส่วน **ผู้ช่วย AI และการวิเคราะห์ด้วย Gemini API** จำเป็นต้องรันบนโฮสต์ที่รองรับ Node.js backend (`server.ts`) และตั้งค่า `GEMINI_API_KEY` ใน environment ของเซิร์ฟเวอร์เท่านั้น

---

## แนวทางการนำไปต่อยอดใช้งานจริง (Production)

ก่อนใช้งานกับข้อมูลบริษัทจริง ควรเพิ่มระบบยืนยันตัวตน (SSO / OIDC), ฐานข้อมูลและ Audit Store ฝั่งเซิร์ฟเวอร์, การตรวจสอบสิทธิ์ตามบทบาท (RBAC) บน API และเชื่อมต่อ Identity Provider / SaaS Connectors ผ่านบัญชีบริการที่จำกัดสิทธิ์ตามความจำเป็น
