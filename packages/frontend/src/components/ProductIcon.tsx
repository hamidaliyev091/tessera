interface ProductIconProps {
  sku: string;
  compact?: boolean;
}

function renderSchematic(sku: string) {
  switch (sku) {
    case 'SEC-TOK-01':
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Outer token chassis */}
          <rect x="24" y="32" width="76" height="36" rx="3" />
          <line x1="36" y1="32" x2="36" y2="68" />
          {/* USB-C connector tongue & contacts */}
          <rect x="100" y="39" width="28" height="22" rx="2" />
          <line x1="108" y1="45" x2="122" y2="45" />
          <line x1="108" y1="50" x2="122" y2="50" />
          <line x1="108" y1="55" x2="122" y2="55" />
          {/* Capacitive touch ring & keyway */}
          <circle cx="66" cy="50" r="10" />
          <circle cx="66" cy="50" r="4" />
          <circle cx="30" cy="50" r="2.5" />
          {/* Dimension witness ticks */}
          <line x1="24" y1="22" x2="24" y2="27" />
          <line x1="128" y1="22" x2="128" y2="27" />
          <line x1="24" y1="24.5" x2="128" y2="24.5" strokeDasharray="3 3" />
        </svg>
      );

    case 'LAB-LGC-02':
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Analyzer enclosure */}
          <rect x="34" y="22" width="92" height="56" rx="2" />
          <rect x="42" y="30" width="76" height="26" rx="1" />
          {/* 8-channel digital square-wave timing trace */}
          <polyline points="47,48 55,48 55,36 65,36 65,48 74,48 74,36 86,36 86,48 95,48 95,36 105,36 105,48 113,48" />
          {/* 8-pin header array */}
          <line x1="46" y1="64" x2="46" y2="78" />
          <line x1="56" y1="64" x2="56" y2="78" />
          <line x1="66" y1="64" x2="66" y2="78" />
          <line x1="76" y1="64" x2="76" y2="78" />
          <line x1="86" y1="64" x2="86" y2="78" />
          <line x1="96" y1="64" x2="96" y2="78" />
          <line x1="106" y1="64" x2="106" y2="78" />
          <line x1="116" y1="64" x2="116" y2="78" />
          {/* Channel pads */}
          <rect x="42" y="61" width="78" height="5" />
          {/* USB-C side port */}
          <rect x="24" y="42" width="10" height="16" rx="1" />
        </svg>
      );

    case 'PRV-SCR-03':
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Outer display bezel */}
          <rect x="26" y="18" width="108" height="64" rx="2" />
          <rect x="34" y="25" width="92" height="50" rx="1" />
          {/* Micro-louver vertical hatch lines */}
          <line x1="46" y1="25" x2="46" y2="75" strokeDasharray="2 3" />
          <line x1="58" y1="25" x2="58" y2="75" strokeDasharray="2 3" />
          <line x1="70" y1="25" x2="70" y2="75" strokeDasharray="2 3" />
          <line x1="82" y1="25" x2="82" y2="75" strokeDasharray="2 3" />
          <line x1="94" y1="25" x2="94" y2="75" strokeDasharray="2 3" />
          <line x1="106" y1="25" x2="106" y2="75" strokeDasharray="2 3" />
          <line x1="118" y1="25" x2="118" y2="75" strokeDasharray="2 3" />
          {/* Viewing-cone angle callout */}
          <line x1="80" y1="50" x2="56" y2="34" />
          <line x1="80" y1="50" x2="104" y2="34" />
          <path d="M 65 40 A 20 20 0 0 1 95 40" />
          <circle cx="80" cy="50" r="2.5" />
        </svg>
      );

    case 'ENC-NVM-04':
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Milled aluminum enclosure */}
          <rect x="26" y="24" width="100" height="52" rx="2" />
          {/* Internal M.2 2280 silhouette */}
          <rect x="34" y="32" width="44" height="36" rx="1" strokeDasharray="3 2" />
          <line x1="42" y1="42" x2="70" y2="42" />
          <line x1="42" y1="50" x2="64" y2="50" />
          <line x1="42" y1="58" x2="58" y2="58" />
          {/* 3x2 hardware PIN keypad matrix */}
          <rect x="86" y="34" width="8" height="8" rx="1" />
          <rect x="98" y="34" width="8" height="8" rx="1" />
          <rect x="110" y="34" width="8" height="8" rx="1" />
          <rect x="86" y="46" width="8" height="8" rx="1" />
          <rect x="98" y="46" width="8" height="8" rx="1" />
          <rect x="110" y="46" width="8" height="8" rx="1" />
          {/* Status indicator & USB-C port */}
          <circle cx="90" cy="64" r="2.5" />
          <line x1="98" y1="64" x2="118" y2="64" />
          <rect x="126" y="43" width="10" height="14" rx="1" />
        </svg>
      );

    case 'RF-SLV-05':
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Shielded pouch profile */}
          <rect x="28" y="22" width="104" height="58" rx="2" />
          <polyline points="28,26 80,50 132,26" />
          {/* Inner Faraday mesh crosshatch */}
          <line x1="40" y1="56" x2="120" y2="56" strokeDasharray="2 3" />
          <line x1="40" y1="64" x2="120" y2="64" strokeDasharray="2 3" />
          <line x1="40" y1="72" x2="120" y2="72" strokeDasharray="2 3" />
          {/* Attenuated RF wave & barrier line */}
          <path d="M 60 32 Q 70 25 80 32 T 100 32" />
          <line x1="80" y1="16" x2="80" y2="42" strokeDasharray="2 2" />
          <rect x="74" y="47" width="12" height="6" rx="1" />
        </svg>
      );

    case 'DOC-NTB-06':
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Notebook cover */}
          <rect x="44" y="16" width="74" height="68" rx="2" />
          {/* Stitched binding spine */}
          <line x1="56" y1="16" x2="56" y2="84" />
          <line x1="40" y1="26" x2="48" y2="26" />
          <line x1="40" y1="38" x2="48" y2="38" />
          <line x1="40" y1="50" x2="48" y2="50" />
          <line x1="40" y1="62" x2="48" y2="62" />
          <line x1="40" y1="74" x2="48" y2="74" />
          {/* Engineering grid block & index box */}
          <rect x="64" y="25" width="44" height="14" rx="1" />
          <line x1="64" y1="48" x2="108" y2="48" strokeDasharray="2 2" />
          <line x1="64" y1="58" x2="108" y2="58" strokeDasharray="2 2" />
          <line x1="64" y1="68" x2="108" y2="68" strokeDasharray="2 2" />
          <line x1="78" y1="45" x2="78" y2="74" strokeDasharray="2 2" />
          <line x1="94" y1="45" x2="94" y2="74" strokeDasharray="2 2" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 160 100" className="cad-svg" aria-hidden="true">
          {/* Generic calibration PCB block */}
          <rect x="36" y="22" width="88" height="56" rx="2" />
          <rect x="58" y="36" width="44" height="28" rx="1" />
          <circle cx="44" cy="30" r="2" />
          <circle cx="116" cy="30" r="2" />
          <circle cx="44" cy="70" r="2" />
          <circle cx="116" cy="70" r="2" />
          <line x1="80" y1="16" x2="80" y2="36" />
          <line x1="80" y1="64" x2="80" y2="84" />
          <line x1="30" y1="50" x2="58" y2="50" />
          <line x1="102" y1="50" x2="130" y2="50" />
        </svg>
      );
  }
}

export function ProductIcon({ sku, compact = false }: ProductIconProps) {
  return (
    <div
      className={compact ? 'product-schematic-frame compact' : 'product-schematic-frame'}
      aria-hidden="true"
    >
      <span className="schematic-corner-tag">{sku}</span>
      {renderSchematic(sku)}
    </div>
  );
}
