# מפת מסכים — TUNNEL

נוצר אוטומטית מ-`src/app` (165 מסכים). כל מסך זמין בעברית (ללא קידומת), בערבית (`/ar`) ובאנגלית (`/en`).
להרצה מחדש: `python3 scripts/screen-map.py`.

## Super Admin / צוות TUNNEL

**מי נכנס:** צוות TUNNEL לפי תפקיד (super_admin / admin / support / finance / moderator)

| נתיב | תיאור |
|---|---|
| `/admin/access` | — |
| `/admin/applications/[id]` | — |
| `/admin/applications` | Business Applications center: every business that asked to join, by status. |
| `/admin/audit` | The security and actions log: who did what, when, and why (for staff access). |
| `/admin/businesses/[id]` | A business seen by staff — only after a reason was logged (valid for an hour). |
| `/admin/businesses` | — |
| `/admin/categories` | Categories and sub-categories in three languages; a hidden category stops showing in the marketplace. |
| `/admin/commissions` | — |
| `/admin/content` | Site content: banners on the home and category pages, and landing pages (solutions, business types, promotions). |
| `/admin/content/pages/[id]` | Landing page editor: texts in three languages and the blocks shown on the page. |
| `/admin/disputes` | TUNNEL finance: decide disputes. A refund goes through the normal refund path; a rejection needs a written reason. |
| `/admin/email/[key]` | One template: content in three languages, live preview, versions, test send, on/off. |
| `/admin/email` | — |
| `/admin/flags` | — |
| `/admin/integrations` | Super Admin: platform-level connections and their real state. |
| `/admin/orders/[id]` | One order seen by staff: items, brief, files list and history — after a logged reason. |
| `/admin/orders` | Every marketplace order on the platform (numbers and amounts only; details need a logged reason). |
| `/admin/outdoor` | Super Admin oversight of TUNNEL Outdoor: companies, inventory, campaigns, GMV and the 10% commission. |
| `/admin` | — |
| `/admin/payouts` | TUNNEL finance: balances per business, payouts to create and to mark as transferred. |
| `/admin/reports` | Moderation queue: reports from people about work, comments, reviews, products, businesses and conversations. |
| `/admin/revenue` | Marketplace transactions and TUNNEL's commission, computed from real orders (staff can read all orders under RLS). |
| `/admin/reviews` | — |
| `/admin/stores` | Super Admin store quality center: every live store, weakest first, with what each one is missing. |
| `/admin/support/[id]` | — |
| `/admin/support` | — |
| `/admin/terms` | Legal documents: which version is current, and publishing a new one (people accept per version). |
| `/admin/users` | People: customers, business owners and TUNNEL staff. Admins suspend; super admins set staff roles. |
| `/admin/vendors` | — |

## סביבת עבודה של עסק

**מי נכנס:** חברי העסק לפי הרשאות התפקיד

