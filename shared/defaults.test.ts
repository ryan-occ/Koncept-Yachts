import { describe, expect, it } from "vitest";
import { defaultBuildName, syncBuildNameWithVehicle } from "./defaults";

describe("yacht-based build names", () => {
  const bmw = { make: "Azimut", model: "Azimut 68" };

  it("updates the default name when the make changes", () => {
    expect(syncBuildNameWithVehicle(defaultBuildName(bmw), bmw, { make: "Princess", model: "Y72" }))
      .toBe("Princess Y72 refit");
  });

  it("updates the default name when only the model changes", () => {
    const princessY72 = { make: "Princess", model: "Y72" };
    expect(syncBuildNameWithVehicle(defaultBuildName(princessY72), princessY72, { make: "Princess", model: "F55" }))
      .toBe("Princess F55 refit");
  });

  it("repairs a generated name left over from an earlier vehicle selection", () => {
    expect(syncBuildNameWithVehicle(
      "Azimut Azimut 68 refit",
      { make: "Princess", model: "Y72" },
      { make: "Princess", model: "F55" },
    )).toBe("Princess F55 refit");
  });

  it("preserves a name that the user customized", () => {
    expect(syncBuildNameWithVehicle("Charter concept", bmw, { make: "Princess", model: "Y72" }))
      .toBe("Charter concept");
  });

  it("does not change the name when the vehicle is unchanged", () => {
    expect(syncBuildNameWithVehicle(defaultBuildName(bmw), bmw, bmw))
      .toBe("Azimut Azimut 68 refit");
  });
});
