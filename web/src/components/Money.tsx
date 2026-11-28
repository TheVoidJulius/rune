// Rupee amounts inside signage type. Big Shoulders has no ₹ glyph, so the
// symbol is set in the text face and only the digits use the signage face.
export default function Money({ value }: { value: number }) {
  return (
    <span className="tabular whitespace-nowrap">
      <span className="mr-[0.06em] font-sans text-[0.72em] font-semibold">₹</span>
      {value.toLocaleString("en-IN")}
    </span>
  );
}
