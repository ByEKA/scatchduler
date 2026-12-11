/**
 * The privacy notice shown at `/privacy` (Release 1 spec R34, D12).
 *
 * A draft written by us, in English and Turkish, for the owner, who is the data controller, to have
 * reviewed by a lawyer. Every legal statement in it is listed under [VERIFY] in
 * `docs/superpowers/plans/2026-12-03-update-cycle-report-verification.md`. The placeholders
 * `{controller name and contact}` and `{contact email}` stay literal until the owner fills them in.
 * Set `PRIVACY_NOTICE_APPROVED` to `true` only once the text is approved and the placeholders are
 * filled; until then the page shows a "Draft" banner.
 */
export const PRIVACY_NOTICE_APPROVED = false;

export interface PrivacyNoticeSection {
  heading: string;
  paragraphs: readonly string[];
}

export interface PrivacyNoticeText {
  lang: 'en' | 'tr';
  title: string;
  sections: ReadonlyArray<PrivacyNoticeSection>;
}

export const PRIVACY_NOTICE: ReadonlyArray<PrivacyNoticeText> = [
  {
    lang: 'en',
    title: 'Information notice',
    sections: [
      {
        heading: 'Who is responsible for your data',
        paragraphs: ['The data controller is {controller name and contact}.'],
      },
      {
        heading: 'What we store',
        paragraphs: [
          'We store your name, your email address and the workspaces you are a member of.',
          'We also store the schedule data you and your team upload or enter, such as activity names, dates and notes, and the original files you import.',
        ],
      },
      {
        heading: 'Where it is stored',
        paragraphs: [
          'The data is stored with Supabase in the European Union, in Frankfurt (Germany). The app itself is served by Cloudflare Pages.',
        ],
      },
      {
        heading: 'Why we process it',
        paragraphs: [
          'We use the data to provide the service you signed up for. The legal basis is the performance of a contract, under article 5(2)(c) of the Turkish Personal Data Protection Law No. 6698 (KVKK).',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: ['We keep the data until you or the owner of the workspace deletes it.'],
      },
      {
        heading: 'Transfers abroad',
        paragraphs: [
          'Because the data is stored in the European Union, it is transferred abroad. This transfer is made under KVKK article 9.',
        ],
      },
      {
        heading: 'Your rights',
        paragraphs: [
          'You have the rights set out in KVKK article 11 and in articles 15–21 of the EU General Data Protection Regulation (GDPR), for example to learn whether we process your data and to have it corrected or deleted.',
        ],
      },
      {
        heading: 'Contact',
        paragraphs: ['For questions and requests about your data, write to {contact email}.'],
      },
    ],
  },
  {
    lang: 'tr',
    title: 'Aydınlatma metni',
    sections: [
      {
        heading: 'Veri sorumlusu',
        paragraphs: ['Veri sorumlusu: {controller name and contact}.'],
      },
      {
        heading: 'Hangi verileri saklıyoruz',
        paragraphs: [
          'Adınızı, e-posta adresinizi ve üyesi olduğunuz çalışma alanlarını saklarız.',
          'Ayrıca sizin ve ekibinizin yüklediği ya da girdiği iş programı verilerini (aktivite adları, tarihler ve notlar gibi) ve içe aktardığınız orijinal dosyaları saklarız.',
        ],
      },
      {
        heading: 'Veriler nerede saklanıyor',
        paragraphs: [
          "Veriler Supabase üzerinde, Avrupa Birliği'nde, Frankfurt'ta (Almanya) saklanır. Uygulamanın kendisi Cloudflare Pages üzerinden sunulur.",
        ],
      },
      {
        heading: 'Verileri neden işliyoruz',
        paragraphs: [
          "Verileri, kaydolduğunuz hizmeti sunmak için işliyoruz. Hukuki sebep, 6698 sayılı Kişisel Verilerin Korunması Kanunu'nun (KVKK) 5. maddesinin 2. fıkrasının (c) bendi uyarınca sözleşmenin ifasıdır.",
        ],
      },
      {
        heading: 'Verileri ne kadar süre saklıyoruz',
        paragraphs: ['Verileri, siz ya da çalışma alanının sahibi silene kadar saklarız.'],
      },
      {
        heading: 'Yurt dışına aktarım',
        paragraphs: [
          "Veriler Avrupa Birliği'nde saklandığı için yurt dışına aktarılır. Bu aktarım KVKK'nın 9. maddesi kapsamında yapılır.",
        ],
      },
      {
        heading: 'Haklarınız',
        paragraphs: [
          "KVKK'nın 11. maddesinde ve Avrupa Birliği Genel Veri Koruma Tüzüğü'nün (GDPR) 15–21. maddelerinde sayılan haklara sahipsiniz. Örneğin verilerinizin işlenip işlenmediğini öğrenebilir, düzeltilmesini ya da silinmesini isteyebilirsiniz.",
        ],
      },
      {
        heading: 'İletişim',
        paragraphs: ['Verilerinizle ilgili soru ve talepleriniz için: {contact email}.'],
      },
    ],
  },
];
