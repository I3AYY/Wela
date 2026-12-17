# Wela (เวร + ลา = เวลา) — Master Technical & Product Specification

> **เวอร์ชันเอกสาร / App Version:** `1.1.0` (Semantic Versioning 2.0.0: `MAJOR.MINOR.PATCH`) · **Schema:** `v2` (`SCHEMA_VERSION = 2`)  
> **สถานะเอกสาร:** Finalized v1.1.0 Specification (ซิงก์ตรงกับโครงสร้างโค้ด, 10 ไฟล์ GAS, 10 แท็บ Google Sheets Schema v2 และ 32 RPC Actions)  
> **Credit:** `developed by P. PURICUMPEE (17-DECEMBER-2026)`  
> **กลุ่มเป้าหมาย:** ห้องปฏิบัติการทางการแพทย์ / หน่วยงานภายในโรงพยาบาล และรองรับการ Clone/Fork ไปติดตั้งใช้กับองค์กรอื่นได้ 100%

---

## 1. ข้อมูลเอกสาร ขอบเขต และนโยบายความปลอดภัย (Scope & Security Policy)

### 1.1 ภาพรวมผลิตภัณฑ์
**Wela** (มาจาก **เวร + ลา = เวลา**) เป็นเว็บแอพพลิเคชันและ **Installable PWA** (ใช้งานได้เต็มรูปแบบทั้ง Desktop Browser, iOS Safari Home Screen และ Android Chrome PWA) สำหรับจัดการปฏิทิน **ลงเวร จองวันลา และบันทึกการไปราชการ/ประชุม/อบรม** ร่วมกันภายในห้องปฏิบัติการทางการแพทย์ แทนการใช้ปฏิทินตั้งโต๊ะเขียนมือที่เลอะเทอะ ซ้ำซ้อน และตรวจสอบย้อนหลังได้ยาก

### 1.2 นโยบายความปลอดภัยและข้อยกเว้น PDPA (Policy Scope)
- **ข้อยกเว้นขอบเขตข้อมูลส่วนบุคคล (ตามข้อตกลงกับเจ้าของระบบ):** แอพนี้ใช้สำหรับลงเวรและจองวันลาภายในทีมงานเท่านั้น **จึงยกเว้นเกณฑ์ HARD-STOP L0/L1** ของสกิล `gas-l1-pwa-architect` และ `webapp-pwa-lab-security` ไม่ต้องบล็อกการจัดเก็บ `ชื่อ-สกุล (full_name)`, `ชื่อเล่น (nickname)`, `อีเมล (email)`, `ตำแหน่ง (position)`, `กลุ่มงาน (department_id)` และ `รูปโปรไฟล์ขนาดเล็ก (avatar_data)` ของเจ้าหน้าที่
- **มาตรฐานวิศวกรรมและความปลอดภัยที่บังคับใช้ (จาก `gas-pwa-architect`, `gas-best-practices`, `ux-ui-handcrafted-architect`):**
  1. **Zero Secrets in Public Repo (100%):** ห้ามฝัง GAS Web App URL, Google Sheet ID, Secret Key, Password Pepper, Telegram Bot Token หรืออีเมลผู้สร้างไว้ในไฟล์ Frontend หรือ Backend ใน Repository โดยเด็ดขาด
  2. **Password & Token Cryptography:** เก็บรหัสผ่านแบบ **Salted HMAC-SHA256** (ผสาน salt รายผู้ใช้ + server pepper ใน `PropertiesService`) และออก Session Token แบบ **Stateless HMAC-SHA256** พร้อมตรวจ `token_version` และสถานะบัญชี `active` ทุกคำขอ
  3. **CORS-Safe GAS Transport:** สื่อสารผ่าน `HTTPS POST` ด้วย header `Content-Type: text/plain;charset=utf-8` และ `redirect: 'follow'` เพื่อหลีกเลี่ยง `OPTIONS` preflight ที่ GAS ไม่รองรับ
  4. **Concurrency-Safe Mutations:** ทุก Action ที่เขียน/แก้ไข/ลบ Google Sheets ต้องครอบด้วย `LockService.getScriptLock().tryLock(15000)` และคลายล็อกใน `finally`
  5. **Dual-Layer Caching:** Backend ใช้ Chunked `CacheService` (แบ่งก้อนไม่เกิน `90 KB/chunk` เพื่อเลี่ยงเพดาน 100 KB ของ GAS) และล้าง Cache ที่เกี่ยวข้องทุกครั้งที่เกิด Mutation ส่วน Frontend ใช้ `localStorage` **Stale-While-Revalidate (SWR)**
  6. **Server-Side Authority:** ตรวจสิทธิ์ (RBAC & Department Isolation), คำนวณวันหยุด, ตรวจโควต้า, จัดอันดับคิว และคำนวณสถิติซ้ำฝั่ง Server (`gas/*.gs`) ทุกครั้ง ไม่เชื่อค่าที่คำนวณจากฝั่ง Client
  7. **XSS & Export Injection Protection:** แสดงผลข้อความจากผู้ใช้ด้วย `textContent` / Safe DOM API เท่านั้น (ห้าม `innerHTML` กับข้อมูลดิบ) และป้องกัน Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`) ด้วยการนำหน้าด้วย `'` เมื่อ Export CSV/Excel

---

## 2. อัตลักษณ์แบรนด์ โลโก้ และระบบออกแบบ UX/UI (Brand & Handcrafted Design System)

### 2.1 โลโก้ Wordmark และไอคอน PWA
- **แนวคิดโลโก้:** **Geometric Clock-Petal "W"** — รูปทรงตัวอักษร **W** แบบเรขาคณิตไทยโมเดิร์นที่ผสานเส้นโค้งมนของกลีบดอกและเข็มนาฬิกา สื่อถึง **เวร + ลา = เวลา** ที่สมดุลและอ่อนโยน
- **Wordmark:** `Wela · เวลา` ใช้ฟอนต์ `Mitr` น้ำหนัก SemiBold/Bold (จับคู่กับ `IBM Plex Sans Thai`)
- **ชุดไฟล์ไอคอน & Inline SVG:**
  - Inline SVG `<svg viewBox="0 0 24 24">` สำหรับ Header, Splash Screen และ Favicon (`assets/icons/favicon.svg`)
  - ไฟล์ PNG สำหรับ PWA Manifest และ iOS/Android Home Screen:
    - `assets/icons/icon-192.png` (192×192px)
    - `assets/icons/icon-512.png` (512×512px)
    - `assets/icons/maskable-icon-512.png` (512×512px, safe zone 80% ตรงกลางสำหรับ Android Adaptive Icon)
    - `assets/icons/apple-touch-icon.png` (180×180px พื้นหลังทึบสำหรับ iOS Home Screen)

### 2.2 ระบบสี OKLCH พาสเทล 3 ชุดสี — "Luminous Pastel Prism" (`prism` / `sakura` / `mint`)
ออกแบบตามหลัก 60-30-10 และ Uniform Perceptual Contrast (WCAG AA `>= 4.5:1`) รองรับ **3 ชุดสีพาสเทล (`prism` Pastel Prism เป็นค่าเริ่มต้น, `sakura` Sakura Lavender, `mint` Mint Sky)** ทั้ง Light & Dark Mode โดยไม่ใช้สีดำสนิท `#000000` และจำกัด Glassmorphism เฉพาะ Floating Chrome (`.sidebar`, `.topbar`, `.bottom-dock`, `dialog.wela-modal`, `.auth-card`, `.wela-tooltip`, `.palette-popover`) พร้อม Global Ambient Pastel Orbs (`#wela-ambient-bg`), Directional Rim Glow (`.rim-glow`), Pixel Art SVGs (`< 1 KB`) และโลโก้เรืองแสงชุดใหม่:

| บทบาทสี (Semantic Role) | OKLCH Hue (`H`) | Light Mode Token (ตัวอย่างค่าหลัก / Tint) | Dark Mode Token (ตัวอย่างค่าหลัก / Tint) | การใช้งาน |
|---|---|---|---|---|
| **Brand / Primary (Celadon Mint-Teal)** | `175°` | `--brand: oklch(0.54 0.11 175)`<br>`--brand-soft: oklch(0.94 0.035 175)` | `--brand: oklch(0.74 0.10 175)`<br>`--brand-soft: oklch(0.28 0.045 175)` | ปุ่มหลัก (Primary CTA), Active Tab, ลิงก์, Brand Accent |
| **Leave (Warm Coral-Peach)** | `38°` | `--leave: oklch(0.60 0.13 38)`<br>`--leave-soft: oklch(0.94 0.045 38)` | `--leave: oklch(0.77 0.11 38)`<br>`--leave-soft: oklch(0.29 0.05 38)` | แถบรายการ "ลา" (คิวหลัก) โซนบนของปฏิทิน |
| **Shift (Cerulean Sky)** | `235°` | `--shift: oklch(0.55 0.12 235)`<br>`--shift-soft: oklch(0.94 0.035 235)` | `--shift: oklch(0.75 0.10 235)`<br>`--shift-soft: oklch(0.28 0.05 235)` | แถบรายการ "เวร" โซนล่างของปฏิทิน |
| **Official Duty (Soft Indigo-Slate)** | `265°` | `--duty: oklch(0.53 0.09 265)`<br>`--duty-soft: oklch(0.93 0.03 265)` | `--duty: oklch(0.74 0.08 265)`<br>`--duty-soft: oklch(0.28 0.04 265)` | แถบรายการ "ไปราชการ / ประชุม / อบรม" |
| **Standby Queue (Warm Marigold)** | `78°` | `--standby: oklch(0.62 0.13 78)`<br>`--standby-soft: oklch(0.95 0.05 78)` | `--standby: oklch(0.80 0.12 78)`<br>`--standby-soft: oklch(0.30 0.05 78)` | ป้าย "คิวสำรอง" (Standby) และแถบเตือนโควต้า |
| **Public Holiday / Danger (Soft Rose)** | `25°` | `--holiday: oklch(0.56 0.15 25)`<br>`--holiday-soft: oklch(0.95 0.035 25)` | `--holiday: oklch(0.74 0.13 25)`<br>`--holiday-soft: oklch(0.29 0.05 25)` | วันหยุดราชการ, การยกเลิก/ลบ, ข้อผิดพลาด |
| **3-Tier Neutral Surfaces** | `175°` (tinted) | `--bg-canvas: oklch(0.985 0.006 175)`<br>`--bg-subtle: oklch(0.960 0.010 175)`<br>`--bg-elevated: oklch(1.000 0.000 0)` | `--bg-canvas: oklch(0.180 0.012 175)`<br>`--bg-subtle: oklch(0.220 0.014 175)`<br>`--bg-elevated: oklch(0.260 0.016 175)` | ไล่ชั้นความลึก 3 ระดับ (`+0.04 L` ใน Dark Mode) |
| **Text Hierarchy** | `180°` | `--text-primary: oklch(0.24 0.018 180)`<br>`--text-muted: oklch(0.49 0.016 180)` | `--text-primary: oklch(0.94 0.008 180)`<br>`--text-muted: oklch(0.75 0.012 180)` | ข้อความหลักและข้อความรอง (>= 4.5:1) |

