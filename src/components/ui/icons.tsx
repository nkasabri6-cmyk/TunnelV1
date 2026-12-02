/** TUNNEL icon set: 24px, 2px strokes, rounded — matching the wordmark's soft corners. */
type P = { className?: string; filled?: boolean };
const base = (d: React.ReactNode, className = "size-6") => (
  <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
export const IconHome = ({ className, filled }: P) => base(<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" fill={filled ? "currentColor" : "none"} />, className);
export const IconSearch = ({ className }: P) => base(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>, className);
export const IconBag = ({ className, filled }: P) => base(<><path d="M5 8h14l-1.2 11.1a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9z" fill={filled ? "currentColor" : "none"} /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></>, className);
export const IconHeart = ({ className, filled }: P) => base(<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill={filled ? "currentColor" : "none"} />, className);
export const IconUser = ({ className, filled }: P) => base(<><circle cx="12" cy="8.5" r="3.5" fill={filled ? "currentColor" : "none"} /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></>, className);
export const IconReceipt = ({ className, filled }: P) => base(<><path d="M6 3.5h12V21l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.2z" fill={filled ? "currentColor" : "none"} /><path d="M9 8h6M9 12h6" stroke={filled ? "var(--color-paper)" : "currentColor"} /></>, className);
export const IconChat = ({ className }: P) => base(<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5V16.5h-1z" />, className);
export const IconStar = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 24 24" className={className ?? "size-4"} fill="currentColor"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6L2.5 9.3l6.6-.8z" /></svg>
);
export const IconPin = ({ className }: P) => base(<><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>, className);
export const IconClock = ({ className }: P) => base(<><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>, className);
export const IconCheck = ({ className }: P) => base(<path d="m5 12.5 4.5 4.5L19 7.5" />, className);
export const IconChevron = ({ className }: P) => base(<path d="m9 5 7 7-7 7" className="rtl:-scale-x-100 origin-center" />, className);
export const IconArrowBack = ({ className }: P) => base(<path d="M19 12H5m0 0 6-6m-6 6 6 6" className="rtl:-scale-x-100 origin-center" />, className);
export const IconTruck = ({ className }: P) => base(<><path d="M3 6.5h11v9H3zM14 10h3.5l3 3v2.5H14z" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>, className);
export const IconUpload = ({ className }: P) => base(<><path d="M12 16V5m0 0-4.5 4.5M12 5l4.5 4.5" /><path d="M5 15v3.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V15" /></>, className);
export const IconGrid = ({ className }: P) => base(<><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>, className);
export const IconSpark = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 24 24" className={className ?? "size-5"} fill="currentColor"><path d="M12 2l1.6 6.4L20 10l-6.4 1.6L12 18l-1.6-6.4L4 10l6.4-1.6z" /></svg>
);
