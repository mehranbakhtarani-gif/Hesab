# قرارداد و طرح پیاده‌سازی Backend همگام‌سازی محلی Hesab

## هدف و مرز
این سند مشخصات لازم برای جایگزینی Supabase با سرویس canonical داخل شبکه فروشگاه است. سرویس باید قرارداد `src/data/sharedSync.ts` را پیاده کند؛ relay موجود در `/api/mesh/*` جایگزین آن نیست. تا زمان پیاده‌سازی و پذیرش عملی، داده‌های هر مرورگر مستقل‌اند و اجرای PWA روی LAN به معنی اشتراک داده حسابداری نیست.

## قرارداد HTTP
تمام درخواست‌ها POST به یک endpoint ثابت مانند `/api/shared` با JSON هستند. کلاینت `Content-Type: application/json` و در صورت نیاز `apikey` می‌فرستد؛ نشست معتبر در `Authorization: Bearer <session_token>` قرار می‌گیرد.

| action | payload | پاسخ |
|---|---|---|
| `setup` | `device_id,password,bootstrap_token` | `session_token,expires_at,device_id,device_label` |
| `login` | `device_id,password` | همان پاسخ setup |
| `snapshot` | خالی | `records,latest_event_id` |
| `pull` | `cursor` | `changes,cursor,has_more,reset_required,records?` |
| `apply` | `operation_id,changes[]` | `result.status,operation_id,records[]`؛ تعارض با HTTP 409 و `conflict` |
| `logout` | خالی | `success:true` |

هر change شامل `record_key,expected_version,data,deleted?` است. سقف فعلی قرارداد ۱۰۰ تغییر در هر batch است. body محدود و فقط کلیدهای مجاز `SHARED_RECORD_KEYS` پذیرفته شوند. کلیدها باید بین کلاینت، SQL و backend با آزمون تطبیقی همگام بمانند.

## الزامات تراکنشی و داده‌ای
1. **Canonical records:** برای هر `record_key` یک رکورد جاری با JSON data، نسخه افزایشی، دستگاه نویسنده، زمان تغییر و tombstone حذف.
2. **Atomic batch:** همه کلیدهای batch به ترتیب قطعی قفل شوند؛ تمام `expected_version`ها اعتبارسنجی شوند؛ سپس رکوردها و eventها در یک تراکنش نوشته شوند. یک conflict باید کل batch را بدون write جزئی متوقف کند.
3. **Idempotency:** `operation_id` به دستگاه مبدأ و hash محتوای canonical درخواست متصل شود. تکرار همان شناسه و همان payload همان نتیجه را بدهد؛ همان شناسه با payload متفاوت رد شود.
4. **Append-only events:** هر تغییر پذیرفته‌شده event با شناسه ترتیبی، نسخه رکورد، نوع upsert/delete و payload تولید کند. cursor پس از دریافت کامل صفحه جلو برود.
5. **Conflict:** تعارض باید کلید، نسخه مورد انتظار و نسخه واقعی را برگرداند؛ مقدار محلی در outbox/conflict محفوظ بماند و last-write-wins خودکار روی داده مالی ممنوع باشد.
6. **Snapshot recovery:** اگر cursor از تاریخچه نگهداری‌شده عقب‌تر بود، snapshot کامل و نشانگر جدید برگردد؛ کلاینت از planner غیرمخرب استفاده کند.
7. **Durability:** رکورد canonical، event، operation receipt و audit مرتبط در یک تراکنش commit شوند. فایل spool relay منبع حقیقت داده مالی نیست.
8. **Backup/restore:** backup زمان‌بندی‌شده پایگاه داده، آزمون restore و ثبت آخرین backup موفق الزامی است. pruning باید با cursor و retry سازگار باشد؛ عملیات در حال retry نباید بی‌صدا از بین برود.

