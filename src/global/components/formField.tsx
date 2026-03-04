/**
 * 재사용 폼 필드 컴포넌트
 * label, input, error 메시지를 하나의 컴포넌트로 통합한다.
 * auth 폼뿐 아니라 설정, 프로필 등 모든 폼에서 재사용 가능하다.
 */

import type { InputHTMLAttributes } from "react";

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  /** 입력 필드 위에 표시할 라벨 텍스트 */
  label: string;
  /** 에러 메시지 (있으면 필드 아래에 빨간색으로 표시) */
  error?: string | null;
}

export default function FormField({ label, error, id, ...inputProps }: FormFieldProps) {
  // id가 없으면 label에서 자동 생성 (예: "Email" → "email")
  const fieldId = id ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <div className="form-field">
      <label className="form-field__label" htmlFor={fieldId}>
        {label}
      </label>
      <input
        className={`form-field__input ${error ? "form-field__input--error" : ""}`}
        id={fieldId}
        {...inputProps}
      />
      {error && <span className="form-field__error">{error}</span>}
    </div>
  );
}
