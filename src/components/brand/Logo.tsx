/** Símbolo da Paraíso Entulho: caçamba com o sol nascendo (arquivos em public/logo). */
export function Logo({ className = "size-11", comFundo = true }: { className?: string; comFundo?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" className={className} role="img" aria-label="Paraíso Entulho">
      {comFundo && <rect width="512" height="512" rx="116" fill="#143e2e" />}
      <g stroke="#edbd5d" strokeWidth="18" strokeLinecap="round">
        <line x1="140.0" y1="224.3" x2="107.6" y2="213.8" />
        <line x1="165.3" y1="180.4" x2="140.1" y2="157.6" />
        <line x1="206.4" y1="150.5" x2="192.5" y2="119.5" />
        <line x1="256.0" y1="140.0" x2="256.0" y2="106.0" />
        <line x1="305.6" y1="150.5" x2="319.5" y2="119.5" />
        <line x1="346.7" y1="180.4" x2="371.9" y2="157.6" />
        <line x1="372.0" y1="224.3" x2="404.4" y2="213.8" />
      </g>
      <circle cx="256" cy="262" r="102" fill="#edbd5d" />
      <rect x="102" y="304" width="38" height="22" rx="6" fill="#f4efe3" />
      <rect x="372" y="304" width="38" height="22" rx="6" fill="#f4efe3" />
      <path d="M128 290 H384 L354 400 H158 Z" fill="#f4efe3" />
      <rect x="108" y="264" width="296" height="30" rx="6" fill="#f4efe3" />
      <g stroke="#143e2e" strokeWidth="10" strokeLinecap="round" opacity={0.8}>
        <line x1="146" y1="330" x2="366" y2="330" />
        <line x1="157" y1="364" x2="355" y2="364" />
      </g>
      <rect x="112" y="418" width="288" height="14" rx="7" fill="#3e7f5e" />
    </svg>
  );
}

/** Logo com o nome, no estilo da versão horizontal. */
export function LogoComNome({ subtitulo, compacto = false }: { subtitulo?: string; compacto?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Logo className={compacto ? "size-9 shrink-0" : "size-12 shrink-0"} />
      <div className="leading-none">
        <div className={`font-extrabold tracking-wide text-[#f4efe3] ${compacto ? "text-[15px]" : "text-xl"}`}>PARAÍSO</div>
        <div className={`mt-0.5 font-bold text-ouro ${compacto ? "text-[10px] tracking-[0.3em]" : "text-xs tracking-[0.32em]"}`}>ENTULHO</div>
        {subtitulo && <div className={`mt-1 text-mata-200 ${compacto ? "text-[10px]" : "text-[11px]"}`}>{subtitulo}</div>}
      </div>
    </div>
  );
}
