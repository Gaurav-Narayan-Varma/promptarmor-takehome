import { app } from "@/server/api";

// Leaves room for AI screening, which runs after the response is sent.
export const maxDuration = 60;

const handler = (req: Request) => app.fetch(req);
export { handler as GET, handler as POST };
