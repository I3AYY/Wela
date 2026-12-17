# Release Notes — Wela v1.1.0 (Luminous Pastel Prism & Per-Department Categories)

> **Release Version:** `1.1.0` · **Schema Version:** `2` (`SCHEMA_VERSION = 2`) · **Release Date:** `2026-12-17`  
> **Credit:** `developed by P. PURICUMPEE (17-DECEMBER-2026)`  
> **โครงสร้างโฟลเดอร์เวอร์ชัน:** `Wela/v1.0.0/` (เวอร์ชันเสถียรเดิม ไม่ถูกแก้ไข) และ `Wela/v1.1.0/` (เวอร์ชันปัจจุบัน)

---

## สรุปการอัปเกรดทั้ง 13 รายการใน Wela v1.1.0

1. **Neutral Healthcare/Lab Rebranding (`CLINPATH` / `ANATPATH`):** เปลี่ยนชื่อองค์กรและกลุ่มงานตัวอย่างใน Demo Mode เป็น `โรงพยาบาลตัวอย่าง (Demo Hospital)`, `กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์ (CLINPATH)` และ `กลุ่มงานพยาธิวิทยากายวิภาค (ANATPATH)` พร้อมข้อความ placeholder ที่เป็นกลางสำหรับโรงพยาบาลและห้องปฏิบัติการทุกแห่ง
2. **หน้า "เกี่ยวกับแอป & คู่มือ" (`js/modules/about.js`):** เพิ่มเมนู About ใน Sidebar, ปุ่มลัดบน Topbar (`#topbar-about-btn`) และแถบเครดิตด้านล่าง Sidebar (`#sidebar-credit-footer`) แสดงเวอร์ชัน `v1.1.0`, วันที่เปิดให้บริการ `17 ธันวาคม 2569 (17-DECEMBER-2026)`, ระยะเวลาให้บริการจริง (`computeServiceDuration`), คู่มือ 4 ขั้นตอน, ปุ่มเล่นแอนิเมชันเปิดแอปซ้ำ, และ `developed by P. PURICUMPEE (17-DECEMBER-2026)`
3. **แถบเมนูย่อ-ขยายได้ (Collapsible Mini-Rail Sidebar):** กดปุ่ม `#sidebar-collapse-btn` เพื่อสลับ Sidebar เป็น Mini Rail (`4.65rem`) พร้อมแสดงชื่อหน่วยงาน 2 บรรทัด และ Glass Tooltip (`[data-tooltip]`)
4. **ตั้งค่าประเภทเวร–ลาแยกตามกลุ่มงาน (Per-Department Categories — `Schema v2`):**
   - เพิ่มคอลัมน์ `DepartmentID` และ `BaseCategoryID` (คอลัมน์ 14–15) ในแท็บ `Categories`
   - แก้ไข/ปิด-เปิดรายการมาตรฐานเฉพาะกลุ่มงานได้แบบไม่กระทบกลุ่มงานอื่น (`<BaseCategoryID>__<DepartmentID>`), เพิ่มรายการเฉพาะกลุ่มงาน, ปุ่ม **"คืนค่าเริ่มต้น"** (`resetToDefault`), และ Quota Gate ตรวจเฉพาะเวรที่เปิดใช้งานในกลุ่มงานนั้น
   - Demo Mode สาธิตโดยให้ `ANATPATH` ปิด `เจาะเลือดเช้า` และเพิ่ม `เวรเตรียมชิ้นเนื้อด่วน`
