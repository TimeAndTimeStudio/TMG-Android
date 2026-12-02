# แผนการแก้การจัดกึ่งกลางปุ่ม `×` และแถบเครื่องมือลอย (UI Alignment Fix)

> **สถานะ:** เอกสารแผนงาน (ยังไม่เริ่มแก้ไขโค้ด)  
> **ไฟล์เป้าหมาย:** `android/assets-extra/android.css`

---

## 1. แก้ปุ่ม `×` หลายจุดไม่อยู่ตรงกลาง

### สาเหตุ
- ปุ่มปิด เช่น `.modal-close`, `.find-close-btn`, `.editor-tab-close` ใช้ `&times;` + `line-height: 1` บน `<button>` โดยไม่ได้กำหนด `display: inline-flex; align-items: center; justify-content: center;` ทำให้เครื่องหมาย `×` ลอยชิดบนหรือเบี้ยวเมื่อขยายขนาดปุ่มบนมือถือ (`min-width: 34px; min-height: 34px;`)

### แนวทางแก้ไข
- กำหนดสไตล์ร่วมให้ปุ่มปิดทุกจุด (`.modal-close`, `.find-close-btn`, `.editor-tab-close`):
  - `display: inline-flex !important;`
  - `align-items: center !important;`
  - `justify-content: center !important;`
  - `padding: 0 !important;`
  - `line-height: 1 !important;`
  - `text-align: center;`

---

## 2. ปรับปุ่มลากแถบเครื่องมือ (`#tmg-fab-drag`) ให้สูงเต็มกล่องเท่ากล่อง Tool

### สาเหตุ
- ปัจจุบัน `#tmg-fab-drag` ถูกกำหนด `height: 38px;` แบบตายตัว และ `#tmg-fab-group` ใช้ `align-items: center;` ทำให้เมื่อผู้ใช้ปรับขนาดปุ่มเป็น **Large (`40px`)** หรือ **Small (`28px`)** ความสูงของ `#tmg-fab-drag` ไม่พอดีกับความสูงจริงของกล่อง `#tmg-fab-group`

### แนวทางแก้ไข
- เปลี่ยน `#tmg-fab-group` เป็น `align-items: stretch !important;`
- เปลี่ยน `#tmg-fab-drag` จาก `height: 38px;` เป็น `height: auto !important; align-self: stretch;` เพื่อให้แถบจับยืดเต็มความสูงกล่อง `#tmg-fab-group` อัตโนมัติทุกขนาดปุ่ม (Small / Medium / Large)

---

## 3. แก้ปุ่ม Tool (`.tmg-tool-btn`) ไม่อยู่ตรงกลางแกน Y

### สาเหตุ
- `#tmg-fab-scroll` มี `::-webkit-scrollbar { height: 3px; }` อยู่ด้านล่าง และ `padding: 4px 6px;` เท่ากันบน-ล่าง ทำให้เมื่อมี scrollbar แสดงด้านล่าง ปุ่มจะดูเอียงขึ้นด้านบนไม่กึ่งกลางแกน Y รวมถึง `svg` ภายในบางปุ่มมี baseline offset

### แนวทางแก้ไข
- ปรับ `#tmg-fab-scroll`:
  - ใช้ `display: flex; align-items: center; padding: 5px 6px;` และซ่อน/ปรับ scrollbar ให้สมดุล หรือใช้ `scrollbar-gutter` / `padding-top: 5px; padding-bottom: 5px;` ให้ปุ่มอยู่กึ่งกลางแกน Y พอดี
- ปรับ `.tmg-tool-btn` และ `.tmg-tool-btn svg`:
  - `display: flex; align-items: center; justify-content: center; padding: 0; line-height: 1;`
  - `.tmg-tool-btn svg { display: block; }` (ตัด baseline gap ของ inline SVG)

---

## 4. ขั้นตอนการตรวจสอบหลังแก้ไข
1. Build & Sign Release APK (`./android/build-apk.sh --release`)
2. ติดตั้งลงเครื่องจริง (`V2160`) ผ่าน `adb push` + `pm install -r`
3. Push ขึ้น GitHub (`TMG-Android` `main`)
