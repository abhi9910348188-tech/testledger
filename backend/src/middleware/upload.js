import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import env from '../config/env.js';
import { ApiError } from '../utils/errors.js';

export const UPLOAD_ROOT = path.resolve(env.uploadDir);
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

// Whitelist by extension AND mime type. Anything executable / html / svg is
// rejected - svg can carry inline script, html obviously too.
const ALLOWED = {
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.gif': ['image/gif'],
  '.webp': ['image/webp'],
  '.pdf': ['application/pdf'],
  '.txt': ['text/plain'],
  '.log': ['text/plain', 'application/octet-stream'],
  '.csv': ['text/csv', 'application/vnd.ms-excel', 'text/plain'],
  '.json': ['application/json'],
  '.zip': ['application/zip', 'application/x-zip-compressed'],
};

// First bytes of binary formats, used to catch renamed files (evil.exe -> shot.png)
const MAGIC = {
  '.png': [0x89, 0x50, 0x4e, 0x47],
  '.jpg': [0xff, 0xd8, 0xff],
  '.jpeg': [0xff, 0xd8, 0xff],
  '.gif': [0x47, 0x49, 0x46],
  '.pdf': [0x25, 0x50, 0x44, 0x46],
  '.zip': [0x50, 0x4b],
};

const storage = multer.diskStorage({
  destination: UPLOAD_ROOT,
  // never trust the client file name for the path on disk
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedMimes = ALLOWED[ext];
  if (!allowedMimes || !allowedMimes.includes(file.mimetype)) {
    return cb(ApiError.badRequest(`File type not allowed: ${ext || file.mimetype}`));
  }
  return cb(null, true);
}

export const attachmentUpload = multer({
  storage,
  fileFilter,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 5 },
});

export const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== '.csv') {
      return cb(ApiError.badRequest('Please upload a .csv file'));
    }
    return cb(null, true);
  },
});

/** Checks magic bytes after upload; deletes the files and throws if any lie about their type. */
export async function verifyUploadedFiles(files = []) {
  for (const file of files) {
    const signature = MAGIC[path.extname(file.originalname).toLowerCase()];
    if (!signature) continue;

    const handle = await fs.promises.open(file.path, 'r');
    const buffer = Buffer.alloc(signature.length);
    await handle.read(buffer, 0, signature.length, 0);
    await handle.close();

    if (!signature.every((byte, i) => buffer[i] === byte)) {
      await Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));
      throw ApiError.badRequest(`${file.originalname} does not match its file extension`);
    }
  }
}
