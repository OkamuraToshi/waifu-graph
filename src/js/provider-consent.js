const MAX_AGREEMENTS = 64;
const MAX_AGREEMENT_LENGTH = 160;

export function providerAgreementKey(provider) {
  if (!provider?.id) return '';
  const revision = String(provider.termsRevision || '1').trim().slice(0, 64) || '1';
  return `${provider.id}@${revision}`;
}

export function normalizeProviderAgreements(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim().slice(0, MAX_AGREEMENT_LENGTH))
    .filter(Boolean))]
    .slice(0, MAX_AGREEMENTS);
}

export function hasProviderAgreement(provider, agreements) {
  const key = providerAgreementKey(provider);
  return Boolean(key) && normalizeProviderAgreements(agreements).includes(key);
}

export function recordProviderAgreement(provider, agreements) {
  const key = providerAgreementKey(provider);
  return key ? normalizeProviderAgreements([...normalizeProviderAgreements(agreements), key]) : normalizeProviderAgreements(agreements);
}
