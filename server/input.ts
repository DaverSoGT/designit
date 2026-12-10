import { MAX_BUNDLE_BYTES } from "../src/studio/adaptive-import";

/** Largest HTTP request body the session reads: the bundle plus its JSON envelope. */
export const REQUEST_LIMIT = MAX_BUNDLE_BYTES + 4096;

/**
 * Strict UTF-8: invalid bytes are rejected, never replaced with U+FFFD. One
 * leading byte order mark is accepted and stripped (TextDecoder's default; it
 * is valid UTF-8 and common in files saved by Windows editors); JSON.parse
 * would otherwise refuse it. The error never includes the input.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Input is not valid UTF-8.");
  }
}

/** A byte limit in the largest unit that divides it evenly: `4 MiB`, `2 KiB`, `1536 bytes`. */
function formatLimit(bytes: number): string {
  if (bytes > 0 && bytes % (1024 * 1024) === 0)
    return `${bytes / (1024 * 1024)} MiB`;
  if (bytes > 0 && bytes % 1024 === 0) return `${bytes / 1024} KiB`;
  return `${bytes} bytes`;
}

/** Reads a stream up to `max` bytes and decodes it strictly (see `decodeUtf8`). */
export async function readBounded(
  stream: AsyncIterable<Uint8Array>,
  max = REQUEST_LIMIT,
): Promise<string> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > max)
      throw new Error(`Input exceeds the ${formatLimit(max)} size limit.`);
    parts.push(Buffer.from(chunk));
  }
  return decodeUtf8(Buffer.concat(parts));
}
