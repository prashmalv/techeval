import { BlobSASPermissions, BlobServiceClient, ContainerClient } from "@azure/storage-blob";

function getContainerClient(containerName: string): ContainerClient {
  const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (!connectionString) {
    throw new Error("AZURE_STORAGE_CONNECTION_STRING is not configured");
  }
  const blobServiceClient = BlobServiceClient.fromConnectionString(connectionString);
  return blobServiceClient.getContainerClient(containerName);
}

export async function uploadResume(
  file: Buffer,
  fileName: string,
  applicationId: string,
  contentType: string
): Promise<string> {
  const containerName =
    process.env.AZURE_STORAGE_CONTAINER_RESUMES || "rlai-resumes";
  const containerClient = getContainerClient(containerName);
  await containerClient.createIfNotExists();

  const blobName = `${applicationId}/${Date.now()}-${fileName}`;
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);

  await blockBlobClient.upload(file, file.length, {
    blobHTTPHeaders: { blobContentType: contentType },
    metadata: {
      applicationId,
      originalName: fileName,
      uploadedAt: new Date().toISOString(),
    },
  });

  return blockBlobClient.url;
}

export async function uploadDiagram(
  file: Buffer,
  fileName: string,
  applicationId: string,
  questionId: string,
  contentType: string
): Promise<string> {
  const containerName =
    process.env.AZURE_STORAGE_CONTAINER_DIAGRAMS || "rlai-diagrams";
  const containerClient = getContainerClient(containerName);
  await containerClient.createIfNotExists();

  const blobName = `${applicationId}/${questionId}/${Date.now()}-${fileName}`;
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);

  await blockBlobClient.upload(file, file.length, {
    blobHTTPHeaders: { blobContentType: contentType },
    metadata: { applicationId, questionId, originalName: fileName },
  });

  return blockBlobClient.url;
}

/** Stores an applicant's resume under the org, so blobs stay tenant-partitioned. */
export async function uploadApplicantResume(
  file: Buffer,
  fileName: string,
  orgId: string,
  contentType: string
): Promise<string> {
  const containerName =
    process.env.AZURE_STORAGE_CONTAINER_RESUMES || "rlai-resumes";
  const containerClient = getContainerClient(containerName);
  await containerClient.createIfNotExists();

  const safeName = fileName.replace(/[^\w.\-]/g, "_");
  const blobName = `orgs/${orgId}/applicants/${Date.now()}-${safeName}`;
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);

  await blockBlobClient.upload(file, file.length, {
    blobHTTPHeaders: { blobContentType: contentType },
    metadata: { orgId, originalName: fileName, uploadedAt: new Date().toISOString() },
  });

  return blockBlobClient.url;
}

/**
 * Stores a proctoring artifact (periodic screenshot, flagged frame, or the
 * session recording) for one interview.
 */
export async function uploadInterviewArtifact(
  file: Buffer,
  fileName: string,
  orgId: string,
  interviewId: string,
  contentType: string
): Promise<string> {
  const containerName =
    process.env.AZURE_STORAGE_CONTAINER_INTERVIEWS || "rlai-interviews";
  const containerClient = getContainerClient(containerName);
  await containerClient.createIfNotExists();

  const safeName = fileName.replace(/[^\w.\-]/g, "_");
  const blobName = `orgs/${orgId}/interviews/${interviewId}/${Date.now()}-${safeName}`;
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);

  await blockBlobClient.upload(file, file.length, {
    blobHTTPHeaders: { blobContentType: contentType },
    metadata: { orgId, interviewId, uploadedAt: new Date().toISOString() },
  });

  return blockBlobClient.url;
}

export async function generateSasUrl(
  blobUrl: string,
  expiresInMinutes = 60
): Promise<string> {
  try {
    const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
    if (!connectionString) return blobUrl;

    const blobServiceClient =
      BlobServiceClient.fromConnectionString(connectionString);

    const urlParts = new URL(blobUrl);
    const pathParts = urlParts.pathname.split("/");
    const containerName = pathParts[1];
    const blobName = pathParts.slice(2).join("/");

    const containerClient = blobServiceClient.getContainerClient(containerName);
    const blobClient = containerClient.getBlobClient(blobName);

    const expiresOn = new Date();
    expiresOn.setMinutes(expiresOn.getMinutes() + expiresInMinutes);

    const sasUrl = await blobClient.generateSasUrl({
      // Must be a BlobSASPermissions instance: a plain object serialises to
      // "[object Object]" and the SDK rejects it, silently leaving links unsigned.
      permissions: BlobSASPermissions.parse("r"),
      expiresOn,
    });

    return sasUrl;
  } catch (err) {
    console.error("Could not sign blob URL:", err);
    return blobUrl;
  }
}

/** Downloads a blob we stored earlier, given its URL. */
export async function downloadBlob(blobUrl: string): Promise<Buffer> {
  const url = new URL(blobUrl);
  const [, containerName, ...rest] = url.pathname.split("/");
  const blobName = decodeURIComponent(rest.join("/"));
  return getContainerClient(containerName).getBlobClient(blobName).downloadToBuffer();
}
