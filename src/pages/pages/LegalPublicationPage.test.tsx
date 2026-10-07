import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { useAuth } from "../../auth/auth-context";
import { LocaleProvider } from "../../preferences/locale-context";
import { LegalPublicationPage } from "./LegalPublicationPage";

vi.mock("../../auth/auth-context", () => ({ useAuth: vi.fn() }));
vi.mock("./LegalFields", () => ({ LegalFields: () => null }));

it("publishes only the saved revision after explicit confirmation", async () => {
  document.cookie = "hhc_admin_locale=en; Path=/";
  const draft = {
    scope: "common",
    version: 7,
    termsVersion: "t1",
    privacyNoticeVersion: "p1",
    translations: {},
  };
  const legal = {
    getLegalDraft: vi.fn().mockResolvedValue(draft),
    saveLegalDraft: vi
      .fn()
      .mockImplementation(async (_scope, _version, value) => ({
        ...value,
        version: 8,
      })),
    publishLegalDraft: vi.fn().mockResolvedValue({}),
  };
  vi.mocked(useAuth).mockReturnValue({
    cmsApi: { legal },
    profile: {
      permissions: ["cms:pages:read", "cms:pages:write", "cms:pages:publish"],
    },
  } as never);
  // The fields are isolated here; immutable document validation is covered by the producer and shared client.
  draft.translations = Object.fromEntries(
    ["zh-Hant", "zh-Hans", "en", "ja", "ko"].map((locale) => [
      locale,
      { terms: {}, privacy: {} },
    ]),
  );
  const router = createMemoryRouter(
    [
      {
        path: "/content/legal/:scope",
        element: (
          <LocaleProvider>
            <LegalPublicationPage />
          </LocaleProvider>
        ),
      },
    ],
    { initialEntries: ["/content/legal/common"] },
  );
  render(<RouterProvider router={router} />);
  const user = userEvent.setup();
  const field = await screen.findByRole("textbox", { name: "Terms version" });
  await user.clear(field);
  await user.type(field, "t2");
  const unload = new Event("beforeunload", {cancelable:true}); window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true);
  expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
  expect(legal.publishLegalDraft).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled(),
  );
  expect(legal.saveLegalDraft).toHaveBeenCalledWith(
    "common",
    7,
    expect.objectContaining({ termsVersion: "t2" }),
  );
  await user.click(screen.getByRole("button", { name: "Publish" }));
  expect(legal.publishLegalDraft).not.toHaveBeenCalled();
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Publish",
    }),
  );
  await waitFor(() =>
    expect(legal.publishLegalDraft).toHaveBeenCalledWith("common", 8),
  );
});
