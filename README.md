# 羽球團管理 App V1.0

為 iPhone 管理員設計的繁體中文 PWA。前端由 GitHub Pages 提供，登入使用 Supabase Auth，帳務保存在啟用 Row Level Security 的 PostgreSQL 資料表。以 GitHub 公開倉庫與 Supabase Free 方案為部署目標。App 需要網路才能登入、讀取或更新帳務。

## 日常操作

1. 從「團員」先建立帳戶，再新增團員或臨打朋友並選取帳戶。有多人共用時，指定同一個團員帳戶即可，各人的出席仍分開統計。
2. 用「帳戶儲值」登記團員公積金或臨打預繳。公積金可以為負數，低於 NT$200 的團員帳戶會顯示提醒。
3. 從「庫存」登記購入日期、總顆數及總金額。每個批次保留自己的單顆成本。
4. 從首頁開啟「球場與現金」。球場儲值會扣現金並增加球場額度，贈送額度另外登記。兩筆合併顯示為球場可用額度。選擇用球場可用額度付款時，先扣當天可用的贈送額度，再從儲值本金扣除剩餘金額。場地費若已付款，先登記「預扣場地費」，再於活動內選取對應紀錄。
5. 新增活動後勾選實際出席者，填場地費、付款來源及各批次耗球顆數。臨打計入分母，可個別填寫實收及選擇現金或扣預繳。
6. 將狀態改為「已結算」後，系統套用分攤、扣除庫存與場地費。未結算的出席列入統計，帳戶與庫存等結算後才扣。休息活動保留日期和名稱。
7. 於「活動」依月份與狀態查詢，點「編輯」修正歷史活動。活動的扣款及耗球會依最新紀錄重新計算。已連結的預扣仍保留在原付款日。

### 記帳口徑

- 每位團員扣款為「場地費加耗球成本，除以所有實際出席人數」，最後四捨五入至元。各批次以實付金額除以購入顆數，精確加總後才進行分攤。臨打依另填的金額入帳。
- 報表按臺灣日期統計。公積金及預繳儲值在收到現金時列為現金收入，扣除餘額時只變動個別帳戶。購球支出在購入日列為現金支出，活動耗球成本僅用於分攤。
- 一場活動選擇一個場地費付款來源。預扣紀錄可連結一場活動，場地費及付款來源須相符。
- 已結算者的名單帳戶會鎖定，避免變更帳戶時移轉既有扣款。需要更正共用關係時，先備份，再針對相關活動與帳戶核對。
- 多個裝置同時編輯時，送出帶有版本條件。若另一裝置已先儲存，畫面保留表單，請保留尚未送出的內容，重新整理、登入後確認最新資料再輸入。

在「團員」可將停打成員隱藏。歷史出席與帳戶仍可查閱，可從「已隱藏名單」恢復。羽球批次用完後，可在「庫存」刪除該批次的顯示。若更正歷史耗球讓庫存回升，批次會自動重新出現。

## Excel 匯入及備份

若手機無法讀取 Excel，可在「報表」選擇 App 的 `.json` 備份檔。JSON 與 Excel 使用相同的帳務驗證及確認畫面。需要不經 Excel 編輯的完整備份時，可用「匯出 JSON 備份」。

在「報表」下載空白範本或匯出完整備份。V1.0 支援範本格式的 `.xlsx`，上限為 5 MB，每表最多 20,000 筆。現有的自訂 Excel 請先依照範本轉填。工作表名稱及第一列欄名須保留，資料格使用值，日期可用 `YYYY-MM-DD` 或 Excel 日期，金額及數量使用數值。匯入會在瀏覽器解析和檢查，顯示筆數後，按「確認取代」才寫入完整帳務。