5. **แก้ไข QR Code ให้สแกนได้จริงตามมาตรฐาน ISO/IEC 18004 + ดาวน์โหลด PNG:** แก้ไขการวาด Alignment Patterns บนแถว/คอลัมน์ที่ 6 (Version 7–20) และ Format Strip ล่างซ้าย พร้อม 8-Mask Penalty Scoring (Version 1–20, Byte Mode, EC Level L) และเพิ่มปุ่ม **"ดาวน์โหลด QR (.png)"** (`640×640px`) ในหน้าตั้งค่า Admin
6. **แก้ไขปุ่มรีเฟรช Topbar หมุนไม่แสดงผล (`#topbar-refresh-btn`):** เพิ่มคลาส `.btn--spinning` และหน่วงเวลาขั้นต่ำ `550ms` ร่วมกับ `clearSwrCache()` เพื่อแสดงสถานะกำลังรีเฟรชชัดเจน
7. **แก้ไข Layout Modal ตอนปิดไม่ให้ข้อความบีบแนวตั้ง:** ย้าย `flex-direction: column;` ไปยัง base selector `dialog.wela-modal` ใน `css/components.css`
8. **Luminous Pastel Prism Design System & 3 Selectable Palettes:** เพิ่มตัวสลับ 3 ชุดสี (`prism` Pastel Prism, `sakura` Sakura Lavender, `mint` Mint Sky) ทั้ง Light/Dark Mode, ฟอนต์ 4 ตระกูล (`Mitr`, `IBM Plex Sans Thai`, `JetBrains Mono`, `Silkscreen`), Ambient Pastel Orbs, Directional Rim Glow, Pixel Art SVGs และชุด PWA Icons ใหม่
9. **ลดความยาวรหัสผ่านขั้นต่ำจาก 8 เหลือ 4 ตัวอักษร:** อัปเดตทั้งฝั่ง GAS (`validatePasswordStrength_`), Demo Mode (`js/mockApi.js`), และฟอร์มสมัคร/เปลี่ยนรหัสผ่าน (`minlength="4"`)
10. **แอนิเมชันเปิดแอป W-Clock, Canvas 2D Burst & Replay:** แอนิเมชันวาด W, หมุนหน้าปัด, เข็มบัว 360°, Blur-to-Focus + `clip-path` Curtain Reveal, เอฟเฟกต์ Canvas 2D Burst (`triggerContextBurst`), และเล่นซ้ำได้จากหน้า About หรือดับเบิลคลิกโลโก้
11. **Top Progress Bar & SweetAlert-Style Glass Modals:** เพิ่ม `#wela-top-progress` (`topProgress`) และ Glass Loading/Result `<dialog id="wela-alert-dialog">` (`.wela-swal`) ครอบการทำงานสำคัญ (Zero `window.alert`/`confirm`) พร้อมลด Skeleton Delay เป็น `80ms`
12. **Zero-Downtime Google Sheet Self-Migration & Folder Versioning:** แยกโฟลเดอร์ `Wela/v1.0.0/` และ `Wela/v1.1.0/`, ปรับ `SCHEMA_VERSION = 2` และ `CACHE_KEY_VERSION = 'v2'` พร้อม `ensureSheetHeadersSynced_()` เพิ่มคอลัมน์ 14–15 ใน Google Sheet เดิมให้อัตโนมัติโดยไม่กระทบข้อมูลเดิม
13. **Department-Resolved Categories Sync:** `auth.me` และ `calendar.getMonth` ส่งทั้งรายการเฉพาะกลุ่มงาน (`departmentCategories` / `categories`) และรายการทั้งหมด (`allCategories`) เพื่อแสดงผลและกรองได้ตรงตามกลุ่มงานโดยยังคงชื่อรายการเก่าในประวัติได้ครบถ้วน

---

## รายชื่อไฟล์ที่ต้องอัปเดตเมื่ออัปเกรดจาก v1.0.0 → v1.1.0

### 1. Google Apps Script (GAS Web Editor — อัปเดต 6 ไฟล์จากทั้งหมด 10 ไฟล์)

> **หมายเหตุ:** ไฟล์ที่ไม่เปลี่ยนแปลง (`01_Setup.gs`, `05_Holidays_Triggers.gs`, `06_Notifications.gs`, `09_Main.gs`) คงเดิมได้ทั้งหมด (หรือคัดลอกใหม่ทั้ง 10 ไฟล์จาก `v1.1.0/gas/` ก็ได้เช่นกัน)

| ไฟล์ GAS ที่ต้องอัปเดต | สรุปการเปลี่ยนแปลงจาก v1.0.0 |
|---|---|
| `gas/00_Config.gs` | อัปเดต `APP_VERSION = '1.1.0'`, `SCHEMA_VERSION = 2`, `CACHE_KEY_VERSION = 'v2'`; เพิ่ม `'DepartmentID'` และ `'BaseCategoryID'` ท้าย `SHEET_HEADERS.Categories` และ `SHEET_TEXT_COLUMNS.Categories` และใน `DEFAULT_CATEGORIES` |
| `gas/02_Utils_Cache.gs` | เพิ่ม `ensureSheetHeadersSynced_()` (อัปเกรดคอลัมน์ 14–15 อัตโนมัติเมื่อเขียน), `effectiveCategoryScopeKey_()`, `resolveCategoriesForDepartment_()`, และฟิลด์ `departmentId`/`baseCategoryId`/`quotaScopeKey` ใน `categoryRowToDto_()` |
| `gas/03_Auth_Security.gs` | ลดความยาวรหัสผ่านขั้นต่ำใน `validatePasswordStrength_()` จาก `8` เหลือ `4` ตัวอักษร |
| `gas/04_QueueEngine.gs` | อัปเดต `getQuotaScopeKey_()` และ `evaluateConflicts_()` ให้รองรับ `BaseCategoryID` ของรายการปรับแต่งเฉพาะกลุ่มงาน |
| `gas/07_Handlers_Core.gs` | อัปเดต `buildSessionContext_()`, `handleCalendarGetMonth_()`, `resolveBookingCategoryForDept_()`, `bookings.preview`/`create`/`update` ให้ใช้หมวดหมู่เฉพาะกลุ่มงานและส่ง `allCategories` + `departmentCategories` |
| `gas/08_Handlers_Admin.gs` | อัปเดต `handleQuotaGet_()`, `handleQuotaSave_()` (Quota Gate เฉพาะเวรที่เปิดใช้ในกลุ่มงาน), และ `handleAdminCategoriesSave_()` (รองรับ `departmentId`, Non-Mutating Override, และ `resetToDefault`) |

### 2. GitHub Pages / Frontend Static Files (อัปเดต/เพิ่มไฟล์จาก `v1.1.0/`)

