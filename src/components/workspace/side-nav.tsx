"use client";
import { Link, usePathname } from "@/i18n/navigation";

export function SideNav({ base, items }: { base: string; items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <ul className="grid gap-1">
      {items.map((i) => {
        const href = `${base}${i.href}`;
        const active = i.href === "" ? pathname === base : pathname.startsWith(href);
        return (
          <li key={href}>
            <Link href={href} aria-current={active ? "page" : undefined}
              className="flex h-11 items-center rounded-[12px] px-4 font-semibold text-paper/80 transition-colors hover:bg-paper/10 hover:text-paper aria-[current=page]:bg-paper aria-[current=page]:text-tunnel">
              {i.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
