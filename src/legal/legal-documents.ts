/**
 * legal/legal-documents.ts
 *
 * The Privacy Policy and Terms of Use, as data. This is the single source:
 * - the app renders it on the legal screen (src/app/legal/[documentId].tsx)
 * - docs/legal/*.md are generated from it (scripts/generate-legal-docs.js) for
 *   the app-store listing, and a test fails if they drift apart.
 *
 * Every statement here must stay true of the code. If a feature changes what
 * the app stores, asks for or sends, update this file in the same change and
 * bump LEGAL_EFFECTIVE_DATE.
 *
 * Not legal advice: have these reviewed (India: IT Act 2000, DPDP Act 2023,
 * Consumer Protection Act 2019) before a public release.
 */

/** The company that publishes Sediment. */
export const LEGAL_ENTITY_NAME = 'Neuva Innovations LLP';

/** Where the company is based. Also sets the courts named in the Terms. */
export const LEGAL_ENTITY_LOCATION = 'Thrissur, Kerala, India';

/** Support, privacy and grievance contact address. Set to null to point to the store listing instead. */
export const LEGAL_CONTACT_EMAIL: string | null = 'official@neuvainnovations.com';

/** Date both documents took effect (ISO yyyy-mm-dd). */
export const LEGAL_EFFECTIVE_DATE = '2026-12-08';

/** Identifies a legal document in routes and file names. */
export type LegalDocumentId = 'privacy' | 'terms';

/** One headed section of a document. */
export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

/** A full legal document. */
export interface LegalDocument {
  id: LegalDocumentId;
  title: string;
  effectiveDate: string;
  sections: LegalSection[];
}

/** How to reach us, worded for whether an address has been set. */
const CONTACT_SENTENCE = LEGAL_CONTACT_EMAIL
  ? `Questions? Email ${LEGAL_CONTACT_EMAIL}.`
  : 'Questions? Use the contact details on Sediment’s app store page.';

const PRIVACY_POLICY: LegalDocument = {
  id: 'privacy',
  title: 'Privacy Policy',
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  sections: [
    {
      heading: 'Summary',
      paragraphs: [
        `Sediment is published by ${LEGAL_ENTITY_NAME}, ${LEGAL_ENTITY_LOCATION} (“we”). Sediment has no servers, no accounts and no analytics. Everything you record or write stays on your phone. We never receive it, so we can’t read it, sell it or lose it.`,
      ],
    },
    {
      heading: 'What Sediment stores on your phone',
      paragraphs: [
        'Your recordings, lyrics and other text you write, titles, key and tempo, and when each idea was made. Audio files, stems and videos you add, and the playlists you make.',
        'Which ideas were shown to you when they resurfaced and what you chose (rescue, let it sink, combine, release). Sediment uses this only to decide what to show you next.',
        'Your settings, such as the daily reminder time and the library folder you picked.',
        'All of this is kept in the app’s private storage, which other apps can’t read.',
      ],
    },
    {
      heading: 'What we collect',
      paragraphs: [
        'Nothing. Sediment doesn’t collect personal data, usage statistics, crash reports, advertising identifiers or location. It doesn’t contain advertising or third-party tracking code.',
        'The Android release build doesn’t request internet access at all. iPhone apps can’t turn off network access, but Sediment never uses it.',
      ],
    },
    {
      heading: 'Permissions',
      paragraphs: [
        'Microphone: used only while the recording screen or the tuner is open. The tuner listens to find the note you play; it doesn’t record or keep any sound.',
        'Notifications: one optional daily reminder, scheduled on your phone. You can turn it off in Settings.',
        'Background audio: while something is playing (the music player, a recording or a set of stems), audio continues with the screen off and the phone shows playback controls on the lock screen (on Android, as a media notification). The music player keeps playing as you move around the app; other players stop when you leave their screen. Videos pause when the app is in the background. The metronome and reference tone are generated on the phone.',
        'Files: Sediment opens only the files or folder you pick, for adding recordings, stems or videos, keeping your library folder, restoring or saving backups. Added files are copied into the app’s own storage on your phone. Song details you edit in Sediment are written into that copy, never into the original file.',
      ],
    },
    {
      heading: 'Backups and sharing',
      paragraphs: [
        'If you pick a library folder in Settings, Sediment keeps a copy of your library there (recordings, videos, lyrics, details and playlists) and updates it after each change, until you stop using that folder. A backup is a ZIP file that Sediment creates only when you ask, saved where you choose. If either place is synced by another service, such as Google Drive or iCloud Drive, that service does the uploading and its privacy policy applies to the copy it holds. Sediment itself never goes online.',
        'When you share an idea, Sediment hands the file or text to the app you pick. What happens after that is up to that app.',
      ],
    },
    {
      heading: 'Deleting your data',
      paragraphs: [
        'A released idea is deleted permanently after 30 days. Uninstalling Sediment deletes everything it stored on your phone. Your library folder and backups you saved elsewhere aren’t affected: delete those yourself if you want them gone.',
        'Because we hold no copy of your data, we can’t recover anything you delete or lose.',
      ],
    },
    {
      heading: 'Children',
      paragraphs: ['Sediment collects no data from anyone, including children.'],
    },
    {
      heading: 'Changes and contact',
      paragraphs: [
        'If an update changes what Sediment stores or sends, we’ll update this policy and its date before that update is released.',
        LEGAL_CONTACT_EMAIL
          ? `For privacy questions or complaints, email ${LEGAL_CONTACT_EMAIL}. We aim to reply within 30 days.`
          : CONTACT_SENTENCE,
      ],
    },
  ],
};

