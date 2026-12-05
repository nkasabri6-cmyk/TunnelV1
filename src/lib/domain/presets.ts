/**
 * Starting templates for the catalog editor. A vendor picks one, then edits every price and option.
 * Prices are realistic starting points in agorot and MUST be reviewed by the vendor — they are not
 * shown to customers until the vendor saves and publishes.
 */
import type { OfferingConfig } from "./pricing";

export type Preset = {
  key: string;
  category: string; // category slug
  kind: "physical" | "custom" | "service" | "digital" | "subscription";
  title: { he: string; ar: string; en: string };
  lead: number;
  config: OfferingConfig;
};

const L = (he: string, ar: string, en: string) => ({ he, ar, en });

const paper = (choices: [string, string, string, string, number][]) =>
  choices.map(([value, he, ar, en, amount]) => ({ value, label: L(he, ar, en), ...(amount ? { price: { mode: "per_unit" as const, amount } } : {}) }));

const sides = {
  key: "sides", type: "select" as const, required: true, label: L("הדפסה", "الطباعة", "Printing"),
  choices: [
    { value: "single", label: L("צד אחד", "وجه واحد", "Single-sided") },
    { value: "double", label: L("דו-צדדי", "وجهان", "Double-sided"), price: { mode: "percent" as const, amount: 35 } },
  ],
};
const rush = {
  key: "rush", type: "select" as const, required: false, label: L("זמן ייצור", "وقت الإنتاج", "Turnaround"),
  choices: [{ value: "express", label: L("אקספרס", "سريع", "Express"), price: { mode: "percent" as const, amount: 30 }, lead_days: -2 }],
};
const design = {
  key: "design", type: "boolean" as const, required: false, label: L("צריך גם עיצוב", "أحتاج تصميمًا أيضًا", "I need design too"),
  price: { mode: "fixed" as const, amount: 25000 }, lead_days: 3,
};

