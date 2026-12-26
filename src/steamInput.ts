export type CaptureSettings = {
  enabled: boolean;
  applyOnLaunch: boolean;
};

type SteamInputTable = {
  SW: Record<string, { id?: string } | undefined>;
  X9: Record<string, { id?: string } | undefined>;
  HL: unknown[];
  bu: unknown[];
  wn: unknown[];
  jg: unknown;
  Sv: unknown;
};

type WebpackRequire = ((id: string) => unknown) & { m: Record<string, unknown> };

type ControllerInfo = {
  nControllerIndex: number;
  eControllerType: number;
};

type InstalledApp = {
  appid: number;
  display_name?: string;
  per_client_data?: { clientid?: string; installed?: boolean }[];
};

type Binding = {
  type?: number;
  controller_action?: { action?: number };
};

type Input = {
  key: number;
  activators?: { bindings?: Binding[] }[];
};

type Group = {
  mode?: number;
  modeid?: number;
  mode_shift?: boolean;
  inputs?: Input[];
};

type SourceBinding = {
  key: number;
  active_group?: Group;
};

type LayoutHolder = {
  key: string;
  source_bindings?: SourceBinding[];
  layers?: LayoutHolder[];
};

type EditingConfiguration = {
  sets?: LayoutHolder[];
};

type ConfiguratorStore = {
  EnsureEditingConfiguration(appid: number, controllerIndex: number): void;
  m_updatingEditingConfigurationPromise?: Promise<unknown>;
  EditingConfiguration?: EditingConfiguration;
  SetActiveInputBinding?: (message: unknown) => void;
  SetControllerInputBinding(appid: number, message: unknown): void;
  SaveEditingConfiguration(appid: number): void;
};

type SteamGlobals = {
  webpackChunksteamui?: { push(item: [unknown, Record<string, unknown>, (require: WebpackRequire) => void]): unknown };
  LocalizationManager?: { LocalizeString(value: string): string };
  ControllerStore?: { GetControllers(): ControllerInfo[] };
  appStore?: { allApps?: InstalledApp[] };
  SteamUIStore?: { RunningApps?: (number | { appid?: number })[] };
  controllerConfiguratorStore?: ConfiguratorStore;
};

export type CaptureOutcome = "applied" | "already" | "skipped";

const globals = globalThis as unknown as SteamGlobals;
let cachedTables: SteamInputTable | null = null;

function steamInputTables(): SteamInputTable {
  if (cachedTables) return cachedTables;
  let require: WebpackRequire | undefined;
  globals.webpackChunksteamui?.push([[Symbol()], {}, (resolved) => { require = resolved; }]);
  if (!require) throw new Error("Module Steam UI introuvable");
  for (const id of Object.keys(require.m)) {
    try {
      const candidate = require(id) as Partial<SteamInputTable> | null;
      if (candidate && Array.isArray(candidate.HL) && Array.isArray(candidate.bu) && Array.isArray(candidate.wn) && candidate.jg && candidate.Sv) {
        cachedTables = candidate as SteamInputTable;
        return cachedTables;
      }
    } catch {
      continue;
    }
  }
  throw new Error("Tables Steam Input introuvables");
}

function localize(value: string): string {
  try {
    return globals.LocalizationManager?.LocalizeString(value) ?? value;
  } catch {
    return value;
  }
}

function findR4InputKey(mod: SteamInputTable): number {
  for (const [key, entry] of Object.entries(mod.SW)) {
    if (!entry?.id) continue;
    const label = localize(entry.id);
    const text = `${entry.id} ${label}`.toLowerCase();
    if (/(^|[^a-z0-9])r4([^a-z0-9]|$)/.test(text) ||
        /backrightupper|back_right_upper|rightbackupper|rpaddleupper|rpaddle_upper|rightpaddleupper/.test(text)) {
      return Number(key);
    }
  }
  throw new Error("Bouton R4 introuvable dans Steam Input");
}

