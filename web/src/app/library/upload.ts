import { Upload } from "tus-js-client";
import { allowedDescription, formatBytes, MAX_BATCH, MAX_FILE_BYTES, mimeFromName, type Kind } from "@/lib/files";
import { post } from "../cuts/cut-ui";

export type Prepared = { id: string; path: string; token: string; contentType: string };

/**
 * Sends one file straight to private storage in 6 MB pieces. If the connection drops,
 * it retries and picks up where it left off. The signed token allows only this one path.
 */
export function sendFile(
  file: File,
  prepared: Prepared,
  endpoint: string,
  publishableKey: string,
  onProgress: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { apikey: publishableKey, "x-signature": prepared.token, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: {
        bucketName: "vault",
        objectName: prepared.path,
        contentType: prepared.contentType,
        cacheControl: "3600",
      },
      chunkSize: 6 * 1024 * 1024,
      onProgress: (sent, total) => onProgress(total ? sent / total : 0),
      onError: (error) => reject(error),
      onSuccess: () => resolve(),
    });
    upload.findPreviousUploads().then((previous) => {
      if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    }, reject);
  });
}

/** The file's SHA-256 fingerprint, worked out in the browser, so the same file isn't added twice. */
export async function hashFile(file: File): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null; // no fingerprint: the upload still works, it just can't be checked for a duplicate
  }
}

/**
 * Files chosen or dropped outside the Library (stills in the Lightbox, songs and inspiration on a
 * cut): checked, sent and confirmed one by one, filed under the series. Returns the new files' ids;
 * throws a plain reason, with how many made it, if one is refused.
 */
export async function addFiles(
  files: File[],
  to: { seriesId: string; kind: Kind; site?: "pixabay"; endpoint: string; publishableKey: string },
  onProgress: (text: string) => void,
): Promise<string[]> {
  const accepted = files.every((f) => {
    const mime = mimeFromName(f.name);
    if (!mime) return false;
    if (to.kind === "still") return mime.startsWith("image/");
    if (to.kind === "song") return mime.startsWith("audio/");
    return to.kind !== "inspo" || !mime.startsWith("audio/");
  });
  if (!accepted) throw new Error(`That can't go here. Choose ${allowedDescription(to.kind)}.`);
  const big = files.find((f) => f.size > MAX_FILE_BYTES);
  if (big) throw new Error(`${big.name} is ${formatBytes(big.size)}. The limit is ${formatBytes(MAX_FILE_BYTES)}.`);
  if (files.length > MAX_BATCH) throw new Error(`Up to ${MAX_BATCH} files at a time.`);
  const progress = (done: number) => onProgress(`Uploading ${done + 1} of ${files.length}…`);
  progress(0);
  const hashes = await Promise.all(files.map(hashFile));
  const { items } = (await post("/api/uploads", {
    seriesId: to.seriesId,
    items: files.map((f, i) => ({
      name: f.name,
      size: f.size,
      kind: to.kind,
      episode: null,
      hash: hashes[i],
      site: to.site,
    })),
  })) as { items: Prepared[] };
  const ids: string[] = [];
  for (const [i, item] of items.entries()) {
    progress(i);
    try {
      await sendFile(files[i], item, to.endpoint, to.publishableKey, () => {});
      const result = (await post(`/api/uploads/${item.id}/complete`, {})) as { status: string; reason?: string };
      if (result.status !== "ready") throw new Error(result.reason ?? "The file was refused.");
    } catch (err) {
      const why = err instanceof Error ? err.message : "The upload stopped. Try again.";
      throw new Error(`${files[i].name}: ${why}${i ? ` (${i} of ${files.length} added.)` : ""}`);
    }
    ids.push(item.id);
  }
  return ids;
}
