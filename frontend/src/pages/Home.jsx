import MainLayout from "../components/layout/MainLayout";
import Sidebar from "../components/sidebar/Sidebar";
import { useEffect } from "react";
import ChatWindow from "../components/chat/ChatWindow";
import ChatInput from "../components/chat/ChatInput";
import TypingIndicator from "../components/chat/TypingIndicator";
import GuestBanner from "../components/chat/GuestBanner";

import useChat from "../hooks/useChat";
import useConversations from "../hooks/useConversations";
import useDocuments from "../hooks/useDocuments";
import { useAuth } from "../context/AuthContext";
import { setConversationDocuments } from "../services/conversationApi";

export default function Home() {
  const { isGuest, guest, noteGuestMessage, markGuestLimitReached } = useAuth();

  const {
    conversations,
    activeConversationId,
    setActiveConversationId,
    handleNewChat,
    loadConversations,
    updateConversationDocuments,
  } = useConversations();

  const {
    messages,
    loading,
    sendMessage,
    loadMessages,
    streamingMessageIndex,
  } = useChat(activeConversationId);

  // Guests have no document library, so only load/upload for real accounts.
  const {
    documents,
    uploading,
    status: attachStatus,
    upload,
    remove: removeDocument,
  } = useDocuments(!isGuest);

  // Documents belong to a chat: only the ones attached here can answer here.
  const activeConversation = conversations.find((c) => c._id === activeConversationId);
  const attachedHashes = activeConversation?.documentHashes ?? [];
  const attachedDocs = documents.filter((d) => attachedHashes.includes(d.hash));

  // A brand-new user has no chat yet; create one on first need.
  const ensureConversation = async () => {
    if (activeConversationId) return activeConversationId;
    const conversation = await handleNewChat();
    return conversation?._id;
  };

  const handleAttach = async (file) => {
    const conversationId = await ensureConversation();
    if (!conversationId) return;

    const result = await upload(file, conversationId);
    if (result?.documentHashes) {
      updateConversationDocuments(conversationId, result.documentHashes);
    }
  };

  const setAttached = async (hashes) => {
    const conversationId = await ensureConversation();
    if (!conversationId) return;

    const previous = attachedHashes;
    updateConversationDocuments(conversationId, hashes); // optimistic

    try {
      updateConversationDocuments(
        conversationId,
        await setConversationDocuments(conversationId, hashes),
      );
    } catch (error) {
      console.error(error);
      updateConversationDocuments(conversationId, previous);
    }
  };

  const toggleDocument = (hash) =>
    setAttached(
      attachedHashes.includes(hash)
        ? attachedHashes.filter((h) => h !== hash)
        : [...attachedHashes, hash],
    );

  const handleRemoveDocument = async (hash) => {
    await removeDocument(hash);
    await loadConversations(); // the server also detached it from every chat
  };

  useEffect(() => {
    if (activeConversationId) {
      loadMessages(activeConversationId);
    }
  }, [activeConversationId]);

  const guestLimitReached = isGuest && guest.messagesUsed >= guest.messageLimit;

  const handleSend = async (query) => {
    if (guestLimitReached) return;

    // A brand-new user has no conversations yet — auto-create one on the
    // first message instead of sending a null conversationId (which
    // previously reached the backend as the literal string "null" and
    // crashed the CastError).
    let conversationId = activeConversationId;

    if (!conversationId) {
      const conversation = await handleNewChat();
      conversationId = conversation?._id;

      if (!conversationId) return; // creation failed; bail quietly
    }

    const error = await sendMessage(conversationId, query);

    if (isGuest) {
      if (error?.code === "GUEST_LIMIT_REACHED") markGuestLimitReached();
      else if (!error) noteGuestMessage();
    }

    await loadConversations();
  };

  return (
    <MainLayout
      sidebar={
        <Sidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={setActiveConversationId}
          onNewChat={handleNewChat}
          isGuest={isGuest}
          documents={documents}
          onRemoveDocument={handleRemoveDocument}
          attachedHashes={attachedHashes}
          onToggleDocument={toggleDocument}
        />
      }
    >
      {isGuest && <GuestBanner guest={guest} />}

      <ChatWindow
        messages={messages}
        streamingMessageIndex={streamingMessageIndex}
        onPromptSelect={handleSend}
      />

      {loading && <TypingIndicator />}

      <ChatInput
        loading={loading}
        onSend={handleSend}
        canAttach={!isGuest}
        onAttach={handleAttach}
        attachedDocs={attachedDocs}
        onDetach={(hash) => setAttached(attachedHashes.filter((h) => h !== hash))}
        libraryHint={documents.length > 0}
        uploading={uploading}
        attachStatus={attachStatus}
        disabledReason={
          guestLimitReached
            ? "Free messages used up — create a free account to keep chatting"
            : ""
        }
      />
    </MainLayout>
  );
}
