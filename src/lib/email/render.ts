/**
 * TUNNEL email renderer — pure (no I/O), so it runs in the dispatcher, the admin preview, the demo gallery and unit tests.
 * Table-based HTML that survives Gmail, Outlook and Apple Mail; RTL for Hebrew and Arabic; every variable HTML-escaped.
 */
export type Locale = "he" | "ar" | "en";
export type Content = {
  subject: string;
  preheader?: string | null;
  heading: string;
  body: string;
  cta_label?: string | null;
  cta_path?: string | null;
};
export type Line = { name: string; qty?: number | string; price?: number | null };
export type Payload = Record<string, unknown> & { items?: Line[]; link?: string; action_url?: string };
export type Brand = { siteUrl: string; supportEmail: string; supportPhone?: string; version?: "v1" | "v2" };

/** Brand colours per version: v1 = original blue; v2 = the same logo in Cassis + Cool Blue (demo until approved). */
const THEMES = {
  v1: { primary: "#2f3ab5", soft: "#f7f6f4", ink: "#222222", logo: "/email/tunnel-wordmark.png", band: "#2f3ab5" },
  v2: { primary: "#351e28", soft: "#eef7fe", ink: "#21151b", logo: "/brand/v2/email-wordmark.png", band: "#d7efff" },
} as const;
export type Rendered = { subject: string; preheader: string; html: string; text: string; missing: string[] };

const DIR: Record<Locale, "rtl" | "ltr"> = { he: "rtl", ar: "rtl", en: "ltr" };
const SOFT = "#625c57";
const LINE = "#e6e3df";

const UI: Record<Locale, Record<string, string>> = {
  he: {
    hello: "שלום {{name}},", helloAnon: "שלום,", details: "פרטי ההזמנה", item: "פריט", qty: "כמות", price: "מחיר", total: "סה״כ",
    status: "סטטוס", business: "עסק", order: "הזמנה",
    help: "צריכים עזרה? השיבו למייל הזה או כתבו ל-{{email}}", why: "קיבלתם את המייל כי יש לכם חשבון ב-TUNNEL.",
    whyMkt: "קיבלתם את המייל כי הסכמתם לקבל עדכונים ומבצעים מ-TUNNEL.", unsub: "הסרה מרשימת התפוצה", prefs: "העדפות התראות",
    notInvoice: "מייל זה אינו חשבונית מס. מסמכים חשבונאיים מופקים במערכת החשבונות של העסק.",
    button: "אם הכפתור לא עובד, העתיקו את הקישור:",
  },
  ar: {
    hello: "مرحبًا {{name}}،", helloAnon: "مرحبًا،", details: "تفاصيل الطلب", item: "العنصر", qty: "الكمية", price: "السعر", total: "المجموع",
    status: "الحالة", business: "العمل", order: "الطلب",
    help: "تحتاج مساعدة؟ رُدّ على هذه الرسالة أو اكتب إلى {{email}}", why: "وصلتك الرسالة لأن لديك حسابًا في TUNNEL.",
    whyMkt: "وصلتك الرسالة لأنك وافقت على تلقي تحديثات وعروض من TUNNEL.", unsub: "إلغاء الاشتراك", prefs: "تفضيلات الإشعارات",
    notInvoice: "هذه الرسالة ليست فاتورة ضريبية. تصدر المستندات المحاسبية من نظام محاسبة العمل.",
    button: "إن لم يعمل الزر، انسخ الرابط:",
  },
  en: {
    hello: "Hi {{name}},", helloAnon: "Hi,", details: "Order details", item: "Item", qty: "Qty", price: "Price", total: "Total",
    status: "Status", business: "Business", order: "Order",
    help: "Need help? Reply to this email or write to {{email}}", why: "You're getting this email because you have a TUNNEL account.",
    whyMkt: "You're getting this because you agreed to receive updates and offers from TUNNEL.", unsub: "Unsubscribe", prefs: "Notification settings",
    notInvoice: "This email is not a tax invoice. Accounting documents are issued by the business's accounting system.",
    button: "If the button doesn't work, copy this link:",
  },
};

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Shekels from agorot, e.g. 123450 → ₪1,234.50 */
export function money(agorot: number, locale: Locale) {
  const tag = locale === "en" ? "en-IL" : locale === "ar" ? "ar-IL" : "he-IL";
  return new Intl.NumberFormat(tag, { style: "currency", currency: "ILS", numberingSystem: "latn" }).format(agorot / 100);
}

const MONEY_KEYS = new Set(["total", "amount", "gross", "net", "commission", "profit", "price"]);

