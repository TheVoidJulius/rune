// Dev-only: saves a canvas snapshot posted from the browser, for visual checks.
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const { name, dataUrl } = (await req.json()) as { name: string; dataUrl: string };
  const safe = name.replace(/[^a-z0-9-_]/gi, "") || "shot";
  const dir = path.join(process.cwd(), ".snapshots");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${safe}.jpg`);
  await writeFile(file, Buffer.from(dataUrl.split(",")[1], "base64"));
  return Response.json({ file });
}
