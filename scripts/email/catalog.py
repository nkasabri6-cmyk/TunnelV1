"""TUNNEL email templates — default content (he / ar / en).
The database holds the editable versions; this file seeds version 1 ("default") which "restore original" returns to.
Run: python3 scripts/email/catalog.py  → supabase/migrations/20261203000028_email_templates_seed.sql + src/lib/email/catalog.ts
Variables use {{name}}. Every template also gets the greeting, the support footer and (for orders) the order details block."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
T = []
def t(key, category, audience, topic, he, ar, en, essential=False, marketing=False, sender="notifications", variables=(), cta_path=None):
    T.append(dict(key=key, category=category, audience=audience, topic=topic, essential=essential, marketing=marketing, sender=sender,
                  variables=list(variables), cta_path=cta_path, he=he, ar=ar, en=en))
# each locale: (subject, heading, body, cta_label)
# ---------------------------------------------------------------- 2. account
t("account.welcome", "account", "customer", "account",
  ("ברוכים הבאים ל-TUNNEL", "ברוכים הבאים, {{name}}", "החשבון שלך מוכן. אפשר לחפש בתי דפוס, מעצבים, צלמים ושילוט, להזמין ולעקוב אחרי הכול במקום אחד.", "להתחיל לחפש"),
  ("مرحبًا بك في TUNNEL", "أهلًا {{name}}", "حسابك جاهز. ابحث عن مطابع ومصممين ومصورين ولافتات، اطلب وتابع كل شيء في مكان واحد.", "ابدأ البحث"),
  ("Welcome to TUNNEL", "Welcome, {{name}}", "Your account is ready. Find print houses, designers, photographers and signage, order, and track everything in one place.", "Start exploring"),
  essential=True, cta_path="/")
t("account.verify_email", "account", "any", "security",
  ("אימות כתובת המייל שלך", "נשאר רק לאשר את המייל", "לחצו על הכפתור כדי לאמת את הכתובת ולהשלים את פתיחת החשבון. הקישור בתוקף ל-24 שעות.", "אימות המייל"),
  ("تأكيد بريدك الإلكتروني", "بقي تأكيد البريد فقط", "اضغط الزر لتأكيد العنوان وإكمال فتح الحساب. الرابط صالح 24 ساعة.", "تأكيد البريد"),
  ("Confirm your email", "One step left", "Tap the button to confirm your address and finish opening your account. The link is valid for 24 hours.", "Confirm email"),
  essential=True, sender="security", variables=["action_url"])
t("account.password_reset", "account", "any", "security",
  ("איפוס סיסמה ל-TUNNEL", "בקשה לאיפוס סיסמה", "קיבלנו בקשה לאפס את הסיסמה. אם לא ביקשתם, אפשר להתעלם מהמייל והסיסמה תישאר כפי שהיא.", "בחירת סיסמה חדשה"),
  ("إعادة تعيين كلمة المرور", "طلب إعادة تعيين كلمة المرور", "وصلنا طلب لإعادة تعيين كلمة المرور. إن لم تطلب ذلك تجاهل الرسالة.", "اختيار كلمة مرور جديدة"),
  ("Reset your TUNNEL password", "Password reset request", "We received a request to reset your password. If it wasn't you, ignore this email and nothing changes.", "Choose a new password"),
  essential=True, sender="security", variables=["action_url"])
t("account.otp", "account", "any", "security",
  ("קוד האימות שלך: {{code}}", "קוד אימות", "הקוד שלך הוא {{code}}. הוא בתוקף ל-10 דקות. לעולם אל תמסרו אותו לאף אחד.", None),
  ("رمز التحقق: {{code}}", "رمز التحقق", "رمزك هو {{code}}. صالح 10 دقائق. لا تشاركه مع أحد.", None),
  ("Your code: {{code}}", "Verification code", "Your code is {{code}}. It expires in 10 minutes. Never share it with anyone.", None),
  essential=True, sender="security", variables=["code"])
t("account.password_changed", "account", "any", "security",
  ("הסיסמה שלך שונתה", "הסיסמה עודכנה", "הסיסמה לחשבון שונתה ב-{{when}}. אם זה לא אתם, אפסו את הסיסמה מיד ופנו אלינו.", "איפוס סיסמה"),
  ("تم تغيير كلمة المرور", "تم تحديث كلمة المرور", "تم تغيير كلمة مرور حسابك في {{when}}. إن لم تكن أنت، أعد تعيينها فورًا وتواصل معنا.", "إعادة التعيين"),
  ("Your password was changed", "Password updated", "Your password was changed on {{when}}. If this wasn't you, reset it now and contact us.", "Reset password"),
  essential=True, sender="security", variables=["when"], cta_path="/forgot")
t("account.security_alert", "account", "any", "security",
  ("התראת אבטחה בחשבון TUNNEL", "זיהינו פעילות חדשה", "{{detail}} אם זה לא אתם, החליפו סיסמה ופנו לתמיכה.", "בדיקת החשבון"),
  ("تنبيه أمني في حساب TUNNEL", "رصدنا نشاطًا جديدًا", "{{detail}} إن لم تكن أنت، غيّر كلمة المرور وتواصل مع الدعم.", "فحص الحساب"),
  ("Security alert on your TUNNEL account", "New activity on your account", "{{detail}} If this wasn't you, change your password and contact support.", "Review account"),
  essential=True, sender="security", variables=["detail"], cta_path="/account")
t("account.application_received", "account", "business", "account",
  ("קיבלנו את בקשת ההצטרפות של {{business_name}}", "הבקשה התקבלה", "תודה {{contact_name}}. צוות TUNNEL יבדוק את הבקשה ויחזור אליכם. בקשה לא פותחת חשבון — אם תאושר תקבלו קישור אישי.", None),
  ("وصلنا طلب انضمام {{business_name}}", "تم استلام الطلب", "شكرًا {{contact_name}}. سيراجع فريق TUNNEL الطلب ويعود إليك. الطلب لا يفتح حسابًا — عند الموافقة ستصلك دعوة شخصية.", None),
  ("We received {{business_name}}'s application", "Application received", "Thanks {{contact_name}}. The TUNNEL team will review it and get back to you. Applying doesn't open an account — if approved you'll get a personal link.", None),
  essential=True, variables=["business_name", "contact_name"])
t("account.application_approved", "account", "business", "account",
  ("הבקשה של {{business_name}} אושרה", "מזל טוב — אושרתם", "בקשת ההצטרפות אושרה. בקרוב תקבלו מייל נפרד עם קישור אישי לפתיחת החשבון העסקי.", None),
  ("تمت الموافقة على طلب {{business_name}}", "مبروك — تمت الموافقة", "تمت الموافقة على طلب الانضمام. ستصلك قريبًا رسالة منفصلة برابط شخصي لفتح الحساب التجاري.", None),
  ("{{business_name}} is approved", "Congratulations — you're approved", "Your application was approved. You'll shortly get a separate email with a personal link to open your business account.", None),
  essential=True, variables=["business_name"])
t("account.application_rejected", "account", "business", "account",
  ("עדכון לגבי בקשת ההצטרפות של {{business_name}}", "הבקשה לא אושרה", "בדקנו את הבקשה ובשלב זה לא נוכל לאשר אותה. {{note}} אפשר להגיש בקשה חדשה בעתיד.", None),
  ("تحديث بشأن طلب {{business_name}}", "لم تتم الموافقة", "راجعنا الطلب ولا يمكننا الموافقة عليه حاليًا. {{note}} يمكن التقديم مجددًا لاحقًا.", None),
  ("An update on {{business_name}}'s application", "Not approved this time", "We reviewed your application and can't approve it right now. {{note}} You're welcome to apply again later.", None),
  essential=True, variables=["business_name", "note"])
t("account.application_needs_info", "account", "business", "account",
  ("חסרים כמה פרטים בבקשה של {{business_name}}", "צריך עוד כמה פרטים", "כדי להמשיך בבדיקה אנחנו צריכים: {{note}}. השיבו למייל הזה או פנו לתמיכה.", None),
  ("ينقص طلب {{business_name}} بعض التفاصيل", "نحتاج بعض التفاصيل", "لمتابعة المراجعة نحتاج: {{note}}. رُدّ على هذه الرسالة أو تواصل مع الدعم.", None),
  ("A few details missing for {{business_name}}", "We need a few more details", "To continue the review we need: {{note}}. Reply to this email or contact support.", None),
  essential=True, variables=["business_name", "note"])
t("account.business_invite", "account", "business", "account",
  ("הזמנה לפתיחת החשבון העסקי של {{business_name}}", "החשבון העסקי מחכה לכם", "זה הקישור האישי לפתיחת החשבון. הוא חד-פעמי ובתוקף עד {{valid_until}}, ומתאים רק לכתובת שאליה נשלח.", "פתיחת החשבון העסקי"),
  ("دعوة لفتح حساب {{business_name}} التجاري", "حسابك التجاري بانتظارك", "هذا رابطك الشخصي لفتح الحساب. لمرة واحدة وصالح حتى {{valid_until}} ولهذا العنوان فقط.", "فتح الحساب التجاري"),
  ("Open {{business_name}}'s business account", "Your business account is waiting", "Here's your personal link to open the account. It works once, until {{valid_until}}, and only for this address.", "Open business account"),
  essential=True, sender="security", variables=["business_name", "valid_until", "action_url"])
t("account.team_invite", "account", "business", "account",
  ("{{inviter}} מזמין אותך להצטרף ל-{{org_name}} ב-TUNNEL", "הוזמנת לצוות", "{{inviter}} הזמין/ה אותך להצטרף ל-{{org_name}} בתפקיד {{role}}.", "הצטרפות לצוות"),
  ("{{inviter}} يدعوك للانضمام إلى {{org_name}} في TUNNEL", "تمت دعوتك للفريق", "دعاك {{inviter}} للانضمام إلى {{org_name}} بدور {{role}}.", "الانضمام للفريق"),
  ("{{inviter}} invited you to {{org_name}} on TUNNEL", "You're invited to the team", "{{inviter}} invited you to join {{org_name}} as {{role}}.", "Join the team"),
  essential=True, variables=["inviter", "org_name", "role", "action_url"])
t("account.store_published", "account", "business", "account",
  ("החנות של {{org_name}} באוויר", "החנות פורסמה במרקטפלייס", "החנות עברה בדיקה ופורסמה. לקוחות יכולים למצוא ולהזמין מכם.", "לצפייה בחנות"),
  ("متجر {{org_name}} منشور", "تم نشر المتجر في السوق", "اجتاز المتجر المراجعة ونُشر. يمكن للزبائن إيجادك والطلب منك.", "عرض المتجر"),
  ("{{org_name}} is live", "Your store is published", "Your store passed review and is now live. Customers can find you and order.", "View store"),
  essential=True, variables=["org_name"])
# ---------------------------------------------------------------- 3. orders
O = dict(sender="orders", variables=["order_number", "vendor_name", "total"])
t("order.received", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} התקבלה", "ההזמנה נשלחה ל-{{vendor_name}}", "ההזמנה התקבלה ונשלחה לעסק לאישור. נעדכן בכל שלב.", "צפייה בהזמנה"),
  ("تم استلام الطلب {{order_number}}", "أُرسل الطلب إلى {{vendor_name}}", "استلمنا طلبك وأُرسل للعمل للموافقة. سنحدّثك في كل مرحلة.", "عرض الطلب"),
  ("Order {{order_number}} received", "Sent to {{vendor_name}}", "We got your order and sent it to the business to confirm. We'll update you at every step.", "View order"),
  essential=True, **O)
t("order.accepted", "orders", "customer", "orders",
  ("{{vendor_name}} אישר את ההזמנה {{order_number}}", "ההזמנה אושרה", "העסק אישר את ההזמנה ומתחיל לעבוד עליה.", "צפייה בהזמנה"),
  ("وافق {{vendor_name}} على الطلب {{order_number}}", "تمت الموافقة على الطلب", "وافق العمل على طلبك وبدأ العمل عليه.", "عرض الطلب"),
  ("{{vendor_name}} confirmed order {{order_number}}", "Order confirmed", "The business confirmed your order and is starting work.", "View order"), essential=True, **O)
t("order.preparing", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} בהכנה", "מתחילים להכין", "{{vendor_name}} מכין את ההזמנה. אם צריך קבצים או אישור — נבקש כאן.", "צפייה בהזמנה"),
  ("الطلب {{order_number}} قيد التحضير", "بدأ التحضير", "يحضّر {{vendor_name}} طلبك. إن احتجنا ملفات أو موافقة سنطلبها هنا.", "عرض الطلب"),
  ("Order {{order_number}} is being prepared", "Getting things ready", "{{vendor_name}} is preparing your order. If files or approval are needed, we'll ask here.", "View order"), **O)
t("order.in_production", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} בייצור", "בייצור", "ההזמנה עברה לייצור אצל {{vendor_name}}.", "מעקב"),
  ("الطلب {{order_number}} قيد الإنتاج", "قيد الإنتاج", "انتقل طلبك إلى الإنتاج لدى {{vendor_name}}.", "متابعة"),
  ("Order {{order_number}} is in production", "In production", "Your order is in production at {{vendor_name}}.", "Track"), **O)
t("order.ready", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} מוכנה", "ההזמנה מוכנה", "{{vendor_name}} סיים את העבודה. נעדכן כשהיא יוצאת אליכם.", "צפייה בהזמנה"),
  ("الطلب {{order_number}} جاهز", "الطلب جاهز", "أنهى {{vendor_name}} العمل. سنخبرك عند خروجه إليك.", "عرض الطلب"),
  ("Order {{order_number}} is ready", "Your order is ready", "{{vendor_name}} finished the work. We'll tell you when it's on its way.", "View order"), **O)
t("order.shipped", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} יצאה למשלוח", "בדרך אליכם", "ההזמנה נמסרה לשליח. {{tracking}}", "מעקב"),
  ("خرج الطلب {{order_number}} للتوصيل", "في الطريق إليك", "سُلّم الطلب لشركة التوصيل. {{tracking}}", "متابعة"),
  ("Order {{order_number}} has shipped", "On its way", "Your order was handed to the courier. {{tracking}}", "Track"), essential=True, **O)
t("order.ready_pickup", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} מוכנה לאיסוף", "אפשר לאסוף", "ההזמנה מחכה לכם אצל {{vendor_name}}. {{pickup_details}}", "פרטי האיסוף"),
  ("الطلب {{order_number}} جاهز للاستلام", "يمكنك الاستلام", "طلبك بانتظارك لدى {{vendor_name}}. {{pickup_details}}", "تفاصيل الاستلام"),
  ("Order {{order_number}} is ready for pickup", "Ready for pickup", "Your order is waiting at {{vendor_name}}. {{pickup_details}}", "Pickup details"), essential=True, **O)
t("order.delivered", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} סופקה", "ההזמנה הגיעה", "ההזמנה סומנה כסופקה. אם משהו לא תקין — דווחו בעמוד ההזמנה.", "צפייה בהזמנה"),
  ("تم تسليم الطلب {{order_number}}", "وصل الطلب", "تم تسليم الطلب. إن كان هناك خلل أبلغ من صفحة الطلب.", "عرض الطلب"),
  ("Order {{order_number}} delivered", "Your order arrived", "The order was marked delivered. If something's wrong, report it on the order page.", "View order"), essential=True, **O)
t("order.delayed", "orders", "customer", "orders",
  ("עיכוב בהזמנה {{order_number}}", "יש עיכוב קטן", "{{vendor_name}} עדכן שההזמנה תתעכב. {{note}} מועד חדש משוער: {{new_date}}.", "צפייה בהזמנה"),
  ("تأخير في الطلب {{order_number}}", "هناك تأخير بسيط", "أبلغ {{vendor_name}} بتأخر الطلب. {{note}} الموعد المتوقع: {{new_date}}.", "عرض الطلب"),
  ("Order {{order_number}} is delayed", "A short delay", "{{vendor_name}} said the order will be delayed. {{note}} New estimate: {{new_date}}.", "View order"), essential=True, **O)
t("order.changed", "orders", "customer", "orders",
  ("שינוי בהזמנה {{order_number}}", "ההזמנה עודכנה", "{{vendor_name}} עדכן את ההזמנה: {{note}}", "לפרטים"),
  ("تغيير في الطلب {{order_number}}", "تم تحديث الطلب", "حدّث {{vendor_name}} الطلب: {{note}}", "التفاصيل"),
  ("Change to order {{order_number}}", "Your order was updated", "{{vendor_name}} updated your order: {{note}}", "Details"), essential=True, **O)
t("order.cancelled", "orders", "customer", "orders",
  ("ההזמנה {{order_number}} בוטלה", "ההזמנה בוטלה", "ההזמנה ב-{{vendor_name}} בוטלה. לא בוצע חיוב. {{note}}", "חיפוש חלופה"),
  ("تم إلغاء الطلب {{order_number}}", "أُلغي الطلب", "أُلغي طلبك لدى {{vendor_name}}. لم يتم أي خصم. {{note}}", "البحث عن بديل"),
  ("Order {{order_number}} was cancelled", "Order cancelled", "Your order with {{vendor_name}} was cancelled. You weren't charged. {{note}}", "Find an alternative"), essential=True, cta_path="/search", sender="orders", variables=["order_number", "vendor_name", "total"])
t("order.refund", "orders", "customer", "payments",
  ("החזר כספי להזמנה {{order_number}}", "בוצע החזר", "החזר של {{amount}} בוצע לאמצעי התשלום. הזמן להופעה בחשבון תלוי בחברת האשראי.", "צפייה בהזמנה"),
  ("استرداد للطلب {{order_number}}", "تم الاسترداد", "تم استرداد {{amount}} لوسيلة الدفع. وقت الظهور يعتمد على شركة البطاقة.", "عرض الطلب"),
  ("Refund for order {{order_number}}", "Refund issued", "A refund of {{amount}} was issued to your payment method. Timing depends on your card issuer.", "View order"), essential=True, sender="billing", variables=["order_number", "amount"])
t("order.review_request", "orders", "customer", "reviews",
  ("איך היה עם {{vendor_name}}?", "נשמח לדירוג", "ההזמנה {{order_number}} הושלמה. דירוג קצר עוזר ללקוחות אחרים ול-{{vendor_name}}.", "דירוג העסק"),
  ("كيف كانت تجربتك مع {{vendor_name}}؟", "يسعدنا تقييمك", "اكتمل الطلب {{order_number}}. تقييم قصير يساعد الآخرين و{{vendor_name}}.", "تقييم العمل"),
  ("How was {{vendor_name}}?", "Rate your order", "Order {{order_number}} is complete. A quick rating helps other customers and {{vendor_name}}.", "Rate the business"), **O)
t("order.cart_abandoned", "orders", "customer", "cart",
  ("השארתם משהו בסל", "הסל שלכם מחכה", "{{items_count}} פריטים מחכים בסל. המחירים והזמינות מתעדכנים — כדאי לסיים את ההזמנה.", "חזרה לסל"),
  ("تركت شيئًا في السلة", "سلتك بانتظارك", "{{items_count}} عناصر بانتظارك. الأسعار والتوفر تتغير — أكمل طلبك.", "العودة للسلة"),
  ("You left something in your cart", "Your cart is waiting", "{{items_count}} items are waiting. Prices and availability change — finish your order.", "Back to cart"), cta_path="/cart", variables=["items_count"])
# ---------------------------------------------------------------- 4. quotes
Q = dict(sender="orders")
t("quote.request_new", "quotes", "business", "quotes",
  ("בקשה חדשה להצעת מחיר: {{request_title}}", "לקוח מבקש הצעת מחיר", "{{buyer_name}} מבקש הצעה ל-{{request_title}}. הלקוח ישווה בין הצעות — מהירות עוזרת.", "מענה לבקשה"),
  ("طلب عرض سعر جديد: {{request_title}}", "زبون يطلب عرض سعر", "يطلب {{buyer_name}} عرضًا لـ {{request_title}}. سيقارن بين العروض — السرعة تساعد.", "الرد على الطلب"),
  ("New quote request: {{request_title}}", "A customer wants a quote", "{{buyer_name}} wants a quote for {{request_title}}. They'll compare offers — speed helps.", "Reply"), variables=["buyer_name", "request_title"], **Q)
t("quote.received", "quotes", "customer", "quotes",
  ("התקבלה הצעת מחיר מ-{{vendor_name}}", "הצעה חדשה מחכה לך", "{{vendor_name}} שלח הצעה ל-{{request_title}}. ההצעה בתוקף עד {{valid_until}}.", "צפייה בהצעה"),
  ("وصل عرض سعر من {{vendor_name}}", "عرض جديد بانتظارك", "أرسل {{vendor_name}} عرضًا لـ {{request_title}}. صالح حتى {{valid_until}}.", "عرض العرض"),
  ("New quote from {{vendor_name}}", "A new offer is waiting", "{{vendor_name}} sent an offer for {{request_title}}. Valid until {{valid_until}}.", "View offer"), essential=True, variables=["vendor_name", "valid_until"], **Q)
t("quote.updated", "quotes", "customer", "quotes",
  ("הצעת המחיר מ-{{vendor_name}} עודכנה", "ההצעה עודכנה", "{{vendor_name}} עדכן את ההצעה. כדאי לבדוק את המחיר והתנאים החדשים.", "צפייה בהצעה"),
  ("تم تحديث عرض {{vendor_name}}", "تم تحديث العرض", "حدّث {{vendor_name}} العرض. راجع السعر والشروط الجديدة.", "عرض العرض"),
  ("{{vendor_name}} updated the quote", "Quote updated", "{{vendor_name}} updated the offer. Check the new price and terms.", "View offer"), variables=["vendor_name"], **Q)
t("quote.reminder", "quotes", "customer", "quotes",
  ("הצעת המחיר מ-{{vendor_name}} מחכה לך", "תזכורת: הצעה ממתינה", "ההצעה עדיין פתוחה. אשרו, בקשו שינוי או דחו — כדי שהעסק יוכל להתכונן.", "צפייה בהצעה"),
  ("عرض {{vendor_name}} بانتظارك", "تذكير: عرض بانتظارك", "العرض ما زال مفتوحًا. وافق أو اطلب تغييرًا أو ارفض ليستعد العمل.", "عرض العرض"),
  ("Your quote from {{vendor_name}} is waiting", "Reminder: an offer is waiting", "The offer is still open. Accept, ask for a change or decline so the business can plan.", "View offer"), variables=["vendor_name"], **Q)
t("quote.accepted", "quotes", "business", "quotes",
  ("{{buyer_name}} אישר את ההצעה שלכם", "ההצעה אושרה", "ההצעה הפכה להזמנה {{order_number}}. אפשר להתחיל לעבוד.", "להזמנה"),
  ("وافق {{buyer_name}} على عرضك", "تمت الموافقة على العرض", "أصبح العرض طلبًا {{order_number}}. يمكنك البدء.", "إلى الطلب"),
  ("{{buyer_name}} accepted your quote", "Quote accepted", "Your offer became order {{order_number}}. You can start.", "Open order"), essential=True, variables=["buyer_name", "order_number"], **Q)
t("quote.declined", "quotes", "business", "quotes",
  ("ההצעה ל-{{buyer_name}} לא נבחרה", "הלקוח בחר הצעה אחרת", "תודה על ההצעה. {{note}}", None),
  ("لم يُختر عرضك لـ {{buyer_name}}", "اختار الزبون عرضًا آخر", "شكرًا على العرض. {{note}}", None),
  ("Your quote to {{buyer_name}} wasn't chosen", "The customer chose another offer", "Thanks for the offer. {{note}}", None), variables=["buyer_name", "note"], **Q)
t("quote.expiring", "quotes", "customer", "quotes",
  ("הצעת המחיר מ-{{vendor_name}} פגה בקרוב", "נשארו {{days_left}} ימים", "ההצעה בתוקף עד {{valid_until}}. אחרי זה המחיר והזמינות עלולים להשתנות.", "צפייה בהצעה"),
  ("عرض {{vendor_name}} ينتهي قريبًا", "بقي {{days_left}} أيام", "العرض صالح حتى {{valid_until}}. بعدها قد يتغير السعر والتوفر.", "عرض العرض"),
  ("Your quote from {{vendor_name}} expires soon", "{{days_left}} days left", "The offer is valid until {{valid_until}}. After that price and availability may change.", "View offer"), variables=["vendor_name", "valid_until", "days_left"], **Q)
t("quote.converted", "quotes", "customer", "orders",
  ("ההצעה הפכה להזמנה {{order_number}}", "ההזמנה נפתחה", "אישרתם את ההצעה של {{vendor_name}}. ההזמנה {{order_number}} פתוחה ומעודכנת בעמוד ההזמנה.", "צפייה בהזמנה"),
  ("أصبح العرض طلبًا {{order_number}}", "تم فتح الطلب", "وافقت على عرض {{vendor_name}}. الطلب {{order_number}} مفتوح.", "عرض الطلب"),
  ("Your quote became order {{order_number}}", "Order opened", "You accepted {{vendor_name}}'s offer. Order {{order_number}} is open.", "View order"), essential=True, variables=["order_number", "vendor_name"], **Q)
# ---------------------------------------------------------------- 5. payments (legal documents come from an accounting system)
B = dict(sender="billing")
t("pay.success", "payments", "customer", "payments", ("התשלום התקבל — {{amount}}", "תודה, התשלום התקבל", "קיבלנו תשלום של {{amount}} עבור {{order_number}}. מסמך חשבונאי יישלח בנפרד ממערכת החשבונות.", "צפייה בהזמנה"),
  ("تم استلام الدفع — {{amount}}", "شكرًا، استلمنا الدفع", "استلمنا {{amount}} مقابل {{order_number}}. يُرسل المستند المحاسبي منفصلًا من نظام المحاسبة.", "عرض الطلب"),
  ("Payment received — {{amount}}", "Thanks, payment received", "We received {{amount}} for {{order_number}}. The accounting document is sent separately by the accounting system.", "View order"), essential=True, variables=["amount", "order_number"], **B)
t("pay.failed", "payments", "customer", "payments", ("התשלום לא עבר", "התשלום נכשל", "ניסיון התשלום עבור {{order_number}} לא הצליח: {{reason}}. לא בוצע חיוב.", "ניסיון חוזר"),
  ("لم ينجح الدفع", "فشل الدفع", "لم تنجح محاولة الدفع لـ {{order_number}}: {{reason}}. لم يتم أي خصم.", "إعادة المحاولة"),
  ("Payment didn't go through", "Payment failed", "The payment for {{order_number}} failed: {{reason}}. You weren't charged.", "Try again"), essential=True, variables=["order_number", "reason"], **B)
t("pay.request", "payments", "customer", "payments", ("בקשת תשלום מ-{{vendor_name}}", "בקשת תשלום", "{{vendor_name}} מבקש תשלום של {{amount}} עבור {{order_number}}.", "לתשלום"),
  ("طلب دفع من {{vendor_name}}", "طلب دفع", "يطلب {{vendor_name}} دفع {{amount}} مقابل {{order_number}}.", "الدفع"),
  ("Payment request from {{vendor_name}}", "Payment request", "{{vendor_name}} requests {{amount}} for {{order_number}}.", "Pay now"), essential=True, variables=["vendor_name", "amount", "order_number"], **B)
t("pay.reminder", "payments", "customer", "payments", ("תזכורת לתשלום — {{order_number}}", "תשלום ממתין", "נשאר לתשלום {{amount}} עבור {{order_number}}.", "לתשלום"),
  ("تذكير بالدفع — {{order_number}}", "دفعة بانتظارك", "متبقٍ {{amount}} مقابل {{order_number}}.", "الدفع"),
  ("Payment reminder — {{order_number}}", "Payment due", "{{amount}} is still due for {{order_number}}.", "Pay now"), essential=True, variables=["amount", "order_number"], **B)
t("pay.invoice", "payments", "customer", "payments", ("חשבונית מס {{doc_number}}", "החשבונית שלך", "מצורפת חשבונית מס {{doc_number}} שהופקה במערכת החשבונות של {{issuer}}.", "הורדת המסמך"),
  ("فاتورة ضريبية {{doc_number}}", "فاتورتك", "مرفقة الفاتورة الضريبية {{doc_number}} الصادرة من نظام محاسبة {{issuer}}.", "تنزيل المستند"),
  ("Tax invoice {{doc_number}}", "Your invoice", "Attached is tax invoice {{doc_number}} issued by {{issuer}}'s accounting system.", "Download"), essential=True, variables=["doc_number", "issuer", "action_url"], **B)
t("pay.receipt", "payments", "customer", "payments", ("קבלה {{doc_number}}", "הקבלה שלך", "קבלה {{doc_number}} על {{amount}}, הופקה במערכת החשבונות של {{issuer}}.", "הורדת המסמך"),
  ("إيصال {{doc_number}}", "إيصالك", "إيصال {{doc_number}} بمبلغ {{amount}} من نظام محاسبة {{issuer}}.", "تنزيل المستند"),
  ("Receipt {{doc_number}}", "Your receipt", "Receipt {{doc_number}} for {{amount}}, issued by {{issuer}}'s accounting system.", "Download"), essential=True, variables=["doc_number", "amount", "issuer", "action_url"], **B)
t("pay.credit_note", "payments", "customer", "payments", ("חשבונית זיכוי {{doc_number}}", "חשבונית זיכוי", "הופקה חשבונית זיכוי {{doc_number}} על {{amount}}.", "הורדת המסמך"),
  ("إشعار دائن {{doc_number}}", "إشعار دائن", "صدر إشعار دائن {{doc_number}} بمبلغ {{amount}}.", "تنزيل المستند"),
  ("Credit note {{doc_number}}", "Credit note", "Credit note {{doc_number}} for {{amount}} was issued.", "Download"), essential=True, variables=["doc_number", "amount", "action_url"], **B)
t("pay.refund_confirmed", "payments", "customer", "payments", ("אישור החזר — {{amount}}", "ההחזר אושר", "החזר של {{amount}} עבור {{order_number}} אושר ונשלח לאמצעי התשלום.", None),
  ("تأكيد الاسترداد — {{amount}}", "تمت الموافقة على الاسترداد", "تمت الموافقة على استرداد {{amount}} لـ {{order_number}}.", None),
  ("Refund confirmed — {{amount}}", "Refund confirmed", "A refund of {{amount}} for {{order_number}} was approved and sent to your payment method.", None), essential=True, variables=["amount", "order_number"], **B)
t("pay.settlement", "payments", "business", "business_reports", ("דוח התחשבנות {{period}}", "דוח התחשבנות", "מחזור {{gross}}, עמלת TUNNEL {{commission}}, לתשלום אליכם {{net}}.", "לדוח המלא"),
  ("تقرير التسوية {{period}}", "تقرير التسوية", "المبيعات {{gross}}، عمولة TUNNEL {{commission}}، المستحق لك {{net}}.", "التقرير الكامل"),
  ("Settlement report {{period}}", "Settlement report", "Sales {{gross}}, TUNNEL commission {{commission}}, payable to you {{net}}.", "Full report"), essential=True, variables=["period", "gross", "commission", "net"], **B)
t("pay.commissions", "payments", "business", "business_reports", ("פירוט עמלות TUNNEL — {{period}}", "פירוט עמלות", "סה״כ עמלות {{commission}} על {{orders_count}} הזמנות (10% לפני מע״מ, ללא משלוח).", "לפירוט"),
  ("تفصيل عمولات TUNNEL — {{period}}", "تفصيل العمولات", "مجموع العمولات {{commission}} على {{orders_count}} طلبات (10% قبل الضريبة، دون التوصيل).", "التفصيل"),
  ("TUNNEL commission statement — {{period}}", "Commission statement", "Total commission {{commission}} on {{orders_count}} orders (10% before VAT, excluding shipping).", "Details"), essential=True, variables=["period", "commission", "orders_count"], **B)
t("pay.payout", "payments", "business", "business_reports", ("הועברו אליכם {{amount}}", "העברה בוצעה", "העברנו {{amount}} לחשבון שהוגדר. אסמכתא: {{reference}}.", "לפירוט"),
  ("حُوّل إليك {{amount}}", "تم التحويل", "حوّلنا {{amount}} للحساب المحدد. المرجع: {{reference}}.", "التفصيل"),
  ("{{amount}} paid out to you", "Payout sent", "We sent {{amount}} to your account. Reference: {{reference}}.", "Details"), essential=True, variables=["amount", "reference"], **B)
t("pay.subscription_renewed", "payments", "business", "payments", ("המנוי חודש — {{plan}}", "המנוי חודש", "מנוי {{plan}} חודש עד {{until}}. סכום: {{amount}}.", "לפרטי המנוי"),
  ("تم تجديد الاشتراك — {{plan}}", "تم التجديد", "تم تجديد اشتراك {{plan}} حتى {{until}}. المبلغ: {{amount}}.", "تفاصيل الاشتراك"),
  ("Subscription renewed — {{plan}}", "Renewed", "Your {{plan}} plan renewed until {{until}}. Amount: {{amount}}.", "Plan details"), essential=True, variables=["plan", "until", "amount"], **B)
t("pay.subscription_failed", "payments", "business", "payments", ("החיוב על המנוי נכשל", "צריך לעדכן אמצעי תשלום", "לא הצלחנו לחייב את מנוי {{plan}}: {{reason}}. עדכנו אמצעי תשלום כדי לא לאבד גישה.", "עדכון תשלום"),
  ("فشل خصم الاشتراك", "حدّث وسيلة الدفع", "لم نتمكن من خصم اشتراك {{plan}}: {{reason}}. حدّث وسيلة الدفع.", "تحديث الدفع"),
  ("Subscription payment failed", "Update your payment method", "We couldn't charge your {{plan}} plan: {{reason}}. Update your payment method to keep access.", "Update payment"), essential=True, variables=["plan", "reason"], **B)
# ---------------------------------------------------------------- 6. projects & creative
P = dict(variables=["project_title", "org_name"])
for key, he, ar, en, ess in [
  ("project.new", ("פרויקט חדש נפתח: {{project_title}}", "הפרויקט התחיל", "{{org_name}} פתח את הפרויקט {{project_title}}. כל העדכונים יגיעו לכאן.", "לפרויקט"),
     ("مشروع جديد: {{project_title}}", "بدأ المشروع", "فتح {{org_name}} مشروع {{project_title}}. ستصلك كل التحديثات هنا.", "إلى المشروع"),
     ("New project: {{project_title}}", "Your project has started", "{{org_name}} opened {{project_title}}. All updates will come here.", "Open project"), False),
  ("project.sketch_ready", ("סקיצה חדשה מוכנה — {{project_title}}", "סקיצה מחכה לך", "{{org_name}} העלה סקיצה לצפייה. אפשר להגיב ישירות במערכת.", "צפייה בסקיצה"),
     ("مسودة جديدة جاهزة — {{project_title}}", "مسودة بانتظارك", "رفع {{org_name}} مسودة للمعاينة. علّق مباشرة في النظام.", "عرض المسودة"),
     ("New sketch ready — {{project_title}}", "A sketch is waiting", "{{org_name}} uploaded a sketch. Comment directly in the system.", "View sketch"), False),
  ("project.awaiting_approval", ("עבודה ממתינה לאישורך — {{project_title}}", "מחכים לאישור שלך", "העבודה מוכנה לאישור. כל עוד היא לא מאושרת — לא ממשיכים לייצור.", "לאישור"),
     ("عمل بانتظار موافقتك — {{project_title}}", "بانتظار موافقتك", "العمل جاهز للموافقة. لن ننتقل للإنتاج قبل موافقتك.", "الموافقة"),
     ("Waiting for your approval — {{project_title}}", "Your approval is needed", "The work is ready for approval. Nothing goes to production until you approve.", "Review"), True),
  ("project.revision_requested", ("התבקשו תיקונים — {{project_title}}", "בקשת תיקונים", "הלקוח ביקש תיקונים: {{note}}", "לפרטים"),
     ("طُلبت تعديلات — {{project_title}}", "طلب تعديلات", "طلب الزبون تعديلات: {{note}}", "التفاصيل"),
     ("Revisions requested — {{project_title}}", "Revisions requested", "The customer asked for changes: {{note}}", "Details"), True),
  ("project.design_approved", ("העיצוב אושר — {{project_title}}", "העיצוב אושר", "הלקוח אישר את העיצוב. אפשר להמשיך לשלב הבא.", "לפרויקט"),
     ("تمت الموافقة على التصميم — {{project_title}}", "تمت الموافقة على التصميم", "وافق الزبون على التصميم. يمكن الانتقال للمرحلة التالية.", "إلى المشروع"),
     ("Design approved — {{project_title}}", "Design approved", "The customer approved the design. You can move to the next step.", "Open project"), True),
  ("project.proof_ready", ("הגהה מוכנה — {{project_title}}", "הגהה לאישור", "ההגהה מוכנה. בדקו טקסטים, צבעים ומידות לפני ייצור.", "לבדיקת ההגהה"),
     ("بروفة جاهزة — {{project_title}}", "بروفة للموافقة", "البروفة جاهزة. راجع النصوص والألوان والمقاسات قبل الإنتاج.", "مراجعة البروفة"),
     ("Proof ready — {{project_title}}", "Proof to approve", "Your proof is ready. Check text, colours and sizes before production.", "Review proof"), True),
  ("project.proof_approved", ("ההגהה אושרה — {{project_title}}", "ההגהה אושרה", "ההגהה אושרה. ממשיכים לייצור.", "לפרויקט"),
     ("تمت الموافقة على البروفة — {{project_title}}", "تمت الموافقة", "تمت الموافقة على البروفة. ننتقل للإنتاج.", "إلى المشروع"),
     ("Proof approved — {{project_title}}", "Proof approved", "The proof was approved. Moving to production.", "Open project"), True),
  ("project.progress", ("עדכון התקדמות — {{project_title}}", "עדכון בפרויקט", "{{done}} מתוך {{total_steps}} שלבים הושלמו. {{note}}", "לפרויקט"),
     ("تحديث التقدم — {{project_title}}", "تحديث المشروع", "اكتمل {{done}} من {{total_steps}} مراحل. {{note}}", "إلى المشروع"),
     ("Progress update — {{project_title}}", "Project update", "{{done}} of {{total_steps}} steps done. {{note}}", "Open project"), False),
  ("project.deadline_reminder", ("תזכורת: יעד ב-{{due_date}} — {{project_title}}", "תאריך יעד מתקרב", "היעד של {{project_title}} הוא {{due_date}}.", "לפרויקט"),
     ("تذكير: الموعد {{due_date}} — {{project_title}}", "الموعد يقترب", "موعد {{project_title}} هو {{due_date}}.", "إلى المشروع"),
     ("Reminder: due {{due_date}} — {{project_title}}", "Deadline coming up", "{{project_title}} is due on {{due_date}}.", "Open project"), False),
  ("project.files_ready", ("הקבצים הסופיים מוכנים — {{project_title}}", "הקבצים מוכנים להורדה", "הקבצים הסופיים זמינים להורדה מאובטחת במערכת.", "הורדת הקבצים"),
     ("الملفات النهائية جاهزة — {{project_title}}", "الملفات جاهزة للتنزيل", "الملفات النهائية متاحة للتنزيل الآمن في النظام.", "تنزيل الملفات"),
     ("Final files ready — {{project_title}}", "Files ready to download", "Your final files are available for secure download.", "Download files"), True),
  ("project.completed", ("הפרויקט הושלם — {{project_title}}", "סיימנו", "{{org_name}} סגר את הפרויקט. תודה! נשמח לדירוג.", "דירוג"),
     ("اكتمل المشروع — {{project_title}}", "انتهينا", "أغلق {{org_name}} المشروع. شكرًا! يسعدنا تقييمك.", "التقييم"),
     ("Project completed — {{project_title}}", "All done", "{{org_name}} closed the project. Thank you! We'd love a rating.", "Rate"), False)]:
  t(key, "projects", "customer", "projects", he, ar, en, essential=ess, **P)
# ---------------------------------------------------------------- 7. outdoor
OD = dict(sender="orders", variables=["campaign_name", "vendor_name", "order_number"])
for key, aud, he, ar, en, ess in [
  ("outdoor.booking_request", "business", ("בקשה חדשה לשלטים: {{campaign_name}}", "לקוח מבקש שלטים", "התקבלה בקשה לשלטים בקמפיין {{campaign_name}}. השלטים שמורים עד שתענו.", "לבקשה"),
     ("طلب لوحات جديد: {{campaign_name}}", "زبون يطلب لوحات", "وصل طلب لوحات لحملة {{campaign_name}}. اللوحات محجوزة حتى ترد.", "إلى الطلب"),
     ("New site request: {{campaign_name}}", "A customer wants your sites", "A request for sites in {{campaign_name}} arrived. Sites are held until you answer.", "Open request"), True),
  ("outdoor.availability_confirmed", "customer", ("הזמינות אושרה — {{campaign_name}}", "השלטים פנויים", "{{vendor_name}} אישר שהשלטים פנויים בתאריכים שבחרתם.", "לקמפיין"),
     ("تم تأكيد التوفر — {{campaign_name}}", "اللوحات متاحة", "أكد {{vendor_name}} توفر اللوحات في تواريخك.", "إلى الحملة"),
     ("Availability confirmed — {{campaign_name}}", "Your sites are free", "{{vendor_name}} confirmed the sites are free on your dates.", "Open campaign"), True),
  ("outdoor.period_confirmed", "customer", ("תקופת הפרסום אושרה — {{campaign_name}}", "התאריכים נעולים", "תקופת הפרסום אושרה ושמורה ביומן של {{vendor_name}}.", "לקמפיין"),
     ("تم تأكيد فترة النشر — {{campaign_name}}", "التواريخ محجوزة", "تم تأكيد فترة النشر في جدول {{vendor_name}}.", "إلى الحملة"),
     ("Posting period confirmed — {{campaign_name}}", "Dates locked", "Your posting period is confirmed in {{vendor_name}}'s calendar.", "Open campaign"), True),
  ("outdoor.campaign_confirmed", "customer", ("הקמפיין אושר — {{order_number}}", "{{vendor_name}} אישר את הקמפיין", "השלטים שמורים לכם. השלב הבא: חומרי הפרסום להדפסה.", "לקמפיין"),
     ("تم تأكيد الحملة — {{order_number}}", "أكد {{vendor_name}} الحملة", "اللوحات محجوزة لك. الخطوة التالية: مواد الإعلان للطباعة.", "إلى الحملة"),
     ("Campaign confirmed — {{order_number}}", "{{vendor_name}} confirmed your campaign", "Your sites are reserved. Next step: artwork for printing.", "Open campaign"), True),
  ("outdoor.artwork_reminder", "customer", ("תזכורת: חומרי פרסום ל-{{campaign_name}}", "מחכים לקובץ", "כדי להספיק להדפיס ולהתקין עד {{starts}}, העלו את הקובץ עד {{deadline}}.", "העלאת קובץ"),
     ("تذكير: مواد الإعلان لـ {{campaign_name}}", "بانتظار الملف", "لنطبع ونركّب قبل {{starts}} ارفع الملف حتى {{deadline}}.", "رفع الملف"),
     ("Reminder: artwork for {{campaign_name}}", "We need your file", "To print and install by {{starts}}, upload the file by {{deadline}}.", "Upload file"), True),
  ("outdoor.design_approved", "customer", ("העיצוב לשלטים אושר", "העיצוב אושר לפרסום", "{{vendor_name}} בדק ואישר את הקובץ להדפסה.", "לקמפיין"),
     ("تمت الموافقة على تصميم اللوحات", "تمت الموافقة للنشر", "راجع {{vendor_name}} الملف ووافق عليه للطباعة.", "إلى الحملة"),
     ("Artwork approved", "Approved for posting", "{{vendor_name}} checked and approved the file for printing.", "Open campaign"), True),
  ("outdoor.starts_soon", "customer", ("הקמפיין מתחיל ב-{{starts}}", "עוד מעט באוויר", "השלטים יותקנו לקראת {{starts}}. נשלח צילומי הוכחה אחרי ההתקנה.", "לקמפיין"),
     ("تبدأ الحملة في {{starts}}", "قريبًا على الطريق", "ستُركَّب اللوحات قبل {{starts}}. سنرسل صور الإثبات بعد التركيب.", "إلى الحملة"),
     ("Your campaign starts {{starts}}", "Almost live", "Sites will be installed for {{starts}}. Proof photos follow after installation.", "Open campaign"), False),
  ("outdoor.installing", "customer", ("השלטים בהדפסה והתקנה — {{order_number}}", "בעבודה", "{{vendor_name}} מדפיס ומתקין את השלטים.", "לקמפיין"),
     ("اللوحات قيد الطباعة والتركيب — {{order_number}}", "قيد العمل", "يطبع {{vendor_name}} اللوحات ويركّبها.", "إلى الحملة"),
     ("Printing and installing — {{order_number}}", "In progress", "{{vendor_name}} is printing and installing your sites.", "Open campaign"), False),
  ("outdoor.installed", "customer", ("השלטים הותקנו — {{order_number}}", "הקמפיין באוויר", "{{vendor_name}} סיים את ההתקנה. צילומי ההוכחה מאושרים יופיעו בעמוד הקמפיין.", "לקמפיין"),
     ("تم تركيب اللوحات — {{order_number}}", "الحملة على الطريق", "أنهى {{vendor_name}} التركيب. ستظهر صور الإثبات المعتمدة في صفحة الحملة.", "إلى الحملة"),
     ("Sites installed — {{order_number}}", "Your campaign is live", "{{vendor_name}} finished installing. Approved proof photos appear on the campaign page.", "Open campaign"), True),
  ("outdoor.proof_photo", "customer", ("צילום הוכחה חדש — {{order_number}}", "צילום הוכחת ביצוע", "{{vendor_name}} אישר צילום חדש של השלט שלכם.", "לצילומים"),
     ("صورة إثبات جديدة — {{order_number}}", "صورة إثبات التنفيذ", "اعتمد {{vendor_name}} صورة جديدة للوحتك.", "إلى الصور"),
     ("New proof photo — {{order_number}}", "Proof of posting", "{{vendor_name}} approved a new photo of your site.", "See photos"), False),
  ("outdoor.issue", "customer", ("עדכון על שלט בקמפיין {{campaign_name}}", "תקלה או עיכוב", "{{vendor_name}} מעדכן: {{note}}", "לקמפיין"),
     ("تحديث بشأن لوحة في {{campaign_name}}", "عطل أو تأخير", "يُبلغ {{vendor_name}}: {{note}}", "إلى الحملة"),
     ("Update on a site in {{campaign_name}}", "Issue or delay", "{{vendor_name}} reports: {{note}}", "Open campaign"), True),
  ("outdoor.ends_soon", "customer", ("הקמפיין מסתיים ב-{{ends}}", "עוד {{days_left}} ימים", "תקופת הפרסום מסתיימת ב-{{ends}}. רוצים להאריך? בדקו זמינות עכשיו.", "הארכת קמפיין"),
     ("تنتهي الحملة في {{ends}}", "بقي {{days_left}} أيام", "تنتهي فترة النشر في {{ends}}. تريد التمديد؟ تحقق من التوفر الآن.", "تمديد الحملة"),
     ("Your campaign ends {{ends}}", "{{days_left}} days left", "Your posting period ends {{ends}}. Want to extend? Check availability now.", "Extend campaign"), False),
  ("outdoor.extend_offer", "customer", ("להאריך את {{campaign_name}}?", "אפשר להאריך", "השלטים פנויים גם אחרי {{ends}}. אפשר להאריך באותם תנאים.", "בדיקת הארכה"),
     ("تمديد {{campaign_name}}؟", "يمكن التمديد", "اللوحات متاحة بعد {{ends}}. يمكن التمديد بنفس الشروط.", "فحص التمديد"),
     ("Extend {{campaign_name}}?", "You can extend", "The sites are also free after {{ends}}. You can extend on the same terms.", "Check extension"), False),
  ("outdoor.summary", "customer", ("סיכום קמפיין — {{campaign_name}}", "הקמפיין הסתיים", "הקמפיין הסתיים. דוח הוכחת הפרסום עם הצילומים המאושרים מחכה לכם.", "לדוח הוכחת הפרסום"),
     ("ملخص الحملة — {{campaign_name}}", "انتهت الحملة", "انتهت الحملة. تقرير إثبات النشر بالصور المعتمدة بانتظارك.", "تقرير الإثبات"),
     ("Campaign summary — {{campaign_name}}", "Your campaign has ended", "Your campaign ended. The proof-of-posting report with approved photos is ready.", "Open report"), False)]:
  t(key, "outdoor", aud, "outdoor", he, ar, en, essential=ess, **OD)
# ---------------------------------------------------------------- 8. marketing (consent + unsubscribe)
M = dict(marketing=True, sender="marketing")
for key, he, ar, en in [
  ("mkt.new_deals", ("מבצעים חדשים ב-TUNNEL", "מבצעים חמים השבוע", "{{deals_count}} מבצעים חדשים מעסקים שאהבתם ובתחומים שחיפשתם.", "לכל המבצעים"),
     ("عروض جديدة في TUNNEL", "عروض هذا الأسبوع", "{{deals_count}} عروض جديدة من أعمال أحببتها ومجالات بحثت عنها.", "كل العروض"),
     ("New deals on TUNNEL", "Hot deals this week", "{{deals_count}} new deals from businesses you liked and fields you searched.", "See all deals")),
  ("mkt.coupon", ("קופון בשבילך: {{code}}", "{{percent}}% הנחה", "קוד {{code}} ב-{{vendor_name}} בתוקף עד {{valid_until}}.", "למימוש"),
     ("قسيمة لك: {{code}}", "خصم {{percent}}%", "الرمز {{code}} لدى {{vendor_name}} صالح حتى {{valid_until}}.", "استخدام"),
     ("A coupon for you: {{code}}", "{{percent}}% off", "Code {{code}} at {{vendor_name}}, valid until {{valid_until}}.", "Redeem")),
  ("mkt.bundles", ("חבילות מיוחדות לעסקים", "חבילות במחיר אחד", "חבילות מוכנות של עיצוב, דפוס וצילום — במחיר אחד וברור.", "לחבילות"),
     ("باقات خاصة للأعمال", "باقات بسعر واحد", "باقات جاهزة للتصميم والطباعة والتصوير بسعر واحد واضح.", "الباقات"),
     ("Special bundles for businesses", "Bundles, one price", "Ready bundles of design, print and photography at one clear price.", "See bundles")),
  ("mkt.new_businesses", ("עסקים חדשים ב-TUNNEL", "הצטרפו השבוע", "{{count}} עסקים חדשים הצטרפו באזור שלך.", "להכיר"),
     ("أعمال جديدة في TUNNEL", "انضمت هذا الأسبوع", "انضمت {{count}} أعمال جديدة في منطقتك.", "تعرّف عليها"),
     ("New businesses on TUNNEL", "Joined this week", "{{count}} new businesses joined near you.", "Meet them")),
  ("mkt.recommended_services", ("שירותים שמומלצים בשבילך", "אולי יעניין אותך", "לפי מה שהזמנתם, בחרנו כמה שירותים שיכולים לעזור.", "לשירותים"),
     ("خدمات موصى بها لك", "قد يهمك", "حسب طلباتك اخترنا خدمات قد تفيدك.", "الخدمات"),
     ("Services picked for you", "You might like", "Based on your orders, here are a few services that could help.", "See services")),
  ("mkt.new_products", ("חדש ב-TUNNEL", "מוצרים חדשים", "מוצרים חדשים מעסקים ששמרתם.", "לחדשים"),
     ("جديد في TUNNEL", "منتجات جديدة", "منتجات جديدة من أعمال حفظتها.", "الجديد"),
     ("New on TUNNEL", "New products", "New products from businesses you saved.", "See what's new")),
  ("mkt.holiday", ("מבצעי {{holiday}}", "מתכוננים ל{{holiday}}", "הזמינו מוקדם — מבצעי {{holiday}} מעסקים בכל הארץ.", "למבצעים"),
     ("عروض {{holiday}}", "استعد لـ{{holiday}}", "اطلب مبكرًا — عروض {{holiday}} من أعمال في كل البلاد.", "العروض"),
     ("{{holiday}} deals", "Get ready for {{holiday}}", "Order early — {{holiday}} deals from businesses across the country.", "See deals")),
  ("mkt.personal", ("המלצות בשבילך, {{name}}", "בחרנו בשבילך", "לפי ההזמנות והמועדפים שלך.", "להמלצות"),
     ("توصيات لك، {{name}}", "اخترنا لك", "حسب طلباتك ومفضلاتك.", "التوصيات"),
     ("Picks for you, {{name}}", "Chosen for you", "Based on your orders and favourites.", "See picks")),
  ("mkt.favorites_reminder", ("עדיין מתעניינים?", "מה ששמרתם במועדפים", "{{count}} פריטים במועדפים — חלקם במבצע עכשיו.", "למועדפים"),
     ("ما زلت مهتمًا؟", "ما حفظته في المفضلة", "{{count}} عناصر في المفضلة — بعضها بعرض الآن.", "المفضلة"),
     ("Still interested?", "From your favourites", "{{count}} saved items — some are on sale now.", "Favourites")),
  ("mkt.newsletter", ("{{title}}", "{{title}}", "{{intro}}", "לקריאה"),
     ("{{title}}", "{{title}}", "{{intro}}", "اقرأ المزيد"),
     ("{{title}}", "{{title}}", "{{intro}}", "Read more"))]:
  t(key, "marketing", "customer", "marketing", he, ar, en, cta_path="/", **M)
# ---------------------------------------------------------------- 9. business owners and employees
BZ = dict(variables=["org_name"])
for key, topic, he, ar, en, ess in [
  ("business.new_order", "business_orders", ("הזמנה חדשה {{order_number}} מ-{{buyer_name}}", "הזמנה חדשה מחכה לאישור", "{{buyer_name}} הזמין בסך {{total}}. אשרו כדי להתחיל.", "לאישור ההזמנה"),
     ("طلب جديد {{order_number}} من {{buyer_name}}", "طلب جديد بانتظار الموافقة", "طلب {{buyer_name}} بقيمة {{total}}. وافق لتبدأ.", "الموافقة على الطلب"),
     ("New order {{order_number}} from {{buyer_name}}", "A new order needs your answer", "{{buyer_name}} ordered for {{total}}. Confirm to start.", "Review order"), True),
  ("business.new_client", "business_orders", ("לקוח חדש: {{buyer_name}}", "לקוח חדש נוסף", "{{buyer_name}} נוסף ללקוחות שלכם מהמרקטפלייס.", "לכרטיס הלקוח"),
     ("زبون جديد: {{buyer_name}}", "أُضيف زبون جديد", "أُضيف {{buyer_name}} لزبائنك من السوق.", "بطاقة الزبون"),
     ("New client: {{buyer_name}}", "A new client was added", "{{buyer_name}} was added to your clients from the marketplace.", "Open client"), False),
  ("business.new_task", "business_tasks", ("משימה חדשה: {{task_title}}", "קיבלת משימה", "שובצה לך המשימה {{task_title}}. יעד: {{due_date}}.", "למשימות שלי"),
     ("مهمة جديدة: {{task_title}}", "لديك مهمة", "أُسندت إليك المهمة {{task_title}}. الموعد: {{due_date}}.", "مهامي"),
     ("New task: {{task_title}}", "You have a task", "You were assigned {{task_title}}. Due: {{due_date}}.", "My tasks"), False),
  ("business.task_reminder", "business_tasks", ("תזכורת: {{task_title}}", "משימה ליום {{due_date}}", "המשימה {{task_title}} צריכה להסתיים עד {{due_date}}.", "למשימות שלי"),
     ("تذكير: {{task_title}}", "مهمة ليوم {{due_date}}", "يجب إنهاء {{task_title}} حتى {{due_date}}.", "مهامي"),
     ("Reminder: {{task_title}}", "Due {{due_date}}", "{{task_title}} is due by {{due_date}}.", "My tasks"), False),
  ("business.new_message", "messages", ("הודעה חדשה מ-{{sender_name}}", "הודעה חדשה", "{{preview}}", "לשיחה"),
     ("رسالة جديدة من {{sender_name}}", "رسالة جديدة", "{{preview}}", "إلى المحادثة"),
     ("New message from {{sender_name}}", "New message", "{{preview}}", "Open chat"), False),
  ("business.new_inquiry", "messages", ("פנייה חדשה מלקוח: {{subject}}", "לקוח פנה אליכם", "{{buyer_name}} פנה בנושא {{subject}}.", "לפנייה"),
     ("استفسار جديد: {{subject}}", "زبون تواصل معك", "تواصل {{buyer_name}} بخصوص {{subject}}.", "إلى الاستفسار"),
     ("New inquiry: {{subject}}", "A customer reached out", "{{buyer_name}} wrote about {{subject}}.", "Open inquiry"), False),
  ("business.late_alert", "business_orders", ("איחור בהזמנה {{order_number}}", "הזמנה באיחור", "ההזמנה {{order_number}} עברה את מועד האספקה. עדכנו את הלקוח.", "לעדכון"),
     ("تأخر في الطلب {{order_number}}", "طلب متأخر", "تجاوز الطلب {{order_number}} موعد التسليم. حدّث الزبون.", "التحديث"),
     ("Order {{order_number}} is late", "Late order", "{{order_number}} passed its delivery date. Update the customer.", "Update"), True),
  ("business.stock_update", "business_reports", ("עדכון מלאי — {{item}}", "המלאי עודכן", "{{item}}: {{qty}} יחידות במלאי.", "לקטלוג"),
     ("تحديث المخزون — {{item}}", "تم تحديث المخزون", "{{item}}: {{qty}} وحدات.", "الكتالوج"),
     ("Stock update — {{item}}", "Stock updated", "{{item}}: {{qty}} in stock.", "Catalog"), False),
  ("business.low_stock", "business_reports", ("מלאי נמוך — {{item}}", "כדאי להזמין מלאי", "נשארו {{qty}} יחידות של {{item}}.", "לקטלוג"),
     ("مخزون منخفض — {{item}}", "يُفضّل إعادة التزويد", "بقي {{qty}} وحدات من {{item}}.", "الكتالوج"),
     ("Low stock — {{item}}", "Time to restock", "{{qty}} left of {{item}}.", "Catalog"), False),
  ("business.daily_sales", "business_reports", ("סיכום מכירות יומי — {{date}}", "היום ב-{{org_name}}", "{{orders_count}} הזמנות, מחזור {{gross}}.", "לדוחות"),
     ("ملخص مبيعات يومي — {{date}}", "اليوم في {{org_name}}", "{{orders_count}} طلبات، مبيعات {{gross}}.", "التقارير"),
     ("Daily sales — {{date}}", "Today at {{org_name}}", "{{orders_count}} orders, {{gross}} in sales.", "Reports"), False),
  ("business.weekly_report", "business_reports", ("דוח שבועי — {{org_name}}", "השבוע שלכם", "{{orders_count}} הזמנות, מחזור {{gross}}, {{new_clients}} לקוחות חדשים.", "לדוח"),
     ("تقرير أسبوعي — {{org_name}}", "أسبوعك", "{{orders_count}} طلبات، مبيعات {{gross}}، {{new_clients}} زبائن جدد.", "التقرير"),
     ("Weekly report — {{org_name}}", "Your week", "{{orders_count}} orders, {{gross}} in sales, {{new_clients}} new clients.", "Report"), False),
  ("business.monthly_report", "business_reports", ("דוח חודשי — {{month}}", "החודש שלכם", "מחזור {{gross}}, רווח {{profit}}, עמלות {{commission}}.", "לדוח"),
     ("تقرير شهري — {{month}}", "شهرك", "مبيعات {{gross}}، ربح {{profit}}، عمولات {{commission}}.", "التقرير"),
     ("Monthly report — {{month}}", "Your month", "Sales {{gross}}, profit {{profit}}, commission {{commission}}.", "Report"), False),
  ("business.commission_report", "business_reports", ("דוח עמלות — {{period}}", "עמלות TUNNEL", "עמלות לתקופה: {{commission}}.", "לפירוט"),
     ("تقرير العمولات — {{period}}", "عمولات TUNNEL", "عمولات الفترة: {{commission}}.", "التفصيل"),
     ("Commission report — {{period}}", "TUNNEL commission", "Commission for the period: {{commission}}.", "Details"), True),
  ("business.store_performance", "business_reports", ("ביצועי החנות — {{period}}", "איך הלכה החנות", "{{views}} צפיות, {{orders_count}} הזמנות, המרה {{conversion}}.", "לביצועים"),
     ("أداء المتجر — {{period}}", "كيف كان أداء المتجر", "{{views}} مشاهدات، {{orders_count}} طلبات، تحويل {{conversion}}.", "الأداء"),
     ("Store performance — {{period}}", "How your store did", "{{views}} views, {{orders_count}} orders, {{conversion}} conversion.", "Performance"), False),
  ("business.new_review", "reviews", ("ביקורת חדשה: {{stars}}★", "לקוח השאיר ביקורת", "{{buyer_name}}: “{{preview}}”", "לתגובה"),
     ("تقييم جديد: {{stars}}★", "ترك زبون تقييمًا", "{{buyer_name}}: “{{preview}}”", "الرد"),
     ("New review: {{stars}}★", "A customer left a review", "{{buyer_name}}: “{{preview}}”", "Reply"), False)]:
  t(key, "business", "business", topic, he, ar, en, essential=ess, **BZ)
# ---------------------------------------------------------------- 10. support
S = dict(sender="support", variables=["ticket_number", "subject"])
for key, he, ar, en, ess in [
  ("support.opened", ("פנייה {{ticket_number}} נפתחה", "קיבלנו את הפנייה", "נחזור אליכם בהקדם בנושא {{subject}}.", "לפנייה"),
     ("تم فتح الطلب {{ticket_number}}", "استلمنا طلبك", "سنعود إليك قريبًا بخصوص {{subject}}.", "إلى الطلب"),
     ("Ticket {{ticket_number}} opened", "We got your request", "We'll get back to you soon about {{subject}}.", "Open ticket"), True),
  ("support.reply", ("תשובה חדשה בפנייה {{ticket_number}}", "יש תשובה", "{{preview}}", "לפנייה"),
     ("رد جديد على {{ticket_number}}", "وصل رد", "{{preview}}", "إلى الطلب"),
     ("New reply on {{ticket_number}}", "You have a reply", "{{preview}}", "Open ticket"), True),
  ("support.status", ("עדכון סטטוס בפנייה {{ticket_number}}", "הסטטוס עודכן", "הפנייה עכשיו: {{status}}.", "לפנייה"),
     ("تحديث حالة {{ticket_number}}", "تم تحديث الحالة", "الطلب الآن: {{status}}.", "إلى الطلب"),
     ("Status update on {{ticket_number}}", "Status updated", "Your ticket is now: {{status}}.", "Open ticket"), False),
  ("support.need_info", ("נדרשים פרטים בפנייה {{ticket_number}}", "צריך עוד מידע", "כדי להמשיך: {{note}}", "להשלמת פרטים"),
     ("مطلوب معلومات في {{ticket_number}}", "نحتاج معلومات", "للمتابعة: {{note}}", "إكمال التفاصيل"),
     ("More info needed on {{ticket_number}}", "We need more information", "To continue: {{note}}", "Add details"), True),
  ("support.closed", ("הפנייה {{ticket_number}} נסגרה", "הפנייה נסגרה", "אם משהו עדיין לא מסודר, אפשר לפתוח אותה מחדש.", "לפנייה"),
     ("أُغلق الطلب {{ticket_number}}", "تم إغلاق الطلب", "إن بقي شيء معلق يمكنك إعادة فتحه.", "إلى الطلب"),
     ("Ticket {{ticket_number}} closed", "Ticket closed", "If anything's still unresolved, you can reopen it.", "Open ticket"), False),
  ("support.feedback", ("איך היה השירות?", "נשמח למשוב", "ספרו לנו בקצרה איך טיפלנו בפנייה {{ticket_number}}.", "למשוב"),
     ("كيف كانت الخدمة؟", "يسعدنا رأيك", "أخبرنا باختصار كيف عالجنا {{ticket_number}}.", "رأيك"),
     ("How did we do?", "We'd love your feedback", "Tell us briefly how we handled {{ticket_number}}.", "Give feedback"), False),
  ("support.dispute_opened", ("נפתחה מחלוקת בהזמנה {{order_number}}", "המחלוקת נפתחה", "TUNNEL יבדוק את המחלוקת מול שני הצדדים. נעדכן בכל שלב.", "למחלוקת"),
     ("فُتح نزاع في الطلب {{order_number}}", "تم فتح النزاع", "سيراجع TUNNEL النزاع مع الطرفين. سنحدّثك.", "إلى النزاع"),
     ("Dispute opened on {{order_number}}", "Dispute opened", "TUNNEL will review it with both sides. We'll update you at each step.", "Open dispute"), True),
  ("support.dispute_update", ("עדכון במחלוקת {{order_number}}", "עדכון בטיפול", "{{note}}", "למחלוקת"),
     ("تحديث في نزاع {{order_number}}", "تحديث المعالجة", "{{note}}", "إلى النزاع"),
     ("Update on dispute {{order_number}}", "Progress update", "{{note}}", "Open dispute"), True),
  ("support.dispute_decision", ("החלטה במחלוקת {{order_number}}", "החלטה סופית", "{{note}}", "לפרטי ההחלטה"),
     ("قرار في نزاع {{order_number}}", "القرار النهائي", "{{note}}", "تفاصيل القرار"),
     ("Decision on dispute {{order_number}}", "Final decision", "{{note}}", "Decision details"), True)]:
  t(key, "support", "any", "support", he, ar, en, essential=ess, cta_path="/support", **S)

# ---------------------------------------------------------------- emit
def q(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, int): return str(v)
    if isinstance(v, list): return "array[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"
rows, vers = [], []
for i, x in enumerate(T):
    rows.append(f"({q(x['key'])},{q(x['category'])},{q(x['audience'])},{q(x['essential'])},{q(x['marketing'])},{q(x['sender'])},{q(x['topic'])},{q(x['variables'])},{i})")
    for loc in ("he", "ar", "en"):
        subj, head, body, cta = x[loc]
        vers.append(f"({q(x['key'])},'{loc}',1,{q(subj)},{q(body[:120])},{q(head)},{q(body)},{q(cta)},{q(x['cta_path'] if cta else None)},'default')")
sql = f"""-- M28: default content of every TUNNEL email (generated by scripts/email/catalog.py). Version 1 of each locale is the original
-- ("restore original" copies it back as a new version).
insert into public.email_templates(key, category, audience, essential, marketing, sender, topic, variables, sort) values
{",\n".join(rows)}
on conflict (key) do nothing;
insert into public.email_template_versions(template_key, locale, version, subject, preheader, heading, body, cta_label, cta_path, source) values
{",\n".join(vers)}
on conflict (template_key, locale, version) do nothing;
"""
(ROOT / "supabase/migrations/20261203000028_email_templates_seed.sql").write_text(sql)
meta = [{k: x[k] for k in ("key", "category", "audience", "essential", "marketing", "sender", "topic", "variables")} for x in T]
(ROOT / "src/lib/email/catalog.ts").write_text("// Generated by scripts/email/catalog.py — template metadata (content lives in the database).\n"
  "export type TemplateMeta = { key: string; category: string; audience: string; essential: boolean; marketing: boolean; sender: string; topic: string; variables: string[] };\n"
  f"export const TEMPLATE_META: TemplateMeta[] = {json.dumps(meta, ensure_ascii=False)};\n"
  f"export const TOPICS = {json.dumps(sorted(set(x['topic'] for x in T)))} as const;\n")
defaults = {x["key"]: {loc: dict(subject=x[loc][0], heading=x[loc][1], body=x[loc][2], preheader=x[loc][2][:120], cta_label=x[loc][3], cta_path=x["cta_path"] if x[loc][3] else None) for loc in ("he", "ar", "en")} for x in T}
(ROOT / "src/lib/email/defaults.ts").write_text("// Generated by scripts/email/catalog.py — the original content (version 1) of every template, for the demo gallery and tests.\n"
  "import type { Content, Locale } from \"./render\";\n"
  f"export const DEFAULT_CONTENT: Record<string, Record<Locale, Content>> = {json.dumps(defaults, ensure_ascii=False)};\n")
print(len(T), "templates,", len(vers), "versions")
