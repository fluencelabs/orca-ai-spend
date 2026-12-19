/** Theme colours of the marks. The share image has no stylesheet and passes plain values instead. */
export interface LogoColors {
  /** Follows the text around the mark. */
  text: string;
  fg: string;
  recessed: string;
  line: string;
  markBg: string;
  markFg: string;
  gpt: string;
  gemini: string;
  grok: string;
}

const THEME: LogoColors = {
  text: "currentColor",
  fg: "var(--c-fg)",
  recessed: "var(--c-bg2)",
  line: "var(--c-line-strong)",
  markBg: "var(--c-mark-bg)",
  markFg: "var(--c-mark-fg)",
  gpt: "var(--fl-gpt)",
  gemini: "var(--fl-gemini)",
  grok: "var(--fl-grok)",
};

export function FluenceMark({ size = 15, colors = THEME }: { size?: number; colors?: LogoColors }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1200 1200"
      fill="none"
      style={{ flex: "none" }}
      aria-hidden="true"
    >
      <path
        fill={colors.markBg}
        d="M600 1200c331.371 0 600-268.629 600-600S931.371 0 600 0 0 268.629 0 600s268.629 600 600 600Z"
      />
      <path
        fill={colors.markFg}
        d="M632.723 313.833c143.648 16.247 255.273 138.169 255.273 286.162 0 147.993-111.625 269.913-255.273 286.16V1032h-65.454V886.154c-143.646-16.249-255.268-138.168-255.268-286.159 0-147.991 111.622-269.911 255.268-286.161V167.997h65.454v145.836Zm-65.454 66.006c-107.39 15.829-189.814 108.367-189.814 220.156s82.424 204.327 189.814 220.155V379.839Zm65.454 440.311c107.392-15.826 189.819-108.364 189.819-220.155s-82.427-204.331-189.819-220.157V820.15Z"
      />
    </svg>
  );
}

export const TOOL_LABELS: Record<string, string> = {
  fluence: "Fluence",
  claude: "Claude Code",
  codex: "Codex",
  openai: "OpenAI",
  antigravity: "Antigravity",
  gemini: "Gemini CLI",
  grok: "Grok",
  xai: "xAI",
  opencode: "OpenCode",
  cline: "Cline",
  "roo-code": "Roo Code",
  copilot: "Copilot",
  pi: "Pi",
  justprosh: "JustProsh",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek API",
};

