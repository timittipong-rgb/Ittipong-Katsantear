import { GOOGLE_EXPLICIT_SCOPES, isScopeEnabled } from "../config/scopes";
import { assertRequiredScope, withGoogleRetry } from "../utils/googleErrors";
import { createDriveClient, type ServiceContext } from "./serviceFactory";

export async function listDriveFiles(
  params: { query?: string; pageSize?: number } = {},
  ctx: ServiceContext = {}
) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled(
      [
        "https://www.googleapis.com/auth/drive.file",
        "https://www.googleapis.com/auth/drive.readonly"
      ],
      scopeConfig
    ),
    "drive.file or drive.readonly"
  );
  const drive = createDriveClient(ctx);
  return withGoogleRetry(async () => {
    const res = await drive.files.list({
      q: params.query ?? "trashed = false",
      pageSize: params.pageSize ?? 20,
      fields: "files(id, name, mimeType, modifiedTime, size)"
    });
    return res.data.files ?? [];
  });
}

export async function readDriveFileMetadata(fileId: string, ctx: ServiceContext = {}) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled(
      [
        "https://www.googleapis.com/auth/drive.file",
        "https://www.googleapis.com/auth/drive.readonly"
      ],
      scopeConfig
    ),
    "drive.file or drive.readonly"
  );
  const drive = createDriveClient(ctx);
  return withGoogleRetry(async () => {
    const res = await drive.files.get({
      fileId,
      fields: "id, name, mimeType, modifiedTime, webViewLink"
    });
    return res.data;
  });
}

export async function createDriveTextFile(
  params: { name: string; content: string; mimeType?: string },
  ctx: ServiceContext = {}
) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled("https://www.googleapis.com/auth/drive.file", scopeConfig),
    "drive.file"
  );
  const drive = createDriveClient(ctx);
  return withGoogleRetry(async () => {
    const res = await drive.files.create({
      requestBody: {
        name: params.name,
        mimeType: params.mimeType ?? "text/plain"
      },
      media: {
        mimeType: params.mimeType ?? "text/plain",
        body: params.content
      },
      fields: "id, name, webViewLink"
    });
    return res.data;
  });
}
