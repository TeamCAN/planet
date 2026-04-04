import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import { supportedProviders, providerLabels } from "@/features/accounts/auth/constants";
import HtmlButton from "@/features/ui/components/HtmlButton";

export default function SocialLoginButtons() {
  const { loginWithProvider, loading } = useAuth();

  return (
    <div className="social-login">
      {supportedProviders.map((providerType) => (
        <HtmlButton
          key={providerType}
          variant="ghost"
          size="md"
          fullWidth
          onClick={() => loginWithProvider(providerType)}
          disabled={loading}
          type="button"
        >
          {providerLabels[providerType]}으로 계속하기
        </HtmlButton>
      ))}
    </div>
  );
}
