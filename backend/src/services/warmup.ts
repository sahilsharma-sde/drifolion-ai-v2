import { embeddings } from "../rag/embeddings/embedding.service";

/**
 * Loads the embedding model right after boot instead of on the first
 * document question, so that first question isn't several seconds slower.
 * Runs in the background: the API is already accepting requests meanwhile.
 * Set WARM_EMBEDDINGS=false to skip (e.g. on a very small instance).
 */
let embeddingsReady = false;

export const isEmbeddingsReady = () => embeddingsReady;

export async function warmUpEmbeddings() {
  if (process.env.WARM_EMBEDDINGS === "false") return;

  const started = Date.now();

  try {
    await embeddings.embedQuery("warm up");
    embeddingsReady = true;
    console.log(`Embedding model warmed up in ${Date.now() - started}ms`);
  } catch (error: any) {
    console.warn("Embedding warm-up failed (it will load on first use):", error?.message ?? error);
  }
}
