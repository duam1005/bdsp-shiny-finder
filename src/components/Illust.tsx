/**
 * Simple explanatory drawings (no game screenshots or game artwork are used).
 * All drawings are schematic: they show the idea, not the actual game screen.
 */
export type IllustKind =
  | 'welcome'
  | 'autosave'
  | 'save'
  | 'eyes'
  | 'idle'
  | 'abutton'
  | 'fail'
  | 'tvphone';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

function Face({ x, y, eyes = 'open', box = false }: { x: number; y: number; eyes?: 'open' | 'closed'; box?: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r={22} {...S} />
      {eyes === 'open' ? (
        <>
          <ellipse cx={x - 8} cy={y - 3} rx={3} ry={5} fill="currentColor" />
          <ellipse cx={x + 8} cy={y - 3} rx={3} ry={5} fill="currentColor" />
        </>
      ) : (
        <>
          <line x1={x - 12} y1={y - 3} x2={x - 4} y2={y - 3} {...S} />
          <line x1={x + 4} y1={y - 3} x2={x + 12} y2={y - 3} {...S} />
        </>
      )}
      <path d={`M${x - 7} ${y + 10} Q${x} ${y + 15} ${x + 7} ${y + 10}`} {...S} strokeWidth={2} />
      {box && <rect x={x - 17} y={y - 12} width={34} height={18} rx={3} fill="none" stroke="var(--green)" strokeWidth={3} strokeDasharray="5 3" />}
    </g>
  );
}

export function Illust({ kind }: { kind: IllustKind }) {
  const body = (() => {
    switch (kind) {
      case 'welcome':
        return (
          <>
            <path d="M100 18 L108 44 L134 50 L108 58 L100 84 L92 58 L66 50 L92 44 Z" fill="var(--yellow)" opacity={0.9} />
            <path d="M150 22 L154 32 L164 36 L154 40 L150 50 L146 40 L136 36 L146 32 Z" fill="var(--yellow)" opacity={0.7} />
            <path d="M48 60 L51 68 L59 71 L51 74 L48 82 L45 74 L37 71 L45 68 Z" fill="var(--yellow)" opacity={0.6} />
          </>
        );
      case 'autosave':
        return (
          <>
            <circle cx={60} cy={50} r={22} {...S} />
            <circle cx={60} cy={50} r={8} {...S} />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <line key={a} x1={60 + 22 * Math.cos((a * Math.PI) / 180)} y1={50 + 22 * Math.sin((a * Math.PI) / 180)}
                x2={60 + 30 * Math.cos((a * Math.PI) / 180)} y2={50 + 30 * Math.sin((a * Math.PI) / 180)} {...S} />
            ))}
            <rect x={108} y={36} width={60} height={28} rx={14} fill="var(--panel2)" stroke="currentColor" strokeWidth={3} />
            <circle cx={124} cy={50} r={10} fill="var(--muted)" />
            <text x={146} y={56} fontSize={14} fill="currentColor" fontWeight={700}>OFF</text>
            <text x={100} y={92} fontSize={12} fill="var(--muted)">자동 저장 끄기</text>
          </>
        );
      case 'save':
        return (
          <>
            <path d="M30 55 L70 22 L110 55 L110 90 L30 90 Z" {...S} />
            <rect x={60} y={64} width={20} height={26} {...S} />
            <rect x={128} y={34} width={44} height={44} rx={4} {...S} />
            <rect x={138} y={34} width={24} height={14} {...S} />
            <rect x={136} y={58} width={28} height={20} fill="currentColor" opacity={0.3} />
            <text x={120} y={96} fontSize={12} fill="var(--muted)">방에서 저장</text>
          </>
        );
      case 'eyes':
        return (
          <>
            <rect x={14} y={14} width={110} height={70} rx={6} {...S} />
            <Face x={69} y={48} box />
            <line x1={69} y1={84} x2={69} y2={94} {...S} />
            <rect x={146} y={24} width={36} height={64} rx={7} {...S} />
            <circle cx={164} cy={36} r={5} {...S} />
            <path d="M146 50 L124 46" stroke="var(--green)" strokeWidth={2} strokeDasharray="4 3" />
          </>
        );
      case 'idle':
        return (
          <>
            <circle cx={60} cy={24} r={10} {...S} />
            <line x1={60} y1={34} x2={60} y2={66} {...S} />
            <path d="M60 42 L42 14 M60 42 L78 14" {...S} />
            <path d="M60 66 L48 92 M60 66 L72 92" {...S} />
            <circle cx={140} cy={50} r={30} fill="none" stroke="var(--red)" strokeWidth={5} />
            <line x1={119} y1={29} x2={161} y2={71} stroke="var(--red)" strokeWidth={5} strokeLinecap="round" />
          </>
        );
      case 'abutton':
        return (
          <>
            <circle cx={70} cy={50} r={30} fill="var(--panel2)" stroke="currentColor" strokeWidth={3} />
            <text x={59} y={62} fontSize={34} fontWeight={800} fill="currentColor">A</text>
            <path d="M115 35 Q125 50 115 65" {...S} />
            <path d="M128 26 Q144 50 128 74" {...S} />
            <path d="M141 17 Q163 50 141 83" {...S} />
            <text x={150} y={96} fontSize={12} fill="var(--muted)">삐—</text>
          </>
        );
      case 'fail':
        return (
          <>
            <line x1={20} y1={80} x2={180} y2={80} {...S} />
            <line x1={100} y1={16} x2={100} y2={80} stroke="var(--green)" strokeWidth={3} strokeDasharray="5 4" />
            <text x={84} y={14} fontSize={11} fill="var(--green)">목표</text>
            <circle cx={130} cy={60} r={8} fill="var(--yellow)" />
            <path d="M122 46 Q112 34 104 44" fill="none" stroke="var(--blue)" strokeWidth={3} strokeLinecap="round" />
            <path d="M104 44 L110 36 M104 44 L114 46" fill="none" stroke="var(--blue)" strokeWidth={3} strokeLinecap="round" />
            <text x={118} y={96} fontSize={12} fill="var(--muted)">결과로 보정</text>
          </>
        );
      case 'tvphone':
        return (
          <>
            <rect x={10} y={14} width={110} height={70} rx={6} {...S} />
            <line x1={65} y1={84} x2={65} y2={94} {...S} />
            <rect x={150} y={30} width={30} height={54} rx={6} {...S} />
            <path d="M165 84 L155 96 M165 84 L175 96" {...S} />
            <path d="M150 56 L120 50" stroke="var(--green)" strokeWidth={2} strokeDasharray="4 3" />
          </>
        );
    }
  })();
  return (
    <svg className="illust" viewBox="0 0 200 100" role="img" aria-hidden>
      {body}
    </svg>
  );
}

