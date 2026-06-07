import type { ButtonHTMLAttributes, ReactNode } from "react";
import "@/features/ui/styles/ui-button.css";

export type HtmlButtonVariant = "primary" | "ghost" | "danger" | "text" | "overlay";
export type HtmlButtonSize = "sm" | "md";

interface HtmlButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: HtmlButtonVariant;
  size?: HtmlButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export default function HtmlButton({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  children,
  ...rest
}: HtmlButtonProps) {
  const classes = [
    "ui-btn",
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    fullWidth ? "ui-btn--full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button className={classes} {...rest}>
      {children}
    </button>
  );
}
