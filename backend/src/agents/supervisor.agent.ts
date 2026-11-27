import { routerLlm } from "../config/groq";
import { z } from "zod";

const RouteSchema = z.object({
  route: z.enum(["coding", "rag", "general"]),
  reason: z.string().describe("At most 12 words saying why this route fits."),
});

export const supervisorAgent = routerLlm.withStructuredOutput(RouteSchema);
