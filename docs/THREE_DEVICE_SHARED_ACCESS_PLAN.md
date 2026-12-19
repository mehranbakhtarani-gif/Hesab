# سه‌دستگاهی‌کردن بیلیون حساب — طرح اجرایی

## دامنه قطعی
- فقط سه دستگاه مجاز: «موبایل مهران»، «موبایل احسان» و «لپ‌تاپ مغازه».
- هر سه دستگاه با یک رمز عبور مشترک وارد می‌شوند.
- هر سه نشست دسترسی مدیر کامل دارند؛ نقش‌های حسابرس، انباردار و حسابدار در این مدل ورود استفاده نمی‌شوند.
- داده‌های عملیاتی و مالی یک مجموعه مشترک‌اند و باید روی هر سه دستگاه یکسان دیده شوند.
- دستگاه‌ها شناسه و نام ثابت مستقل دارند تا رویدادها به دستگاه مبدأ نسبت داده شوند. با رمز مشترک، انتساب قطعی عمل به شخص ممکن نیست.
- هیچ دستگاه چهارم یا حساب کاربری جدیدی در محصول ایجاد نمی‌شود.

## وضعیت فعلی که باید جایگزین شود
- `src/data/storage.ts` تمام داده‌های اصلی را در `window.localStorage` نگه می‌دارد.
- `src/App.tsx` داده‌های دفتر روزنامه، فاکتور، خزانه، موجودی، طرف‌حساب‌ها، کدینگ، تنظیمات و گزارش‌ها را از localStorage بارگذاری می‌کند.
- localStorage بین مرورگرها و دستگاه‌ها مشترک نیست؛ بنابراین سه دستگاه فعلی سه نسخه جداگانه خواهند داشت.
- `server.ts` فعلی Express فقط health، نرخ ارز و مسیرهای هوش مصنوعی را ارائه می‌کند و پایگاه داده مشترک، نشست ورود و API داده‌های ERP ندارد.
- PWA فعلی روی GitHub Pages منتشر می‌شود؛ GitHub Pages میزبان API پویا یا پایگاه داده نیست. آدرس PWA می‌تواند رابط کاربری باقی بماند، اما API باید روی میزبان سروری جداگانه مستقر شود.
- صف آفلاین فعلی به‌تنهایی تضمین‌کننده همگام‌سازی چنددستگاهی یا حل تعارض امن نیست.

## معماری هدف
1. رابط PWA روی آدرس فعلی باقی می‌ماند.
2. یک API سروری HTTPS به‌عنوان تنها مسیر خواندن و نوشتن داده‌های مشترک ایجاد می‌شود.
3. یک پایگاه داده رابطه‌ای مرکزی منبع حقیقت داده‌ها خواهد بود.
4. رمز مشترک فقط در سرور بررسی می‌شود؛ مقدار خام رمز هرگز در مخزن، localStorage یا کد فرانت‌اند قرار نمی‌گیرد. سرور فقط hash مقاوم رمز را نگه می‌دارد، تلاش‌های ناموفق را محدود می‌کند و نشست امن با انقضا صادر می‌کند.
5. هر سه دستگاه در مرحله راه‌اندازی یک‌بار به یکی از سه شناسه ثابت دستگاه متصل می‌شوند. نام دستگاه صرفاً منشأ فنی عملیات است و اثبات هویت شخص نیست.
6. همه عملیات نوشتن سرور-محور، اعتبارسنجی‌شده و تراکنشی‌اند. هیچ تصمیم امنیتی به نقش یا مجوز ذخیره‌شده در localStorage متکی نخواهد بود.
7. همگام‌سازی تغییرات با نسخه رکورد/نسخه مجموعه و رویدادهای تغییر انجام می‌شود. تعارض ویرایش هم‌زمان باید صریح گزارش و حل شود؛ سیاست «آخرین نوشتن برنده است» برای اسناد مالی قابل قبول نیست.
8. رویدادهای حسابداری و سوابق ممیزی با شناسه دستگاه، زمان سرور، نوع عملیات و شناسه رکورد ثبت می‌شوند.

## مدل داده پیشنهادی
- `app_config`: شناسه مجموعه، نسخه طرح‌واره و وضعیت راه‌اندازی.
- `device_registry`: دقیقاً سه رکورد ثابت با شناسه‌های `mehran_mobile`، `ehsan_mobile` و `shop_laptop`، نام نمایشی، وضعیت فعال و زمان ثبت.
- `shared_auth`: hash رمز مشترک، تاریخ تغییر و تنظیمات محدودسازی تلاش ورود.
- `sessions`: نشست‌های فعال، دستگاه مربوط، انقضا و ابطال.
- `erp_records`: یا جداول دامنه‌ای مستقل برای اسناد/فاکتورها/موجودی/خزانه/کدینگ/طرف‌حساب‌ها و تنظیمات؛ ساختار نهایی باید با انواع موجود برنامه منطبق باشد و داده‌ها را در یک JSON بزرگ و غیرقابل‌اعتبارسنجی تجمیع نکند.
- `audit_events`: رویدادهای تغییرناپذیر با دستگاه مبدأ و خلاصه تغییر.
- `sync_cursors` و `record_versions`: پیگیری تغییرات و کنترل نسخه برای همگام‌سازی افزایشی و تشخیص تعارض.

