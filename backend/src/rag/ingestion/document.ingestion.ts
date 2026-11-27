import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { PdfPage } from "../loaders/pdf.loader";

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1000,
  chunkOverlap: 200,
});

/** Plain-text splitting (kept for callers that have no page information). */
export async function splitDocument(text: string) {
  return splitter.createDocuments([text]);
}

/**
 * Splits each page on its own so a chunk never spans two pages, and tags
 * every chunk with its page number for citations.
 */
export async function splitPages(pages: PdfPage[]) {
  const chunks = [];

  for (const { page, text } of pages) {
    const docs = await splitter.createDocuments([text], [{ page }]);
    chunks.push(...docs);
  }

  return chunks;
}
