import { S3Client, PutObjectCommand, DeleteObjectCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp';

// Validate required environment variables
const requiredEnvVars = {
  SUPABASE_S3_REGION: process.env.SUPABASE_S3_REGION,
  SUPABASE_S3_BUCKET: process.env.SUPABASE_S3_BUCKET,
  SUPABASE_S3_ACCESS_KEY_ID: process.env.SUPABASE_S3_ACCESS_KEY_ID,
  SUPABASE_S3_SECRET_ACCESS_KEY: process.env.SUPABASE_S3_SECRET_ACCESS_KEY,
  SUPABASE_S3_UPLOAD_URL: process.env.SUPABASE_S3_UPLOAD_URL,
}

// Check for missing environment variables
const missingVars = Object.entries(requiredEnvVars)
  .filter(([_, value]) => !value)
  .map(([key]) => key)

if (missingVars.length > 0) {
  console.warn(`Missing AWS environment variables: ${missingVars.join(', ')}`)
  console.warn('Please set the following environment variables in your .env.local file:')
  missingVars.forEach(varName => {
    console.warn(`  ${varName}=your_value_here`)
  })
}

const s3 = new S3Client({
  forcePathStyle: true,
  endpoint: process.env.SUPABASE_S3_UPLOAD_URL || '',
  region: process.env.SUPABASE_S3_REGION || 'us-east-1', // Default to us-east-1 if not set
  credentials: {
    accessKeyId: process.env.SUPABASE_S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.SUPABASE_S3_SECRET_ACCESS_KEY || '',
  },
})

async function uploadToS3({
  buffer,
  key,
  contentType,
  contentDisposition,
}: {
  buffer: Buffer | Uint8Array
  key: string
  contentType: string
  contentDisposition?: string
}): Promise<string> {
  const UPLOAD_URL = process.env.SUPABASE_S3_UPLOAD_URL || ''
  const READ_URL = process.env.SUPABASE_S3_READ_URL || ''
  const BUCKET = process.env.SUPABASE_S3_BUCKET || ''
  // const REGION = process.env.SUPABASE_S3_REGION || ''

  // Check if all required environment variables are set
  if (!BUCKET || !READ_URL) {
    throw new Error(
      'AWS environment variables are not configured. Please set SUPABASE_S3_REGION, SUPABASE_S3_ACCESS_KEY_ID, SUPABASE_S3_SECRET_ACCESS_KEY, and AWS_S3_BUCKET in your .env.local file.'
    )
  }

  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    ContentDisposition: contentDisposition,
  })

  await s3.send(command)
  return `${READ_URL}/${BUCKET}/${key}`
  // return `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`
}

/** Max accepted avatar upload size before re-encode (bytes). */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

/** Client MIME types we accept for avatars (re-encode normalizes the stored type). */
const ALLOWED_AVATAR_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Error thrown when an avatar upload is rejected for a client-correctable reason
 * (too large, wrong type, undecodable). Carries an HTTP status so the route can
 * map it to a 4xx instead of a generic 500.
 */
export class AvatarValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AvatarValidationError';
    this.status = status;
  }
}

/**
 * Validate, re-encode, and upload an avatar image to S3.
 *
 * SECURITY (F-11): the previous implementation stored the client buffer verbatim
 * with a client-supplied ContentType and a client-derived file extension — letting
 * a caller upload an SVG/HTML/oversized payload that the browser would later render
 * inline. This now:
 *   - rejects files over {@link MAX_AVATAR_BYTES} and any MIME outside
 *     {@link ALLOWED_AVATAR_MIME} (→ {@link AvatarValidationError}, mapped to 400);
 *   - re-encodes the pixels through sharp to WebP, stripping any embedded
 *     scripts/EXIF/metadata and guaranteeing the bytes are a real raster image;
 *   - derives ContentType from the decoded image, never from the client;
 *   - stores with `Content-Disposition: attachment` so it can't execute inline.
 *
 * @param attachmentFile - the uploaded avatar file (or null/empty to skip)
 * @returns the stored avatar URL, or null when no file was provided
 * @throws AvatarValidationError when the file is too large, the wrong type, or not a decodable image
 */
