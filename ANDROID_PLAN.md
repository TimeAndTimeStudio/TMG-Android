# แผนการเปลี่ยน TMG Studio เป็นแอป Android (Build & Sign APK ด้วยตนเอง)

> **สถานะ:** เอกสารแผนงาน (ยังไม่เริ่มลงมือพัฒนา/แก้ไขโค้ด)  
> **เป้าหมาย:** แปลงโปรเจกต์ **TMG Studio** (`APP_VERSION: 1.0.0`) ให้ทำงานเป็นแอปพลิเคชัน Android (`.apk`) ที่ลงลายเซ็นดิจิทัลพร้อมติดตั้ง โดย **สร้าง APK ด้วยตนเองผ่าน Command-Line Pipeline** — **ไม่ใช้ Android Studio, ไม่ใช้ Gradle, และไม่ใช้เครื่องมือสำเร็จรูป** (เช่น Capacitor, Cordova, Flutter, React Native, Bubblewrap ฯลฯ)

---

## 1. วิเคราะห์โครงสร้างโปรเจกต์ปัจจุบัน

จากการตรวจสอบโค้ดใน workspace พบว่าโครงสร้างปัจจุบันเหมาะกับการพอร์ตลง Android มาก เนื่องจาก **ไม่มี dependency ภายนอก (Zero npm runtime dependencies)**:

| ส่วนประกอบ | โฟลเดอร์ | ขนาดโดยประมาณ | รายละเอียด |
|---|---|---|---|
| **Frontend (IDE UI)** | `public/` | ~2.0 MB | HTML/CSS/Vanilla JS (Editor, Explorer, Preview, Docs, Project Settings, Spotify) |
| **Built-in Tools** | `tool/` | ~384 KB | Pixel Editor (`tool/pixel`), Tile Map (`tool/map`), Tile Set (`tool/tileset`) |
| **Backend Server** | `server/` | ~124 KB | Node.js HTTP Server (`http`, `fs`, `path`, `crypto`, `child_process`) ให้บริการ REST API ~35 endpoints + static files + `/game/<hash>/` |
| **Game Engine (TME)** | `TME/` | ~328 KB | Pure JS (`init.js`, `build.js`, `compact-runtime.js`) ใช้เฉพาะ `fs`, `path` และเรียก TSL CLI |
| **Language Compiler (TSL)** | `TSL/` | ~248 KB | Pure JS (`lexer.js`, `parser.js`, `ast.js`, `validator.js`, `generator.js`) |
| **Desktop Shell เดิม** | `tma-overlay/`, `tma.conf`, `run-tmg.sh` | — | Wayland/Chromium shell สำหรับ Linux Desktop (ไม่นำไปใช้บน Android) |

### สภาพแวดล้อมเครื่องพัฒนาปัจจุบัน
- **OS:** Linux x86_64 (Fedora)
- **มีอยู่แล้ว:** OpenJDK 25 (`java`, `javac`, `keytool`), `python3`, `node`
- **ยังไม่มี (ต้องเตรียมแบบ Minimal CLI เท่านั้น):** Android SDK Build-Tools (`aapt2`, `d8`, `zipalign`, `apksigner`) และ Android Platform (`android.jar`)

---

## 2. การออกแบบสถาปัตยกรรมบน Android

ประเด็นสำคัญที่สุดคือ **วิธีรัน Backend (`server/`, `TME/`, `TSL/`) บน Android** โดยไม่พึ่งเครื่องมือสำเร็จรูป มี 2 แนวทางให้เลือก:

### แนวทาง A (แนะนำ): Pure Java Local HTTP Server + Android WebView + In-App JS Runner (Zero Native Binary)

```mermaid
flowchart TD
    UI["MainActivity (Android WebView)\nแสดง public/ และ tool/ + Game Preview iframe"]
    HTTP["LocalHttpServer (Pure Java ServerSocket)\n127.0.0.1:8652 (สุ่มพอร์ตว่างถ้าชน)"]
    FS["Android Storage\nfilesDir/app-assets + externalFilesDir/projects"]
    JS["Hidden WebView / JS Bridge (V8)\nรัน TSL Compiler & TME Builder ตัวจริงจาก repo"]

    UI <-->|"HTTP fetch /api/* & static & /game/<hash>/"| HTTP
    HTTP <-->|"อ่าน/เขียนไฟล์โปรเจกต์"| FS
    HTTP <-->|"เรียก compile/diagnose/build ผ่าน @JavascriptInterface"| JS
    JS <-->|"FS shim bridge (อ่าน/เขียนไฟล์ผ่าน Java)"| FS
```

