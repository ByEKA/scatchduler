import type { jsPDF } from 'jspdf';
// Inter 4.1 subset under the SIL Open Font License (vendor/fonts/README.md, OFL.txt). `?inline`
// turns each file into a base64 data URL inside this module's lazy chunk (Release 1 spec R32–R33).
import interRegularUrl from '../../../vendor/fonts/Inter-Regular.ttf?inline';
import interSemiBoldUrl from '../../../vendor/fonts/Inter-SemiBold.ttf?inline';

/** The family name report code passes to `setFont`. */
export const PDF_FONT_FAMILY = 'Inter';

const FONTS = [
  { file: 'Inter-Regular.ttf', dataUrl: interRegularUrl, style: 'normal' },
  { file: 'Inter-SemiBold.ttf', dataUrl: interSemiBoldUrl, style: 'bold' },
] as const;

/** The base64 payload of a `data:…;base64,` URL. */
function base64Of(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0 || !dataUrl.slice(0, comma).endsWith(';base64')) {
    throw new Error('A PDF font did not load as a base64 data URL.');
  }
  return dataUrl.slice(comma + 1);
}

/**
 * Embeds the report font in `doc`: Inter Regular as family `Inter`, style `normal`, and Inter
 * SemiBold as `Inter`, style `bold`. jsPDF embeds a TrueType font with Identity-H encoding, so
 * Turkish text (İ, ı, ğ, ş, ç, ö, ü) reaches the PDF as written (spec R32).
 */
export function registerPdfFonts(doc: jsPDF): void {
  for (const font of FONTS) {
    doc.addFileToVFS(font.file, base64Of(font.dataUrl));
    doc.addFont(font.file, PDF_FONT_FAMILY, font.style);
  }
}
