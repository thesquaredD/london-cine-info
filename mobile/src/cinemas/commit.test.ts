import { describe, expect, it, vi } from "vitest";
import { AccountError } from "@readograph/core/account";
import { createViewStore, initialView } from "../films/view-store";
import { commitPicker } from "./commit";
import { createCinemasStore, type CinemaRequest } from "./store";

const browserId = "11111111-1111-4111-8111-111111111111";
function setup() {
  let value: string | null = JSON.stringify({ browserId, venues: [] });
  const storage = {
    read: vi.fn(async () => value),
    write: vi.fn(async (next: string) => {
      value = next;
    }),
  };
  const request = vi.fn<(path: string, method?: string, body?: unknown) => Promise<unknown>>(
    async () => ({ venues: ["rio"], version: 1 }),
  );
  const cinemas = createCinemasStore(storage, () => browserId);
  const account = (userId = "a", generation = 1) => ({
    userId,
    generation,
    request: request as unknown as CinemaRequest,
  });
  return { cinemas, request, account };
}

describe("saving from the picker", () => {
  it("sends the version the picker opened with, so a reload cannot hide another device's save", async () => {
    const x = setup();
    await x.cinemas.setAccount(x.account());
    const base = x.cinemas.getState().version; // the picker opens on version 1
    // Phone B saves; returning to the foreground reloads version 2 under the open picker.
    x.request.mockResolvedValueOnce({ venues: ["barbican"], version: 2 });
    await x.cinemas.reload();
    expect(x.cinemas.getState().version).toBe(2);
    x.request.mockRejectedValueOnce(new AccountError("changed", 409));
    const target = createViewStore(initialView("/"));
    const result = await commitPicker(x.cinemas, ["rio", "castle"], base, target);
    expect(x.request).toHaveBeenLastCalledWith("/api/cinemas", "PUT", {
      venues: ["rio", "castle"],
      version: 1,
    });
    expect(result).toBe("conflict");
    expect(x.cinemas.getState()).toMatchObject({ conflict: true, acknowledged: ["barbican"] });
    expect(target.getState().myCinemas).toBeFalsy();
    // A retry keeps the base version rather than adopting the newer one.
    expect(await x.cinemas.retry()).toBe(false);
  });
  it("applies a successful save to the store that opened the picker and to no other", async () => {
    const x = setup();
    await x.cinemas.setAccount(x.account());
    const films = createViewStore(initialView("/"));
    const discover = createViewStore(initialView("/classics"));
    x.request.mockResolvedValueOnce({ venues: ["rio", "castle"], version: 2 });
    // Nothing else holds the picker: this is the path taken after the sheet was swiped away.
    expect(await commitPicker(x.cinemas, ["rio", "castle"], 1, discover)).toBe("saved");
    expect(discover.getState()).toMatchObject({
      myCinemas: true,
      filters: { venue: ["rio", "castle"] },
    });
    expect(films.getState().myCinemas).toBeFalsy();
  });
  it("discards a save that an identity change overtook", async () => {
    const x = setup();
    await x.cinemas.setAccount(x.account());
    let finish!: (value: unknown) => void;
    x.request.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const target = createViewStore(initialView("/"));
    const pending = commitPicker(x.cinemas, ["rio"], 1, target);
    x.request.mockResolvedValueOnce({ venues: ["other"], version: 9 });
    await x.cinemas.setAccount(x.account("b", 2));
    finish({ venues: ["rio"], version: 2 });
    expect(await pending).not.toBe("saved");
    expect(target.getState().myCinemas).toBeFalsy();
    expect(x.cinemas.getState()).toMatchObject({ userId: "b", acknowledged: ["other"] });
  });
});