> **แนะนำ:** อัปโหลดเนื้อหาทั้งหมดภายในโฟลเดอร์ `Wela/v1.1.0/` (ยกเว้นโฟลเดอร์ `gas/` หากไม่ต้องการเผยแพร่ หรือเผยแพร่ร่วมกัน) ไปยัง Root ของ GitHub Pages โดยคงค่าว่างใน `js/org-config.js` หรือเก็บค่าเฉพาะองค์กรของคุณไว้

#### ไฟล์ Root & PWA Icons (9 ไฟล์)
- `index.html` (เพิ่ม Google Fonts, Anti-FOUC palette/sidebar script, `#wela-top-progress`, `#wela-ambient-bg`, `#wela-alert-dialog`)
- `manifest.json` (`"version": "1.1.0"`, `"theme_color": "#1FB8A6"`)
- `sw.js` (`CACHE_NAME = 'wela-v1.1.0'`, `FONT_CACHE = 'wela-fonts-v2'`, เพิ่ม `'./js/modules/about.js'` ใน `STATIC_ASSETS`)
- `VERSION.json` (`"version": "1.1.0"`, `"schemaVersion": 2`)
- `assets/icons/favicon.svg`
- `assets/icons/icon-192.png` (192×192px)
- `assets/icons/icon-512.png` (512×512px)
- `assets/icons/maskable-icon-512.png` (512×512px)
- `assets/icons/apple-touch-icon.png` (180×180px)

#### ไฟล์ CSS (4 ไฟล์)
- `css/tokens.css`
- `css/base.css`
- `css/components.css`
- `css/layout.css`

#### ไฟล์ JavaScript Core & Modules (18 ไฟล์: อัปเดต 17 ไฟล์ + เพิ่มใหม่ 1 ไฟล์)
- `js/version.js`
- `js/config.js`
- `js/state.js`
- `js/icons.js`
- `js/utils.js`
- `js/ui.js`
- `js/api.js`
- `js/mockApi.js`
- `js/app.js`
- `js/modules/about.js` **[NEW]**
- `js/modules/auth.js`
- `js/modules/calendar.js`
- `js/modules/bookingModal.js`
- `js/modules/dashboard.js`
- `js/modules/notifications.js`
- `js/modules/profile.js`
- `js/modules/admin.js`

*(ไฟล์ `js/org-config.js` และ `js/org-config.example.js` คงเดิม — หากองค์กรของคุณกำหนด `GAS_API_URL` ไว้ใน `js/org-config.js` ไม่ต้องเขียนทับ)*

---

## ขั้นตอนการอัปเกรดจาก v1.0.0 → v1.1.0 โดยไม่สูญหายข้อมูล (Zero-Downtime)

1. **อัปเดตโค้ด GAS ทั้ง 6 ไฟล์** (จาก `v1.1.0/gas/`) ลงใน Apps Script Web Editor เดิมของ Google Sheet คุณแล้วกด Save (`Ctrl+S`)
2. **Deploy เป็น "New version" (ห้ามกด New deployment!):**
   - ไปที่ **Deploy > Manage deployments > แก้ไข (ไอคอนดินสอ) > เลือก `New version`** ใส่คำอธิบาย `Wela v1.1.0` แล้วกด **Deploy**
   - URL `/exec` ขององค์กรจะคงเดิม 100% เจ้าหน้าที่ไม่ต้องเชื่อมต่อใหม่
3. **ฐานข้อมูล Google Sheet อัปเกรดอัตโนมัติ (13 → 15 คอลัมน์):**
   - ไม่จำเป็นต้องแก้แท็บ `Categories` ด้วยตนเอง — ฟังก์ชัน `ensureSheetHeadersSynced_()` จะเติมหัวคอลัมน์ `DepartmentID` และ `BaseCategoryID` ให้โดยอัตโนมัติทันทีที่มีการบันทึก หรือคุณสามารถกดรัน `setupWelaDatabase()` ซ้ำได้ 1 ครั้ง (Idempotent ปลอดภัย 100% และไม่กระทบผู้ใช้/การจองเดิม)
4. **อัปโหลดไฟล์ Frontend ของ `v1.1.0/` ขึ้น GitHub Pages:**
   - เมื่อผู้ใช้เปิดแอปครั้งถัดไป Service Worker (`wela-v1.1.0`) จะแคชไฟล์ใหม่รวมถึง `js/modules/about.js` และแสดงแบนเนอร์ **"มีอัปเดตเวอร์ชันใหม่ของ Wela พร้อมใช้งานแล้ว"** ให้กดรีเฟรช
5. **ตรวจสอบหลังอัปเกรด:**
   - เปิดเมนู **เกี่ยวกับแอป & คู่มือ** เพื่อยืนยันเลขเวอร์ชัน `v1.1.0` และตัวนับเวลาให้บริการ
   - รันคำสั่งตรวจสอบในเครื่องนักพัฒนา:
     ```powershell
     node tests/verifySyntaxAndContract.js
     node --test tests/utils.test.js tests/rbac.test.js tests/queueEngine.test.js
     ```
