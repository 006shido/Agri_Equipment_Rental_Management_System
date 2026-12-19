export function normalizePhoneInput(value) {
  return value.replace(/\D/g, '').slice(0, 10);
}
