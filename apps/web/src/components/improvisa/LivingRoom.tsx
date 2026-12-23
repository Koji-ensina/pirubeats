import type { ReactNode } from "react";

/**
 * Sala de estar ilustrada da landing: um apresentador na frente da TV, gente no sofá e no chão.
 * Passando o mouse (ou tocando) em cada pessoa, ela ri e se mexe. As animações estão em improvisa.css.
 */

interface Look {
  skin: string;
  shirt: string;
  hair: string;
  /** "short" | "long" | "bun" | "cap" */
  style: "short" | "long" | "bun" | "cap";
}

function Face({ laugh }: { laugh: string }) {
  return (
    <>
      {/* olhos abertos / olhos de riso */}
      <g className="eyes-open">
        <circle cx="-8" cy="-80" r="2.6" fill="#2b1b2e" />
        <circle cx="8" cy="-80" r="2.6" fill="#2b1b2e" />
      </g>
      <g className="eyes-laugh" fill="none" stroke="#2b1b2e" strokeWidth="2.6" strokeLinecap="round">
        <path d="M-12 -79 Q-8 -85 -4 -79" />
        <path d="M4 -79 Q8 -85 12 -79" />
      </g>
      {/* boca */}
      <path className="mouth-smile" d="M-8 -70 Q0 -63 8 -70" fill="none" stroke="#2b1b2e" strokeWidth="2.4" strokeLinecap="round" />
      <path className="mouth-laugh" d="M-10 -72 Q0 -54 10 -72 Z" fill="#7a1f3d" stroke="#2b1b2e" strokeWidth="2" strokeLinejoin="round" />
      <text className="bubble" x="22" y="-108" fontSize="15" fontWeight="800" fill="#fff" stroke="#2b1b2e" strokeWidth="3.5" paintOrder="stroke">
        {laugh}
      </text>
    </>
  );
}

function Hair({ style, color }: { style: Look["style"]; color: string }) {
  switch (style) {
    case "long":
      return (
        <>
          <path d="M-24 -84 Q-26 -112 0 -112 Q26 -112 24 -84 L26 -52 Q16 -56 14 -70 L-14 -70 Q-16 -56 -26 -52 Z" fill={color} />
        </>
      );
    case "bun":
      return (
        <>
          <circle cx="0" cy="-114" r="9" fill={color} />
          <path d="M-23 -82 Q-24 -110 0 -110 Q24 -110 23 -82 Q12 -96 0 -96 Q-12 -96 -23 -82 Z" fill={color} />
        </>
      );
    case "cap":
      return (
        <>
          <path d="M-23 -84 Q-24 -112 0 -112 Q24 -112 23 -84 Z" fill={color} />
          <rect x="-4" y="-92" width="34" height="7" rx="3.5" fill={color} />
        </>
      );
    default:
      return <path d="M-23 -82 Q-26 -112 0 -112 Q26 -112 23 -82 Q10 -98 -2 -96 Q-14 -96 -23 -82 Z" fill={color} />;
  }
}

function Head({ look, laugh }: { look: Look; laugh: string }) {
  return (
    <g className="head">
      {look.style === "long" && <Hair style="long" color={look.hair} />}
      <ellipse cx="0" cy="-84" rx="22" ry="25" fill={look.skin} />
      {look.style !== "long" && <Hair style={look.style} color={look.hair} />}
      {look.style === "long" && <path d="M-23 -86 Q-4 -104 23 -86 Q14 -100 0 -100 Q-14 -100 -23 -86 Z" fill={look.hair} />}
      <Face laugh={laugh} />
    </g>
  );
}

/** Pessoa sentada (sofá ou chão): torso, cabeça e um braço segurando o celular. */
function Sitter({ x, y, look, laugh, phone = true, floor = false, delay = 0 }: { x: number; y: number; look: Look; laugh: string; phone?: boolean; floor?: boolean; delay?: number }) {
  return (
    <g className="person" transform={`translate(${x} ${y})`} style={{ ["--d" as string]: `${delay}s` }}>
      <rect className="hit" x="-44" y="-130" width="88" height="140" fill="transparent" />
      <g className="bob">
        {/* torso */}
        <rect x="-22" y="-62" width="44" height="64" rx="18" fill={look.shirt} />
        {floor && (
          <>
            {/* pernas cruzadas à frente */}
            <ellipse cx="-12" cy="6" rx="26" ry="9" fill="#3b4a78" />
            <ellipse cx="12" cy="6" rx="26" ry="9" fill="#46568a" />
          </>
        )}
        <Head look={look} laugh={laugh} />
        {/* braço com celular */}
        <g className="arm-phone">
          <path d="M14 -48 Q30 -34 12 -26" fill="none" stroke={look.shirt} strokeWidth="11" strokeLinecap="round" />
          {phone && (
            <g transform="translate(6 -44) rotate(-12)">
              <rect x="0" y="-9" width="11" height="19" rx="2.5" fill="#1d1d2b" />
              <rect className="phone-glow" x="1.5" y="-7" width="8" height="15" rx="1.5" fill="#7de3ff" />
            </g>
          )}
          <circle cx="12" cy="-26" r="5" fill={look.skin} />
        </g>
      </g>
    </g>
  );
}