| נתיב | תיאור |
|---|---|
| `/app/[org]/approvals` | Internal approvals: anyone in the business asks; owners and roles allowed to decide approve or reject with a reason. |
| `/app/[org]/automations` | Automations: ready-made rules a business turns on and tunes; the daily run (and new orders) carry them out. |
| `/app/[org]/brand` | Brand center: the workspace's own brand(s) and, for agencies, each client's brand — colors, fonts, voice, guidelines and files. |
| `/app/[org]/catalog/[id]` | — |
| `/app/[org]/catalog` | — |
| `/app/[org]/clients/[id]/contracts` | — |
| `/app/[org]/clients/[id]` | — |
| `/app/[org]/clients/[id]/plans` | — |
| `/app/[org]/clients/[id]/report` | — |
| `/app/[org]/clients/contracts` | — |
| `/app/[org]/clients/forms` | Lead forms, tracked links and what each source brought in. |
| `/app/[org]/clients/new` | — |
| `/app/[org]/clients` | — |
| `/app/[org]/clients/pipeline` | — |
| `/app/[org]/documents/[id]` | — |
| `/app/[org]/documents/[id]/print` | — |
| `/app/[org]/documents/new` | — |
| `/app/[org]/documents` | — |
| `/app/[org]/finance/bills` | — |
| `/app/[org]/finance/budget` | — |
| `/app/[org]/finance/cashflow` | — |
| `/app/[org]/finance` | — |
| `/app/[org]/finance/receivables` | — |
| `/app/[org]/finance/recurring` | — |
| `/app/[org]/finance/reports` | — |
| `/app/[org]/finance/settlements` | The business's ledger with TUNNEL: paid orders, commission, what's ready for payout, and payouts. |
| `/app/[org]/integrations/[key]` | One integration: what it does, value, requirements, steps, real status, and (for AI) keys, approvals and calls. |
| `/app/[org]/integrations` | Integration Center: what can be connected, what it gives, and the real state of each connection. |
| `/app/[org]/media-kit` | Influencer / creator media kit editor. |
| `/app/[org]/messages/[id]` | — |
| `/app/[org]/messages` | — |
| `/app/[org]/onboarding` | Business onboarding: a checklist computed from real data (nothing is ticked by hand). * The store goes public only after TUNNEL reviews it — |
| `/app/[org]/operations/job/[id]` | One job: details, crew, equipment and materials (no double-booking), and time logged on it. |
| `/app/[org]/operations/job/new` | — |
| `/app/[org]/operations` | Operations: a week of jobs, equipment and materials with stock, team workload, and my time log. |
| `/app/[org]/orders/[id]` | — |
| `/app/[org]/orders` | — |
| `/app/[org]/outdoor/[site]` | One site: details and prices, its calendar (12 weeks), every booking, manual bookings/blocks, faults. |
| `/app/[org]/outdoor/calendar` | Occupancy calendar: every site × the next 16 weeks. Full, partly booked (screens) or free. |
| `/app/[org]/outdoor/import` | — |
| `/app/[org]/outdoor/issues` | Maintenance and faults, for managers and the field crew (installers see what is assigned to them first). |
| `/app/[org]/outdoor/landowners` | Landowners, lease contracts, permits and the rent schedule (records of payments made outside TUNNEL). |
| `/app/[org]/outdoor/new` | — |
| `/app/[org]/outdoor` | Outdoor company: inventory on a map and in a table, today's occupancy and what needs attention. |
| `/app/[org]/outdoor/pricing` | Pricing rules: seasons, holidays, longer bookings and several sites. Customers see the effect in every price. |
| `/app/[org]/outdoor/proofs` | Installation photos from the field: a manager checks each one (site, kind) and approves it before the customer sees it. * Rejected photos st |
| `/app/[org]/outdoor/proposals/[id]` | — |
| `/app/[org]/outdoor/proposals` | Proposal requests from customers: answer with prices and alternatives. |
| `/app/[org]/outdoor/reminders` | Automatic reminders to customers and to the company itself, sent once a day through the email center. |
| `/app/[org]/outdoor/reports` | Revenue, occupancy and profitability per site and per city for a period. * Revenue from TUNNEL campaigns is spread over the days it runs; ma |
| `/app/[org]/outdoor/screens` | Digital screens: connection settings per screen system and play reports. * Nothing here is shown as connected or verified until a real adapt |
| `/app/[org]` | — |
| `/app/[org]/portfolio/[id]` | — |
| `/app/[org]/portfolio/new` | — |
| `/app/[org]/portfolio` | — |
| `/app/[org]/projects/[id]` | — |
| `/app/[org]/projects/new` | — |
| `/app/[org]/projects` | — |
| `/app/[org]/promotions` | — |
| `/app/[org]/purchasing` | B2B: what this business buys from other businesses on TUNNEL — suppliers, spend, and which project each purchase belongs to. |
| `/app/[org]/requests/[id]` | — |
| `/app/[org]/requests/new` | — |
| `/app/[org]/requests` | — |
| `/app/[org]/rights` | Usage rights: which photos, videos, music, fonts and texts the business may use, from whom, where and until when. |
| `/app/[org]/sell` | — |
| `/app/[org]/settings` | — |
| `/app/[org]/social` | Marketing & Social center: calendar, posts, accounts and reports for every brand the workspace runs. |
| `/app/[org]/social/post/[id]` | One post: edit, approval (client link or internal), manual publishing log per network, and results. |
| `/app/[org]/social/post/new` | — |
| `/app/[org]/store` | — |
| `/app/[org]/support/[id]` | — |
| `/app/[org]/support/new` | — |
| `/app/[org]/support` | — |
| `/app/[org]/tasks` | — |
| `/app/[org]/team` | — |
| `/app/[org]/team-chat` | Internal chat for the people of one workspace: a general channel, topic channels and one channel per project. |

## חשבון אישי

**מי נכנס:** משתמש מחובר

| נתיב | תיאור |
|---|---|
| `/account/notifications` | — |
| `/account` | — |
| `/account/security` | — |

## הזמנות הלקוח