const TERMS_OF_USE: LegalDocument = {
  id: 'terms',
  title: 'Terms of Use',
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  sections: [
    {
      heading: 'Agreement',
      paragraphs: [
        `These terms are between you and ${LEGAL_ENTITY_NAME}, ${LEGAL_ENTITY_LOCATION} (“we”). By using Sediment you agree to them. If you don’t agree, don’t use the app.`,
      ],
    },
    {
      heading: 'Your work is yours',
      paragraphs: [
        'You own everything you record or write in Sediment. We claim no rights to it and never receive a copy.',
        'You’re responsible for what you record and import, including having the right to record other people or other people’s music.',
      ],
    },
    {
      heading: 'Using the app',
      paragraphs: [
        'Sediment’s source code is open source under the Apache License 2.0. You may use, copy, change and share the code under that licence. The libraries it uses have their own licences, listed in the app under About.',
        'The name “Sediment” and its icon identify the official app published by us. The open-source licence doesn’t cover them: if you publish your own build, give it a different name and icon.',
        'These terms cover your use of the official app from the store. The Apache License, not these terms, governs what you do with the source code.',
      ],
    },
    {
      heading: 'Backups are your responsibility',
      paragraphs: [
        'Sediment stores everything on your phone unless you pick a library folder or make a backup. If the phone is lost, reset or broken, or the app is uninstalled, your ideas are gone unless they are in a library folder or backup. Use one, and check now and then that it is up to date.',
      ],
    },
    {
      heading: 'No warranty',
      paragraphs: [
        'Sediment is provided “as is”. We work to keep it reliable, but we don’t promise it will be error-free or that it will never lose data.',
      ],
    },
    {
      heading: 'Limitation of liability',
      paragraphs: [
        'To the extent the law allows, we aren’t liable for lost recordings, lost data or indirect losses from using or being unable to use Sediment. Nothing in these terms limits rights you have under consumer law that can’t be limited.',
      ],
    },
    {
      heading: 'Governing law',
      paragraphs: [
        'These terms are governed by the laws of India. Courts in Thrissur, Kerala, have jurisdiction over any dispute about them. This doesn’t remove any right you have under consumer protection law to bring a claim where you live.',
      ],
    },
    {
      heading: 'Changes',
      paragraphs: [
        'We may update these terms. The date at the top shows the current version. If you keep using Sediment after a change, the new terms apply.',
        CONTACT_SENTENCE,
      ],
    },
  ],
};

/** All legal documents by id. */
export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  privacy: PRIVACY_POLICY,
  terms: TERMS_OF_USE,
};

/** Type guard for route params. */
export function isLegalDocumentId(value: unknown): value is LegalDocumentId {
  return value === 'privacy' || value === 'terms';
}

/** Renders a document as Markdown (for docs/legal and the store listing). */
export function renderLegalMarkdown(legalDocument: LegalDocument): string {
  const lines = [`# Sediment ${legalDocument.title}`, '', `Effective ${legalDocument.effectiveDate}`, ''];
  for (const section of legalDocument.sections) {
    lines.push(`## ${section.heading}`, '');
    for (const paragraph of section.paragraphs) lines.push(paragraph, '');
  }
  return lines.join('\n');
}
