"use client";
import { Link, usePathname } from "@/i18n/navigation";

type Item = { href: string; label: string };

export function SideNav({ base, groups: g, items }: { base: string; groups?: { label: string; items: Item[] }[]; items?: Item[] }) {
  const pathname = usePathname();
  const groups = g ?? [{ label: "", items: items ?? [] }];
  return (
    <div className="grid gap-5">
      {groups.map((g, gi) => (
        <div key={gi} className="grid gap-1">
          {g.label && <p className="px-4 text-[0.8rem] font-medium text-paper/55">{g.label}</p>}
          <ul className="grid gap-0.5">
            {g.items.map((i) => {
              const href = `${base}${i.href}`;
              const active = i.href === "" ? pathname === base : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} aria-current={active ? "page" : undefined}
                    className="flex h-10 items-center rounded-[12px] px-4 font-semibold text-paper/80 transition-colors hover:bg-paper/10 hover:text-paper aria-[current=page]:bg-paper aria-[current=page]:text-tunnel">
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
