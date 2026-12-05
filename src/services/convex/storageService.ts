import { convex as defaultConvex } from "../../lib/convex";
import { api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";

const BOOKING_EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;

export async function uploadBookingSupportEvidence({
    ticketId,
    uri,
    mimeType,
    size,
    convexClient = defaultConvex,
}: {
    ticketId: Id<"supportTickets">;
    uri: string;
    mimeType: string;
    size: number;
    convexClient?: typeof defaultConvex;
}): Promise<void> {
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
        throw new Error("Choose a JPEG, PNG, or WebP image.");
    }
    if (!Number.isSafeInteger(size) || size <= 0 || size > BOOKING_EVIDENCE_MAX_BYTES) {
        throw new Error("Images must be 5 MB or smaller.");
    }

    const localFileResponse = await fetch(uri);
    if (!localFileResponse.ok) throw new Error("Failed to read the selected image.");
    const fileBlob = await localFileResponse.blob();
    if (fileBlob.size !== size || fileBlob.size > BOOKING_EVIDENCE_MAX_BYTES) {
        throw new Error("The selected image changed or exceeds the 5 MB limit.");
    }

    const reservation = await convexClient.mutation(api.support.beginBookingSupportEvidenceUpload, {
        ticketId,
        mimeType: mimeType as "image/jpeg" | "image/png" | "image/webp",
        size: fileBlob.size,
    });
    const response = await fetch(reservation.uploadUrl, {
        method: "POST",
        headers: { "Content-Type": mimeType },
        body: fileBlob,
    });
    if (!response.ok) throw new Error("Image upload failed. You can retry from the case details.");
    const payload = await response.json();
    if (!payload?.storageId) throw new Error("Image upload did not return a file reference.");
    await convexClient.mutation(api.support.recordBookingSupportEvidenceStorage, {
        ticketId,
        uploadId: reservation.uploadId,
        storageId: payload.storageId as Id<"_storage">,
    });
    await convexClient.action(api.support.finalizeBookingSupportEvidenceUpload, {
        ticketId,
        uploadId: reservation.uploadId,
        storageId: payload.storageId as Id<"_storage">,
    });
}

type UploadFileInput = {
    uri: string;
    mimeType: string;
    fileName: string;
    convexClient?: typeof defaultConvex;
};

export async function uploadFileToConvex({
    uri,
    mimeType,
    fileName,
    convexClient = defaultConvex,
}: UploadFileInput): Promise<{ storageId: Id<"_storage">; url: string | null }> {
    const uploadUrl = await convexClient.mutation(api.storage.generateUploadUrl, {});

    const localFileResponse = await fetch(uri);
    if (!localFileResponse.ok) {
        throw new Error("Failed to read local file for upload.");
    }

    const fileBlob = await localFileResponse.blob();

    const response = await fetch(uploadUrl, {
        method: "POST",
        headers: {
            "Content-Type": mimeType || fileBlob.type || "application/octet-stream",
        },
        body: fileBlob,
    });

    if (!response.ok) {
        throw new Error("File upload failed.");
    }

    const payload = await response.json();
    const storageId = payload.storageId as Id<"_storage">;
    const url = await convexClient.query(api.storage.getFileUrl, { storageId });

    return { storageId, url };
}
