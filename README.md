# Wela · เวลา (เวร + ลา = เวลา)

> **Version:** `1.1.0` (Semantic Versioning 2.0.0) · **Schema:** `v2` (`SCHEMA_VERSION = 2`) · **Calendar Floor:** พ.ศ. 2570 (`2027-01-01`)  
> **Credit:** `developed by P. PURICUMPEE (17-DECEMBER-2026)`  
> **Zero-Cost Modular PWA** สำหรับจัดการปฏิทิน **ลงเวร จองวันลา และบันทึกการไปราชการ/ประชุม/อบรม** ร่วมกันภายในห้องปฏิบัติการทางการแพทย์และหน่วยงานโรงพยาบาล — พัฒนาบน **GitHub Pages + Google Apps Script + Google Sheets** พร้อมรองรับการ Fork/Clone ไปใช้งานในองค์กรอื่นได้ 100%

---

## จุดเด่นของระบบ (Key Features — Wela v1.1.0)

- **ปฏิทินเวร–ลาแบบแยกโซน (Dual-Zone Thai Calendar พ.ศ. 2570+):**
  - แสดงสัปดาห์เริ่มวันอาทิตย์ (อา.–ส.) พร้อมตัวเลข **จำนวนคนปฏิบัติงานคงเหลือ (`X/Y คน`)** รายวัน
  - **โซนบน (ลา + ไปราชการ):** เรียงตามลำดับคิวชัดเจน (`#1`, `#2`, `สำรอง #1`) พร้อมรูปโปรไฟล์ขนาดเล็กและชื่อเล่น
  - **โซนล่าง (เวร):** แยกพื้นหลังและเส้นคั่นชัดเจนตามประเภทเวร (เจาะเลือดเช้า, เวรบ่าย, เวรวันหยุดราชการ และเวรเฉพาะกลุ่มงาน)
  - รองรับทั้ง **Desktop 7 คอลัมน์** (พร้อม **Collapsible Mini-Rail Sidebar**) และ **Mobile PWA** (Compact Month + Day Agenda Panel / Agenda List)
- **ระบบโควต้า คิวสำรองอัตโนมัติ และประเภทเวร–ลาแยกตามกลุ่มงาน (Per-Department Categories — Schema v2):**
  - จัดคิวตามเวลาบันทึก (`QueueTimestamp`) ภายใต้ `LockService` กันข้อมูลชนกัน
  - เมื่อคิวหลักยกเลิก ย้ายวัน หรือเพิ่มโควต้า ระบบเลื่อน **คิวสำรอง** ขึ้นเป็นคิวหลักอัตโนมัติพร้อมแจ้งเตือน In-App และอีเมล HTML
  - เปลี่ยนเฉพาะประเภทการลาในวันเดิม **คงลำดับคิวเดิมไว้ 100%**; ลดโควต้าภายหลัง **ไม่ลดขั้น** คิวหลักเดิม (Grandfathered)
  - **Per-Department Categories (`DepartmentID`, `BaseCategoryID`):** Admin สามารถเปิด/ปิด แก้ไข หรือเพิ่มประเภทเวร–ลา–ไปราชการแยกเฉพาะแต่ละกลุ่มงานได้โดยไม่กระทบกลุ่มงานอื่น พร้อมปุ่มคืนค่าเริ่มต้น (`resetToDefault`) และ **Quota Setup Gate** ที่ตรวจเฉพาะเวรที่เปิดใช้งานจริงในกลุ่มงานนั้น
- **กฎการลาและวันหยุดไทยครบถ้วน:**
  - รองรับประเภทการลาตามระเบียบฯ 11 ประเภท, เวร 3 ประเภท และไปราชการ/ประชุม/อบรม 3 ประเภท (ปรับแต่งเพิ่ม/แก้ไขได้ในหน้า Admin ทั้งระดับกลางและระดับกลุ่มงาน)
  - **ลาครึ่งวัน (`am`/`pm`):** นับกินโควต้า `1` ช่องของวันนั้น แต่นับสถิติ `0.5` วัน และหักกำลังคน `0.5` (สูงสุด `1.0`/คน/วัน)
  - **จองช่วงหลายวัน:** ข้ามวันเสาร์–อาทิตย์และวันหยุดราชการ (`public_holiday`) อัตโนมัติ แต่ **ไม่ข้ามวันเทศกาลสากล** (`observance` เช่น วันคริสต์มาส)
  - ซิงก์ปฏิทินวันหยุดไทยจาก Google Calendar อัตโนมัติทุกวัน โดย **ไม่เขียนทับวันหยุดที่ Admin ตั้งค่าเอง**
