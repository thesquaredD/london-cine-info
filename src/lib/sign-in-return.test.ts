import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  SIGN_IN_DEFAULT,
  SIGN_IN_RETURN_STORAGE,
  rememberSignInReturn,
  signInReturnFor,
  takeSignInReturn,
} from "./sign-in-return";

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

const at = (href: string) => signInReturnFor(new URL(href, "https://example.test"));

test("only the delete section of the account page is a sign-in return", () => {
  expect(at("/account#delete")).toBe("/account#delete");
  expect(at("/account")).toBeNull();
  expect(at("/account#profile")).toBeNull();
  expect(at("/watchlist#delete")).toBeNull();
  expect(at("https://evil.example/account#delete")).toBe("/account#delete");
});

test("a remembered return is used once, within 15 minutes", () => {
  rememberSignInReturn("/account#delete", 1_000);
  expect(takeSignInReturn(1_000 + 15 * 60 * 1000)).toBe("/account#delete");
  expect(takeSignInReturn(2_000)).toBe(SIGN_IN_DEFAULT);
  rememberSignInReturn("/account#delete", 1_000);
  expect(takeSignInReturn(1_001 + 15 * 60 * 1000)).toBe(SIGN_IN_DEFAULT);
  expect(store.has(SIGN_IN_RETURN_STORAGE)).toBe(false);
});

test("signing in from elsewhere forgets an earlier return", () => {
  rememberSignInReturn("/account#delete", 1_000);
  rememberSignInReturn(null);
  expect(takeSignInReturn(2_000)).toBe(SIGN_IN_DEFAULT);
});

test("stored values outside the fixed list never become a redirect", () => {
  for (const path of ["https://evil.example/", "//evil.example", "/account#profile", 5, null]) {
    store.set(SIGN_IN_RETURN_STORAGE, JSON.stringify({ path, at: 1_000 }));
    expect(takeSignInReturn(2_000)).toBe(SIGN_IN_DEFAULT);
  }
  store.set(SIGN_IN_RETURN_STORAGE, "not json");
  expect(takeSignInReturn(2_000)).toBe(SIGN_IN_DEFAULT);
  store.set(SIGN_IN_RETURN_STORAGE, JSON.stringify({ path: "/account#delete", at: 9_000 }));
  expect(takeSignInReturn(2_000)).toBe(SIGN_IN_DEFAULT);
});

test("storage failures fall back to the default", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  });
  expect(() => rememberSignInReturn("/account#delete")).not.toThrow();
  expect(takeSignInReturn()).toBe(SIGN_IN_DEFAULT);
});
