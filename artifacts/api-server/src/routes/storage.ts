import { Readable } from 'stream';
import {
  CompleteProfileMediaUploadBody,
  CompleteProfileMediaUploadResponse,
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from '@workspace/api-zod';
import { Router, type IRouter, type Request, type Response } from 'express';
import { parseStream } from 'music-metadata';

import { ObjectPermission } from '../lib/objectAcl';
import {
  ObjectNotFoundError,
  ObjectStorageService,
} from '../lib/objectStorage';
import {
  getProfileMedia,
  makeProfileMediaPublic,
  saveProfileMedia,
} from '../lib/profileMediaStore';

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const AUDIO_TYPES = new Set([
  'audio/aac',
  'audio/aiff',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/flac',
  'audio/x-aiff',
  'audio/x-flac',
  'audio/x-m4a',
  'audio/wave',
  'audio/x-wav',
]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

/**
 * POST /storage/uploads
 *
 * Same-origin, authenticated upload endpoint. The request body is the file
 * bytes themselves (not multipart JSON), so no browser CORS configuration is
 * needed for the backing object-storage bucket.
 */
router.post(
  '/storage/uploads',
  async (req: Request, res: Response): Promise<void> => {
    if (!req.isAuthenticated()) {
      res.status(401).json({ error: 'Sign in to upload profile media.' });
      req.resume();
      return;
    }

    const purpose = req.header('x-profile-media-purpose');
    const requestedContentType = String(req.headers['content-type'] ?? '')
      .split(';', 1)[0]
      .trim()
      .toLowerCase();
    const contentType = requestedContentType === 'audio/mp3'
      ? 'audio/mpeg'
      : requestedContentType === 'audio/m4a'
        ? 'audio/mp4'
        : requestedContentType === 'image/jpg'
          ? 'image/jpeg'
          : requestedContentType;
    const isAudio = purpose === 'deathSound';
    const isImagePurpose = purpose === 'banner' || purpose === 'background';
    const allowedType = isAudio
      ? AUDIO_TYPES.has(contentType)
      : IMAGE_TYPES.has(contentType);

    if ((!isAudio && !isImagePurpose) || !allowedType) {
      res.status(400).json({
        error: isAudio
          ? 'Choose a supported audio file for the death sound.'
          : 'Choose a supported JPEG, PNG, GIF, or WebP image.',
      });
      req.resume();
      return;
    }

    const sizeLimit = isAudio ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
    const declaredLength = Number(req.headers['content-length'] ?? 0);
    if (declaredLength > sizeLimit) {
      res.status(413).json({
        error: isAudio
          ? 'Audio files must be 4 MB or smaller.'
          : 'Images must be 10 MB or smaller.',
      });
      req.resume();
      return;
    }

    try {
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      let tooLarge = false;
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buffer.length;
        if (totalBytes > sizeLimit) {
          tooLarge = true;
          chunks.length = 0;
        } else if (!tooLarge) {
          chunks.push(buffer);
        }
      }

      if (tooLarge) {
        res.status(413).json({
          error: isAudio
            ? 'Audio files must be 4 MB or smaller.'
            : 'Images must be 10 MB or smaller.',
        });
        return;
      }
      if (totalBytes === 0) {
        res.status(400).json({ error: 'The selected file is empty.' });
        return;
      }

      // Stored in the project database (see lib/profileMediaStore.ts) rather than a
      // Replit Object Storage bucket, which was the cause of the upload failures.
      const objectPath = await saveProfileMedia(
        req.user.id,
        contentType,
        Buffer.concat(chunks, totalBytes),
      );
      res.status(201).json({ objectPath });
    } catch (error) {
      req.log.error({ err: error }, 'Error uploading profile media');
      res.status(500).json({ error: 'The file could not be uploaded to profile storage.' });
    }
  },
);

/**
 * POST /storage/uploads/request-url
 *
 * Request a presigned URL for file upload.
 * The client sends JSON metadata (name, size, contentType) — NOT the file.
 * Then uploads the file directly to the returned presigned URL.
 * Requires auth middleware so public callers cannot mint write-capable URLs.
 */
router.post(
  '/storage/uploads/request-url',
  async (req: Request, res: Response) => {
    if (!req.isAuthenticated()) {
      res.status(401).json({ error: 'Unauthorized' });

      return;
    }

    const parsed = RequestUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing or invalid required fields' });
      return;
    }

    try {
      const { name, size, contentType } = parsed.data;
      const isImage = IMAGE_TYPES.has(contentType);
      const isAudio = AUDIO_TYPES.has(contentType) || contentType === 'audio/mp3' || contentType === 'audio/m4a';
      const sizeLimit = isAudio ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
      if ((!isImage && !isAudio) || size > sizeLimit) {
        res.status(400).json({
          error: 'Choose a supported image or audio file within the upload size limit.',
        });
        return;
      }

      const uploadURL = await objectStorageService.getObjectEntityUploadURL(
        req.user.id,
      );
      const objectPath =
        objectStorageService.normalizeObjectEntityPath(uploadURL);

      res.json(
        RequestUploadUrlResponse.parse({
          uploadURL,
          objectPath,
          metadata: { name, size, contentType },
        }),
      );
    } catch (error) {
      req.log.error({ err: error }, 'Error generating upload URL');
      res.status(500).json({ error: 'Failed to generate upload URL' });
    }
  },
);