| 工作表 | 填寫方式 |
| --- | --- |
| 帳戶 | `id` 為本表唯一文字代碼。填 `name`，`kind` 為 `member`（團員）或 `guest`（臨打）。 |
| 名單 | 填寫唯一的 `id`、`name`、`kind`。 `account` 對應帳戶的 `id`，兩者類型一致。 |
| 金流 | 填 `id`、`day`、`type`、`amount`。 `type` 可為 `deposit`（另填 `account`）、`venueTopup`、`venueBonus`、`venuePrepaid`（另填 `source`）、`cashIn` 或 `cashOut`。 `note` 可留白。 |
| 羽球 | 填 `id`、`day`、`name`、`quantity`（顆）、`paid`（元）。 |
| 活動 | 填 `id`、`day`、`name`、`status`（`pending`、`settled`、`rest`）、`venue`、`source`。若有預扣，`prepaid` 填對應金流的 `id`。 |

付款來源使用 `cash`（現金）、`venue`（球場儲值）、`bonus`（贈送額度）或 `venueCombined`（球場可用額度）。活動的 `payments` 及 `usage` 使用 Excel 文字欄放 JSON 陣列。沒有出席或耗球時填 `[]`；休息活動的 `venue` 填 0。

- `payments` 範例 `[{"person":"會員甲"},{"person":"臨打乙","method":"balance","amount":250}]`。 `person` 對應名單識別碼。臨打的 `method` 可為 `cash`（現金）或 `balance`（扣預繳）。
- `usage` 範例 `[{"batch":"批次甲","quantity":2}]`。 `batch` 對應羽球批次識別碼。

正式備份含有帳務與個人資料，請存放在管理員控制的儲存空間。部署與日常 Git 作業均不需要備份檔、會員名單或帳務資料。

### 從舊帳帶入期初結餘

已核對的舊帳可用金流 `type=opening` 帶入。每列只填帳戶 `account` 或資金來源 `source`，金額可正可負，期初額不列入月報收支。羽球表的 `opening` 記錄期初剩餘顆數，保留原購入顆數及實付金額以供新活動算單價。期初批次的日期是移轉日期，補登較早的活動時，可從移轉時剩下的庫存扣除。

活動狀態 `legacy` 用於查閱舊表的場地費、原分攤、耗球和出席。名單的 `payments` 每人可有 `visits`，另以 `extraGuests` 保留未記名的出席人次。舊活動只計入出席，原收支留在來源檔案，庫存與公積金由期初結餘接續。可選填 `originalShare` 和 `note`。舊版 App 匯出的既有備份亦可讀取。

## 管理員帳號與密碼

登入 App 後，右上角選 **帳號設定 → 變更帳號** 或 **帳號設定 → 變更密碼**。變更密碼要輸入目前密碼。修改後下次登入使用新設定。帳號使用 3–32 個英文字母、數字、點、底線或連字號，第一個字元須為字母或數字。登入帳號不分大小寫。

### 既有專案切換成帳號登入

**請先完成以下設定，再合併含帳號登入的 PR。** 這會把登入帳號指向你原有的 Supabase 使用者 UUID，原有的密碼與帳務可繼續使用。

1. 在 Supabase **SQL Editor → New query** 執行帳號設定 migration。既有專案只需執行此檔。 [管理員帳號 SQL](supabase/migrations/20261208000000_admin_logins.sql)
2. 到 **Authentication → Users** 複製現有管理員的 **UID**。另開 **New query**，把 UUID 和範例帳號換成你的值，按 **Run**。如果帳號包含大寫字母，請先改成小寫再執行。

   ```sql
   insert into public.club_admin_logins (user_id, username)
   values ('00000000-0000-0000-0000-000000000000', 'clubadmin')
   on conflict (user_id) do update set username = excluded.username;
   ```

