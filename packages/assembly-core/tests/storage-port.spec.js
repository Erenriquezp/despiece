import { expect, test } from 'vitest';
import { createMemoryStorage } from '@taller-moto/assembly-core';

test('memory storage keeps exact strings and isolates instances', () => {
  const storage = createMemoryStorage([['key', '01']]);
  const other = createMemoryStorage();
  expect(storage.getItem('key')).toBe('01');
  expect(other.getItem('key')).toBeNull();
  storage.setItem('key', '');
  expect(storage.getItem('key')).toBe('');
  expect(other.getItem('key')).toBeNull();
});
