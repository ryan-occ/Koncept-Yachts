import { useEffect, useState, type ReactNode } from "react";
import {
  CATEGORY_REFIT_STYLES, CF_MATERIALS, DECK_FINISHES, GLAZING_OPTIONS, PAINTS, UNDERWATER_LIGHTS, YACHT_BUILDER_ALIASES,
  YACHT_CATEGORY_LABELS, YACHT_DB,
} from "../../../shared/catalog";
import { withVehicle } from "../../../shared/defaults";
import { favoriteVehicleKey, PART_IDS, PART_LABELS, type BuildConfig, type FavoriteVehicle, type LibraryPaintDto, type PaintLibraryDto } from "../../../shared/types";
import { api } from "../api";

const paintFromLibrary = (p: LibraryPaintDto): BuildConfig["paint"] => ({
  name: p.name,
  hex: p.hex,
  ...(p.hex2 ? { hex2: p.hex2 } : {}),
  ...(p.hex2 && p.shiftLabel ? { shiftLabel: p.shiftLabel } : {}),
  ...(p.finish.trim() ? { finish: p.finish.trim() } : {}),
});

function Field({ label, children, id }: { label: string; children: ReactNode; id?: string }) {
  return (
    <div className="field">
      {id ? <label className="label" htmlFor={id}>{label}</label> : <span className="label">{label}</span>}
      {children}
    </div>
  );
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function filterOptions(options: string[], query: string, aliases: Readonly<Record<string, readonly string[]>> = {}) {
  const search = normalizeSearch(query.trim());
  return search ? options.filter(option => (
    normalizeSearch(option).includes(search)
    || (aliases[option] ?? []).some(alias => normalizeSearch(alias).includes(search))
  )) : options;
}

function SearchableSelector({ id, value, options, placeholder, aliases, onSelect }: {
  id: string;
  value: string;
  options: string[];
  placeholder: string;
  aliases?: Readonly<Record<string, readonly string[]>>;
  onSelect: (value: string) => void;
}) {
  const [query, setQuery] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const filteredOptions = filterOptions(options, query === value ? "" : query, aliases);

  useEffect(() => setQuery(value), [value]);
  useEffect(() => setActiveIndex(Math.max(0, filteredOptions.indexOf(value))), [value, options]);

  const updateQuery = (nextQuery: string) => {
    setQuery(nextQuery);
    setIsOpen(true);
    const normalizedQuery = normalizeSearch(nextQuery.trim());
    const exactMatches = options.filter(option => (
      normalizeSearch(option) === normalizedQuery
      || (aliases?.[option] ?? []).some(alias => normalizeSearch(alias) === normalizedQuery)
    ));
    if (exactMatches.length === 1) {
      const exactMatch = exactMatches[0]!;
      setQuery(exactMatch);
      setActiveIndex(Math.max(0, options.indexOf(exactMatch)));
      setIsOpen(false);
      onSelect(exactMatch);
    } else {
      setActiveIndex(0);
    }
  };

  const selectOption = (option: string) => {
    setQuery(option);
    setIsOpen(false);
    setActiveIndex(Math.max(0, options.indexOf(option)));
    onSelect(option);
  };

  const openOptions = () => {
    setActiveIndex(Math.max(0, filteredOptions.indexOf(value)));
    setIsOpen(true);
  };

  return (
    <div className="searchable-selector">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={isOpen && filteredOptions.length > 0}
        aria-controls={`${id}-options`}
        aria-activedescendant={isOpen && filteredOptions.length ? `${id}-option-${activeIndex}` : undefined}
        autoComplete="off"
        value={query}
        placeholder={placeholder}
        onFocus={openOptions}
        onChange={event => updateQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            if (!isOpen) openOptions();
            else if (filteredOptions.length) setActiveIndex(index => Math.min(index + 1, filteredOptions.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            if (!isOpen) openOptions();
            else if (filteredOptions.length) setActiveIndex(index => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && isOpen && filteredOptions.length > 0) {
            event.preventDefault();
            selectOption(filteredOptions[activeIndex] ?? filteredOptions[0]!);
          } else if (event.key === "Escape") {
            setIsOpen(false);
            setQuery(value);
          }
        }}
        onBlur={() => {
          setIsOpen(false);
          setQuery(value);
        }}
      />
      {isOpen && filteredOptions.length > 0 && (
        <div id={`${id}-options`} className="searchable-options" role="listbox" aria-label={`${id} options`}>
          {filteredOptions.map((option, index) => (
            <div
              id={`${id}-option-${index}`}
              key={option}
              className="searchable-option"
              role="option"
              aria-selected={option === value}
              data-active={index === activeIndex}
              onMouseDown={event => event.preventDefault()}
              onClick={() => selectOption(option)}
            >
              {option}
            </div>
          ))}
        </div>
      )}
      {isOpen && query !== value && filteredOptions.length === 0 && <span className="hint" role="status">No matches. Try another search.</span>}
    </div>
  );
}

export function BuildForm({
  config, favorites, favoriteGroups, favoriteBackupReport, onToggleFavorite, onCreateFavoriteGroup,
  onExportFavorites, onImportFavorites, hasDrawings, disabled, onChange, onNext, catalog = YACHT_DB, vehiclePanel,
}: {
  config: BuildConfig;
  favorites: FavoriteVehicle[];
  favoriteGroups: string[];
  favoriteBackupReport: { kind: "success" | "error"; message: string; details?: string[] } | null;
  onToggleFavorite: (favorite: FavoriteVehicle, isFavorite: boolean) => Promise<void>;
  onCreateFavoriteGroup: (name: string) => Promise<string | null>;
  onExportFavorites: () => Promise<void>;
  onImportFavorites: (file: File) => Promise<void>;
  hasDrawings: boolean;
  disabled: boolean;
  onChange: (config: BuildConfig) => void;
  onNext: () => void;
  /** Built-in catalog plus yachts the yacht library has added. */
  catalog?: Record<string, Record<string, number[]>>;
  /** Yacht library card for the selected yacht. */
  vehiclePanel?: ReactNode;
}) {
  const makes = Object.keys(catalog).sort();
  const models = Object.keys(catalog[config.make] ?? {}).sort();
  const years = [...(catalog[config.make]?.[config.model] ?? [config.year])].sort((a, b) => b - a);
  const [selectedGroup, setSelectedGroup] = useState("Favorites");
  const [newGroupName, setNewGroupName] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [favoriteBackupBusy, setFavoriteBackupBusy] = useState<"idle" | "exporting" | "importing">("idle");
  const currentFavorite: FavoriteVehicle = {
    make: config.make,
    model: config.model,
    year: config.year,
    groupName: selectedGroup,
  };
  const savedFavorite = favorites.find(favorite => favoriteVehicleKey(favorite) === favoriteVehicleKey(currentFavorite));
  const isFavorite = !!savedFavorite;
  const isInSelectedGroup = (favorite: FavoriteVehicle) => (favorite.groupName ?? "Favorites") === selectedGroup;
  const isFavoriteInSelectedGroup = !!savedFavorite && isInSelectedGroup(savedFavorite);
  const groupFavorites = favorites.filter(isInSelectedGroup);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const styles = CATEGORY_REFIT_STYLES[config.category];
  const set = (patch: Partial<BuildConfig>) => onChange({ ...config, ...patch });
  const [paintLibrary, setPaintLibrary] = useState<PaintLibraryDto | null>(null);
  const [paintLibraryLoading, setPaintLibraryLoading] = useState(false);
  const loadPaintLibrary = async (refresh = false) => {
    setPaintLibraryLoading(true);
    try {
      setPaintLibrary(await api.paintLibrary(refresh));
    } catch (error) {
      setPaintLibrary({ status: "unavailable", paints: [], message: error instanceof Error ? error.message : "Could not load the paint library." });
    } finally {
      setPaintLibraryLoading(false);
    }
  };
  useEffect(() => { void loadPaintLibrary(); }, []);
  const libraryPaints = paintLibrary?.paints ?? [];
  const isLibraryPaint = (p: LibraryPaintDto) =>
    config.paint.name === p.name && config.paint.hex === p.hex && (config.paint.finish ?? "") === p.finish.trim();
  const selectedLibraryPaint = libraryPaints.find(isLibraryPaint);

  const pickVehicle = (make: string, model?: string) => {
    // A new builder opens on its newest model, not the first alphabetically.
    const newest = (years: number[]) => Math.max(...years);
    const nextModel = model ?? Object.entries(catalog[make] ?? {})
      .sort(([a, ay], [b, by]) => newest(by) - newest(ay) || a.localeCompare(b))[0]![0];
    const nextYears = catalog[make]?.[nextModel] ?? [config.year];
    const year = nextYears.includes(config.year) ? config.year : nextYears[nextYears.length - 1]!;
    onChange(withVehicle(config, make, nextModel, year));
  };

  const pickFavorite = (favorite: FavoriteVehicle) => {
    onChange(withVehicle(config, favorite.make, favorite.model, favorite.year));
  };

  return (
    <section className="panel" aria-labelledby="build-heading">
      <h2 id="build-heading">Configure the build</h2>
      <p className="panel-intro">
        Pick the yacht and the refit. Nothing is generated here — the next step makes line drawings you approve before any render is paid for.
      </p>
      {hasDrawings && (
        <div className="banner warn">
          This build already has drawings. Changing anything here means drawing it again before you can render or export.
        </div>
      )}

      <fieldset disabled={disabled} style={{ border: "none", display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
        <div className="grid">
          <Field label="Builder" id="make">
            <SearchableSelector
              id="make"
              value={config.make}
              options={makes}
              aliases={YACHT_BUILDER_ALIASES}
              placeholder="Search builders"
              onSelect={make => pickVehicle(make)}
            />
          </Field>
          <Field label="Model" id="model">
            <SearchableSelector
              id="model"
              value={config.model}
              options={models}
              placeholder="Search models"
              onSelect={model => pickVehicle(config.make, model)}
            />
          </Field>
          <Field label="Year" id="year">
            <select id="year" value={config.year} onChange={e => onChange(withVehicle(config, config.make, config.model, Number(e.target.value)))}>
              {years.map(y => <option key={y}>{y}</option>)}
            </select>
          </Field>
          <Field label="Yacht type">
            <p className="hint">{YACHT_CATEGORY_LABELS[config.category]}</p>
          </Field>
        </div>

        {vehiclePanel}

        <div className="grid">
          <Field label="Favorite group" id="favorite-group">
            <select id="favorite-group" value={selectedGroup} onChange={event => setSelectedGroup(event.target.value)}>
              {favoriteGroups.map(group => <option key={group} value={group}>{group}</option>)}
            </select>
          </Field>
          <div className="field">
            <label className="label" htmlFor="new-favorite-group">Create a favorite group</label>
            <div className="actions">
              <input
                id="new-favorite-group"
                type="text"
                maxLength={40}
                value={newGroupName}
                placeholder="e.g. Charter fleet"
                onChange={event => setNewGroupName(event.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={!newGroupName.trim() || creatingGroup}
                onClick={async () => {
                  setCreatingGroup(true);
                  try {
                    const created = await onCreateFavoriteGroup(newGroupName);
                    if (created) {
                      setSelectedGroup(created);
                      setNewGroupName("");
                    }
                  } finally {
                    setCreatingGroup(false);
                  }
                }}
              >
                {creatingGroup ? "Creating…" : "Create group"}
              </button>
            </div>
          </div>
        </div>

        <div className="grid">
          <Field label="Export saved yachts">
            <button
              type="button"
              className="btn"
              disabled={favoriteBackupBusy !== "idle"}
              onClick={async () => {
                setFavoriteBackupBusy("exporting");
                try {
                  await onExportFavorites();
                } finally {
                  setFavoriteBackupBusy("idle");
                }
              }}
            >
              {favoriteBackupBusy === "exporting" ? "Preparing backup…" : "Download JSON backup"}
            </button>
          </Field>
          <Field label="Import saved yachts" id="favorite-backup-file">
            <input
              id="favorite-backup-file"
              type="file"
              accept=".json,application/json"
              disabled={favoriteBackupBusy !== "idle"}
              onChange={async event => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                setFavoriteBackupBusy("importing");
                try {
                  await onImportFavorites(file);
                } finally {
                  setFavoriteBackupBusy("idle");
                  input.value = "";
                }
              }}
            />
          </Field>
        </div>
        {favoriteBackupBusy === "importing" && <p className="hint" role="status">Validating and importing backup…</p>}
        {favoriteBackupReport?.kind === "success" && <p className="hint" role="status">{favoriteBackupReport.message}</p>}
        {favoriteBackupReport?.kind === "error" && (
          <div className="banner error" role="alert">
            <p>{favoriteBackupReport.message}</p>
            {favoriteBackupReport.details && (
              <ul>{favoriteBackupReport.details.map((detail, index) => <li key={`${index}-${detail}`}>{detail}</li>)}</ul>
            )}
          </div>
        )}

        <div className="grid">
          <Field label="Saved yachts" id="favorite-vehicle">
            <select
              id="favorite-vehicle"
              defaultValue=""
              onChange={event => {
                const favorite = groupFavorites.find(item => favoriteVehicleKey(item) === event.target.value);
                if (favorite) pickFavorite(favorite);
                event.currentTarget.value = "";
              }}
            >
              <option value="">Choose a yacht in {selectedGroup}</option>
              {groupFavorites.map(favorite => (
                <option key={favoriteVehicleKey(favorite)} value={favoriteVehicleKey(favorite)}>
                  {favorite.year} {favorite.make} {favorite.model}
                </option>
              ))}
            </select>
          </Field>
          <div className="field">
            <span className="label">Current yacht</span>
            <button
              type="button"
              className={`btn${isFavoriteInSelectedGroup ? " ok" : ""}`}
              aria-pressed={isFavoriteInSelectedGroup}
              disabled={savingFavorite}
              onClick={async () => {
                setSavingFavorite(true);
                try {
                  await onToggleFavorite(currentFavorite, isFavorite);
                } finally {
                  setSavingFavorite(false);
                }
              }}
            >
              {savingFavorite
                ? "Saving…"
                : isFavoriteInSelectedGroup
                  ? `★ Saved in ${selectedGroup}`
                  : isFavorite
                    ? `Move to ${selectedGroup}`
                    : `☆ Save to ${selectedGroup}`}
            </button>
          </div>
        </div>

        <Field label="Refit style">
          <div className="chips">
            {styles.map(k => (
              <button
                key={k.id} type="button" className="chip" title={k.desc}
                aria-pressed={config.refitStyleId === k.id}
                onClick={() => set({ refitStyleId: k.id, refitStyleLabel: k.label.replace(/^✦\s*/, "") })}
              >{k.label}</button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 6 }}>{styles.find(k => k.id === config.refitStyleId)?.desc}</p>
        </Field>

        <Field label="Refit parts — include and finish">
          <div style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
            {PART_IDS.map(id => {
              const part = config.parts[id];
              const update = (patch: Partial<typeof part>) => set({ parts: { ...config.parts, [id]: { ...part, ...patch } } });
              return (
                <div className="part-row" key={id}>
                  <label>
                    <input type="checkbox" checked={part.included} onChange={e => update({ included: e.target.checked })} />
                    {PART_LABELS[id]}
                  </label>
                  <div className="toggle" role="group" aria-label={`${PART_LABELS[id]} finish`}>
                    <button type="button" aria-pressed={part.finish === "carbon"} disabled={!part.included} onClick={() => update({ finish: "carbon" })}>Carbon</button>
                    <button type="button" aria-pressed={part.finish === "body"} disabled={!part.included} onClick={() => update({ finish: "body" })}>Hull colour</button>
                  </div>
                </div>
              );
            })}
          </div>
        </Field>

        <div className="grid">
          <Field label="Carbon material" id="carbon">
            <select id="carbon" value={config.carbonMaterialId} onChange={e => set({ carbonMaterialId: e.target.value })}>
              {CF_MATERIALS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Hull paint">
          <div className="chips">
            {PAINTS.map(p => (
              <button
                key={p.name} type="button" className="chip"
                aria-pressed={config.paint.name === p.name && !config.paint.finish && !selectedLibraryPaint}
                onClick={() => set({ paint: { name: p.name, hex: p.hex, ...(p.hex2 ? { hex2: p.hex2 } : {}), ...(p.shiftLabel ? { shiftLabel: p.shiftLabel } : {}) } })}
              >
                <span className="swatch" style={{ background: p.hex2 ? `linear-gradient(135deg, ${p.hex}, ${p.hex2})` : p.hex }} />
                {p.name}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Koncept Paint library">
          {libraryPaints.length > 0 && (
            <div className="chips">
              {libraryPaints.map(p => (
                <button
                  key={p.id} type="button" className="chip" title={p.finish || undefined}
                  aria-pressed={isLibraryPaint(p)}
                  onClick={() => set({ paint: paintFromLibrary(p) })}
                >
                  <span className="swatch" style={{ background: p.hex2 ? `linear-gradient(135deg, ${p.hex}, ${p.hex2})` : p.hex }} />
                  {p.name}
                </button>
              ))}
            </div>
          )}
          {paintLibrary === null && <p className="hint" role="status">Loading the Koncept Paint library…</p>}
          {paintLibrary?.status === "ok" && libraryPaints.length === 0 && (
            <p className="hint" role="status">No paints in the library yet. Add them in Koncept Paint, then refresh.</p>
          )}
          {paintLibrary && paintLibrary.status !== "ok" && (
            <p className="hint" role="status">
              {paintLibrary.message}{paintLibrary.status === "unavailable" && libraryPaints.length > 0 ? " Showing the last list." : ""}
            </p>
          )}
          {config.paint.finish && (
            <p className="hint" style={{ marginTop: 6 }}>
              {config.paint.name} — {config.paint.finish}
              {paintLibrary?.status === "ok" && !selectedLibraryPaint ? ". It is no longer in the library or has changed there; this build keeps the paint it has." : ""}
            </p>
          )}
          {paintLibrary?.status !== "not-configured" && (
            <div className="actions" style={{ marginTop: 6 }}>
              <button type="button" className="btn" disabled={paintLibraryLoading} onClick={() => void loadPaintLibrary(true)}>
                {paintLibraryLoading ? "Refreshing…" : "Refresh library"}
              </button>
            </div>
          )}
        </Field>

        <Field label="Superstructure colour">
          <div className="chips">
            {PAINTS.map(p => (
              <button
                key={p.name} type="button" className="chip"
                aria-pressed={config.superstructurePaint.name === p.name}
                onClick={() => set({ superstructurePaint: { name: p.name, hex: p.hex } })}
              >
                <span className="swatch" style={{ background: p.hex }} />
                {p.name}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid">
          <Field label="Deck finish" id="deck">
            <select id="deck" value={config.deckFinishId} onChange={e => set({ deckFinishId: e.target.value })}>
              {DECK_FINISHES.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Glazing" id="glazing">
            <select id="glazing" value={config.glazingId} onChange={e => set({ glazingId: e.target.value })}>
              {GLAZING_OPTIONS.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
          <Field label="Underwater lights">
            <div className="chips">
              {UNDERWATER_LIGHTS.map(l => (
                <button key={l.id} type="button" className="chip" aria-pressed={config.underwaterLightId === l.id}
                  onClick={() => set({ underwaterLightId: l.id })}>
                  {l.hex && <span className="swatch" style={{ background: l.hex }} />}{l.name}
                </button>
              ))}
            </div>
          </Field>
        </div>
      </fieldset>

      <div className="actions">
        <button className="btn primary" onClick={onNext}>Next: drawings →</button>
      </div>
    </section>
  );
}
