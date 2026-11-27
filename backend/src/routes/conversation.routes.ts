import { Router } from "express";
import {
  createConversationController,
  getConversationsController,
  getMessagesController,
  setDocumentsController,
} from "../controllers/conversation.controller";
import { protectOrGuest } from "../middleware/auth.middleware";

const router = Router();

router.use(protectOrGuest);

router.post("/", createConversationController);
router.get("/", getConversationsController);
router.get("/:id/messages", getMessagesController);
router.put("/:id/documents", setDocumentsController);

export default router;
