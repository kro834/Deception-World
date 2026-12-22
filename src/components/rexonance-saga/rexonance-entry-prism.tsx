/** Each half has its own moving origin. The two recesses meet under the
 * second call, in the profile of the driver's silver housing. */
export function PrismTitle() {
  return (
    <div className="rx-prism-title">
      {["left", "right"].map((side) => (
        <svg key={side} viewBox="0 0 480 300" fill="none" focusable="false">
          <path d="M481 38H404L376 55H154L79 127V173L154 245H376L404 262H481"
            stroke="currentColor" strokeWidth="1.5" />
          <path d="M466 48H409L381 65H159L96 127V173L159 235H381L409 252H466"
            stroke="currentColor" strokeOpacity=".52" strokeWidth="3" />
          <path d="M348 54H154L79 127V173L154 245H348L323 232H163L104 172V128L163 68H323Z"
            fill="currentColor" opacity=".12" />
          <path d="M179 32H318L328 42H143L55 130H15L6 141H61L154 48Z
            M179 268H318L328 258H143L55 170H15L6 159H61L154 252Z"
            fill="currentColor" opacity=".58" />
          <path d="M469 29H414L386 46H356M469 271H414L386 254H356M10 150H119"
            stroke="#ffdfad" strokeWidth="2" />
          <path d="M93 128L98 145L124 150L98 155L93 172L88 155L62 150L88 145Z" fill="#eafaff" />
          <path d="M105 81L132 54M118 81L145 54M105 219L132 246M118 219L145 246"
            stroke="currentColor" strokeWidth="3" />
        </svg>
      ))}
    </div>
  );
}

/** A single turn of the orbital rails around the fixed wearer. */
export function PrismOrbit() {
  return (
    <div className="rx-prism-orbit">
      {["left", "right"].map((side) => (
        <svg key={side} viewBox="0 0 560 900" fill="none" focusable="false">
          <path d="M465 75C136 107 12 414 104 663C165 819 358 833 508 719"
            stroke="currentColor" strokeWidth="1.5" />
          <path d="M210 164C32 344 33 522 101 674M118 702C193 812 310 822 407 782"
            stroke="currentColor" strokeOpacity=".72" strokeDasharray="1 11" strokeWidth="5" />
          <path d="M370 209C65 285 53 582 115 702C74 571 95 293 370 209Z"
            fill="currentColor" opacity=".38" />
          <path d="M134 263L123 292L110 304L117 276ZM83 547L91 570L81 597L73 571Z
            M168 746L186 764L218 777L193 759Z" fill="currentColor" />
          <path d="M83 533L86 568L106 571L86 574L83 610L80 574L59 571L80 568Z"
            fill="#f9edce" />
        </svg>
      ))}
    </div>
  );
}
