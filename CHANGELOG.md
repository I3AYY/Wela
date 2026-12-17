# Changelog — Wela (เวร + ลา = เวลา)

All notable changes to this project will be documented in this file.  
เอกสารนี้บันทึกการเปลี่ยนแปลงสำคัญของระบบ **Wela** ตามมาตรฐาน [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) และใช้เลขเวอร์ชันแบบ [Semantic Versioning 2.0.0](https://semver.org/) (`MAJOR.MINOR.PATCH`)  
`developed by P. PURICUMPEE (17-DECEMBER-2026)`

---

## [1.1.0] - 2026-12-17

### Added / เพิ่มใหม่
- **Dedicated About App, Live Uptime & 4-Step Guide (`js/modules/about.js`):** เพิ่มหน้า **"เกี่ยวกับแอป & คู่มือ"** (เข้าจาก Sidebar, ปุ่มบน Topbar `#topbar-about-btn`, และ `#sidebar-credit-footer` ด้านล่าง Sidebar) แสดงเวอร์ชัน `v1.1.0`, วันเปิดให้บริการ `17 ธันวาคม 2569 (17-DECEMBER-2026)`, ตัวนับระยะเวลาให้บริการจริงแบบ Calendar Arithmetic (`computeServiceDuration`), คู่มือใช้งาน 4 ขั้นตอน, ปุ่มเล่นแอนิเมชันเปิดแอปซ้ำ (`replayIntroAnimation`), และเครดิตผู้พัฒนา `developed by P. PURICUMPEE (17-DECEMBER-2026)`
- **Collapsible Mini-Rail Sidebar & 2-Line Org Header (`js/app.js`, `css/layout.css`):** ปุ่มย่อ/ขยายแถบเมนูด้านซ้าย (`#sidebar-collapse-btn`) เป็น Mini Rail (`4.65rem`) พร้อมจำค่าใน `localStorage` (`wela_sidebar_collapsed`), แสดงชื่อหน่วยงาน 2 บรรทัดชัดเจน, และ Glass Tooltip (`[data-tooltip]`) เมื่อชี้เมาส์
- **Per-Department Categories & Overrides (`Schema v2`):**
  - เพิ่มคอลัมน์ `DepartmentID` และ `BaseCategoryID` ที่ท้ายแท็บ `Categories` (คอลัมน์ที่ 14–15) พร้อมฟังก์ชัน `ensureSheetHeadersSynced_()` ใน `gas/02_Utils_Cache.gs` สำหรับอัปเกรด Google Sheet เดิมจาก v1.0.0 โดยอัตโนมัติไม่สูญหายข้อมูล
  - รองรับการเปิด/ปิด แก้ไข หรือเพิ่มประเภทเวร–ลา–ไปราชการแยกตามกลุ่มงานแบบ Non-Mutating Override (`<BaseCategoryID>__<DepartmentID>`), ปุ่มคืนค่าเริ่มต้น (`resetToDefault`), และ `effectiveCategoryScopeKey`
  - **Department-Scoped Quota Gate:** `quota.get` / `quota.save` คำนวณเฉพาะประเภทเวรที่เปิดใช้งานจริงในกลุ่มงานนั้น (เวรที่ปิดเฉพาะกลุ่มงานไม่บล็อก Quota Gate) พร้อมป้องกันการจองรายการเฉพาะของกลุ่มงานอื่น
  - **Demo Showcase:** ใน Demo Mode กลุ่มงาน `ANATPATH` ปิด `เจาะเลือดเช้า` เฉพาะกลุ่มงานและเพิ่ม `เวรเตรียมชิ้นเนื้อด่วน` (`shift_anat_gross`)
- **Luminous Pastel Prism Design System & 3 Selectable Palettes (`css/tokens.css`, `js/config.js`, `js/state.js`):**
  - เพิ่มตัวสลับชุดสีพาสเทล 3 ชุด (`prism` Pastel Prism, `sakura` Sakura Lavender, `mint` Mint Sky) รองรับทั้ง Light & Dark Mode
  - จับคู่ฟอนต์ใหม่ 4 ตระกูล (`Mitr` Display + `IBM Plex Sans Thai` 4-Tier Safe Body + `JetBrains Mono` + `Silkscreen` สำหรับป้ายเวอร์ชัน ASCII)
  - เพิ่ม Global Ambient Pastel Orbs (`#wela-ambient-bg`), Directional Rim Glow (`.rim-glow`), Pixel Art SVGs (`< 1 KB`), โลโก้ใหม่ (`WELA_LOGO_SVG` / `WELA_LOGO_ANIMATED_SVG`), และไฟล์ PWA Icons ใหม่ (`favicon.svg`, `icon-192.png`, `icon-512.png`, `maskable-icon-512.png`, `apple-touch-icon.png`)
- **High-Res QR PNG Download (`js/utils.js`, `js/modules/admin.js`):** เพิ่มปุ่ม **"ดาวน์โหลด QR (.png)"** (`qrSvgToPngBlob`) ขนาด 640×640px สำหรับพิมพ์แปะบอร์ดหรือส่งต่อได้ทันที
- **Enhanced W-Clock Intro Choreography & Canvas 2D Burst (`js/ui.js`, `css/base.css`):** แอนิเมชันวาดตัว W, หมุนหน้าปัด, เข็มบัวกวาด 360°, Blur-to-Focus + `clip-path` Curtain Reveal, เอฟเฟกต์ Canvas 2D Burst (`triggerContextBurst`), และเล่นซ้ำได้จากหน้า About หรือดับเบิลคลิกโลโก้
- **Top Progress Bar & SweetAlert-Style Glass Modals (`js/ui.js`, `js/api.js`, `index.html`):** เพิ่มแถบโหลดด้านบน `#wela-top-progress` (`topProgress`) และ Glass Loading/Result `<dialog id="wela-alert-dialog">` (`.wela-swal` + `withLoadingModal` + `showResultAlert`, Zero `window.alert`/`confirm`)
- **Versioned Release Layout (`Wela/v1.0.0/` & `Wela/v1.1.0/`):** แยกโฟลเดอร์ `Wela/v1.0.0/` เป็นฐานอ้างอิงที่ไม่ถูกแก้ไข และ `Wela/v1.1.0/` เป็นเวอร์ชันล่าสุด พร้อมคู่มืออัปเกรด `RELEASE_NOTES.md`

### Changed / ปรับปรุง
- **Neutral Healthcare/Lab Organization & Department Rebranding (`js/mockApi.js`, `js/modules/*`):** ปรับข้อมูล Demo เป็น `โรงพยาบาลตัวอย่าง (Demo Hospital)` กับ 2 กลุ่มงานมาตรฐาน `กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์ (CLINPATH)` และ `กลุ่มงานพยาธิวิทยากายวิภาค (ANATPATH)` พร้อมข้อความ placeholder ที่ใช้ได้กับทุกหน่วยงาน
- **Minimum Password Length (8 → 4 Characters):** ลดความยาวรหัสผ่านขั้นต่ำเป็น **4 ตัวอักษร** ทั้งใน `gas/03_Auth_Security.gs` (`validatePasswordStrength_`), `js/mockApi.js`, และฟอร์มหน้าเว็บ (`auth.js`, `profile.js`)
- **Department-Resolved Categories Sync (`gas/07_Handlers_Core.gs`, `js/app.js`, `js/mockApi.js`):** `auth.me` และ `calendar.getMonth` ส่งทั้งรายการเฉพาะกลุ่มงาน (`departmentCategories` / `categories`) และรายการทั้งหมด (`allCategories`) เพื่อให้ฟอร์ม/ตัวกรองใช้รายการของกลุ่มงานนั้นขณะที่ประวัติเก่ายังแสดงชื่อได้ครบถ้วน
- **Schema & Cache Version Bump:** ปรับ `APP_VERSION = '1.1.0'`, `SCHEMA_VERSION = 2`, `CACHE_KEY_VERSION = 'v2'`, `CACHE_NAME = 'wela-v1.1.0'`, `FONT_CACHE = 'wela-fonts-v2'`, และเพิ่มการอัปเกรด `localStorage` ของ Demo Mode อัตโนมัติ (`needsDemoUpgrade`)
- **Snappier Loading & Dashboard Polish:** ลด Anti-Flicker Skeleton Delay จาก `150ms` เหลือ `80ms`, แสดงสถานะโหลดทันทีเมื่อเปลี่ยนเดือน/กลุ่มงาน และปรับกราฟ/KPI Dashboard ให้เข้ากับชุดสีพาสเทล
- **Expanded Automated QA (`tests/`):** เพิ่ม ISO/IEC 18004 QR Decoder + Reed-Solomon Syndrome=0 Test (V3/V9/V12/UTF-8) และ `computeServiceDuration` / `resolveCategoriesForDepartment` tests ใน `tests/utils.test.js`, อัปเดตทดสอบ 4-char password และ Per-Department Categories ใน `tests/rbac.test.js`, และขยายตัวตรวจ `SCHEMA_VERSION = 2`, `RELEASE_NOTES.md`, และ `js/modules/about.js` ใน `tests/verifySyntaxAndContract.js`

### Fixed / แก้ไขบั๊ก
- **Scannable ISO/IEC 18004 QR Code Fix (`js/utils.js`):** แก้ไขบั๊กตัวสร้าง QR Code ที่เดิมข้าม Alignment Patterns บนแถว/คอลัมน์ 6 (Version 7+) และแก้พิกัด Format Strip ด้านล่างซ้ายให้ตรง ISO Figure 25 พร้อมเพิ่ม 8-Mask Penalty Scoring (N1–N4) รองรับ Version 1–20 Byte Mode EC Level L
- **Topbar Refresh Button Spin Fix (`js/app.js`, `css/components.css`):** แก้ไขปุ่ม `#topbar-refresh-btn` ให้หมุน `.btn--spinning .wela-ico` ขั้นต่ำ `550ms` ระหว่างล้าง SWR Cache และโหลดข้อมูลใหม่
- **Modal Close / Exit Animation Layout Fix (`css/components.css`):** ย้าย `flex-direction: column;` ไปที่ base selector `dialog.wela-modal` เพื่อแก้ปัญหาข้อความใน Modal ถูกบีบแนวตั้งระหว่างแอนิเมชันปิด (เมื่อกดยกเลิก)

---

## [1.0.0] - 2026-12-17

### Added / เพิ่มใหม่

#### Brand, Design System & Installable PWA
- **Geometric Clock-Petal "W" Identity:** โลโก้และ Wordmark `Wela · เวลา` พร้อมไฟล์ไอคอนครบชุด (`assets/icons/favicon.svg`, `icon-192.png`, `icon-512.png`, `maskable-icon-512.png`, `apple-touch-icon.png`) และ Zero-Emoji Duotone SVG Sprite (`js/icons.js`)
- **OKLCH "ศิลาดล & แสงเช้า" Palette:** ระบบสี Light & Dark Mode (3-tier surfaces, WCAG AA contrast) แยกสีชัดเจนระหว่าง Brand, Leave, Shift, Official Duty, Standby Queue, Public Holiday และ Festive Observance
- **Thai 4-Tier Vowel Typography:** จับคู่ฟอนต์ `Anuphan` + `IBM Plex Sans Thai` พร้อม `line-height` ปลอดภัยสำหรับสระ-วรรณยุกต์ไทย 4 ชั้น และ `tabular-nums lining-nums` สำหรับวันที่และตัวเลข
- **Installable PWA & Offline Read-Only Mode:** `manifest.json` และ Service Worker (`sw.js`, `CACHE_NAME = 'wela-v1.0.0'`) รองรับการติดตั้งบน iOS Safari และ Android Chrome พร้อม Stale-While-Revalidate (SWR) cache สำหรับดูปฏิทินและสถิติแบบออฟไลน์ (อ่านได้อย่างเดียว)
- **Latency-Masking Branded Intro & 5 UI States:** Splash screen ความยาวไม่เกิน `2.4s` (เล่นครั้งเดียวต่อ Session, ข้ามได้ทันที และข้าม `0ms` เมื่อเปิด `prefers-reduced-motion`), Skeleton Loading, Contextual Empty, Recoverable Error และ Native `<dialog>` Confirmation + 5-second Undo Toast

#### Core Calendar, Queue Engine & Domain Rules
- **Thai Calendar (พ.ศ. 2570+):** เริ่มต้นใช้งานตั้งแต่ `2027-01-01` (1 มกราคม พ.ศ. 2570) แสดงสัปดาห์เริ่มวันอาทิตย์ แยกโซนบน (ลา + ไปราชการ เรียงตามคิว) และโซนล่าง (เวร) บน Desktop 7 คอลัมน์ และโหมด Compact Month + Day Agenda / Agenda List บนมือถือ
- **FIFO Confirmed & Standby Queue Engine (`gas/04_QueueEngine.gs`):**
  - จัดคิวตาม `QueueTimestamp ASC, BookingID ASC` ภายใต้ `LockService`
  - เลื่อนคิวสำรอง (`standby` → `confirmed`) อัตโนมัติเมื่อมีการยกเลิก ย้ายวัน หรือเพิ่มโควต้า พร้อมบันทึก Audit Log และส่งแจ้งเตือน
  - แก้ไขเฉพาะประเภทการลาในวันเดิมยังคง `QueueTimestamp` และลำดับคิวเดิมไว้
  - เปลี่ยนวันย้ายไปต่อท้ายคิวของวันใหม่และเลื่อนคิวสำรองของวันเดิมอัตโนมัติ
  - ลดโควต้าภายหลังไม่ลดขั้นผู้ที่ได้คิวหลักไปแล้ว (Grandfathered)
- **Half-Day, Multi-Day Range & Official Duty:**
  - ลาครึ่งวัน (`am`/`pm`) นับกินโควต้า `1` ช่องของวันนั้น แต่นับน้ำหนักสถิติ `0.5` และหักกำลังคน `0.5` (สูงสุด `1.0`/คน/วัน)
  - จองช่วงหลายวันข้ามวันเสาร์-อาทิตย์และ `public_holiday` อัตโนมัติ (ไม่ข้าม `observance` เช่น วันคริสต์มาส) โดยแตกเป็นแถวรายวันอิสระภายใต้ `BookingGroupID` เดียวกัน
  - กลุ่มไปราชการ/ประชุม/อบรม (`duty`) ไม่กินโควต้าลาและไม่นับเป็นวันลา แต่หักจากจำนวนคนปฏิบัติงานคงเหลือ
  - ตรวจจับการชนกันของรายการ (Hard Block เวรซ้ำประเภทเดิมหรือช่วงลาซ้อนทับ; Soft Warning เมื่อลาชนเวรในวันเดียวกัน)
- **Quota Setup Gate:** ล็อกการจองเวร/ลาของกลุ่มงานใหม่จนกว่า Admin หรือ Head จะกำหนดโควต้าเริ่มต้นครบถ้วน
- **Automated Thai Holidays Sync (`gas/05_Holidays_Triggers.gs`):** ซิงก์ปฏิทินวันหยุดไทยรายวันผ่าน Time-Driven Trigger แยก `public_holiday` vs `observance` และห้ามเขียนทับหรือลบวันหยุดที่ Admin ตั้งค่าเอง (`Source === 'admin'`)

#### Authentication, RBAC & Multi-Org Architecture
- **10-File Modular GAS Backend (`gas/00_Config.gs` – `gas/09_Main.gs`):** ออกแบบเพื่อคัดลอกวางใน Google Apps Script Web Editor โดยตรง (ไม่ใช้ `clasp`) ทำงานร่วมกับ Google Sheets 10 แท็บ (`Users`, `Avatars`, `Departments`, `Categories`, `Quotas`, `Bookings`, `Holidays`, `Notifications`, `AuditLogs`, `Settings`) และรองรับ 32 RPC Actions
- **Zero-Hardcoded-Admin First-Run Bootstrap:** สคริปต์ `setupWelaDatabase()` สุ่ม `BOOTSTRAP_SETUP_CODE` ใส่ `PropertiesService` สำหรับสร้างองค์กร กลุ่มงาน และบัญชี Admin คนแรกผ่านหน้าเว็บแล้วลบทิ้งถาวร
- **Multi-Org Connection:** เชื่อมต่อผ่าน Magic Link (`?api=...`) / QR Code (จัดเก็บใน `localStorage` แล้วล้าง URL parameter ทันที) พร้อมไฟล์เทมเพลตว่าง `js/org-config.js` / `js/org-config.example.js` สำหรับองค์กรที่ต้องการตั้งค่าเฉพาะ Repo ของตนเอง
- **Dual Login & Email OTP:** รองรับเข้าสู่ระบบด้วย Username + Password หรือ Email + 6-digit OTP (`MailApp`), สมัครสมาชิกแบบยืนยัน Email OTP และรอ Admin อนุมัติ (`pending` → `active` / `suspended`)
- **Strict Server-Side RBAC & Department Isolation:** สิทธิ์ `admin`, `head`, `staff` แยกกลุ่มงานชัดเจน, Staff ลงย้อนหลังได้ไม่เกิน 30 วันส่วน Head/Admin ไม่จำกัดและลงแทนสมาชิกในขอบเขตได้, Audit Log เห็นครบเฉพาะ Admin ส่วน Head และ Staff เห็นเฉพาะของตนเองเท่านั้น
- **Full L0 Demo Mode (`js/mockApi.js`):** จำลองครบทั้ง 32 RPC Actions ด้วยข้อมูลสังเคราะห์ พ.ศ. 2570 พร้อมปุ่มสลับบทบาท Admin / Head / Staff ทันทีโดยไม่ต้องเชื่อมต่อ GAS

#### Reporting, Notifications & Exports
- **Statistics Dashboard (`js/modules/dashboard.js`):** สรุปสถิติรายบุคคล/รายเดือน/รายปี รองรับสลับ **ปีงบประมาณไทย (ต.ค.–ก.ย.)** และ **ปีปฏิทิน (ม.ค.–ธ.ค.)** พร้อมกราฟ SVG และตารางแยกวันลา/ไปราชการ/เวรชัดเจน
- **Safe Exports & Sharing:** Export CSV/Excel (UTF-8 BOM) พร้อมตัวป้องกัน CSV Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`), พิมพ์ตารางและรายงาน A4 แนวนอน (`@media print`), และปุ่มคัดลอกสรุปส่งกลุ่ม LINE ใน 1 คลิก
- **Notifications (`gas/06_Notifications.gs`):** ศูนย์แจ้งเตือนในแอป (Bell Drawer), อีเมล HTML ภาษาไทยผ่าน `MailApp` พร้อมตัววัดโควต้าส่งเมลคงเหลือ และตัวเลือกเสริม Telegram Bot (ปิดเป็นค่าเริ่มต้น)

### Security / ความปลอดภัย
- **Zero Secrets in Repository:** ไม่มี GAS URL, Google Sheet ID, Secret Key, Pepper, Telegram Token หรืออีเมลใดๆ ฝังอยู่ในซอร์สโค้ด
- **Cryptography & Concurrency:** รหัสผ่านเก็บแบบ Salted HMAC-SHA256 + Server Pepper, Session Token อายุ 30 วันแบบ Stateless HMAC-SHA256 ตรวจ `Status === 'active'` และ `TokenVersion` ทุกคำขอ, Brute-force lockout และ OTP rate limiting, ล็อกการเขียนทุก Action ด้วย `LockService.getScriptLock().tryLock(15000)`
- **XSS & Transport Safety:** ใช้ CORS-safe `POST` (`text/plain;charset=utf-8`), แสดงผลข้อมูลผู้ใช้ด้วย Safe DOM/Escaping และแยกจัดเก็บรูปโปรไฟล์ขนาดเล็ก `160×160` (`<= 15 KB`) ในแท็บ `Avatars`

### Documentation & QA / เอกสารและการทดสอบ
- จัดทำคู่มือติดตั้งภาษาไทยทีละขั้นตอน (`DEPLOY_GUIDE.md`), เอกสารภาพรวม (`README.md`), สเปกระบบฉบับสมบูรณ์ (`SPEC.md`), และไฟล์เมทาดาทาเวอร์ชัน (`VERSION.json`)
- จัดทำชุดทดสอบอัตโนมัติในโฟลเดอร์ `tests/` ครอบคลุม Syntax/Contract/Hygiene/SemVer Verification, Queue Engine, Holiday Classifier, RBAC และ Utility Functions

[1.1.0]: https://semver.org/
[1.0.0]: https://semver.org/
