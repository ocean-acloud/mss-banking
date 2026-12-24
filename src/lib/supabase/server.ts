import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv, isSupabaseConfigured } from "./config";
import type { PublicUser } from "../types";

export async function createSupabaseServerClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component — ignored because middleware refreshes sessions.
        }
      },
    },
  });
}

interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  account_number: string;
  balance: number | string;
  avatar_color: string;
  title_badge: string;
  created_at: string;
}

export function mapProfileRow(row: ProfileRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    accountNumber: row.account_number,
    balance: Number(row.balance),
    avatarColor: row.avatar_color,
    titleBadge: row.title_badge,
    createdAt: row.created_at,
  };
}

export async function getAuthenticatedContext() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { configured: false as const, supabase: null, user: null, profile: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { configured: true as const, supabase, user: null, profile: null };
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("id, email, display_name, account_number, balance, avatar_color, title_badge, created_at")
    .eq("id", user.id)
    .single();

  if (!profileRow) {
    return { configured: true as const, supabase, user, profile: null };
  }

  return {
    configured: true as const,
    supabase,
    user,
    profile: mapProfileRow(profileRow as ProfileRow),
  };
}
