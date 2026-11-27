import { useCallback, useEffect, useRef, useState } from "react";
import {
  listDocuments,
  uploadDocument,
  deleteDocument,
} from "../services/documentApi";

const MAX_MB = 10; // keep in step with MAX_UPLOAD_MB on the server

export default function useDocuments(enabled = true) {
  const [documents, setDocuments] = useState([]);
  const [uploading, setUploading] = useState(false);
  // { type: "success" | "error", text } | null
  const [status, setStatus] = useState(null);
  const timer = useRef(null);

  const flash = useCallback((next) => {
    clearTimeout(timer.current);
    setStatus(next);
    if (next) timer.current = setTimeout(() => setStatus(null), 6000);
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      setDocuments(await listDocuments());
    } catch (error) {
      console.error(error);
    }
  }, [enabled]);

  useEffect(() => {
    refresh();
    return () => clearTimeout(timer.current);
  }, [refresh]);

  // Returns the server's result ({ documentHashes, ... }) or null on failure.
  const upload = async (file, conversationId) => {
    if (!file) return null;

    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      flash({ type: "error", text: "Only PDF files are supported." });
      return null;
    }

    if (file.size > MAX_MB * 1024 * 1024) {
      flash({ type: "error", text: `That file is over ${MAX_MB} MB.` });
      return null;
    }

    setUploading(true);
    setStatus(null);

    try {
      const result = await uploadDocument(file, conversationId);

      flash({
        type: "success",
        text: result.duplicate
          ? `${file.name} is already in your library and is now attached to this chat.`
          : `Added ${file.name} (${result.pages} pages, ${result.chunks} sections indexed) to this chat. Ask me about it.`,
      });

      await refresh();
      return result;
    } catch (error) {
      flash({ type: "error", text: error.message });
      return null;
    } finally {
      setUploading(false);
    }
  };

  const remove = async (hash) => {
    try {
      await deleteDocument(hash);
      setDocuments((docs) => docs.filter((d) => d.hash !== hash));
    } catch (error) {
      flash({ type: "error", text: error.message });
    }
  };

  return { documents, uploading, status, upload, remove };
}
