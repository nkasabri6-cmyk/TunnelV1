# TUNNEL — ארכיטקטורה

> מסמך חי. עודכן: דצמבר 2026 (שלב 0 — יסודות).

## 1. עקרונות

1. **מערכת אחת, תשתית משותפת.** אתר ציבורי, מרקטפלייס, סביבות עבודה לעסקים, Super Admin ופורטלים — כולם אפליקציה אחת ובסיס נתונים אחד, עם מנועים משותפים.
2. **Multi-Tenant אמיתי.** כל טבלה של עסק נושאת `org_id`, ומוגנת ב-Row Level Security ב-Postgres. ההרשאות נאכפות בבסיס הנתונים — לא רק בממשק.
3. **כתיבה רגישה רק דרך RPC.** חברות, הזמנות, שינוי תפקידים, בקשות ספק ואישורים עוברים בפונקציות `security definer` שבודקות הרשאה, כותבות Audit Log ומחזירות שגיאה מוגדרת. אין policy של INSERT/UPDATE ישיר על `memberships`.
4. **אין נתונים מזויפים.** אין מסכים שמציגים יכולת שלא קיימת. מודול שלא נבנה לא מופיע בתפריט; מוצג רק כ"מתוכנן".
5. **אפס עלויות AI על TUNNEL.** אין מנוע AI פנימי. החיבור ל-Claude / ChatGPT יהיה דרך שרת MCP ו-API של TUNNEL, כשהמשתמש מביא את החשבון/המפתח שלו.

## 2. סטאק

| שכבה | בחירה | למה |
|---|---|---|
| Web | Next.js 16 (App Router, Server Components, Server Actions) | SSR מהיר ל-SEO במרקטפלייס, קוד אחד לשרת וללקוח |
| שפות | next-intl 4 — `he` (ברירת מחדל, בלי קידומת), `/ar`, `/en` | RTL מלא ל-he/ar, LTR ל-en |
| עיצוב | Tailwind CSS 4 + design tokens ב-`src/app/globals.css` | Design System אחד |
| DB / Auth / Storage / Realtime | Supabase (Postgres 17) | RLS, Auth, Storage פרטי עם Signed URLs, Realtime לצ׳אט |
| Hosting | Vercel | Preview לכל branch, Production מ-`main` |
| Mobile (שלב הבא) | Expo / React Native מול אותו Supabase ואותו API | אפליקציית לקוחות iOS/Android |

## 3. מודל נתונים — שלב 0 (קיים)

```
auth.users ──1:1── profiles (locale, platform_role)
                      │
                      └──< memberships >── organizations (slug, business_types[], status, vendor_status)
                               │                 │
                          org_roles ────────────┘   (תפקידי מערכת + תפקידים מותאמים, permissions[])
                               │
                          invitations (token, expires_at)

categories (עץ, he/ar/en, offering_kind)      vendor_applications (org → status, review_note)
commission_rules (global/category/vendor, bps) terms_versions / terms_acceptances
feature_flags                                  audit_logs (append-only)
permissions / role_templates (קטלוג)
```

### הרשאות
- **תפקידי פלטפורמה** (`profiles.platform_role`): `super_admin`, `admin`, `support`, `finance`, `moderator`. נקבעים רק ע״י super_admin או בצד השרת.
- **תפקידי עסק** (`org_roles`): 10 תפקידי מערכת לכל עסק (בעלים, מנהל, מכירות, כספים, מעצב, מנהל פרויקטים, מנהל סושיאל, ייצור, שירות לקוחות, עובד חיצוני) + תפקידים מותאמים.
- **הרשאות** (`permissions`): 22 מפתחות כמו `finance.view`, `members.manage`. הפונקציה `has_org_permission(org, perm)` היא מקור האמת, ונקראת מתוך כל policy.
- דוגמה מהבריף: מעצב רואה את הפרויקטים שלו (`projects.view`) ולא רואה רווחיות (`finance.view`) — נבדק בטסט.

