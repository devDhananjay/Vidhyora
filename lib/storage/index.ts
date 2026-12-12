/**
 * File uploads — local disk in development, S3/R2 when STORAGE_* is set.
 */

import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type UploadedFile = {
  url: string;
  key: string;
  name: string;
  size: number;
  type: string;
};

export type UploadOptions = {
  maxSize?: number;
  allowedTypes?: string[];
  folder?: string;
  isPrivate?: boolean;
};

export function matchesMagicBytes(buffer: Buffer, mime: string): boolean {
  if (buffer.length < 4) return false;
  switch (mime) {
    case "image/jpeg":
    case "image/jpg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case "image/webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "image/gif":
      return (
        buffer.subarray(0, 4).toString("ascii") === "GIF8"
      );
    case "application/pdf":
      return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    case "video/mp4":
    case "video/quicktime":
      return (
        buffer.length >= 12 &&
        buffer.subarray(4, 8).toString("ascii") === "ftyp"
      );
    case "video/webm":
      return (
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );
    default:
      return false;
  }
}

const DEFAULT_OPTIONS: UploadOptions = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "application/pdf",
  ],
  folder: "uploads",
};

function storageConfigured() {
  return Boolean(
    process.env.STORAGE_BUCKET?.trim() &&
      process.env.STORAGE_ACCESS_KEY?.trim() &&
      process.env.STORAGE_SECRET_KEY?.trim(),
  );
}

function getS3Client() {
  return new S3Client({
    endpoint: process.env.STORAGE_ENDPOINT || undefined,
    region: process.env.STORAGE_REGION || "auto",
    credentials: {
      accessKeyId: process.env.STORAGE_ACCESS_KEY!,
      secretAccessKey: process.env.STORAGE_SECRET_KEY!,
    },
    forcePathStyle: Boolean(process.env.STORAGE_ENDPOINT),
  });
}

export function validateFile(
  file: { size: number; type: string },
  options: UploadOptions = DEFAULT_OPTIONS,
): { valid: boolean; error?: string } {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  if (opts.maxSize && file.size > opts.maxSize) {
    return {
      valid: false,
      error: `File size must be less than ${opts.maxSize / 1024 / 1024}MB`,
    };
  }

  if (opts.allowedTypes && !opts.allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: `File type must be one of: ${opts.allowedTypes.join(", ")}`,
    };
  }

  return { valid: true };
}

function sanitizeName(name: string) {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function extensionFor(file: File) {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
  };
  return map[file.type] || "bin";
}

export async function uploadFile(
  file: File,
  options: UploadOptions = DEFAULT_OPTIONS,
): Promise<UploadedFile> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const validation = validateFile(file, opts);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const folder = (opts.folder || "uploads").replace(/^\/+|\/+$/g, "");
  const ext = extensionFor(file);
  const base = sanitizeName(file.name) || "file";
  const key = `${folder}/${Date.now()}-${base}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  if (!matchesMagicBytes(buffer, file.type)) {
    throw new Error("File contents do not match the declared file type");
  }

  const isPrivateFolder =
    Boolean(opts.isPrivate) ||
    folder.startsWith("uploads/kyc") ||
    folder.startsWith("uploads/support-chat");

  if (storageConfigured()) {
    const client = getS3Client();
    const bucket = process.env.STORAGE_BUCKET!;
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: file.type,
      }),
    );

    const publicBase = (
      process.env.STORAGE_PUBLIC_URL ||
      process.env.STORAGE_ENDPOINT ||
      ""
    ).replace(/\/$/, "");
    const url = publicBase
      ? `${publicBase}/${key}`
      : `https://${bucket}.s3.amazonaws.com/${key}`;

    return {
      url,
      key,
      name: file.name,
      size: file.size,
      type: file.type,
    };
  }

  const absDir = path.join(
    process.cwd(),
    isPrivateFolder ? "private-uploads" : "public",
    ...folder.split("/"),
  );
  await mkdir(absDir, { recursive: true });
  const filename = path.basename(key);
  await writeFile(path.join(absDir, filename), buffer);

  return {
    url: `/${folder}/${filename}`.replace(/\/+/g, "/"),
    key,
    name: file.name,
    size: file.size,
    type: file.type,
  };
}

export async function uploadFiles(
  files: File[],
  options: UploadOptions = DEFAULT_OPTIONS,
): Promise<UploadedFile[]> {
  return Promise.all(files.map((file) => uploadFile(file, options)));
}

export function getPublicUrl(key: string): string {
  if (storageConfigured() && process.env.STORAGE_PUBLIC_URL) {
    return `${process.env.STORAGE_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
  }
  return `/${key}`;
}

export async function deleteFile(key: string): Promise<void> {
  if (!storageConfigured()) return;
  const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  const client = getS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: process.env.STORAGE_BUCKET!,
      Key: key,
    }),
  );
}
