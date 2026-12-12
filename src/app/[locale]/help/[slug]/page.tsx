import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/** Help pages linked from the footer and the phone menu. Text lives in messages under "Help". */
const SLUGS = ["about", "faqs", "shipping", "privacy", "terms", "contact"] as const;
type Slug = (typeof SLUGS)[number];
const EMAIL = "admin@solangiecommerce.com";

function isSlug(value: string): value is Slug {
  return (SLUGS as readonly string[]).includes(value);
}

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => SLUGS.map((slug) => ({ locale, slug })));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isSlug(slug)) return {};
  const t = await getTranslations({ locale, namespace: "Help" });
  return { title: `${t(`${slug}.title`)} · Solangi Ecommerce`, description: t(`${slug}.intro`) };
}

export default async function HelpPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!isSlug(slug)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Help");
  const tf = await getTranslations("Footer");
  const sections = t.raw(`${slug}.sections`) as { h: string; p: string }[];

  return (
    <div className="wrap py-10 md:py-14">
      <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
        <aside className="order-2 lg:order-1">
          <p className="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
            {t("crumb")}
          </p>
          <ul className="grid gap-1 text-sm">
            {SLUGS.map((s) => (
              <li key={s}>
                <Link
                  href={`/help/${s}`}
                  aria-current={s === slug ? "page" : undefined}
                  className={`block rounded-lg px-3 py-2 ${
                    s === slug
                      ? "bg-[var(--ink)] font-semibold text-[var(--cream)]"
                      : "text-[var(--muted)] hover:bg-white/70 hover:text-[var(--ink)]"
                  }`}
                >
                  {tf(s)}
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <article className="order-1 max-w-[70ch] lg:order-2">
          <h1 className="font-display mb-3 text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-tight">
            {t(`${slug}.title`)}
          </h1>
          <p className="mb-8 text-[1.05rem] leading-relaxed text-[var(--muted)]">{t(`${slug}.intro`)}</p>
          <div className="grid gap-4">
            {sections.map((section) => (
              <section key={section.h} className="rounded-xl border border-[var(--line)] bg-white/70 px-5 py-4">
                <h2 className="mb-1.5 font-semibold text-[var(--ink)]">{section.h}</h2>
                <p className="leading-relaxed text-[var(--muted)]">{section.p}</p>
              </section>
            ))}
          </div>
          <p className="mt-8 text-sm text-[var(--muted)]">
            {t("lastUpdated", { email: EMAIL })}
          </p>
        </article>
      </div>
    </div>
  );
}
