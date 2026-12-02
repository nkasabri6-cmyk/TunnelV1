/** The only page a visitor without the private demo pass can see. Plain HTML, no app code, no data. */
export function lockedPage(denied: boolean) {
  return `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><title>TUNNEL Demo Center · פרטי</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#161a4a;color:#f2f2f2;
font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif;padding:24px max(24px,env(safe-area-inset-right)) 24px max(24px,env(safe-area-inset-left))}
main{width:100%;max-width:420px}h1{font-size:1.6rem;margin:0 0 .5rem}p{color:#c9cbe6;line-height:1.6;margin:0 0 1.25rem}
label{display:block;font-weight:600;margin-bottom:.5rem}input{width:100%;height:52px;border-radius:12px;border:1px solid #4b4f78;background:#232c8f22;
color:#fff;font-size:16px;padding:0 14px}input:focus{outline:3px solid #8f98ff;outline-offset:2px}
button{margin-top:12px;width:100%;height:52px;border:0;border-radius:12px;background:#2f3ab5;color:#fff;font-size:1.05rem;font-weight:700}
.bad{color:#ffb4ab;font-weight:600}small{display:block;margin-top:1.5rem;color:#9a9dc4}
</style></head><body><main>
<h1>TUNNEL Demo Center</h1>
<p>סביבת הדגמה פרטית. הכניסה רק עם קישור הגישה האישי.</p>
${denied ? '<p class="bad" role="alert">קוד הגישה שגוי.</p>' : ""}
<form method="post" action="/api/demo/enter">
<label for="key">קוד גישה</label>
<input id="key" name="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required>
<button type="submit">כניסה</button>
</form>
<small>Private demo environment · بيئة عرض خاصة</small>
</main></body></html>`;
}
