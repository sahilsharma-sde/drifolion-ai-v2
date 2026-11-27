import fs from "fs";
import pdfParse from "pdf-parse-new";

export interface PdfPage {
  page: number; // 1-based, as printed in a PDF viewer
  text: string;
}

/**
 * Reads a PDF and returns its text page by page, so every chunk can later be
 * cited with the page it came from. Pages without any extractable text
 * (scans, blank pages) are dropped.
 */
export async function loadPdfPages(filePath: string): Promise<PdfPage[]> {
  const buffer = fs.readFileSync(filePath);
  const byPage = new Map<number, string>();

  await pdfParse(buffer, {
    // Same line-joining logic pdf-parse uses by default, but remembers which
    // page each piece of text belongs to.
    pagerender: async (pageData: any) => {
      const content = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });

      let lastY: number | undefined;
      let text = "";

      for (const item of content.items) {
        const y = item.transform[5];
        text += lastY === y || lastY === undefined ? item.str : `\n${item.str}`;
        lastY = y;
      }

      byPage.set(pageData.pageNumber, text);
      return text;
    },
  } as any);

  return [...byPage.entries()]
    .sort(([a], [b]) => a - b)
    .map(([page, text]) => ({ page, text: text.trim() }))
    .filter((p) => p.text.length > 0);
}

/** Whole-document text (used for the duplicate-detection hash). */
export async function loadPdf(filePath: string) {
  const pages = await loadPdfPages(filePath);
  return pages.map((p) => p.text).join("\n\n");
}