## قواعد حیاتی داده و حسابداری
- عملیات چندبخشی مانند ثبت فاکتور، گردش موجودی و سند حسابداری باید در یک تراکنش اتمیک انجام شوند یا با الگوی outbox قابل بازیابی باشند.
- شماره سند/فاکتور باید در پایگاه داده با قید یکتا تولید شود؛ تولید شماره در مرورگر به‌تنهایی کافی نیست.
- برای اسناد قطعی، تغییرات اصلاحی باید به‌صورت عملیات حسابرسی‌پذیر ثبت شوند؛ بازنویسی خام و بی‌ردپا ممنوع است.
- حذف نرم/ابطال و قواعد دوره مالی قفل‌شده باید سمت سرور اعمال شوند.
- نسخه محلی تا زمان تأیید سرور «در انتظار همگام‌سازی» باقی می‌ماند و نباید موفقیت قطعی نشان دهد.
- پشتیبان‌گیری و بازیابی باید از پایگاه داده مرکزی و با آزمون بازیابی انجام شود.

## مراحل اجرا و معیار پذیرش
### مرحله ۱ — قرارداد و زیرساخت
- تثبیت قرارداد API، مدل داده، شناسه‌های سه دستگاه و راهبرد نسخه‌بندی.
- انتخاب میزبان API و پایگاه داده پس از تأیید مالک پروژه.
- معیار پذیرش: محیط آزمایشی جدا از داده واقعی، TLS، secret management و health check.

### مرحله ۲ — ورود سه دستگاه
- راه‌اندازی رمز مشترک با hash سمت سرور، محدودیت تلاش، انقضای نشست و خروج/ابطال نشست.
- ثبت فقط سه شناسه دستگاه مجاز؛ درخواست از دستگاه چهارم رد شود.
- معیار پذیرش: ورود موفق سه دستگاه، رد رمز نادرست و رد دستگاه ناشناس.

### مرحله ۳ — انتقال داده و API دامنه‌ها
- تعریف مهاجرت یک‌باره از نسخه محلی موجود؛ قبل از مهاجرت snapshot و تطبیق تعداد/جمع کنترل داده‌ها.
- انتقال تدریجی ماژول‌ها به API مشترک و حذف نوشتن مستقیم localStorage برای داده‌های مشترک.
- معیار پذیرش: هیچ ثبت موفقی بدون تأیید سرور نمایش داده نشود و داده‌ها در هر سه دستگاه یکسان باشند.

### مرحله ۴ — همگام‌سازی و تعارض
- انتشار تغییرات، دریافت تغییرات جدید، تشخیص نسخه قدیمی و صف آفلاین قابل بازیابی.
- معیار پذیرش: ویرایش هم‌زمان یک سند از دو دستگاه بدون overwrite خاموش؛ تعارض روشن و قابل رسیدگی باشد.

### مرحله ۵ — آزمون سه‌دستگاهی و انتشار
- آزمون سناریوهای فاکتور، سند حسابداری، دریافت/پرداخت، چک، موجودی، گزارش‌ها، قفل دوره، قطع اینترنت و بازیابی.
- تطبیق دفتر کل، تراز آزمایشی، موجودی و گردش خزانه بین سه دستگاه.
- انتشار فقط پس از موفقیت آزمون‌ها و تأیید پشتیبان‌گیری/بازیابی.

## مواردی که هنوز نباید انجام شوند
- رمز مشترک واقعی در کد یا مخزن ثبت نشود؛ مقدار رمز باید هنگام راه‌اندازی امن وارد secret store شود.
- هیچ پروژه/پایگاه داده ابری بدون انتخاب و اجازه صریح مالک ایجاد یا تغییر داده نشود.
- هیچ داده فعلی پاک یا به‌صورت خودکار به سرور منتقل نشود تا فرایند مهاجرت و تطبیق تأیید شود.
- `main` تغییر نکند؛ کار توسعه در `integration/main-compatible` انجام شود.


## Offline-first and Iran-network compatibility (supersedes server-required startup)

The application must remain usable without any external network. The browser/PWA local database is the primary runtime store; Supabase is an optional synchronization endpoint, not a startup dependency and not the source required to render the application.

