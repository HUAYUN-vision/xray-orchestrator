import { CountryService } from './country.service';

describe('CountryService', () => {
  const countries = new CountryService();

  beforeAll(() => countries.onModuleInit());

  it('reads a country code and misses a private address', () => {
    expect(countries.code('8.8.8.8')).toBe('US');
    expect(countries.code('10.0.0.1')).toBeNull();
    expect(countries.code('not-an-ip')).toBeNull();
  });
});
