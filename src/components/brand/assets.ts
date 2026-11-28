export type UbikaLogoVariant =
  | 'primary-horizontal'
  | 'reverse-horizontal'
  | 'stacked'
  | 'symbol'
  | 'wordmark'
  | 'monochrome-dark'
  | 'monochrome-white'
  | 'app-icon'
  | 'app-icon-dark';

export const UBIKA_BRAND_ASSETS = {
  svg: {
    primaryHorizontal: '/brand/svg/ubika-logo-primary-horizontal.svg',
    reverseHorizontal: '/brand/svg/ubika-logo-reverse-horizontal.svg',
    stacked: '/brand/svg/ubika-logo-stacked.svg',
    symbol: '/brand/svg/ubika-symbol.svg',
    wordmark: '/brand/svg/ubika-wordmark.svg',
    monochromeDark: '/brand/svg/ubika-logo-monochrome-dark.svg',
    monochromeWhite: '/brand/svg/ubika-logo-monochrome-white.svg',
    appIcon: '/brand/svg/ubika-app-icon.svg',
    appIconDark: '/brand/svg/ubika-app-icon-dark.svg',
    favicon: '/brand/svg/ubika-favicon.svg',
  },
  png: {
    primaryHorizontal: '/brand/png/ubika-logo-primary-horizontal.png',
    reverseHorizontal: '/brand/png/ubika-logo-reverse-horizontal.png',
    stacked: '/brand/png/ubika-logo-stacked.png',
    symbol: '/brand/png/ubika-symbol.png',
    wordmark: '/brand/png/ubika-wordmark.png',
    monochromeDark: '/brand/png/ubika-logo-monochrome-dark.png',
    monochromeWhite: '/brand/png/ubika-logo-monochrome-white.png',
    appIcon: '/brand/png/ubika-app-icon.png',
    appIconDark: '/brand/png/ubika-app-icon-dark.png',
    favicon: '/brand/png/ubika-favicon.png',
  },
} as const;