### עמלות
`resolve_commission_bps(vendor, category, at)` — סדר עדיפויות: הסכם ספק → קטגוריה (כולל קטגוריית־אב) → ברירת מחדל. ברירת מחדל: 1000bps = 10%. העמלה חלה רק על עסקאות מרקטפלייס — עבודות שהעסק מנהל בעצמו לא עוברות דרך מנוע העמלות בכלל.

## 4. מנועים מתוכננים (לפי סדר תלויות)

| # | מנוע | תלוי ב | טבלאות עיקריות |
|---|---|---|---|
| 1 | **Catalog / Offering Engine** | קטגוריות | `offering_types` (סכמת מאפיינים JSON לכל סוג), `offerings`, `offering_variants`, `price_rules` |
| 2 | **Pricing Engine** (כולל Print) | 1 | `price_rules` (יחידה / מ״ר / מדרגות / נוסחה / עלות הכנה), `option_constraints` (שילובים אסורים), lead times |
| 3 | **Brief Engine** | 1 | `brief_templates` (שאלות דינמיות לפי שירות + שאלות ספק), `briefs` (טיוטה/הוגש) |
| 4 | **Order & Quote Engine** | 1–3 | `orders`, `order_items` (פיצול לפי ספק), `quotes`, `quote_requests` (בקשה פתוחה לכמה ספקים), `milestones` |
| 5 | **Files & Proofing** | 4 | Storage פרטי, `files`, `file_versions`, `proof_checks` (מידות/רזולוציה/Bleed/פונטים), `approvals` |
| 6 | **Payments & Ledger** | 4 + ספק סליקה | `payments`, `ledger_entries` (double-entry), `payouts`, `refunds` |
| 7 | **Messaging** | 4 | `conversations` (לכל הזמנה/פרויקט), `messages`, Supabase Realtime |
| 8 | **Projects & Tasks** | tenancy | `projects`, `tasks`, `project_members` (כולל ספקים חיצוניים), `deliverables` |
| 9 | **CRM** | tenancy | `contacts`, `leads`, `pipelines` |
| 10 | **Social Manager** | OAuth לכל רשת | `social_accounts` (טוקנים מוצפנים ב-Vault), `posts`, `post_targets`, `publish_jobs` |
| 11 | **Reviews & Trust** | 4 | `reviews` רק מעסקה שהושלמה, `review_reports` |
| 12 | **Support & Disputes** | 4 | `tickets`, `disputes`, `evidence` |
| 13 | **Integrations Hub + MCP** | הכול | `integrations` (סטטוס רק אחרי בדיקה אמיתית), `api_tokens`, שרת MCP |

## 5. אבטחה

- RLS על כל טבלה ב-`public`; הרשאות EXECUTE מינימליות לפונקציות (migration 000004).
- טסט בידוד Multi-Tenant: `supabase/tests/tenancy_isolation.sql` — 28 בדיקות (רץ בטרנזקציה שמתבטלת).
- Security headers (HSTS, X-Frame-Options, nosniff), אין `X-Powered-By`.
- הפניות אחרי התחברות רק לנתיבים יחסיים (מניעת open redirect).
- `auth.getUser()` בשרת (לא `getSession`), רענון session ב-`src/proxy.ts`.
- 404 (ולא 403) לסביבת עבודה של עסק אחר — לא חושפים שה-slug קיים.

## 6. סביבות

| סביבה | Supabase | Vercel |
|---|---|---|
| Development | פרויקט Supabase נוכחי (`bqbogbirvppkwcsmoqua`) | `next dev` |
| Staging | **לפתוח** פרויקט Supabase נפרד | Preview deployments |
| Production | **לפתוח** פרויקט Supabase נפרד (Pro, גיבוי PITR) | `main` |

המיגרציות ב-`supabase/migrations` הן מקור האמת; מריצים אותן לפי הסדר על כל סביבה.
