import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'fake-key';

const require = createRequire(import.meta.url);
const { photoUrl, withPhotoUrl } = require('../utils/storage');

describe('photoUrl', () => {
  it('returns null for a missing photo', () => {
    expect(photoUrl(null)).toBeNull();
    expect(photoUrl('')).toBeNull();
  });

  it('expands a bare filename to a public URL', () => {
    expect(photoUrl('b9b05a50-d921-4b11-b24d-27b0789594b0.jpeg'))
      .toMatch(/\/storage\/v1\/object\/public\/item-photos\/b9b05a50-d921-4b11-b24d-27b0789594b0\.jpeg$/);
  });

  it('leaves an existing public URL unchanged', () => {
    const url = 'https://example.supabase.co/storage/v1/object/public/item-photos/photo.jpeg';
    expect(photoUrl(url)).toBe(url);
  });
});

describe('withPhotoUrl', () => {
  it('expands both photo_url and photo_url_2 when present and keeps missing ones null', () => {
    const single = withPhotoUrl({ id: '1', photo_url: 'a.jpg', photo_url_2: null });
    expect(single.photo_url).toMatch(/\/item-photos\/a\.jpg$/);
    expect(single.photo_url_2).toBeNull();

    const both = withPhotoUrl({ id: '2', photo_url: 'a.jpg', photo_url_2: 'b.png' });
    expect(both.photo_url).toMatch(/\/item-photos\/a\.jpg$/);
    expect(both.photo_url_2).toMatch(/\/item-photos\/b\.png$/);
  });
});
