import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SolangiLogo } from "@/components/brand/SolangiLogo";
import { SocialIcon } from "@/components/brand/SocialIcon";
import { SOCIAL_LINKS } from "@/lib/social";
import { NewsletterForm } from "./NewsletterForm";

const HELPLINE = "+923342266200";

const PAYMENTS = ["Cash on delivery"] as const;
const HELP = ["about", "faqs", "shipping", "privacy", "terms", "contact"] as const;

export async function Footer() {
  const t = await getTranslations("Footer");

  return (
    <footer className="bg-[var(--ink)] text-[rgba(247,244,238,0.78)] pt-12 pb-6">
      <div className="wrap">
        <div className="mb-10">
          <NewsletterForm />
        </div>
        <div className="grid gap-8 mb-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="mb-3">
              <SolangiLogo size={48} tone="light" showTagline={false} />
            </div>
            <p className="text-sm max-w-[34ch]">{t("tagline")}</p>
            <dl className="mt-3 grid gap-1.5 text-sm">
              <div>
                <dt className="sr-only">{t("founderLabel")}</dt>
                <dd>{t("founder")}</dd>
              </div>
              <div>
                <dt className="inline text-white/55">{t("addressLabel")}: </dt>
                <dd className="inline">{t("address")}</dd>
              </div>
              <div>
                <dt className="inline text-white/55">{t("emailLabel")}: </dt>
                <dd className="inline">
                  <a href={`mailto:${t("email")}`} className="hover:text-white" dir="ltr">
                    {t("email")}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="inline text-white/55">{t("helpline")}: </dt>
                <dd className="inline">
                  <a href={`tel:${HELPLINE}`} className="font-semibold text-[var(--cream)] hover:text-white" dir="ltr">
                    +92 334 2266200
                  </a>
                </dd>
              </div>
            </dl>
            <p className="mt-5 text-[0.75rem] font-semibold uppercase tracking-[0.12em] text-[var(--gold-light)]">{t("follow")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {SOCIAL_LINKS.map((s) => (
                <li key={s.id}>
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("followOn", { site: s.label })}
                    title={s.label}
                    className="grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-white/5 text-[var(--cream)] transition hover:border-[var(--gold-light)] hover:text-white"
                  >
                    <SocialIcon id={s.id} />
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap gap-2" aria-label="Payment methods">
              {PAYMENTS.map((mark) => (
                <span
                  key={mark}
                  className="rounded-md border border-white/20 bg-white/5 px-2.5 py-1.5 text-[0.72rem] font-semibold tracking-wide text-[var(--cream)]"
                >
                  {mark}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[0.72rem] text-white/50">{t("payNote")}</p>
          </div>

          <div>
            <h4 className="mb-3 text-[0.75rem] font-semibold uppercase tracking-[0.12em] text-[var(--gold-light)]">
              {t("shop")}
            </h4>
            <ul className="grid gap-2 text-sm">
              <li>
                <Link href="/mode/retail" className="hover:text-white">
                  Retail B2C
                </Link>
              </li>
              <li>
                <Link href="/mode/wholesale" className="hover:text-white">
                  Wholesale B2B
                </Link>
              </li>
              <li>
                <Link href="/mode/used" className="hover:text-white">
                  Used C2C
                </Link>
              </li>
              <li>
                <Link href="/mode/services" className="hover:text-white">
                  Services C2B
                </Link>
              </li>
              <li>
                <Link href="/auth/register?as=seller" className="hover:text-white">
                  {t("sellOn")}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-[0.75rem] font-semibold uppercase tracking-[0.12em] text-[var(--gold-light)]">
              {t("services")}
            </h4>
            <ul className="grid gap-2 text-sm">
              <li>
                {t("svcTraining")} <span className="ms-1 rounded bg-white/10 px-1.5 py-0.5 text-[0.65rem] uppercase tracking-wide text-white/60">{t("soon")}</span>
              </li>
              <li>
                <Link href="/#flash" className="hover:text-white">
                  {t("svcOffers")}
                </Link>
              </li>
              <li>
                <bdi dir="ltr">D2C · B2C · C2C · B2B · C2B</bdi>
              </li>
              <li>
                <Link href="/mlm" className="hover:text-white">
                  {t("svcNetwork")}
                </Link>
              </li>
              <li>
                <Link href="/affiliate" className="hover:text-white">
                  {t("svcAffiliate")}
                </Link>
              </li>
              <li>
                <Link href="/investor" className="hover:text-white">
                  {t("svcInvestor")}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-[0.75rem] font-semibold uppercase tracking-[0.12em] text-[var(--gold-light)]">
              {t("help")}
            </h4>
            <ul className="grid gap-2 text-sm">
              {HELP.map((slug) => (
                <li key={slug}>
                  <Link href={`/help/${slug}`} className="hover:text-white">
                    {t(slug)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-3 border-t border-white/10 pt-4 text-[0.78rem] text-white/50">
          <span>{t("copy")}</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span>{t("chromeNote")}</span>
            <Link href="/help/privacy" className="hover:text-white">
              {t("privacy")}
            </Link>
            <Link href="/help/terms" className="hover:text-white">
              {t("terms")}
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
