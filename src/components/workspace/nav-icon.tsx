import { IconSpark, IconBag, IconChart, IconChat, IconCoins, IconFile, IconFlag, IconFolder, IconGear, IconGrid, IconHelp, IconHome, IconImage, IconInbox, IconReceipt,
  IconShield, IconStar, IconClock, IconStore, IconTasks, IconUsers, IconMail } from "@/components/ui/icons";

const MAP = {
  overview: IconHome, tasks: IconTasks, messages: IconChat, projects: IconFolder, clients: IconUsers, documents: IconFile, finance: IconCoins,
  orders: IconReceipt, requests: IconInbox, catalog: IconGrid, portfolio: IconImage, sell: IconStore, team: IconUsers, settings: IconGear, support: IconHelp,
  vendors: IconStore, reviews: IconStar, revenue: IconChart, commissions: IconBag, flags: IconFlag, access: IconShield, promotions: IconSpark, outdoor: IconImage, email: IconMail, store: IconStore, purchasing: IconBag, integrations: IconSpark, social: IconChat, operations: IconClock, mediaKit: IconStar, brand: IconImage, teamChat: IconChat, approvals: IconShield, automations: IconClock, rights: IconShield,
} as const;
export type NavIconKey = keyof typeof MAP;
export function NavIcon({ name, className = "size-5" }: { name: string; className?: string }) {
  const I = MAP[name as NavIconKey];
  return I ? <I className={className} /> : null;
}
