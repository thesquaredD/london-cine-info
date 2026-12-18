import { clearAllChanges } from "@/films/chips";
import { useView, useViewStore } from "@/films/view-context";
import { Banner, Notice } from "@/ui/notice";
import { usable, type WatchlistAccess } from "./eligibility";
import { usePersonal } from "./personal";
import { openWatchlistSetup } from "./setup";

const filmsText = (count: number) =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? "film" : "films"}`;

/**
 * What a list shows instead of "No films match" while My watchlist is on. Setup states (sign
 * in, connect, import, failed) are kept apart from recovery states (an empty list, nothing on
 * the list showing now, nothing matching the other filters). Every state can turn the filter
 * off; none of them disconnects Letterboxd. Neutral wording: none of these is an error the
 * reader made.
 */
export function WatchlistEmpty({ access }: { access: WatchlistAccess }) {
  const state = useView();
  const store = useViewStore();
  // Both ways out start the list again at its first result, as a navigation reset does;
  // otherwise the list can open scrolled into the films that replace this notice.
  const turnOff = {
    label: "Turn off My watchlist",
    onPress: () => store.reset({ ...state, watchlist: false, page: 1 }),
  };
  const account = { label: "Open Account", onPress: () => openWatchlistSetup("profile") };
  switch (access.status) {
    case "loading":
      return <Notice title="Loading your watchlist…" />;
    case "needsSignIn":
      return (
        <Notice
          title="Sign in to see your watchlist"
          body="My watchlist shows the films on your public Letterboxd watchlist. Sign in, then connect Letterboxd in Account."
          action={{ label: "Sign in", onPress: () => openWatchlistSetup("sign-in") }}
          secondary={turnOff}
        />
      );
    case "needsConnection":
      return (
        <Notice
          title="Connect Letterboxd to use My watchlist"
          body="Add your Letterboxd username in Account. Your watchlist must be public on Letterboxd."
          action={{ label: "Connect Letterboxd", onPress: () => openWatchlistSetup("profile") }}
          secondary={turnOff}
        />
      );
    case "needsImport":
      return access.updating ? (
        <Notice
          title="Importing your watchlist"
          body="Your films appear here when the import finishes. You can follow it in Account."
          action={account}
          secondary={turnOff}
        />
      ) : (
        <Notice
          title="Your watchlist isn’t imported yet"
          body="Import it from Account, then your films appear here."
          action={account}
          secondary={turnOff}
        />
      );
    case "failed":
      return (
        <Notice
          title="Your watchlist couldn’t be imported"
          body={`${access.message} You can try again from Account.`}
          action={account}
          secondary={turnOff}
        />
      );
  }
  if (!usable(access)) return null;
  if (access.imported === 0)
    return (
      <Notice
        title="Your watchlist is empty"
        body="Add films to your public watchlist on Letterboxd, then refresh it in Account."
        action={account}
        secondary={turnOff}
      />
    );
  if (access.showing === 0)
    return (
      <Notice
        title="None of your watchlist films is showing"
        body={`None of the ${filmsText(access.imported)} on your watchlist has a screening listed in London now. New listings arrive every day.`}
        action={turnOff}
      />
    );
  return (
    <Notice
      title="No watchlist films match"
      body={`${filmsText(access.showing)} on your watchlist ${access.showing === 1 ? "is" : "are"} showing, but none match this list’s other filters.`}
      action={{
        label: "Show all my watchlist films",
        onPress: () =>
          store.reset({ ...state, ...clearAllChanges(state), search: "", watchlist: true }),
      }}
      secondary={turnOff}
    />
  );
}

/** Above a list filtered by a watchlist that is being re-imported or is out of date. */
export function WatchlistBanner() {
  const state = useView();
  const { watchlist: access } = usePersonal();
  if (!state.watchlist || access.status !== "stale") return null;
  return (
    <Banner>
      {access.updating
        ? "Showing your last import while your watchlist updates."
        : "Showing your last import. Refresh it in Account if your watchlist has changed."}
    </Banner>
  );
}
