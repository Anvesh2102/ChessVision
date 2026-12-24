function VerdictIcon({ type, size = 24, title }) {
  const configs = {
    brilliant: {
      bg: '#1baca6',
      border: '#0d6e6a',
      content: (
        <text
          x="12"
          y="16.5"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="13"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          !!
        </text>
      ),
    },
    great: {
      bg: '#5c8bb0',
      border: '#345873',
      content: (
        <text
          x="12"
          y="16.8"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="15"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          !
        </text>
      ),
    },
    best: {
      bg: '#81b64c',
      border: '#4d7327',
      content: (
        <path
          d="M12 5.2l2.12 4.3 4.74.69-3.43 3.34.81 4.72L12 16.02l-4.24 2.23.81-4.72-3.43-3.34 4.74-.69L12 5.2z"
          fill="#ffffff"
        />
      ),
    },
    excellent: {
      bg: '#96bc4b',
      border: '#5a7526',
      content: (
        <path
          d="M7.2 12.6l3.1 3.1 6.6-6.8"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ),
    },
    good: {
      bg: '#4fa3d1',
      border: '#2b6787',
      content: (
        <circle cx="12" cy="12" r="4.2" fill="#ffffff" />
      ),
    },
    inaccuracy: {
      bg: '#f7c631',
      border: '#a17c0c',
      content: (
        <text
          x="12"
          y="16.2"
          textAnchor="middle"
          fill="#3d2c00"
          fontSize="12.5"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          ?!
        </text>
      ),
    },
    mistake: {
      bg: '#e58f2a',
      border: '#8f520d',
      content: (
        <text
          x="12"
          y="16.6"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="14.5"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          ?
        </text>
      ),
    },
    miss: {
      bg: '#db6e6e',
      border: '#8c3434',
      content: (
        <path
          d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ),
    },
    blunder: {
      bg: '#ca3431',
      border: '#7a1917',
      content: (
        <text
          x="12"
          y="16.3"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="12.5"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          ??
        </text>
      ),
    },
  }

  const cfg = configs[type]
  if (!cfg) return null

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="verdict-svg-icon"
      role="img"
      aria-label={title || type}
    >
      <title>{title || type}</title>
      <circle
        cx="12"
        cy="12"
        r="10.5"
        fill={cfg.bg}
        stroke={cfg.border}
        strokeWidth="1.5"
      />
      {cfg.content}
    </svg>
  )
}

export default VerdictIcon