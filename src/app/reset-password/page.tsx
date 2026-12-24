"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Form, Input, Result, Spin, Typography } from "antd";
import { KeyRound, Landmark } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import ThemeSwitcher from "@/components/ThemeSwitcher";

interface ResetFormValues {
  password: string;
  confirm: string;
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const [form] = Form.useForm<ResetFormValues>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(values: ResetFormValues) {
    setError("");
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: err } = await supabase.auth.updateUser({
        password: values.password,
      });
      if (err) {
        setError(
          "Không thể cập nhật mật khẩu. Có thể liên kết đã hết hạn, vui lòng yêu cầu gửi lại email."
        );
        return;
      }
      setDone(true);
      setTimeout(() => router.push("/"), 1600);
    } catch {
      setError("Có lỗi kết nối. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--app-bg)] px-4 py-10">
      <Spin fullscreen spinning={loading} description="Đang cập nhật mật khẩu..." />
      <div className="fixed top-4 right-4 z-20">
        <ThemeSwitcher />
      </div>
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
            <Landmark className="h-6 w-6" />
          </div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Đặt lại mật khẩu
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            aCloud MSS Banking
          </Typography.Text>
        </div>

        <Card
          styles={{ body: { padding: 28 } }}
          style={{ boxShadow: "0 4px 24px rgba(15,23,42,0.08)" }}
        >
          {done ? (
            <Result
              status="success"
              title="Đổi mật khẩu thành công"
              subTitle="Đang chuyển bạn về trang chủ ngân hàng..."
            />
          ) : (
            <>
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
              <Form<ResetFormValues>
                form={form}
                layout="vertical"
                requiredMark={false}
                disabled={loading}
                onFinish={handleSubmit}
              >
                <Form.Item
                  label="Mật khẩu mới"
                  name="password"
                  rules={[
                    { required: true, message: "Vui lòng nhập mật khẩu mới" },
                    { min: 6, message: "Mật khẩu tối thiểu 6 ký tự" },
                  ]}
                >
                  <Input.Password
                    prefix={<KeyRound className="mr-1 h-4 w-4 text-slate-400" />}
                    placeholder="Tối thiểu 6 ký tự"
                    size="large"
                  />
                </Form.Item>

                <Form.Item
                  label="Xác nhận mật khẩu mới"
                  name="confirm"
                  dependencies={["password"]}
                  rules={[
                    { required: true, message: "Vui lòng nhập lại mật khẩu" },
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        if (!value || getFieldValue("password") === value) {
                          return Promise.resolve();
                        }
                        return Promise.reject(new Error("Hai mật khẩu chưa khớp nhau"));
                      },
                    }),
                  ]}
                >
                  <Input.Password
                    prefix={<KeyRound className="mr-1 h-4 w-4 text-slate-400" />}
                    placeholder="Nhập lại mật khẩu mới"
                    size="large"
                  />
                </Form.Item>

                <Button type="primary" htmlType="submit" block size="large" loading={loading}>
                  Lưu mật khẩu mới
                </Button>
                <Button
                  type="default"
                  block
                  disabled={loading}
                  onClick={() => router.push("/")}
                  style={{ marginTop: 10 }}
                >
                  Quay lại đăng nhập
                </Button>
              </Form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
