import {
  corsOrigins,
  DEFAULT_CORS_ORIGIN,
  httpOptionErrors,
  trustProxy,
} from './http-options';

describe('corsOrigins', () => {
  it('bỏ trống → origin Vite dev', () => {
    expect(corsOrigins(undefined)).toEqual([DEFAULT_CORS_ORIGIN]);
    expect(corsOrigins(' , ')).toEqual([DEFAULT_CORS_ORIGIN]);
  });

  it('nhiều origin, bỏ khoảng trắng và dấu / cuối', () => {
    expect(
      corsOrigins('https://erp.example.vn/, http://localhost:5173 '),
    ).toEqual(['https://erp.example.vn', 'http://localhost:5173']);
  });
});

describe('trustProxy', () => {
  it.each([
    [undefined, undefined],
    ['', undefined],
    ['true', true],
    ['false', false],
    ['1', 1],
    ['loopback, 10.0.0.0/8', 'loopback, 10.0.0.0/8'],
  ])('%j → %j', (raw, expected) => {
    expect(trustProxy(raw)).toEqual(expected);
  });
});

describe('httpOptionErrors', () => {
  it('origin sai định dạng (có path, thiếu scheme) → lỗi', () => {
    expect(
      httpOptionErrors({ CORS_ORIGIN: 'erp.example.vn,https://a.vn/app' }),
    ).toHaveLength(2);
    expect(httpOptionErrors({ CORS_ORIGIN: 'https://erp.example.vn' })).toEqual(
      [],
    );
  });
});
