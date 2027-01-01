import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/landing/header";
import { formatMessage } from "@/lib/i18n/format-message";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { getLocale } from "@/lib/i18n/locale-cookie";
import { getPrivacyInfo, PRIVACY_UPDATED } from "@/lib/privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getLocale()).privacy.title };
}

export default async function PrivacyPage() {
  const locale = await getLocale();
  const dict = getDictionary(locale);
  const info = getPrivacyInfo();
  if (!info) notFound();
  const t = dict.privacy;
  const updated = new Date(PRIVACY_UPDATED).toLocaleDateString(locale, { dateStyle: "long", timeZone: "UTC" });

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <Header locale={locale} dict={dict} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16 text-sm leading-relaxed break-words">
        <h1 className="text-2xl font-extrabold">{t.title}</h1>
        <p className="mt-1 text-muted-foreground">{formatMessage(t.updated, { date: updated })}</p>

        <Section title={t.controller}>
          <p>{formatMessage(t.controllerText, { name: info.name })}</p>
          <p>{t.address}: {info.address}</p>
          <p>{t.email}: <a className="underline" href={`mailto:${info.email}`}>{info.email}</a></p>
        </Section>
        <Section title={t.data}>
          <List items={t.dataItems} />
          <p>{t.sensitive}</p>
        </Section>
        <Section title={t.purposes}>
          <List items={t.purposeItems} />
          {info.analytics && <p>{t.analytics}</p>}
          <p>{t.noSale}</p>
        </Section>
        <Section title={t.recipients}>
          <List
            items={info.recipients.map((r) =>
              "name" in r ? formatMessage(t.recipient[r.kind], { name: r.name }) : t.recipient[r.kind],
            )}
          />
          {info.localAi && <p>{t.localAi}</p>}
          <p>
            {t.transfers}
            {info.transferBasis && ` ${formatMessage(t.transferBasis, { basis: info.transferBasis })}`}
          </p>
        </Section>
        <Section title={t.interviewer}>
          <p>{t.interviewerText}</p>
        </Section>
        <Section title={t.retention}>
          <p>{t.retentionText}</p>
          <List items={t.retentionItems} />
        </Section>
        <Section title={t.rights}>
          <p>{formatMessage(t.rightsText, { email: info.email })}</p>
          <p>{info.authority ? formatMessage(t.complaintTo, { authority: info.authority }) : t.complaint}</p>
        </Section>
        <Section title={t.cookies}>
          <List items={info.analytics ? [...t.cookieItems, t.analyticsCookie] : t.cookieItems} />
        </Section>
        <Section title={t.age}>
          <p>{formatMessage(t.ageText, { age: info.minAge })}</p>
        </Section>
        <Section title={t.changes}>
          <p>{t.changesText}</p>
        </Section>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 flex flex-col gap-2">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="list-disc pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