function Presenter({ x, y, look }: { x: number; y: number; look: Look }) {
  return (
    <g className="person presenter" transform={`translate(${x} ${y})`}>
      <rect className="hit" x="-50" y="-210" width="100" height="220" fill="transparent" />
      <g className="bob">
        {/* pernas */}
        <rect x="-18" y="-60" width="15" height="62" rx="6" fill="#2f3550" />
        <rect x="3" y="-60" width="15" height="62" rx="6" fill="#383f5e" />
        <ellipse cx="-12" cy="3" rx="14" ry="5" fill="#1e2136" />
        <ellipse cx="11" cy="3" rx="14" ry="5" fill="#1e2136" />
        {/* tronco (camisa social) */}
        <g transform="translate(0 -62)">
          <rect x="-24" y="-70" width="48" height="76" rx="18" fill={look.shirt} />
          <path d="M-5 -70 L0 -52 L5 -70" fill="#fff" />
          <path d="M0 -58 L-3 -44 L0 -36 L3 -44 Z" fill="#d83d6a" />
        </g>
        {/* braço de trás */}
        <path d="M-20 -118 Q-34 -96 -26 -80" fill="none" stroke={look.shirt} strokeWidth="12" strokeLinecap="round" />
        <circle cx="-26" cy="-78" r="5.5" fill={look.skin} />
        {/* braço apontando para a TV com a vareta */}
        <g className="arm-point">
          <path d="M18 -120 Q-8 -150 -46 -168" fill="none" stroke={look.shirt} strokeWidth="12" strokeLinecap="round" />
          <circle cx="-48" cy="-169" r="5.5" fill={look.skin} />
          <line x1="-48" y1="-169" x2="-96" y2="-196" stroke="#e8c26a" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="-97" cy="-197" r="3.5" fill="#ff3d6a" />
        </g>
        <g transform="translate(0 -66)">
          <Head look={look} laugh="hehe" />
        </g>
      </g>
    </g>
  );
}

function Sofa(): ReactNode {
  return (
    <g>
      {/* encosto */}
      <rect x="150" y="310" width="420" height="120" rx="34" fill="#c4553d" />
      <rect x="150" y="310" width="420" height="120" rx="34" fill="url(#sofaShade)" />
      {/* braços */}
      <rect x="128" y="352" width="56" height="112" rx="24" fill="#a8432d" />
      <rect x="536" y="352" width="56" height="112" rx="24" fill="#a8432d" />
      {/* assento */}
      <rect x="170" y="400" width="380" height="66" rx="22" fill="#d9654b" />
      <path d="M360 402 L360 464" stroke="#b9503a" strokeWidth="3" />
      {/* pés */}
      <rect x="150" y="466" width="12" height="14" rx="3" fill="#4a2b22" />
      <rect x="558" y="466" width="12" height="14" rx="3" fill="#4a2b22" />
    </g>
  );
}