### 2.3 ตัวอักษรภาษาไทย (Thai 4-Tier Vowel Safety) & Multi-Font Pairing
- **Font Pairing (4 ตระกูล):**
  - **Headings / Display / Wordmark (`--font-display`):** `'Mitr', 'IBM Plex Sans Thai', system-ui, sans-serif` (บุคลิกนุ่มนวลอ่านง่าย ชัดเจน โปร่งตา)
  - **Body / UI Controls / Tables (`--font-sans`):** `'IBM Plex Sans Thai', system-ui, -apple-system, sans-serif` (อ่านง่ายทั้งตัวอักษรไทยและตัวเลข)
  - **Monospace / Codes (`--font-mono`):** `'JetBrains Mono', ui-monospace, monospace`
  - **Pixel Badge (`--font-pixel`):** `'Silkscreen', 'JetBrains Mono', monospace` *(ใช้เฉพาะป้าย ASCII/ตัวเลข เช่น `v1.1.0` เท่านั้น ห้ามใช้กับภาษาไทย)*
- **กฎความปลอดภัยสระ-วรรณยุกต์ 4 ชั้น:**
  - `line-height`: Body `1.65` (`1.6–1.7`), Headings `1.40` (`1.35–1.45`), Buttons/Table cells `1.50` (`1.45–1.55`) — ห้ามใช้ `leading-none` หรือ `leading-tight`
  - **ห้ามใส่ positive `letter-spacing`** กับข้อความภาษาไทย
  - กรณีตัดบรรทัด (`-webkit-line-clamp`): ต้องชดเชยแนวตั้ง `padding-block: 0.14em; margin-block: -0.14em;` ไม่ให้ไม้โท/สระอุ-อู ถูกตัดขอบ
  - ตัวเลข วันที่ เวลา ช่วงกะ และตารางสถิติทั้งหมดต้องใช้ `font-variant-numeric: tabular-nums lining-nums`

### 2.4 UX/UI Archetype & Anti-AI Slop Guardrails
- **Scoped Hybrid Archetype:**
  - Shell หลัก, ปฏิทิน, ฟอร์มลงเวร–ลา, มุมมองมือถือ, หน้า About: `data-archetype="utility-pwa"` (เน้นใช้งานเร็วทุกวัน, Collapsible Mini-Rail Sidebar `4.65rem`, Touch Target `>= 44px` ภายใต้ `@media (pointer: coarse)`, ปุ่มบันทึกหลักอยู่ในโซนนิ้วโป้ง)
  - หน้า Dashboard สถิติ, ตารางสรุป, หน้า Admin จัดการผู้ใช้/Log: `data-archetype="dashboard"` (เน้นสแกนข้อมูลเร็ว, `table-layout: fixed`, `border-collapse: separate; border-spacing: 0;` สำหรับ Sticky header)
- **Selective Glassmorphism:** ใช้ `backdrop-filter: blur(12px)` กับพื้นหลังโปร่ง `0.76–0.84` (พร้อม `@supports not (backdrop-filter: blur(1px))` fallback ทึบ) **เฉพาะ** Sidebar, Floating Top Header, Mobile Bottom Nav Dock, `<dialog>` Modals, Glass Tooltips (`[data-tooltip]`), Palette Popover และ Login/Setup Card ห้ามใช้กับ Card ในรายการที่เลื่อน
- **No Card-Soup:** จำกัดความลึกไม่เกิน 1 ระดับ Card; ใช้ Whitespace -> Typography -> `1px` Hairline Divider -> Soft Tint ก่อนยกเป็น Card
- **Zero-Emoji UI Chrome:** ห้ามใช้อีโมจิใน Navbar, ปุ่ม, Header หรือป้ายสถานะ ให้ใช้ **Inline Duotone SVG Sprite** (`js/icons.js`, 80 ไอคอน) และ Pixel Art SVGs (`< 1 KB`, `shape-rendering="crispEdges"`) ทั้งระบบ
- **5 UI States ครบทุกหน้าจอ & SweetAlert-Style Glass Modals:**
  1. **Ideal:** ลำดับสายตาชัดเจน, ตัวเลข `tabular-nums`, Light/Dark mode + 3 Palettes สมดุล
  2. **Skeleton Loading:** GPU-shimmer skeleton สัดส่วนตรงตาม `line-height` ภาษาไทย (หน่วง `80ms` กันกระพริบ) พร้อมแถบโหลดด้านบน `#wela-top-progress` (`topProgress`) และสถานะโหลดทันทีเมื่อสลับเดือน/กลุ่มงาน
  3. **Contextual Empty:** แยกชัดเจนระหว่าง *First-Time Empty* (พร้อม `PIXEL_CALENDAR_EMPTY_SVG`) กับ *Filtered Empty* (ปุ่มล้างตัวกรอง)
  4. **Recoverable Error:** แสดงสาเหตุภาษาไทยที่เข้าใจง่าย พร้อมปุ่ม **"ลองใหม่"** โดยยังคงค่าที่ผู้ใช้กรอกค้างไว้ในฟอร์ม
  5. **Confirmation / Loading / Undo (`<dialog>`):** ใช้ native `<dialog>` ยืนยัน (`#wela-confirm-dialog`), SweetAlert-style Glass Loading/Result (`#wela-alert-dialog`, `.wela-swal` พร้อม `withLoadingModal` / `showResultAlert`) และ 5-second Undo Toast — **ห้ามใช้ `window.alert()` หรือ `window.confirm()`** (แก้ไข base `dialog.wela-modal` ให้คง `flex-direction: column` ตลอดแอนิเมชันปิด)
- **Latency-Masking Branded Intro (W-Clock Choreography + Canvas 2D Burst):**
  - แสดง `WELA_LOGO_ANIMATED_SVG` (วาดเส้นตัว W -> หมุนหน้าปัด -> เข็มบัว 360°) + Wordmark `Wela · เวลา` ด้วย Blur-to-Focus & `clip-path` Curtain Reveal พร้อมเอฟเฟกต์ Canvas 2D Celebration Burst (`triggerContextBurst`, `dpr <= 2`)
  - จำกัดเวลาไม่เกิน `2.6 วินาที` (`minMs = 1550`, `maxMs = 2600`) ทำงานขนานกับการโหลด Bootstrap/SWR (`Promise.race` + timeout cap กันค้างเมื่อเน็ตช้า)
  - เล่นเพียง **1 ครั้งต่อ Session** (`wela_intro_seen_v1_1`), กดแตะจอ / `Esc` / `Space` ข้ามได้ทันที, ข้ามใน `0ms` เมื่อตั้งค่า `prefers-reduced-motion: reduce`, และกดเล่นซ้ำได้จากหน้า About หรือดับเบิลคลิกโลโก้ (`replayIntroAnimation`)
- **PWA & Motion Hygiene:** ใช้ `100dvh`, `viewport-fit=cover`, `env(safe-area-inset-*)`, `min-width: 0` บน flex/grid children; ห้ามใช้ `transition-all` และรองรับ `@media (prefers-reduced-motion: reduce)`

---

## 3. สถาปัตยกรรมระบบ โครงสร้างไฟล์ และการ Clone ไปองค์กรอื่น (Architecture & Multi-Org)

### 3.1 Stack และผังการสื่อสาร
```text
[Browser / iOS & Android PWA on GitHub Pages]
   │  Static ES Modules (index.html, css/*, js/*, sw.js)
   │  Local SWR Cache (localStorage) + GAS URL (Magic Link / localStorage / optional js/org-config.js)
   ▼  HTTPS POST (Content-Type: text/plain;charset=utf-8, redirect: 'follow')
[Google Apps Script: gas/00_Config.gs .. gas/09_Main.gs (10-File Modular Web App)]
   ├── Stateless HMAC-SHA256 Auth + Token Version + Email OTP (MailApp)
   ├── LockService.getScriptLock() (tryLock 15000ms) on all writes
   ├── Chunked CacheService (<= 90KB chunks)
   ├── PropertiesService (SHEET_ID, Secrets, Telegram Config, Sync State)
   └── Daily Time-Driven Trigger (Sync Google Thai Holidays Calendar)
   ▼  SpreadsheetApp.openById(SHEET_ID) — Batch getValues / setValues
[Private Google Sheets Database (10 Tabs)]
```

### 3.2 การเชื่อมต่อองค์กรแบบ Zero-Secret (Magic Link / QR Code + Optional `js/org-config.js`)
- **ไม่มี GAS URL หรือข้อมูลองค์กรใดๆ ใน Public Repository:** ไฟล์ `js/org-config.js` ใน Repo ต้นฉบับจะคงค่าว่าง (`GAS_API_URL: ""`, `ORG_NAME: ""`) พร้อมเทมเพลตอ้างอิง `js/org-config.example.js` เพื่อความสะอาด 100% เมื่อนำไป Fork/Clone ใช้งานข้ามโรงพยาบาล
- **ลำดับการอ่านค่า GAS URL (`js/config.js`):**
  1. **Magic Link (`?api=<encoded_gas_exec_url>`):** เมื่อเปิดลิงก์ ระบบจะบันทึกลง `localStorage.setItem('wela_api_url', decodedUrl)` แล้วลบ `?api=...` ออกจากแถบ URL ทันทีด้วย `history.replaceState({}, '', location.pathname)`
  2. **`localStorage.getItem('wela_api_url')`:** ค่าที่เคยเชื่อมต่อไว้บนอุปกรณ์ (จากการวาง URL, สแกน QR หรือ Magic Link)
  3. **Optional `ORG_CONFIG.GAS_API_URL` (`js/org-config.js`):** สำหรับองค์กรที่ Fork ไปใช้ใน Repo ของตนเองแล้วต้องการกำหนด URL ตายตัว (ต้องไม่ Commit กลับเข้า Public Template)
  4. **L0 Demo Mode (`localStorage: wela_demo_mode`):** เปิดทดลองใช้งานครบทั้ง 32 Actions ผ่าน `js/mockApi.js` โดยไม่ต้องเชื่อมต่อ GAS
- **เครื่องมือสร้างคำเชิญในหน้า Admin:**
  - Admin มีเมนู **"สร้าง Magic Link & QR Code องค์กร"** ที่แสดงทั้ง URL พร้อมปุ่มคัดลอก, ปุ่มสร้าง QR Code มาตรฐาน **ISO/IEC 18004 (Version 1–20, Byte Mode, EC Level L, 8-Mask Scoring)** พร้อมปุ่มดาวน์โหลดภาพ **`.png` (640×640px)**, **`.svg`** และปุ่มพิมพ์สำหรับแปะในห้องแล็บหรือส่งเข้ากลุ่ม LINE
  - **หมายเหตุสำคัญสำหรับ iOS Safari PWA:** บน iOS เมื่อเพิ่มเว็บลงหน้าจอโฮม (Add to Home Screen) พื้นที่ `localStorage` ของ Standalone PWA จะแยกจาก Safari ปกติ — แอพต้องแสดงคำแนะนำขั้นตอนชัดเจนให้ผู้ใช้เปิดลิงก์ผ่าน Safari แล้วติดตั้ง จากนั้นวาง URL/สแกน QR 1 ครั้งในหน้าเชื่อมต่อของตัวแอพ PWA ที่ติดตั้งแล้ว (หรือตั้งค่าใน `js/org-config.js` เฉพาะ Repo ขององค์กรเอง)

