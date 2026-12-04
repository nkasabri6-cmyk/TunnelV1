"use client";
import { Link, usePathname } from "@/i18n/navigation";
import { NavIcon } from "@/components/workspace/nav-icon";

type Item = { href: string; label: string; icon?: string };

/** Side navigation with an icon per module. "light" = Business Center, "ink" = Super Admin. */
export function SideNav({ base, groups: g, items, tone = "light" }: { base: string; groups?: { label: string; items: Item[] }[]; items?: Item[]; tone?: "light" | "ink" }) {
  const pathname = usePathname();
  const groups = g ?? [{ label: "", items: items ?? [] }];
  const link = tone === "ink"
    ? "text-paper/75 hover:bg-paper/10 hover:text-paper aria-[current=page]:bg-paper aria-[current=page]:text-ink"
    : "text-ink-soft hover:bg-canvas hover:text-ink aria-[current=page]:bg-tunnel-tint aria-[current=page]:text-tunnel";
  return (
    <div className="grid gap-5">
      {groups.map((g, gi) => (
        <div key={gi} className="grid gap-1">
          {g.label && <p className={`tn-label px-3 text-[0.78rem] font-semibold ${tone === "ink" ? "text-paper/50" : "text-ink-soft/80"}`}>{g.label}</p>}
          <ul className="grid gap-0.5">
            {g.items.map((i) => {
              const href = `${base}${i.href}`;
              const active = i.href === "" ? pathname === base : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} aria-current={active ? "page" : undefined}
                    className={`flex h-10 items-center gap-3 rounded-[12px] px-3 font-semibold transition-colors ${link}`}>
                    {i.icon && <NavIcon name={i.icon} />}
                    <span className="truncate">{i.label}</span>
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