export function LivingRoom() {
  const skin = { a: "#f1c9a5", b: "#c98d64", c: "#8d5a3b", d: "#e8b48c" };
  return (
    <svg className="living-room" viewBox="0 0 960 540" role="img" aria-label="Sala de estar: uma pessoa apresenta slides na TV enquanto os amigos assistem do sofá e do chão, de celular na mão." preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a2250" />
          <stop offset="1" stopColor="#5a3166" />
        </linearGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7b4a3a" />
          <stop offset="1" stopColor="#5a3428" />
        </linearGradient>
        <linearGradient id="sofaShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#000" stopOpacity="0.15" />
        </linearGradient>
        <radialGradient id="tvGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#7de3ff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#7de3ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lampGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd58a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffd58a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* parede e chão */}
      <rect width="960" height="540" fill="url(#wall)" />
      <rect y="400" width="960" height="140" fill="url(#floor)" />
      <rect y="396" width="960" height="8" fill="#2c1838" />
      {/* tapete */}
      <ellipse cx="500" cy="470" rx="400" ry="52" fill="#2d6f8a" />
      <ellipse cx="500" cy="470" rx="360" ry="40" fill="none" stroke="#a6e3f2" strokeWidth="3" strokeDasharray="10 10" opacity="0.6" />

      {/* janela com lua */}
      <g>
        <rect x="52" y="64" width="150" height="190" rx="10" fill="#1b2142" stroke="#e9d9b8" strokeWidth="9" />
        <circle cx="132" cy="120" r="26" fill="#fff3c4" />
        <circle cx="144" cy="112" r="24" fill="#1b2142" />
        <circle cx="90" cy="96" r="2" fill="#fff" />
        <circle cx="160" cy="190" r="2" fill="#fff" />
        <circle cx="98" cy="200" r="2" fill="#fff" />
        <line x1="127" y1="64" x2="127" y2="254" stroke="#e9d9b8" strokeWidth="7" />
        <line x1="52" y1="160" x2="202" y2="160" stroke="#e9d9b8" strokeWidth="7" />
      </g>

      {/* luz da TV */}
      <ellipse cx="480" cy="170" rx="360" ry="190" fill="url(#tvGlow)" />

      {/* TV com a apresentação */}
      <g>
        <rect x="300" y="60" width="360" height="212" rx="14" fill="#14111f" />
        <rect x="312" y="72" width="336" height="188" rx="6" fill="#fff8e6" />
        <g className="slides">
          <g className="slide s1">
            <rect x="312" y="72" width="336" height="188" rx="6" fill="#fff8e6" />
            <text x="480" y="150" textAnchor="middle" fontSize="34" fontWeight="900" fill="#3a2250" fontFamily="'Arial Black', Impact, system-ui, sans-serif">ARACNÍDEOS</text>
            <text x="480" y="200" textAnchor="middle" fontSize="40">🕷️</text>
          </g>
          <g className="slide s2">
            <rect x="312" y="72" width="336" height="188" rx="6" fill="#d9f2ff" />
            <text x="480" y="148" textAnchor="middle" fontSize="34" fontWeight="900" fill="#1b3a5c" fontFamily="'Arial Black', Impact, system-ui, sans-serif">TEIAS</text>
            <text x="480" y="198" textAnchor="middle" fontSize="40">🕸️</text>
          </g>
          <g className="slide s3">
            <rect x="312" y="72" width="336" height="188" rx="6" fill="#ffe0e6" />
            <text x="480" y="140" textAnchor="middle" fontSize="28" fontWeight="900" fill="#b0143c" fontFamily="'Arial Black', Impact, system-ui, sans-serif">HOMEM-ARANHA?!</text>
            <text x="480" y="196" textAnchor="middle" fontSize="42">🦸</text>
          </g>
        </g>
        {/* chat da live por cima */}
        <g className="tv-chat" fontSize="11" fontWeight="700" fontFamily="system-ui, sans-serif">
          <g className="chat-1"><rect x="506" y="204" width="132" height="18" rx="9" fill="#14111f" opacity="0.78" /><text x="514" y="217" fill="#ffd58a">ana: kkkkk que isso</text></g>
          <g className="chat-2"><rect x="520" y="226" width="118" height="18" rx="9" fill="#14111f" opacity="0.78" /><text x="528" y="239" fill="#7de3ff">beto: ⭐⭐⭐</text></g>
        </g>
        <rect x="470" y="272" width="20" height="26" fill="#14111f" />
        <rect x="430" y="296" width="100" height="10" rx="5" fill="#14111f" />
      </g>

      {/* quadro e planta */}
      <g>
        <rect x="716" y="76" width="120" height="86" rx="6" fill="#f3e5c0" stroke="#e0b25c" strokeWidth="6" />
        <circle cx="758" cy="112" r="14" fill="#ff7a5c" />
        <path d="M722 156 L770 118 L800 142 L822 126 L830 156 Z" fill="#4aa88a" />
      </g>
      <g>
        <rect x="868" y="372" width="34" height="34" rx="6" fill="#b5654a" />
        <path d="M885 372 Q856 330 872 292 Q890 330 885 372 Z" fill="#3d9c68" />
        <path d="M885 372 Q912 336 906 300 Q888 336 885 372 Z" fill="#53b87c" />
        <path d="M885 372 Q880 320 886 280 Q896 330 885 372 Z" fill="#2f8458" />
      </g>
      {/* abajur */}
      <g>
        <ellipse cx="86" cy="330" rx="76" ry="90" fill="url(#lampGlow)" />
        <rect x="82" y="338" width="8" height="66" fill="#3a2b24" />
        <path d="M58 340 L66 304 L106 304 L114 340 Z" fill="#ffd58a" />
      </g>

      <Sofa />

      {/* pessoas no sofá */}
      <Sitter x={236} y={420} laugh="hahaha" delay={0.1} look={{ skin: skin.a, shirt: "#f2b632", hair: "#4a2c1d", style: "long" }} />
      <Sitter x={360} y={420} laugh="kkkk" delay={0.5} look={{ skin: skin.c, shirt: "#4aa8d8", hair: "#1c1410", style: "short" }} />
      <Sitter x={484} y={420} laugh="rs rs" phone={false} delay={0.9} look={{ skin: skin.b, shirt: "#8b6fd6", hair: "#1c1410", style: "bun" }} />

      {/* apresentador */}
      <Presenter x={740} y={400} look={{ skin: skin.d, shirt: "#3b8fd0", hair: "#6b3a1e", style: "short" }} />

      {/* pessoas sentadas no chão */}
      <Sitter x={600} y={476} floor laugh="uhul" delay={0.3} look={{ skin: skin.a, shirt: "#4cc38a", hair: "#d9a441", style: "cap" }} />
      <Sitter x={880} y={486} floor laugh="haha" delay={0.7} look={{ skin: skin.b, shirt: "#e8618c", hair: "#2b1b2e", style: "long" }} />
    </svg>
  );
}
