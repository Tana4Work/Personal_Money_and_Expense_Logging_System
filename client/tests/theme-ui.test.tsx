import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.js";

// UI-specs.md v2.2 "Light theme": TEST-121 AC-118-UI.

const user = { id: 1, name: "Demo User", email: "demo.user@money.local", role: "USER" };
function mockSignedInApi() {
  const replies: Record<string, unknown> = {
    "/api/auth/me": { user },
    "/api/accounts": [{ id: 1, name: "Bank", type: "CASH", subtype: "BANK", openingBalance: "0", openingBalanceDate: null, archivedAt: null, createdAt: "2026-11-01T00:00:00.000Z" }],
    "/api/summaries/balances": { accounts: [{ accountId: 1, balance: "0" }] },
    "/api/summaries": { income: "0", expenses: "0", loansGivenOutstanding: "0", loansTakenOutstanding: "0" },
    "/api/transactions": [],
  };
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const path = new URL(String(input), "http://localhost").pathname;
    if (!(path in replies)) throw new Error(`Unmocked request: ${path}`);
    return Promise.resolve({ ok: true, status: 200, json: async () => replies[path] } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const theme = () => document.documentElement.getAttribute("data-bs-theme");

describe("Light theme (UI-specs v2.2)", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); sessionStorage.clear(); localStorage.clear();
    document.documentElement.removeAttribute("data-bs-theme");
  });

  it("TEST-121 switches between dark and light, remembers the choice and sends no request (AC-118-UI)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const actor = userEvent.setup();
    const { unmount } = render(<App />);

    await screen.findByRole("heading", { name: "Welcome back" });
    expect(theme()).toBe("dark");
    await actor.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(theme()).toBe("light");
    expect(localStorage.getItem("pmels-theme")).toBe("light");
    expect(screen.getByRole("button", { name: "Switch to dark theme" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();

    // A stored choice is used on the next load, inside the signed-in app as well.
    document.documentElement.removeAttribute("data-bs-theme");
    sessionStorage.setItem("pmels-session-token", "user-session");
    const apiMock = mockSignedInApi();
    render(<App />);
    await screen.findByRole("heading", { name: "Welcome, Demo User" });
    expect(theme()).toBe("light");
    const requestsAfterLoad = apiMock.mock.calls.length;
    const topbar = within(screen.getByRole("banner"));
    await actor.click(topbar.getByRole("button", { name: "Switch to dark theme" }));
    expect(theme()).toBe("dark");
    expect(localStorage.getItem("pmels-theme")).toBe("dark");
    expect(topbar.getByRole("button", { name: "Switch to light theme" })).toBeInTheDocument();
    expect(apiMock.mock.calls.length).toBe(requestsAfterLoad);
  });
});