3. 在 Supabase 選 **Edge Functions → Deploy a new function → Via Editor**，函式名稱填 `admin-login`。用倉庫的 `index.ts` 完整內容取代範例再部署。到此函式的 **Details** 關閉 **Verify JWT with legacy secret**，讓尚未登入的人能送出帳號密碼。函式會向 Supabase Auth 驗證密碼。Supabase 專案金鑰由函式環境提供。 [函式原始碼](supabase/functions/admin-login/index.ts) · [Supabase 編輯器部署說明](https://supabase.com/docs/guides/functions/quickstart-dashboard)
4. 確認帳號已綁定、函式已部署，再合併 PR。GitHub Pages 完成部署後，用第 2 步設定的帳號和原本的密碼登入。

## 用 iPhone 部署

在 Safari 打開 GitHub 和 Supabase。若手機網頁省略管理選單，使用 Safari 網址列的頁面選單，選「要求桌面網站」。

1. **在 Supabase 建立 Free 專案。** 進入 **SQL Editor → New query**，貼上並執行下方 migration 檔的完整 SQL。先用測試帳號和虛構資料驗證。 [建表與權限 SQL](supabase/migrations/20261207000000_ledger.sql)
2. **建立指定管理員。** 在 Supabase 的 **Authentication → Providers → Email** 關閉公開註冊。到 **Authentication → Users → Add user** 建立電子郵件與密碼帳號，確認 Email 並複製該使用者 UUID。於 SQL Editor 執行以下指令，把全零 UUID 換成實際 UUID。需要撤銷時，從 `public.club_admins` 移除該 UUID。

   ```sql
   insert into public.club_admins (user_id)
   values ('00000000-0000-0000-0000-000000000000');
   ```

   接著依上面的「既有專案切換成帳號登入」執行帳號設定 migration、綁定帳號及部署登入函式。

3. **設定 GitHub 建置變數。** 在 Supabase 的 **Connect** 或 **Project Settings → API Keys** 複製專案 URL 與 `sb_publishable_` 開頭的 Publishable key。到 GitHub 倉庫 **Settings → Secrets and variables → Actions → Variables**，新增 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_PUBLISHABLE_KEY`。公開金鑰由前端使用，RLS 依登入帳號決定權限。管理員密碼、`sb_secret_` 或 service role 金鑰留在受控環境。
4. **啟用 Pages。** 到倉庫 **Settings → Pages**，在 **Build and deployment → Source** 選 **GitHub Actions**。保留現有倉庫可見性設定。若目前方案不供此倉庫使用 Pages，先與倉庫擁有者確認。
5. **確認並合併 PR。** PR 會先執行帳務、RLS 與手機瀏覽器測試。合併後 `main` 自動測試及部署。也可到 **Actions → 測試與部署 GitHub Pages → Run workflow** 從 `main` 重新執行。到 **Settings → Pages → Visit site** 開啟結果。 [部署流程檔](.github/workflows/pages.yml)
6. **用 iPhone 驗收。** 先確認登出後只顯示登入頁。管理員以測試資料驗證新增活動、共用帳戶及備份。用一個未加進白名單的 Supabase 測試帳號確認看不到帳務。Safari 點「分享 → 加入主畫面」。日後可從圖示開啟。重新整理或關閉頁面後需登入。

## 本機開發及測試

使用 Node.js 24 與 npm。示範模式的所有資料為虛構，修改保留在當前頁面，重新整理就還原。

```sh
npm ci
VITE_DEMO=true npm run dev
npm test
npx playwright-core install chromium
npm run test:browser
npm run build
```

本機連線測試可將 `.env.example` 複製為 `.env.local` 並填寫測試專案的公開設定。部署的 workflow 固定關閉示範模式。正式成品只經由管理員登入後讀取帳務。

- 帳務資料由單筆帶版本的文件儲存，避免活動、庫存與帳戶分開寫入造成部分成功。計算規則及工作簿驗證在瀏覽器執行，管理員可透過資料庫介面直接管理其資料。
- RLS 測試在 PGlite PostgreSQL 執行實際 migration，模擬 Supabase 登入角色及 JWT 識別。Playwright 用 iPhone 13 尺寸的 Chromium 測活動編輯、共用帳戶、Excel 往返及 PWA 外殼，並用模擬 API 驗證登入與寫入衝突。上線後仍須使用實際 Supabase 專案與 iPhone Safari 驗收。
- Service Worker 只快取靜態 App 外殼，登入憑證和帳務不寫入瀏覽器持久儲存。下載的 Excel 備份由管理員保管。
