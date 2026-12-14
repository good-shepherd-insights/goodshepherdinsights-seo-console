import { sort } from "remeda";
import type { OverviewCardId } from "@/types/schemas/dashboard";

/** The cards in the person's saved order; cards it lacks keep their place at the end. */
export function orderOverviewCards<T extends { key: OverviewCardId }>(
  cards: readonly T[],
  savedOrder: readonly OverviewCardId[] | null,
): T[] {
  if (!savedOrder) return [...cards];
  const rank = new Map(savedOrder.map((key, index) => [key, index]));
  return sort(
    cards,
    (a, b) =>
      (rank.get(a.key) ?? Number.MAX_SAFE_INTEGER) -
      (rank.get(b.key) ?? Number.MAX_SAFE_INTEGER),
  );
}

/** Move visible cards through the saved order without losing hidden cards. */
export function mergeOverviewCardOrder(
  current: readonly OverviewCardId[],
  visible: readonly OverviewCardId[],
): OverviewCardId[] {
  const moved = new Set(visible);
  const next = [...visible];
  return current.map((key) => (moved.has(key) ? next.shift()! : key));
}