export const PRESETS: Preset[] = [
  {
    key: "business_cards", category: "business-cards", kind: "physical", lead: 3,
    title: L("כרטיסי ביקור", "بطاقات عمل", "Business cards"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 2500, min_total: 6000,
        tiers: [{ min_qty: 100, unit_price: 40 }, { min_qty: 500, unit_price: 18.5 }, { min_qty: 1000, unit_price: 12 }],
        quantity: { min: 100, max: 10000, step: 50, presets: [100, 250, 500, 1000] } },
      options: [
        { key: "paper", type: "select", required: true, label: L("נייר", "الورق", "Paper"),
          choices: paper([["350g", "כרומו 350 גרם", "كروم 350 غ", "350gsm silk", 0], ["450g", "כרומו 450 גרם", "كروم 450 غ", "450gsm silk", 3.5]]) },
        sides,
        { key: "lamination", type: "select", required: false, label: L("למינציה", "تغليف", "Lamination"),
          choices: [
            { value: "matte", label: L("מט", "مطفي", "Matte"), price: { mode: "per_unit", amount: 4 }, lead_days: 1 },
            { value: "gloss", label: L("מבריק", "لامع", "Gloss"), price: { mode: "per_unit", amount: 4 }, lead_days: 1 },
            { value: "softtouch", label: L("Soft Touch", "سوفت تاتش", "Soft touch"), price: { mode: "per_unit", amount: 9 }, lead_days: 2 },
          ] },
        { key: "corners", type: "boolean", required: false, label: L("פינות מעוגלות", "زوايا مستديرة", "Rounded corners"), price: { mode: "per_unit", amount: 2 } },
        { key: "foil", type: "boolean", required: false, label: L("הטבעת זהב / כסף", "طباعة ذهبي / فضي", "Gold / silver foil"), price: { mode: "fixed", amount: 18000 }, lead_days: 3 },
        rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "flyers", category: "flyers", kind: "physical", lead: 3,
    title: L("פליירים", "منشورات", "Flyers"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 2500, min_total: 8000,
        tiers: [{ min_qty: 250, unit_price: 45 }, { min_qty: 1000, unit_price: 22 }, { min_qty: 5000, unit_price: 11 }],
        quantity: { min: 250, max: 50000, step: 250, presets: [250, 1000, 2500, 5000] } },
      options: [
        { key: "size", type: "select", required: true, label: L("גודל", "المقاس", "Size"),
          choices: [
            { value: "a6", label: L("A6", "A6", "A6"), price: { mode: "per_unit", amount: -10 } },
            { value: "a5", label: L("A5", "A5", "A5") },
            { value: "a4", label: L("A4", "A4", "A4"), price: { mode: "per_unit", amount: 18 } },
          ] },
        { key: "paper", type: "select", required: true, label: L("נייר", "الورق", "Paper"),
          choices: paper([["130g", "כרומו 130 גרם", "كروم 130 غ", "130gsm", 0], ["170g", "כרומו 170 גרם", "كروم 170 غ", "170gsm", 3], ["300g", "כרומו 300 גרם", "كروم 300 غ", "300gsm", 9]]) },
        sides, rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "stickers", category: "stickers-labels", kind: "physical", lead: 4,
    title: L("מדבקות", "ملصقات", "Stickers"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 3500, min_total: 9000,
        tiers: [{ min_qty: 100, unit_price: 60 }, { min_qty: 500, unit_price: 30 }, { min_qty: 2000, unit_price: 16 }],
        quantity: { min: 100, max: 20000, step: 100, presets: [100, 500, 1000, 2000] } },
      options: [
        { key: "material", type: "select", required: true, label: L("חומר", "المادة", "Material"),
          choices: [
            { value: "paper", label: L("נייר", "ورق", "Paper") },
            { value: "vinyl", label: L("ויניל עמיד למים", "فينيل مقاوم للماء", "Waterproof vinyl"), price: { mode: "per_unit", amount: 12 } },
            { value: "transparent", label: L("שקוף", "شفاف", "Clear"), price: { mode: "per_unit", amount: 15 } },
          ] },
        { key: "cut", type: "select", required: true, label: L("חיתוך", "القص", "Cut"),
          choices: [
            { value: "square", label: L("ריבוע / מלבן", "مربع / مستطيل", "Square / rectangle") },
            { value: "circle", label: L("עיגול", "دائرة", "Circle") },
            { value: "diecut", label: L("שטנץ בצורה חופשית", "قص حسب الشكل", "Custom die-cut"), price: { mode: "fixed", amount: 15000 }, lead_days: 2 },
          ] },
        rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "banner", category: "signs", kind: "physical", lead: 3,
    title: L("שלט / באנר לפי מידה", "لافتة / بانر حسب المقاس", "Banner / sign to size"),
    config: {
      pricing: { mode: "configurable", unit: "sqm", setup_fee: 0, min_total: 15000,
        tiers: [{ min_qty: 0.1, unit_price: 9000 }, { min_qty: 10, unit_price: 7000 }, { min_qty: 30, unit_price: 5500 }],
        quantity: { min: 1, max: 100, step: 1, presets: [1, 2, 5] },
        dimensions: { min_w: 30, max_w: 500, min_h: 30, max_h: 300 } },
      options: [
        { key: "material", type: "select", required: true, label: L("חומר", "المادة", "Material"),
          choices: [
            { value: "pvc", label: L("PVC באנר", "بانر PVC", "PVC banner") },
            { value: "mesh", label: L("רשת (מש)", "شبكي", "Mesh"), price: { mode: "per_unit", amount: 1500 } },
            { value: "forex", label: L("פורקס 5 מ״מ", "فوركس 5 مم", "5mm Forex"), price: { mode: "per_unit", amount: 6000 } },
          ] },
        { key: "eyelets", type: "boolean", required: false, label: L("עיניות לתלייה", "حلقات تعليق", "Hanging eyelets"), price: { mode: "per_unit", amount: 500 } },
        { key: "install", type: "select", required: true, label: L("התקנה", "التركيب", "Installation"),
          choices: [
            { value: "none", label: L("איסוף / משלוח בלבד", "استلام / توصيل فقط", "Pickup / delivery only") },
            { value: "install", label: L("כולל התקנה", "مع التركيب", "With installation"), price: { mode: "fixed", amount: 45000 }, lead_days: 2 },
          ] },
        design,
      ],
      rules: [],
    },
  },
  {
    key: "catalog", category: "brochures-catalogs", kind: "physical", lead: 6,
    title: L("קטלוג / חוברת", "كتالوج / كتيب", "Catalog / booklet"),
    config: {
      pricing: { mode: "configurable", unit: "piece", base_price: 300, setup_fee: 6000, min_total: 30000,
        tiers: [], quantity: { min: 50, max: 10000, step: 50, presets: [50, 100, 250, 500] } },
      options: [
        { key: "pages", type: "number", required: true, label: L("מספר עמודים", "عدد الصفحات", "Pages"), min: 8, max: 96, step: 4,
          price: { mode: "per_unit_per_value", amount: 22 } },
        { key: "binding", type: "select", required: true, label: L("כריכה", "التجليد", "Binding"),
          choices: [
            { value: "staple", label: L("סיכות", "دبابيس", "Saddle stitch") },
            { value: "perfect", label: L("דבק (גב מרובע)", "تجليد حراري", "Perfect bound"), price: { mode: "per_unit", amount: 450 }, lead_days: 2 },
            { value: "spiral", label: L("ספירלה", "سلك حلزوني", "Spiral"), price: { mode: "per_unit", amount: 350 }, lead_days: 1 },
          ] },
        { key: "cover_lamination", type: "boolean", required: false, label: L("למינציה לכריכה", "تغليف الغلاف", "Laminated cover"), price: { mode: "per_unit", amount: 120 } },
        rush,
      ],
      // perfect binding needs a spine: at least 32 pages
      rules: [{ when: { binding: "perfect" }, forbid: { pages: [8, 12, 16, 20, 24, 28] } }],
    },
  },
  {
    key: "menus", category: "menus", kind: "physical", lead: 4,
    title: L("תפריטים", "قوائم طعام", "Menus"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 4000, min_total: 15000,
        tiers: [{ min_qty: 20, unit_price: 1400 }, { min_qty: 100, unit_price: 900 }, { min_qty: 500, unit_price: 550 }],
        quantity: { min: 20, max: 5000, step: 10, presets: [20, 50, 100, 250] } },
      options: [
        { key: "format", type: "select", required: true, label: L("פורמט", "الشكل", "Format"),
          choices: [
            { value: "a4_single", label: L("A4 דף בודד", "A4 ورقة واحدة", "A4 single sheet") },
            { value: "a4_folded", label: L("A4 מקופל (4 עמודים)", "A4 مطوي (4 صفحات)", "A4 folded (4 pages)"), price: { mode: "per_unit", amount: 350 } },
            { value: "a3_folded", label: L("A3 מקופל", "A3 مطوي", "A3 folded"), price: { mode: "per_unit", amount: 700 } },
            { value: "dl", label: L("DL צר (10×21)", "DL ضيق (10×21)", "DL slim (10×21)"), price: { mode: "per_unit", amount: -300 } },
          ] },
        { key: "finish", type: "select", required: true, label: L("גימור", "التشطيب", "Finish"),
          choices: [
            { value: "paper", label: L("נייר 300 גרם", "ورق 300 غ", "300gsm paper") },
            { value: "laminated", label: L("למינציה עמידה למים", "تغليف مقاوم للماء", "Waterproof lamination"), price: { mode: "per_unit", amount: 250 } },
            { value: "pvc", label: L("PVC קשיח", "PVC صلب", "Rigid PVC"), price: { mode: "per_unit", amount: 900 }, lead_days: 2 },
          ] },
        sides, rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "magnets", category: "magnets", kind: "physical", lead: 4,
    title: L("מגנטים", "مغناطيس", "Magnets"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 3000, min_total: 12000,
        tiers: [{ min_qty: 100, unit_price: 190 }, { min_qty: 500, unit_price: 95 }, { min_qty: 2000, unit_price: 55 }],
        quantity: { min: 100, max: 20000, step: 100, presets: [100, 250, 500, 1000] } },
      options: [
        { key: "size", type: "select", required: true, label: L("גודל", "المقاس", "Size"),
          choices: [
            { value: "card", label: L("כרטיס ביקור 9×5", "بطاقة 9×5", "Business card 9×5") },
            { value: "a6", label: L("A6", "A6", "A6"), price: { mode: "per_unit", amount: 80 } },
            { value: "a5", label: L("A5", "A5", "A5"), price: { mode: "per_unit", amount: 190 } },
          ] },
        { key: "thickness", type: "select", required: true, label: L("עובי", "السماكة", "Thickness"),
          choices: [{ value: "0_4", label: L("0.4 מ״מ", "0.4 مم", "0.4 mm") }, { value: "0_8", label: L("0.8 מ״מ (חזק)", "0.8 مم (قوي)", "0.8 mm (strong)"), price: { mode: "per_unit", amount: 35 } }] },
        { key: "shape", type: "select", required: true, label: L("צורה", "الشكل", "Shape"),
          choices: [{ value: "rect", label: L("מלבן", "مستطيل", "Rectangle") }, { value: "diecut", label: L("חיתוך בצורה", "قص حسب الشكل", "Die-cut shape"), price: { mode: "fixed", amount: 12000 }, lead_days: 2 }] },
        rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "folders", category: "folders-envelopes", kind: "physical", lead: 6,
    title: L("פולדרים ומעטפות", "ملفات ومغلفات", "Folders and envelopes"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 8000, min_total: 40000,
        tiers: [{ min_qty: 100, unit_price: 950 }, { min_qty: 500, unit_price: 520 }, { min_qty: 2000, unit_price: 310 }],
        quantity: { min: 100, max: 10000, step: 50, presets: [100, 250, 500, 1000] } },
      options: [
        { key: "type", type: "select", required: true, label: L("סוג", "النوع", "Type"),
          choices: [
            { value: "folder", label: L("פולדר A4 עם כיס", "ملف A4 بجيب", "A4 folder with pocket") },
            { value: "envelope_dl", label: L("מעטפה DL", "مغلف DL", "DL envelope"), price: { mode: "per_unit", amount: -700 } },
            { value: "envelope_c4", label: L("מעטפה C4", "مغلف C4", "C4 envelope"), price: { mode: "per_unit", amount: -450 } },
          ] },
        { key: "card_slit", type: "boolean", required: false, label: L("חריץ לכרטיס ביקור", "شق لبطاقة العمل", "Business card slit"), price: { mode: "per_unit", amount: 30 } },
        { key: "lamination", type: "boolean", required: false, label: L("למינציה", "تغليف", "Lamination"), price: { mode: "per_unit", amount: 120 } },
        rush, design,
      ],
      // the card slit is only for folders
      rules: [{ when: { type: "envelope_dl" }, forbid: { card_slit: [true] } }, { when: { type: "envelope_c4" }, forbid: { card_slit: [true] } }],
    },
  },
  {
    key: "notepads", category: "notepads", kind: "physical", lead: 5,
    title: L("פנקסים וטפסים", "دفاتر ونماذج", "Notepads and forms"),
    config: {
      pricing: { mode: "configurable", unit: "piece", base_price: 600, setup_fee: 5000, min_total: 20000,
        tiers: [], quantity: { min: 10, max: 2000, step: 10, presets: [10, 25, 50, 100] } },
      options: [
        { key: "sheets", type: "number", required: true, label: L("דפים בפנקס", "أوراق في الدفتر", "Sheets per pad"), min: 25, max: 100, step: 25,
          price: { mode: "per_unit_per_value", amount: 12 } },
        { key: "size", type: "select", required: true, label: L("גודל", "المقاس", "Size"),
          choices: [{ value: "a6", label: L("A6", "A6", "A6"), price: { mode: "per_unit", amount: -200 } }, { value: "a5", label: L("A5", "A5", "A5") }, { value: "a4", label: L("A4", "A4", "A4"), price: { mode: "per_unit", amount: 400 } }] },
        { key: "copies", type: "select", required: true, label: L("העתקים", "النسخ", "Copies"),
          choices: [{ value: "single", label: L("דף אחד", "ورقة واحدة", "Single sheet") }, { value: "carbonless_2", label: L("כפולה (NCR)", "مزدوج (NCR)", "Duplicate (NCR)"), price: { mode: "per_unit", amount: 900 } }, { value: "numbered", label: L("ממוספר", "مرقّم", "Numbered"), price: { mode: "per_unit", amount: 300 } }] },
        rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "posters", category: "posters", kind: "physical", lead: 2,
    title: L("פוסטרים", "ملصقات حائط", "Posters"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 1500, min_total: 6000,
        tiers: [{ min_qty: 1, unit_price: 3500 }, { min_qty: 10, unit_price: 2200 }, { min_qty: 50, unit_price: 1400 }],
        quantity: { min: 1, max: 1000, step: 1, presets: [1, 5, 10, 25] } },
      options: [
        { key: "size", type: "select", required: true, label: L("גודל", "المقاس", "Size"),
          choices: [{ value: "a3", label: L("A3", "A3", "A3"), price: { mode: "per_unit", amount: -1500 } }, { value: "50x70", label: L("50×70", "50×70", "50×70") }, { value: "70x100", label: L("70×100", "70×100", "70×100"), price: { mode: "per_unit", amount: 2000 } }] },
        { key: "paper", type: "select", required: true, label: L("נייר", "الورق", "Paper"),
          choices: paper([["150g", "כרומו 150 גרם", "كروم 150 غ", "150gsm", 0], ["photo", "נייר צילום", "ورق صور", "Photo paper", 900], ["canvas", "קנבס", "كانفاس", "Canvas", 4500]]) },
        rush, design,
      ],
      rules: [],
    },
  },
  {
    key: "packaging_box", category: "boxes", kind: "physical", lead: 12,
    title: L("קופסאות מודפסות לפי מידה", "علب مطبوعة حسب المقاس", "Custom printed boxes"),
    config: {
      // three dimensions: the price grows with each centimetre of length, width and height (more cardboard per box)
      pricing: { mode: "configurable", unit: "piece", base_price: 150, setup_fee: 45000, min_total: 120000,
        tiers: [], quantity: { min: 100, max: 50000, step: 50, presets: [100, 250, 500, 1000, 2500] } },
      options: [
        { key: "length_cm", type: "number", required: true, label: L("אורך (ס״מ)", "الطول (سم)", "Length (cm)"), min: 5, max: 60, step: 1, price: { mode: "per_unit_per_value", amount: 9 } },
        { key: "width_cm", type: "number", required: true, label: L("רוחב (ס״מ)", "العرض (سم)", "Width (cm)"), min: 5, max: 60, step: 1, price: { mode: "per_unit_per_value", amount: 9 } },
        { key: "height_cm", type: "number", required: true, label: L("גובה (ס״מ)", "الارتفاع (سم)", "Height (cm)"), min: 2, max: 40, step: 1, price: { mode: "per_unit_per_value", amount: 7 } },
        { key: "material", type: "select", required: true, label: L("חומר", "المادة", "Material"),
          choices: [
            { value: "duplex", label: L("קרטון דופלקס", "كرتون دوبلكس", "Duplex board") },
            { value: "corrugated", label: L("קרטון גלי", "كرتون مموج", "Corrugated"), price: { mode: "per_unit", amount: 120 } },
            { value: "rigid", label: L("קשיח (יוקרה)", "صلب (فاخر)", "Rigid (premium)"), price: { mode: "per_unit", amount: 900 }, lead_days: 7 },
          ] },
        { key: "print", type: "select", required: true, label: L("הדפסה", "الطباعة", "Print"),
          choices: [{ value: "outside", label: L("מבחוץ", "من الخارج", "Outside") }, { value: "both", label: L("מבחוץ ומבפנים", "من الخارج والداخل", "Outside and inside"), price: { mode: "per_unit", amount: 140 } }] },
        { key: "window", type: "boolean", required: false, label: L("חלון שקוף", "نافذة شفافة", "Clear window"), price: { mode: "per_unit", amount: 60 } },
        { key: "sample", type: "boolean", required: false, label: L("דוגמה פיזית לפני ייצור", "عينة قبل الإنتاج", "Physical sample before production"), price: { mode: "fixed", amount: 25000 }, lead_days: 4 },
        design,
      ],
      rules: [{ when: { material: "rigid" }, forbid: { window: [true] } }],
    },
  },
  {
    key: "logo", category: "logo", kind: "service", lead: 7,
    title: L("עיצוב לוגו", "تصميم شعار", "Logo design"),
    config: {
      pricing: { mode: "fixed", unit: "piece", base_price: 150000, setup_fee: 0, min_total: 0, tiers: [], quantity: { min: 1, max: 1, step: 1, presets: [] } },
      options: [
        { key: "concepts", type: "select", required: true, label: L("כיווני עיצוב", "اتجاهات تصميم", "Concepts"),
          choices: [
            { value: "2", label: L("2 כיוונים", "اتجاهان", "2 concepts") },
            { value: "4", label: L("4 כיוונים", "4 اتجاهات", "4 concepts"), price: { mode: "fixed", amount: 60000 }, lead_days: 3 },
          ] },
        { key: "brandbook", type: "boolean", required: false, label: L("ספר מותג בסיסי", "دليل هوية أساسي", "Basic brand book"), price: { mode: "fixed", amount: 90000 }, lead_days: 5 },
        { key: "sources", type: "boolean", required: false, label: L("קבצים פתוחים (AI/SVG)", "ملفات مفتوحة (AI/SVG)", "Source files (AI/SVG)"), price: { mode: "fixed", amount: 20000 } },
      ],
      rules: [],
    },
  },
  {
    key: "social_monthly", category: "page-management", kind: "subscription", lead: 7,
    title: L("ניהול סושיאל חודשי", "إدارة سوشيال شهرية", "Monthly social management"),
    config: {
      pricing: { mode: "fixed", unit: "piece", base_price: 250000, setup_fee: 0, min_total: 0, tiers: [], quantity: { min: 1, max: 12, step: 1, presets: [1, 3, 6, 12] } },
      options: [
        { key: "posts", type: "number", required: true, label: L("פוסטים בחודש", "منشورات شهريًا", "Posts per month"), min: 8, max: 40, step: 4,
          price: { mode: "per_unit_per_value", amount: 9000 } },
        { key: "reels", type: "number", required: true, label: L("רילס בחודש", "ريلز شهريًا", "Reels per month"), min: 0, max: 12, step: 1,
          price: { mode: "per_unit_per_value", amount: 35000 } },
        { key: "ads", type: "boolean", required: false, label: L("ניהול קמפיין ממומן", "إدارة حملة ممولة", "Paid ads management"), price: { mode: "per_unit", amount: 120000 } },
      ],
      rules: [],
    },
  },
  {
    key: "product_photos", category: "product-photography", kind: "service", lead: 5,
    title: L("צילום מוצרים", "تصوير منتجات", "Product photography"),
    config: {
      pricing: { mode: "configurable", unit: "piece", setup_fee: 40000, min_total: 80000,
        tiers: [{ min_qty: 1, unit_price: 12000 }, { min_qty: 10, unit_price: 8000 }, { min_qty: 30, unit_price: 5500 }],
        quantity: { min: 1, max: 300, step: 1, presets: [5, 10, 20, 50] } },
      options: [
        { key: "background", type: "select", required: true, label: L("רקע", "الخلفية", "Background"),
          choices: [
            { value: "white", label: L("לבן נקי", "أبيض", "Clean white") },
            { value: "styled", label: L("סטיילינג / לייפסטייל", "تنسيق / لايف ستايل", "Styled / lifestyle"), price: { mode: "per_unit", amount: 6000 }, lead_days: 2 },
          ] },
        { key: "retouch", type: "boolean", required: false, label: L("ריטוש מתקדם", "تنقيح متقدم", "Advanced retouch"), price: { mode: "per_unit", amount: 3000 } },
      ],
      rules: [],
    },
  },
  {
    key: "custom_quote", category: "commercials", kind: "custom", lead: 14,
    title: L("פרויקט לפי הצעת מחיר", "مشروع حسب عرض سعر", "Project by quote"),
    config: { pricing: { mode: "quote", unit: "piece", setup_fee: 0, min_total: 0, tiers: [], quantity: { min: 1, max: 1, step: 1, presets: [] } }, options: [], rules: [] },
  },
];
