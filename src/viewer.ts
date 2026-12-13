import * as THREE from "three";
import type { MeshData, PackedPlan } from "./export";
import type { Derived, Options } from "./model";
import type { Pose } from "./features/pose";
import { assemblyPlacements, assemblyCans, partManifest, previewCounts, mixedPartManifest, mixedAssemblyPlacements, mixedAssemblyCans, mixedPreviewCounts, independentRowsPartManifest, independentRowsAssemblyPlacements, independentRowsAssemblyCans, independentRowsPreviewCounts, type AssemblyPlacement, PREVIEW_INSTANCE_LIMIT } from "./assembly";
import type { MixedLayout } from "./solver";
import type { IndependentRowsLayout } from "./rows";
import type { PartOut } from "./worker";
import type { AuditMeasuredCan } from "./audit";
import type { InspectionArchive } from "./audit-reader";

const COL = { lane: 0x4a6f92, lip: 0x2b2f36, riser: 0x9b7a3c, cover: 0x7f9dbd, can: 0xc8372d, bed: 0x2a2e35 };

type CanProfileDimensions = Pick<AuditMeasuredCan, "overallLength" | "maximumDiameter" | "straightBodyLength">;
const referenceCans: Record<string, CanProfileDimensions> = {
  "122.5 × 66 mm": { overallLength: 122.5, maximumDiameter: 66, straightBodyLength: 100 },
  "155.8 × 57.5 mm": { overallLength: 155.8, maximumDiameter: 57.5, straightBodyLength: 142.5 },
};
const canProfileStoragePrefix = "can-you-dig-it.measured-can.v1.";

function validCanDimensions(value: unknown): value is CanProfileDimensions {
  if (!value || typeof value !== "object") return false;
  const can = value as Partial<CanProfileDimensions>;
  const dimension = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 2000;
  return dimension(can.overallLength) && dimension(can.maximumDiameter)
    && (can.straightBodyLength === null || (dimension(can.straightBodyLength) && can.straightBodyLength <= can.overallLength));
}

