/**
 * Client Supabase — base seulement (PostgREST). Aucune auth Supabase :
 * l'authentification de l'app reste Convex Auth (admin/agents gérés dans /users).
 *
 * Créé paresseusement : le client n'est instancié que lors du premier accès,
 * et renvoie null tant que les clés ne sont pas fournies (onglet Clés) —
 * l'app fonctionne normalement sans Supabase configuré.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

/** Clés lues depuis les variables d'environnement Vite (VITE_…). */
function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey || !/^https?:\/\//.test(url)) return null;
  return { url, anonKey };
}

/** true si les clés Supabase sont présentes (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY). */
export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

/**
 * Client Supabase bibliothèque, ou null si non configuré.
 * Singleton : une seule instance par session de page.
 */
export function getSupabase(): SupabaseClient | null {
  if (cached) return cached;
  const config = getSupabaseConfig();
  if (!config) return null;
  cached = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
