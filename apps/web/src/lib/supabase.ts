import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { STORAGE_BUCKET } from "@/lib/constants";
import { requireEnv } from "@/lib/env";

let cachedClient: SupabaseClient | null = null;

/**
 * Returns a server-only Supabase Service Role client.
 * Never import this module into client components.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  cachedClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

export function buildStoragePath(jobId: string, fileName: string): string {
  const datePrefix = new Date().toISOString().slice(0, 10);
  const safeName = fileName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
  return `jobs/${datePrefix}/${jobId}/${safeName || "document.pdf"}`;
}

export async function createSignedUploadUrl(storagePath: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUploadUrl(storagePath);
  if (error || !data) {
    throw new Error(`Failed to create signed upload URL: ${error?.message}`);
  }
  return data;
}

export async function createSignedDownloadUrl(
  storagePath: string,
  expiresInSeconds = 120
): Promise<string> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(`Failed to create signed download URL: ${error?.message}`);
  }
  return data.signedUrl;
}

export async function deleteStorageObject(
  storagePath: string | null
): Promise<boolean> {
  if (!storagePath) return true;
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .remove([storagePath]);
  if (error) {
    console.error("Failed to delete storage object:", storagePath, error.message);
    return false;
  }
  return true;
}