export class Viewer {
  private scene = new THREE.Scene();
  private cam: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  private perspectiveCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 8000);
  private orthographicCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8000);
  private ren: THREE.WebGLRenderer;
  private group = new THREE.Group();
  private cans = new THREE.Group();
  /** Floor furniture under the model: the grid, and the printer bed for scale. Rebuilt
   *  with every view (the group is replaced), so the on/off state lives here. */
  private grid: THREE.Object3D = new THREE.Group();
  private bed: THREE.Object3D = new THREE.Group();
  private gridOn = true;
  private bedOn = false;
  private explodeT = 0;
  private cansOn = true;
  private plateBed: THREE.Mesh | null = null;
  private inspectionOn = false;
  private inspectionIsolated = false;
  private inspectionSampled = false;
  private inspectionParts: { mesh: THREE.Mesh; name: string; labels: string[]; batch?: Viewer["instanceBatches"][number] }[] = [];
  private hiddenInstances = new WeakMap<THREE.Mesh, Set<number>>();
  private selectedInspectionPart: { part: Viewer["inspectionParts"][number]; index: number } | null = null;
  private inspectionBounds = new THREE.Box3();
  private perspectiveView: { theta: number; phi: number; dist: number; target: THREE.Vector3 } | null = null;
  private inspectionPanel = document.createElement("details");
  private inspectionPart = document.createElement("select");
  private inspectionCopy = document.createElement("input");
  private inspectionAction = document.createElement("select");
  private inspectionNeutral = document.createElement("input");
  private inspectionSection = document.createElement("select");
  private inspectionPosition = document.createElement("input");
  private inspectionReverse = document.createElement("input");
  private inspectionSectionReadout = document.createElement("output");
  private inspectionSelection = document.createElement("output");
  private inspectionCount = document.createElement("output");
  private inspectionScale = document.createElement("output");
  private inspectionMeasurement = document.createElement("output");
  private inspectionSelectedButtons: HTMLButtonElement[] = [];
  private inspectionModelButtons: HTMLButtonElement[] = [];
  private inspectionOverlays = new THREE.Group();
  private canEnvelopeGroup = new THREE.Group();
  private loadedCanProfile: { key: string; measurements: Omit<AuditMeasuredCan, "target"> } | null = null;
  private canProfileSelector = document.createElement("select");
  private canProfileForget = document.createElement("button");
  private canEnvelopeInputs = {
    overallLength: document.createElement("input"), maximumDiameter: document.createElement("input"),
    straightBodyLength: document.createElement("input"), insideWidth: document.createElement("input"),
    centreX: document.createElement("input"), centreY: document.createElement("input"), centreZ: document.createElement("input"),
    rotateX: document.createElement("input"), rotateY: document.createElement("input"), rotateZ: document.createElement("input"),
    axialShift: document.createElement("input"),
  };
  private canEnvelopeStatus = document.createElement("output");
  private canEnvelopeVisibility = document.createElement("output");
  private canEnvelopeBounds = document.createElement("output");
  private canEnvelopeSummary = document.createElement("output");
  private canEnvelopeFrame = document.createElement("button");
  private canEnvelopeCentre = document.createElement("button");
  private selectionOutline: THREE.Box3Helper | null = null;
  private measurementPoints: { point: THREE.Vector3; label: string }[] = [];
  private sectionPlane = new THREE.Plane();
  private sectionPlanes = [this.sectionPlane];
  private inspectionMaterials = new WeakMap<THREE.MeshStandardMaterial, { color: THREE.Color; side: THREE.Side }>();
  private instanceBatches: { mesh: THREE.InstancedMesh; entries: { rest: THREE.Matrix4; push: THREE.Vector3 }[] }[] = [];
  private theta = 2.45; private phi = 1.05; private dist = 600;
  private target = new THREE.Vector3();
  private geoms = new Map<string, THREE.BufferGeometry>();
  private pendingFrame: number | null = null;

  constructor(private el: HTMLElement) {
    this.cam = this.perspectiveCamera;
    this.ren = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.ren.setPixelRatio(Math.min(devicePixelRatio, 2));
    const canvas = this.ren.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "3D organizer preview");
    const help = document.createElement("details");
    help.className = "camera-help";
    help.id = `${el.id}-camera-help`;
    const helpHeading = document.createElement("summary"); helpHeading.id = `${help.id}-summary`; helpHeading.textContent = "Drag to orbit · scroll to zoom · more controls";
    const instructions = document.createElement("p"); instructions.id = `${help.id}-instructions`; instructions.className = "visually-hidden";
    instructions.textContent = "Shift-drag or right-drag to pan. With the preview focused, use arrow keys to orbit, Shift + arrows to pan, + / − to zoom, and Home to reset.";
    const expandedInstructions = document.createElement("p"); expandedInstructions.textContent = instructions.textContent;
    help.append(helpHeading, expandedInstructions);
    canvas.setAttribute("aria-describedby", `${helpHeading.id} ${instructions.id}`);
    const controls = document.createElement("div");
    controls.className = "camera-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Camera controls");
    for (const [view, label] of [["reset", "Reset view"], ["front", "Front view"], ["side", "Side view"]] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.cameraView = view;
      button.textContent = label;
      button.addEventListener("click", () => this.setCameraView(view));
      controls.appendChild(button);
    }
    for (const [direction, label, factor] of [["in", "Zoom in", 0.85], ["out", "Zoom out", 1 / 0.85]] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.cameraZoom = direction;
      button.textContent = label;
      button.addEventListener("click", () => { this.dist *= factor; this.place(); });
      controls.appendChild(button);
    }
    el.append(canvas, controls, help, instructions);
    this.createInspectionControls();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6470, 0.95));
    const dl = new THREE.DirectionalLight(0xffffff, 0.8); dl.position.set(-1, 1.2, 2); this.scene.add(dl);
    const dl2 = new THREE.DirectionalLight(0xffffff, 0.25); dl2.position.set(1, -1, 0.5); this.scene.add(dl2);
    this.scene.add(this.group, this.inspectionOverlays, this.canEnvelopeGroup);
    this.ren.localClippingEnabled = true;
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    canvas.addEventListener("webglcontextrestored", () => this.requestRender());
  }

  private requestRender() {
    if (this.pendingFrame !== null) return;
    this.pendingFrame = requestAnimationFrame(() => {
      this.pendingFrame = null;
      this.ren.render(this.scene, this.cam);
    });
  }

  private resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.ren.setSize(w, h, false);
    this.updateProjection(w / h, h);
    this.ren.domElement.style.width = "100%"; this.ren.domElement.style.height = "100%";
    if (this.pendingFrame !== null) cancelAnimationFrame(this.pendingFrame);
    this.pendingFrame = null;
    this.ren.render(this.scene, this.cam);
  }

  private updateProjection(aspect = this.el.clientWidth / Math.max(1, this.el.clientHeight), height = this.el.clientHeight) {
    const referenceDistance = this.canEnvelopeGroup.visible && this.canEnvelopeGroup.children.length
      ? new THREE.Box3().setFromObject(this.canEnvelopeGroup).getBoundingSphere(new THREE.Sphere()).center.distanceTo(this.target)
        + new THREE.Box3().setFromObject(this.canEnvelopeGroup).getSize(new THREE.Vector3()).length() : 0;
    this.cam.far = Math.max(8000, this.dist * 4,
      2 * (this.cam.position.distanceTo(this.target) + referenceDistance + this.inspectionBounds.getSize(new THREE.Vector3()).length()));
    if (this.cam instanceof THREE.PerspectiveCamera) this.cam.aspect = aspect;
    else {
      const halfHeight = this.dist * Math.tan(this.perspectiveCamera.fov * Math.PI / 360);
      this.cam.left = -halfHeight * aspect; this.cam.right = halfHeight * aspect;
      this.cam.top = halfHeight; this.cam.bottom = -halfHeight;
      this.inspectionScale.textContent = `${(2 * halfHeight / Math.max(1, height)).toFixed(6)} mm / px`;
    }
    this.cam.updateProjectionMatrix();
  }

  private place() {
    this.dist = Math.max(0.1, Math.min(10_000_000, this.dist));
    const { theta, phi, target } = this;
    // Orthographic zoom changes the frustum, not whether the camera is inside a part.
    const distance = this.inspectionOn ? Math.max(this.dist, this.inspectionBounds.getSize(new THREE.Vector3()).length() + this.target.distanceTo(this.inspectionBounds.getCenter(new THREE.Vector3())) + 1) : this.dist;
    const referenceBounds = this.canEnvelopeGroup.visible && this.canEnvelopeGroup.children.length
      ? new THREE.Box3().setFromObject(this.canEnvelopeGroup) : new THREE.Box3();
    const cameraDistance = this.inspectionOn && !referenceBounds.isEmpty()
      ? Math.max(distance, referenceBounds.getCenter(new THREE.Vector3()).distanceTo(this.target) + referenceBounds.getSize(new THREE.Vector3()).length() + 1) : distance;
    this.cam.position.set(target.x + cameraDistance * Math.sin(phi) * Math.cos(theta), target.y + cameraDistance * Math.sin(phi) * Math.sin(theta), target.z + cameraDistance * Math.cos(phi));
    this.cam.up.set(0, Math.abs(Math.sin(phi)) < 0.00001 ? 1 : 0, Math.abs(Math.sin(phi)) < 0.00001 ? 0 : 1);
    this.cam.lookAt(target);
    this.updateProjection();
    this.requestRender();
  }

  private setCameraView(view: "reset" | "front" | "side") {
    // The dispensing front faces -X, and Z stays up in every standard view.
    this.theta = view === "front" ? Math.PI : view === "side" ? Math.PI / 2 : 2.45;
    this.phi = view === "reset" ? 1.05 : Math.PI / 2;
    this.frame();
  }

  private pan(horizontal: number, vertical: number) {
    const direction = new THREE.Vector3().subVectors(this.cam.position, this.target).normalize();
    const right = new THREE.Vector3().crossVectors(this.cam.up, direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right);
    this.target.addScaledVector(right, horizontal * this.dist * 0.0012).addScaledVector(up, vertical * this.dist * 0.0012);
  }

  private bindInput() {
    const c = this.ren.domElement;
    let drag = false, lx = 0, ly = 0, btn = 0;
    let pointerStartX = 0, pointerStartY = 0, pickPointer: number | undefined;
    c.addEventListener("pointerdown", (e) => {
      drag = true; lx = pointerStartX = e.clientX; ly = pointerStartY = e.clientY; btn = e.button;
      pickPointer = e.button === 0 && !e.shiftKey && e.isPrimary ? e.pointerId : undefined;
      c.setPointerCapture(e.pointerId);
    });
    // pointercancel too: a touch the browser reinterprets as a scroll or a back gesture
    // fires no pointerup, and the drag stayed live afterwards - the model then rotated
    // under a pointer with no button held.
    c.addEventListener("pointercancel", () => { drag = false; pickPointer = undefined; });
    c.addEventListener("pointerup", event => {
      drag = false;
      if (this.inspectionOn && pickPointer === event.pointerId && Math.hypot(event.clientX - pointerStartX, event.clientY - pointerStartY) <= 4)
        this.pickInspectionPoint(event);
      pickPointer = undefined;
    });
    c.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) > 4) pickPointer = undefined;
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      if (btn === 0 && !e.shiftKey) { this.theta -= dx * 0.008; this.phi = Math.min(Math.PI - 0.05, Math.max(0.05, this.phi - dy * 0.008)); }
      else this.pan(dx, dy);
      this.place();
    });
    c.addEventListener("wheel", (e) => { this.dist *= Math.exp(e.deltaY * 0.001); this.place(); e.preventDefault(); }, { passive: false });
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const horizontal = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const vertical = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (horizontal || vertical) {
        if (event.shiftKey) this.pan(horizontal * 20, vertical * 20);
        else {
          this.theta -= horizontal * 0.12;
          this.phi = Math.min(Math.PI - 0.05, Math.max(0.05, this.phi - vertical * 0.12));
        }
      } else if (event.key === "+" || event.key === "=") this.dist *= 0.85;
      else if (event.key === "-" || event.key === "_") this.dist /= 0.85;
      else if (event.key === "Home") this.setCameraView("reset");
      else return;
      this.place();
      event.preventDefault();
    });
  }

  private createInspectionControls() {
    const panel = this.inspectionPanel;
    panel.className = "inspection";
    panel.id = `${this.el.id}-inspect`;
    const summary = document.createElement("summary"); summary.textContent = "Inspect model";
    const body = document.createElement("div"); body.className = "inspection-body";
    const description = document.createElement("p");
    description.textContent = "Preview only. Select a shown part, reveal its interior, or measure mesh points. Sections have open cut faces; they do not change the model or downloads.";
    const field = (text: string, control: HTMLElement, suffix: string) => {
      const label = document.createElement("label");
      control.id = `${this.el.id}-inspect-${suffix}`; label.htmlFor = control.id;
      const caption = document.createElement("span"); caption.id = `${control.id}-label`; caption.textContent = text;
      control.setAttribute("aria-labelledby", caption.id);
      label.append(caption, control); return label;
    };
    const views = document.createElement("div"); views.className = "inspection-views";
    views.setAttribute("role", "group"); views.setAttribute("aria-label", "Orthographic views");
    // Looking from the front (-X), screen right is -Y. Left is the +Y camera,
    // matching the normal preview's Side view. Top/bottom use +Y as camera up.
    for (const [name, theta, phi] of [["front", Math.PI, Math.PI / 2], ["rear", 0, Math.PI / 2],
      ["left", Math.PI / 2, Math.PI / 2], ["right", -Math.PI / 2, Math.PI / 2],
      ["top", 0, 0], ["bottom", 0, Math.PI]] as const) {
      const button = this.inspectionButton(`Inspect ${name}`, () => { this.theta = theta; this.phi = phi; this.frame(); });
      button.id = `${this.el.id}-inspect-${name}`; views.append(button); this.inspectionModelButtons.push(button);
    }
    this.inspectionScale.className = "inspection-scale";
    this.inspectionNeutral.type = "checkbox"; this.inspectionNeutral.checked = true;
    this.inspectionNeutral.addEventListener("change", () => { this.applyInspectionMaterials(); this.requestRender(); });
    this.inspectionPart.addEventListener("change", () => {
      this.selectedInspectionPart = null; this.inspectionCopy.value = "1";
      const part = this.inspectionParts.find(part => part.name === this.inspectionPart.value);
      if (part) this.selectedInspectionPart = { part, index: 0 };
      this.refreshInspection();
    });
    this.inspectionCopy.type = "number"; this.inspectionCopy.min = "1"; this.inspectionCopy.step = "1"; this.inspectionCopy.value = "1";
    this.inspectionCopy.addEventListener("input", () => {
      const part = this.inspectionParts.find(part => part.name === this.inspectionPart.value);
      const index = this.inspectionCopy.valueAsNumber - 1;
      this.selectedInspectionPart = part && Number.isInteger(index) && index >= 0 && index < part.labels.length ? { part, index } : null;
      this.refreshInspection();
    });
    this.inspectionSelection.className = "inspection-bounds";
    this.inspectionSelection.setAttribute("aria-live", "polite");
    this.inspectionCount.className = "inspection-count";
    const actions = document.createElement("div"); actions.className = "inspection-actions";
    const frame = this.inspectionButton("Frame selected", () => {
      const selected = this.selectedInspectionPart;
      if (!selected) return;
      const bounds = this.inspectionPartBounds(selected.part, selected.index);
      this.frame(1.15, bounds);
    });
    const hide = this.inspectionButton("Hide selected", () => {
      const selected = this.selectedInspectionPart;
      if (!selected) return;
      const hidden = this.hiddenInstances.get(selected.part.mesh) ?? new Set<number>();
      hidden.add(selected.index); this.hiddenInstances.set(selected.part.mesh, hidden);
      this.updateInspectionVisibility(); restore.focus();
    });
    const isolate = this.inspectionButton("Isolate selected", () => {
      const selected = this.selectedInspectionPart;
      if (!selected) return;
      this.hiddenInstances = new WeakMap();
      for (const part of this.inspectionParts) this.hiddenInstances.set(part.mesh,
        new Set(part.labels.map((_, index) => index).filter(index => part !== selected.part || index !== selected.index)));
      this.inspectionIsolated = true; this.updateInspectionVisibility();
    });
    this.inspectionSelectedButtons.push(frame, hide, isolate);
    const restore = this.inspectionButton("Restore all", () => { this.hiddenInstances = new WeakMap(); this.inspectionIsolated = false; this.updateInspectionVisibility(); });
    this.inspectionModelButtons.push(restore); actions.append(frame, hide, isolate, restore);
    this.inspectionSection.append(new Option("Off", "off"), new Option("X — along lane", "X"), new Option("Y — across lane", "Y"), new Option("Z — height", "Z"));
    this.inspectionPosition.type = "range"; this.inspectionPosition.min = "0"; this.inspectionPosition.max = "100"; this.inspectionPosition.value = "50";
    this.inspectionReverse.type = "checkbox";
    for (const control of [this.inspectionSection, this.inspectionPosition, this.inspectionReverse]) control.addEventListener("input", () => {
      this.clearMeasurements(); this.refreshInspection();
    });
    this.inspectionAction.append(new Option("Select part", "select"), new Option("Measure surface points", "surface"), new Option("Measure triangle vertices", "vertex"));
    this.inspectionAction.addEventListener("change", () => this.clearMeasurements());
    this.inspectionMeasurement.className = "inspection-measurement"; this.inspectionMeasurement.setAttribute("aria-live", "polite");
    const clear = this.inspectionButton("Clear measurement", () => this.clearMeasurements());
    this.inspectionModelButtons.push(clear);
    const note = document.createElement("p"); note.className = "hint";
    note.textContent = "Click the model without dragging. Distances are between displayed mesh points, including any Pull apart offset; they are not minimum gaps or print tolerances. Isolation temporarily hides cans. Section cuts affect printed parts only. Inspection hides printer beds; hide cans to reach surfaces behind them.";
    const fields = document.createElement("div"); fields.className = "inspection-fields";
    fields.append(field("Inspect part", this.inspectionPart, "part"), field("Shown copy", this.inspectionCopy, "copy"),
      field("Neutral shading", this.inspectionNeutral, "neutral"), field("Section axis", this.inspectionSection, "section"),
      field("Section position", this.inspectionPosition, "position"), field("Reverse section", this.inspectionReverse, "reverse"),
      field("Click action", this.inspectionAction, "action"));
    body.append(description, views, this.inspectionScale, fields, this.inspectionSectionReadout, this.inspectionSelection, actions, this.inspectionCount, this.inspectionMeasurement, clear, note, this.createCanEnvelopeControls(field));
    panel.append(summary, body);
    const host = this.el.parentElement?.querySelector(".stagebar") ?? this.el.parentElement ?? this.el;
    host.append(panel);
    panel.addEventListener("toggle", () => {
      if (this.inspectionOn === panel.open) return;
      this.inspectionOn = panel.open;
      this.updateCanEnvelopeVisibility();
      if (this.inspectionOn) {
        this.bed.visible = false; if (this.plateBed) this.plateBed.visible = false;
        this.perspectiveView = { theta: this.theta, phi: this.phi, dist: this.dist, target: this.target.clone() };
        this.cam = this.orthographicCamera; this.refreshInspection(); this.frame();
      } else {
        this.restoreInspectionMaterials(); this.hiddenInstances = new WeakMap(); this.inspectionIsolated = false;
        this.updateInspectionVisibility(); this.clearInspectionOverlays(); this.cam = this.perspectiveCamera;
        this.bed.visible = this.bedOn; if (this.plateBed) this.plateBed.visible = true;
        if (this.perspectiveView) {
          const view = this.perspectiveView; this.theta = view.theta; this.phi = view.phi; this.dist = view.dist; this.target.copy(view.target);
        }
        this.place();
      }
    });
    this.clearMeasurements();
    this.populateInspectionParts();
  }

  /** Only an explicitly selected or saved profile can be assigned to a target. */
  selectedCanMeasurements(): Omit<AuditMeasuredCan, "target"> | null {
    const profile = this.loadedCanProfile;
    if (!profile || profile.key !== this.canProfileSelector.value) return null;
    if (profile.key.startsWith(canProfileStoragePrefix)) {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(profile.key) ?? "null");
        if (!validCanDimensions(saved) || saved.overallLength !== profile.measurements.overallLength
          || saved.maximumDiameter !== profile.measurements.maximumDiameter || saved.straightBodyLength !== profile.measurements.straightBodyLength) return null;
      } catch (error) {
        console.warn("Could not verify the saved measured-can profile", error); return null;
      }
    }
    return { ...profile.measurements };
  }

  private createCanProfileControls(panel: HTMLDetailsElement, field: (text: string, control: HTMLElement, suffix: string) => HTMLLabelElement) {
    const profiles = document.createElement("div");
    profiles.className = "inspection-fields";
    const selector = this.canProfileSelector, forget = this.canProfileForget;
    const name = document.createElement("input");
    name.type = "text";
    name.maxLength = 100;
    const status = document.createElement("output");
    status.setAttribute("aria-live", "polite");
    const { overallLength, maximumDiameter, straightBodyLength } = this.canEnvelopeInputs;

    const refresh = () => {
      const selected = selector.value;
      const choices = [new Option("Choose dimensions…", ""), ...Object.keys(referenceCans).map(label => new Option(label, label))];
      try {
        const saved = Object.keys(localStorage).filter(key => key.startsWith(canProfileStoragePrefix)).sort();
        for (const key of saved) choices.push(new Option(key.slice(canProfileStoragePrefix.length) + " (saved)", key));
      } catch (error) {
        console.warn("Could not list measured-can profiles", error);
        status.textContent = "Saved profiles are unavailable in this browser.";
      }
      selector.replaceChildren(...choices);
      selector.value = choices.some(option => option.value === selected) ? selected : "";
      forget.disabled = !selector.value.startsWith(canProfileStoragePrefix);
    };

    selector.addEventListener("change", () => {
      const key = selector.value;
      forget.disabled = !key.startsWith(canProfileStoragePrefix);
      this.loadedCanProfile = null;
      if (!key) return;
      try {
        const dimensions: unknown = forget.disabled ? referenceCans[key] : JSON.parse(localStorage.getItem(key) ?? "null");
        if (!validCanDimensions(dimensions)) throw new Error("Missing or invalid can measurements");
        const saved = key.startsWith(canProfileStoragePrefix);
        this.loadedCanProfile = { key, measurements: { label: saved ? key.slice(canProfileStoragePrefix.length) : key,
          overallLength: dimensions.overallLength, maximumDiameter: dimensions.maximumDiameter, straightBodyLength: dimensions.straightBodyLength,
          bodyDiameter: saved ? null : dimensions.maximumDiameter, frontShoulderLength: null, rearShoulderLength: null } };
        overallLength.value = String(dimensions.overallLength);
        maximumDiameter.value = String(dimensions.maximumDiameter);
        straightBodyLength.value = dimensions.straightBodyLength?.toString() ?? "";
        this.updateCanEnvelopeShiftControl();
        this.canEnvelopeStatus.textContent = "Profile dimensions loaded. Choose Apply envelope to place them.";
        status.textContent = "";
      } catch (error) {
        console.warn("Could not load measured-can profile", error);
        status.textContent = "Could not load this profile. Its saved data and the current fields were preserved.";
      }
    });

    const save = this.inspectionButton("Save dimensions", () => {
      const label = name.value.trim();
      if (!label) { status.textContent = "Enter a profile name."; name.focus(); return; }
      const dimensions = { overallLength: overallLength.valueAsNumber, maximumDiameter: maximumDiameter.valueAsNumber,
        straightBodyLength: straightBodyLength.value || straightBodyLength.validity.badInput ? straightBodyLength.valueAsNumber : null };
      if (!validCanDimensions(dimensions)) {
        status.textContent = "Enter overall length and maximum diameter from 1 to 2000 mm. Optional body length must be within that range and fit inside the overall length.";
        return;
      }
      const key = canProfileStoragePrefix + label;
      try {
        if (localStorage.getItem(key) !== null) { status.textContent = "That profile name is already saved. Choose another name."; return; }
        localStorage.setItem(key, JSON.stringify(dimensions));
      } catch (error) {
        console.warn("Could not save measured-can dimensions", error);
        status.textContent = "Could not save this profile on this device."; return;
      }
      refresh(); selector.value = key; forget.disabled = false; name.value = "";
      this.loadedCanProfile = { key, measurements: { label, ...dimensions, bodyDiameter: null, frontShoulderLength: null, rearShoulderLength: null } };
      status.textContent = `Saved ${label} on this device.`;
    });
    forget.type = "button"; forget.textContent = "Forget selected profile";
    forget.addEventListener("click", () => {
      if (!selector.value.startsWith(canProfileStoragePrefix)) return;
      try { localStorage.removeItem(selector.value); }
      catch (error) {
        console.warn("Could not remove measured-can profile", error);
        status.textContent = "Could not remove this saved profile."; return;
      }
      refresh();
      status.textContent = "Profile removed from this device.";
    });
    for (const input of [overallLength, maximumDiameter, straightBodyLength]) {
      input.addEventListener("input", () => { selector.value = ""; forget.disabled = true; });
    }
    panel.addEventListener("toggle", () => { if (panel.open) refresh(); });
    selector.addEventListener("focus", refresh);
    refresh();
    profiles.append(field("Measured can profile", selector, "can-profile"), field("New profile name", name, "can-profile-name"), save, forget, status);
    return profiles;
  }

  private createCanEnvelopeControls(field: (text: string, control: HTMLElement, suffix: string) => HTMLLabelElement) {
    const panel = document.createElement("details"), summary = document.createElement("summary");
    panel.className = "can-envelope"; summary.textContent = "Can reference envelope";
    const description = document.createElement("p");
    description.textContent = "Independent measured dimensions; the organizer stays unchanged. Enter the cylinder centre in current-view coordinates, then rotate about world X, Y, Z in that order (degrees). Placement is manual, including in print layouts; no archived can position is inferred.";
    const fields = document.createElement("div"); fields.className = "inspection-fields";
    const labels = { overallLength: "Can overall length (mm)", maximumDiameter: "Can maximum diameter (mm)",
      straightBodyLength: "Straight body length (optional mm)", insideWidth: "Lane inside width (optional mm)",
      centreX: "Reference centre X (mm)", centreY: "Reference centre Y (mm)", centreZ: "Reference centre Z (mm)",
      rotateX: "World X rotation (°)", rotateY: "World Y rotation (°)", rotateZ: "World Z rotation (°)",
      axialShift: "Axial shift along can axis (%)" };
    for (const key of Object.keys(this.canEnvelopeInputs) as (keyof typeof this.canEnvelopeInputs)[]) {
      const control = this.canEnvelopeInputs[key]; control.type = "number"; control.step = "any";
      const dimension = ["overallLength", "maximumDiameter", "straightBodyLength", "insideWidth"].includes(key);
      control.min = dimension ? "1" : key === "axialShift" ? "-100" : key.startsWith("rotate") ? "-360" : "-100000";
      control.max = dimension ? "2000" : key === "axialShift" ? "100" : key.startsWith("rotate") ? "360" : "100000";
      control.addEventListener("input", () => {
        this.updateCanEnvelopeShiftControl();
        this.canEnvelopeStatus.textContent = "Fields changed; choose Apply envelope. Any visible envelope still uses the last applied values.";
      });
      fields.append(field(labels[key], control, `can-${key}`));
    }
    const apply = this.inspectionButton("Apply envelope", () => this.applyCanEnvelope());
    this.inspectionModelButtons.push(apply);
    this.canEnvelopeCentre.type = "button"; this.canEnvelopeCentre.textContent = "Centre on selected part (positioning aid)";
    this.canEnvelopeCentre.addEventListener("click", () => {
      const selected = this.selectedInspectionPart;
      if (!selected || this.hasExplodedParts()) return;
      const centre = this.inspectionPartBounds(selected.part, selected.index).getCenter(new THREE.Vector3());
      this.canEnvelopeInputs.centreX.value = String(centre.x); this.canEnvelopeInputs.centreY.value = String(centre.y); this.canEnvelopeInputs.centreZ.value = String(centre.z);
      this.canEnvelopeStatus.textContent = "Centre copied from selected part bounds; this is a positioning aid, not a can pose. Choose Apply envelope.";
    });
    this.inspectionSelectedButtons.push(this.canEnvelopeCentre);
    this.canEnvelopeFrame.type = "button"; this.canEnvelopeFrame.textContent = "Frame envelope";
    this.canEnvelopeFrame.addEventListener("click", () => {
      if (!this.canEnvelopeGroup.visible || !this.canEnvelopeGroup.children.length) return;
      const bounds = new THREE.Box3().setFromObject(this.canEnvelopeGroup);
      this.frame(1.15, bounds);
    });
    const clear = this.inspectionButton("Clear envelope", () => { this.clearCanEnvelope(); this.requestRender(); });
    const actions = document.createElement("div"); actions.className = "inspection-actions";
    actions.append(apply, this.canEnvelopeCentre, this.canEnvelopeFrame, clear);
    const note = document.createElement("p"); note.className = "hint";
    note.textContent = "The orange cylinder encloses the entered maximum diameter; it is not a detailed can surface. Sections do not cut it, and mesh measurements ignore it. The gold line marks only a guaranteed axial straight-body band, assuming the entered width and manual axis refer to the same lane, and the reference centre is its inside midpoint along that axis. The selected-part centre generally is not this midpoint. No width measurement, collision check, contact or rolling test is performed. The gold line draws over printed parts as an axial marker, not an exposed surface. The display uses maximum diameter. Shoulder positions are unknown. ±100% shift puts the can end at either lane wall. Save dimensions to reuse them on this device. Changing the model or file view clears the envelope and placement.";
    for (const output of [this.canEnvelopeStatus, this.canEnvelopeSummary]) output.setAttribute("aria-live", "polite");
    this.canEnvelopeStatus.className = "can-envelope-status"; this.canEnvelopeSummary.className = "can-envelope-summary";
    const coordinates = document.createElement("details"), coordinatesHeading = document.createElement("summary");
    coordinatesHeading.textContent = "Full-cylinder bounds"; coordinates.append(coordinatesHeading, this.canEnvelopeBounds);
    panel.append(summary, description, this.createCanProfileControls(panel, field), fields, actions, this.canEnvelopeStatus, this.canEnvelopeVisibility, this.canEnvelopeSummary, coordinates, note);
    this.clearCanEnvelope(); return panel;
  }

  private updateCanEnvelopeShiftControl() {
    const { insideWidth, overallLength, axialShift } = this.canEnvelopeInputs;
    axialShift.disabled = insideWidth.validity.badInput || overallLength.validity.badInput
      || !Number.isFinite(insideWidth.valueAsNumber) || !Number.isFinite(overallLength.valueAsNumber)
      || insideWidth.valueAsNumber <= overallLength.valueAsNumber;
  }

  private hasExplodedParts() {
    return this.explodeT !== 0 && this.instanceBatches.some(batch => batch.entries.some(entry => entry.push.lengthSq() !== 0));
  }

  private updateCanEnvelopeVisibility() {
    const displaced = this.hasExplodedParts();
    this.canEnvelopeGroup.visible = this.inspectionOn && !this.inspectionIsolated && !displaced;
    this.canEnvelopeFrame.disabled = !this.canEnvelopeGroup.visible || !this.canEnvelopeGroup.children.length;
    if (displaced) this.canEnvelopeCentre.disabled = true;
    this.canEnvelopeVisibility.textContent = !this.canEnvelopeGroup.children.length ? "" : displaced
      ? "Envelope hidden while parts are pulled apart. Return Pull apart to zero to compare."
      : this.inspectionIsolated ? "Envelope hidden during part isolation." : this.inspectionOn ? "Reference envelope visible." : "Reference envelope hidden outside Inspect.";
  }

  private disposeCanEnvelope() {
    this.canEnvelopeGroup.traverse(object => {
      const renderable = object as THREE.Mesh;
      renderable.geometry?.dispose();
      for (const material of Array.isArray(renderable.material) ? renderable.material : [renderable.material]) material?.dispose();
    });
    this.canEnvelopeGroup.clear();
  }

  private clearCanEnvelope() {
    this.disposeCanEnvelope();
    this.canProfileSelector.value = ""; this.canProfileForget.disabled = true; this.loadedCanProfile = null;
    for (const [key, input] of Object.entries(this.canEnvelopeInputs))
      input.value = ["overallLength", "maximumDiameter", "straightBodyLength", "insideWidth"].includes(key) ? "" : "0";
    this.canEnvelopeStatus.textContent = "No reference envelope applied."; this.canEnvelopeSummary.textContent = ""; this.canEnvelopeBounds.textContent = "";
    this.updateCanEnvelopeShiftControl(); this.updateCanEnvelopeVisibility();
  }

  private applyCanEnvelope() {
    if (!this.inspectionParts.length) return;
    const values: Partial<Record<keyof typeof this.canEnvelopeInputs, number>> = {};
    for (const key of Object.keys(this.canEnvelopeInputs) as (keyof typeof this.canEnvelopeInputs)[]) {
      const input = this.canEnvelopeInputs[key];
      if (["straightBodyLength", "insideWidth"].includes(key) && input.value.trim() === "" && !input.validity.badInput) continue;
      if (key === "axialShift" && input.disabled) { values[key] = 0; continue; }
      if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
        this.canEnvelopeStatus.textContent = "Not applied: dimensions must be 1–2000 mm, centres −100000–100000 mm, rotations −360–360°, shift −100–100%. Finish or clear optional numbers. The last applied envelope is retained.";
        return;
      }
      values[key] = input.valueAsNumber;
    }
    const length = values.overallLength!, diameter = values.maximumDiameter!, body = values.straightBodyLength, width = values.insideWidth;
    if (body !== undefined && body > length || width !== undefined && width < length) {
      this.canEnvelopeStatus.textContent = "Not applied: body length must not exceed overall length, and lane inside width must be at least overall length. The last applied envelope is retained."; return;
    }
    const reference = new THREE.Group();
    reference.rotation.set(values.rotateX! * Math.PI / 180, values.rotateY! * Math.PI / 180, values.rotateZ! * Math.PI / 180, "ZYX");
    reference.position.set(values.centreX!, values.centreY!, values.centreZ!);
    // Circumscribed polygon: each side is tangent to the declared circular envelope.
    const segments = 128, radius = diameter / 2, displayRadius = radius / Math.cos(Math.PI / segments);
    const wire: THREE.Vector3[] = [];
    const point = (angle: number, axial: number) => new THREE.Vector3(displayRadius * Math.sin(angle), axial, displayRadius * Math.cos(angle));
    for (const axial of [-length / 2, length / 2]) for (let segment = 0; segment < segments; segment++)
      wire.push(point(segment * 2 * Math.PI / segments, axial), point((segment + 1) * 2 * Math.PI / segments, axial));
    for (let rib = 0; rib < 12; rib++) {
      const angle = Math.floor(rib * segments / 12) * 2 * Math.PI / segments;
      wire.push(point(angle, -length / 2), point(angle, length / 2));
    }
    const cylinder = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire),
      new THREE.LineBasicMaterial({ color: 0xe87516, transparent: true, opacity: 0.75, depthWrite: false }));
    cylinder.renderOrder = 1;
    cylinder.name = "can-reference-cylinder";
    cylinder.position.y = width === undefined ? 0 : (width - length) / 2 * values.axialShift! / 100;
    reference.add(cylinder);
    let band = "Straight-body band unavailable: declare both body length and lane inside width.";
    if (body !== undefined && width !== undefined) {
      const start = width / 2 - body, end = body - width / 2;
      band = start > end ? "No common straight-body axial band for every shoulder split and axial position."
        : `Guaranteed straight-body axial band: ${start.toFixed(3)} to ${end.toFixed(3)} mm from lane centre (${(end - start).toFixed(3)} mm wide), for any shoulder split and axial position.`;
      if (start <= end) {
        const geometry = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0,start,0), new THREE.Vector3(0,end,0),
          new THREE.Vector3(-3,start,0), new THREE.Vector3(3,start,0),
          new THREE.Vector3(-3,end,0), new THREE.Vector3(3,end,0),
        ]);
        const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xffd34d, transparent: true, depthWrite: false, depthTest: false }));
        line.name = "can-reference-body-band"; line.renderOrder = 2; reference.add(line);
      }
    }
    reference.updateMatrixWorld(true);
    const centre = new THREE.Vector3(0,cylinder.position.y,0).applyMatrix4(reference.matrixWorld);
    const axis = new THREE.Vector3(0,1,0).transformDirection(reference.matrixWorld);
    const extent = new THREE.Vector3(...[axis.x, axis.y, axis.z].map(component => Math.abs(component) * length / 2 + radius * Math.sqrt(Math.max(0,1-component*component))));
    const minimum = centre.clone().sub(extent), maximum = centre.clone().add(extent);
    const travel = width === undefined ? "Axial travel unknown." : `Total axial travel ${(width-length).toFixed(3)} mm; maximum centre shift ±${((width-length)/2).toFixed(3)} mm; applied shift ${cylinder.position.y.toFixed(3)} mm.`;
    this.disposeCanEnvelope(); this.canEnvelopeGroup.add(reference);
    if (this.canEnvelopeInputs.axialShift.disabled) this.canEnvelopeInputs.axialShift.value = "0";
    this.canEnvelopeSummary.replaceChildren(...[
      `Applied overall ${length.toFixed(3)} mm × maximum diameter ${diameter.toFixed(3)} mm.`, travel, band,
    ].map(text => { const paragraph = document.createElement("span"); paragraph.textContent = text; return paragraph; }));
    this.canEnvelopeBounds.textContent = `Full-cylinder bounds: X ${minimum.x.toFixed(3)}…${maximum.x.toFixed(3)}, Y ${minimum.y.toFixed(3)}…${maximum.y.toFixed(3)}, Z ${minimum.z.toFixed(3)}…${maximum.z.toFixed(3)} mm. Display radial excess ≤${(Math.ceil((displayRadius-radius)*1000)/1000).toFixed(3)} mm. Float32 display coordinates are approximate. No geometric clearance or contact conclusion.`;
    this.canEnvelopeStatus.textContent = "Applied in current-view coordinates. Manual position; printed model and downloads unchanged.";
    this.updateCanEnvelopeVisibility(); this.place();
  }

  private inspectionButton(label: string, action: () => void) {
    const button = document.createElement("button"); button.type = "button"; button.textContent = label;
    button.addEventListener("click", action); return button;
  }

  private populateInspectionParts() {
    this.inspectionPart.replaceChildren(new Option("Choose a part", ""));
    for (const part of this.inspectionParts) this.inspectionPart.append(new Option(part.name, part.name));
    this.refreshInspection();
  }

  private inspectionMatrix(part: typeof this.inspectionParts[number], index: number) {
    const matrix = part.mesh.matrixWorld.clone();
    const entry = part.batch?.entries[index];
    if (entry) {
      const instance = entry.rest.clone(); instance.elements[12] += entry.push.x * this.explodeT;
      instance.elements[13] += entry.push.y * this.explodeT; instance.elements[14] += entry.push.z * this.explodeT;
      // InstancedMesh stores its transform in Float32; match the displayed/picked copy.
      for (let component = 0; component < 16; component++) instance.elements[component] = Math.fround(instance.elements[component]);
      matrix.multiply(instance);
    }
    return matrix;
  }

  private inspectionPartBounds(part: typeof this.inspectionParts[number], index: number) {
    this.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3(), point = new THREE.Vector3(), matrix = this.inspectionMatrix(part, index);
    const positions = part.mesh.geometry.getAttribute("position");
    for (let vertex = 0; vertex < positions.count; vertex++) bounds.expandByPoint(point.fromBufferAttribute(positions, vertex).applyMatrix4(matrix));
    return bounds;
  }

  private visibleInspectionBounds() {
    this.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    // Framing/section-slider envelopes only; selected measurements use actual vertices.
    for (const part of this.inspectionParts) for (let index = 0; index < part.labels.length; index++) {
      if (!this.hiddenInstances.get(part.mesh)?.has(index)) bounds.union(part.mesh.geometry.boundingBox!.clone().applyMatrix4(this.inspectionMatrix(part, index)));
    }
    return bounds;
  }

  private refreshInspection() {
    const total = this.inspectionParts.reduce((count, part) => count + part.labels.length, 0);
    const visible = this.inspectionParts.reduce((count, part) => count + part.labels.filter((_, index) => !this.hiddenInstances.get(part.mesh)?.has(index)).length, 0);
    this.inspectionCount.textContent = `${visible} of ${total} shown print copies visible.${this.inspectionSampled ? " Sampled preview: inspect the complete export for full coverage." : ""}`;
    if (this.inspectionOn) this.inspectionBounds.copy(this.visibleInspectionBounds());
    for (const control of [this.inspectionPart, this.inspectionAction, this.inspectionSection, ...this.inspectionModelButtons]) control.disabled = !total;
    this.inspectionPosition.disabled = !total || this.inspectionSection.value === "off";
    this.inspectionReverse.disabled = this.inspectionPosition.disabled;
    const selected = this.selectedInspectionPart;
    const chosenPart = this.inspectionParts.find(part => part.name === this.inspectionPart.value);
    this.inspectionCopy.disabled = !chosenPart; this.inspectionCopy.max = String(chosenPart?.labels.length ?? 1);
    if (selected && this.inspectionOn) {
      const size = this.inspectionPartBounds(selected.part, selected.index).getSize(new THREE.Vector3());
      const hidden = this.hiddenInstances.get(selected.part.mesh)?.has(selected.index);
      this.inspectionSelection.textContent = `${selected.part.name} · ${selected.part.labels[selected.index]}${hidden ? " (hidden)" : ""}: X ${size.x.toFixed(3)} × Y ${size.y.toFixed(3)} × Z ${size.z.toFixed(3)} mm`;
      for (const button of this.inspectionSelectedButtons) button.disabled = !!hidden;
      if (this.inspectionOn && !hidden) {
        if (!this.selectionOutline) { this.selectionOutline = new THREE.Box3Helper(new THREE.Box3(), 0xe08020); this.inspectionOverlays.add(this.selectionOutline); }
        this.selectionOutline.box.copy(this.inspectionPartBounds(selected.part, selected.index)); this.selectionOutline.visible = true;
      } else if (this.selectionOutline) this.selectionOutline.visible = false;
    } else {
      this.inspectionSelection.textContent = "Choose a part or click a visible model surface.";
      for (const button of this.inspectionSelectedButtons) button.disabled = true;
      if (this.selectionOutline) this.selectionOutline.visible = false;
    }
    if (this.inspectionOn && this.inspectionSection.value !== "off" && !this.inspectionBounds.isEmpty()) {
      const axis = this.inspectionSection.value.toLowerCase() as "x" | "y" | "z";
      const position = this.inspectionBounds.min[axis] + (this.inspectionBounds.max[axis] - this.inspectionBounds.min[axis]) * Number(this.inspectionPosition.value) / 100;
      const normal = new THREE.Vector3(); normal[axis] = -1; this.sectionPlane.set(normal, position);
      if (this.inspectionReverse.checked) this.sectionPlane.negate();
      this.inspectionSectionReadout.textContent = `Showing ${this.inspectionSection.value} ${this.inspectionReverse.checked ? "≥" : "≤"} ${position.toFixed(3)} mm. Open display cut.`;
    } else this.inspectionSectionReadout.textContent = total ? "Section off." : "Waiting for a model.";
    this.updateCanEnvelopeVisibility();
    this.applyInspectionMaterials();
    if (this.inspectionOn) this.place(); else this.requestRender();
  }

  private applyInspectionMaterials() {
    if (!this.inspectionOn) return;
    const planes = this.inspectionOn && this.inspectionSection.value !== "off" && !this.inspectionBounds.isEmpty() ? this.sectionPlanes : null;
    for (const part of this.inspectionParts) for (const material of Array.isArray(part.mesh.material) ? part.mesh.material : [part.mesh.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      if (!this.inspectionMaterials.has(material)) this.inspectionMaterials.set(material, { color: material.color.clone(), side: material.side });
      const original = this.inspectionMaterials.get(material)!;
      const side = this.inspectionOn ? THREE.DoubleSide : original.side;
      if (material.side !== side || material.clippingPlanes !== planes) { material.side = side; material.clippingPlanes = planes; material.needsUpdate = true; }
      material.color.copy(this.inspectionOn && this.inspectionNeutral.checked ? new THREE.Color(0xaac4b5) : original.color);
    }
  }

  private restoreInspectionMaterials() {
    for (const part of this.inspectionParts) for (const material of Array.isArray(part.mesh.material) ? part.mesh.material : [part.mesh.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      const original = this.inspectionMaterials.get(material);
      if (original) { material.color.copy(original.color); material.side = original.side; }
      material.clippingPlanes = null; material.needsUpdate = true;
    }
  }

  private updateInspectionVisibility() {
    for (const part of this.inspectionParts) if (!(part.mesh instanceof THREE.InstancedMesh))
      part.mesh.visible = !this.hiddenInstances.get(part.mesh)?.has(0);
    this.cans.visible = this.cansOn && !this.inspectionIsolated;
    this.explode(this.explodeT);
  }

  private clearMeasurements() {
    this.measurementPoints = [];
    for (const child of [...this.inspectionOverlays.children]) {
      if (child === this.selectionOutline) continue;
      this.inspectionOverlays.remove(child);
      const object = child as THREE.Mesh;
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    }
    this.inspectionMeasurement.textContent = "Choose two mesh points to measure a direct distance in mm.";
    this.requestRender();
  }

  private clearInspectionOverlays() {
    this.clearMeasurements();
    if (this.selectionOutline) {
      this.inspectionOverlays.remove(this.selectionOutline); this.selectionOutline.geometry.dispose();
      const material = this.selectionOutline.material;
      for (const entry of Array.isArray(material) ? material : [material]) entry.dispose();
      this.selectionOutline = null;
    }
  }

  private pickInspectionPoint(event: PointerEvent) {
    const bounds = this.ren.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    this.scene.updateMatrixWorld(true); this.cam.updateMatrixWorld();
    const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, this.cam);
    const meshes: THREE.Mesh[] = [];
    this.group.traverseVisible(object => { if (object instanceof THREE.Mesh) meshes.push(object); });
    const hits = ray.intersectObjects(meshes, false);
    const sectioned = this.inspectionSection.value !== "off" && !this.inspectionBounds.isEmpty();
    const hit = hits.find(hit => {
      const part = this.inspectionParts.find(part => part.mesh === hit.object);
      if (!part) return true; // Visible cans or other non-part meshes block selection.
      return !this.hiddenInstances.get(part.mesh)?.has(hit.instanceId ?? 0)
        && (!sectioned || this.sectionPlane.distanceToPoint(hit.point) >= -0.0000001);
    });
    if (!hit) return;
    const part = this.inspectionParts.find(part => part.mesh === hit.object);
    if (!part) return;
    const index = hit.instanceId ?? 0;
    this.selectedInspectionPart = { part, index }; this.inspectionPart.value = part.name; this.inspectionCopy.value = String(index + 1);
    this.refreshInspection();
    if (this.inspectionAction.value === "select") return;
    let point = hit.point.clone();
    if (this.inspectionAction.value === "vertex" && hit.face) {
      const positions = part.mesh.geometry.getAttribute("position"), matrix = this.inspectionMatrix(part, index);
      const candidates = [hit.face.a, hit.face.b, hit.face.c].map(vertex => new THREE.Vector3().fromBufferAttribute(positions, vertex).applyMatrix4(matrix))
        .filter(point => !sectioned || this.sectionPlane.distanceToPoint(point) >= -0.0000001)
        .sort((first, second) => first.distanceToSquared(hit.point) - second.distanceToSquared(hit.point));
      if (!candidates.length) return;
      point = candidates[0];
    }
    if (this.measurementPoints.length === 2) this.clearMeasurements();
    this.measurementPoints.push({ point, label: `${part.name} · ${part.labels[index]}` });
    const radius = Math.max(0.2, Math.min(2, this.inspectionBounds.getSize(new THREE.Vector3()).length() * 0.003));
    const marker = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 6), new THREE.MeshBasicMaterial({ color: 0xcc5715 }));
    marker.position.copy(point); this.inspectionOverlays.add(marker);
    const text = this.measurementPoints.map((entry, index) => `${index ? "B" : "A"}: ${entry.label} (${entry.point.toArray().map(value => value.toFixed(3)).join(", ")})`);
    if (this.measurementPoints.length === 2) {
      const [first, second] = this.measurementPoints;
      this.inspectionOverlays.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([first.point, second.point]), new THREE.LineBasicMaterial({ color: 0xcc5715 })));
      text.push(`Distance: ${first.point.distanceTo(second.point).toFixed(3)} mm`);
    }
    this.inspectionMeasurement.textContent = text.join(" · "); this.requestRender();
  }

  private geom(m: MeshData): THREE.BufferGeometry {
    let g = this.geoms.get(m.name);
    if (!g) {
      g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(m.pos, 3));
      g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      g.computeVertexNormals();
      g.computeBoundingBox();
      this.geoms.set(m.name, g);
    }
    return g;
  }

  private mesh(m: MeshData, color: number): THREE.Mesh {
    return new THREE.Mesh(this.geom(m), new THREE.MeshStandardMaterial({ color, metalness: 0.05, roughness: 0.62, flatShading: true }));
  }

  private clear() {
    this.clearCanEnvelope();
    this.restoreInspectionMaterials();
    this.clearInspectionOverlays();
    this.inspectionParts = []; this.hiddenInstances = new WeakMap();
    this.selectedInspectionPart = null; this.inspectionIsolated = false; this.inspectionSampled = false;
    this.inspectionBounds.makeEmpty(); this.perspectiveView = null; this.plateBed = null;
    this.inspectionMaterials = new WeakMap();
    this.inspectionPart.replaceChildren(new Option("Choose a part", ""));
    this.refreshInspection();
    this.scene.remove(this.group);
    this.instanceBatches = [];
    // three.js holds GPU buffers until they are disposed; dropping the JS reference frees
    // nothing. Every view change built a new group and left the old one's buffers behind,
    // so clicking between two plate tabs leaked both plates' geometry every time. Cached
    // geometries outlive the group on purpose - reset() owns those.
    const cached = new Set(this.geoms.values());
    this.group.traverse((object) => {
      const mesh = object as Partial<THREE.Mesh>;
      if (!mesh.geometry) return;
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (!cached.has(mesh.geometry)) mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material!]) material?.dispose();
    });
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.requestRender();
  }

  private frame(pad = 1.15, selectedBounds?: THREE.Box3) {
    // Frame what is on screen. Box3.setFromObject counts invisible objects, and both the
    // bed and the grid are added hidden by default: a 400 mm bed framed the camera for a
    // 400 mm object while a 45 mm part was showing, so the part rendered tiny. Turning
    // the bed on still frames it, which is the point of turning it on.
    const b = selectedBounds ?? (this.inspectionOn ? this.visibleInspectionBounds() : new THREE.Box3());
    if (!selectedBounds && !this.inspectionOn) for (const child of this.group.children) if (child.visible) b.expandByObject(child);
    if (b.isEmpty()) return;
    b.getCenter(this.target);
    const aspect = Math.max(1, this.el.clientWidth) / Math.max(1, this.el.clientHeight);
    const verticalHalfAngle = this.perspectiveCamera.fov * Math.PI / 360;
    const limitingHalfAngle = Math.atan(Math.tan(verticalHalfAngle) * Math.min(1, aspect));
    // The bounding sphere must fit the narrower field of view, including the
    // perspective depth of its nearest points. The sine gives its tangent cone.
    this.dist = b.getSize(new THREE.Vector3()).length() * pad / (2 * Math.sin(limitingHalfAngle));
    if (this.inspectionOn && !this.perspectiveView) this.perspectiveView = { theta: this.theta, phi: this.phi, dist: this.dist, target: this.target.clone() };
    this.place();
  }

  /** What the WebGL context still holds. The only way to see a leak from outside; the UI
   *  test reads it through a window hook, since nothing else can observe the renderer. */
  info(): { geometries: number; textures: number; instances: number; objects: number } {
    let instances = 0, objects = 0;
    this.group.traverse((object) => { objects++; if (object instanceof THREE.InstancedMesh) instances += object.count; });
    return { geometries: this.ren.info.memory.geometries, textures: this.ren.info.memory.textures, instances, objects };
  }

  reset() {
    this.clear(); // before the cache empties, or clear() disposes what it is about to lose
    for (const geometry of this.geoms.values()) geometry.dispose();
    this.geoms.clear();
  }

  /** Cans in the assembly view. They sit inside the lanes, so framing on the visible
   *  objects alone still covers them and the camera does not jump when they come on. */
  showCans(on: boolean) { this.cansOn = on; this.cans.visible = on && !this.inspectionIsolated; this.requestRender(); }

  showGrid(on: boolean) { this.gridOn = on; this.grid.visible = on; this.requestRender(); }

  /** The printer bed, centred under the model, so the footprint reads against the plate. */
  showBed(on: boolean) { this.bedOn = on; this.bed.visible = on && !this.inspectionOn; this.requestRender(); }

  /** Pull the assembly apart along each joint: 0 is assembled, 1 is fully open. */
  explode(t: number) {
    this.explodeT = t;
    const matrix = new THREE.Matrix4();
    for (const { mesh, entries } of this.instanceBatches) {
      entries.forEach(({ rest, push }, index) => {
        matrix.copy(rest);
        matrix.elements[12] += push.x * t;
        matrix.elements[13] += push.y * t;
        matrix.elements[14] += push.z * t;
        if (this.hiddenInstances.get(mesh)?.has(index)) matrix.scale(new THREE.Vector3(0, 0, 0));
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingBox(); mesh.computeBoundingSphere();
    }
    this.updateCanEnvelopeVisibility();
    if (this.inspectionOn) { this.clearMeasurements(); this.refreshInspection(); }
    this.requestRender();
  }

  showPart(p: PartOut, bed: [number, number, number]) {
    this.clear();
    const mesh = this.mesh(p.mesh, COL[p.role]);
    this.group.add(mesh);
    this.inspectionParts.push({ mesh, name: p.name, labels: ["Part"] });
    this.populateInspectionParts();
    this.addFloor(bed);
    this.phi = 1.05; this.frame(1.05);
  }

  /** The assembled stack with cans, from the same part meshes. Every plate is modelled
   *  flat, the way it prints; here each one is stood back up inside a group per lane that
   *  carries the tier's position and the cascade's 180° turn. */
  showAssembly(parts: PartOut[], o: Options, d: Derived) {
    const preview = previewCounts(o, d);
    function* cans() { for (const placement of assemblyCans(o, d)) yield { ...placement, stackIndex: 0 }; }
    return this.showAssemblyInstances(parts, partManifest(o, d), assemblyPlacements(o, d),
      [{ diameter: o.canD, height: o.canL, count: preview.cans }], cans(), preview, o.bed);
  }

  showMixedAssembly(parts: PartOut[], layout: MixedLayout) {
    return this.showAssemblyInstances(parts, mixedPartManifest(layout), mixedAssemblyPlacements(layout),
      layout.stacks.map((stack) => ({ diameter: stack.options.canD, height: stack.options.canL, count: stack.cans })),
      mixedAssemblyCans(layout), mixedPreviewCounts(layout), layout.request.shared.bed);
  }

  showIndependentRowsAssembly(parts: PartOut[], layout: IndependentRowsLayout) {
    return this.showAssemblyInstances(parts, independentRowsPartManifest(layout), independentRowsAssemblyPlacements(layout),
      layout.rows.flatMap(row => row.lanes.map(lane => ({ diameter: lane.options.canD, height: lane.options.canL, count: lane.cans }))),
      independentRowsAssemblyCans(layout), independentRowsPreviewCounts(layout), layout.request.shared.bed);
  }

  private showAssemblyInstances(parts: PartOut[], descriptors: { name: string; qty: number }[],
    placements: Iterable<AssemblyPlacement>, canSpecifications: { diameter: number; height: number; count: number }[],
    canPlacements: Iterable<{ stackIndex: number; pose: Pose; push: [number, number, number] }>,
    preview: { stride: number; sampled: boolean; cans: number }, bed: [number, number, number]) {
    this.clear();
    this.inspectionSampled = preview.sampled;
    const byName = new Map(parts.map((part) => [part.name, part]));
    const { stride, sampled, cans: canCount } = preview;
    const batches = new Map<string, typeof this.instanceBatches[number]>();
    for (const descriptor of descriptors) {
      const part = byName.get(descriptor.name);
      if (!part) throw new Error(`Assembly is missing ${descriptor.name}`);
      const material = new THREE.MeshStandardMaterial({ color: COL[part.role], metalness: 0.05, roughness: 0.62, flatShading: true });
      const mesh = new THREE.InstancedMesh(this.geom(part.mesh), material, Math.ceil(descriptor.qty / stride));
      const batch = { mesh, entries: [] as { rest: THREE.Matrix4; push: THREE.Vector3 }[] };
      batches.set(descriptor.name, batch);
      this.instanceBatches.push(batch); this.group.add(mesh);
      this.inspectionParts.push({ mesh, name: descriptor.name, labels: [], batch });
    }
    const matrixOf = (pose: Pose) => {
      const rotation = new THREE.Euler(...pose.rotate.map((angle) => angle * Math.PI / 180) as [number, number, number], "ZYX");
      return new THREE.Matrix4().compose(new THREE.Vector3(...pose.translate), new THREE.Quaternion().setFromEuler(rotation), new THREE.Vector3(1, 1, 1));
    };
    const seen = new Map<string, number>();
    for (const placement of placements) {
      const index = seen.get(placement.name) ?? 0; seen.set(placement.name, index + 1);
      if (index % stride !== 0) continue;
      batches.get(placement.name)!.entries.push({ rest: matrixOf(placement.pose), push: new THREE.Vector3(...placement.push) });
      this.inspectionParts.find(part => part.name === placement.name)!.labels.push(`Copy ${index + 1}`);
    }
    const cans = new THREE.Group(); cans.visible = this.cansOn; this.cans = cans; this.group.add(cans);
    const canBatches = canSpecifications.map((specification) => {
      const cylinder = new THREE.CylinderGeometry(specification.diameter / 2, specification.diameter / 2, specification.height, sampled ? 16 : 36);
      const mesh = new THREE.InstancedMesh(cylinder, new THREE.MeshStandardMaterial({ color: COL.can, roughness: 0.45 }), Math.ceil(specification.count / stride));
      const batch = { mesh, entries: [] as { rest: THREE.Matrix4; push: THREE.Vector3 }[] };
      this.instanceBatches.push(batch); cans.add(mesh);
      return batch;
    });
    const seenCans = canSpecifications.map(() => 0);
    for (const placement of canPlacements) {
      if (seenCans[placement.stackIndex]++ % stride !== 0) continue;
      canBatches[placement.stackIndex].entries.push({ rest: matrixOf(placement.pose), push: new THREE.Vector3(...placement.push) });
    }
    for (const batch of this.instanceBatches) batch.mesh.count = batch.entries.length;
    this.populateInspectionParts();
    this.explode(this.explodeT);
    this.addFloor(bed);
    this.theta = 2.45; this.phi = 1.0; this.frame(1.05);
    return { sampled, shownCans: canBatches.reduce((count, batch) => count + batch.entries.length, 0), totalCans: canCount };
  }

  /** Read-only file geometry and recorded transforms; no current layout or can generator. */
  showImported(archive: InspectionArchive, viewIndex: number) {
    const view = archive.views[viewIndex];
    if (!view || !Number.isSafeInteger(viewIndex)) throw new Error("Unknown imported view");
    this.clear(); this.explodeT = 0;
    const stride = Math.max(1, Math.ceil(view.occurrences.length / PREVIEW_INSTANCE_LIMIT));
    this.inspectionSampled = stride > 1;
    const groups = new Map<number, typeof view.occurrences>();
    view.occurrences.forEach((occurrence, index) => {
      if (index % stride) return;
      const group = groups.get(occurrence.geometry) ?? [];
      group.push(occurrence); groups.set(occurrence.geometry, group);
    });
    let shown = 0;
    for (const [geometry, occurrences] of groups) {
      const source = archive.meshes[geometry];
      if (!source) throw new Error("Imported occurrence has no geometry");
      const mesh = new THREE.InstancedMesh(this.geom(source), new THREE.MeshStandardMaterial({ color: COL.lane, roughness: 0.62, flatShading: true }), occurrences.length);
      const batch = { mesh, entries: occurrences.map(occurrence => ({ rest: new THREE.Matrix4().fromArray(occurrence.matrix), push: new THREE.Vector3(...occurrence.push) })) };
      this.instanceBatches.push(batch); this.group.add(mesh);
      this.inspectionParts.push({ mesh, name: `${occurrences[0].label} · geometry ${geometry + 1}`, labels: occurrences.map(occurrence => occurrence.label), batch });
      shown += occurrences.length;
    }
    this.populateInspectionParts(); this.explode(0);
    this.theta = 2.45; this.phi = 1.0; this.frame(1.05);
    return { shown, total: view.occurrences.length, sampled: stride > 1 };
  }

  /** A print plate as the slicer will see it. */
  showPlate(plan: PackedPlan, bed: [number, number, number]) {
    this.clear();
    const bedMesh = new THREE.Mesh(new THREE.BoxGeometry(bed[0], bed[1], 2), new THREE.MeshStandardMaterial({ color: COL.bed, roughness: 0.9 }));
    bedMesh.position.set(bed[0] / 2, bed[1] / 2, -1); bedMesh.visible = !this.inspectionOn; this.plateBed = bedMesh; this.group.add(bedMesh);
    const placementsByGeometry = new Map<number, PackedPlan["placements"]>();
    for (const placement of plan.placements) {
      const placements = placementsByGeometry.get(placement.geometry) ?? [];
      placements.push(placement); placementsByGeometry.set(placement.geometry, placements);
    }
    const matrix = new THREE.Matrix4();
    for (const [geometry, placements] of placementsByGeometry) {
      const mesh = new THREE.InstancedMesh(this.geom(plan.geometries[geometry]), new THREE.MeshStandardMaterial({ color: COL.lane, roughness: 0.62, flatShading: true }), placements.length);
      placements.forEach((placement, index) => {
        matrix.makeRotationZ(placement.rotation90 ? Math.PI / 2 : 0);
        matrix.setPosition(...placement.translation); mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingBox(); mesh.computeBoundingSphere();
      this.group.add(mesh);
      const entries = placements.map((placement, index) => {
        const rest = new THREE.Matrix4(); mesh.getMatrixAt(index, rest);
        return { rest, push: new THREE.Vector3() };
      });
      const batch = { mesh, entries }; this.instanceBatches.push(batch);
      this.inspectionParts.push({ mesh, name: plan.geometries[geometry].name, labels: placements.map(placement => placement.name), batch });
    }
    this.populateInspectionParts();
    this.phi = 0.8; this.frame(1.1);
  }

  private addFloor(bed: [number, number, number]) {
    const b = new THREE.Box3().setFromObject(this.group);
    const s = Math.max(300, b.getSize(new THREE.Vector3()).length());
    const c = b.getCenter(new THREE.Vector3());
    const gh = new THREE.GridHelper(s, 20, 0xb8c0cc, 0xd6dbe3); gh.rotation.x = Math.PI / 2;
    gh.position.set(c.x, c.y, b.min.z - 0.5); gh.visible = this.gridOn;
    this.grid = gh; this.group.add(gh);
    // the bed's top face sits just under the grid so the lines draw over it
    const bedMesh = new THREE.Mesh(new THREE.BoxGeometry(bed[0], bed[1], 2), new THREE.MeshStandardMaterial({ color: COL.bed, roughness: 0.9 }));
    bedMesh.position.set(c.x, c.y, b.min.z - 1.6); bedMesh.visible = this.bedOn && !this.inspectionOn;
    this.bed = bedMesh; this.group.add(bedMesh);
  }
}
