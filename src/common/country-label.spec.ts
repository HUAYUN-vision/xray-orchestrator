import { countryName, placeCountryLabel, serverCountryLabel } from './country-label';

describe('country labels', () => {
  it('looks up the region name by code, in the user language', () => {
    expect(countryName('nl', 'ru')).toBe('Нидерланды');
    expect(countryName('DE', 'en')).toBe('Germany');
    expect(countryName('XX', 'ru')).toBeNull();
    expect(countryName('eu-1', 'en')).toBeNull();
  });

  it('puts the name next to the flag in a subscription', () => {
    expect(serverCountryLabel('nl', 'ru')).toBe('🇳🇱 Нидерланды');
    expect(serverCountryLabel('DE', 'en')).toBe('🇩🇪 Germany');
    expect(serverCountryLabel('xx', 'ru')).toBe('🇽🇽 XX');
    expect(serverCountryLabel('eu-1', 'en')).toBe('EU-1');
  });

  it('uses the same dictionary for stored country codes', () => {
    expect(placeCountryLabel('NL', 'en')).toBe('🇳🇱 Netherlands');
    expect(placeCountryLabel('DE', 'ru')).toBe('🇩🇪 Германия');
    expect(placeCountryLabel(null, 'ru')).toBe('—');
    expect(placeCountryLabel('eu-1', 'ru')).toBe('—');
  });
});