### 3.3 First-Time Organization Bootstrap (สร้าง Admin คนแรกโดยไม่ Hardcode อีเมล)
1. ผู้ดูแลระบบขององค์กรใหม่สร้าง **Google Sheet เปล่า** -> เปิด `Extensions > Apps Script` -> คัดลอกวางไฟล์ GAS ทั้ง 10 ไฟล์ (`gas/00_Config.gs` – `gas/09_Main.gs`, ไม่ใช้ `clasp`) -> กดรันฟังก์ชัน `setupWelaDatabase()` 1 ครั้ง
2. `setupWelaDatabase()` จะดำเนินการอัตโนมัติ:
   - สร้างแท็บฐานข้อมูลครบทั้ง 10 แท็บพร้อมหัวคอลัมน์และจัดรูปแบบคอลัมน์วันที่เป็นข้อความ (`@`)
   - เติมข้อมูลตั้งต้น (`Categories`: เวร 3 รายการ, ลา 11 รายการตามระเบียบฯ, ไปราชการ 3 รายการ และค่าเริ่มต้นใน `Settings`)
   - สร้าง `TOKEN_SECRET`, `PASSWORD_PEPPER` (random 32-byte hex) และสุ่ม **`BOOTSTRAP_SETUP_CODE`** (เช่น `WELA-XXXX-XXXX`) เก็บใน `PropertiesService` พร้อมพิมพ์รหัสตั้งต้นลง `Logger.log` (Execution Log)
   - ติดตั้ง Time-Driven Trigger รายวัน (`syncThaiHolidaysTrigger`) เวลา `02:00–03:00 น.` และซิงก์วันหยุดไทยรอบแรกทันที
3. Deploy โปรเจกต์ GAS เป็น Web App (`Execute as: Me`, `Who has access: Anyone`) แล้วนำ URL (`/exec`) มาเชื่อมต่อเข้าแอพครั้งแรก
4. เมื่อ `Users` มี 0 แถวและ `isBootstrapped === false` แอพจะเปิดหน้า **"ตั้งค่าองค์กรและบัญชีผู้ดูแลระบบคนแรก"**:
   - กรอก `BOOTSTRAP_SETUP_CODE` (ยืนยันสิทธิ์เจ้าของระบบ)
   - กรอก `org_name` (ชื่อโรงพยาบาล/หน่วยงาน)
   - สร้างกลุ่มงานเริ่มต้น (อย่างน้อย 1 กลุ่มงาน เช่น `กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์` รหัส `CLINPATH`, `กลุ่มงานพยาธิวิทยากายวิภาค` รหัส `ANATPATH`)
   - กรอกข้อมูลบัญชี Admin คนแรก (`username`, `password` ขั้นต่ำ 4 ตัวอักษร, `full_name`, `nickname`, `email`, `position`, `department_id`)
5. เมื่อบันทึกสำเร็จ Server จะตั้ง `org_bootstrapped = true`, ลบ `BOOTSTRAP_SETUP_CODE` ทิ้งถาวร, ออก Session 30 วันให้ Admin ทันที และล็อกหน้า Wizard นี้ตลอดไป (หากต้องการเพิ่ม Admin คนที่ 2 ขึ้นไป Admin สามารถแต่งตั้งสมาชิกคนอื่นในแอพได้ทันที)

### 3.4 Service Worker & Offline Read-Only Mode
- `sw.js` ใช้ค่า `CACHE_NAME = 'wela-v1.1.0'` และ `FONT_CACHE = 'wela-fonts-v2'`:
  - **Bypass (Network-Only):** `script.google.com`, `script.googleusercontent.com`
  - **Network-First (Fallback to Cache):** `.html`, `.css`, `.js`, `manifest.json`, `VERSION.json`
  - **Cache-First:** `assets/icons/*` และไฟล์ฟอนต์ที่แคชไว้ (SWR)
- เมื่ออุปกรณ์ขาดการเชื่อมต่อ (`navigator.onLine === false` หรือ fetch ล้มเหลว):
  - แสดงแถบสถานะ **"โหมดออฟไลน์ (อ่านได้อย่างเดียว)"**
  - ผู้ใช้ยังดูปฏิทิน ข้อมูลรายวัน รายชื่อเพื่อนร่วมงาน และสถิติล่าสุดจาก `localStorage` SWR Cache ได้ปกติ
  - ปุ่มสร้าง/แก้ไข/ยกเลิกรายการและการตั้งค่าจะปิดการใช้งานชั่วคราวพร้อมคำอธิบาย

### 3.5 โครงสร้างโฟลเดอร์โปรเจกต์ (Finalized Versioned Repository Structure)
```text
Wela/
├── v1.0.0/                     # เวอร์ชันเริ่มต้น 1.0.0 (เก็บเป็น Archive ไม่ถูกแก้ไข)
└── v1.1.0/                     # เวอร์ชันปัจจุบัน 1.1.0 (Luminous Pastel Prism & Per-Dept Categories)
    ├── index.html              # App shell, 4 Google Fonts, anti-FOUC theme/palette/sidebar script, top progress, ambient orbs, <dialog> root
    ├── manifest.json           # PWA manifest (name, version 1.1.0, icons 192/512/maskable, display: standalone)
    ├── sw.js                   # Service Worker (CACHE_NAME = 'wela-v1.1.0', FONT_CACHE = 'wela-fonts-v2')
    ├── VERSION.json            # SemVer metadata (version: 1.1.0, schemaVersion: 2, minCalendarDate: 2027-01-01, releasedAt: 2026-12-17)
    ├── CHANGELOG.md            # Keep a Changelog + SemVer 2.0.0 release notes
    ├── RELEASE_NOTES.md        # สรุปการอัปเกรด 13 ข้อ, รายชื่อไฟล์ GAS/GitHub Pages ที่เปลี่ยน และขั้นตอนอัปเกรดจาก v1.0.0
    ├── DEPLOY_GUIDE.md         # คู่มือติดตั้งทีละขั้นตอนภาษาไทย (Sheet -> 10 GAS files -> GitHub Pages -> PWA)
    ├── README.md               # ภาพรวมโปรเจกต์ เลขเวอร์ชัน Demo Mode และการนำไปใช้งาน
    ├── SPEC.md                 # เอกสารสเปกหลักฉบับนี้
    ├── assets/
    │   └── icons/
    │       ├── favicon.svg         # Clock-Petal "W" Luminous Pastel Prism SVG
    │       ├── apple-touch-icon.png # 180×180px solid pastel iOS icon
    │       ├── icon-192.png        # 192×192px PWA icon
    │       ├── icon-512.png        # 512×512px PWA icon
    │       └── maskable-icon-512.png # 512×512px Android Adaptive Maskable icon
    ├── css/
    │   ├── tokens.css          # 3 OKLCH Pastel Palettes (prism/sakura/mint), Light/Dark, 4-font & Thai typography tokens
    │   ├── base.css            # Reset, Ambient Orbs, W-clock Intro, Rim Glow, top-progress, Thai safety, A4 Print CSS
    │   ├── components.css      # Buttons (spring/spin fix), pills, badges, tooltips, palette popover, .wela-swal glass modals
    │   └── layout.css          # App shell, collapsible Mini-Rail sidebar, calendar grid, mobile agenda & About layout
    ├── js/
    │   ├── version.js          # SemVer SSOT: APP_VERSION = '1.1.0', SCHEMA_VERSION = 2, LAUNCH_DATE_ISO, DEVELOPER_CREDIT
    │   ├── org-config.example.js # ตัวอย่างเทมเพลตตั้งค่าองค์กร (GAS_API_URL: "", ORG_NAME: "")
    │   ├── org-config.js       # เทมเพลตว่างใน Public Repo (ห้ามฝัง URL/อีเมลในต้นฉบับ)
    │   ├── config.js           # Re-exports version.js + PALETTE_PRESETS + 4-tier GAS URL resolver
    │   ├── api.js              # POST text/plain transport, topProgress hook, Demo router, SWR cache, Offline guard
    │   ├── mockApi.js          # Full L0 Demo Mode (CLINPATH/ANATPATH, per-dept categories showcase, 4-char password)
    │   ├── utils.js            # พ.ศ. 2570+ date, computeServiceDuration, resolveCategoriesForDepartment, ISO 18004 QR V1–20 + PNG, CSV guard
    │   ├── icons.js            # Zero-Emoji 80-key inline Duotone SVG sprite, animated logo & 4 Pixel Art SVGs
    │   ├── ui.js               # Native <dialog>, .wela-swal Loading/Result, 5s Undo Toast, 80ms Skeleton, Intro + Canvas 2D Burst
    │   ├── state.js            # Centralized reactive store (user, org, dept, categories/allCategories, palette, sidebarCollapsed)
    │   ├── app.js              # Router (incl. 'about'), Mini-Rail toggle, Palette picker, 550ms Refresh spin, SW & PWA guide
    │   └── modules/
    │       ├── about.js        # หน้าเกี่ยวกับแอป, Live Service Uptime, คู่มือ 4 ขั้นตอน, ปุ่ม Replay Intro & Developer Credit
    │       ├── auth.js         # Org Connect + Demo Mode, First-Run Setup Wizard, Login (Password/OTP), Register (>= 4 char), Reset
    │       ├── calendar.js     # Desktop Month Grid, Mobile Compact + Agenda, Quick Filters, Dept Categories, LINE Copy, Print
    │       ├── bookingModal.js # Multi-day booking, holiday skip, live preview, Soft Warning, Edit/Cancel + withLoadingModal
    │       ├── notifications.js # In-App Bell Drawer, unread counter, mark read
    │       ├── dashboard.js    # Stats pastel SVG charts & tables, Fiscal/Calendar year switch, CSV/XLSX/Print A4
    │       ├── profile.js      # Profile editor, 160x160 avatar cropper, >= 4 char password change, personal Audit Log
    │       └── admin.js        # Users/RBAC, Departments, Per-Dept Categories (+ Reset/Edit), Quotas, Holidays, Settings + QR PNG
    ├── gas/                    # 10 Modular GAS files (คัดลอกวางใน Apps Script Web Editor ไม่ใช้ clasp)
    │   ├── 00_Config.gs        # APP_VERSION = '1.1.0', SCHEMA_VERSION = 2, CACHE_KEY_VERSION = 'v2', Categories 15 cols
    │   ├── 01_Setup.gs         # setupWelaDatabase() auto-create 10 tabs, secrets, BOOTSTRAP_SETUP_CODE, trigger
    │   ├── 02_Utils_Cache.gs   # LockService, Chunked Cache (v2), ensureSheetHeadersSynced_, resolveCategoriesForDepartment_
    │   ├── 03_Auth_Security.gs # Salted HMAC-SHA256 (>= 4 char password), 30-day Token, Email OTP, RBAC & Dept isolation
    │   ├── 04_QueueEngine.gs   # 1-row-per-day Bookings engine, FIFO queue, BaseCategoryID scope/conflict support
    │   ├── 05_Holidays_Triggers.gs # Daily Google Thai Holidays sync, public_holiday vs observance, admin override guard
    │   ├── 06_Notifications.gs # In-App Notifications, Thai HTML Email (MailApp), optional Telegram Bot
    │   ├── 07_Handlers_Core.gs # Core RPC handlers (dept-resolved categories in auth.me/calendar/bookings/dashboard)
    │   ├── 08_Handlers_Admin.gs # Admin/Head RPC handlers (dept-scoped Quota Gate, per-dept Categories override/reset)
    │   └── 09_Main.gs          # doPost(e) / doGet(e) router dispatching all 32 RPC actions
    └── tests/                  # Automated Node.js verification & unit test suites
        ├── verifySyntaxAndContract.js # Syntax, GAS global collision, 32-action contract, hygiene, SemVer/Schema v2, sw.js check
        ├── queueEngine.test.js # Queue FIFO, auto-promote, half-day, holidays, grandfather, conflicts tests
        ├── rbac.test.js        # CLINPATH/ANATPATH isolation, 4-char password, per-dept categories & Quota Gate tests
        └── utils.test.js       # พ.ศ. 2570 floor, service duration, per-dept scope, ISO 18004 QR decoder + RS syndrome tests
```

