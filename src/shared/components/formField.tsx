import type { InputHTMLAttributes } from "react";

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
}

export default function FormField({ label, error, id, ...inputProps }: FormFieldProps) {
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
