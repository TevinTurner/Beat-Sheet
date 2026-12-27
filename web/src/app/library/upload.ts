import { Upload } from "tus-js-client";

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