/** Turn payload values into display strings (money in agorot → ₪). */
export function values(payload: Payload, locale: Locale): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v === null || v === undefined || typeof v === "object") continue;
    out[k] = MONEY_KEYS.has(k) && typeof v === "number" ? money(v, locale) : String(v);
  }
  return out;
}

/** Replace {{var}}; collects names with no value. `esc` escapes values for HTML. */
export function fill(text: string, vals: Record<string, string>, missing: Set<string>, esc = false) {
  return text.replace(/\{\{([a-z_]+)\}\}/g, (_, k: string) => {
    const v = vals[k];
    if (v === undefined || v === "") {
      missing.add(k);
      return "";
    }
    return esc ? escapeHtml(v) : v;
  });
}

/** Only TUNNEL links are allowed in buttons: relative paths, or absolute URLs on the site / Supabase auth host. */
export function safeUrl(raw: string | undefined | null, siteUrl: string, allowHosts: string[] = []): string | null {
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return siteUrl + raw;
  try {
    const u = new URL(raw);
    const site = new URL(siteUrl);
    if (u.protocol !== "https:" && u.host !== site.host) return null;
    if (u.host === site.host || allowHosts.includes(u.host)) return u.toString();
  } catch {
    /* fallthrough */
  }
  return null;
}

type Opts = {
  locale: Locale;
  content: Content;
  payload: Payload;
  brand: Brand;
  marketing?: boolean;
  category?: string;
  unsubscribeUrl?: string | null;
  allowHosts?: string[];
};

