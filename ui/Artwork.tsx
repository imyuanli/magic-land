import { Search, ChevronUp, X, Star, AlignLeft, Link, Trash2, Check, Pause, Play } from 'lucide-react'
const paths = {
  search: Search,
  up: ChevronUp,
  close: X,
  star: Star,
  text: AlignLeft,
  link: Link,
  trash: Trash2,
  check: Check,
  pause: Pause,
  play: Play,
}
export function Icon({
  name,
  size = 16,
  solid = false,
}: {
  name: keyof typeof paths
  size?: number
  solid?: boolean
}) {
  const Shape = paths[name]
  return <Shape aria-hidden size={size} fill={solid ? 'currentColor' : 'none'} strokeWidth={1.85} />
}

export function Mark() {
  return (
    <svg aria-hidden="true" width="25" height="25" viewBox="0 0 28 28" fill="none">
      <rect x="2.5" y="4.5" width="16" height="19" rx="4.5" transform="rotate(-13 10 14)" fill="#318a85" />
      <rect x="9" y="4" width="16" height="20" rx="4.5" transform="rotate(9 17 14)" fill="#81f4d0" />
      <path
        d="m14 10 7 1m-7.6 3 6 1m-6.6 3 3.5.5"
        stroke="#14574f"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Papers() {
  return (
    <svg className="papers" aria-hidden="true" viewBox="0 0 200 132" fill="none">
      <defs>
        <linearGradient id="mint" x2=".35" y2="1">
          <stop stopColor="#c7ffec" />
          <stop offset=".5" stopColor="#60e9be" />
          <stop offset="1" stopColor="#187e74" />
        </linearGradient>
        <linearGradient id="blue" x2=".3" y2="1">
          <stop stopColor="#9fbcff" />
          <stop offset=".55" stopColor="#578de5" />
          <stop offset="1" stopColor="#283d7e" />
        </linearGradient>
        <linearGradient id="paper" x1=".15" x2=".85" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".56" stopColor="#edfffb" />
          <stop offset="1" stopColor="#add6d7" />
        </linearGradient>
        <linearGradient id="metal" x2=".1" y2="1">
          <stop stopColor="#272e39" />
          <stop offset=".5" stopColor="#596c72" />
          <stop offset="1" stopColor="#27393f" />
        </linearGradient>
        <filter id="lift" x="-60%" y="-45%" width="220%" height="220%">
          <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#081e24" floodOpacity=".44" />
        </filter>
      </defs>
      <g transform="rotate(-19 75 79)">
        <rect x="46" y="28" width="63" height="80" rx="13" fill="url(#blue)" stroke="#a8c7ff" />
        <circle cx="61" cy="45" r="5" fill="#eaf4ff" />
        <path
          d="m46 83 19-23q3-4 7 0l10 12 15-15 12 14v24q0 13-13 13H59q-13 0-13-13Z"
          fill="#203678"
          opacity=".55"
        />
      </g>
      <g transform="rotate(20 128 79)" filter="url(#lift)">
        <rect x="95" y="28" width="63" height="80" rx="13" fill="url(#mint)" stroke="#c6ffe9" />
        <path d="M113 45h28m-28 9h20m-20 9h26" stroke="#138779" strokeWidth="3.3" strokeLinecap="round" />
      </g>
      <g filter="url(#lift)" transform="rotate(-4 100 67)">
        <rect
          x="65"
          y="23"
          width="70"
          height="90"
          rx="14"
          fill="url(#paper)"
          stroke="white"
          strokeWidth="1.3"
        />
        <path
          d="M80 49h40M80 60h28M80 71h39M80 82h21"
          stroke="#76999c"
          opacity=".75"
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <path
          d="M85 21q0-4 5-4h4a6 6 0 0 1 12 0h4q5 0 5 4v7q0 4-4 4H89q-4 0-4-4Z"
          fill="url(#metal)"
          stroke="#e7fffe"
          strokeWidth="1"
        />
        <circle cx="100" cy="17" r="2.3" fill="#98b8b9" />
      </g>
      <path d="M41 12q1 10 9 11-8 1-9 10-1-9-9-10 8-1 9-11Z" fill="#b8e2ff" />
      <path d="M164 82q1 12 11 13-10 1-11 13-1-12-11-13 10-1 11-13Z" fill="#b5ffe1" />
      <circle cx="153" cy="20" r="2.8" fill="#77e5c0" />
    </svg>
  )
}
