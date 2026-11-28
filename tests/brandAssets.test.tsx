import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UBIKA_BRAND_ASSETS, type UbikaLogoVariant } from '@/components/brand/assets';
import { UbikaMark } from '@/components/brand/UbikaMark';

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

describe('UBIKA Official Brand Assets', () => {
  it('ships every SVG and PNG asset referenced by UBIKA_BRAND_ASSETS inside public/brand', () => {
    for (const relPath of [
      ...Object.values(UBIKA_BRAND_ASSETS.svg),
      ...Object.values(UBIKA_BRAND_ASSETS.png),
    ]) {
      const fullPath = path.join(PUBLIC_DIR, relPath.replace(/^\/+/, ''));
      expect(fs.existsSync(fullPath), `Missing brand asset: ${relPath}`).toBe(true);
    }
  });

  it('renders all 9 official logo variants with accessible ubika label', () => {
    const variants: UbikaLogoVariant[] = [
      'primary-horizontal',
      'reverse-horizontal',
      'stacked',
      'symbol',
      'wordmark',
      'monochrome-dark',
      'monochrome-white',
      'app-icon',
      'app-icon-dark',
    ];

    for (const variant of variants) {
      const { unmount } = render(<UbikaMark variant={variant} />);
      expect(screen.getByRole('img', { name: 'ubika' })).toBeInTheDocument();
      unmount();
    }
  });
});
