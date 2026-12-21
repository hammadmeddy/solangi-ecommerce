import { getTranslations } from "next-intl/server";
import { UserRound } from "lucide-react";
import { prisma } from "@/lib/db";
import { TEAM_GROUPS } from "@/lib/team";

/** Board of Directors and management team. Hidden until the admin adds someone under Admin → Team. */
export async function LeadershipTeam() {
  const t = await getTranslations("Team");
  let rows: { id: string; name: string; title: string; grp: string; bio: string; photoUrl: string | null }[] = [];
  try {
    rows = await prisma.teamMember.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, title: true, grp: true, bio: true, photoUrl: true },
    });
  } catch {
    rows = [];
  }
  if (rows.length === 0) return null;

  const groups = TEAM_GROUPS.map((g) => ({ g, people: rows.filter((r) => r.grp === g) })).filter((x) => x.people.length);

  return (
    <section id="leadership" className="py-14">
      <div className="wrap">
        <div className="mb-8">
          <h2 className="font-display text-[clamp(1.8rem,3vw,2.35rem)] font-semibold leading-tight">{t("title")}</h2>
          <p className="mt-1 max-w-[52ch] text-[0.95rem] text-[var(--muted)]">{t("sub")}</p>
        </div>
        <div className="grid gap-10">
          {groups.map(({ g, people }) => (
            <div key={g}>
              <h3 className="mb-4 text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t(`group_${g}`)}</h3>
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {people.map((p) => (
                  <li key={p.id} className="rounded-2xl border border-[var(--line)] bg-white/80 p-4 text-center">
                    <span className="mx-auto mb-3 grid aspect-square w-full max-w-[9rem] place-items-center overflow-hidden rounded-full border-2 border-[var(--gold-light)] bg-[var(--mist)] text-[var(--muted)]">
                      {p.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photoUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <UserRound size={44} aria-hidden />
                      )}
                    </span>
                    <span className="block font-display text-lg font-semibold leading-tight">{p.name}</span>
                    <span className="mt-0.5 block text-sm text-[var(--gold)]">{p.title}</span>
                    {p.bio ? <span className="mt-2 block text-xs leading-relaxed text-[var(--muted)]">{p.bio}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
