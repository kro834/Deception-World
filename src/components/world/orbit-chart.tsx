/** Engraving behind the seven controls. The dial alone handles input and
 * rotation. All geometry is relative to the same 270-unit orbital radius. */
export function OrbitChart() {
  return (
    <svg viewBox="-360 -360 720 720" fill="none" focusable="false">
      <g stroke="currentColor">
        <circle r="321" strokeOpacity=".34" strokeWidth=".8" />
        <circle r="310" strokeOpacity=".6" strokeWidth="3" strokeDasharray="1 12.53" />
        <circle r="264" strokeOpacity=".36" strokeDasharray="2 7.216" />
        <circle r="199" strokeOpacity=".48" />
        <circle r="192" strokeOpacity=".35" strokeDasharray="130 20.8" />
        <g strokeOpacity=".33" transform="rotate(-27)">
          <ellipse rx="248" ry="101" />
          <ellipse rx="245" ry="92" strokeDasharray="2 7" />
          <path d="M-207 54Q-272 5-205-52M203-53Q264-7 216 48" strokeWidth="2" />
        </g>
        <g strokeOpacity=".22" transform="rotate(31)">
          <ellipse rx="243" ry="112" />
          <ellipse rx="181" ry="76" strokeDasharray="1 8" strokeWidth="2" />
        </g>
      </g>
      <g stroke="var(--chart-gold)">
        <circle r="304" strokeDasharray="68 12 3 12 68 314.52" transform="rotate(-15)" strokeOpacity=".75" />
        <circle r="213" strokeDasharray="1 8.294" strokeWidth="5" strokeOpacity=".6" />
        <path d="M-135-92A164 164 0 0 1 135-92M-135 92A164 164 0 0 0 135 92" opacity=".48" />
        {Array.from({ length: 4 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 90})`}>
            <path d="M-8-321L0-338 8-321 0-308Z M0-305V-284 M-5-296H5" />
            <path d="M-3-321L0-330 3-321 0-315Z" fill="var(--chart-gold)" />
            <path d="M0-229V-190 M-6-206L0-212 6-206 0-200Z" />
          </g>
        ))}
      </g>
      <g fill="currentColor">
        <path d="M-267-91l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM113 187l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM183-155l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
        <path d="M-199-102l48-22 20 15 30-41 53 10M67 134l41-17 36 15 27-36 34-12" stroke="currentColor" strokeOpacity=".44" fill="none" />
        <circle cx="-151" cy="-124" r="3.5" /><circle cx="-131" cy="-109" r="2" />
        <circle cx="-101" cy="-150" r="3" /><circle cx="-48" cy="-140" r="2" />
        <circle cx="108" cy="117" r="3.5" /><circle cx="144" cy="132" r="2" />
        <circle cx="171" cy="96" r="3" /><circle cx="205" cy="84" r="2" />
      </g>
      <g transform="translate(0 -111)" fill="var(--chart-gold)">
        <path d="M0-37 5-6 28 0 5 5 0 37-5 5-28 0-5-6Z" />
        <path d="M0-29V0L5-6ZM0 29V0L-5 5ZM-16-16 0-6 16-16 6 0 16 16 0 6-16 16-6 0Z" fill="currentColor" />
        <circle r="20" stroke="var(--chart-gold)" fill="none" />
        <circle r="4.5" fill="white" />
      </g>
    </svg>
  );
}