- **ความปลอดภัยและสิทธิ์การใช้งาน (Auth, RBAC & Multi-Org):**
  - **Zero Secrets in Repo:** ไม่มี GAS URL, Google Sheet ID, Secret Key หรืออีเมลฝังในโค้ด
  - สมัครสมาชิกยืนยันตัวตนด้วย **Email OTP 6 หลัก** และรอ Admin อนุมัติ; รหัสผ่านขั้นต่ำ **4 ตัวอักษร** (`Salted HMAC-SHA256`); ล็อกอินได้ทั้ง Password และ Email OTP; Session Token อายุ 30 วันแบบ Stateless HMAC-SHA256 พร้อม `TokenVersion`
  - **Department Isolation:** บทบาท `admin`, `head`, `staff` แยกขอบเขตกลุ่มงานฝั่ง Server; Staff ลงย้อนหลังได้ไม่เกิน 30 วัน ส่วน Head/Admin ไม่จำกัดและลงแทนสมาชิกได้; **Audit Log** เห็นครบเฉพาะ Admin ส่วน Head และ Staff เห็นเฉพาะรายการของตนเอง
  - **Scannable ISO/IEC 18004 QR Code & PNG Download:** แจก Magic Link (`?api=...`) และสร้าง QR Code (V1–V20, 8-Mask Scoring) พร้อมปุ่มดาวน์โหลดภาพ **PNG 640×640px** และ **SVG**
- **Luminous Pastel Prism Design System, Dashboard, About & PWA Offline:**
  - เลือกสลับชุดสีพาสเทล OKLCH ได้ **3 ธีม** (`Pastel Prism`, `Sakura Lavender`, `Mint Sky`) ทั้ง Light & Dark Mode
  - จับคู่ฟอนต์ไทยปลอดภัยต่อสระ-วรรณยุกต์ 4 ชั้น (`Mitr` + `IBM Plex Sans Thai` + `JetBrains Mono` + `Silkscreen`), Ambient Pastel Orbs, Directional Rim Glow, Pixel Art SVGs, แถบโหลด `#wela-top-progress`, SweetAlert-style Glass Modals (`#wela-alert-dialog`), และ W-Clock Intro + Canvas 2D Burst
  - **หน้าเกี่ยวกับแอป & คู่มือ (`js/modules/about.js`):** แสดงเวอร์ชัน `v1.1.0`, วันเปิดให้บริการ `17 ธันวาคม 2569 (17-DECEMBER-2026)`, ระยะเวลาที่ให้บริการจริง (`X ปี Y เดือน Z วัน`), คู่มือ 4 ขั้นตอน, ปุ่มเล่นแอนิเมชันเปิดแอปซ้ำ, และ `developed by P. PURICUMPEE (17-DECEMBER-2026)`
  - สรุปสถิติรายบุคคล/รายเดือน/รายปี สลับได้ระหว่าง **ปีงบประมาณไทย (ต.ค.–ก.ย.)** และ **ปีปฏิทิน (ม.ค.–ธ.ค.)**
  - Export CSV/Excel (UTF-8 BOM) พร้อมตัวป้องกัน **CSV Formula Injection**, พิมพ์ **A4 แนวนอน**, คัดลอกสรุปส่งกลุ่ม **LINE** ใน 1 คลิก และโหมด **Offline Read-Only** ผ่าน Service Worker (`wela-v1.1.0`) + SWR Cache

---

## ทดลองใช้งานทันที (Demo Mode Quickstart)

