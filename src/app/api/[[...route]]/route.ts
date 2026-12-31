import { app } from "@/server/api";

// Leaves room for AI screening, which runs after the response is sent. A policy change can re-screen the whole queue.
export const maxDuration = 300;

const handler = (req: Request) => app.fetch(req);
export { handler as GET, handler as POST };
