import Module from "manifold-3d";
import { assemblyReport, printReport, type ReportInput } from "./inspection-report";

self.onmessage = async ({ data }: MessageEvent<ReportInput>) => {
  const { archive } = data;
  const lines: string[] = [];
  try {
    self.postMessage({ lines: printReport(data), done: false });
    if (archive.audit) {
      const wasm = await Module({ locateFile: () => new URL("manifold.wasm", import.meta.url).href });
      wasm.setup();
      lines.push(...assemblyReport(archive, wasm));
    } else lines.push("No verified assembly. Static collisions and can paths unavailable.");
  } catch (error) {
    console.error("Inspection could not finish", error);
    lines.push("Incomplete inspection. " + (error instanceof Error ? error.message : "Geometry processing failed."));
  }
  self.postMessage({ lines, done: true });
};
