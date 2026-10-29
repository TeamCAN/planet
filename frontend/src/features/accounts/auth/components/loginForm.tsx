import { useState, type FormEvent } from "react";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import FormField from "@/global/components/formField";
import HtmlButton from "@/features/ui/components/HtmlButton";

interface LoginFormProps {
  onSwitchToSignUp?: () => void;
  hideSwitch?: boolean;
}

// Email/password login form with a link to switch over to the sign-up form.
export default function LoginForm({ onSwitchToSignUp, hideSwitch }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { login, loading, error, reset } = useAuth();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    login(email, password);
  };

  // Reset any auth error state before handing control to the sign-up form.
  const handleSwitchToSignUp = () => {
    reset();
    onSwitchToSignUp?.();
  };

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-form__title">로그인</h2>

      <FormField
        label="이메일"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="example@email.com"
        required
      />

      <FormField
        label="비밀번호"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="비밀번호 입력"
        required
      />

      {error && <p className="auth-form__error">{error}</p>}

      <HtmlButton variant="primary" size="md" fullWidth type="submit" disabled={loading} style={{ marginTop: "12px" }}>
        {loading ? "로그인 중…" : "로그인"}
      </HtmlButton>

      {!hideSwitch && (
        <p className="auth-form__switch">
          <HtmlButton variant="text" size="sm" type="button" onClick={handleSwitchToSignUp}>
            회원가입
          </HtmlButton>
        </p>
      )}
    </form>
  );
}