export function renderEmail(o: Opts): Rendered {
  const { locale, content, brand } = o;
  const theme = THEMES[brand.version ?? "v1"];
  const BLUE = theme.primary, INK = theme.ink;
  const t = UI[locale];
  const dir = DIR[locale];
  const align = dir === "rtl" ? "right" : "left";
  const vals = values(o.payload, locale);
  const missing = new Set<string>();
  const subject = fill(content.subject, vals, missing).replace(/\s+/g, " ").trim();
  const preheader = fill(content.preheader ?? "", vals, missing).trim();
  const heading = fill(content.heading, vals, missing, true);
  const paragraphs = content.body.split(/\n{2,}/).map((p) => fill(p, vals, missing, true).replace(/\n/g, "<br>")).filter((p) => p.trim());
  const textParas = content.body.split(/\n{2,}/).map((p) => fill(p, vals, new Set())).filter((p) => p.trim());
  const ctaUrl = safeUrl(o.payload.action_url ?? o.payload.link ?? content.cta_path ?? "/", brand.siteUrl, o.allowHosts);
  const cta = content.cta_label && ctaUrl ? { label: fill(content.cta_label, vals, missing, true), url: ctaUrl } : null;
  const greet = vals.name ? fill(t.hello, { name: vals.name }, new Set(), true) : t.helloAnon;
  const orderish = o.category === "orders" || o.category === "outdoor" || o.category === "payments" || o.category === "quotes";
  const items = Array.isArray(o.payload.items) ? o.payload.items.slice(0, 30) : [];

  const font = `font-family:${locale === "en" ? "" : "'Rubik','Arial Hebrew',"}Arial,Helvetica,sans-serif`;
  const td = (s: string, extra = "") => `<td style="padding:8px 0;border-bottom:1px solid ${LINE};${extra}">${s}</td>`;
  const detailRows: string[] = [];
  if (vals.order_number) detailRows.push(`<tr>${td(t.order, `color:${SOFT}`)}${td(escapeHtml(vals.order_number), `text-align:${dir === "rtl" ? "left" : "right"};font-weight:600`)}</tr>`);
  if (vals.vendor_name) detailRows.push(`<tr>${td(t.business, `color:${SOFT}`)}${td(escapeHtml(vals.vendor_name), `text-align:${dir === "rtl" ? "left" : "right"}`)}</tr>`);
  const itemRows = items
    .map((i) => `<tr>${td(escapeHtml(String(i.name ?? "")))}${td(escapeHtml(String(i.qty ?? "")), "text-align:center;width:60px")}${td(typeof i.price === "number" ? money(i.price, locale) : "", `text-align:${dir === "rtl" ? "left" : "right"};width:110px`)}</tr>`)
    .join("");
  const totalRow = vals.total ? `<tr><td colspan="2" style="padding:12px 0 0;font-weight:700">${t.total}</td><td style="padding:12px 0 0;font-weight:700;text-align:${dir === "rtl" ? "left" : "right"}">${escapeHtml(vals.total)}</td></tr>` : "";
  const details =
    orderish && (detailRows.length || items.length)
      ? `<tr><td style="padding:8px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${theme.soft};border-radius:12px"><tr><td style="padding:18px 20px">
<div style="font-size:13px;font-weight:700;color:${INK};margin-bottom:6px">${t.details}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:${INK}">${detailRows.join("")}</table>
${items.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:${INK};margin-top:10px"><tr><td style="font-size:12px;color:${SOFT};padding-bottom:4px">${t.item}</td><td style="font-size:12px;color:${SOFT};text-align:center">${t.qty}</td><td style="font-size:12px;color:${SOFT};text-align:${dir === "rtl" ? "left" : "right"}">${t.price}</td></tr>${itemRows}${totalRow}</table>` : totalRow ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:${INK}">${totalRow}</table>` : ""}
</td></tr></table></td></tr>`
      : "";
  const button = cta
    ? `<tr><td style="padding:28px 32px 4px" align="${align}">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${BLUE}" style="border-radius:999px">
<a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:14px 28px;${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px">${cta.label}</a>
</td></tr></table>
<div style="font-size:12px;color:${SOFT};margin-top:14px">${t.button}<br><a href="${escapeHtml(cta.url)}" style="color:${BLUE};word-break:break-all">${escapeHtml(cta.url)}</a></div>
</td></tr>`
    : "";
  const support = fill(t.help, { email: brand.supportEmail }, new Set(), true) + (brand.supportPhone ? ` · ${escapeHtml(brand.supportPhone)}` : "");
  const footerLinks = o.marketing
    ? o.unsubscribeUrl
      ? `<a href="${escapeHtml(o.unsubscribeUrl)}" style="color:${SOFT}">${t.unsub}</a>`
      : ""
    : `<a href="${escapeHtml(brand.siteUrl)}/account/notifications" style="color:${SOFT}">${t.prefs}</a>`;
  const html = `<!doctype html>
<html lang="${locale}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2f1ef;${font}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}&#8203;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f1ef"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:600px;background:#ffffff;border-radius:20px;text-align:${align};${font};color:${INK}">
<tr><td style="padding:28px 32px 8px" align="${align}"><a href="${escapeHtml(brand.siteUrl)}"><img src="${escapeHtml(brand.siteUrl)}${theme.logo}" width="114" height="36" alt="TUNNEL" style="display:block;border:0"></a></td></tr>
<tr><td style="padding:0 32px"><div style="height:4px;width:56px;background:${theme.band};border-radius:3px"></div></td></tr>
<tr><td style="padding:22px 32px 0"><h1 style="margin:0;font-size:24px;line-height:1.3;font-weight:700;color:${INK}">${heading}</h1></td></tr>
<tr><td style="padding:16px 32px 0;font-size:16px;line-height:1.6">${greet}</td></tr>
${paragraphs.map((p) => `<tr><td style="padding:10px 32px 0;font-size:16px;line-height:1.6">${p}</td></tr>`).join("\n")}
${details}
${button}
${orderish ? `<tr><td style="padding:20px 32px 0;font-size:12px;line-height:1.5;color:${SOFT}">${t.notInvoice}</td></tr>` : ""}
<tr><td style="padding:28px 32px 28px"><div style="border-top:1px solid ${LINE};padding-top:18px;font-size:12px;line-height:1.6;color:${SOFT}">${support}<br>${o.marketing ? t.whyMkt : t.why}${footerLinks ? `<br>${footerLinks}` : ""}<br>TUNNEL · Everything Marketing. One Platform.</div></td></tr>
</table></td></tr></table></body></html>`;

  const plainSupport = fill(t.help, { email: brand.supportEmail }, new Set());
  const text = [
    fill(content.heading, vals, new Set()),
    "",
    vals.name ? fill(t.hello, { name: vals.name }, new Set()) : t.helloAnon,
    "",
    ...textParas.flatMap((p) => [p, ""]),
    ...(vals.order_number ? [`${t.order}: ${vals.order_number}`] : []),
    ...items.map((i) => `- ${i.name} × ${i.qty ?? ""}${typeof i.price === "number" ? ` — ${money(i.price, locale)}` : ""}`),
    ...(vals.total && orderish ? [`${t.total}: ${vals.total}`, ""] : []),
    ...(cta ? [`${fill(content.cta_label ?? "", vals, new Set())}: ${cta.url}`, ""] : []),
    ...(orderish ? [t.notInvoice, ""] : []),
    plainSupport,
    o.marketing && o.unsubscribeUrl ? `${t.unsub}: ${o.unsubscribeUrl}` : "",
  ].join("\n").trim();

  return { subject, preheader, html, text, missing: [...missing] };
}

/** Realistic sample data for previews and the demo gallery (never sent). */
export function samplePayload(locale: Locale): Payload {
  const he = locale === "he", ar = locale === "ar";
  return {
    name: he ? "דנה" : ar ? "رنا" : "Dana",
    order_number: "TN-10482",
    vendor_name: he ? "דפוס הגליל" : ar ? "مطبعة الجليل" : "Galil Print",
    buyer_name: he ? "קפה נגה" : ar ? "مقهى نجمة" : "Noga Café",
    org_name: he ? "דפוס הגליל" : ar ? "مطبعة الجليل" : "Galil Print",
    business_name: he ? "סטודיו אור" : ar ? "ستوديو نور" : "Studio Or",
    contact_name: he ? "יוסי" : ar ? "سامي" : "Yossi",
    campaign_name: he ? "השקת הקולקציה — חורף" : ar ? "إطلاق مجموعة الشتاء" : "Winter launch",
    project_title: he ? "מיתוג לבית קפה" : ar ? "هوية لمقهى" : "Café branding",
    request_title: he ? "מיתוג לבית קפה" : ar ? "هوية لمقهى" : "Café branding",
    task_title: he ? "הכנת קובץ לדפוס" : ar ? "تجهيز ملف للطباعة" : "Prepare print file",
    total: 184080, amount: 184080, gross: 4250000, commission: 360169, net: 3889831, profit: 1230000,
    items: [
      { name: he ? "כרטיסי ביקור 500 יח׳" : ar ? "بطاقات عمل 500" : "Business cards ×500", qty: 2, price: 36000 },
      { name: he ? "רול-אפ 85×200" : ar ? "رول أب 85×200" : "Roll-up 85×200", qty: 1, price: 54000 },
      { name: he ? "פליירים A5" : ar ? "منشورات A5" : "A5 flyers", qty: 1000, price: 66000 },
    ],
    valid_until: "2026-12-20", due_date: "2026-12-10", starts: "2026-12-15", ends: "2027-01-14", deadline: "2026-12-08", days_left: 3,
    code: "482913", percent: 15, when: "03/12/2026 09:41", detail: he ? "התחברות חדשה מ-Chrome, תל אביב." : ar ? "تسجيل دخول جديد من Chrome، تل أبيب." : "New sign-in from Chrome, Tel Aviv.",
    note: he ? "חסר צילום תעודת עוסק." : ar ? "تنقص صورة شهادة المشتغل." : "We still need a copy of the business licence.",
    ticket_number: "S-2291", subject: he ? "שאלה על משלוח" : ar ? "سؤال عن التوصيل" : "Shipping question",
    preview: he ? "היי, ההזמנה תצא מחר בבוקר." : ar ? "مرحبًا، سيخرج الطلب صباح الغد." : "Hi, your order ships tomorrow morning.",
    sender_name: he ? "מיכל" : ar ? "منى" : "Michal", status: he ? "בטיפול" : ar ? "قيد المعالجة" : "In progress",
    period: "11/2026", month: "11/2026", date: "03/12/2026", orders_count: 18, new_clients: 4, views: 1240, conversion: "3.1%",
    plan: "Business", until: "03/01/2027", reason: he ? "הכרטיס נדחה" : ar ? "تم رفض البطاقة" : "Card declined",
    reference: "PO-7781", doc_number: "40017", issuer: he ? "דפוס הגליל" : ar ? "مطبعة الجليل" : "Galil Print",
    item: he ? "נייר כרומו 350" : ar ? "ورق كرومو 350" : "Chromo 350 paper", qty: 12,
    stars: 5, deals_count: 12, count: 6, holiday: he ? "חנוכה" : ar ? "الأعياد" : "Hanukkah",
    title: he ? "חדשות TUNNEL — דצמבר" : ar ? "أخبار TUNNEL — ديسمبر" : "TUNNEL news — December",
    intro: he ? "מה חדש החודש במרקטפלייס." : ar ? "ما الجديد هذا الشهر." : "What's new on the marketplace this month.",
    inviter: he ? "נדר" : ar ? "نادر" : "Nader", role: he ? "מעצב/ת" : ar ? "مصمم" : "Designer",
    tracking: he ? "מספר משלוח: IL-55120." : ar ? "رقم الشحنة: IL-55120." : "Tracking: IL-55120.",
    pickup_details: he ? "רח׳ הגליל 12, א׳–ה׳ 9:00–18:00." : ar ? "شارع الجليل 12، أحد–خميس 9:00–18:00." : "12 HaGalil St, Sun–Thu 9:00–18:00.",
    new_date: "2026-12-12", done: 3, total_steps: 5, items_count: 3,
  };
}
