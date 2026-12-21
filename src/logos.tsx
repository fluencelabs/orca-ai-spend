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
  anthropic: "Anthropic",
  "anthropic-api": "Anthropic",
  codex: "Codex",
  openai: "OpenAI",
  "openai-native": "OpenAI",
  antigravity: "Antigravity",
  gemini: "Gemini CLI",
  google: "Google",
  gemma: "Google",
  grok: "Grok",
  xai: "xAI",
  opencode: "OpenCode",
  cline: "Cline",
  "roo-code": "Roo Code",
  copilot: "Copilot",
  pi: "Pi",
  justprosh: "JustProsh",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek",
  qwen: "Qwen",
  moonshot: "Moonshot AI",
  kimi: "Moonshot AI",
  zai: "Z.ai",
  zhipu: "Z.ai",
  glm: "Z.ai",
  minimax: "MiniMax",
  mistral: "Mistral",
  meta: "Meta",
  llama: "Meta",
  xiaomi: "Xiaomi",
  mimo: "Xiaomi",
  cohere: "Cohere",
  perplexity: "Perplexity",
  nvidia: "NVIDIA",
  microsoft: "Microsoft",
  amazon: "Amazon",
  bytedance: "ByteDance Seed",
  stepfun: "StepFun",
  baidu: "Baidu",
  together: "Together",
  fireworks: "Fireworks",
  groq: "Groq",
  cerebras: "Cerebras",
};

