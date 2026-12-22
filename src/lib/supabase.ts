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
  if (/^(https?:|data:)/i.test(photoPath)) return photoPath;
  if (!supabase) return null;
  const { data } = supabase.storage.from('avatars').getPublicUrl(photoPath);
  return data?.publicUrl || null;
}