export function ToolLogoSvg({ id, size = 15, colors = THEME }: { id: string; size?: number; colors?: LogoColors }) {
  const key = id.toLowerCase();
  if (key === "fluence") {
    return <FluenceMark size={size} colors={colors} />;
  }
  if (key === "claude") {
    return (
      <svg width={size} height={size} viewBox="0 0 149 149" fill="#D97757" aria-hidden="true">
        <path d="M29.05 98.54L58.19 82.19L58.68 80.77L58.19 79.98H56.77L51.9 79.68L35.25 79.23L20.81 78.63L6.82 77.88L3.3 77.13L0 72.78L0.340004 70.61L3.3 68.62L7.54 68.99L16.91 69.63L30.97 70.6L41.17 71.2L56.28 72.77H58.68L59.02 71.8L58.2 71.2L57.56 70.6L43.01 60.74L27.26 50.32L19.01 44.32L14.55 41.28L12.3 38.43L11.33 32.21L15.38 27.75L20.82 28.12L22.21 28.49L27.72 32.73L39.49 41.84L54.86 53.16L57.11 55.03L58.01 54.39L58.12 53.94L57.11 52.25L48.75 37.14L39.83 21.77L35.86 15.4L34.81 11.58C34.44 10.01 34.17 8.69 34.17 7.08L38.78 0.820007L41.33 0L47.48 0.820007L50.07 3.07001L53.89 11.81L60.08 25.57L69.68 44.28L72.49 49.83L73.99 54.97L74.55 56.54H75.52V55.64L76.31 45.1L77.77 32.16L79.19 15.51L79.68 10.82L82 5.2L86.61 2.16L90.21 3.88L93.17 8.12L92.76 10.86L91 22.3L87.55 40.22L85.3 52.22H86.61L88.11 50.72L94.18 42.66L104.38 29.91L108.88 24.85L114.13 19.26L117.5 16.6H123.87L128.56 23.57L126.46 30.77L119.9 39.09L114.46 46.14L106.66 56.64L101.79 65.04L102.24 65.71L103.4 65.6L121.02 61.85L130.54 60.13L141.9 58.18L147.04 60.58L147.6 63.02L145.58 68.01L133.43 71.01L119.18 73.86L97.96 78.88L97.7 79.07L98 79.44L107.56 80.34L111.65 80.56H121.66L140.3 81.95L145.17 85.17L148.09 89.11L147.6 92.11L140.1 95.93L129.98 93.53L106.36 87.91L98.26 85.89H97.14V86.56L103.89 93.16L116.26 104.33L131.75 118.73L132.54 122.29L130.55 125.1L128.45 124.8L114.84 114.56L109.59 109.95L97.7 99.94H96.91V100.99L99.65 105L114.12 126.75L114.87 133.42L113.82 135.59L110.07 136.9L105.95 136.15L97.48 124.26L88.74 110.87L81.69 98.87L80.83 99.36L76.67 144.17L74.72 146.46L70.22 148.18L66.47 145.33L64.48 140.72L66.47 131.61L68.87 119.72L70.82 110.27L72.58 98.53L73.63 94.63L73.56 94.37L72.7 94.48L63.85 106.63L50.39 124.82L39.74 136.22L37.19 137.23L32.77 134.94L33.18 130.85L35.65 127.21L50.39 108.46L59.28 96.84L65.02 90.13L64.98 89.16H64.64L25.49 114.58L18.52 115.48L15.52 112.67L15.89 108.06L17.31 106.56L29.08 98.46L29.04 98.5L29.05 98.54Z" />
      </svg>
    );
  }
  if (key === "codex" || key === "openai") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={colors.gpt}
        fillRule="evenodd"
        aria-hidden="true"
      >
        <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.8956zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
      </svg>
    );
  }
  if (key === "grok" || key === "xai") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={colors.grok} aria-hidden="true">
        <path d="M6.469 8.776L16.512 23h-4.464L2.005 8.776H6.47zm-.004 7.9l2.233 3.164L6.467 23H2l4.465-6.324zM22 2.582V23h-3.659V7.764L22 2.582zM22 1l-9.952 14.095-2.233-3.163L17.533 1H22z" />
      </svg>
    );
  }
  if (key === "gemini") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={colors.gemini} aria-hidden="true">
        <path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" />
      </svg>
    );
  }
  if (key === "antigravity") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M14.1452 14.6818C14.9937 15.3182 16.2664 14.894 15.0997 13.7273C11.5998 10.3333 12.3421 1 7.99366 1C3.64518 1 4.3876 10.3333 0.887603 13.7273C-0.385123 15 0.993664 15.3182 1.84215 14.6818C5.13002 12.4545 4.9179 8.5303 7.99366 8.5303C11.0694 8.5303 10.8573 12.4545 14.1452 14.6818Z"
          fill={colors.gemini}
        />
      </svg>
    );
  }
  if (key === "opencode") {
    return (
      <svg width={size} height={size} viewBox="-72 -42 384 384" fill={colors.text} aria-hidden="true">
        <path d="M180 240H60V120H180V240Z" fillOpacity="0.45" />
        <path d="M180 60H60V240H180V60ZM240 300H0V0H240V300Z" />
      </svg>
    );
  }
  if (key === "pi") {
    return (
      <svg width={size} height={size} viewBox="-70 -70 700 700" fill={colors.text} aria-hidden="true">
        <path d="M420 280H280V140H0V0H420V280ZM560 560H420V280H560V560ZM140 560H0V140H140V280H280V420H140V560Z" />
      </svg>
    );
  }
  if (key === "cline") {
    return (
      <svg width={size} height={size} viewBox="0 0 256 256" fill="#fafafa" stroke="#1b1b22" strokeWidth="17" strokeLinejoin="round" aria-hidden="true">
        <path d="M102 46a26 26 0 1 1 52 0h38a27 27 0 0 1 27 27v27l29 35-29 35v28a27 27 0 0 1-27 27H64a27 27 0 0 1-27-27v-28L8 135l29-35V73a27 27 0 0 1 27-27Z" />
        <path d="M94 111v48m68-48v48" strokeLinecap="round" strokeWidth="22" />
      </svg>
    );
  }
  if (key === "roo-code") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} aria-hidden="true" viewBox="0 0 64 64" fill="none">
        <rect width="15" height="15" aria-hidden="true" rx="14" fill="#18181b" />
        <path d="M18 46V18h14.5c6.6 0 11.5 4.2 11.5 10.2 0 4.5-2.6 8.1-6.9 9.5L45.5 46h-8.2l-7.4-7.4H25V46h-7Zm7-13.5h7c3.1 0 5-1.7 5-4.3s-1.9-4.2-5-4.2h-7v8.5Z" fill="#f4f4f5" />
        <circle cx="44" cy="20" r="4" fill="#7c3aed" />
      </svg>
    );
  }
  if (key === "copilot") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth="1.9" aria-hidden="true">
        <rect x="3" y="7" width="18" height="11" rx="4.5" />
        <circle cx="9.2" cy="12.5" r="1.4" fill={colors.text} stroke="none" />
        <circle cx="14.8" cy="12.5" r="1.4" fill={colors.text} stroke="none" />
        <path d="M8 7V5.5A2.5 2.5 0 0 1 10.5 3h3A2.5 2.5 0 0 1 16 5.5V7" />
      </svg>
    );
  }
  if (key === "justprosh") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="5"
          fill={colors.recessed}
          stroke={colors.line}
          strokeWidth="1.6"
        />
        <path
          d="M14.5 7v7a3.2 3.2 0 0 1-5.8 1.8"
          stroke={colors.fg}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (key === "openrouter") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={colors.text}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 12h4.2l4.1-5.5H20" />
        <path d="M16.8 3.5 20 6.5l-3.2 3" />
        <path d="M7.2 12l4.1 5.5H20" />
        <path d="M16.8 14.5 20 17.5l-3.2 3" />
      </svg>
    );
  }
  if (key === "deepseek") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588z"
          fill="#4D6BFE"
        />
      </svg>
    );
  }
  const initial = (id.trim()[0] || "A").toUpperCase();
  return (
    <span className="fl-logo-fallback fl-mono" aria-hidden="true">
      {initial}
    </span>
  );
}

export function LogoBadge({ id, label }: { id: string; label?: string }) {
  const title = label ?? TOOL_LABELS[id.toLowerCase()] ?? id;
  return (
    <span className="fl-logo-badge" title={title} aria-label={title}>
      <ToolLogoSvg id={id} />
    </span>
  );
}

export function LogoRow({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <span className="fl-logo-row">
      {ids.map((id) => (
        <LogoBadge key={id} id={id} />
      ))}
    </span>
  );
}
