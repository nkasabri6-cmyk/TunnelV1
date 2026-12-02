/** Today's date in Israel (YYYY-MM-DD). Business dates (finance entries, reports) follow local time, not UTC. */
export function israelToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