router.post(
  '/storage/objects/complete',
  async (req: Request, res: Response): Promise<void> => {
    if (!req.isAuthenticated()) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const parsed = CompleteProfileMediaUploadBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid uploaded object.' });
      return;
    }

    const { objectPath, purpose } = parsed.data;
    const ownerPrefix = `/objects/uploads/${encodeURIComponent(req.user.id)}/`;
    if (
      !objectPath.startsWith(ownerPrefix) ||
      objectPath.includes('..') ||
      objectPath.includes('\\')
    ) {
      res.status(400).json({ error: 'This upload does not belong to your account.' });
      return;
    }

    try {
      // New uploads live in the database. Older bucket-backed paths still work below.
      const stored = await getProfileMedia(objectPath);
      if (stored) {
        if (stored.ownerId !== req.user.id) {
          res.status(400).json({ error: 'This upload does not belong to your account.' });
          return;
        }
        let storedDuration: number | null = null;
        if (purpose === 'deathSound') {
          if (!(AUDIO_TYPES.has(stored.contentType) || stored.contentType === 'audio/mp3' || stored.contentType === 'audio/m4a') || stored.size > MAX_AUDIO_BYTES) {
            res.status(400).json({ error: 'Choose an audio file within the size limit.' });
            return;
          }
          try {
            const parsedAudio = await parseStream(
              Readable.from(stored.data),
              { mimeType: stored.contentType },
              { duration: true },
            );
            storedDuration = parsedAudio.format.duration ?? null;
          } catch {
            res.status(400).json({ error: 'The audio file could not be read.' });
            return;
          }
          if (
            storedDuration === null ||
            !Number.isFinite(storedDuration) ||
            storedDuration < 0 ||
            storedDuration >= 4
          ) {
            res.status(400).json({
              error: 'Death audio must be a playable audio file shorter than 4 seconds.',
            });
            return;
          }
        } else if (!IMAGE_TYPES.has(stored.contentType) || stored.size > MAX_IMAGE_BYTES) {
          res.status(400).json({ error: 'Choose a supported image within the size limit.' });
          return;
        }
        await makeProfileMediaPublic(objectPath);
        res.json(
          CompleteProfileMediaUploadResponse.parse({ objectPath, duration: storedDuration }),
        );
        return;
      }

      const objectFile =
        await objectStorageService.getObjectEntityFile(objectPath);
      const [metadata] = await objectFile.getMetadata();
      const contentType = String(metadata.contentType ?? '');
      const size = Number(metadata.size ?? 0);
      let duration: number | null = null;

      if (purpose === 'deathSound') {
        if (!(AUDIO_TYPES.has(contentType) || contentType === 'audio/mp3' || contentType === 'audio/m4a') || size > MAX_AUDIO_BYTES) {
          res.status(400).json({ error: 'Choose an audio file within the size limit.' });
          return;
        }
        try {
          const parsedAudio = await parseStream(
            objectFile.createReadStream(),
            { mimeType: contentType },
            { duration: true },
          );
          duration = parsedAudio.format.duration ?? null;
        } catch {
          res.status(400).json({ error: 'The audio file could not be read.' });
          return;
        }
        if (
          duration === null ||
          !Number.isFinite(duration) ||
          duration < 0 ||
          duration >= 4
        ) {
          res.status(400).json({
            error: 'Death audio must be a playable audio file shorter than 4 seconds.',
          });
          return;
        }
      } else if (!IMAGE_TYPES.has(contentType) || size > MAX_IMAGE_BYTES) {
        res.status(400).json({ error: 'Choose a supported image within the size limit.' });
        return;
      }

      await objectStorageService.trySetObjectEntityAclPolicy(objectPath, {
        owner: req.user.id,
        visibility: 'public',
      });
      res.json(
        CompleteProfileMediaUploadResponse.parse({ objectPath, duration }),
      );
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        res.status(404).json({ error: 'Uploaded object not found.' });
        return;
      }
      req.log.error({ err: error }, 'Error completing profile media upload');
      res.status(500).json({ error: 'The uploaded media could not be prepared.' });
    }
  },
);

