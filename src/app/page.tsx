import BankApp from "@/components/BankApp";
import { getAuthenticatedContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string; mode?: string; email?: string }>;
}) {
  const [params, ctx] = await Promise.all([
    searchParams,
    getAuthenticatedContext(),
  ]);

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
      initialConfigured={ctx.configured}
      initialUser={ctx.profile}
      initialAuthError={initialAuthError}
      initialAuthMode={initialMode}
      initialAuthEmail={initialEmail}
    />
  );
}