/** Mini "eye match score over time" sketch used to show blink vs idle motion. */
export function MiniGraph({ kind }: { kind: 'single' | 'double' | 'long' | 'noisy' }) {
  const pts: Record<typeof kind, string> = {
    single: '0,10 60,10 64,44 70,44 74,10 200,10',
    double: '0,10 50,10 54,44 60,44 64,10 84,10 88,44 94,44 98,10 200,10',
    long: '0,10 40,10 44,46 150,46 154,10 200,10',
    noisy: '0,10 20,18 30,8 45,26 55,12 70,34 80,14 95,30 110,8 125,28 140,12 160,32 175,10 200,20',
  };
  return (
    <svg className="minigraph" viewBox="0 0 200 52" role="img" aria-label="눈 일치도 변화 그림">
      <line x1={0} x2={200} y1={30} y2={30} stroke="var(--yellow)" strokeDasharray="4 4" strokeWidth={1.5} />
      <polyline points={pts[kind]} fill="none" stroke={kind === 'single' || kind === 'double' ? 'var(--green)' : 'var(--red)'} strokeWidth={3} />
    </svg>
  );
}

/** Schematic dialogue box with a caption — not the real game screen. */
export function MockScreen({ scene, line, badge }: { scene: string; line: string; badge?: string }) {
  return (
    <div className="mockscreen" aria-label={`예시 화면: ${scene}`}>
      <div className="ms-scene">{scene}</div>
      <div className="ms-dialog">{line}<span className="ms-tri">▼</span></div>
      {badge && <div className="ms-badge">{badge}</div>}
    </div>
  );
}
