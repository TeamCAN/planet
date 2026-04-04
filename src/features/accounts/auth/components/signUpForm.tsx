import { useState, type FormEvent } from "react";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import FormField from "@/global/components/formField";
import HtmlButton from "@/features/ui/components/HtmlButton";

interface SignUpFormProps {
  onSwitchToLogin?: () => void;
  hideSwitch?: boolean;
}

export default function SignUpForm({ onSwitchToLogin, hideSwitch }: SignUpFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const { signUp, loading, error, reset } = useAuth();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (password !== confirmPassword) {
      setLocalError("비밀번호가 일치하지 않습니다.");
      return;
    }

    signUp(email, password);
  };

  const handleSwitchToLogin = () => {
    reset();
    setLocalError(null);
    onSwitchToLogin?.();
  };

  const displayError = localError ?? error;

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-form__title">Sign Up</h2>

      <FormField
        label="Email"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="example@email.com"
        required
      />

      <FormField
        label="Password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="6자 이상의 비밀번호"
        required
        minLength={6}
      />

      <FormField
        label="Confirm Password"
        type="password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        placeholder="비밀번호 확인"
        required
        minLength={6}
      />

      {displayError && <p className="auth-form__error">{displayError}</p>}

      <HtmlButton variant="primary" size="md" fullWidth type="submit" disabled={loading} style={{ marginTop: "12px" }}>
        {loading ? "Loading..." : "회원가입"}
      </HtmlButton>

      {!hideSwitch && (
        <p className="auth-form__switch">
          <HtmlButton variant="text" size="sm" type="button" onClick={handleSwitchToLogin}>
            Login
          </HtmlButton>
        </p>
      )}
    </form>
  );
}
