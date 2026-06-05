import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const ROOT = path.resolve(process.cwd(), "uploads");

export const StorageService = {
  async save(opts: {
    folder: string;
    originalName: string;
    buffer: Buffer;
    mimeType: string;
  }): Promise<{ fileKey: string; fileName: string; size: number; mimeType: string }> {
    const dir = path.join(ROOT, opts.folder);
    await fs.mkdir(dir, { recursive: true });
    const ext = path.extname(opts.originalName) || "";
    const fileName = `${randomUUID()}${ext}`;
    const fileKey = path.posix.join(opts.folder, fileName);
    const fullPath = path.join(ROOT, fileKey);
    await fs.writeFile(fullPath, opts.buffer);
    return {
      fileKey,
      fileName: opts.originalName,
      size: opts.buffer.length,
      mimeType: opts.mimeType,
    };
  },

  async read(fileKey: string): Promise<{ buffer: Buffer; absolutePath: string }> {
    const safe = path.posix.normalize(fileKey).replace(/^([./\\]+)/, "");
    const absolutePath = path.join(ROOT, safe);
    if (!absolutePath.startsWith(ROOT)) throw new Error("invalid_path");
    const buffer = await fs.readFile(absolutePath);
    return { buffer, absolutePath };
  },

  absolutePath(fileKey: string): string {
    const safe = path.posix.normalize(fileKey).replace(/^([./\\]+)/, "");
    return path.join(ROOT, safe);
  },
};
