const icons:Record<string,string>={
  cart:'<path d="M2 4h3l3 12h11l3-9H6M10 8l1 6m5-6-1 6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 2-.6 2.2-2.2.9-2-.9-2 3.4 1.7 1.6-.2 2.4L3 13l1.9 3.4 2.3-.5 2 1.2.4 2.6h4.1l.5-2.5 2-1.2 2.2.5 2-3.5-1.8-1.7-.1-2.3 1.6-1.6-2-3.5-2 .9-2.2-.9L13.5 2z" transform="translate(0 1)"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  right:'<path d="m9 18 6-6-6-6"/>', left:'<path d="m15 18-6-6 6-6"/>',
  up:'<path d="m6 15 6-6 6 6"/>', down:'<path d="m6 9 6 6 6-6"/>',
  join:'<path d="M14 5h6v14h-6M4 12h11m-4-4 4 4-4 4"/>',
  play:'<path d="m8 5 12 7-12 7z"/>', keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01m4 0h.01m4 0h.01m4 0h.01M6 13h.01m4 0h.01m4 0h.01m4 0h.01M8 16h8"/>',
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag:'<path d="M4 22V3m0 1c6-6 10 5 16-1v11c-6 6-10-5-16 1"/>',
  chain:'<path d="M10 13a4 4 0 0 0 6 .4l4-4a4 4 0 0 0-5.6-5.6l-2.2 2.2m1.8 5a4 4 0 0 0-6-.4l-4 4a4 4 0 0 0 5.6 5.6l2.2-2.2"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>', copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  check:'<path d="m4 12 5 5L20 6"/>', redo:'<path d="M20 7v5h-5m5 0a8 8 0 1 0-2 5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>', danger:'<path d="m12 3 10 18H2zM12 9v5m0 3h.01"/>',
  touch:'<path d="M8 13V5a2 2 0 1 1 4 0v6l2-1 3 1 3 2v3l-2 5H9l-5-6a2 2 0 0 1 3-2l1 1"/>',
  gamepad:'<path d="M6 8h12c2 0 3 2 3 4l1 4c0 2-2 3-3 2l-4-3H9l-4 3c-1 1-3 0-3-2l1-4c0-2 1-4 3-4Z M7 10v4m-2-2h4m7-1h.01m2 2h.01"/>',
  wind:'<path d="M2 8h12a2 2 0 1 0-2-2M2 12h18a2 2 0 1 1-2 2M2 16h9a2 2 0 1 1-2 2"/>',
  volume:'<path d="M3 9h4l5-4v14l-5-4H3zm13 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  trophy:'<path d="M7 3h10v7a5 5 0 1 1-10 0zM7 6H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 2v5m-4 1h8"/>',
  brake:'<circle cx="12" cy="12" r="9"/><path d="M9 8v8m6-8v8"/>',
  mouse:'<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 6v4"/>',
}
export function icon(name:string,size=20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]??''}</svg>`
}
