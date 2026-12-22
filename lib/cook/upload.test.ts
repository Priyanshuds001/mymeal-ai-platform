import { describe, expect, it } from "vitest";
import { MAX_BYTES, filePath, imageKind, uploadProblem } from "./upload";

describe("AC-CKR-10 which files are taken", () => {
  it("accepts the photo types the storage allows", () => {
    expect(imageKind("image/jpeg", "file:///a")).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(imageKind("image/png", "x")?.ext).toBe("png");
    expect(imageKind(undefined, "file:///p/IMG.WEBP")?.mime).toBe("image/webp");
    expect(imageKind("image/heic", "file:///a.heic")).toBeNull();
    expect(imageKind("application/pdf", "a.pdf")).toBeNull();
  });
  it("says why a file cannot be uploaded", () => {
    expect(uploadProblem("image/jpeg", 1000)).toBeNull();
    expect(uploadProblem(null, 1000)).toBe("Choose a JPG, PNG or WebP photo.");
    expect(uploadProblem("image/jpeg", MAX_BYTES + 1)).toBe("That photo is larger than 5 MB.");
    expect(uploadProblem("image/jpeg", 0)).toBe("That photo is empty.");
  });
  it("puts each file in the cook's own folder", () => {
    expect(filePath("cook-1", "photo_id", "abc", "jpg")).toBe("cook-1/photo_id/abc.jpg");
  });
});