- **การทำงาน:**
  1. **UI Layer:** `MainActivity` ใช้ `android.webkit.WebView` ตัวระบบของ Android โหลด `http://127.0.0.1:<port>/`
  2. **Local HTTP Server (Pure Java):** เขียนด้วย `java.net.ServerSocket` + `org.json` ที่มีมาใน `android.jar` อยู่แล้ว (ไม่ต้องใช้ JAR ภายนอกแม้แต่ไฟล์เดียว) รองรับทุก API route ใน `server/router.js` (`/api/health`, `/api/state`, `/api/project/*`, `/api/files/*`, `/api/assets`, `/api/tme-api/*`, `/api/tsl-api/*`, `/api/update/*`, `/tool/*`, `/game/<hash>/*`)
  3. **TSL Compiler & TME Builder:** รันโค้ด JS ตัวจริงของ `TSL/src/*.js` และ `TME/tme/src/build/*.js` ภายใน WebView JS Engine (V8) ผ่านสะพาน `@JavascriptInterface` ที่จำลองเฉพาะ `fs`/`path` ที่จำเป็น (แทน `execSync('node TSL/src/cli.js ...')` ด้วยการเรียกฟังก์ชัน compile ตรงๆ)
- **ข้อดี:**
  - ไม่มีไฟล์ `.so` (Native Binary) → **APK ขนาดเล็ก (~4–6 MB)** และรันได้ทุกสถาปัตยกรรม (`arm64-v8a`, `armeabi-v7a`, `x86_64`) ในไฟล์เดียว (Universal APK)
  - ไม่ต้องใช้ Gradle, NDK, หรือไลบรารีภายนอกใดๆ คอมไพล์ด้วย `javac` + `android.jar` ล้วนๆ
  - ใช้โค้ด `TSL/` และ `TME/` ต้นฉบับ 100% ไม่ต้องพอร์ตคอมไพเลอร์เป็น Java
- **ข้อจำกัด:**
  - ต้องเขียน HTTP Router & File API เป็น Java (~600–900 บรรทัด) ให้ตรงสเปกกับ `server/router.js`

### แนวทาง B (ทางเลือก): Android WebView + ฝัง Node.js Binary (`libnode.so`) รัน `server/server.js` เดิม

- **ข้อดี:** ใช้โค้ด `server/*.js` เดิมได้เกือบทั้งหมด
- **ข้อเสีย:**
  - ต้องหา/คอมไพล์ `libnode.so` แยกตาม ABI (`arm64-v8a`, `armeabi-v7a`, `x86_64`) ขนาด APK จะใหญ่ขึ้น **+35–50 MB ต่อ ABI**
  - ติดข้อจำกัด Android 10+ (W^X / `noexec`) ที่ห้ามรัน binary จาก `filesDir` ต้องเขียน JNI Wrapper และต้องมี NDK

> **สรุปข้อเสนอ:** ใช้ **แนวทาง A** เป็นแผนหลัก เพราะสอดคล้องกับเงื่อนไข "สร้างเองทั้งหมด ไม่ใช้เครื่องมือสำเร็จรูป" ได้สมบูรณ์ที่สุด เบา เร็ว และดูแลรักษาง่าย (หากต้องการเปลี่ยนเป็นแนวทาง B สามารถแจ้งก่อนเริ่มลงมือได้)

---

## 3. โครงสร้างโฟลเดอร์ Android ที่จะเพิ่มในโปรเจกต์

เราจะแยกโค้ดและสคริปต์ของ Android ไว้ในโฟลเดอร์ `android/` เพื่อไม่กระทบไฟล์ Desktop เดิม:

