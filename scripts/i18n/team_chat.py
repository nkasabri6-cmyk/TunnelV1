"""Strings for the internal team chat (M52). Run: python3 scripts/i18n/team_chat.py"""
import json, pathlib
S = {
 "title": ("צ׳אט צוות", "دردشة الفريق", "Team chat"), "channels": ("ערוצים", "القنوات", "Channels"), "projects": ("פרויקטים", "المشاريع", "Projects"),
 "general": ("כללי", "عام", "general"), "newChannel": ("ערוץ חדש", "قناة جديدة", "New channel"), "channelName": ("שם הערוץ", "اسم القناة", "Channel name"),
 "create": ("יצירת ערוץ", "إنشاء قناة", "Create channel"), "message": ("כתבו הודעה…", "اكتبوا رسالة…", "Write a message…"), "send": ("שליחה", "إرسال", "Send"),
 "attach": ("צירוף קובץ", "إرفاق ملف", "Attach a file"), "you": ("את/ה", "أنت", "You"), "removedFile": ("הקובץ הוסר", "أُزيل الملف", "File removed"),
 "empty": ("עוד אין הודעות. כתבו את הראשונה.", "لا رسائل بعد. اكتبوا الأولى.", "No messages yet. Write the first one."),
 "generalHint": ("כל חברי סביבת העבודה רואים את הערוץ הזה.", "كل أعضاء مساحة العمل يرون هذه القناة.", "Everyone in the workspace sees this channel."),
 "topicHint": ("ערוץ נושא לכל חברי סביבת העבודה.", "قناة موضوع لكل أعضاء مساحة العمل.", "A topic channel for everyone in the workspace."),
 "projectHint": ("רק מי שעובד על הפרויקט רואה את הערוץ הזה.", "فقط من يعمل على المشروع يرى هذه القناة.", "Only the people on this project see this channel."),
 "privacy": ("הצ׳אט פנימי לצוות. לקוחות וספקים לא רואים אותו.", "الدردشة داخلية للفريق. لا يراها العملاء أو المزوّدون.", "The chat is internal to the team. Customers and suppliers don't see it."),
 "projectChat": ("צ׳אט הפרויקט", "دردشة المشروع", "Project chat"),
 "e_empty": ("כתבו הודעה.", "اكتبوا رسالة.", "Write a message."), "e_tooMany": ("יותר מדי הודעות בדקה. חכו רגע.", "رسائل كثيرة في دقيقة. انتظروا قليلًا.", "Too many messages in a minute. Wait a moment."),
 "e_failed": ("ההודעה לא נשלחה. נסו שוב.", "لم تُرسل الرسالة. حاولوا مجددًا.", "The message wasn't sent. Try again."), "e_name": ("כתבו שם לערוץ.", "اكتبوا اسمًا للقناة.", "Write a channel name."),
 "e_duplicate": ("כבר יש ערוץ בשם הזה.", "توجد قناة بهذا الاسم.", "A channel with this name exists."), "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["teamChat"] = {k: v[i] for k, v in S.items()}
    d["modules"]["teamChat"] = ["צ׳אט צוות", "دردشة الفريق", "Team chat"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