คุณสามารถเปิดทดสอบฟีเจอร์ทั้งหมดของ Wela ได้ทันทีโดย **ไม่ต้องติดตั้ง Google Sheets หรือ Apps Script** ด้วยระบบ **L0 Demo Mode (`js/mockApi.js`)** ที่จำลองการทำงานครบทั้ง 32 RPC Actions พร้อมข้อมูลตัวอย่าง พ.ศ. 2570 (`โรงพยาบาลตัวอย่าง (Demo Hospital)`, 2 กลุ่มงาน: `CLINPATH` — *กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์* และ `ANATPATH` — *กลุ่มงานพยาธิวิทยากายวิภาค* ที่ปิด `เจาะเลือดเช้า` และเพิ่ม `เวรเตรียมชิ้นเนื้อด่วน`):

1. รันเซิร์ฟเวอร์ Static ในเครื่องจากโฟลเดอร์ `Wela/v1.1.0` (เลือกวิธีใดวิธีหนึ่ง):
   ```bash
   # ใช้ Python 3
   python -m http.server 8080

   # หรือใช้ Node.js (npx)
   npx serve . -l 8080
   ```
2. เปิดเบราว์เซอร์ไปที่ `http://localhost:8080`
3. กดปุ่ม **"เข้าสู่โหมดทดลองใช้งาน (Demo Mode)"** บนหน้าเชื่อมต่อองค์กร
4. ทดลองสลับบทบาทระหว่าง **ผู้ดูแลระบบ (`admin`)**, **หัวหน้ากลุ่มงานพยาธิคลินิก (`head_clinpath`)**, **เจ้าหน้าที่พยาธิคลินิก (`staff_clinpath`)** และ **หัวหน้ากลุ่มงานพยาธิกายวิภาค (`head_anatpath`)** เพื่อทดสอบทุกหน้าจอ สิทธิ์การใช้งาน และ Per-Department Categories (รหัส OTP จำลองใน Demo Mode คือ `123456`)

---

## สถาปัตยกรรมระบบ (Architecture Overview)

```text
[Browser / iOS & Android PWA on GitHub Pages]
   │  ES Modules (index.html, css/*, js/*, sw.js, manifest.json)
   │  Connection: Magic Link (?api=...) / QR / localStorage / optional js/org-config.js
   ▼  HTTPS POST (Content-Type: text/plain;charset=utf-8, redirect: 'follow')
[Google Apps Script Web App — 10 Modular Files (gas/00_Config.gs .. gas/09_Main.gs)]
   ├── 32 JSON RPC Actions (doPost / doGet)
   ├── Salted HMAC-SHA256 Passwords (>= 4 chars) + 30-Day Stateless HMAC Tokens + Email OTP
   ├── Per-Department Category Overrides & Self-Migrating Schema v2 Headers
   ├── LockService.getScriptLock() on all writes + Chunked CacheService (v2)
   ├── PropertiesService (Secrets, Telegram config, Sync timestamps)
   └── Daily Time-Driven Trigger (Google Thai Holidays Sync)
   ▼  Batch getValues / setValues
[Private Google Sheets Database — 10 Tabs]
   Users | Avatars | Departments | Categories (15 cols) | Quotas |
   Bookings | Holidays | Notifications | AuditLogs | Settings
```

### โครงสร้างโฟลเดอร์เวอร์ชัน (Versioned Repository Layout)

```text
Wela/
├── v1.0.0/   # เวอร์ชันเริ่มต้น 1.0.0 (เก็บเป็น Archive ไม่ถูกแก้ไข)
└── v1.1.0/   # เวอร์ชันปัจจุบัน 1.1.0 (Luminous Pastel Prism & Per-Department Categories)
```