```text
TMG Android/
├── ANDROID_PLAN.md                       # เอกสารแผนนี้
├── android/
│   ├── android.conf                      # ค่าคอนฟิก (package, app_name, min/target SDK, versionCode)
│   ├── AndroidManifest.xml               # ประกาศ Activity, Permissions, Network Security Config
│   ├── setup-sdk.sh                      # ดาวน์โหลดเฉพาะ Android SDK CLI ขั้นต่ำ (ไม่ลง Android Studio)
│   ├── gen-keystore.sh                   # สร้าง Keystore สำหรับลงลายเซ็น Release APK ด้วย keytool
│   ├── build-apk.sh                      # สคริปต์ Build + Align + Sign + Verify APK แบบ Manual 100%
│   ├── res/
│   │   ├── mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
│   │   ├── mipmap-anydpi-v26/ic_launcher.xml
│   │   ├── values/strings.xml
│   │   ├── values/styles.xml
│   │   └── xml/network_security_config.xml   # อนุญาต HTTP เฉพาะ 127.0.0.1 / localhost
│   ├── src/com/timeandtimestudio/tmg/
│   │   ├── MainActivity.java             # WebView หลัก, Lifecycle, Back button, File chooser
│   │   ├── AssetExtractor.java           # แตก assets/ (public, tool, TME, TSL) ลง filesDir ตาม APP_VERSION
│   │   ├── LocalHttpServer.java          # Pure Java HTTP/1.1 Server (multi-threaded)
│   │   ├── ApiRouter.java                # จัดการทุก /api/* endpoints ให้ตรงกับ server/router.js
│   │   ├── ProjectManager.java           # สร้าง/เปิด/ปิด/อ่าน/เขียนไฟล์โปรเจกต์ & build-config
│   │   ├── JsEngineBridge.java           # Hidden WebView + @JavascriptInterface สำหรับรัน TSL & TME
│   │   └── MimeTypes.java                # ตาราง MIME type สำหรับ static files & game preview
│   └── js-bridge/
│       └── engine-host.html              # หน้า host ขนาดเล็กสำหรับโหลด TSL/TME + FS shim ใน Hidden WebView
└── dist/android/                         # ผลลัพธ์ APK ที่สร้างเสร็จและลงลายเซ็นแล้ว (ไม่อยู่ใน git)
```

---

## 4. รายละเอียดการปรับแต่งให้ทำงานบน Android ได้สมบูรณ์

### 4.1 ข้อมูลประจำตัวแอป (App Identity) และสิทธิ์ (Permissions)
- **Application ID (Package Name):** `com.timeandtimestudio.tmg`
- **App Name:** `TMG`
- **Version Name / Code:** อ่านอัตโนมัติจาก `APP_VERSION` (`1.0.0` → `versionCode = 10000`)
- **Min SDK / Target SDK:** `minSdkVersion = 26` (Android 8.0+) / `targetSdkVersion = 35` (Android 15)
- **Permissions:**
  - `android.permission.INTERNET` (จำเป็นสำหรับ local loopback socket `127.0.0.1` และการโหลดทรัพยากร)
- **Network Security Config:** บังคับ `cleartextTrafficPermitted="false"` เป็นค่าเริ่มต้น และเปิดเฉพาะ `127.0.0.1` กับ `localhost` เพื่อความปลอดภัยตามมาตรฐาน Android 9+

### 4.2 การจัดการ Storage และไฟล์โปรเจกต์
- **App Assets (Read-only template):** บรรจุ `public/`, `tool/`, `TME/`, `TSL/`, `api.json`, `tsl-api.json`, `APP_VERSION` ไว้ใน `assets/` ของ APK และแตกออกไปยัง `context.getFilesDir()/tmg-assets/` เมื่อเปิดแอปครั้งแรกหรือเมื่อ `APP_VERSION` เปลี่ยน
- **App State (`TMG_HOME`):** เก็บ `state.json` และรายการ Recent Projects ไว้ที่ `context.getFilesDir()/tmg-home/`
- **User Projects:** เก็บโปรเจกต์ไว้ที่ `context.getExternalFilesDir(null)/projects/` (ไม่ต้องขอ permission เสี่ยงอย่าง `MANAGE_EXTERNAL_STORAGE` และผู้ใช้สามารถเข้าถึงไฟล์ผ่านสาย USB ได้)
- **Path Sandboxing:** คงกฎความปลอดภัยเดียวกับ `server/router.js` (`requireProject` + ตรวจ canonical path ป้องกัน path traversal `../`)

