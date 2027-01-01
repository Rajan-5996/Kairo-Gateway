import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { RATINGS } from "./catalog";

export default function Rating({ name }: { name: string }) {
  const stars = RATINGS[name];
  if (!stars) return null;
  return (
    <p className="flex items-center gap-0.5" aria-label={`${stars} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn("size-3.5", n <= stars ? "fill-warning text-warning" : "text-muted-foreground/40")} />)}
      <span className="ml-1 text-xs text-muted-foreground">from our tests</span>
    </p>
  );
}
