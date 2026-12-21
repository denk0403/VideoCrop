import { adjustBox } from "./editor-state.mjs";

const handles = [
    "top-left",
    "top",
    "top-right",
    "left",
    "right",
    "bottom-left",
    "bottom",
    "bottom-right",
];
const styles = `
:host {
    position:absolute;
    box-sizing:border-box;
    container-type:size;
    cursor:move;
    touch-action:none;
    user-select:none;
    -webkit-user-select:none;
    outline:2px solid white;
    outline-offset:-2px;
    box-shadow:0 0 0 3px #102539, 0 0 0 100vmax #07172780;
}
:host(:focus-visible) {
    outline:3px solid #64fff4;
    outline-offset:-3px;
    box-shadow:inset 0 0 0 3px #64fff4, inset 0 0 0 5px #102539, 0 0 0 100vmax #07172780;
}
.handle {
    position:absolute;
    width:28px;
    height:28px;
    display:grid;
    place-items:center;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    cursor:ns-resize;
}
.handle::after {
    content:"";
    width:10px;
    height:10px;
    background:white;
    border:2px solid #1759bd;
    border-radius:50%;
}
[id*=left] {left:0;cursor:ew-resize}
[id*=right] {left:100%;cursor:ew-resize}
[id*=top] {top:0}
[id*=bottom] {top:100%}
#bottom-right,#top-left {cursor:nwse-resize}
#bottom-left,#top-right {cursor:nesw-resize}
@media(pointer:coarse){.handle{width:36px;height:36px}}
:host([at-left]) [id*=left] {left:8px}
:host([at-right]) [id*=right] {left:calc(100% - 8px)}
:host([at-top]) [id*=top] {top:8px}
:host([at-bottom]) [id*=bottom] {top:calc(100% - 8px)}
@container (width < 85px) {#top,#bottom {display:none}}
@container (height < 85px) {#left,#right {display:none}}
#dimensions {
    display:none;
    position:absolute;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    background:#102539ed;
    color:white;
    font:600 .875rem/1.4 system-ui,sans-serif;
    font-variant-numeric:tabular-nums;
    padding:.3rem .55rem;
    border-radius:.4rem;
    white-space:pre;
    text-align:center;
    pointer-events:none;
}
@container (min-width:180px) and (min-height:100px) {
    :host(:is(:focus,:hover)) #dimensions{display:block}
}
`;

export class AreaSelector extends HTMLElement {
    ratio;
    #box;
    #source;
    #gesture;
    #frame;

    constructor() {
        super();
        this.attachShadow({ mode: "open" }).innerHTML =
            `<style>${styles}</style>` +
            '<span id="dimensions" aria-hidden="true"></span>' +
            handles.map((id) => `<div id="${id}" class="handle"></div>`).join("");
        this.addEventListener("keydown", (e) => this.#key(e));
        this.addEventListener("pointerdown", (e) => this.#start(e));
        this.addEventListener("pointermove", (e) => this.#move(e));
        this.addEventListener("pointerup", (e) => {
            if (this.#gesture?.id !== e.pointerId) return;
            this.#move(e);
            this.#stop();
        });
        for (const name of ["pointercancel", "lostpointercapture"]) {
            this.addEventListener(name, (e) => {
                if (this.#gesture?.id === e.pointerId) this.#stop();
            });
        }
    }

    disconnectedCallback() {
        this.clearSelection();
    }

    clearSelection() {
        cancelAnimationFrame(this.#frame);
        this.#frame = this.#gesture = this.#source = this.#box = undefined;
    }

    setSelection(box, source) {
        this.#box = box;
        this.#source = { width: source.width, height: source.height };
        this.toggleAttribute("at-left", box.x === 0);
        this.toggleAttribute("at-top", box.y === 0);
        this.toggleAttribute("at-right", box.x + box.width === source.width);
        this.toggleAttribute("at-bottom", box.y + box.height === source.height);
        this.shadowRoot.getElementById("dimensions").textContent =
            `X ${box.x}  Y ${box.y}\n${box.width} × ${box.height}`;
        this.style.left = (box.x / source.width) * 100 + "%";
        this.style.top = (box.y / source.height) * 100 + "%";
        this.style.width = (box.width / source.width) * 100 + "%";
        this.style.height = (box.height / source.height) * 100 + "%";
    }

    #change(box) {
        this.dispatchEvent(new CustomEvent("change", { detail: box }));
    }

    #start(e) {
        if (e.button !== 0 || !e.isPrimary || this.#gesture || !this.#box) return;
        e.preventDefault();
        this.focus({ preventScroll: true });
        const bounds = this.parentElement.getBoundingClientRect();
        this.#gesture = {
            id: e.pointerId,
            box: this.#box,
            handle: e.composedPath()[0] === this ? "move" : e.composedPath()[0].id,
            x: e.pageX,
            y: e.pageY,
            scaleX: this.#source.width / bounds.width,
            scaleY: this.#source.height / bounds.height,
        };
        this.setPointerCapture(e.pointerId);
    }

    #move(e) {
        const gesture = this.#gesture;
        if (gesture?.id !== e.pointerId) return;
        gesture.dx = (e.pageX - gesture.x) * gesture.scaleX;
        gesture.dy = (e.pageY - gesture.y) * gesture.scaleY;
        this.#frame ??= requestAnimationFrame(() => this.#flush());
    }

    #flush() {
        this.#frame = undefined;
        const g = this.#gesture;
        this.#change(adjustBox(g.box, this.#source, g.handle, g.dx, g.dy, this.ratio));
    }

    #stop() {
        if (this.#frame !== undefined) {
            cancelAnimationFrame(this.#frame);
            this.#flush();
        }
        this.#gesture = undefined;
    }

    #key(e) {
        if (!this.#box || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key))
            return;
        e.preventDefault();
        const step = e.metaKey ? (e.shiftKey ? 25 : 10) : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const handle = e.ctrlKey && e.altKey ? "bottom-right" : "move";
        if (this.ratio && handle === "bottom-right") {
            // An arrow key specifies the exact step along its own axis.
            this.#change(
                adjustBox(
                    this.#box,
                    this.#source,
                    handle,
                    dx || dy * this.ratio,
                    dy || dx / this.ratio,
                    this.ratio,
                ),
            );
            return;
        }
        this.#change(adjustBox(this.#box, this.#source, handle, dx, dy, this.ratio));
    }
}

customElements.define("area-selector", AreaSelector);