---

## 4. บัญชีผู้ใช้ การยืนยันตัวตน รูปโปรไฟล์ และสิทธิ์ (Auth, Avatar & RBAC)

### 4.1 การลงทะเบียนและการอนุมัติบัญชี
- **ช่องทางสมัครสมาชิกด้วยตนเอง:** ผู้ใช้กรอก:
  1. `username` (ตัวอักษรอังกฤษ/ตัวเลข/`._-`, ไม่ซ้ำในระบบ, case-insensitive)
  2. `password` (ขั้นต่ำ **4** ตัวอักษร, สูงสุด 128 ตัวอักษร)
  3. `full_name` (ชื่อ-สกุล)
  4. `nickname` (ชื่อเล่น — ใช้แสดงบนปฏิทินและตารางสรุป)
  5. `email` (ต้องกดรับรหัส OTP 6 หลักทางอีเมลผ่าน GAS `MailApp` เพื่อยืนยันความเป็นเจ้าของอีเมลก่อนส่งใบสมัคร)
  6. `department_id` (เลือกกลุ่มงานที่สังกัด)
  7. `position` (ตำแหน่ง เช่น นักเทคนิคการแพทย์ปฏิบัติการ, เจ้าพนักงานวิทยาศาสตร์การแพทย์)
  8. `avatar_data` (ไม่บังคับตอนสมัคร อัปโหลดหรือเปลี่ยนภายหลังได้)
- **สถานะบัญชี (`status`):**
  - สมัครใหม่ = `pending` (ล็อกอินเข้าแอพไม่ได้ และระบบแสดงข้อความแจ้งรอ Admin อนุมัติ)
  - `active`: ใช้งานได้ตามบทบาท
  - `suspended`: ถูกระงับการใช้งาน (ตัด Session ทันทีผ่าน `token_version` และไม่อนุญาตให้ล็อกอิน)
  - Admin สามารถเปลี่ยนสถานะระหว่าง `pending` / `active` / `suspended` ได้ตลอดเวลา พร้อมแจ้งเตือนผู้ใช้งานทางอีเมล

### 4.2 รูปโปรไฟล์ (Profile Avatar)
- อัปโหลดได้ **1 รูปต่อคน** หากอัปโหลดใหม่จะ **แทนที่รูปเดิมทันที**
- ประมวลผลฝั่ง Client ก่อนอัปโหลด: ครอปเป็นสี่เหลี่ยมจัตุรัส (Center Crop) และย่อขนาดเป็น **`160 × 160 px`** บีบอัดเป็น WebP (หรือ JPEG fallback) ให้มีขนาดเป้าหมาย **`<= 15 KB`**
- บันทึกเป็น Base64 Data URL (`data:image/webp;base64,...`) แยกจัดเก็บ 1 แถวต่อผู้ใช้ในแท็บ **`Avatars`** (พร้อมฟิลด์ `HasAvatar` และ `AvatarVersion` บนแท็บ `Users` เพื่อลดขนาด payload ของตารางหลักและรองรับการโหลดแบบ Version-Diffing ผ่าน `avatars.getBatch` โดยเสถียรบน iOS Safari PWA ไม่ติดสิทธิ์ Google Drive และไม่ทิ้งไฟล์ขยะ)
- กรณีผู้ใช้ยังไม่อัปโหลดรูป ระบบจะสร้าง **Pastel Initials Avatar** จากชื่อเล่นอัตโนมัติ

### 4.3 การเข้าสู่ระบบ Session และรหัสผ่าน
- **วิธีเข้าสู่ระบบ (2 วิธี):**
  1. `username` + `password`
  2. `email` + **Email OTP 6 หลัก** (อายุ 10 นาที, ใช้ครั้งเดียว, Cooldown ขอซ้ำ 60 วินาที, จำกัด 5 ครั้ง/ชั่วโมง/อีเมล เพื่อถนอมโควต้าส่งเมลของ GAS)
- **อายุ Session:** **30 วัน** (HMAC-SHA256 Token เก็บใน `localStorage` พร้อมแนบ `token` ในทุก POST request และตรวจสอบ `token_version` กับ `status === 'active'` ฝั่ง Server)
- **การรีเซ็ตรหัสผ่าน:**
  - **ลืมรหัสผ่าน:** ขอ Email OTP เพื่อตั้งรหัสผ่านใหม่ (เมื่อสำเร็จระบบเพิ่ม `token_version` +1 เพื่อบังคับออกจากระบบทุกเครื่องเก่า)
  - **Admin รีเซ็ตให้:** Admin กดตั้งรหัสผ่านชั่วคราวหรือส่งลิงก์/รหัสให้ผู้ใช้ในหน้าจัดการผู้ใช้ (+ เพิ่ม `token_version`)

### 4.4 ตารางสิทธิ์บทบาท (RBAC Matrix) และ Department Isolation
มี 3 บทบาทหลัก: **`admin`** (ผู้ดูแลระบบ), **`head`** (หัวหน้ากลุ่มงาน — แต่งตั้งโดย Admin จากสมาชิกในกลุ่มงานนั้น), **`staff`** (เจ้าหน้าที่ทั่วไป) และสามารถมี `admin` ได้มากกว่า 1 บัญชีในองค์กร

| ความสามารถ / การกระทำ | `admin` | `head` (หัวหน้ากลุ่มงาน) | `staff` (เจ้าหน้าที่ทั่วไป) | หมายเหตุ & การบังคับฝั่ง Server |
|---|---|---|---|---|
| **ดูปฏิทินและรายละเอียดของสมาชิก** | ทุกกลุ่มงาน (สลับเลือกกลุ่มงานได้) | เฉพาะกลุ่มงานตนเองเท่านั้น | เฉพาะกลุ่มงานตนเองเท่านั้น | Server ตรวจ `department_id` จาก Token เสมอ (ห้ามแก้ payload เพื่อแอบดูกลุ่มงานอื่น) |
| **ลง / แก้ไข / ยกเลิก เวร-ลา-ไปราชการ ของตนเอง** | ไม่จำกัดย้อนหลัง | ไม่จำกัดย้อนหลัง | ย้อนหลังได้ไม่เกิน **30 วัน** | เกิน 30 วันสำหรับ Staff ให้แจ้ง Head หรือ Admin ดำเนินการให้ |
| **ลง / แก้ไข / ยกเลิก รายการแทนสมาชิกอื่น** | ทำได้ทุกกลุ่มงาน | ทำได้เฉพาะสมาชิกในกลุ่มงานตนเอง | ทำไม่ได้ | บันทึก `actor_user_id` และ `target_user_id` ใน Audit Log ทุกครั้ง |
| **กำหนด/ปรับโควต้า และโควต้าวันพิเศษ** | ทุกกลุ่มงาน | เฉพาะกลุ่มงานตนเอง | ทำไม่ได้ | บังคับตั้งค่าให้ครบก่อนเปิดใช้งานกลุ่มงาน |
| **ดู Dashboard สถิติและ Export รายงาน** | ทุกคน ทุกกลุ่มงาน | ทุกคนในกลุ่มงานตนเอง | เฉพาะสถิติของตนเองเท่านั้น | Server filter ข้อมูลสถิติตาม Role ก่อนส่งกลับ |
| **ดู Audit Log** | **ของทุกคน ทุกกลุ่มงาน** | **เฉพาะของตนเองเท่านั้น** | **เฉพาะของตนเองเท่านั้น** | กฎเข้มงวด: Head ดู Log ของลูกทีมไม่ได้ (เห็นเฉพาะ Admin) |
| **อนุมัติ / ระงับบัญชี / ตั้งหัวหน้ากลุ่มงาน / ตั้ง Admin ร่วม** | ทำได้ | ทำไม่ได้ | ทำไม่ได้ | รวมถึงตั้งค่า `counts_in_headcount` ของแต่ละคน |
| **จัดการกลุ่มงาน, ประเภทเวร-ลา-ไปราชการ, วันหยุดพิเศษ, Magic Link/QR, ตั้งค่าแจ้งเตือน** | ทำได้ | ทำไม่ได้ | ทำไม่ได้ | สิทธิ์เฉพาะ Admin |

> **หมายเหตุสวิตช์กำลังคน (`counts_in_headcount`):** บัญชีผู้ใช้แต่ละคนจะมีค่า `counts_in_headcount` (`true`/`false`, ค่าเริ่มต้น `true`) ซึ่ง Admin กำหนดได้ เพื่อรองรับกรณี Admin ที่เป็นสายบริหาร/ไม่ได้ปฏิบัติงานประจำในตารางกำลังคนกลุ่มงานนั้น

---

## 5. กฎธุรกิจหลัก: ประเภทการบันทึก โควต้า คิวสำรอง ช่วงวันที่ และวันหยุด (Core Domain Rules)

### 5.1 หมวดหมู่และรายการตั้งต้น (Admin จัดการเพิ่ม/แก้ไข/เปิด-ปิด ได้จากในแอพ)

#### ก. กลุ่ม "เวร" (`category = 'shift'`)
| รหัสตั้งต้น | ชื่อรายการ | ช่วงเวลา | เงื่อนไขวัน (`day_rule`) | สีบนปฏิทิน |
|---|---|---|---|---|
| `shift_morning_blood` | เจาะเลือดเช้า | `07:00–08:00` | `workday` (วันทำการปกติ) | Cerulean Sky Tint |
| `shift_afternoon` | เวรบ่าย | `16:00–24:00` | `workday` (วันทำการปกติ) | Cerulean Sky Soft |
| `shift_holiday_full` | เวรเช้า-บ่าย วันหยุดราชการและนักขัตฤกษ์ | `08:00–24:00` | `holiday` (เสาร์–อาทิตย์ & วันหยุดราชการ) | Deep Cerulean Accent |

*(Admin สามารถเพิ่มเวรใหม่ กำหนดช่วงเวลา และเลือก `day_rule` เป็น `workday`, `holiday`, หรือ `all` รวมถึงตั้งค่าเฉพาะรายกลุ่มงานผ่านคอลัมน์ `DepartmentID` และ `BaseCategoryID` โดยไม่กระทบกลุ่มงานอื่น)*

#### ง. การปรับแต่งหมวดหมู่แยกรายกลุ่มงาน (Per-Department Categories & Overrides — Schema v2)
- **ค่าเริ่มต้นกลาง (`DepartmentID === ""`):** ใช้ร่วมกันทุกกลุ่มงานที่ยังไม่ได้ปรับแต่งแยกเฉพาะ
- **การปรับแต่งเฉพาะกลุ่มงาน (Non-Mutating Override):** เมื่อ Admin แก้ไขหรือปิด/เปิดรายการมาตรฐานขณะที่เลือกกลุ่มงานเป้าหมาย ระบบจะ **ไม่แก้แถวกลาง** แต่สร้าง/อัปเดตแถว Override ด้วยรหัส `<BaseCategoryID>__<DepartmentID>` (`DepartmentID = deptId`, `BaseCategoryID = globalCategoryId`) และอ้างอิงโควต้าด้วย `effectiveCategoryScopeKey` (`BaseCategoryID || CategoryID`)
- **รายการเฉพาะกลุ่มงาน (Department Custom):** เพิ่มรายการใหม่ที่มี `DepartmentID = deptId` และ `BaseCategoryID = ""` ซึ่งจะปรากฏและลงรายการได้เฉพาะสมาชิกของกลุ่มงานนั้นเท่านั้น
- **คืนค่าเริ่มต้น (`resetToDefault: true`):** ลบแถว Override ของกลุ่มงานนั้นเพื่อกลับไปใช้ค่าเริ่มต้นกลางทันที

