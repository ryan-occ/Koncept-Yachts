// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultConfig, withVehicle } from "../../../shared/defaults";
import { favoriteVehicleKey, type BuildConfig, type FavoriteVehicle } from "../../../shared/types";
import { BuildForm } from "./BuildForm";
import { api } from "../api";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("BuildForm yacht search", () => {
  let container: HTMLDivElement;
  let root: Root;

  const renderForm = (
    config: BuildConfig,
    onChange: (next: BuildConfig) => void,
    favorites: FavoriteVehicle[] = [],
    onToggleFavorite: (favorite: FavoriteVehicle, isFavorite: boolean) => Promise<void> = async () => {},
    favoriteGroups: string[] = ["Favorites"],
    onCreateFavoriteGroup: (name: string) => Promise<string | null> = async name => name.trim(),
    favoriteBackupReport: { kind: "success" | "error"; message: string; details?: string[] } | null = null,
    onExportFavorites: () => Promise<void> = async () => {},
    onImportFavorites: (file: File) => Promise<void> = async () => {},
  ) => {
    act(() => {
      root.render(
        <BuildForm
          config={config}
          favorites={favorites}
          favoriteGroups={favoriteGroups}
          favoriteBackupReport={favoriteBackupReport}
          onToggleFavorite={onToggleFavorite}
          onCreateFavoriteGroup={onCreateFavoriteGroup}
          onExportFavorites={onExportFavorites}
          onImportFavorites={onImportFavorites}
          hasDrawings={false}
          disabled={false}
          onChange={onChange}
          onNext={() => {}}
        />,
      );
    });
  };

  const typeIn = (id: string, value: string) => {
    const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return input;
  };

  const pressEnter = (id: string) => {
    const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
    act(() => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  };

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("filters builders and models as the user types", () => {
    container = document.createElement("div");
    root = createRoot(container);
    const onChange = vi.fn();
    renderForm(defaultConfig(), onChange);

    const makeInput = typeIn("make", "prin");
    expect(makeInput.getAttribute("aria-controls")).toBe("make-options");
    expect(container.querySelector("#make-options [role='option']")?.textContent).toBe("Princess");
    expect(Array.from(container.querySelectorAll("#make-options [role='option']")).some(option => option.textContent === "Azimut")).toBe(false);
    expect(onChange).not.toHaveBeenCalled();

    renderForm(withVehicle(defaultConfig(), "Princess", "F55", 2025), onChange);
    const modelInput = typeIn("model", "y7");
    expect(modelInput.getAttribute("aria-controls")).toBe("model-options");
    expect(container.querySelector("#model-options [role='option']")?.textContent).toBe("Y72");
    expect(Array.from(container.querySelectorAll("#model-options [role='option']")).some(option => option.textContent === "F55")).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("opens Builder and Model options on focus and selects clicked entries", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    let config = defaultConfig();
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);

    const make = container.querySelector<HTMLInputElement>("#make")!;
    act(() => make.focus());
    expect(make.getAttribute("aria-expanded")).toBe("true");
    const princess = Array.from(container.querySelectorAll("#make-options [role='option']"))
      .find(option => option.textContent === "Princess")!;
    act(() => princess.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(config.make).toBe("Princess");

    renderForm(config, onChange);
    const model = container.querySelector<HTMLInputElement>("#model")!;
    act(() => model.focus());
    const y72 = Array.from(container.querySelectorAll("#model-options [role='option']"))
      .find(option => option.textContent === "Y72")!;
    act(() => y72.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(config).toMatchObject({ make: "Princess", model: "Y72", category: "motor-yacht" });
  });

  it("selects exact builder and model matches without breaking year choices", () => {
    container = document.createElement("div");
    root = createRoot(container);
    let config = withVehicle(defaultConfig(), "Azimut", "Azimut 68", 2025);
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);

    typeIn("make", "Princess");
    expect(config.make).toBe("Princess");
    expect(config.model).toBe("F55");
    expect(config.year).toBe(2025);

    renderForm(config, onChange);
    typeIn("model", "Y72");
    expect(config.make).toBe("Princess");
    expect(config.model).toBe("Y72");
    expect(config.year).toBe(2025);

    renderForm(config, onChange);
    const year = container.querySelector<HTMLSelectElement>("#year")!;
    expect(year.value).toBe("2025");
    expect(Array.from(year.options, option => option.value)).toContain("2025");

    const makeInput = container.querySelector<HTMLInputElement>("#make")!;
    expect(makeInput.getAttribute("aria-autocomplete")).toBe("list");
    expect(makeInput.getAttribute("role")).toBe("combobox");
  });

  it("lets keyboard users accept a single matching model", () => {
    container = document.createElement("div");
    root = createRoot(container);
    let config = withVehicle(defaultConfig(), "Princess", "Y72", 2025);
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);

    typeIn("model", "Y8");
    pressEnter("model");

    expect(config.model).toBe("Y85");
    expect(config.year).toBe(2025);
  });

  it("loads a saved yacht into the build and lets users toggle its favorite", async () => {
    container = document.createElement("div");
    root = createRoot(container);
    let config = defaultConfig();
    const onChange = (next: BuildConfig) => { config = next; };
    const favorite = { make: "Princess", model: "Y72", year: 2024, groupName: "Favorites" };
    const onToggleFavorite = vi.fn().mockResolvedValue(undefined);
    renderForm(config, onChange, [favorite], onToggleFavorite);

    const saveCurrent = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "☆ Save to Favorites")!;
    await act(async () => { saveCurrent.click(); await Promise.resolve(); });
    expect(onToggleFavorite).toHaveBeenCalledWith(
      { make: "Azimut", model: "Azimut 68", year: config.year, groupName: "Favorites" },
      false,
    );
    onToggleFavorite.mockClear();

    const picker = container.querySelector<HTMLSelectElement>("#favorite-vehicle")!;
    expect(Array.from(picker.options, option => option.textContent)).toContain("2024 Princess Y72");
    act(() => {
      picker.value = favoriteVehicleKey(favorite);
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(config).toMatchObject({ make: "Princess", model: "Y72", year: 2024, category: "motor-yacht" });

    renderForm(config, onChange, [favorite], onToggleFavorite);
    const removeCurrent = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "★ Saved in Favorites")!;
    await act(async () => { removeCurrent.click(); await Promise.resolve(); });
    expect(onToggleFavorite).toHaveBeenCalledWith(favorite, true);
  });

  it("creates a group and moves a saved yacht into it", async () => {
    container = document.createElement("div");
    root = createRoot(container);
    const config = withVehicle(defaultConfig(), "Princess", "Y72", 2024);
    const favorite = { make: "Princess", model: "Y72", year: 2024, groupName: "Favorites" };
    const onToggleFavorite = vi.fn().mockResolvedValue(undefined);
    const onCreateFavoriteGroup = vi.fn().mockResolvedValue("Yacht club");
    renderForm(config, () => {}, [favorite], onToggleFavorite, ["Favorites"], onCreateFavoriteGroup);

    typeIn("new-favorite-group", "Yacht club");
    const createButton = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Create group")!;
    await act(async () => { createButton.click(); await Promise.resolve(); });
    expect(onCreateFavoriteGroup).toHaveBeenCalledWith("Yacht club");

    renderForm(config, () => {}, [favorite], onToggleFavorite, ["Favorites", "Yacht club"], onCreateFavoriteGroup);
    const moveButton = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Move to Yacht club")!;
    await act(async () => { moveButton.click(); await Promise.resolve(); });
    expect(onToggleFavorite).toHaveBeenCalledWith(
      { make: "Princess", model: "Y72", year: 2024, groupName: "Yacht club" },
      true,
    );
  });

  it("offers JSON backup controls and reports import validation errors", async () => {
    container = document.createElement("div");
    root = createRoot(container);
    const onExportFavorites = vi.fn().mockResolvedValue(undefined);
    const onImportFavorites = vi.fn().mockResolvedValue(undefined);
    renderForm(
      defaultConfig(),
      () => {},
      [],
      async () => {},
      ["Favorites"],
      async name => name,
      { kind: "error", message: "The favorites file has invalid entries.", details: ["favorites[1].year: Choose a model year."] },
      onExportFavorites,
      onImportFavorites,
    );

    const exportButton = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Download JSON backup")!;
    await act(async () => { exportButton.click(); await Promise.resolve(); });
    expect(onExportFavorites).toHaveBeenCalledOnce();

    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = container.querySelector<HTMLInputElement>("#favorite-backup-file")!;
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
    });
    expect(onImportFavorites).toHaveBeenCalledWith(file);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("favorites[1].year");
  });

  it("finds builder aliases while keeping canonical selections", () => {
    container = document.createElement("div");
    root = createRoot(container);
    let config = defaultConfig();
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);

    typeIn("make", "Ferretti");
    expect(config.make).toBe("Ferretti Yachts");
    expect(config.model).toBe("Ferretti 500");

    renderForm(config, onChange);
    typeIn("make", "Nautor Swan");
    expect(config.make).toBe("Swan");
    expect(config.category).toBe("sailing-yacht");
  });

  it("matches punctuation-free model names to the canonical option", () => {
    container = document.createElement("div");
    root = createRoot(container);
    let config = withVehicle(defaultConfig(), "Riva", "Rivamare", 2025);
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);

    const modelInput = typeIn("model", "76 Perseo Super");
    expect(modelInput.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("#model-options")).toBeNull();
    expect(config.make).toBe("Riva");
    expect(config.model).toBe("76' Perseo Super");
    expect(modelInput.value).toBe("76' Perseo Super");
  });

  it("sets the yacht finishes from their pickers", () => {
    container = document.createElement("div");
    root = createRoot(container);
    let config = defaultConfig();
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);

    const deck = container.querySelector<HTMLSelectElement>("#deck")!;
    act(() => {
      deck.value = "cork";
      deck.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(config.deckFinishId).toBe("cork");

    renderForm(config, onChange);
    const violet = Array.from(container.querySelectorAll<HTMLButtonElement>("button.chip")).find(b => b.textContent === "Violet")!;
    act(() => violet.click());
    expect(config.underwaterLightId).toBe("violet");

    renderForm(config, onChange);
    const stealth = Array.from(container.querySelectorAll<HTMLButtonElement>("button.chip")).find(b => b.textContent === "Stealth")!;
    act(() => stealth.click());
    expect(config).toMatchObject({ refitStyleId: "stealth", refitStyleLabel: "Stealth" });
  });

  it("offers Koncept Paint library paints and copies the chosen one into the build", async () => {
    const spy = vi.spyOn(api, "paintLibrary").mockResolvedValue({
      status: "ok",
      paints: [{
        id: 7, name: "Oil-slick petrol", hex: "#11100f", hex2: "#347787", shiftLabel: "ghost blue / ghost green",
        finish: "gloss clear, fine metallic flake (18%)", updatedAt: "2026-11-26T10:00:00.000Z",
      }],
    });
    container = document.createElement("div");
    root = createRoot(container);
    let config = defaultConfig();
    const onChange = (next: BuildConfig) => { config = next; };
    renderForm(config, onChange);
    await act(async () => {});

    const chip = Array.from(container.querySelectorAll<HTMLButtonElement>("button.chip")).find(b => b.textContent === "Oil-slick petrol")!;
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    act(() => chip.click());
    expect(config.paint).toEqual({
      name: "Oil-slick petrol", hex: "#11100f", hex2: "#347787", shiftLabel: "ghost blue / ghost green",
      finish: "gloss clear, fine metallic flake (18%)",
    });

    renderForm(config, onChange);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("Oil-slick petrol — gloss clear, fine metallic flake (18%)");
    spy.mockRestore();
  });

  it("says when the paint library is not connected", async () => {
    const spy = vi.spyOn(api, "paintLibrary").mockResolvedValue({ status: "not-configured", paints: [], message: "Add PAINT_LIBRARY_URL and PAINT_LIBRARY_KEY in Replit Secrets to use Koncept Paint's library." });
    container = document.createElement("div");
    root = createRoot(container);
    renderForm(defaultConfig(), () => {});
    await act(async () => {});
    expect(container.textContent).toContain("Add PAINT_LIBRARY_URL and PAINT_LIBRARY_KEY");
    expect(container.textContent).not.toContain("Refresh library");
    spy.mockRestore();
  });
});
