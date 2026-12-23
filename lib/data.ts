// Imported, not read from the disk: when the server renders a page on request (link previews get
// a fresh render instead of the static page), the files of `public` may not be there.
import type { Topology } from "topojson-specification";
import statesTopo from "@/public/data/geo/estados.topo.json";
import municipalities from "@/public/data/municipios.json";
import national from "@/public/data/national.json";
import overtime from "@/public/data/overtime.json";
import states from "@/public/data/states.json";
import type { MunicipalitiesFile, NationalFile, OvertimeFile, StatesFile } from "@/types";

export const loadNational = () => national as unknown as NationalFile;
export const loadStates = () => states as unknown as StatesFile;
export const loadOvertime = () => overtime as unknown as OvertimeFile;
export const loadStatesTopo = () => statesTopo as unknown as Topology;
export const loadMunicipalities = () => municipalities as unknown as MunicipalitiesFile;
