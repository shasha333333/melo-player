const paths = {
  config: 'M3 4h18v16H3z M3 9h18 M10 9v11 M6 6.5h.5 M9 6.5h.5',
  layers: 'M2 7 12 2l10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  shuffle: 'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3 M3 18h2c2 0 3.5-1.5 5-3.5 M14 9c1.5-2 3-3 5-3h2m-3-3 3 3-3 3',
  settings: 'M2 6h4m4 0h12M2 12h12m4 0h4M2 18h6m4 0h10 M6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M8 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  reset: 'M3 4v5h5 M3.5 9a9 9 0 1 1 0 6',
  fullscreen: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  exit: 'M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6',
  hide: 'M2 2l20 20M9 5.5A11 11 0 0 1 12 5c6 0 10 7 10 7s-1 2-3.5 4.2M6 7C3.5 9 2 12 2 12s4 7 10 7c1.7 0 3.1-.4 4.4-1M10 10a3 3 0 0 0 4 4',
  close: 'M5 5l14 14M5 19 19 5',
  down: 'm6 9 6 6 6-6',
}

export function SettingsIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
