/** Parse a backup root while removing prototype-sensitive keys from every nested object. */
export function parseBackupRootSafely(jsonText: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(jsonText, (key, value: unknown) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
    return value;
  });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ساختار ریشه فایل پشتیبان نامعتبر است.');
  }
  return parsed as Record<string, unknown>;
}
