# แผนการเพิ่มปุ่ม Find (`Ctrl+F`), ปุ่ม Delete และระบบ Custom แถบเครื่องมือมือถือ

> **สถานะ:** เอกสารแผนงาน (ยังไม่เริ่มแก้ไขโค้ด)  
> **ไฟล์เป้าหมายหลัก:** `android/assets-extra/android-ui.js`, `android/assets-extra/android.css`

---

## 1. เพิ่มปุ่ม `Find / Replace` (`Ctrl+F`) ในแถบเครื่องมือลอย

- **ตำแหน่ง & ไอคอน:** ปุ่มสี่เหลี่ยมไอคอนแว่นขยาย (`#tmg-find-btn`) ใน `#tmg-fab-scroll`
- **การทำงาน:**
  - แตะ 1 ครั้ง → สลับเปิด/ปิด `#find-widget` ของ TMG (เรียก action `find` เดิมของแอป)
  - หากกดเปิดแล้ว โฟกัสที่ช่อง `#find-input` (และรองรับกดปุ่มเปิดคีย์บอร์ดเพื่อพิมพ์คำค้นหา)
- **ปรับปรุง `#find-widget` สำหรับมือถือ:**
  - จัดรูปแบบเป็นกรอบเหลี่ยม (`border-radius: 0`) กว้างพอดีจอทั้งแนวตั้งและแนวนอน ไม่ล้นขอบ
  - ปุ่ม `Next`, `Prev`, `Replace`, `Replace All`, `×` มีขนาดกดง่ายด้วยนิ้ว (`min-height: 32px`)

---

## 2. เพิ่มปุ่ม `Delete` (`⌫`) ในแถบเครื่องมือลอย

- **ตำแหน่ง & ไอคอน:** ปุ่มสี่เหลี่ยมไอคอน Backspace/Delete (`#tmg-delete-btn`) ใน `#tmg-fab-scroll`
- **การทำงาน:**
  - หากมีการคลุมข้อความใน `#code-editor` (`selectionStart !== selectionEnd`) → ลบข้อความที่คลุมทั้งหมด
  - หากไม่ได้คลุม → ลบ 1 ตัวอักษรหน้าเคอร์เซอร์ (เหมือนปุ่ม Backspace) โดยไม่เสียโฟกัสจาก Editor และไม่ต้องเปิดคีย์บอร์ด
  - **รองรับการกดค้าง (Hold-to-Repeat):** กดค้างเกิน `350ms` จะลบต่อเนื่องทุก `55ms` จนกว่าจะปล่อยนิ้ว
  - ยิง `Event('input', { bubbles: true })` ทุกครั้งเพื่อให้ syntax highlight และ diagnostics อัปเดตทันที

---

## 3. ระบบ Custom แถบเครื่องมือ & ธีมการคลุมข้อความ (TMG Theme)

### 3.1 หน้าต่าง Custom แถบเครื่องมือ (`⚙` `#tmg-custom-btn`)
ออกแบบให้เข้ากับธีมแอป TMG Studio 100% (พื้นหลัง `#1e1e1e` / `#252526`, ขอบเหลี่ยม `border-radius: 0`, เส้นขอบ `#3c3c3c`, สีเน้นส้ม `#ff8c00`, ฟอนต์ `Kanit`):

| ตัวเลือก Custom | รายละเอียด |
|---|---|
| **เปิด/ปิดปุ่มแต่ละตัว** | สวิตช์/ปุ่มเลือกแสดงหรือซ่อนทีละปุ่ม (`Undo`, `Redo`, `Outdent ←`, `Indent →`, `Enter ↵`, `Delete ⌫`, `Find`, `Keyboard`, `Rotate`) |
| **เรียงลำดับปุ่ม** | ปุ่มลูกศร `▲` / `▼` สีส้มสำหรับสลับลำดับปุ่มในแถบเครื่องมือ |
| **ขนาดปุ่ม** | ปุ่มเลือกแบบเหลี่ยม 3 ระดับ: เล็ก (`28px`), กลาง (`32px`), ใหญ่ (`40px`) |
| **ความโปร่งใส (Opacity)** | Slider ธีมสีส้มปรับความโปร่งใสกล่องแถบเครื่องมือ (`40% – 100%`) |
| **รีเซ็ตค่าเริ่มต้น** | ปุ่ม `Reset Default` คืนค่าตำแหน่งและปุ่มทั้งหมด |

