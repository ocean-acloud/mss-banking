"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Segmented,
  Spin,
  Typography,
} from "antd";
import {
  KeyRound,
  Landmark,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import ThemeSwitcher from "./ThemeSwitcher";

interface AuthScreenProps {
  configured: boolean;
  onAuthenticated: () => void;
  initialError?: string;
  initialMode?: Mode;
  initialEmail?: string;
}

type Mode = "login" | "register" | "forgot";

interface AuthFormValues {
  displayName?: string;
  email: string;
  password?: string;
}

export default function AuthScreen({
  configured,
  onAuthenticated,
  initialError,
  initialMode = "login",
  initialEmail = "",
}: AuthScreenProps) {
  const [form] = Form.useForm<AuthFormValues>();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError || "");
  const [successMsg, setSuccessMsg] = useState("");

  function handleModeChange(next: Mode) {
    if (loading) return;
    setMode(next);
    setError("");
    setSuccessMsg("");
    form.setFieldsValue({ password: "" });
  }

  async function handleSubmit(values: AuthFormValues) {
    setError("");
    setSuccessMsg("");

    if (!configured) {
      setError("Hệ thống đang bảo trì. Vui lòng thử lại sau.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const email = values.email.trim();

      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({
          email,
          password: values.password || "",
        });
        if (err) {
          const msg = err.message.toLowerCase();
          if (msg.includes("email not confirmed")) {
            setError(
              "Tài khoản chưa được xác nhận email. Vui lòng mở hộp thư và bấm vào đường link xác nhận trước khi đăng nhập."
            );
          } else if (msg.includes("invalid login")) {
            setError("Email hoặc mật khẩu chưa chính xác. Vui lòng kiểm tra lại.");
          } else {
            setError("Không thể đăng nhập lúc này. Vui lòng thử lại.");
          }
          return;
        }
        onAuthenticated();
      } else if (mode === "register") {
        const displayName = (values.displayName || "").trim();
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password: values.password || "",
          options: {
            data: { display_name: displayName },
            emailRedirectTo: origin ? `${origin}/auth/callback` : undefined,
          },
        });

        if (err) {
          if (err.message.toLowerCase().includes("already registered")) {
            setError("Email này đã được đăng ký. Vui lòng chuyển sang Đăng nhập.");
          } else {
            setError(err.message);
          }
          return;
        }

        if (data.session) {
          onAuthenticated();
        } else {
          setSuccessMsg(
            "Đăng ký thành công! Vui lòng kiểm tra hộp thư email để kích hoạt tài khoản trước khi đăng nhập."
          );
          setMode("login");
          form.setFieldsValue({ password: "" });
        }
      } else {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: origin
            ? `${origin}/auth/callback?next=/reset-password`
            : undefined,
        });
        if (err) {
          setError("Không thể gửi email đặt lại mật khẩu. Vui lòng thử lại sau ít phút.");
          return;
        }
        setSuccessMsg(
          "Đã gửi hướng dẫn đặt lại mật khẩu tới email của bạn. Vui lòng kiểm tra hộp thư (kể cả mục Spam)."
        );
      }
    } catch {
      setError("Có lỗi kết nối. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--app-bg)] px-4 py-10">
      <Spin
        fullscreen
        spinning={loading}
        description={
          mode === "login"
            ? "Đang đăng nhập..."
            : mode === "register"
            ? "Đang tạo tài khoản..."
            : "Đang gửi email đặt lại mật khẩu..."
        }
      />
      <div className="fixed top-4 right-4 z-20">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-[420px]">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
            <Landmark className="h-6 w-6" />
          </div>
          <Typography.Title level={3} style={{ margin: 0, fontWeight: 700 }}>
            aCloud MSS Banking
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 13, marginTop: 4 }}>
            Mở tài khoản mới nhận ngay 100.000 aCloud Credits
          </Typography.Text>
        </div>

        <Card
          styles={{ body: { padding: 28 } }}
          style={{ boxShadow: "0 4px 24px rgba(15,23,42,0.08)" }}
        >
          {!configured ? (
            <Alert
              type="warning"
              showIcon
              title="Hệ thống đang bảo trì"
              description="Vui lòng quay lại sau ít phút. Xin lỗi vì sự bất tiện này."
            />
          ) : (
            <>
              <Segmented<Mode>
                block
                disabled={loading}
                value={mode}
                onChange={handleModeChange}
                style={{ marginBottom: 20 }}
                options={[
                  { label: "Đăng nhập", value: "login" },
                  { label: "Đăng ký", value: "register" },
                  { label: "Quên MK", value: "forgot" },
                ]}
              />

              {error && (
                <Alert
                  type="error"
                  showIcon
                  title={error}
                  style={{ marginBottom: 16 }}
                  closable={!loading}
                  onClose={() => setError("")}
                />
              )}

              {successMsg && (
                <Alert
                  type="success"
                  showIcon
                  title={successMsg}
                  style={{ marginBottom: 16 }}
                />
              )}

              {mode === "register" && initialEmail && !error && !successMsg && (
                <Alert
                  type="info"
                  showIcon
                  title={`Đăng ký bằng đúng email ${initialEmail} để nhận ngay 100.000 aCC khởi nghiệp cùng mọi khoản tiền đang chờ sẵn!`}
                  style={{ marginBottom: 16 }}
                />
              )}

              <Form<AuthFormValues>
                form={form}
                layout="vertical"
                requiredMark={false}
                disabled={loading}
                initialValues={{ email: initialEmail }}
                onFinish={handleSubmit}
              >
                {mode === "register" && (
                  <Form.Item
                    label="Tên hiển thị"
                    name="displayName"
                    rules={[
                      { required: true, message: "Vui lòng nhập tên hiển thị" },
                      { min: 2, message: "Tên hiển thị tối thiểu 2 ký tự" },
                    ]}
                  >
                    <Input
                      prefix={<User className="mr-1 h-4 w-4 text-slate-400" />}
                      placeholder="VD: Nguyễn Văn A"
                      size="large"
                    />
                  </Form.Item>
                )}

                <Form.Item
                  label="Email"
                  name="email"
                  rules={[
                    { required: true, message: "Vui lòng nhập email" },
                    { type: "email", message: "Email chưa đúng định dạng" },
                  ]}
                >
                  <Input
                    prefix={<Mail className="mr-1 h-4 w-4 text-slate-400" />}
                    placeholder="ten@congty.com"
                    autoComplete="email"
                    size="large"
                  />
                </Form.Item>

                {mode !== "forgot" && (
                  <>
                    <Form.Item
                      label="Mật khẩu"
                      name="password"
                      style={{ marginBottom: mode === "login" ? 4 : 16 }}
                      rules={[
                        { required: true, message: "Vui lòng nhập mật khẩu" },
                        ...(mode === "register"
                          ? [{ min: 6, message: "Mật khẩu tối thiểu 6 ký tự" }]
                          : []),
                      ]}
                    >
                      <Input.Password
                        prefix={<KeyRound className="mr-1 h-4 w-4 text-slate-400" />}
                        placeholder={mode === "register" ? "Tối thiểu 6 ký tự" : "Nhập mật khẩu"}
                        autoComplete={mode === "register" ? "new-password" : "current-password"}
                        size="large"
                      />
                    </Form.Item>
                    {mode === "login" && (
                      <div className="mb-4 flex justify-end">
                        <Button
                          type="link"
                          size="small"
                          disabled={loading}
                          onClick={() => handleModeChange("forgot")}
                          style={{ padding: 0, height: "auto", fontSize: 12 }}
                        >
                          Quên mật khẩu?
                        </Button>
                      </div>
                    )}
                  </>
                )}

                <Form.Item style={{ marginBottom: 0, marginTop: 8 }}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    block
                    size="large"
                    loading={loading}
                  >
                    {mode === "login" && "Đăng nhập"}
                    {mode === "register" && "Tạo tài khoản"}
                    {mode === "forgot" && "Gửi liên kết đặt lại mật khẩu"}
                  </Button>
                </Form.Item>
              </Form>
            </>
          )}
        </Card>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
          <span>aCloud MSS Banking • Ngân hàng nội bộ</span>
        </div>
      </div>
    </div>
  );
}
