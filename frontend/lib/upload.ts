import { API_URL } from "./api";
import { useAuthStore } from "./auth-store";

export interface UploadResult {
  url: string;
  mimetype: string;
}

export async function uploadMedia(file: File): Promise<UploadResult> {
  const { accessToken } = useAuthStore.getState();
  const form = new FormData();
  form.append("file", file);

  const res = await fetch(`${API_URL}/api/media/upload`, {
    method: "POST",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    body: form,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Upload failed");
  }
  return res.json();
}
