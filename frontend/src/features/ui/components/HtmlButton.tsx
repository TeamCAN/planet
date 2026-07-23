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

// A generic HTML <button> wrapper that applies variant/size/fullWidth styling classes on top of any native button props.
export default function HtmlButton({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  children,
  ...rest
}: HtmlButtonProps) {
  // Build the final class list from variant/size/fullWidth flags plus any extra className passed in.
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
