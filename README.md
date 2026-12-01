# TUNNEL — Everything Marketing. One Platform.

מרקטפלייס, רשת מקצועית ומערכת ניהול לעולם השיווק, הפרסום, הדפוס והקריאייטיב בישראל.
עברית (ברירת מחדל) · العربية · English.

- ✅ [מסמך התקדמות](docs/PROGRESS.md) · 📐 [ארכיטקטורה](docs/ARCHITECTURE.md) · 🔎 [מחקר והחלטות](docs/RESEARCH.md) · 🗺️ [PRD ותוכנית פיתוח](docs/ROADMAP.md)

## מה עובד היום (שלב 0)
אתר ציבורי + קטלוג (18 תחומים / 103 תתי-תחומים) + חיפוש · התחברות אחת · סביבות עבודה מרובות לכל משתמש · צוות, תפקידים והרשאות · הזמנת עובדים · בקשת ספק ואישור ע״י TUNNEL · מנוע עמלות · Feature Flags · Super Admin.

## הרצה מקומית
```bash
npm install
cp .env.example .env.local   # ממלאים URL ו-publishable key של Supabase
npm run dev                  # http://localhost:3000
npm test                     # unit tests
npm run lint                 # typecheck
```

## בסיס נתונים
מיגרציות: `supabase/migrations` (לפי סדר). להחלה על פרויקט חדש:
```bash
npx supabase link --project-ref <ref>
npx supabase db push
```
טסטי בסיס נתונים (108 בדיקות): `PGHOST=... PGPORT=... scripts/db-test.sh` בונה מסד נקי מהמיגרציות ומריץ את כל `supabase/tests/*.sql` (כל טסט מסתיים ב-rollback). רץ גם ב-GitHub Actions בכל push.

קטגוריות: עורכים את `scripts/categories.py` ומריצים `python3 scripts/categories.py` ליצירת מיגרציית ה-seed.

## מנהל ראשי
המייל `nkasabri6@gmail.com` מקבל `super_admin` אוטומטית בהרשמה (טבלת `platform_admin_bootstrap`). מנהלים נוספים: super_admin מעדכן `profiles.platform_role`.

## פריסה
Vercel מחובר ל-`main`. משתני סביבה: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`.
ב-Supabase → Authentication → URL Configuration: להגדיר Site URL לכתובת האתר, ולהוסיף `https://<domain>/auth/confirm` ל-Redirect URLs.

## גיבוי ושחזור
- Free: גיבוי יומי של Supabase (7 ימים). Production: Pro + Point-in-Time Recovery.
- סכמה מלאה ב-git (מיגרציות) — אפשר לבנות סביבה מאפס.
- ייצוא ידני: `npx supabase db dump -f backup.sql --data-only`.

## מבנה
```
src/app/[locale]/        דפים (ציבורי, auth, app/[org], admin)
src/lib/actions/         Server Actions (כל כתיבה עוברת RPC/RLS)
src/lib/domain/          ולידציה, מודולים, טיוטות משפטיות (טהור, עם טסטים)
src/messages/            he / ar / en
supabase/migrations/     סכמה, RLS, פונקציות, seed
supabase/tests/          טסטי אבטחה
```
