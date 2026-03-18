import { useState, type FormEvent } from "react";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import FormField from "@/global/components/formField";

interface LoginFormProps {
  onSwitchToSignUp?: () => void;
  hideSwitch?: boolean;
}

export default function LoginForm({ onSwitchToSignUp, hideSwitch }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { login, loading, error, reset } = useAuth();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    login(email, password);
  };

  const handleSwitchToSignUp = () => {
    reset();
    onSwitchToSignUp?.();
  };

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-form__title">Login</h2>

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
        placeholder="password"
        required
      />

      {error && <p className="auth-form__error">{error}</p>}

      <button className="auth-form__submit" type="submit" disabled={loading}>
        {loading ? "Loading..." : "Login"}
      </button>

      {!hideSwitch && (
        <p className="auth-form__switch">
          <span onClick={handleSwitchToSignUp} className="auth-form__link">
            Sign Up
          </span>
        </p>
      )}
    </form>
  );
}