### 4.3 การปรับแต่ง WebView และ UI สำหรับมือถือ/แท็บเล็ต
- **WebView Settings:** เปิด `JavaScriptEnabled`, `DomStorageEnabled`, `DatabaseEnabled`, `MediaPlaybackRequiresUserGesture(false)` (เพื่อให้เสียงในเกม TME เล่นได้)
- **File Upload / Chooser:** รองรับ `WebChromeClient.onShowFileChooser` เพื่อให้ฟีเจอร์อัปโหลดรูป/asset ใน Editor ใช้งานได้บน Android
- **การรองรับหน้าจอสัมผัสและคีย์บอร์ด:**
  - ตั้งค่า `android:windowSoftInputMode="adjustResize"` ใน `AndroidManifest.xml`
  - เพิ่มไฟล์ CSS เสริม (`public/android.css` หรือ media query) ปรับขนาดปุ่มเมนู, แผง sidebar/bottom panel ให้พับเก็บได้สะดวกบนจอเล็ก
  - จัดการปุ่ม Back ของ Android ให้ปิด popup/dropdown หรือย้อนกลับก่อนออกจากแอป
- **ฟีเจอร์เฉพาะ Desktop (Wayland / Spotify Widevine):**
  - ตัด `tma-overlay/` ออก
  - ตรวจจับสภาพแวดล้อม Android เพื่อปิด/ซ่อนส่วน Spotify embedded ที่พึ่ง Widevine Desktop หรือแสดงข้อความแจ้งอย่างสุภาพไม่ให้เกิด error

### 4.4 ไอคอนแอป (Launcher Icon)
- แปลงจาก `public/favicon.svg` ที่มีอยู่แล้วในโปรเจกต์ เป็นไฟล์ PNG ทุกความละเอียด (`mdpi` 48px, `hdpi` 72px, `xhdpi` 96px, `xxhdpi` 144px, `xxxhdpi` 192px) พร้อม Adaptive Icon XML สำหรับ Android 8.0+

---

## 5. ขั้นตอนการ Build APK ด้วยตนเอง (Manual CLI Pipeline)

**ไม่มี Android Studio, ไม่มี Gradle, ไม่มี Wrapper Framework** — สคริปต์ `android/build-apk.sh` จะรันคำสั่งระดับล่างทีละขั้นอย่างโปร่งใส:

```mermaid
flowchart LR
    S1["1. Stage Assets\nคัดลอก public/ tool/ TME/ TSL/"] --> S2["2. aapt2 compile\nคอมไพล์ res/ เป็น .flat"]
    S2 --> S3["3. aapt2 link\nสร้าง R.java + APK เปล่าพร้อม assets/"]
    S3 --> S4["4. javac --release 11\nคอมไพล์ Java + R.java → .class"]
    S4 --> S5["5. d8\nแปลง .class → classes.dex"]
    S5 --> S6["6. zip\nรวม classes.dex เข้า APK"]
    S6 --> S7["7. zipalign -p 4\nจัดเรียงไบต์ไฟล์ใน APK"]
    S7 --> S8["8. apksigner sign\nลงลายเซ็น v1+v2+v3"]
    S8 --> S9["9. apksigner verify\nตรวจสอบลายเซ็นและโครงสร้าง"]
```

### รายละเอียดคำสั่งแต่ละขั้นตอน

1. **เตรียม Minimal Android SDK CLI (`android/setup-sdk.sh`)**
   - ดาวน์โหลดเฉพาะแพ็กเกจ CLI อย่างเป็นทางการจาก Google repository (ไม่ติดตั้ง Android Studio):
     - `platforms;android-35` → ใช้เฉพาะไฟล์ `android.jar`
     - `build-tools;35.0.0` → ใช้เฉพาะ `aapt2`, `d8`, `zipalign`, `apksigner`
   - เก็บไว้ในโฟลเดอร์เครื่องมือในเครื่อง (เช่น `~/.local/share/android-sdk-minimal`) หรืออ่านจาก `$ANDROID_HOME` หากมีอยู่แล้ว

2. **Compile Resources (`aapt2 compile`)**
   ```bash
   aapt2 compile --dir android/res -o android/build/res.zip
   ```

3. **Link Resources & Assets (`aapt2 link`)**
   - สร้าง `R.java` และแพ็ก `AndroidManifest.xml`, `resources.arsc`, `res/`, `assets/` เป็น APK เบื้องต้น:
   ```bash
   aapt2 link \
     -o android/build/app-unaligned.apk \
     -I "$ANDROID_JAR" \
     --manifest android/AndroidManifest.xml \
     --java android/build/gen \
     -A android/build/assets \
     --min-sdk-version 26 \
     --target-sdk-version 35 \
     --version-code "$VERSION_CODE" \
     --version-name "$VERSION_NAME" \
     android/build/res.zip
   ```

