const paths = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h2m4 0h2"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3m2-8a5 5 0 0 1 4 5v3M16 4a3 3 0 0 1 0 6"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10M7.5 5l9 4"/>',
  chart: '<path d="M3 3v18h18M8 16v-4m4 4V6m4 10v-7m4 7v-5"/>',
  wallet: '<path d="M20 7V5a2 2 0 0 0-2-2l-13 3a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H5m16 5h-6v4h6"/><path d="M17 14h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="m9 6 6 6-6 6"/>',
  alert: '<path d="M10.3 4.2 2.8 18a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L13.7 4.2a2 2 0 0 0-3.4 0ZM12 9v4m0 3h.01"/>'
}
export function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>'
}