- First use may continue in local-only mode without authentication or internet. Each selected device stores its own local data and device selection. The UI must clearly state that local-only data is not yet shared with the other devices.
- A successful online login activates the selected one of the three fixed device slots and enables optional synchronization. The first online login establishes the shared password once; subsequent devices use the same password.
- If the Supabase endpoint is blocked, unavailable, or international internet is disconnected, the app continues using local storage and its installed PWA cache. No write operation should wait for Supabase.
- Sync is opportunistic: retry only when a configured endpoint is reachable. Keep pending local changes until the server confirms receipt. Never show a change as synced merely because the device is online.
- The API base URL must be configurable at build time (VITE_SHARED_API_URL) so a domestic Iranian host or a server on the shop's local network can implement the same API contract. VITE_SHARED_PUBLISHABLE_KEY is optional/configurable for compatible deployments.
- GitHub Pages and Supabase are not assumed reachable during an international connectivity outage. For reliable first-time installation and sync inside Iran, a domestic PWA host and/or a local shop-LAN sync server is a separate deployment task.
- Local-only mode is not a replica of the shared workspace: each device sees its own previously stored data until sync is implemented and connectivity is available. Conflict resolution must preserve both versions and require an explicit choice; do not overwrite silently.
- The three fixed device choices remain exactly `mehran_mobile`, `ehsan_mobile`, and `shop_laptop`; no fourth slot, invitations, or user creation flow is allowed.

## Supabase history retention (2026-12-18)

- Keep only the 10 most recent synchronized operations in `hesab_operation_receipts` and their corresponding `hesab_change_events`.
- Keep only the 10 most recent diagnostic audit events in `hesab_audit_events`.
- Never prune the current materialized business state in `hesab_records`.
- When a device cursor is older than retained change history, the API responds with `reset_required: true` and a current snapshot. The client must apply that snapshot before advancing its cursor.
- Cloud backup snapshots are not currently stored in Supabase; the current backup/export path remains local. If cloud backups are introduced, retain at most 10 snapshots separately.

## Secure workspace provisioning (2026-12-18)

- The public PWA login endpoint supports ordinary password authentication only. It must never automatically invoke the first-run `setup` action.
- The one-time bootstrap token is an operator-side secret, checked against both the Edge Function secret `HESAB_BOOTSTRAP_TOKEN` and the one-time hash stored in the workspace configuration. It must never be embedded in the frontend bundle, browser storage, or a user-facing URL.
- The login client now treats `SETUP_REQUIRED` as a provisioning state and displays an explanatory error instead of attempting an unauthenticated setup call.
- The currently connected Hesab Supabase workspace has already completed its one-time setup. Existing configured workspace logins are unaffected by this change.
- A repeatable, operator-controlled provisioning procedure for creating a brand-new Supabase workspace is not yet automated. Do not describe a fresh workspace as self-service ready until that procedure and its secret-injection steps are implemented and tested.

## Supabase privilege verification (2026-12-18)

- Live project `uqoswufsvvpgmlsktwpp` was checked after the bootstrap/login changes.
- All ten `hesab_*` application tables have RLS enabled. No table privileges are granted to `PUBLIC`, `anon`, or `authenticated`; the PWA accesses data only through the Edge Function using its server-side service role.
- All eight `hesab_*` database functions checked deny EXECUTE to `anon` and `authenticated`; EXECUTE is granted to `service_role`.
- Supabase's `rls_enabled_no_policy` advisor still reports ten informational findings because these tables intentionally have no client-facing RLS policies. The absence of table grants is part of the service-role-only access design; re-check grants and function privileges whenever new tables or RPCs are added.
- Live workspace state at verification: setup complete, bootstrap hash cleared, exactly three active device slots, one active session (`mehran_mobile`), and zero shared business records, operation receipts, change events, or conflicts. This confirms infrastructure readiness only—not successful cross-device synchronization.



## وضعیت اجرای فعلی — ۲۰۲۶/۱۲/۱۹

- فضای کاری اختصاصی Hesab در Supabase آماده شده و Edge Function و migrationهای دستگاه/رسید عملیات مستقر هستند.
- سه شناسه مجاز فعلی: `mehran_mobile`، `ehsan_mobile` و `shop_laptop`. فقط نشست `mehran_mobile` قبلاً فعال مشاهده شده است؛ این وضعیت به معنی آزمون سه‌دستگاهی نیست.
- تعداد رکوردهای تجاری مشترک، operation receiptها، change eventها و تعارض‌ها در آخرین بررسی صفر بوده است؛ بنابراین همگام‌سازی واقعی داده بین دستگاه‌ها اثبات نشده است.
- مسیر محلی/آفلاین PWA و بازیابی outbox تست خودکار دارد و برای شروع به Supabase نیازمند نیست.
- میزبان API داخلی فروشگاه یا میزبان داخلی/ملی هنوز پیکربندی نشده است. در صورت قطع اینترنت بین‌المللی، نصب اولیه و همگام‌سازی مشترک از طریق آدرس عمومی تضمین نمی‌شود.
- آزمون سه‌دستگاهی بنا به درخواست مالک صراحتاً به تعویق افتاده است؛ تا دریافت اجازه و اجرای سناریوهای تبادل/تعارض روی هر سه دستگاه، نباید قابلیت sync سه‌دستگاهی تأییدشده اعلام شود.
- قبل از پذیرش نهایی باید یک سرور LAN یا میزبان داخلی با TLS/شبکه امن، API سازگار، پشتیبان‌گیری و آزمون بازیابی مستقل آماده شود. راه‌اندازی واقعی روی شبکه فروشگاه از محیط توسعه ابری قابل انجام نیست.
