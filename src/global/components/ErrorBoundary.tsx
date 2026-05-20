import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** 커스텀 폴백 UI. 없으면 기본 에러 화면 사용 */
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * 자식 컴포넌트에서 throw된 에러를 잡아 앱 전체 크래시를 방지한다.
 * R3F Canvas, SceneManager 등 3D 컴포넌트에서 발생하는 에러에 대응.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary] Caught error:", error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    const { children, fallback } = this.props;

    if (error) {
      if (fallback) return fallback(error, this.handleReset);

      return (
        <div style={{
          position: "fixed",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "20px",
          background: "radial-gradient(ellipse 60% 80% at 50% 45%, #0a1628 0%, #020611 65%, #000004 100%)",
          fontFamily: "'Space Grotesk', system-ui, sans-serif",
          color: "#fff",
          padding: "24px",
          textAlign: "center",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#f87171", boxShadow: "0 0 8px #f87171", display: "block" }} />
            <h2 style={{ fontFamily: "'Outfit', system-ui, sans-serif", fontSize: "1.8em", fontWeight: 900, letterSpacing: "0.24em", margin: 0 }}>
              PLANET
            </h2>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#f87171", boxShadow: "0 0 8px #f87171", display: "block" }} />
          </div>

          <p style={{ fontSize: "0.72em", letterSpacing: "0.28em", textTransform: "uppercase", color: "rgba(255,255,255,0.45)", margin: 0 }}>
            Something went wrong
          </p>

          <p style={{
            fontSize: "0.76em",
            color: "rgba(248,113,113,0.85)",
            background: "rgba(248,113,113,0.08)",
            border: "1px solid rgba(248,113,113,0.20)",
            borderRadius: "10px",
            padding: "12px 18px",
            maxWidth: "420px",
            lineHeight: 1.6,
            margin: 0,
          }}>
            {error.message || "알 수 없는 오류가 발생했습니다."}
          </p>

          <div style={{ display: "flex", gap: "10px" }}>
            <button
              onClick={this.handleReset}
              style={{
                padding: "10px 22px",
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: "10px",
                color: "rgba(255,255,255,0.70)",
                fontFamily: "'Space Grotesk', system-ui, sans-serif",
                fontSize: "0.76em",
                fontWeight: 600,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              다시 시도
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: "10px 22px",
                background: "transparent",
                border: "1px solid rgba(248,113,113,0.35)",
                borderRadius: "10px",
                color: "#f87171",
                fontFamily: "'Space Grotesk', system-ui, sans-serif",
                fontSize: "0.76em",
                fontWeight: 600,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              새로고침
            </button>
          </div>
        </div>
      );
    }

    return children;
  }
}