/**
 * GET /storage/public-objects/*
 *
 * Serve public assets from PUBLIC_OBJECT_SEARCH_PATHS.
 * These are unconditionally public — no authentication or ACL checks.
 * IMPORTANT: Always provide this endpoint when object storage is set up.
 */
router.get(
  '/storage/public-objects/*filePath',
  async (req: Request, res: Response) => {
    try {
      const raw = req.params.filePath;
      const filePath = Array.isArray(raw) ? raw.join('/') : raw;
      const file = await objectStorageService.searchPublicObject(filePath);
      if (!file) {
        res.status(404).json({ error: 'File not found' });
        return;
      }

      const response = await objectStorageService.downloadObject(file);

      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));

      if (response.body) {
        const nodeStream = Readable.fromWeb(
          response.body as ReadableStream<Uint8Array>,
        );
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch (error) {
      req.log.error({ err: error }, 'Error serving public object');
      res.status(500).json({ error: 'Failed to serve public object' });
    }
  },
);

/**
 * GET /storage/objects/*
 *
 * Serve object entities from PRIVATE_OBJECT_DIR.
 * These are served from a separate path from /public-objects and can optionally
 * be protected with authentication or ACL checks based on the use case.
 */
router.get('/storage/objects/*path', async (req: Request, res: Response) => {
  try {
    const raw = req.params.path;
    const wildcardPath = Array.isArray(raw) ? raw.join('/') : raw;
    const objectPath = `/objects/${wildcardPath}`;

    const stored = await getProfileMedia(objectPath);
    if (stored) {
      const isOwner = req.isAuthenticated() && req.user.id === stored.ownerId;
      if (!stored.isPublic && !isOwner) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const total = stored.data.length;
      res.setHeader('Content-Type', stored.contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', `${stored.isPublic ? 'public' : 'private'}, max-age=3600`);
      // Safari will not play <audio> unless byte ranges are honoured.
      const rangeHeader = req.headers.range;
      const match = typeof rangeHeader === 'string' ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim()) : null;
      if (match && (match[1] !== '' || match[2] !== '')) {
        const start = match[1] === '' ? Math.max(0, total - Number(match[2])) : Number(match[1]);
        const end = match[1] === '' || match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1);
        if (start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`);
          res.end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        res.end(stored.data.subarray(start, end + 1));
        return;
      }
      res.setHeader('Content-Length', String(total));
      res.end(stored.data);
      return;
    }

    const objectFile =
      await objectStorageService.getObjectEntityFile(objectPath);
    const canAccess = await objectStorageService.canAccessObjectEntity({
      userId: req.isAuthenticated() ? req.user.id : undefined,
      objectFile,
      requestedPermission: ObjectPermission.READ,
    });
    if (!canAccess) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const response = await objectStorageService.downloadObject(objectFile);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));

    if (response.body) {
      const nodeStream = Readable.fromWeb(
        response.body as ReadableStream<Uint8Array>,
      );
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      req.log.warn({ err: error }, 'Object not found');
      res.status(404).json({ error: 'Object not found' });
      return;
    }
    req.log.error({ err: error }, 'Error serving object');
    res.status(500).json({ error: 'Failed to serve object' });
  }
});

export default router;
