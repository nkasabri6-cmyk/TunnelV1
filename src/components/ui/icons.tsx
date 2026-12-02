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
export const IconTasks = ({ className }: P) => base(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 2.5 2.5L16 9" /></>, className);
export const IconFolder = ({ className }: P) => base(<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />, className);
export const IconUsers = ({ className }: P) => base(<><circle cx="9" cy="9" r="3" /><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" /><path d="M15.5 6.2a3 3 0 0 1 0 5.6M17 14.8c2 .5 3.2 1.9 3.5 4.2" /></>, className);
export const IconFile = ({ className }: P) => base(<><path d="M6.5 3.5H14l4.5 4.5v11.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" /><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4" /></>, className);
export const IconCoins = ({ className }: P) => base(<><ellipse cx="10" cy="7" rx="5.5" ry="2.5" /><path d="M4.5 7v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V7" /><path d="M8.5 16.3c.5.1 1 .2 1.5.2 3 0 5.5-1.1 5.5-2.5M19.5 11v6c0 1.4-2.5 2.5-5.5 2.5-2.1 0-3.9-.5-4.8-1.3" /></>, className);
export const IconInbox = ({ className }: P) => base(<><path d="M4 13.5 6.5 5h11l2.5 8.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M4 13.5h4.5l1 2h5l1-2H20" /></>, className);
export const IconImage = ({ className }: P) => base(<><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m20.5 16-5-5-8.5 8" /></>, className);
export const IconStore = ({ className }: P) => base(<><path d="M4 9.5 5.5 4.5h13L20 9.5a2.7 2.7 0 0 1-5.3.6 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 9.5z" /><path d="M5.5 12v7.5h13V12M10 19.5v-4.5h4v4.5" /></>, className);
export const IconGear = ({ className }: P) => base(<><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" /></>, className);
export const IconHelp = ({ className }: P) => base(<><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2-2.4 3.5M12 17h.01" /></>, className);
export const IconChart = ({ className }: P) => base(<><path d="M4 20h16" /><rect x="6" y="11" width="3" height="6" rx="1" /><rect x="11" y="6" width="3" height="11" rx="1" /><rect x="16" y="13" width="3" height="4" rx="1" /></>, className);
export const IconShield = ({ className }: P) => base(<><path d="M12 3.5 19 6v5.5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z" /><path d="m9 12 2 2 4-4" /></>, className);
export const IconBell = ({ className }: P) => base(<><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>, className);
export const IconMail = ({ className }: P) => base(<><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></>, className);
export const IconFlag = ({ className }: P) => base(<path d="M5.5 21V4.5M5.5 4.5h11l-2 4 2 4h-11" />, className);
