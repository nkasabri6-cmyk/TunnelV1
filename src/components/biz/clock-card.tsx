import { getFormatter, getTranslations } from "next-intl/server";
import { clockIn, clockOut } from "@/lib/actions/team-structure";
import { createClient } from "@/lib/supabase/server";

/** 12.20: clock in and out of a shift in this business; shows today's worked time. */
export async function ClockCard({ orgId, userId }: { orgId: string; userId: string }) {
  const t = await getTranslations("teamOps");
  const format = await getFormatter();
  const supabase = await createClient();
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const { data } = await supabase.from("attendance").select("clock_in,clock_out").eq("org_id", orgId).eq("user_id", userId)
    .gte("clock_in", since.toISOString()).order("clock_in", { ascending: false });
  const rows = (data ?? []) as { clock_in: string; clock_out: string | null }[];
  const open = rows.find((r) => !r.clock_out);
  const minutes = Math.round(rows.reduce((s, r) => s + ((r.clock_out ? new Date(r.clock_out) : new Date()).getTime() - new Date(r.clock_in).getTime()) / 60000, 0));
  return (
    <section aria-labelledby="clock" className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-[#D7EFFF] p-4 text-[#351E28]" data-testid="clock">
      <div>
        <h2 id="clock" className="font-extrabold">{t("clockTitle")}</h2>
        <p className="text-sm" data-state={open ? "in" : "out"}>
          {open ? t("clockedInSince", { time: format.dateTime(new Date(open.clock_in), { hour: "2-digit", minute: "2-digit" }) }) : t("clockedOut")}
          {" · "}{t("todayHours", { h: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}` })}
        </p>
      </div>
      <form action={open ? clockOut : clockIn}>
        <input type="hidden" name="org" value={orgId} />
        <button className="h-11 rounded-full bg-[#351E28] px-5 font-semibold text-white">{open ? t("clockOut") : t("clockIn")}</button>
      </form>
    </section>
  );
}
