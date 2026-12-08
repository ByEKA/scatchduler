import { useId } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { PRIVACY_NOTICE, PRIVACY_NOTICE_APPROVED } from '@/content/privacy-notice';
import type { PrivacyNoticeText } from '@/content/privacy-notice';

const LINK_CLASS =
  'rounded-sm text-sm font-semibold text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function NoticeSection({ notice }: { notice: PrivacyNoticeText }): ReactElement {
  const headingId = useId();
  return (
    <section lang={notice.lang} aria-labelledby={headingId} className="mt-8">
      <h2 id={headingId} className="text-md font-semibold">
        {notice.title}
      </h2>
      {notice.sections.map((section) => (
        <div key={section.heading} className="mt-4">
          <h3 className="text-sm font-semibold">{section.heading}</h3>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-1 text-sm">
              {paragraph}
            </p>
          ))}
        </div>
      ))}
    </section>
  );
}

/**
 * `/privacy` (Release 1 spec R34): the privacy notice in English, then in Turkish. A public route
 * next to `/sign-in`, so it opens without signing in. Until `PRIVACY_NOTICE_APPROVED` is set, the
 * page says the text is a draft.
 */
export function PrivacyPage(): ReactElement {
  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-10">
      <BrandLogo />
      <h1 className="mt-6 text-lg font-bold tracking-[-0.01em]">Privacy notice</h1>
      {!PRIVACY_NOTICE_APPROVED && (
        <p
          role="status"
          className="mt-4 rounded-md border border-warning-border bg-warning-bg px-3 py-2 text-sm text-warning-foreground"
        >
          {"Draft. This notice hasn't been approved yet."}
        </p>
      )}
      {PRIVACY_NOTICE.map((notice) => (
        <NoticeSection key={notice.lang} notice={notice} />
      ))}
      <p className="mt-10">
        <Link to="/sign-in" className={LINK_CLASS}>
          Back to sign in
        </Link>
      </p>
    </main>
  );
}