#### ข. กลุ่ม "ลา" (`category = 'leave'`) — ตามระเบียบสำนักนายกรัฐมนตรีว่าด้วยการลาของข้าราชการ
| รหัสตั้งต้น | ชื่อประเภทการลา | นับรวมวันหยุด (`counts_holidays`) | ลาครึ่งวัน (`allow_half_day`) | กินโควต้าลารายวัน (`consumes_quota`) |
|---|---|---|---|---|
| `leave_sick` | ลาป่วย | `false` | `true` (เต็ม/เช้า/บ่าย) | `true` |
| `leave_personal` | ลากิจส่วนตัว | `false` | `true` (เต็ม/เช้า/บ่าย) | `true` |
| `leave_annual` | ลาพักผ่อน | `false` | `true` (เต็ม/เช้า/บ่าย) | `true` |
| `leave_paternity` | ลาไปช่วยเหลือภริยาที่คลอดบุตร | `false` | `false` | `true` |
| `leave_maternity` | ลาคลอดบุตร | `true` | `false` | `false` (ค่าเริ่มต้น*) |
| `leave_ordain_hajj` | ลาอุปสมบท หรือลาไปประกอบพิธีฮัจย์ | `true` | `false` | `false` (ค่าเริ่มต้น*) |
| `leave_military` | ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล | `true` | `false` | `false` (ค่าเริ่มต้น*) |
| `leave_study` | ลาไปศึกษา ฝึกอบรม ปฏิบัติการวิจัย หรือดูงาน | `true` | `false` | `false` (ค่าเริ่มต้น*) |
| `leave_intl_org` | ลาไปปฏิบัติงานในองค์การระหว่างประเทศ | `true` | `false` | `false` (ค่าเริ่มต้น*) |
| `leave_spouse` | ลาติดตามคู่สมรส | `true` | `false` | `false` (ค่าเริ่มต้น*) |
| `leave_rehab` | ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ | `true` | `false` | `false` (ค่าเริ่มต้น*) |

> **หมายเหตุ (`*`):** Admin สามารถเปิด-ปิดค่า `consumes_quota`, `counts_holidays`, `allow_half_day`, และ `is_active` ของทุกประเภทได้เองในหน้าตั้งค่า แม้ประเภทที่ตั้ง `consumes_quota = false` (เช่น ลาคลอด/ลาอุปสมบท) จะไม่ไปแย่งโควต้าลารายวันของทีม แต่ **ยังคงหักลบจากจำนวนคนปฏิบัติงานคงเหลือ** และนับรวมในสถิติการลาตามระเบียบ

#### ค. กลุ่ม "ไปราชการ / ประชุม / อบรม" (`category = 'duty'`)
| รหัสตั้งต้น | ชื่อรายการ | นับรวมวันหยุด | ครึ่งวัน (`allow_half_day`) | กินโควต้าลา |
|---|---|---|---|---|
| `duty_official` | ไปราชการ | `false` | `true` | `false` |
| `duty_meeting` | ประชุม / สัมมนา | `false` | `true` | `false` |
| `duty_training` | อบรม / ดูงาน | `false` | `true` | `false` |

- **กฎสำคัญ:** กลุ่ม `duty` **ไม่นับรวมเป็นวันลา** ในสถิติการลา และ **ไม่กินโควต้าลารายวัน** แต่ต้องแสดงบนปฏิทินรวมโซนเดียวกับกลุ่มลา (แยกสี Soft Indigo-Slate) และ **หักลบจากจำนวนคนปฏิบัติงานคงเหลือ** ของวันนั้น

### 5.2 เงื่อนไขบังคับตั้งค่าโควต้าก่อนใช้งาน (Quota Setup Gate)
- กลุ่มงานที่สร้างใหม่จะมีสถานะ `quota_configured = false` จนกว่า Admin หรือ Head ของกลุ่มงานนั้นจะเข้าไปบันทึก **"โควต้าการลาต่อวัน"** และ **"โควต้าเวรรายประเภทที่เปิดใช้งานในกลุ่มงานนั้น"** ให้ครบ (เวรที่ถูกปิดเฉพาะกลุ่มงานจะไม่ถูกนำมาบังคับใน Quota Gate ของกลุ่มงานนั้น)
- ระหว่างที่ `quota_configured === false`:
  - แสดงแบนเนอร์แจ้งเตือนชัดเจนบนหน้าปฏิทินของกลุ่มงานนั้น (พร้อมปุ่มลัดไปยังหน้าตั้งค่าโควต้าสำหรับ Admin/Head)
  - **ล็อกปุ่มบันทึกเวร/ลา** ของกลุ่มงานนั้น (ยกเว้นรายการกลุ่ม `duty` หรือจนกว่าจะตั้งค่าโควต้าเรียบร้อย)

### 5.3 กฎโควต้า คิวสำรอง (Standby) และการเลื่อนคิวอัตโนมัติ
1. **โครงสร้างโควต้าของแต่ละกลุ่มงาน:**
   - **โควต้าการลา (`leave_daily_limit`):** นับรวมทุกประเภทที่ `consumes_quota = true` ต่อวันในกลุ่มงานเดียวกัน
   - **กฎครึ่งวันต่อโควต้า:** การลาครึ่งวัน (เช้า `am` หรือ บ่าย `pm`) **นับกินโควต้า 1 คนของวันนั้น** เพื่อกันกำลังคนต่อวันชัดเจน แต่ในการสรุปสถิติจะนับเป็น **`0.5 วัน`**
   - **โควต้าเวร (`shift_limit`):** แยกโควต้าเป็นอิสระตาม `entry_type_id` ของเวรแต่ละประเภท และตรวจให้สอดคล้องกับ `day_rule` (`workday` vs `holiday`)
   - **โควต้าเฉพาะวันพิเศษ (`QuotaOverrides`):** Admin และ Head สามารถกำหนดโควต้าเฉพาะวันที่ระบุ (เช่น ช่วงปีใหม่/สงกรานต์ เพิ่มหรือลดโควต้าลา/เวรเฉพาะวันนั้น) โดยทับค่าปกติของกลุ่มงานเฉพาะวันดังกล่าว
2. **การจัดคิวและการเลื่อนคิวสำรอง (FIFO Auto-Promotion):**
   - จัดลำดับคิวในแต่ละ `(department_id, date, scope_key)` โดย `scope_key` คือ `'leave'` สำหรับกลุ่มลาที่กินโควต้า หรือ `entry_type_id` สำหรับแต่ละประเภทเวร
   - เรียงตาม **`queue_timestamp ASC, entry_id ASC`** ภายใต้ `LockService`
   - รายการลำดับที่ `1 .. effective_limit` ได้สถานะ **`confirmed` (คิวหลัก)** และ `queue_position = 1..N`
   - รายการลำดับที่ `effective_limit + 1` เป็นต้นไป ได้สถานะ **`standby` (คิวสำรอง)** พร้อมแสดงเลขลำดับคิวชัดเจน (เช่น `สำรอง #1`, `สำรอง #2`)
   - เมื่อมีผู้ได้คิวหลัก **ยกเลิก** หรือ **ย้ายไปวันอื่น** หรือ **เปลี่ยนจากประเภทที่กินโควต้าเป็นไม่กินโควต้า**:
     - ระบบจะคำนวณคิวของวันเดิมใหม่ทันที -> เลื่อนผู้ที่เป็น `standby` ลำดับแรกขึ้นมาเป็น `confirmed` อัตโนมัติ
     - บันทึก `AuditLogs` (`action_type = 'auto_promote'`), สร้างแจ้งเตือน In-App (`Notifications`) และส่งอีเมล HTML แจ้งเจ้าของรายการทันที
3. **กฎการแก้ไขรายการที่มีผลต่อคิว:**
   - **เปลี่ยนเฉพาะประเภทการลา แต่วันเดิม** (เช่น เปลี่ยนจาก `ลากิจ` -> `ลาพักผ่อน` ในวันที่ `2027-03-15`): **คงค่า `queue_timestamp` และลำดับคิวเดิมไว้** (หากเปลี่ยนระหว่างประเภท `consumes_quota = true` กับ `false` ให้คำนวณคิวของวันนั้นใหม่ทันที)
   - **เปลี่ยนวัน หรือเพิ่ม/ลดช่วงวัน:** วันที่ถูกตัดออกจะปล่อยคิวและเลื่อนคิวสำรองขึ้นอัตโนมัติ ส่วนวันที่เพิ่มเข้ามาใหม่จะได้ `queue_timestamp = now()` และเข้าคิวต่อท้ายตามเวลาที่บันทึกใหม่
   - **เมื่อ Admin/Head ปรับโควต้าภายหลัง:**
     - **เพิ่มโควต้า:** เลื่อน `standby` ลำดับต้นๆ ขึ้นเป็น `confirmed` อัตโนมัติทันที (+ แจ้งเตือน & Audit Log)
     - **ลดโควต้า:** **ไม่ลดขั้น** ผู้ที่ได้สถานะ `confirmed` ไปก่อนหน้า (Grandfathered) แต่การจองใหม่หลังโควต้าลดลงจะได้สถานะ `standby` จนกว่าจำนวน `confirmed` จะต่ำกว่าโควต้าใหม่

### 5.4 การลงช่วงหลายวัน การข้ามวันหยุด และการตรวจชน
- **ช่วงวันที่ (Date Range):** ผู้ใช้เลือก `start_date` ถึง `end_date` และเลือก `period` (`full` เต็มวัน, `am` ครึ่งวันเช้า, `pm` ครึ่งวันบ่าย — เฉพาะประเภทที่ `allow_half_day = true`; ช่วงหลายวันบังคับเป็น `full` หรืออนุญาตเฉพาะวันเดียวสำหรับ `am`/`pm`)
- **ข้ามวันหยุดอัตโนมัติ:** สำหรับรายการที่ `counts_holidays = false` ระบบจะข้ามวันเสาร์–อาทิตย์และวันหยุดราชการ (`is_non_working_day = true`) ในช่วงวันที่เลือกให้อัตโนมัติ (วันเทศกาลสากลอย่างคริสต์มาสยังคงเป็นวันทำงานจึงไม่ถูกข้าม)
- **พรีวิวก่อนบันทึก (Pre-Save Preview):** ก่อนกดยืนยัน ระบบแสดงรายการแตกเป็นรายวันให้ตรวจสอบก่อนว่า:
  - วันใดถูกเลือกเข้าตาราง / วันใดถูกข้ามเพราะเป็นวันหยุด
  - แต่ละวันจะได้เป็น **คิวหลัก (ลำดับที่เท่าไร)** หรือ **คิวสำรอง (ลำดับที่เท่าไร)**
  - มี **Soft Warning** ชนกับเวรหรือการลาในวันนั้นหรือไม่
