import { randomUUID } from "crypto";
import { QdrantClient } from "@qdrant/js-client-rest";
import { Document } from "@langchain/core/documents";

import { embeddings } from "../embeddings/embedding.service";
import type { UserDocumentSummary } from "./types";

/**
 * Vector store backed by Qdrant (free 1 GB cluster on Qdrant Cloud, or a local
 * `docker run -p 6333:6333 qdrant/qdrant`). One collection holds every user's
 * chunks; each point carries { userId, documentHash, source, uploadedAt,
 * chunkIndex, text } and every query filters on `userId`, so users only ever
 * search their own documents.
 */
const COLLECTION = process.env.QDRANT_COLLECTION || "nexus_rag";
const EMBEDDING_DIMENSIONS = 384; // BAAI/bge-small-en-v1.5
const EMBED_SLICE_SIZE = 32; // chunks embedded + stored per round trip

let client: QdrantClient | null = null;

function getClient() {
  if (!client) {
    if (!process.env.QDRANT_URL) {
      throw new Error("QDRANT_URL is not set");
    }

    client = new QdrantClient({
      url: process.env.QDRANT_URL,
      apiKey: process.env.QDRANT_API_KEY || undefined,
      // Don't do a version handshake call on startup; it only prints warnings.
      checkCompatibility: false,
    });
  }

  return client;
}

const userFilter = (userId: string, documentHash?: string, documentHashes?: string[]) => ({
  must: [
    { key: "userId", match: { value: userId } },
    ...(documentHash
      ? [{ key: "documentHash", match: { value: documentHash } }]
      : []),
    ...(documentHashes
      ? [{ key: "documentHash", match: { any: documentHashes } }]
      : []),
  ],
});

/**
 * Creates the collection (and the payload indexes used for filtering) if it
 * doesn't exist yet, so there's no manual setup. Safe to call on every boot.
 * Never throws: if Qdrant is unreachable it logs a warning and document
 * search stays unavailable until it is.
 */
export async function ensureQdrantCollection() {
  try {
    const qdrant = getClient();
    const { exists } = await qdrant.collectionExists(COLLECTION);

    if (!exists) {
      await qdrant.createCollection(COLLECTION, {
        vectors: { size: EMBEDDING_DIMENSIONS, distance: "Cosine" },
      });
      console.log(`Created Qdrant collection "${COLLECTION}"`);
    }

    // Idempotent: keyword indexes make the per-user filters fast.
    await qdrant.createPayloadIndex(COLLECTION, {
      field_name: "userId",
      field_schema: "keyword",
      wait: true,
    });
    await qdrant.createPayloadIndex(COLLECTION, {
      field_name: "documentHash",
      field_schema: "keyword",
      wait: true,
    });
  } catch (error: any) {
    console.warn(
      "Could not set up Qdrant - document search will be unavailable until it is reachable.",
      error?.message ?? error,
    );
  }
}

export async function addDocuments(documents: Document[]) {
  if (documents.length === 0) return;

  const qdrant = getClient();

  // Embed and store a few chunks at a time instead of the whole PDF at once:
  // the model runs on this server's CPU, so a big upload would otherwise hold
  // every chunk's vector in memory (and the library runs its batches in
  // parallel). Sequential slices keep peak memory small and steady.
  for (let i = 0; i < documents.length; i += EMBED_SLICE_SIZE) {
    const slice = documents.slice(i, i + EMBED_SLICE_SIZE);

    const vectors = await embeddings.embedDocuments(
      slice.map((doc) => doc.pageContent),
    );

    await qdrant.upsert(COLLECTION, {
      wait: true,
      points: slice.map((doc, index) => ({
        id: randomUUID(),
        vector: vectors[index],
        payload: {
          text: doc.pageContent,
          userId: String(doc.metadata.userId),
          documentHash: String(doc.metadata.documentHash),
          source: String(doc.metadata.source ?? "Untitled"),
          uploadedAt: String(doc.metadata.uploadedAt ?? ""),
          chunkIndex: Number(doc.metadata.chunkIndex ?? i + index),
          ...(doc.metadata.page != null ? { page: Number(doc.metadata.page) } : {}),
        },
      })),
    });
  }
}

/**
 * Similarity search restricted to a single user's documents. Pass
 * `documentHashes` to search only those documents (an empty list matches
 * nothing); leave it out to search the user's whole library.
 */
export async function searchUserDocuments(
  query: string,
  userId: string,
  k = 4,
  documentHashes?: string[],
) {
  if (documentHashes && documentHashes.length === 0) return [];

  const embedStart = Date.now();
  const vector = await embeddings.embedQuery(query);
  const searchStart = Date.now();

  const { points } = await getClient().query(COLLECTION, {
    query: vector,
    limit: k,
    filter: userFilter(userId, undefined, documentHashes),
    with_payload: true,
  });

  // Where the time goes on a RAG question: embedding runs on this server's
  // CPU, the vector search runs on Qdrant.
  console.log(
    `Vector search: embed ${searchStart - embedStart}ms, qdrant ${Date.now() - searchStart}ms, ${points.length} chunk(s)`,
  );

  return points.map(
    (point) =>
      new Document({
        pageContent: String(point.payload?.text ?? ""),
        metadata: {
          source: point.payload?.source,
          chunkIndex: point.payload?.chunkIndex,
          page: point.payload?.page,
          documentHash: point.payload?.documentHash,
          score: point.score,
        },
      }),
  );
}

export async function userDocumentExists(
  userId: string,
  documentHash: string,
): Promise<boolean> {
  const { count } = await getClient().count(COLLECTION, {
    filter: userFilter(userId, documentHash),
    exact: true,
  });

  return count > 0;
}

/** One entry per uploaded file (chunks are grouped by documentHash). */
export async function listUserDocuments(
  userId: string,
): Promise<UserDocumentSummary[]> {
  const qdrant = getClient();
  const byHash = new Map<string, UserDocumentSummary>();

  let offset: string | number | Record<string, unknown> | null | undefined;

  do {
    const page = await qdrant.scroll(COLLECTION, {
      filter: userFilter(userId),
      limit: 256,
      offset: offset as any,
      with_payload: ["documentHash", "source", "uploadedAt"],
      with_vector: false,
    });

    for (const point of page.points) {
      const hash = String(point.payload?.documentHash);
      const uploadedAt = String(point.payload?.uploadedAt ?? "");
      const entry = byHash.get(hash);

      if (entry) {
        entry.chunks += 1;
        if (uploadedAt > entry.uploadedAt) entry.uploadedAt = uploadedAt;
      } else {
        byHash.set(hash, {
          hash,
          name: String(point.payload?.source ?? "Untitled"),
          chunks: 1,
          uploadedAt,
        });
      }
    }

    offset = page.next_page_offset;
  } while (offset !== null && offset !== undefined);

  return [...byHash.values()].sort((a, b) =>
    b.uploadedAt.localeCompare(a.uploadedAt),
  );
}

export async function deleteUserDocument(userId: string, documentHash: string) {
  await getClient().delete(COLLECTION, {
    wait: true,
    filter: userFilter(userId, documentHash),
  });
}

/** Cheap round trip that also counts as activity for the free cluster. */
export async function pingQdrant() {
  await getClient().getCollections();
}
