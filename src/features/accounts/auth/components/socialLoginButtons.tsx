import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import { supportedProviders, providerLabels } from "@/features/accounts/auth/constants";

export default function SocialLoginButtons() {
  const { loginWithProvider, loading } = useAuth();

  return (
    <div className="social-login">
      {supportedProviders.map((providerType) => (
        <button
          key={providerType}
          className="social-login__button"
          onClick={() => loginWithProvider(providerType)}
          disabled={loading}
          type="button"
        >
          {providerLabels[providerType]}
        </button>
      ))}
    </div>
  );
}
