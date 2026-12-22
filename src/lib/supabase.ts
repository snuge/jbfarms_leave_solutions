import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export function avatarPublicUrl(photoPath: string | null | undefined): string | null {
  if (!photoPath) return null;
  const clean = photoPath.trim();
  if (!clean) return null;
  if (!supabase) {
    return /^data:image\/(jpeg|png|webp);base64,/i.test(clean) ? clean : null;
  }
  if (/^[a-zA-Z]+:/.test(clean) || clean.includes('..') || !/^\d+\/[A-Za-z0-9._-]+$/.test(clean)) {
    return null;
  }
  const { data } = supabase.storage.from('avatars').getPublicUrl(clean);
  return data?.publicUrl || null;
}
