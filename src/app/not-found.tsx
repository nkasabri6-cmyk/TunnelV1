"use client";
// Requests outside any locale (rare). Localized 404s are in app/[locale]/not-found.tsx.
export default function GlobalNotFound() {
  return (
    <html lang="he" dir="rtl">
      <body style={{ fontFamily: "system-ui", background: "#F2F2F2", color: "#161a4a", display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <a href="/" style={{ color: "#2F3AB5", fontWeight: 700 }}>TUNNEL — 404</a>
      </body>
    </html>
  );
}
