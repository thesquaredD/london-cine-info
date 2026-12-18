import { Notice } from "@/ui/notice";
import type { ComparisonAccess } from "@/watchlist/eligibility";
import { useClearComparison, useEditComparison } from "./together";

/**
 * Films home's empty state while it shows a Find a film together comparison (plan 06C): the
 * lists are still loading, one of them cannot be used now (a friend removed, an import gone,
 * a public list that failed), or nothing on them matches the other filters. Each offers a way
 * to change who's coming and a way to remove the comparison (other filters stay on, so it does
 * not promise every film); none falls back to every film by itself.
 */
export function ComparisonEmpty({ comparison }: { comparison: ComparisonAccess }) {
  const edit = useEditComparison();
  const clear = useClearComparison();
  const change = { label: "Change who's coming", onPress: edit };
  const off = { label: "Remove the comparison", onPress: clear };
  if (comparison.status === "loading")
    return <Notice title="Loading watchlists…" secondary={off} />;
  if (comparison.status === "unavailable")
    return (
      <Notice
        title="These watchlists can't be compared now"
        body={comparison.reason}
        action={change}
        secondary={off}
      />
    );
  return (
    <Notice
      title="Nothing on these watchlists matches"
      body="None of the films they want to see is showing with these filters. Try fewer filters, or change who's coming."
      action={change}
      secondary={off}
    />
  );
}
