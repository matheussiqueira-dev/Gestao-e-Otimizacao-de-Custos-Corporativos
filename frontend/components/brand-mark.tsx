/** Three costs against a budget line; the last one crosses it. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="4" fill="#ffffff" />
      <rect x="5" y="7" width="12" height="4" fill="#1d5c43" />
      <rect x="5" y="14" width="15" height="4" fill="#1d5c43" />
      <rect x="5" y="21" width="22" height="4" fill="#b02a1f" />
      <rect x="21" y="4" width="2" height="24" fill="#17201b" />
    </svg>
  );
}
