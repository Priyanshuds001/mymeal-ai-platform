import { describe, expect, it } from "vitest";
import { reviewCook, type CookApplication } from "./verification";
import type { SessionUser } from "../auth/types";

const ops: SessionUser = { role: "admin", adminRole: "operations", active: true };
const superAdmin: SessionUser = { role: "admin", adminRole: "super_admin", active: true };
const support: SessionUser = { role: "admin", adminRole: "support", active: true };
const app = (over: Partial<CookApplication> = {}): CookApplication => ({ status: "submitted", backgroundRecorded: false, ...over });

describe("cook verification (AC-ADM-04, 05)", () => {
  it("moves forward one step at a time", () => {
    expect(reviewCook(ops, app(), "documents_checked")).toMatchObject({ ok: true, application: { status: "documents_checked", backgroundRecorded: false } });
    expect(reviewCook(ops, app({ status: "documents_checked" }), "background_check", { backgroundRecorded: true })).toMatchObject({ ok: true, application: { status: "background_check", backgroundRecorded: true } });
  });

  it("cannot skip a step or go back", () => {
    expect(reviewCook(ops, app(), "background_check")).toMatchObject({ ok: false });
    expect(reviewCook(ops, app(), "approved")).toMatchObject({ ok: false });
    expect(reviewCook(ops, app({ status: "background_check", backgroundRecorded: true }), "submitted")).toMatchObject({ ok: false });
    expect(reviewCook(ops, app({ status: "approved", backgroundRecorded: true }), "documents_checked")).toMatchObject({ ok: false });
  });

  it("approving needs the background check recorded", () => {
    expect(reviewCook(ops, app({ status: "background_check", backgroundRecorded: false }), "approved")).toMatchObject({ ok: false, error: expect.stringMatching(/background/i) });
    expect(reviewCook(ops, app({ status: "background_check", backgroundRecorded: true }), "approved")).toMatchObject({ ok: true, application: { status: "approved" } });
  });

  it("entering the background check step needs its result recorded, so an empty flag cannot skip it", () => {
    expect(reviewCook(ops, app({ status: "documents_checked" }), "background_check")).toMatchObject({ ok: false });
  });

  it("rejecting needs a reason, from any step before the end", () => {
    for (const status of ["submitted", "documents_checked", "background_check"] as const) {
      expect(reviewCook(ops, app({ status }), "rejected")).toMatchObject({ ok: false, error: expect.stringMatching(/reason/i) });
      expect(reviewCook(ops, app({ status }), "rejected", { reason: "ID does not match" })).toMatchObject({ ok: true, application: { status: "rejected" }, reason: "ID does not match" });
    }
    expect(reviewCook(ops, app({ status: "rejected" }), "rejected", { reason: "again" })).toMatchObject({ ok: false });
  });

  it("a blank reason is not a reason", () => {
    expect(reviewCook(ops, app(), "rejected", { reason: "   " })).toMatchObject({ ok: false });
  });

  it("only a super admin can reopen a rejected application, with a reason", () => {
    expect(reviewCook(ops, app({ status: "rejected" }), "submitted", { reason: "new papers" })).toMatchObject({ ok: false });
    expect(reviewCook(superAdmin, app({ status: "rejected" }), "submitted")).toMatchObject({ ok: false });
    expect(reviewCook(superAdmin, app({ status: "rejected" }), "submitted", { reason: "new papers" })).toMatchObject({ ok: true, application: { status: "submitted", backgroundRecorded: false } });
  });

  it("support, other roles and inactive admins cannot review at all", () => {
    expect(reviewCook(support, app(), "documents_checked")).toMatchObject({ ok: false });
    expect(reviewCook({ role: "cook", adminRole: null, active: true }, app(), "documents_checked")).toMatchObject({ ok: false });
    expect(reviewCook({ ...ops, active: false }, app(), "documents_checked")).toMatchObject({ ok: false });
  });

  it("an unknown status or target is refused, not passed on", () => {
    expect(reviewCook(ops, app(), "teleported" as never)).toMatchObject({ ok: false });
    expect(reviewCook(ops, { status: "weird" as never, backgroundRecorded: false }, "approved")).toMatchObject({ ok: false });
  });
});
