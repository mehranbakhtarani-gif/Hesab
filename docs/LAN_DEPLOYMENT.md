# استقرار محلی PWA حساب روی شبکه فروشگاه (LAN)

این بسته در حال توسعه برای میزبانی PWA، relay و پایگاه داده مشترک روی یک سرور داخل شبکه است. بخش زیرساخت PostgreSQL 16 و PostgREST خصوصی اضافه شده است؛ API دامنه‌ای مشترک هنوز در حال پیاده‌سازی است.

## مرز وضعیت فعلی

- PostgreSQL 16 با volume پایدار به Compose اضافه شده است.
- PostgREST فقط در شبکه داخلی Docker در دسترس است و پورت میزبان ندارد.
- migration runner فایل‌های SQL موجود را به ترتیب نام اجرا می‌کند، checksum هر migration را ثبت می‌کند و تغییر فایل migration اجراشده را متوقف می‌کند.
- bootstrap token از متغیر محیطی سرور به صورت SHA-256 در تنظیمات workspace ثبت می‌شود؛ مقدار خام آن به مرورگر ارسال نمی‌شود.
- Express هنوز adapter کامل قرارداد shared-sync را ندارد؛ بنابراین این نسخه هنوز همگام‌سازی canonical اسناد مالی بین دستگاه‌ها را تأیید نمی‌کند.
- mesh relay فعلی جایگزین تراکنش پایگاه داده، کنترل نسخه اسناد مالی یا همگام‌سازی ERP نیست.

## پیش‌نیازها

- یک رایانه/سرور فروشگاه با Docker Engine و Docker Compose plugin.
- IP ثابت یا DHCP reservation در LAN.
- یک نام محلی مثل `hesab.lan` که روی هر سه دستگاه به IP میزبان resolve شود.
- دسترسی مدیر برای نصب گواهی CA محلی Caddy روی هر دستگاه.
- پورت TCP 443 در LAN به میزبان باز باشد. UDP 443 برای HTTP/3 اختیاری است.

## راه‌اندازی آزمایشی زیرساخت

1. مخزن را روی میزبان فروشگاه دریافت کنید و به شاخه/نسخه مورد تأیید checkout کنید.
2. فایل نمونه را کپی کنید: `cp .env.lan.example .env.lan`.
3. تمام placeholderها را با secretهای مستقل و تصادفی جایگزین کنید. برای هر secret از مقدار جداگانه استفاده کنید؛ `PGRST_AUTHENTICATOR_PASSWORD` باید فقط از حروف، عدد، خط تیره و underscore تشکیل شود.
4. `HESAB_HOSTNAME` را به نام DNS واقعی LAN تغییر دهید.
5. اجرا کنید:
   `docker compose --env-file .env.lan -f docker-compose.lan.yml up --build -d`
6. وضعیت سرویس‌ها را بررسی کنید:
   `docker compose --env-file .env.lan -f docker-compose.lan.yml ps`
7. سلامت برنامه را از مسیر `https://hesab.lan/api/health` بررسی کنید.
8. گواهی ریشه Caddy را فقط از میزبان مورد اعتماد دریافت و fingerprint آن را از مسیر امن دیگری تطبیق دهید؛ سپس CA را روی هر دستگاه به‌عنوان گواهی ریشه مورد اعتماد نصب کنید.
9. نام میزبان را روی DNS روتر یا فایل hosts هر دستگاه به IP میزبان نگاشت کنید.

**هشدار:** تا زمانی که adapter سرور و آزمون‌های PostgreSQL/Playwright تکمیل نشده‌اند، این Compose فقط زیرساخت پایگاه داده را فراهم می‌کند؛ ورود مشترک و sync مالی هنوز آماده نیست. پورت‌های 5432 و 3001 را روی LAN یا اینترنت منتشر نکنید.

## داده و پشتیبان‌گیری

- volume `hesab-postgres` داده canonical PostgreSQL را نگه می‌دارد.
- volume `hesab-data` فایل صف mesh را در `/data/mesh-spool.json` نگه می‌دارد.
- volumeهای Docker را حذف نکنید. `docker compose down -v` همه volumeهای داده و گواهی Caddy را حذف می‌کند.
- پشتیبان‌گیری با `sh deploy/lan/backup.sh` یک آرشیو custom-format از PostgreSQL می‌سازد، فهرست آرشیو را اعتبارسنجی می‌کند و فایل SHA-256 کنار آن می‌نویسد.
- بازیابی مخرب است و فقط با تأیید صریح اجرا می‌شود: `HESAB_RESTORE_CONFIRM=YES sh deploy/lan/restore.sh backups/hesab-file.dump`. اسکریپت checksum و آرشیو را بررسی می‌کند، سرویس‌های نویسنده را متوقف می‌کند، قبل از بازیابی یک safety backup می‌سازد، دیتابیس را restore می‌کند، migrationهای جدید را reconcile می‌کند و سلامت API را می‌سنجد.
- فایل‌های backup و checksum در پوشه `backups/` قرار می‌گیرند و در Git نادیده گرفته می‌شوند. فایل `.env.lan` و کلیدهایش را همراه backup به‌صورت ناامن جابه‌جا نکنید.

## محدودیت‌های امنیتی و عملیاتی

- این پیکربندی فقط برای LAN مورد اعتماد است؛ پورت 443 را روی اینترنت عمومی expose نکنید.
- رمزها و توکن‌ها را در مخزن یا فایل‌های version-control شده قرار ندهید.
- CA محلی باید با fingerprint معتبر و از کانال امن به دستگاه‌ها منتقل شود.
- Gemini و نرخ ارز زنده به اینترنت خارجی نیاز دارند؛ قابلیت‌های محلی حسابداری نباید به آن‌ها وابسته باشند.

## معیار پذیرش

تا زمانی که API مشترک، احراز هویت، batch اتمیک، idempotency، pull/snapshot، backup/restore و همگرایی سه دستگاه در LAN بدون اینترنت آزمون نشده‌اند، این بسته «آماده بهره‌برداری» محسوب نمی‌شود.

## چرخش secretها

مقادیر فایل `.env.lan` باید به‌عنوان secretهای پایدار نصب نگهداری شوند. تغییر `PGRST_AUTHENTICATOR_PASSWORD` روی volume موجود به‌تنهایی نقش PostgreSQL را تغییر نمی‌دهد؛ چرخش آن نیازمند تغییر هماهنگ password نقش `authenticator` و تنظیم PostgREST است. تغییر `PGRST_JWT_SECRET` باید هم‌زمان در PostgREST و Express انجام شود و همه نشست‌های API را از کار می‌اندازد تا کاربران دوباره وارد شوند. تغییر `HESAB_SESSION_SIGNING_SECRET` نیز نشست‌های فعال را نامعتبر می‌کند. پیش از هر چرخش، backup معتبر بگیرید.
