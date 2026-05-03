import { describe, it, expect, beforeEach } from 'vitest';
import { parseCookies, getCookie, setCookie, deleteCookie, type CookieOptions } from '../../src/lib/cookie';

describe('parseCookies', () => {
  it('should parse single cookie', () => {
    const result = parseCookies('name=value');
    expect(result).toEqual({ name: 'value' });
  });

  it('should parse multiple cookies', () => {
    const result = parseCookies('a=1; b=2; c=3');
    expect(result).toEqual({ a: '1', b: '2', c: '3' });
  });

  it('should handle cookies with = in value', () => {
    const result = parseCookies('token=abc=def=ghi');
    expect(result).toEqual({ token: 'abc=def=ghi' });
  });

  it('should trim whitespace', () => {
    const result = parseCookies('  name = value  ');
    expect(result).toEqual({ name: 'value' });
  });

  it('should return empty object for empty string', () => {
    expect(parseCookies('')).toEqual({});
  });

  it('should handle cookie with empty value', () => {
    const result = parseCookies('name=');
    expect(result).toEqual({ name: '' });
  });
});

describe('getCookie', () => {
  beforeEach(() => {
    document.cookie = 'test=value; path=/';
  });

  it('should get existing cookie', () => {
    expect(getCookie('test')).toBe('value');
  });

  it('should return null for non-existent cookie', () => {
    expect(getCookie('nonexistent')).toBeNull();
  });
});

describe('setCookie', () => {
  it('should set a cookie with path', () => {
    setCookie('mycookie', 'myvalue');
    expect(document.cookie).toContain('mycookie=myvalue');
  });

  it('should set cookie with max-age', () => {
    setCookie('session', 'abc', { maxAge: 3600 });
    expect(document.cookie).toContain('session=abc');
  });

  it('should set cookie with all options', () => {
    const opts: CookieOptions = {
      path: '/api',
      maxAge: 86400,
      secure: true,
      sameSite: 'Strict',
    };
    setCookie('key', 'val', opts);
    expect(document.cookie).toContain('key=val');
  });
});

describe('deleteCookie', () => {
  it('should delete a cookie by setting max-age to 0', () => {
    document.cookie = 'todelete=value; path=/';
    deleteCookie('todelete');
    expect(getCookie('todelete')).toBeNull();
  });
});
