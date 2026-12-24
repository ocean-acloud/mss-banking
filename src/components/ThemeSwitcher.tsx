"use client";

import { useState } from "react";
import { Button, Dropdown, Tooltip } from "antd";
import type { MenuProps } from "antd";
import { Monitor, Moon, Sun } from "lucide-react";
import { useThemeMode, type ThemeMode } from "./AntdProvider";

export default function ThemeSwitcher() {
  const { mode, setMode } = useThemeMode();
  const [open, setOpen] = useState(false);

  const items: MenuProps["items"] = [
    { key: "light", icon: <Sun className="h-4 w-4" />, label: "Sáng" },
    { key: "dark", icon: <Moon className="h-4 w-4" />, label: "Tối" },
    { key: "system", icon: <Monitor className="h-4 w-4" />, label: "Theo hệ thống" },
  ];

  const icon =
    mode === "dark" ? (
      <Moon className="h-3.5 w-3.5" />
    ) : mode === "light" ? (
      <Sun className="h-3.5 w-3.5" />
    ) : (
      <Monitor className="h-3.5 w-3.5" />
    );

  const label =
    mode === "dark" ? "Chế độ tối" : mode === "light" ? "Chế độ sáng" : "Theo hệ thống";

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        selectedKeys: [mode],
        onClick: ({ key }) => {
          setMode(key as ThemeMode);
          setOpen(false);
        },
      }}
      trigger={["click"]}
      placement="bottomRight"
    >
      <Tooltip title={open ? "" : `Giao diện: ${label}`} placement="left">
        <Button size="small" icon={icon} aria-label="Đổi giao diện sáng tối" />
      </Tooltip>
    </Dropdown>
  );
}