- **กฎการชนกันของรายการในวันเดียวกัน (Same-Day Rules):**
  - ลงเวร **คนละประเภท** ในวันเดียวกันได้ (เช่น เจาะเลือดเช้า + เวรบ่าย) แต่ **ห้ามลงเวรประเภทเดิมซ้ำ** ในวันเดียวกัน
  - ห้ามลง `leave`/`duty` ทับช่วงเวลาเดียวกันของตนเองในวันเดียวกัน (เช่น `full` ชน `full`/`am`/`pm`, หรือ `am` ชน `am` แต่ลง `am` + `pm` คนละช่วงในวันเดียวได้)
  - ลง `leave` หรือ `duty` ชนกับวันที่มี `shift` (หรือลง `shift` ชนวันที่มี `leave`/`duty`) -> ขึ้น **Soft Warning** แจ้งเตือนชัดเจนให้ตรวจสอบก่อน แต่ผู้ใช้สามารถกด **"ยืนยันบันทึก"** ต่อได้ (รองรับกรณีลาครึ่งวันเช้าแล้วมาขึ้นเวรบ่าย)

### 5.5 สูตรคำนวณ "จำนวนคนปฏิบัติงานคงเหลือ" รายวัน
สำหรับแต่ละวัน `D` ในกลุ่มงาน `Dept`:
$$\text{Remaining}(D) = \text{Headcount}(Dept) - \sum_{u \in Dept} \min\left(1,\; \text{ConfirmedAbsenceWeight}(u, D)\right)$$
- `Headcount(Dept)`: จำนวนผู้ใช้ใน `Dept` ที่มี `status === 'active'` และ `counts_in_headcount === true`
- `ConfirmedAbsenceWeight(u, D)`: ผลรวมน้ำหนักของผู้ใช้ `u` ในวัน `D` เฉพาะรายการกลุ่ม `leave` หรือ `duty` ที่มีสถานะ **`confirmed`** เท่านั้น (`full = 1.0`, `am = 0.5`, `pm = 0.5`) โดยจำกัดสูงสุด `1.0` ต่อคนต่อวัน (ไม่หัก `standby` และไม่หักคนที่ลงเฉพาะ `shift`)

### 5.6 ปฏิทินไทย พ.ศ. 2570+ และการซิงก์วันหยุดอัตโนมัติ
- **ขอบเขตปี พ.ศ.:** ล็อกปฏิทินเริ่มใช้งานตั้งแต่วันที่ **`2027-01-01` (1 มกราคม พ.ศ. 2570)** เป็นต้นไป หากผู้ใช้เปิดแอพก่อนวันที่ `2027-01-01` หน้าปฏิทินจะกระโดดไปแสดง **มกราคม พ.ศ. 2570** เป็นค่าเริ่มต้น และไม่อนุญาตให้เลื่อนย้อนหลังก่อน ม.ค. 2570 (รวมถึงห้ามลงข้อมูลก่อน `2027-01-01`)
- **รูปแบบสัปดาห์:** เริ่มต้น **วันอาทิตย์ (อา. จ. อ. พ. พฤ. ศ. ส.)** แบบปฏิทินตั้งโต๊ะไทย
- **การซิงก์ Google Thai Holidays Calendar อัตโนมัติทุกวัน:**
  - ดึงจากปฏิทินสาธารณะ Google Thai Holidays (`th.th#holiday@group.v.calendar.google.com` ผ่าน CalendarApp หรือ public iCal/API ที่ใช้งานได้ใน GAS) โดยใช้ Time-Driven Trigger รายวัน (และมีปุ่ม **"ซิงก์วันหยุดตอนนี้"** ในหน้า Admin)
  - **แยกประเภทวันสำคัญชัดเจน:**
    1. **`public_holiday`** (วันหยุดราชการ/นักขัตฤกษ์ และวันหยุดชดเชย): `is_non_working_day = true` — นับเป็นวันหยุดจริง (แสดงพื้นหลัง/ป้ายวันหยุด, เวรใช้อัตราวันหยุด, ระบบข้ามวันเมื่อลา)
    2. **`observance`** (วันสำคัญ/เทศกาลสากล เช่น วันคริสต์มาส, วันวาเลนไทน์, วันฮาโลวีน): `is_non_working_day = false` — แสดงป้ายเทศกาลตกแต่งบนหัวช่องวันที่ แต่ **ถือเป็นวันทำงานปกติ**
  - **การป้องกันข้อมูลของ Admin:** วันหยุดพิเศษที่ทางราชการประกาศเพิ่มหรือที่ Admin แก้ไขเองจะมีค่า `source = 'admin'` — **Daily Sync Trigger ห้ามเขียนทับหรือลบแถวที่ `source === 'admin'` โดยเด็ดขาด**

---

## 6. โครงสร้างฐานข้อมูล Google Sheets (Database Schema — 10 Sheets + PropertiesService)

### 6.1 Script Properties (`PropertiesService.getScriptProperties()`)
| Key | ตัวอย่าง / คำอธิบาย |
|---|---|
| `SHEET_ID` | ID ของ Google Sheet ฐานข้อมูลขององค์กร |
| `TOKEN_SECRET` | Secret hex 64 ตัวอักษร สำหรับลงนาม Stateless Session Token (สุ่มตอน setup) |
| `PASSWORD_PEPPER` | Secret hex 64 ตัวอักษร สำหรับ HMAC-SHA256 Password (สุ่มตอน setup) |
| `BOOTSTRAP_SETUP_CODE` | รหัสยืนยันการตั้งค่า Admin คนแรก (ลบทิ้งทันทีหลังตั้งค่าเสร็จ) |
| `TELEGRAM_BOT_TOKEN` | (ไม่บังคับ) Bot Token สำหรับส่งแจ้งเตือน Telegram — ห้ามส่งค่าดิบกลับ Client |
| `TELEGRAM_CHAT_ID` | (ไม่บังคับ) Chat ID / Group ID เป้าหมาย |
| `TELEGRAM_ENABLED` | `'true'` / `'false'` (ค่าเริ่มต้น `'false'`) |
| `LAST_HOLIDAY_SYNC` | ISO timestamp ของการซิงก์วันหยุดล่าสุด |

### 6.2 ตาราง Google Sheets (10 แท็บ — Finalized Schema v2)

1. **`Users`**: `UserID`, `Username`, `PasswordHash`, `PasswordSalt`, `FullName`, `Nickname`, `Email`, `DepartmentID`, `Position`, `Role` (`admin`/`head`/`staff`), `Status` (`pending`/`active`/`suspended`), `CountsInHeadcount` (`true`/`false`), `HasAvatar` (`true`/`false`), `AvatarVersion` (integer), `TokenVersion` (integer), `CreatedAt`, `UpdatedAt`, `ApprovedBy`
2. **`Avatars`**: `UserID`, `DataURL` (Base64 `160×160` <= 25,000 chars), `Version` (integer), `UpdatedAt`
   - แยกจาก `Users` เพื่อไม่ให้ข้อมูล Base64 ชะลอการอ่านรายชื่อสมาชิกและรองรับการแคชรายเวอร์ชันผ่าน `avatars.getBatch`
3. **`Departments`**: `DepartmentID`, `Name`, `Code`, `IsActive`, `QuotaConfigured`, `SortOrder`, `CreatedAt`
4. **`Categories`** *(15 คอลัมน์ใน Schema v2)*: `CategoryID`, `GroupType` (`shift`/`leave`/`duty`), `Name`, `ShortLabel`, `TimeRange`, `DayRule` (`workday`/`holiday`/`all`), `CountsHolidays` (`true`/`false`), `AllowHalfDay` (`true`/`false`), `ConsumesQuota` (`true`/`false`), `ColorToken`, `IsActive`, `SortOrder`, `IsSystemDefault`, `DepartmentID` (text `@`, ค่าว่าง = ค่าเริ่มต้นกลาง), `BaseCategoryID` (text `@`, อ้างอิง `CategoryID` กลางกรณี Override เฉพาะกลุ่มงาน)
   - *Zero-Downtime Self-Migration:* `ensureSheetHeadersSynced_()` ใน `gas/02_Utils_Cache.gs` จะตรวจสอบ Row 1 และเติมคอลัมน์ `DepartmentID` และ `BaseCategoryID` ที่ท้ายแท็บให้ชีต v1.0.0 เดิมโดยอัตโนมัติไม่สูญหายข้อมูล
5. **`Quotas`**: `QuotaID`, `DepartmentID`, `ScopeKey` (`LEAVE_POOL` หรือ `BaseCategoryID || CategoryID` ของเวร), `SpecificDate` (ค่าว่าง `""` สำหรับโควต้าปกติ หรือ `YYYY-MM-DD` สำหรับโควต้าเฉพาะวันพิเศษ — รวมตารางโควต้าปกติและ Override ไว้ในแท็บเดียว), `DailyLimit` (integer), `Reason`, `UpdatedBy`, `UpdatedAt`
6. **`Bookings`**: `BookingID`, `BookingGroupID`, `DepartmentID`, `UserID`, `GroupType` (`shift`/`leave`/`duty`), `CategoryID`, `Date` (`YYYY-MM-DD`, text `@`), `Period` (`full`/`am`/`pm`), `StatWeight` (`1` หรือ `0.5`), `QuotaScopeKey` (`LEAVE_POOL`, `effectiveCategoryScopeKey` ของเวร, หรือ `""`), `QueueStatus` (`confirmed`/`standby`/`cancelled`), `QueuePosition` (integer), `QueueTimestamp` (ISO UTC ms string), `Note`, `CreatedBy`, `CreatedAt`, `UpdatedBy`, `UpdatedAt`, `CancelledAt`
7. **`Holidays`**: `HolidayID`, `Date` (`YYYY-MM-DD`, text `@`), `Title`, `HolidayKind` (`public_holiday`/`observance`), `IsNonWorkingDay` (`true`/`false`), `Source` (`google_sync`/`admin`), `IsActive`, `UpdatedBy`, `UpdatedAt`
8. **`Notifications`**: `NotifID`, `UserID`, `Kind` (`standby_promoted`/`account_status`/`new_registration`/`quota_changed`/`system`), `Title`, `Message`, `RefDate`, `IsRead` (`true`/`false`), `CreatedAt`
9. **`AuditLogs`**: `LogID`, `Timestamp`, `ActorUserID`, `ActorName`, `TargetUserID`, `TargetName`, `DepartmentID`, `ActionType`, `Summary`, `MetaJSON`
10. **`Settings`**: `Key`, `Value`, `UpdatedAt`, `UpdatedBy`
    - คีย์หลัก: `org_name`, `org_bootstrapped` (`true`/`false`), `min_calendar_date` (`2027-01-01`), `app_version` (`1.1.0`), `email_notify_enabled` (`true`), `schema_version` (`2`)

> **หมายเหตุ Chunked CacheService (`CACHE_KEY_VERSION = 'v2'`):** ใช้คีย์รูปแบบแบ่งก้อนขนาดไม่เกิน `85,000` ตัวอักษร (`<= 90 KB`) พร้อมตัวนับยุค (`wela_cal_epoch`) เพื่อให้อัปเดตและ Invalidate ได้เฉพาะจุดและไม่เกินลิมิต `100 KB/key` ของ GAS

---

## 7. สัญญาเชื่อมต่อ API (`gas/09_Main.gs` — 32 RPC Actions)

### 7.1 Request & Response Envelope
- **Request:** `POST` to GAS `/exec` URL (`Content-Type: text/plain;charset=utf-8`), JSON body:
  ```json
  { "action": "calendar.getMonth", "token": "<hmac_token_or_null>", "payload": { ... } }
  ```