## امنیت
- رمز workspace با scrypt/Argon2 و salt یکتا؛ bootstrap secret فقط در سرور و یک‌بارمصرف.
- نشست تصادفی با hash در DB، expiry، revocation، rate limit و مقایسه constant-time.
- هر درخواست باید فعال بودن دستگاه و revoke نشدن نشست را کنترل کند.
- شناسه دستگاه به‌تنهایی عامل احراز هویت نیست.
- محدودیت اندازه body، اعتبارسنجی schema، سقف batch و timeout.
- HTTPS با CA محلی مورد اعتماد؛ هیچ database credential در PWA قرار نگیرد.
- CORS فقط برای hostname واقعی LAN؛ allow-all ممنوع.
- لاگ‌ها نباید رمز، bootstrap token، bearer token یا payload کامل اسناد مالی را ثبت کنند.
- اگر چند مرورگر هم‌زمان برای یک device slot لازم است، سیاست نشست باید چند نشست مستقل را پشتیبانی کند؛ رفتار فعلی Supabase در login جدید، نشست قبلی همان slot را revoke می‌کند.

## یافته‌های تطبیقی از Supabase فعلی
- کلاینت شش action بالا را مصرف می‌کند و local-first outbox را پس از bootstrap فعال می‌کند.
- Edge Function از `hesab_apply_record_batch` برای batch اتمیک و optimistic concurrency استفاده می‌کند.
- migration فعلی تاریخچه operation receipt و change event را به ۱۰ عملیات اخیر محدود می‌کند؛ برای retry طولانی‌مدت یا دستگاهی که مدت زیادی آفلاین بوده باید snapshot recovery پیش از pruning اثبات شود.
- receipt به device ID متصل است، اما برای تضمین سخت idempotency باید hash payload نیز ذخیره شود؛ صرف operation_id کافی نیست.
- کلاینت در هر cycle حداکثر ۲۰ صفحه pull می‌خواند و هر صفحه حداکثر ۵۰۰ event است؛ backlog بزرگ نیازمند آزمون continuation است.
- Express LAN فعلی فقط mesh relay و APIهای جانبی دارد؛ endpoint مشترک ERP، پایگاه داده تراکنشی و احراز هویت workspace ندارد.
- `VITE_SHARED_API_URL` فقط مقصد را عوض می‌کند و adapter ناسازگار را سازگار نمی‌کند.

## توالی اجرا
1. افزودن persistence تراکنشی پایدار (ترجیحاً PostgreSQL در Compose) و migrationهای مستقل LAN.
2. پیاده‌سازی endpoint adapter با همین JSON contract، بدون تغییر رفتار کلاینت.
3. تست integration برای setup/login/logout، atomicity، replay، payload mismatch، conflict، tombstone، pagination، cursor reset، restart و backup/restore.
4. افزودن CI برای اجرای DB و contract tests واقعی.
5. اتصال PWA با `VITE_SHARED_API_URL` فقط پس از عبور contract suite.
6. نصب آزمایشی روی میزبان LAN و سه دستگاه؛ تست قطع اینترنت خارجی، restart میزبان، هم‌زمانی نوشتن، تعارض، backup و restore.
7. تطبیق شمار اسناد، مانده‌ها، موجودی، FIFO و دفتر کل پیش از اعلام آمادگی.

## معیار پذیرش
- batch چندرکوردی با یک نسخه متعارض هیچ write جزئی باقی نگذارد.
- replay همان operation_id و payload دوباره اثر مالی نداشته باشد؛ payload متفاوت با همان شناسه رد شود.
- دو دستگاه که هم‌زمان یک نسخه را ویرایش می‌کنند دقیقاً یک conflict قابل حل داشته باشند و داده بازنده محفوظ بماند.
- قطع شبکه قبل/بعد از commit، retry امن و بدون دوباره‌کاری مالی داشته باشد.
- pull با بیش از ۵۰۰ و بیش از ۱۰٬۰۰۰ event بدون پرش cursor کامل شود.
- tombstone و snapshot reset هیچ رکورد pending محلی را بی‌صدا حذف نکند.
- بعد از restart، رکوردها، receiptها، eventها و نشست‌ها مطابق سیاست بازیابی باقی بمانند.
- سه دستگاه واقعی روی LAN در قطع اینترنت خارجی داده یکسان بخوانند و تغییرات را با conflict صحیح همگام کنند.

**وضعیت:** این سند مشخصات طراحی است، نه ادعای پیاده‌سازی. تا تکمیل مراحل بالا، اشتراک canonical داده مالی در LAN آماده بهره‌برداری نیست.