- **การบันทึกค่า:** เก็บเป็น JSON ใน `window.TmgJsonState` (คีย์ `tmg-android-toolbar-config`) หรือ `localStorage` เพื่อให้จำค่าเดิมทุกครั้งที่เปิดแอปใหม่

### 3.2 Custom ระบบคลุม/ครอปข้อความ + ลูกศรลากคลุมสีส้ม (`#FF8C00`)
- **ฝั่ง Android Theme (`android/res/values*/styles.xml`):**
  - กำหนด `android:colorAccent = #FF8C00`, `android:colorControlActivated = #FF8C00`, และ `android:textColorHighlight = #61FF8C00` เพื่อเปลี่ยน **ลูกศร/หยดน้ำลากคลุมข้อความ (Text Selection Handles)** ของ Android WebView ให้เป็นสีส้มธีม TMG
- **ฝั่ง CSS & UI (`android.css` / `android-ui.js`):**
  - คงสีไฮไลต์คลุมข้อความสีส้ม (`rgba(255, 140, 0, 0.38)`) และแถบคำสั่ง `#tmg-sel-bar` (Copy / Cut / Paste / All) แบบขอบเหลี่ยมสีส้ม-ดำเข้าธีมแอป

---

## 4. แผนแก้ปัญหากด Spotify แล้วแอปโหลด/เปิดใหม่

### สาเหตุที่ตรวจพบใน `public/spotify.js`
1. `MainActivity.java` เปิดหน้าแอปด้วย `http://127.0.0.1:<port>/` — เมื่อกดปุ่ม Spotify โค้ด `spotify.js` (บรรทัด 2048–2049) จะสั่ง `location.replace('http://localhost:<port>/?spotify=connect')` ทำให้แอปโหลดใหม่ทั้งหน้า
2. หลังจากนั้น `spotify.js` (บรรทัด 2103–2104) เรียก `window.open('/spotify-login.html?...', '_blank')` ซึ่งใน Android WebView คืนค่า `null` จึงตกลงมาทำ `location.href = url` ทำให้หน้า Editor ถูกทับและรีโหลดใหม่อีกรอบ

### แนวทางแก้ไข
1. **เปลี่ยน URL เริ่มต้นใน `MainActivity.java`:** โหลดหน้าหลักด้วย `http://localhost:<port>/` แทน `http://127.0.0.1:<port>/` (ตรงตามสเปก `tma.conf`) เพื่อตัดการรีโหลด `127.0.0.1 → localhost` ทิ้งทั้งหมด
2. **ดัก `window.open` สำหรับ Spotify Login (`android-ui.js` + `MainActivity.java`):**
   - เพิ่ม `AndroidHost.openExternalBrowser(url)` เปิดหน้า `/spotify-login.html?...` ในเบราว์เซอร์ของเครื่อง (Android Browser/Chrome) เพื่อล็อกอิน Spotify
   - คืนค่า proxy object แทน `null` ให้ `spotify.js` เพื่อไม่ให้ตกไปทำ `location.href = url` ทับหน้า Editor

---

## 5. ลำดับขั้นตอนการดำเนินงาน

1. **Step 1:** เพิ่มปุ่ม `Find` (`#tmg-find-btn`) + ปรับ CSS ของ `#find-widget` ให้เหมาะกับมือถือ
2. **Step 2:** เพิ่มปุ่ม `Delete` (`#tmg-delete-btn`) พร้อมระบบลบข้อความที่คลุมและกดค้างลบต่อเนื่อง
3. **Step 3:** สร้างระบบ Custom Toolbar (Modal ธีม TMG + บันทึก/โหลดค่า) และตั้งสีลูกศรลากคลุมข้อความเป็นสีส้ม (`#FF8C00`) ใน `styles.xml`
4. **Step 4:** แก้ Spotify ใน `MainActivity.java` (`http://localhost:<port>/` + `openExternalBrowser`) และ `android-ui.js`
5. **Step 5:** Build & Sign Release APK (`./android/build-apk.sh --release`), ติดตั้งทดสอบบนเครื่องจริง (`V2160`) และ Push ขึ้น GitHub (`TMG-Android`)