4. **Compile Java Source (`javac`)**
   - คอมไพล์โค้ด Java ด้วย OpenJDK 25 ที่มีอยู่ในเครื่อง โดยกำหนดเป้าหมาย `--release 11` ให้เข้ากันได้กับ `d8`:
   ```bash
   javac --release 11 \
     -classpath "$ANDROID_JAR" \
     -d android/build/classes \
     android/build/gen/com/timeandtimestudio/tmg/R.java \
     android/src/com/timeandtimestudio/tmg/*.java
   ```

5. **Convert to Dalvik Bytecode (`d8`)**
   ```bash
   d8 --min-api 26 \
     --lib "$ANDROID_JAR" \
     --output android/build/dex \
     android/build/classes/com/timeandtimestudio/tmg/*.class
   ```

6. **Package `classes.dex` into APK**
   - เพิ่ม `classes.dex` เข้าไปที่ root ของไฟล์ APK (รักษา `resources.arsc` ให้ไม่ถูกบีบอัดตามข้อกำหนด Android 11+):
   ```bash
   (cd android/build/dex && zip -u ../app-unaligned.apk classes.dex)
   ```

7. **Align APK (`zipalign`)**
   - ต้องทำ **ก่อน** ลงลายเซ็นเสมอ (หากลงลายเซ็นก่อนแล้วค่อย align ลายเซ็น v2/v3 จะเสีย):
   ```bash
   zipalign -p -f -v 4 \
     android/build/app-unaligned.apk \
     android/build/app-aligned.apk
   ```

---

## 6. แผนการลงลายเซ็น APK (APK Signing & Security)

### 6.1 การสร้าง Keystore (`android/gen-keystore.sh`)
ใช้ `keytool` ของ OpenJDK สร้างคีย์มาตรฐาน PKCS12:
```bash
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore android/keystore/tmg-release.p12 \
  -alias tmg-release \
  -keyalg RSA \
  -keysize 4096 \
  -sigalg SHA256withRSA \
  -validity 10000 \
  -dname "CN=TMG Studio, OU=Mobile, O=Time And Time Studio, L=Bangkok, ST=Bangkok, C=TH"
```
- **โหมด Debug:** สร้าง `debug.p12` อัตโนมัติสำหรับการทดสอบภายใน (แยกจาก Release)
- **โหมด Release:** อ่าน path และรหัสผ่านจาก environment variables (`TMG_KEYSTORE`, `TMG_KEY_ALIAS`, `TMG_STORE_PASS`, `TMG_KEY_PASS`) หรือไฟล์ `android/keystore/keystore.properties`

### 6.2 การลงลายเซ็นและตรวจสอบ (`apksigner`)
รองรับครบทั้ง **v1 (JAR Signing)**, **v2 (APK Signature Scheme v2)**, และ **v3 (APK Signature Scheme v3)**:
```bash
apksigner sign \
  --ks "$TMG_KEYSTORE" \
  --ks-key-alias "$TMG_KEY_ALIAS" \
  --ks-pass "env:TMG_STORE_PASS" \
  --key-pass "env:TMG_KEY_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "dist/android/tmg-${VERSION_NAME}-release.apk" \
  android/build/app-aligned.apk

apksigner verify --verbose --print-certs "dist/android/tmg-${VERSION_NAME}-release.apk"
```

### 6.3 ความปลอดภัยของคีย์ (Git Hygiene)
- เพิ่มรายการต่อไปนี้ลงใน `.gitignore` ทันทีเพื่อป้องกันคีย์รั่วไหลขึ้น git:
  - `android/build/`
  - `android/keystore/`
  - `*.p12`, `*.jks`, `*.keystore`, `keystore.properties`
  - `dist/`

---

## 7. ลำดับขั้นตอนการดำเนินงาน (Implementation Phases)

