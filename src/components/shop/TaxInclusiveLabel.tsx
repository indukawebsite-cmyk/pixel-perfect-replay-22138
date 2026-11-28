export function TaxInclusiveLabel({ price }: { price: number | null }) {
  if (price === null) return null;
  return (
    <p className="mt-1 text-[0.6875rem] font-normal leading-relaxed tracking-normal text-muted-foreground">
      MRP incl. of all taxes
    </p>
  );
}