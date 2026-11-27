import { searchUserDocuments } from "../rag/vectorstore";

export async function retrieveRelevantDocs(
  query: string,
  userId: string,
  documentHashes?: string[],
) {
  return searchUserDocuments(query, userId, Number(process.env.RAG_TOP_K) || 4, documentHashes);
}