export async function uploadAvatar(attachmentFile: File | null): Promise<string | null> {
  // Step 1: Check if attachment file is provided
  if (!attachmentFile || attachmentFile.size === 0) {
    return null;
  }

  // Step 2: Validate size + declared MIME before reading the body into memory.
  if (attachmentFile.size > MAX_AVATAR_BYTES) {
    throw new AvatarValidationError('Avatar must be 2 MB or smaller');
  }
  if (!ALLOWED_AVATAR_MIME.has(attachmentFile.type)) {
    throw new AvatarValidationError('Avatar must be a PNG, JPEG, or WebP image');
  }

  // Step 3: Decode + re-encode through sharp. This strips embedded payloads and
  // metadata, and fails (caught below) if the bytes aren't a real image.
  const originalBuffer = Buffer.from(await attachmentFile.arrayBuffer());
  let webpBuffer: Buffer;
  try {
    webpBuffer = await sharp(originalBuffer)
      .rotate() // apply EXIF orientation before stripping metadata
      .resize(512, 512, { fit: 'cover', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new AvatarValidationError('Avatar is not a valid image');
  }

  // Step 4: Server-derived key + content type (never from the client).
  const timestamp = Date.now();
  const randomStr = Math.random().toString(36).slice(2, 10);
  const filename = `avatars/${timestamp}-${randomStr}.webp`;

  // Step 5: Upload the re-encoded image as a non-inline attachment.
  return uploadToS3({
    buffer: webpBuffer,
    key: filename,
    contentType: 'image/webp',
    contentDisposition: 'attachment',
  });
}

/** Prefix every app-managed object lives under; delete is restricted to it (F-25). */
const AVATAR_KEY_PREFIX = 'avatars/';

/**
 * F-25: guard which keys the delete helpers may target. Object URLs are
 * user-influenced (stored on the user row), so an attacker-crafted URL could
 * otherwise make us delete arbitrary bucket objects. Only keys under
 * {@link AVATAR_KEY_PREFIX} are deletable.
 */
function isDeletableKey(key: string): boolean {
  return key.startsWith(AVATAR_KEY_PREFIX);
}

export async function deleteOneFromS3(attachmentUrl: string): Promise<void> {
  try {
    const BUCKET = process.env.SUPABASE_S3_BUCKET || ''
    if (!BUCKET) {
      console.error('SUPABASE_S3_BUCKET environment variable is not set')
      return
    }

    const url = new URL(attachmentUrl)
    
    // Handle Supabase storage URLs: https://[project-id].supabase.co/storage/v1/object/public/[bucket]/[key]
    // The URL format from uploadToS3 is: ${READ_URL}/${BUCKET}/${key}
    // So the path structure is: /storage/v1/object/public/[bucket]/[key]
    let key: string
    if (url.pathname.includes('/storage/v1/object/public/')) {
      // Extract key from Supabase storage URL
      const publicIndex = url.pathname.indexOf('/storage/v1/object/public/')
      const afterPublic = url.pathname.substring(publicIndex + '/storage/v1/object/public/'.length)
      // The format is [bucket]/[key], so we need to remove the bucket name (first segment)
      const parts = afterPublic.split('/')
      if (parts.length > 1) {
        // Skip the first part (bucket name) and join the rest as the key
        key = parts.slice(1).join('/')
      } else {
        // If there's only one part, it might be just the key (unlikely but handle it)
        key = afterPublic
      }
    } else {
      // Handle direct S3 URLs or other formats
      key = url.pathname.substring(1) // Remove leading slash
    }

    if (!key) {
      console.error('Could not extract key from URL:', attachmentUrl)
      return
    }

    // F-25: never delete outside the avatars/ prefix, even if the URL resolves
    // to another key (it comes from user-controlled data).
    if (!isDeletableKey(key)) {
      console.error('Refusing to delete key outside allowed prefix:', key)
      return
    }

    const command = new DeleteObjectCommand({
      Bucket: BUCKET,
      Key: key
    })
    await s3.send(command)
  } catch (error) {
    console.error('Error deleting attachment from S3:', error)
    // Don't throw - allow deletion to continue even if S3 deletion fails
  }
}

export async function deleteManyFromS3(attachmentUrls: string[]): Promise<void> {
  try {
    console.log('attachmentUrls', attachmentUrls)
    const BUCKET = process.env.SUPABASE_S3_BUCKET || ''
    if (!BUCKET) {
      console.error('SUPABASE_S3_BUCKET environment variable is not set')
      return
    }

    const extractKey = (attachmentUrl: string): string | null => {
      try {
        const url = new URL(attachmentUrl)
        
        // Handle Supabase storage URLs: https://[project-id].supabase.co/storage/v1/object/public/[bucket]/[key]
        if (url.pathname.includes('/storage/v1/object/public/')) {
          const publicIndex = url.pathname.indexOf('/storage/v1/object/public/')
          const afterPublic = url.pathname.substring(publicIndex + '/storage/v1/object/public/'.length)
          const parts = afterPublic.split('/')
          if (parts.length > 1) {
            // Skip the first part (bucket name) and join the rest as the key
            return parts.slice(1).join('/')
          } else {
            return afterPublic
          }
        } else {
          // Handle direct S3 URLs or other formats
          return url.pathname.substring(1) // Remove leading slash
        }
      } catch (error) {
        console.error('Error extracting key from URL:', attachmentUrl, error)
        return null
      }
    }

    const keys = attachmentUrls
      .map(extractKey)
      .filter((key): key is string => key !== null)
      // F-25: drop any key outside the avatars/ prefix before issuing deletes.
      .filter(isDeletableKey)

    if (keys.length === 0) {
      console.warn('No valid keys extracted from attachment URLs')
      return
    }

    const command = new DeleteObjectsCommand({
      Bucket: BUCKET,
      Delete: {
        Objects: keys.map(key => ({ Key: key }))
      }
    })
    await s3.send(command)
  } catch (error) {
    console.error('Error deleting attachment from S3:', error)
    // Don't throw - allow deletion to continue even if S3 deletion fails
  }
}
