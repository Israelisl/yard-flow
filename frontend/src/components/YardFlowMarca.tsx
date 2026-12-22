import { useId, type SVGProps } from 'react';

type MarcaProps = SVGProps<SVGSVGElement> & {
  titulo?: string;
};

/**
 * Logo horizontal inline (variante currentColor).
 * Herda a cor do tema via `currentColor`, mantendo as barras laranja (#E8590C) e azul-ardósia (#536B78).
 */
export function YardFlowLogoHorizontal({
  titulo = 'Yard Flow',
  className,
  ...props
}: MarcaProps) {
  const clipId = useId();
  const decorativo = props['aria-hidden'] === true || props['aria-hidden'] === 'true';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 317.1 61.6"
      role={decorativo ? undefined : 'img'}
      aria-label={decorativo ? undefined : titulo}
      className={className}
      {...props}
    >
      {decorativo ? null : <title>{titulo}</title>}
      <defs>
        <clipPath id={clipId}>
          <rect x="-2" y="0" width="159.8" height="20" />
        </clipPath>
      </defs>

      <g transform="translate(2,2.00) scale(0.9)">
        <path d="M13.00,10.00 L55.00,10.00 L54.20,19.00 L13.80,19.00Z" fill="#E8590C" />
        <path d="M10.07,22.00 L49.93,22.00 L49.13,31.00 L10.87,31.00Z" fill="#536B78" />
        <path d="M7.13,34.00 L44.87,34.00 L44.07,43.00 L7.93,43.00Z" fill="currentColor" />
        <path d="M4.20,46.00 L39.80,46.00 L39.00,55.00 L5.00,55.00Z" fill="currentColor" />
      </g>
      <g transform="translate(73.60,15.30) scale(1.55)" clipPath={`url(#${clipId})`}>
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinejoin="miter"
          strokeMiterlimit="12"
          strokeLinecap="butt"
        >
          <path transform="translate(0.00,0)" d="M0,0 L7,10.5 L14,0 M7,10.5 V20" />
          <path transform="translate(19.20,0)" d="M0,20 L7,0 L14,20 M3.2,13.8 H10.8" />
          <path
            transform="translate(38.40,0)"
            d="M1.7,20 V0 M1.7,1.7 H8.6 A4.4,4.4 0 0 1 8.6,10.5 H1.7 M7.6,10.5 L13.2,20"
          />
          <path transform="translate(57.60,0)" d="M1.7,0 V20 M1.7,1.7 H5 A8.3,8.3 0 0 1 5,18.3 H1.7" />
          <path transform="translate(84.60,0)" d="M1.7,20 V0 M0,1.7 H12.6 M1.7,10.2 H10.4" />
          <path transform="translate(102.80,0)" d="M1.7,0 V18.3 H12.6" />
          <path
            transform="translate(121.00,0)"
            d="M7,1.7 H7 A5.3,5.3 0 0 1 12.3,7 V13 A5.3,5.3 0 0 1 7,18.3 A5.3,5.3 0 0 1 1.7,13 V7 A5.3,5.3 0 0 1 7,1.7Z"
          />
          <path transform="translate(140.20,0)" d="M0,0 L3.6,20 L7.8,5 L12,20 L15.6,0" />
        </g>
      </g>
    </svg>
  );
}

/**
 * Símbolo inline (variante currentColor).
 * Herda a cor do tema via `currentColor`, mantendo as barras laranja (#E8590C) e azul-ardósia (#536B78).
 */
export function YardFlowSimbolo({
  titulo = 'Yard Flow símbolo',
  className,
  ...props
}: MarcaProps) {
  const decorativo = props['aria-hidden'] === true || props['aria-hidden'] === 'true';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      role={decorativo ? undefined : 'img'}
      aria-label={decorativo ? undefined : titulo}
      className={className}
      {...props}
    >
      {decorativo ? null : <title>{titulo}</title>}
      <path d="M13.00,10.00 L55.00,10.00 L54.20,19.00 L13.80,19.00Z" fill="#E8590C" />
      <path d="M10.07,22.00 L49.93,22.00 L49.13,31.00 L10.87,31.00Z" fill="#536B78" />
      <path d="M7.13,34.00 L44.87,34.00 L44.07,43.00 L7.93,43.00Z" fill="currentColor" />
      <path d="M4.20,46.00 L39.80,46.00 L39.00,55.00 L5.00,55.00Z" fill="currentColor" />
    </svg>
  );
}
