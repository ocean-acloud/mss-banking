import BankApp from "@/components/BankApp";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string; mode?: string; email?: string }>;
}) {
  const params = await searchParams;
  const configured = isSupabaseConfigured();
  const initialAuthError =
    params.auth_error === "link_invalid"
      ? "Liên kết xác nhận hoặc đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng thử lại."
      : undefined;
  const initialMode =
    params.mode === "register"
      ? "register"
      : params.mode === "forgot"
      ? "forgot"
      : "login";
  const initialEmail = (params.email || "").trim().slice(0, 200);

  return (
    <BankApp
      initialConfigured={configured}
      initialAuthError={initialAuthError}
      initialAuthMode={initialMode}
      initialAuthEmail={initialEmail}
    />
  );
}
