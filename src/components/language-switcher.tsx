"use client";

import type { Language } from "@/lib/i18n";
import { LANGUAGE_OPTIONS, translateText } from "@/lib/i18n";

export default function LanguageSwitcher({
  language,
  onChange,
}: {
  language: Language;
  onChange: (language: Language) => void;
}) {
  return (
    <label className="language-switcher">
      <span className="sr-only">{translateText("Language", language)}</span>
      <select
        className="language-select"
        aria-label={translateText("Language", language)}
        value={language}
        onChange={(event) => onChange(event.target.value as Language)}
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}