- **Response:** JSON:
  ```json
  { "ok": true, "data": { ... }, "error": null, "code": "OK", "meta": { "appVersion": "1.1.0", "schemaVersion": 2, "serverTime": "..." } }
  ```
- กรณี Error: `ok: false`, `error: "ข้อความภาษาไทยที่ผู้ใช้เข้าใจ"`, `code: "UNAUTHORIZED" | "FORBIDDEN" | "QUOTA_NOT_CONFIGURED" | "VALIDATION_ERROR" | "LOCK_TIMEOUT" | "RATE_LIMITED" | "NOT_FOUND"`

### 7.2 รายการ Actions ทั้งหมด (ครบ 32 Actions)
1. **Bootstrap & Org Setup (2 Actions):**
   - `system.status` — ตรวจสถานะการเชื่อมต่อ, `orgBootstrapped`, `orgName`, `appVersion`, `departments` (สำหรับหน้าสมัครสมาชิก), `minCalendarDate` (`2027-01-01`)
   - `system.bootstrapOrg` — ยืนยัน `setupCode`, สร้างกลุ่มงานเริ่มต้น, สร้างบัญชี Admin คนแรก และล็อก Setup Wizard ถาวร
2. **Auth, Profile & Avatars (9 Actions):**
   - `auth.requestOtp` — ส่ง OTP 6 หลักทางอีเมล (`purpose`: `'register' | 'login' | 'reset_password'`)
   - `auth.register` — ตรวจ OTP, สร้างบัญชี `status = 'pending'`, แจ้ง Admin (In-App + Email)
   - `auth.loginPassword` — ตรวจ `username` + `password`, ออก Token อายุ 30 วัน
   - `auth.loginOtp` — ตรวจ `email` + OTP, ออก Token อายุ 30 วัน
   - `auth.resetPassword` — ตรวจ `email` + OTP, ตั้งรหัสใหม่, +1 `TokenVersion`
   - `auth.me` — โหลดข้อมูลผู้ใช้ปัจจุบัน, กลุ่มงาน, รายการ `categories` (ทั้งหมด) และ `departmentCategories` (เฉพาะกลุ่มงานปัจจุบัน), `unreadNotifications`
   - `profile.update` — แก้ไข `fullName`, `nickname`, `position` และเปลี่ยนรหัสผ่าน
   - `profile.uploadAvatar` — บันทึก/แทนที่รูปโปรไฟล์ `160×160` ลงแท็บ `Avatars` (ตรวจขนาด `<= 25,000` ตัวอักษร) และเพิ่ม `AvatarVersion`
   - `avatars.getBatch` — ดึงรูปโปรไฟล์แบบกลุ่มตาม `userIds` / `knownVersions` เพื่อลดทราฟฟิกซ้ำซ้อน
3. **Calendar & Bookings (5 Actions):**
   - `calendar.getMonth` — โหลดรายการของเดือนที่ขอ (`year`, `month`, `departmentId` เฉพาะ Admin เลือกได้), วันหยุด, โควต้า, `categories` (เฉพาะกลุ่มงาน) + `allCategories`, สถานะ `quotaConfigured`, รายชื่อสมาชิกกลุ่มงาน และจำนวนคนคงเหลือ
   - `bookings.preview` — จำลองการลงช่วงวันที่ (ตรวจสิทธิ์หมวดหมู่ตามกลุ่มงาน, คำนวณข้ามวันหยุด, แสดงสถานะคิวหลัก/คิวสำรองทีละวัน, Soft Warnings) โดยยังไม่เขียนลง Sheet
   - `bookings.create` — เขียนรายการลงแท็บ `Bookings` ภายใต้ `LockService`, จัดคิว, บันทึก `AuditLogs`
   - `bookings.update` — แก้ไขประเภท/ช่วง/วัน (รักษาคิวถ้าวันเดิม; ย้ายวันให้เข้าคิวใหม่ + เลื่อนคิวสำรองวันเดิม), บันทึก `AuditLogs`
   - `bookings.cancel` — ยกเลิกรายการ + เลื่อนคิวสำรองขึ้นอัตโนมัติ + ส่งแจ้งเตือน (In-App + Email) + บันทึก `AuditLogs`
4. **Notifications (2 Actions):**
   - `notifications.list` — ดึงแจ้งเตือนของผู้ใช้ปัจจุบัน (ล่าสุด 50 รายการ)
   - `notifications.markRead` — ทำเครื่องหมายอ่านแล้ว (เดี่ยว / ทั้งหมด)
5. **Dashboard & Audit Logs (2 Actions):**
   - `dashboard.getStats` — สรุปสถิติแยกรายคน/รายเดือน/รายปี (รองรับโหมด `'fiscal'` ต.ค.–ก.ย. และ `'calendar'` ม.ค.–ธ.ค.) ตามสิทธิ์ Role พร้อม `categories` และ `allCategories`
   - `audit.list` — Admin ดูของทุกคน (กรองตามกลุ่มงาน/ผู้ใช้/ประเภทได้); Head และ Staff ดูได้เฉพาะ Log ของตนเองเท่านั้น
6. **Admin & Head Management (12 Actions):**
   - `quota.get` / `quota.save` — ตั้งค่าโควต้าปกติ (`SpecificDate = ""`) และโควต้าเฉพาะวัน (`SpecificDate = YYYY-MM-DD`) โดยตรวจเฉพาะเวรที่เปิดใช้งานในกลุ่มงานนั้น (Auto-promote หากเพิ่มโควต้า; Grandfather หากลดโควต้า)
   - `admin.users.list` / `admin.users.update` / `admin.users.resetPassword` — อนุมัติ/ระงับ, แต่งตั้ง `head`/`admin`, ตั้งค่า `CountsInHeadcount`
   - `admin.departments.save` — เพิ่ม/แก้ไข/เปิด-ปิด กลุ่มงาน
   - `admin.categories.save` — เพิ่ม/แก้ไข/เปิด-ปิด รายการเวร–ลา–ไปราชการ ทั้งระดับกลาง (`departmentId = ""`) และเฉพาะกลุ่มงาน (Non-Mutating Override + `resetToDefault`) และธง `ConsumesQuota`, `CountsHolidays`, `AllowHalfDay`
   - `admin.holidays.save` / `admin.holidays.syncNow` — จัดการวันหยุดพิเศษ (`Source = 'admin'`) และสั่งซิงก์ Google Thai Holidays ทันที
   - `admin.settings.get` / `admin.settings.save` / `admin.settings.testNotify` — ตั้งค่าชื่อองค์กร, เปิด/ปิดอีเมลแจ้งเตือน, ตรวจ `emailQuotaRemaining`, ตั้งค่า Telegram Bot (ส่งกลับเฉพาะ `hasTelegramToken: boolean` ห้ามส่ง Token ดิบ) และทดสอบส่งแจ้งเตือน

---

## 8. หน้าจอหลัก ฟีเจอร์เสริม การแจ้งเตือน และการส่งออก (UI Views, Notifications & Exports)

### 8.1 หน้าจอปฏิทินหลัก (Main Calendar)
- **Header & Navigation:** โลโก้ Clock-Petal "W" (ดับเบิลคลิกเพื่อเล่น Intro Animation ซ้ำได้) + `Wela · เวลา` (แสดงชื่อองค์กรแบบ 2 บรรทัดพร้อม Tooltip, ป้ายเวอร์ชัน `v1.1.0`), ปุ่มย่อ/ขยาย Mini-Rail Sidebar, แถบเครดิตผู้พัฒนา `#sidebar-credit-footer`, ตัวเลือกกลุ่มงาน (เฉพาะ Admin), ปุ่มเปลี่ยนเดือน/ปี พ.ศ. (เริ่ม ม.ค. 2570), ปุ่ม **"วันนี้"** (กระโดดไป ม.ค. 2570 หากยังไม่ถึงปี 2570), ปุ่มรีเฟรช Topbar (หมุนขั้นต่ำ `550ms`), ปุ่มกระดิ่งแจ้งเตือนพร้อม Badge, ตัวสลับ 3 ชุดสีพาสเทล (`Pastel Prism`, `Sakura Lavender`, `Mint Sky`), สวิตช์ Light/Dark Mode, ปุ่มเกี่ยวกับแอป (`#topbar-about-btn`), เมนูผู้ใช้
- **Quick Filter Bar:**
  - ปุ่มกรองด่วน: `ทั้งหมด` | `เวร` | `ลา` | `ไปราชการ` | `ของฉัน` | `คิวสำรอง`
  - ช่องค้นหาชื่อเล่น/ชื่อเพื่อนร่วมงานแบบทันที (Client-side 0ms)
  - ปุ่ม **"คัดลอกสรุปส่ง LINE"** (คัดลอกสรุปเวร–ลาประจำวันหรือประจำสัปดาห์เป็นข้อความจัดรูปแบบสวยงามพร้อมวางลงกลุ่ม LINE ห้องแล็บใน 1 คลิก)
  - ปุ่ม **"เพิ่มรายการเวร / ลา"** (Primary CTA; แสดงบน Bottom Thumb Zone บนมือถือ)
- **มุมมอง Desktop (`lg+`):** ตารางเดือน 7 คอลัมน์ (อา.–ส.)
  - **ส่วนหัวช่องวันที่:** เลขวันที่ (พ.ศ./วันไทย), ป้ายวันหยุดราชการหรือวันเทศกาลสากล, ป้าย **"คงเหลือ X/Y คน"** (`tabular-nums`)
  - **โซนบน (ลา + ไปราชการ):** เรียงลำดับจากคนที่บันทึกก่อนไว้บนสุด พร้อมเลขลำดับคิว (`#1`, `#2` หรือ `สำรอง #1`), รูปโปรไฟล์วงกลมเล็ก (`20px`) คู่กับชื่อเล่น, ชื่อย่อประเภท, ป้าย `ครึ่งเช้า`/`ครึ่งบ่าย` (ถ้ามี)
  - **โซนล่าง (เวร):** แยกพื้นหลังอ่อน/เส้นคั่นชัดเจนจากโซนลา แสดงตามประเภทเวร (เจาะเลือดเช้า / เวรบ่าย / เวรวันหยุด) พร้อมรูปโปรไฟล์วงกลมเล็กและชื่อเล่น
  - คลิกที่รายการใดๆ เพื่อเปิด Modal อ่านรายละเอียดทั้งหมดของเพื่อนร่วมงานในกลุ่มงานเดียวกันได้ (หรือแก้ไข/ยกเลิกหากเป็นเจ้าของรายการ, Head ของกลุ่มงาน, หรือ Admin)
- **มุมมอง Mobile PWA (`< 768px`):**
  - สลับได้ระหว่าง **(1) ปฏิทินเดือนกะทัดรัด + Day Agenda Panel** (ค่าเริ่มต้น: ช่องวันแสดงวันที่, จุดสี/รูปโปรไฟล์ย่อ และเลขคงเหลือ; แตะวันไหนจะเปิดแผงรายชื่อเต็มแบบแยกโซน ลา/ไปราชการ และ เวร ด้านล่างทันทีโดยไม่ล้นจอ) และ **(2) มุมมองรายการรายเดือน (Agenda List)**

### 8.2 Dashboard สรุปสถิติ (Statistics & Reporting)
- แยกรายบุคคล, รายเดือน และรายปี พร้อมตัวสลับสำคัญ:
  - **ปีงบประมาณไทย (1 ต.ค. – 30 ก.ย.)** เทียบกับ **ปีปฏิทิน (1 ม.ค. – 31 ธ.ค.)** โดยแสดงเลขปี พ.ศ. 2570+
