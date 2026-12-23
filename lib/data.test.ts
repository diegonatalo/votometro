import { afterEach, describe, expect, it, vi } from "vitest";
import { loadMunicipalities, loadNational, loadOvertime, loadStates, loadStatesTopo } from "@/lib/data";

afterEach(() => vi.restoreAllMocks());

describe("data", () => {
  // On the server that renders link previews, the files of `public` are not on the disk.
  it("loads without the public folder on the disk", () => {
    vi.spyOn(process, "cwd").mockReturnValue("/sem-a-pasta-public");
    expect(loadNational()).toBeTruthy();
    expect(loadStates().states).toHaveLength(27);
    expect(loadOvertime()).toBeTruthy();
    expect(loadStatesTopo().objects).toHaveProperty("estados");
    expect(loadMunicipalities().rows.length).toBeGreaterThan(5500);
  });
});
