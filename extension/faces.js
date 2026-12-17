// ReachOut mood faces: 8 original cat faces, from very unhappy (1) to ecstatic (8).
// Pure SVG so they stay crisp at any size. Shared by the conversation window.
(function () {
  const BG = ["#4F6BC9", "#6F84D6", "#8F9DBD", "#9CC5B4", "#C5D97E", "#F6D25A", "#F9A64A", "#F7799E"];
  const EAR_TILT = [38, 26, 16, 6, 0, -4, -8, -12]; // droopy → perky
  const FUR = "#FFF8EE", PATCH = "#F2A46A", INK = "#2E2A3A", PINK = "#F49AAE", TEAR = "#7CC6F2";

  const ear = (side, tilt) => {
    const s = side === "L" ? 1 : -1;
    const cx = side === "L" ? 19 : 45;
    // Rotate around the ear base so sad ears fold outward and down.
    return `<g transform="rotate(${-s * tilt} ${cx} 24)">
      <path d="M${cx - 8 * s} 27 L${cx - 3 * s} 7 L${cx + 8 * s} 21 Z" fill="${PATCH}"/>
      <path d="M${cx - 4.5 * s} 24 L${cx - 2 * s} 12 L${cx + 4 * s} 20 Z" fill="${PINK}"/>
    </g>`;
  };

  const eyes = {
    1: `<path d="M20 34 q4 -4 8 0" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
        <path d="M36 34 q4 -4 8 0" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
        <path d="M19 29 l8 2.5 M45 29 l-8 2.5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
        <path d="M21 36 q-1.5 8 0.5 14 q2.5 -6 0.5 -14z" fill="${TEAR}"/>
        <path d="M43 36 q1.5 8 -0.5 14 q-2.5 -6 -0.5 -14z" fill="${TEAR}"/>`,
    2: `<circle cx="24" cy="34" r="3.4" fill="${INK}"/><circle cx="40" cy="34" r="3.4" fill="${INK}"/>
        <circle cx="25" cy="33" r="1.1" fill="#fff"/><circle cx="41" cy="33" r="1.1" fill="#fff"/>
        <path d="M19 28 l8 -2.5 M45 28 l-8 -2.5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
        <path d="M41 38.5 q-2 4 0 6.5 q2 -2.5 0 -6.5z" fill="${TEAR}"/>`,
    3: `<path d="M24 33 m-3.6 0 a3.6 3.6 0 0 0 7.2 0z M40 33 m-3.6 0 a3.6 3.6 0 0 0 7.2 0z" fill="${INK}" transform="translate(0 0.6)"/>
        <path d="M19.8 34.4 L28.4 32.2 M44.2 34.4 L35.6 32.2" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M19 29.5 q4 -1.6 8 .4 M45 29.5 q-4 -1.6 -8 .4" stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>`,
    4: `<circle cx="24" cy="34" r="3.2" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
        <circle cx="40" cy="34" r="3.2" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
        <circle cx="25.8" cy="34" r="1.7" fill="${INK}"/><circle cx="41.8" cy="34" r="1.7" fill="${INK}"/>
        <path d="M36.5 28.5 q3.5 -2.5 7 -0.5" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
    5: `<circle cx="24" cy="34" r="3" fill="${INK}"/><circle cx="40" cy="34" r="3" fill="${INK}"/>
        <circle cx="25" cy="33" r="1" fill="#fff"/><circle cx="41" cy="33" r="1" fill="#fff"/>`,
    6: `<ellipse cx="24" cy="33.5" rx="3.3" ry="3.8" fill="${INK}"/><ellipse cx="40" cy="33.5" rx="3.3" ry="3.8" fill="${INK}"/>
        <circle cx="25.2" cy="32.2" r="1.3" fill="#fff"/><circle cx="41.2" cy="32.2" r="1.3" fill="#fff"/>`,
    7: `<path d="M20 35 q4 -6 8 0 M36 35 q4 -6 8 0" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
    8: `<path d="M24 28.5 l1.6 3.4 3.7 .4 -2.8 2.5 .8 3.7 -3.3 -1.9 -3.3 1.9 .8 -3.7 -2.8 -2.5 3.7 -.4z" fill="#FFC531" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>
        <path d="M40 28.5 l1.6 3.4 3.7 .4 -2.8 2.5 .8 3.7 -3.3 -1.9 -3.3 1.9 .8 -3.7 -2.8 -2.5 3.7 -.4z" fill="#FFC531" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`,
  };

  const mouths = {
    1: `<path d="M26 47 q6 -7 12 0 q-6 3 -12 0z" fill="${INK}"/>`,
    2: `<path d="M27 46 q5 -4.5 10 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
    3: `<path d="M28 46 q4 -2.6 8 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    4: `<path d="M26.5 45 q2 -2 3.7 0 t3.7 0 t3.7 0" stroke="${INK}" stroke-width="1.9" fill="none" stroke-linecap="round"/>`,
    5: `<path d="M28 44.5 h8" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`,
    6: `<path d="M27 43 q2.5 3 5 0 q2.5 3 5 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    7: `<path d="M25.5 42.5 q6.5 9 13 0z" fill="${INK}"/><path d="M29 46.3 q3 2.4 6 0 q-3 -2 -6 0z" fill="#F27A8E"/>`,
    8: `<path d="M24 41.5 q8 12 16 0z" fill="${INK}"/><path d="M28 46.5 q4 3.2 8 0 q-4 -2.6 -8 0z" fill="#F27A8E"/>`,
  };

  const sparkle = (x, y, r) =>
    `<path d="M${x} ${y - r} q${r * .2} ${r * .8} ${r} ${r} q${-r * .8} ${r * .2} ${-r} ${r} q${-r * .2} ${-r * .8} ${-r} ${-r} q${r * .8} ${-r * .2} ${r} ${-r}z" fill="#fff"/>`;

  function faceSVG(v, size = 56) {
    const i = v - 1;
    const blush = v >= 6 ? `<ellipse cx="18.5" cy="42" rx="3.6" ry="2.2" fill="${PINK}" opacity=".75"/>
                            <ellipse cx="45.5" cy="42" rx="3.6" ry="2.2" fill="${PINK}" opacity=".75"/>` : "";
    const extras = v === 8 ? sparkle(12, 16, 3.6) + sparkle(52, 14, 2.8) + sparkle(54, 50, 2.4)
      : v === 1 ? `<path d="M15 13 q3 -4 7 -1 q3 -3 6 0.5 q3 3.5 -1.5 4 h-10 q-4 0 -1.5 -3.5z" fill="#DCE3F5" opacity=".95"/>` : "";
    return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="${BG[i]}"/>
      ${extras}
      ${ear("L", EAR_TILT[i])}${ear("R", EAR_TILT[i])}
      <ellipse cx="32" cy="38" rx="21" ry="18" fill="${FUR}"/>
      <path d="M17 30 q5 -8 13 -6 q-6 3 -13 6z" fill="${PATCH}" opacity=".85"/>
      ${blush}
      ${eyes[v]}
      <path d="M30 40 h4 l-2 2.2z" fill="${PINK}"/>
      <path d="M11 41 h6 M11 44.5 l6 -1.2 M53 41 h-6 M53 44.5 l-6 -1.2" stroke="#C9BBA8" stroke-width="1" stroke-linecap="round"/>
      ${mouths[v]}
    </svg>`;
  }

  const LABELS = ["Very unhappy", "Sad", "Down", "Meh", "Okay", "Good", "Happy", "Ecstatic"];
  window.ReachOutFaces = { faceSVG, LABELS, count: 8 };
})();