- แสดงการ์ดตัวเลขรวม, กราฟแท่งเปรียบเทียบ (Canvas/SVG น้ำหนักเบา ไม่พึ่ง Library หนักเกินจำเป็น), และตารางสรุปรายบุคคลแยกหมวดชัดเจน:
  - **วันลาสุทธิ** (รวมวันลาครึ่งวัน `0.5`, แยกตามประเภทการลา)
  - **วันไปราชการ / ประชุม / อบรม** (แยกต่างหาก ไม่บวกเข้าวันลา)
  - **จำนวนเวร** (แยกตามประเภทเวร และนับเวรที่คิวสำรองแยกต่างหาก)

### 8.3 ระบบแจ้งเตือน (Notifications)
1. **In-App Notification Center:** กระดิ่งแจ้งเตือนพร้อมตัวนับ `unread` แจ้งเหตุการณ์: คิวสำรองเลื่อนเป็นคิวหลัก, บัญชีได้รับอนุมัติ/ระงับ, มีผู้สมัครใหม่รอตรวจ (สำหรับ Admin), โควต้าวันที่มีการปรับเปลี่ยน
2. **Email HTML ผ่าน GAS `MailApp`:** ส่งอีเมลรูปแบบ HTML โทนพาสเทลภาษาไทยเมื่อ:
   - ส่ง OTP 6 หลัก (สมัครสมาชิก / เข้าสู่ระบบ / ลืมรหัสผ่าน)
   - คิวสำรองถูกเลื่อนเป็นคิวหลักอัตโนมัติ
   - บัญชีได้รับการอนุมัติหรือถูกระงับ
   - มีผู้สมัครสมาชิกใหม่ (ส่งถึง Admin ที่มีสถานะ `active`)
3. **Telegram Bot (Optional Add-on):** ปิดเป็นค่าเริ่มต้น สามารถเปิดใช้และกรอก Bot Token / Chat ID พร้อมปุ่ม **"ทดสอบส่งข้อความ"** ได้จากหน้าตั้งค่า Admin

### 8.4 การส่งออกและพิมพ์ (Exports & A4 Landscape Print)
- **Export Excel (`.xlsx` / CSV UTF-8 BOM):**
  - ส่งออกตารางสรุปสถิติและรายการลงเวร–ลาประจำเดือน/ประจำปีได้
  - ป้องกัน **CSV/Spreadsheet Formula Injection** กับทุกเซลล์ข้อความจากผู้ใช้ (ชื่อ, หมายเหตุ, ตำแหน่ง)
- **พิมพ์ A4 แนวนอน (`@media print`):**
  - จัดหน้าสำหรับพิมพ์ตารางปฏิทินประจำเดือน (แยกโซน ลา/ไปราชการ กับ เวร อ่านง่ายบนกระดาษขาว-ดำ/สี) และหน้าพิมพ์รายงานสรุปสถิติประจำเดือน/ปีงบประมาณ

### 8.5 หน้าเกี่ยวกับแอป คู่มือ และระยะเวลาให้บริการ (`js/modules/about.js`)
- แสดง Hero Banner (`.about-hero`) พร้อมโลโก้เคลื่อนไหว `WELA_LOGO_ANIMATED_SVG`, มาสคอต `PIXEL_CLOCK_MASCOT_SVG` และปุ่มเล่นแอนิเมชันเปิดแอปซ้ำ (`replayIntroAnimation()`)
- แสดงการ์ดสถานะการให้บริการ: เวอร์ชันปัจจุบัน `v1.1.0`, วันที่เปิดให้บริการ `17 ธันวาคม 2569 (17-DECEMBER-2026)`, และตัวนับระยะเวลาให้บริการจริงแบบ Calendar Arithmetic (`computeServiceDuration('2026-12-17')` -> `X ปี Y เดือน Z วัน`)
- แสดงหลักการทำงานของระบบ, คู่มือใช้งานเบื้องต้น 4 ขั้นตอน, และบัตรเครดิตผู้พัฒนา `developed by P. PURICUMPEE (17-DECEMBER-2026)`

---

## 9. การจัดการเวอร์ชัน เอกสารคู่มือ และเกณฑ์การตรวจรับ (SemVer, Docs & Acceptance Criteria)

### 9.1 การซิงก์เวอร์ชันมาตรฐานสากล (Semantic Versioning 2.0.0)
เริ่มต้นที่ `1.0.0` และอัปเกรดเป็น **`1.1.0`** (`SCHEMA_VERSION = 2`) โดยทุกการแก้บั๊ก/เพิ่มฟีเจอร์/อัปเกรด ต้องอัปเดตเลขเวอร์ชันให้ตรงกันทุกจุดต่อไปนี้ (ตรวจสอบอัตโนมัติด้วย `tests/verifySyntaxAndContract.js`):
1. `VERSION.json` (`"version": "1.1.0"`, `"schemaVersion": 2`)
2. `js/version.js` (`APP_VERSION = '1.1.0'`, `SCHEMA_VERSION = 2`, `CACHE_NAME = 'wela-v1.1.0'` — SemVer SSOT re-exported by `js/config.js`)
3. `sw.js` (`CACHE_NAME = 'wela-v1.1.0'`, `FONT_CACHE = 'wela-fonts-v2'`)
4. `manifest.json` (`"version": "1.1.0"`)
5. `gas/00_Config.gs` (`var APP_VERSION = '1.1.0';`, `var SCHEMA_VERSION = 2;`)
6. `CHANGELOG.md`, `RELEASE_NOTES.md`, `SPEC.md`, `README.md` และ `DEPLOY_GUIDE.md`
7. Sidebar Footer และหน้า About (`js/modules/about.js`) ใน UI

### 9.2 เอกสารคู่มือติดตั้งภาษาไทย (`DEPLOY_GUIDE.md` & `RELEASE_NOTES.md`)
จัดทำคู่มือภาษาไทยแบบละเอียดทีละขั้นตอนสำหรับผู้ดูแลระบบที่ไม่เคยใช้โค้ดมาก่อน ครอบคลุม 8 ขั้นตอนหลักใน `DEPLOY_GUIDE.md` และคู่มืออัปเกรดจาก `v1.0.0` → `v1.1.0` ใน `RELEASE_NOTES.md`:
1. การสร้าง Google Sheet เปล่าสำหรับองค์กร (Private) หรืออัปเกรดชีต v1.0.0 เดิมแบบ Zero-Downtime ผ่าน `ensureSheetHeadersSynced_()`
2. การคัดลอกวางไฟล์ GAS ทั้ง 10 ไฟล์ (`gas/00_Config.gs` – `gas/09_Main.gs`) ใน Google Apps Script Web Editor (ไม่ใช้ `clasp`)
3. การรัน `setupWelaDatabase()` ครั้งแรก การอนุญาตสิทธิ์ (Authorize OAuth Scopes), วิธีดู `BOOTSTRAP_SETUP_CODE` ใน Execution Log และตรวจสอบ Daily Trigger วันหยุดไทย
4. การ Deploy Web App (`Execute as: Me`, `Who has access: Anyone`) และวิธี Deploy **"New version"** เมื่อมีการอัปเดตโค้ดในอนาคตโดยไม่ทำให้ URL เดิมเปลี่ยน
5. การสร้าง GitHub Repository / อัปโหลดไฟล์จาก `Wela/v1.1.0/` และเปิด **GitHub Pages**
6. การเชื่อมต่อองค์กรด้วย **Magic Link (`?api=...`) / QR Code** (หรือกรอกใน `js/org-config.js` เฉพาะ Repo ขององค์กรเอง), การตั้งค่า Admin คนแรกผ่าน First-Run Setup Wizard, การปรับประเภทเวร–ลาแยกกลุ่มงาน, การตั้งโควต้าเริ่มต้น และการแจก Magic Link/QR (.png/.svg) ให้เจ้าหน้าที่
7. วิธีติดตั้งเป็นแอปบนมือถือ (PWA Install Guide) ทั้ง **iOS Safari (Add to Home Screen + ข้อแนะนำสำคัญเรื่อง `localStorage` แยกกันระหว่าง Safari กับ Home Screen PWA)** และ **Android Chrome**
8. ขั้นตอนให้โรงพยาบาลอื่น Fork / Clone Repo ไปใช้งานต่ออย่างสะอาด 100% (Zero Secrets / Zero Creator Emails / Zero Hardcoded URLs)

### 9.3 เกณฑ์ตรวจรับสำหรับขั้นตอนถัดไป (Acceptance Criteria Checklist)
- [x] **Repo Hygiene:** ไม่มี GAS URL, Sheet ID, Password, Token หรืออีเมลผู้สร้างในไฟล์ Repo ใดๆ ทั้งสิ้น
- [x] **Multi-Org Bootstrap:** รัน `setupWelaDatabase()` ใน Sheet ใหม่แล้วตั้งค่า Admin คนแรกผ่านเว็บแอพได้ทันทีโดยไม่ต้องแก้โค้ด (และชีต v1.0.0 เดิมอัปเกรดเป็น Schema v2 ได้อัตโนมัติ)
- [x] **Auth & RBAC:** สมัครสมาชิกต้องยืนยัน Email OTP และรอ Admin อนุมัติ; รหัสผ่านขั้นต่ำ 4 ตัวอักษร; ล็อกอินได้ทั้ง Password และ Email OTP; Head/Staff เห็นเฉพาะกลุ่มงานตน; Audit Log เห็นครบเฉพาะ Admin ส่วนคนอื่นเห็นเฉพาะของตน
- [x] **Quota Gate, Per-Dept Categories & Standby Queue:** แยกปรับแต่งเวร–ลา–ไปราชการตามกลุ่มงานได้โดยไม่กระทบกลุ่มงานอื่น; บล็อกการลงเวร–ลาหากยังไม่ได้ตั้งโควต้า (โดยเวรที่ปิดในกลุ่มงานนั้นไม่บล็อก Gate); คิวสำรองเลื่อนขึ้นอัตโนมัติพร้อมแจ้งเตือน In-App + Email เมื่อคนก่อนหน้ายกเลิกหรือย้ายวัน; เปลี่ยนประเภทลาในวันเดิมคงคิวเดิมไว้
- [x] **Calendar Rules:** เริ่ม ม.ค. 2570, สัปดาห์เริ่มวันอาทิตย์, แยกวันหยุดราชการออกจากวันเทศกาลสากล (คริสต์มาสไม่นับเป็นวันหยุด), Daily Sync ไม่เขียนทับวันหยุดที่ Admin ตั้งเอง, ลาข้ามวันหยุดและครึ่งวัน (`0.5` สถิติ / `1` โควต้า) ทำงานถูกต้อง, Soft Warning เมื่อลาชนเวร
- [x] **Handcrafted UI, QR & PWA:** โทนสี OKLCH Luminous Pastel Prism 3 ชุดสี (Light/Dark), ฟอนต์ไทยไม่ตกสระ/วรรณยุกต์, Zero-Emoji Chrome, ครบ 5 UI states + SweetAlert-style Glass Modals, QR Code มาตรฐาน ISO/IEC 18004 + PNG 640px, Offline Read-Only ผ่าน SWR + Service Worker, Export CSV/Excel ปลอดภัย และพิมพ์ A4 แนวนอนสวยงาม