**מי נכנס:** משתמש מחובר — רק ההזמנות שלו

| נתיב | תיאור |
|---|---|
| `/orders/[id]` | — |
| `/orders` | — |

## Demo Center

**מי נכנס:** בסביבת הדמו בלבד, עם מפתח גישה

| נתיב | תיאור |
|---|---|
| `/demo/brand` | Hero in miniature, rendered inside a brand scope (v1 or v2) for the side-by-side comparison. |
| `/demo/emails` | Demo Center: every email template rendered with realistic sample data. Nothing is sent from here. |
| `/demo` | — |
| `/demo/s/[key]` | — |
| `/demo/status` | — |

## כלי פיתוח

**מי נכנס:** לא זמין ב-Production (404)

| נתיב | תיאור |
|---|---|
| `/dev/catalog` | DEVELOPMENT ONLY: renders catalog components with template data for visual/RTL review. 404 in production. |

## אתר ציבורי ומרקטפלייס

**מי נכנס:** כולם (חלק מהפעולות דורשות התחברות)

| נתיב | תיאור |
|---|---|
| `/forgot` | — |
| `/join/[token]` | One-time invite for an approved business: create the account (with the applied email), then the workspace. |
| `/login` | — |
| `/mfa` | Second step of signing in, for accounts with two-step verification. |
| `/reset` | Reached from the recovery link (/auth/confirm signs the person in first). |
| `/signup` | Open an account: first choose — customer (short sign-up) or business (application, reviewed by TUNNEL). |
| `/[...rest]` | — |
| `/ai` | Marketing page: what connecting Claude / ChatGPT to TUNNEL does — with the limits stated plainly. |
| `/app/new` | — |
| `/app` | Single entry point after login: routes each user to the right workspace. |
| `/c/[slug]` | — |
| `/campaigns/[id]` | — |
| `/campaigns/new` | — |
| `/campaigns` | — |
| `/cart` | — |
| `/f/[org]/[form]` | A business's lead page: a short intro and a form. Every submission becomes a lead in the business's CRM. |
| `/favorites` | — |
| `/help` | Help center: how ordering works, files, money, businesses, account — and a way to reach a person. |
| `/invite/[token]` | — |
| `/l/[slug]` | A landing page TUNNEL publishes from Super Admin: per solution, per business type or for a promotion. |
| `/legal/[doc]` | — |
| `/legal` | — |
| `/messages/[id]` | — |
| `/messages` | — |
| `/notifications` | In-app notifications created by the same events as the emails. |
| `/outdoor/campaign` | — |
| `/outdoor/campaigns/[id]` | One campaign across companies: what each company answered, dates, prices, proof photos and a printable proposal. |
| `/outdoor/campaigns/[id]/report` | Proof-of-posting report: a branded A4 document (save as PDF from the print dialog). * Shows only photos the company approved and play report |
| `/outdoor/campaigns` | — |
| `/outdoor/compare` | — |
| `/outdoor` | TUNNEL Outdoor for customers: every bookable billboard and screen in Israel, on one map. |
| `/` | — |
| `/portal/[token]` | A business's private portal for one client: quotes to approve, contracts to sign, work to approve, balances and reports. |
| `/portal/[token]/report` | — |
| `/quotes/[id]` | Customer app: one request, its brief in plain words, and the offers side by side as cards (no tables on phones). |
| `/quotes` | Customer app: my quote requests and how many offers each one got. |
| `/request` | "Request a quote" inside the customer app (the business screens keep their own form for B2B purchasing). |
| `/review/[token]` | Client approval page — no account needed; the private link is the key. |
| `/search` | — |
| `/sell` | Businesses join by application only: no self-made business account. TUNNEL reviews, then sends a one-time invite. |
| `/sign/[token]` | Contract approval page — no account needed; the private link is the key. |
| `/suspended` | Shown to a signed-in person whose account TUNNEL staff suspended. |
| `/unsubscribe` | Signed link from a marketing email. A button (not the visit itself) unsubscribes, so link scanners can't do it by accident. |
| `/v/[vendor]/[slug]` | — |
| `/v/[vendor]/kit` | Public media kit of an influencer / creator business. Audience numbers are self-reported and say so. |
| `/v/[vendor]` | — |
| `/work/[id]` | One piece of work: images and video, the business, appreciations, collections, comments, credits — and ordering a similar service. |
| `/work/collections` | My saved work, by collection. |
| `/work` | Explore published work (Behance-style), filter by field, newest or most appreciated, or only businesses I follow. |