| เส้นทางภายใน `Wela/v1.1.0/` | คำอธิบาย |
|---|---|
| `index.html`, `manifest.json`, `sw.js` | App Shell, PWA Manifest และ Service Worker (`wela-v1.1.0`) |
| `assets/icons/` | ไอคอน Clock-Petal "W" ชุด Luminous Pastel Prism (`favicon.svg`, `icon-192.png`, `icon-512.png`, `maskable-icon-512.png`, `apple-touch-icon.png`) |
| `css/` | OKLCH 3-Palette Tokens (`tokens.css`), Base/Ambient/Intro & Print CSS (`base.css`), Components & Glass Modals (`components.css`), Mini-Rail Shell & About Layout (`layout.css`) |
| `js/` | Frontend ES Modules (`version.js`, `config.js`, `org-config.js`, `api.js`, `mockApi.js`, `state.js`, `utils.js`, `icons.js`, `ui.js`, `app.js`, `modules/*` รวมถึง `modules/about.js`) |
| `gas/` | โค้ด Backend 10 ไฟล์ (`00_Config.gs` – `09_Main.gs`) สำหรับคัดลอกวางใน Google Apps Script Web Editor (ไม่ใช้ `clasp`) |
| `tests/` | ชุดสคริปต์ตรวจสอบ Syntax, API Contract 32 Actions, Hygiene, SemVer/Schema v2, ISO/IEC 18004 QR Decoder + RS Syndrome, และ Unit Tests (`node:test`) |
| `VERSION.json` | เมทาดาทาเลขเวอร์ชัน (`1.1.0`), `schemaVersion` (`2`), `minCalendarDate` (`2027-01-01`), `releasedAt` (`2026-12-17`) |
| `RELEASE_NOTES.md` | **สรุปการเปลี่ยนแปลง v1.1.0, รายชื่อไฟล์ GAS และ GitHub Pages ที่ต้องอัปเดต และขั้นตอนอัปเกรดจาก v1.0.0** |
| `DEPLOY_GUIDE.md` | **คู่มือติดตั้งและใช้งานทีละขั้นตอนภาษาไทย** สำหรับผู้ดูแลระบบและโรงพยาบาลอื่น |
| `SPEC.md` | เอกสารสเปกทางเทคนิคและกฎธุรกิจฉบับสมบูรณ์ (Schema v2) |
| `CHANGELOG.md` | บันทึกการเปลี่ยนแปลงตามมาตรฐาน Keep a Changelog & SemVer |

---

## การติดตั้งและอัปเกรดใช้งานจริง (Production Deployment & Upgrade)

อ่านคู่มือภาษาไทยแบบละเอียดทีละขั้นตอนได้ที่:

- **[RELEASE_NOTES.md](./RELEASE_NOTES.md)** — สรุปอัปเกรดทั้ง 13 ข้อ, รายชื่อไฟล์สำหรับอัปเดตจาก `v1.0.0` → `v1.1.0` และขั้นตอนอัปเกรดแบบ Zero-Downtime
- **[DEPLOY_GUIDE.md](./DEPLOY_GUIDE.md)** — คู่มือติดตั้งใหม่ตั้งแต่ศูนย์และนำไปใช้งานจริง (ภาษาไทย)
- **[SPEC.md](./SPEC.md)** — สเปกทางเทคนิค โครงสร้างฐานข้อมูล Schema v2 และสัญญา API ครบ 32 Actions
- **[CHANGELOG.md](./CHANGELOG.md)** — ประวัติการเปลี่ยนแปลงเวอร์ชัน

---

## การทดสอบอัตโนมัติ (Automated Verification & Tests)

ต้องใช้ Node.js `v18+` (ใช้ `node:test` ในตัว ไม่ต้องติดตั้ง dependency ภายนอก) โดยรันจากโฟลเดอร์ `Wela/v1.1.0/`:

```bash
# 1. ตรวจสอบ JS/JSON Syntax, GAS global-scope collision, 32-action API contract, Zero-Secret hygiene, SemVer 1.1.0 / Schema v2 sync และ sw.js assets
node tests/verifySyntaxAndContract.js

# 2. รัน Unit Tests ทั้งหมด (ISO 18004 QR Decoder + RS Syndrome, Service Duration, Per-Dept Categories, Queue Engine, Holiday Classifier, RBAC)
node --test tests/utils.test.js tests/rbac.test.js tests/queueEngine.test.js
```

---

## Semantic Versioning (`VERSION.json`)

ระบบควบคุมเลขเวอร์ชันแบบ `MAJOR.MINOR.PATCH` ปัจจุบันอยู่ที่ **`1.1.0`** (`SCHEMA_VERSION = 2`) โดยซิงก์ตรงกันทุกจุด (`VERSION.json`, `js/version.js`, `sw.js`, `manifest.json`, `js/config.js`, `gas/00_Config.gs`, `CHANGELOG.md`, `RELEASE_NOTES.md`, `SPEC.md`, `README.md`, `DEPLOY_GUIDE.md`) และตรวจสอบอัตโนมัติผ่าน `tests/verifySyntaxAndContract.js`