function findScreenshotAction(mod: SteamInputTable): number {
  for (const [key, entry] of Object.entries(mod.X9)) {
    if (!entry?.id) continue;
    const label = localize(entry.id);
    if (/screenshot|capture d[’']?écran|capture d[’']?ecran/i.test(`${entry.id} ${label}`)) return Number(key);
  }
  throw new Error("Action Screenshot introuvable dans Steam Input");
}

function deckControllerIndex(): number {
  const controllers = globals.ControllerStore?.GetControllers?.() ?? [];
  const deck = controllers.find((controller) => controller.eControllerType === 4) ?? controllers[0];
  if (!deck) throw new Error("Contrôleur Steam Deck introuvable");
  return deck.nControllerIndex;
}

function layoutHolders(layout: EditingConfiguration): { holder: LayoutHolder; setKey: string; layerKey?: string }[] {
  const result: { holder: LayoutHolder; setKey: string; layerKey?: string }[] = [];
  for (const set of layout.sets ?? []) {
    result.push({ holder: set, setKey: set.key });
    for (const layer of set.layers ?? []) result.push({ holder: layer, setKey: set.key, layerKey: layer.key });
  }
  return result;
}

async function waitForEditingConfiguration(store: ConfiguratorStore, appid: number, controllerIndex: number) {
  store.EnsureEditingConfiguration(appid, controllerIndex);
  await store.m_updatingEditingConfigurationPromise;
  if (!store.EditingConfiguration) await new Promise((resolve) => setTimeout(resolve, 500));
  if (!store.EditingConfiguration) throw new Error(`Steam n’a pas renvoyé de disposition pour ${appid}`);
}

export async function applyR4Screenshot(appid: number): Promise<CaptureOutcome> {
  const store = globals.controllerConfiguratorStore;
  if (!store) throw new Error("Éditeur de disposition Steam introuvable");
  const controllerIndex = deckControllerIndex();
  const tables = steamInputTables();
  const r4Key = findR4InputKey(tables);
  const screenshotAction = findScreenshotAction(tables);

  await waitForEditingConfiguration(store, appid, controllerIndex);
  const layout = store.EditingConfiguration;
  if (!layout) throw new Error("Disposition Steam introuvable");
  let changed = false;

  for (const { holder, setKey, layerKey } of layoutHolders(layout)) {
    for (const source of holder.source_bindings ?? []) {
      const group = source.active_group;
      if (!group || !(group.mode === 16 || group.modeid === 16 || source.key === 5)) continue;
      const input = group.inputs?.find((candidate) => candidate.key === r4Key);
      const binding = input?.activators?.[0]?.bindings?.[0];
      if (binding?.type === 7 && binding.controller_action?.action === screenshotAction) continue;

      const message = {
        action_set_key: setKey,
        ...(layerKey ? { action_set_layer_key: layerKey } : {}),
        source_binding_key: source.key,
        source_mode: group.mode ?? 16,
        modeid: group.modeid ?? 0,
        mode_shift: !!group.mode_shift,
        input_key: r4Key,
        activator_index: 0,
        binding_index: 0,
        new_binding: { type: 7, controller_action: { action: screenshotAction } },
      };
      store.SetActiveInputBinding?.(message);
      store.SetControllerInputBinding(appid, message);
      await store.m_updatingEditingConfigurationPromise;
      changed = true;
    }
  }

  if (changed) {
    store.SaveEditingConfiguration(appid);
    await new Promise((resolve) => setTimeout(resolve, 400));
    store.EnsureEditingConfiguration(appid, controllerIndex);
    await store.m_updatingEditingConfigurationPromise;
  }
  return changed ? "applied" : "already";
}

export function installedApps(): InstalledApp[] {
  return (globals.appStore?.allApps ?? []).filter((app) => {
    if (app.appid <= 0) return false;
    const client = (app.per_client_data ?? []).find((entry) => entry.clientid === "0") ?? app.per_client_data?.[0];
    return !!client?.installed;
  });
}

export function runningAppIds(): number[] {
  return (globals.SteamUIStore?.RunningApps ?? [])
    .map((entry) => typeof entry === "number" ? entry : entry?.appid)
    .filter((appid): appid is number => typeof appid === "number" && appid > 0);
}