export function ToolLogoSvg({ id, size = 15, colors = THEME }: { id: string; size?: number; colors?: LogoColors }) {
  const key = id.toLowerCase();
  if (key === "fluence") {
    return <FluenceMark size={size} colors={colors} />;
  }
  if (key === "claude" || key === "anthropic" || key === "anthropic-api") {
    return (
      <svg width={size} height={size} viewBox="0 0 149 149" fill="#D97757" aria-hidden="true">
        <path d="M29.05 98.54L58.19 82.19L58.68 80.77L58.19 79.98H56.77L51.9 79.68L35.25 79.23L20.81 78.63L6.82 77.88L3.3 77.13L0 72.78L0.340004 70.61L3.3 68.62L7.54 68.99L16.91 69.63L30.97 70.6L41.17 71.2L56.28 72.77H58.68L59.02 71.8L58.2 71.2L57.56 70.6L43.01 60.74L27.26 50.32L19.01 44.32L14.55 41.28L12.3 38.43L11.33 32.21L15.38 27.75L20.82 28.12L22.21 28.49L27.72 32.73L39.49 41.84L54.86 53.16L57.11 55.03L58.01 54.39L58.12 53.94L57.11 52.25L48.75 37.14L39.83 21.77L35.86 15.4L34.81 11.58C34.44 10.01 34.17 8.69 34.17 7.08L38.78 0.820007L41.33 0L47.48 0.820007L50.07 3.07001L53.89 11.81L60.08 25.57L69.68 44.28L72.49 49.83L73.99 54.97L74.55 56.54H75.52V55.64L76.31 45.1L77.77 32.16L79.19 15.51L79.68 10.82L82 5.2L86.61 2.16L90.21 3.88L93.17 8.12L92.76 10.86L91 22.3L87.55 40.22L85.3 52.22H86.61L88.11 50.72L94.18 42.66L104.38 29.91L108.88 24.85L114.13 19.26L117.5 16.6H123.87L128.56 23.57L126.46 30.77L119.9 39.09L114.46 46.14L106.66 56.64L101.79 65.04L102.24 65.71L103.4 65.6L121.02 61.85L130.54 60.13L141.9 58.18L147.04 60.58L147.6 63.02L145.58 68.01L133.43 71.01L119.18 73.86L97.96 78.88L97.7 79.07L98 79.44L107.56 80.34L111.65 80.56H121.66L140.3 81.95L145.17 85.17L148.09 89.11L147.6 92.11L140.1 95.93L129.98 93.53L106.36 87.91L98.26 85.89H97.14V86.56L103.89 93.16L116.26 104.33L131.75 118.73L132.54 122.29L130.55 125.1L128.45 124.8L114.84 114.56L109.59 109.95L97.7 99.94H96.91V100.99L99.65 105L114.12 126.75L114.87 133.42L113.82 135.59L110.07 136.9L105.95 136.15L97.48 124.26L88.74 110.87L81.69 98.87L80.83 99.36L76.67 144.17L74.72 146.46L70.22 148.18L66.47 145.33L64.48 140.72L66.47 131.61L68.87 119.72L70.82 110.27L72.58 98.53L73.63 94.63L73.56 94.37L72.7 94.48L63.85 106.63L50.39 124.82L39.74 136.22L37.19 137.23L32.77 134.94L33.18 130.85L35.65 127.21L50.39 108.46L59.28 96.84L65.02 90.13L64.98 89.16H64.64L25.49 114.58L18.52 115.48L15.52 112.67L15.89 108.06L17.31 106.56L29.08 98.46L29.04 98.5L29.05 98.54Z" />
      </svg>
    );
  }
  if (key === "codex" || key === "openai" || key === "openai-native" || key === "gpt") {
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
  if (key === "gemini" || key === "google" || key === "gemma") {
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
        <rect width="64" height="64" rx="14" fill="#18181b" />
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
  if (key === "qwen" || key === "alibaba" || key === "dashscope") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#6336E7" aria-hidden="true">
        <path d="M12.604 1.34c.393.69.784 1.382 1.174 2.075a.18.18 0 00.157.091h5.552c.174 0 .322.11.446.327l1.454 2.57c.19.337.24.478.024.837-.26.43-.513.864-.76 1.3l-.367.658c-.106.196-.223.28-.04.512l2.652 4.637c.172.301.111.494-.043.77-.437.785-.882 1.564-1.335 2.34-.159.272-.352.375-.68.37-.777-.016-1.552-.01-2.327.016a.099.099 0 00-.081.05 575.097 575.097 0 01-2.705 4.74c-.169.293-.38.363-.725.364-.997.003-2.002.004-3.017.002a.537.537 0 01-.465-.271l-1.335-2.323a.09.09 0 00-.083-.049H4.982c-.285.03-.553-.001-.805-.092l-1.603-2.77a.543.543 0 01-.002-.54l1.207-2.12a.198.198 0 000-.197 550.951 550.951 0 01-1.875-3.272l-.79-1.395c-.16-.31-.173-.496.095-.965.465-.813.927-1.625 1.387-2.436.132-.234.304-.334.584-.335a338.3 338.3 0 012.589-.001.124.124 0 00.107-.063l2.806-4.895a.488.488 0 01.422-.246c.524-.001 1.053 0 1.583-.006L11.704 1c.341-.003.724.032.9.34zm-3.432.403a.06.06 0 00-.052.03L6.254 6.788a.157.157 0 01-.135.078H3.253c-.056 0-.07.025-.041.074l5.81 10.156c.025.042.013.062-.034.063l-2.795.015a.218.218 0 00-.2.116l-1.32 2.31c-.044.078-.021.118.068.118l5.716.008c.046 0 .08.02.104.061l1.403 2.454c.046.081.092.082.139 0l5.006-8.76.783-1.382a.055.055 0 01.096 0l1.424 2.53a.122.122 0 00.107.062l2.763-.02a.04.04 0 00.035-.02.041.041 0 000-.04l-2.9-5.086a.108.108 0 010-.113l.293-.507 1.12-1.977c.024-.041.012-.062-.035-.062H9.2c-.059 0-.073-.026-.043-.077l1.434-2.505a.107.107 0 000-.114L9.225 1.774a.06.06 0 00-.053-.031zm6.29 8.02c.046 0 .058.02.034.06l-.832 1.465-2.613 4.585a.056.056 0 01-.05.029.058.058 0 01-.05-.029L8.498 9.841c-.02-.034-.01-.052.028-.054l.216-.012 6.722-.012z" />
      </svg>
    );
  }
  if (key === "moonshot" || key === "kimi") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={colors.text} fillRule="evenodd" aria-hidden="true">
        <path d="M1.052 16.916l9.539 2.552a21.007 21.007 0 00.06 2.033l5.956 1.593A11.997 11.997 0 011.052 16.916zm-1.02-5.794l11.353 3.037a20.468 20.468 0 00-.469 2.011l10.817 2.894a12.076 12.076 0 01-1.845 2.005L.657 15.923A12.12 12.12 0 01.032 11.122zm1.593-5.15l11.948 3.196c-.368.605-.705 1.231-1.01 1.875l11.295 3.022c-.142.82-.368 1.612-.668 2.365l-11.55-3.09L.124 10.26a11.896 11.896 0 011.501-4.288zm4.442-4.4L17.352 4.59a20.77 20.77 0 00-1.688 1.721l7.823 2.093c.267.852.442 1.744.513 2.665L2.106 5.213a12.084 12.084 0 013.961-3.641zM12.017 0a11.98 11.98 0 018.88 3.94L7.222.994A11.95 11.95 0 0112.017 0z" />
      </svg>
    );
  }
  if (key === "zai" || key === "zhipu" || key === "glm") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={colors.text} fillRule="evenodd" aria-hidden="true">
        <path d="M12.105 2L9.927 4.953H.653L2.83 2h9.276zM23.254 19.048L21.078 22h-9.242l2.174-2.952h9.244zM24 2L9.264 22H0L14.736 2H24z" />
      </svg>
    );
  }
  if (key === "minimax") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#E2167E" aria-hidden="true">
        <path d="M16.278 2c1.156 0 2.093.927 2.093 2.07v12.501a.74.74 0 00.744.709.74.74 0 00.743-.709V9.099a2.06 2.06 0 012.071-2.049A2.06 2.06 0 0124 9.1v6.561a.649.649 0 01-.652.645.649.649 0 01-.653-.645V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v7.472a2.037 2.037 0 01-2.048 2.026 2.037 2.037 0 01-2.048-2.026v-12.5a.785.785 0 00-.788-.753.785.785 0 00-.789.752l-.001 15.904A2.037 2.037 0 0113.441 22a2.037 2.037 0 01-2.048-2.026V18.04c0-.356.292-.645.652-.645.36 0 .652.289.652.645v1.934c0 .263.142.506.372.638.23.131.514.131.744 0a.734.734 0 00.372-.638V4.07c0-1.143.937-2.07 2.093-2.07zm-5.674 0c1.156 0 2.093.927 2.093 2.07v11.523a.648.648 0 01-.652.645.648.648 0 01-.652-.645V4.07a.785.785 0 00-.789-.78.785.785 0 00-.789.78v14.013a2.06 2.06 0 01-2.07 2.048 2.06 2.06 0 01-2.071-2.048V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v3.8a2.06 2.06 0 01-2.071 2.049A2.06 2.06 0 010 12.9v-1.378c0-.357.292-.646.652-.646.36 0 .653.29.653.646V12.9c0 .418.343.757.766.757s.766-.339.766-.757V9.099a2.06 2.06 0 012.07-2.048 2.06 2.06 0 012.071 2.048v8.984c0 .419.343.758.767.758.423 0 .766-.339.766-.758V4.07c0-1.143.937-2.07 2.093-2.07z" />
      </svg>
    );
  }
  if (key === "mistral") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M3.428 3.4h3.429v3.428H3.428V3.4zm13.714 0h3.43v3.428h-3.43V3.4z" fill="#FFD700" />
        <path d="M3.428 6.828h6.857v3.429H3.429V6.828zm10.286 0h6.857v3.429h-6.857V6.828z" fill="#FFAF00" />
        <path d="M3.428 10.258h17.144v3.428H3.428v-3.428z" fill="#FF8205" />
        <path d="M3.428 13.686h3.429v3.428H3.428v-3.428zm6.858 0h3.429v3.428h-3.429v-3.428zm6.856 0h3.43v3.428h-3.43v-3.428z" fill="#FA500F" />
        <path d="M0 17.114h10.286v3.429H0v-3.429zm13.714 0H24v3.429H13.714v-3.429z" fill="#E10500" />
      </svg>
    );
  }
  if (key === "meta" || key === "llama") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#0082FB" strokeWidth="2.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 12c-2.2-3.6-4.1-5.5-6.2-5.5C3.5 6.5 2 8.9 2 12.2c0 3 1.4 5.3 3.4 5.3 1.9 0 3.6-1.8 6.6-5.5Zm0 0c2.2-3.6 4.1-5.5 6.2-5.5 2.3 0 3.8 2.4 3.8 5.7 0 3-1.4 5.3-3.4 5.3-1.9 0-3.6-1.8-6.6-5.5Z" />
      </svg>
    );
  }
  if (key === "xiaomi" || key === "mimo") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="6" fill="#FF6900" />
        <path fill="#ffffff" d="M6 8.5h5.75A2.75 2.75 0 0 1 14.5 11.25V16h-2v-4.5a.9.9 0 0 0-.9-.9H8v5.4H6V8.5Zm3.5 2.9h2V16h-2v-4.6ZM16.25 8.5h2V16h-2V8.5Z" />
      </svg>
    );
  }
  if (key === "cohere") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path fill="#39594D" d="M3.5 9.5A4.5 4.5 0 0 1 8 5h7.5A4.5 4.5 0 0 1 20 9.5a3.25 3.25 0 0 1-3.25 3.25H8.5a2.25 2.25 0 0 0 0 4.5h1.5a2 2 0 0 1 0 4H8A5.5 5.5 0 0 1 2.5 15.75V11c0-.52.35-1.03 1-1.5Z" />
        <circle cx="17.25" cy="17.75" r="3.25" fill="#FF7759" />
      </svg>
    );
  }
  if (key === "perplexity") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2.5v19M4.5 7h15M6 4.5 12 10l6-5.5M6 12v6.5L12 14v-4L6 12Zm12 0v6.5L12 14v-4l6 2Z" />
      </svg>
    );
  }
  if (key === "nvidia") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#74B71B" aria-hidden="true">
        <path d="M10.212 8.976V7.62c.127-.01.256-.017.388-.021 3.596-.117 5.957 3.184 5.957 3.184s-2.548 3.647-5.282 3.647a3.227 3.227 0 01-1.063-.175v-4.109c1.4.174 1.681.812 2.523 2.258l1.873-1.627a4.905 4.905 0 00-3.67-1.846 6.594 6.594 0 00-.729.044m0-4.476v2.025c.13-.01.259-.019.388-.024 5.002-.174 8.261 4.226 8.261 4.226s-3.743 4.69-7.643 4.69c-.338 0-.675-.031-1.007-.092v1.25c.278.038.558.057.838.057 3.629 0 6.253-1.91 8.794-4.169.421.347 2.146 1.193 2.501 1.564-2.416 2.083-8.048 3.763-11.24 3.763-.308 0-.603-.02-.894-.048V19.5H24v-15H10.21zm0 9.756v1.068c-3.356-.616-4.287-4.21-4.287-4.21a7.173 7.173 0 014.287-2.138v1.172h-.005a3.182 3.182 0 00-2.502 1.178s.615 2.276 2.507 2.931m-5.961-3.3c1.436-1.935 3.604-3.148 5.961-3.336V6.523C5.81 6.887 2 10.723 2 10.723s2.158 6.427 8.21 7.015v-1.166C5.77 16 4.25 10.958 4.25 10.958h-.002z" />
      </svg>
    );
  }
  if (key === "microsoft" || key === "azure") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M11.49 2H2v9.492h9.492V2h-.002z" fill="#F25022" />
        <path d="M22 2h-9.492v9.492H22V2z" fill="#7FBA00" />
        <path d="M11.49 12.508H2V22h9.492v-9.492h-.002z" fill="#00A4EF" />
        <path d="M22 12.508h-9.492V22H22v-9.492z" fill="#FFB900" />
      </svg>
    );
  }
  if (key === "amazon" || key === "bedrock") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path fill="#FF9900" d="M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6L12 2.5Z" />
        <circle cx="12" cy="12" r="2.1" fill={colors.markFg} />
      </svg>
    );
  }
  if (key === "bytedance" || key === "seed") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path fill="#325AB4" d="M3 5.2 6.2 6v12L3 18.8V5.2Z" />
        <path fill="#3C8CFF" d="m8.2 9.4 3.2.8v8.6l-3.2-.8V9.4Z" />
        <path fill="#00C8D2" d="m13.4 7.6 3.2-.8v10.4l-3.2.8V7.6Z" />
        <path fill="#78E6DC" d="M18.6 4.4 21.8 5.2v13.6l-3.2-.8V4.4Z" />
      </svg>
    );
  }
  if (key === "stepfun") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#38BDF8" aria-hidden="true">
        <path d="M4 15.5h5v4.5H4v-4.5Zm5.5-5.5h5v10h-5V10ZM15 4.5h5v15.5h-5V4.5Z" />
      </svg>
    );
  }
  if (key === "baidu") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#2932E1" aria-hidden="true">
        <circle cx="6.2" cy="9.2" r="2" />
        <circle cx="9.8" cy="5.8" r="2" />
        <circle cx="14.2" cy="5.8" r="2" />
        <circle cx="17.8" cy="9.2" r="2" />
        <path d="M8 14.2c0-2 1.8-3.4 4-3.4s4 1.4 4 3.4c0 2.3-1.6 4.3-4 4.3s-4-2-4-4.3Z" />
      </svg>
    );
  }
  if (key === "together") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M23.197 4.503A6 6 0 0015 2.307a5.973 5.973 0 00-2.995 4.933l5.996.008v.515h-5.996c.039.937.298 1.87.8 2.74a6 6 0 1010.39-6z" fill="#EF2CC1" />
        <path d="M.805 4.5A6 6 0 003 12.697a5.972 5.972 0 005.77.127L5.779 7.627l.446-.257 2.997 5.192A6 6 0 10.804 4.5z" fill="#CAAEF5" />
        <path d="M12 23.894a6 6 0 005.999-6c0-2.13-1.1-3.996-2.775-5.06l-3.005 5.189-.444-.258 2.997-5.192A6 6 0 1012 23.894z" fill="#FC4C02" />
      </svg>
    );
  }
  if (key === "fireworks") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#5019C5" fillRule="evenodd" aria-hidden="true">
        <path d="M14.8 5l-2.801 6.795L9.195 5H7.397l3.072 7.428a1.64 1.64 0 003.038.002L16.598 5H14.8zm1.196 10.352l5.124-5.244-.699-1.669-5.596 5.739a1.664 1.664 0 00-.343 1.807 1.642 1.642 0 001.516 1.012L16 17l8-.02-.699-1.669-7.303.041h-.002zM2.88 10.104l.699-1.669 5.596 5.739c.468.479.603 1.189.343 1.807a1.643 1.643 0 01-1.516 1.012l-8-.018-.002.002.699-1.669 7.303.042-5.122-5.246z" />
      </svg>
    );
  }
  if (key === "groq") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={colors.text} fillRule="evenodd" aria-hidden="true">
        <path d="M12.036 2c-3.853-.035-7 3-7.036 6.781-.035 3.782 3.055 6.872 6.908 6.907h2.42v-2.566h-2.292c-2.407.028-4.38-1.866-4.408-4.23-.029-2.362 1.901-4.298 4.308-4.326h.1c2.407 0 4.358 1.915 4.365 4.278v6.305c0 2.342-1.944 4.25-4.323 4.279a4.375 4.375 0 01-3.033-1.252l-1.851 1.818A7 7 0 0012.029 22h.092c3.803-.056 6.858-3.083 6.879-6.816v-6.5C18.907 4.963 15.817 2 12.036 2z" />
      </svg>
    );
  }
  if (key === "cerebras") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path fillRule="evenodd" clipRule="evenodd" d="M14.121 2.701a9.299 9.299 0 000 18.598V22.7c-5.91 0-10.7-4.791-10.7-10.701S8.21 1.299 14.12 1.299V2.7zm4.752 3.677A7.353 7.353 0 109.42 17.643l-.901 1.074a8.754 8.754 0 01-1.08-12.334 8.755 8.755 0 0112.335-1.08l-.901 1.075zm-2.255.844a5.407 5.407 0 00-5.048 9.563l-.656 1.24a6.81 6.81 0 016.358-12.043l-.654 1.24zM14.12 8.539a3.46 3.46 0 100 6.922v1.402a4.863 4.863 0 010-9.726v1.402z" fill="#F15A29" />
      </svg>
    );
  }
  if (key === "other") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 0 0 18M12 3a14.5 14.5 0 0 1 0 18" />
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
