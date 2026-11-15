// Countries supported by seodata.dev (from https://seodata.dev/llms.txt).
const CODES = [
  "US", "GB", "DE", "FR", "ES", "IT", "BR", "IN", "JP", "AU", "CA", "NL", "SE", "NO",
  "DK", "FI", "PL", "CZ", "KR", "MX", "AR", "CO", "ZA", "TR", "EG", "NG", "KE", "TH",
  "VN", "ID", "PH", "MY", "SG", "HK", "TW", "AT", "CH", "BE", "PT", "IE", "NZ", "IL",
  "SA", "AE", "UA", "HR", "GR", "HU", "LT", "LV", "CL", "PE", "BO",
];

let names: Intl.DisplayNames | null = null;
try {
  names = new Intl.DisplayNames(["en"], { type: "region" });
} catch {
  names = null;
}

export function countryName(code: string): string {
  return names?.of(code.toUpperCase()) ?? code.toUpperCase();
}

export const COUNTRIES = CODES.map((code) => ({ code: code.toLowerCase(), name: countryName(code) })).sort(
  (a, b) => (a.code === "us" ? -1 : b.code === "us" ? 1 : a.name.localeCompare(b.name)),
);
