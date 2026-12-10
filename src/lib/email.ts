/** Validação simples de e-mail, sem regex sujeita a backtracking. */
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (!email || /\s/.test(email)) return false;
  const parts = email.split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const domain = parts[1];
  const dotIndex = domain.lastIndexOf(".");
  return dotIndex > 0 && dotIndex < domain.length - 1;
}
