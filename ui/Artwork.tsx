const paths = {
  search: <><circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/></>,
  up: <path d="m6 15 6-6 6 6"/>,
  close: <path d="M6 6l12 12M6 18 18 6"/>,
  star: <path d="m12 2.8 2.77 5.66 6.25.91-4.52 4.39 1.07 6.23L12 17.06 6.43 20l1.07-6.24L3 9.37l6.23-.91Z"/>,
  text: <path d="M4 5h16M4 10h12M4 15h16M4 20h9"/>,
  link: <path d="m10 14 4-4m-6.5 1.5-2 2a4.25 4.25 0 1 0 6 6l3-3a4.3 4.3 0 0 0 .5-5.4M16.5 12.5l2-2a4.25 4.25 0 0 0-6-6l-3 3a4.3 4.3 0 0 0-.5 5.4"/>,
  trash: <path d="M3.5 6h17M9 6V3h6v3m-9.5 0 .9 13a1.8 1.8 0 0 0 1.8 1.7h7.6a1.8 1.8 0 0 0 1.8-1.7l.9-13M10 10v6.5m4-6.5v6.5"/>,
  check: <path d="m4.5 12 5 5 10-10"/>,
  pause: <path d="M8 6v12m8-12v12" strokeWidth="4"/>,
  play: <path d="M7 4.5v15L19 12Z" fill="currentColor"/>,
}
export function Icon({ name, size = 16, solid = false }: {
  name: keyof typeof paths; size?: number; solid?: boolean
}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={solid ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

export function Mark() {
  return <svg aria-hidden="true" width="25" height="25" viewBox="0 0 28 28" fill="none">
    <rect x="2.5" y="4.5" width="16" height="19" rx="4.5" transform="rotate(-13 10 14)" fill="#318a85"/>
    <rect x="9" y="4" width="16" height="20" rx="4.5" transform="rotate(9 17 14)" fill="#81f4d0"/>
    <path d="m14 10 7 1m-7.6 3 6 1m-6.6 3 3.5.5" stroke="#14574f" strokeWidth="1.65" strokeLinecap="round"/>
  </svg>
}

export function Papers() {
  return <svg className="papers" aria-hidden="true" viewBox="0 0 200 132" fill="none">
    <defs>
      <linearGradient id="mint" x2=".35" y2="1">
        <stop stopColor="#c7ffec"/><stop offset=".5" stopColor="#60e9be"/><stop offset="1" stopColor="#187e74"/>
      </linearGradient>
      <linearGradient id="blue" x2=".3" y2="1">
        <stop stopColor="#9fbcff"/><stop offset=".55" stopColor="#578de5"/><stop offset="1" stopColor="#283d7e"/>
      </linearGradient>
      <linearGradient id="paper" x1=".15" x2=".85" y2="1">
        <stop stopColor="#fff"/><stop offset=".56" stopColor="#edfffb"/><stop offset="1" stopColor="#add6d7"/>
      </linearGradient>
      <linearGradient id="metal" x2=".1" y2="1">
        <stop stopColor="#272e39"/><stop offset=".5" stopColor="#596c72"/><stop offset="1" stopColor="#27393f"/>
      </linearGradient>
      <filter id="lift" x="-60%" y="-45%" width="220%" height="220%">
        <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#081e24" floodOpacity=".44"/>
      </filter>
    </defs>
    <g transform="rotate(-19 75 79)">
      <rect x="46" y="28" width="63" height="80" rx="13" fill="url(#blue)" stroke="#a8c7ff"/>
      <circle cx="61" cy="45" r="5" fill="#eaf4ff"/>
      <path d="m46 83 19-23q3-4 7 0l10 12 15-15 12 14v24q0 13-13 13H59q-13 0-13-13Z" fill="#203678" opacity=".55"/>
    </g>
    <g transform="rotate(20 128 79)" filter="url(#lift)">
      <rect x="95" y="28" width="63" height="80" rx="13" fill="url(#mint)" stroke="#c6ffe9"/>
      <path d="M113 45h28m-28 9h20m-20 9h26" stroke="#138779" strokeWidth="3.3" strokeLinecap="round"/>
    </g>
    <g filter="url(#lift)" transform="rotate(-4 100 67)">
      <rect x="65" y="23" width="70" height="90" rx="14" fill="url(#paper)" stroke="white" strokeWidth="1.3"/>
      <path d="M80 49h40M80 60h28M80 71h39M80 82h21" stroke="#76999c" opacity=".75" strokeWidth="4.4" strokeLinecap="round"/>
      <path d="M85 21q0-4 5-4h4a6 6 0 0 1 12 0h4q5 0 5 4v7q0 4-4 4H89q-4 0-4-4Z" fill="url(#metal)" stroke="#e7fffe" strokeWidth="1"/>
      <circle cx="100" cy="17" r="2.3" fill="#98b8b9"/>
    </g>
    <path d="M41 12q1 10 9 11-8 1-9 10-1-9-9-10 8-1 9-11Z" fill="#b8e2ff"/>
    <path d="M164 82q1 12 11 13-10 1-11 13-1-12-11-13 10-1 11-13Z" fill="#b5ffe1"/>
    <circle cx="153" cy="20" r="2.8" fill="#77e5c0"/>
  </svg>
}
