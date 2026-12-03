import { useId } from 'react';

export const CHASSIS_SIZE = 400;

export function RoboChassis({ powered }: { powered: boolean }) {
  const id = useId();
  const silver = `${id}-silver`;
  const steel = `${id}-steel`;

  return (
    <svg viewBox={`0 0 ${CHASSIS_SIZE} ${CHASSIS_SIZE}`} className="robo-chassis-art" aria-hidden="true">
      <defs>
        <linearGradient id={silver} x2="0" y2="1">
          <stop stopColor="#f3f3ec" />
          <stop offset="1" stopColor="#acb5b6" />
        </linearGradient>
        <linearGradient id={steel} x2="0" y2="1">
          <stop stopColor="#686d6f" />
          <stop offset="1" stopColor="#303539" />
        </linearGradient>
      </defs>

      {/* Rubber cradle and the frame behind the removable parts. */}
      <ellipse cx="200" cy="374" rx="141" ry="16" fill="#111315" opacity=".65" />
      <path d="M98 371l18-22h168l18 22-12 9H110z" fill="#3d4042" stroke="#535759" />
      <path d="M98 371h204l-12 9H110z" fill="#232628" />
      <path d="M186 239h28v81l14 9v18h-56v-18l14-9z" fill={`url(#${steel})`} stroke="#777e82" strokeWidth="2" />
      <path d="M132 328h136l12 12-12 14H132l-12-14z" fill="#737b80" stroke="#969b99" strokeWidth="2" />
      <path d="M147 335h106v12H147z" fill="#25292b" />
      <path d="M156 339h16m56 0h16" stroke="#aa8251" strokeWidth="3" />

      {/* Machined neck, shoulders and hip couplings. */}
      <path d="M179 114h42v31h-42z" fill="#838a8d" stroke="#a7aeaf" strokeWidth="2" />
      <path d="M175 108h50v13h-50z" fill="#c4c9c6" stroke="#5c6365" strokeWidth="2" />
      <path d="M184 112h32v6h-32z" fill="#373b3d" />
      <path d="M114 151h172v18H114z" fill="#656e73" stroke="#8e989a" strokeWidth="2" />
      <path d="M150 233h100v20l-14 12h-72l-14-12z" fill={`url(#${steel})`} stroke="#9ea8aa" strokeWidth="2" />
      <path d="M152 244h26v18h-24l-2-6zm70 0h26v12l-2 6h-24z" fill="#b1b9ba" stroke="#606a6e" strokeWidth="2" />
      <path d="M156 251h13v6h-13zm75 0h13v6h-13z" fill="#363a3c" />

      {/* Painted body panels frame the recessed battery compartment. */}
      <path d="M159 128h82l25 19v62l-16 35-23 12h-54l-23-12-16-35v-62z"
        fill="#222629" stroke="#15191b" strokeWidth="6" strokeLinejoin="round" />
      <path d="M159 128h82l25 19v62l-16 35-23 10h-54l-23-10-16-35v-62z"
        fill={`url(#${silver})`} stroke="#8c9799" strokeWidth="2" strokeLinejoin="round" />
      <path d="M135 151l20-16v28l-20 18zM245 135l20 16v30l-20-18z" fill="#a92542" />
      <path d="M142 194v15l14 29 15 7m87-51v15l-14 29-15 7"
        fill="none" stroke="#868f91" strokeWidth="2" strokeLinecap="round" />
      <path d="M166 148h68l10 10v68l-10 11h-68l-10-11v-68z" fill="#656e71" stroke="#f6f5ed" strokeWidth="2" />
      <path d="M173 156h54l10 9v56l-9 8h-56l-9-8v-56z" fill="#24292c" stroke="#131619" strokeWidth="2" />
      <path d="M178 162v10m10-10v10m24-10v10m10-10v10" stroke="#bf9665" strokeWidth="3" strokeLinecap="round" />
      <path d="M177 217h46m-41-5h36" stroke="#525a5d" strokeWidth="2" strokeLinecap="round" />
      <path d="M179 245h42" stroke="#444d4f" strokeWidth="4" strokeLinecap="round" />
      <circle cx="200" cy="245" r="3" fill={powered ? '#7feaaf' : '#8c9494'} />

      <circle cx="124" cy="160" r="13" fill="#9da5a6" stroke="#454b4e" strokeWidth="2" />
      <circle cx="276" cy="160" r="13" fill="#9da5a6" stroke="#454b4e" strokeWidth="2" />
      <circle cx="124" cy="160" r="6" fill="#24282a" />
      <circle cx="276" cy="160" r="6" fill="#24282a" />
      <circle cx="149" cy="220" r="2" fill="#444c4e" />
      <circle cx="251" cy="220" r="2" fill="#444c4e" />
    </svg>
  );
}