| เฟส | งานหลัก | ผลลัพธ์ที่ตรวจสอบได้ |
|---|---|---|
| **Phase 1: เตรียมเครื่องมือ & โครงสร้าง** | สร้าง `android/setup-sdk.sh`, `android/android.conf`, `AndroidManifest.xml`, `res/`, แปลงไอคอนจาก `public/favicon.svg`, อัปเดต `.gitignore` | มี `aapt2`, `d8`, `zipalign`, `apksigner`, `android.jar` พร้อมใช้งานบน CLI |
| **Phase 2: Manual APK Skeleton & Signing** | เขียน `MainActivity.java` ขั้นต่ำ + `android/gen-keystore.sh` + `android/build-apk.sh` | Build ได้ไฟล์ `.apk` จริงที่ผ่าน `apksigner verify --verbose` และ `aapt2 dump badging` |
| **Phase 3: Pure Java Local HTTP Server** | เขียน `AssetExtractor.java`, `LocalHttpServer.java`, `ApiRouter.java`, `ProjectManager.java` ให้ครบทุก endpoint พื้นฐาน | WebView โหลด TMG UI, เปิด/สร้าง/แก้ไขไฟล์โปรเจกต์ และเปิด Pixel/Map/Tileset tools ได้ |
| **Phase 4: TSL Compiler & TME Build Bridge** | เขียน `JsEngineBridge.java` + `engine-host.html` เชื่อม `TSL/src/*.js` และ `TME/tme/src/build/*.js` | Diagnostic/Autocomplete/Compile TSL, `tme init`, `tme build` และรัน Game Preview (`/game/<hash>/`) ทำงานได้จริง |
| **Phase 5: Mobile UX & Full Verification** | ปรับ Responsive CSS, File chooser, ปุ่ม Back, ทดสอบ Build Release APK ที่ลงลายเซ็นจริง | ได้ไฟล์ `dist/android/tmg-1.0.0-release.apk` ที่สมบูรณ์และผ่านการตรวจสอบทุกหัวข้อ |

---

## 8. เกณฑ์การตรวจสอบคุณภาพ (Verification Checklist)

1. **Build & Signature Verification (CLI):**
   - `android/build-apk.sh --release` ทำงานจบด้วย exit code `0` โดยไม่พึ่ง Android Studio หรือ Gradle
   - `apksigner verify --verbose --print-certs dist/android/tmg-1.0.0-release.apk` ผ่านทั้ง v1, v2, v3
   - `zipalign -c -v 4 dist/android/tmg-1.0.0-release.apk` ผ่าน `Verification succesful`
   - `aapt2 dump badging dist/android/tmg-1.0.0-release.apk` แสดง `package`, `versionCode`, `versionName`, `sdkVersion`, `targetSdkVersion`, `application-label` ถูกต้อง
2. **Functional Testing (บนเครื่อง Android จริงหรือ Emulator):**
   - ติดตั้ง APK ผ่าน `adb install` หรือโอนไฟล์ติดตั้งบนมือถือได้โดยไม่ฟ้อง signature/parse error
   - เปิดแอปแล้วโหลดหน้า Editor, สร้างโปรเจกต์ใหม่, แก้ไขไฟล์ `.tsl`, เห็น diagnostics, กด Build และ Run Game Preview ได้
   - เปิดเครื่องมือ Pixel Editor, Tile Map, Tile Set และบันทึกไฟล์ลงโปรเจกต์ได้

---

## 9. ประเด็นที่ต้องยืนยันก่อนลงมือทำ

ก่อนเริ่มดำเนินการใน Phase 1 รบกวนยืนยันรายละเอียดต่อไปนี้:
1. **สถาปัตยกรรม Backend:** ยืนยันใช้ **แนวทาง A** (Pure Java HTTP Server + WebView + In-App JS Runner, APK เล็ก ~4–6 MB, ไม่มี binary ภายนอก) หรือต้องการเปลี่ยนเป็น **แนวทาง B** (ฝัง Node.js binary)?
2. **Application ID (Package Name):** ใช้ `com.timeandtimestudio.tmg` ตามแผนนี้ หรือต้องการระบุชื่ออื่น?
3. **การดาวน์โหลด Android SDK CLI:** อนุญาตให้สคริปต์ดาวน์โหลดเฉพาะแพ็กเกจ CLI ขั้นต่ำ (`aapt2`, `d8`, `zipalign`, `apksigner`, `android.jar`) จาก Google repository หรือมี SDK อยู่บนเครื่องในพาธอื่นแล้ว?
