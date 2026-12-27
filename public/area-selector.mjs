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
<<<<<<< HEAD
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
=======

        this.#r = this.attachShadow({ mode: "open" });
        this.#r.innerHTML = /* html */ `
                <style>${styles}</style>
                <div class='resizable'>
                    <div id="right" class='resizer'></div>
                    <div id="left" class='resizer'></div>
                    <div id="bottom" class='resizer'></div>
                    <div id="top" class='resizer'></div>
                    <div id="top-left" class='resizer'></div>
                    <div id="top-right" class='resizer'></div>
                    <div id="bottom-left" class='resizer'></div>
                    <div id="bottom-right" class='resizer'></div>
                    <slot></slot>
                </div>
            `;

        let onChange;
        Object.defineProperty(this, "onchange", {
            get() {
                return onChange;
            },
            set(fn) {
                if (onChange) this.removeEventListener("change", onChange);
                onChange = fn;
                this.addEventListener("change", fn);
            },
        });
    }

    get x() {
        return this.offsetLeft;
    }

    get y() {
        return this.offsetTop;
    }

    get width() {
        return this.offsetWidth;
    }

    get height() {
        return this.offsetHeight;
    }

    dispatchChangeEvent() {
        this.dispatchEvent(new CustomEvent("change"));
    }

    connectedCallback() {
        this.#watchParentBox();
        this.#makeResizable();
        this.#makeDraggable();
        this.#attachKeyBindings();
    }

    #makeResizable() {
        /** @typedef {{prevPageX: number; prevPageY: number}} Scope */
        /** @typedef {(scope: Scope) => (e: PointerEvent) => any} ResizeHandlerGenerator */

        /**
         * @template E
         * @param {((e: E) => any)[]} fns
         * @returns {(e: E) => void}
         */
        const chain =
            (...fns) =>
            (e) =>
                fns.forEach((fn) => fn(e));

        /** @type {ResizeHandlerGenerator} */
        const createHandleRight = (scope) => (e) => {
            const left = this.offsetLeft;
            const width = this.offsetWidth;
            const right = this.#parentBox.width - (left + width);

            const movementX = e.pageX - scope.prevPageX;
            const newWidth = clamp(MIN_SIZE, width + movementX, width + right);

            this.style.width = newWidth + "px";
            scope.prevPageX = e.pageX;
        };
        /** @type {ResizeHandlerGenerator} */
        const createHandleLeft = (scope) => (e) => {
            const left = this.offsetLeft;
            const width = this.offsetWidth;

            const movementX = e.pageX - scope.prevPageX;
            const xShift = clamp(-left, movementX, width - MIN_SIZE);
            const newWidth = width - xShift;
            const newLeft = left + xShift;

            this.style.width = newWidth + "px";
            this.style.left = newLeft + "px";
            scope.prevPageX = e.pageX;
        };
        /** @type {ResizeHandlerGenerator} */
        const createHandleBottom = (scope) => (e) => {
            const height = this.offsetHeight;
            const top = this.offsetTop;
            const bottom = this.#parentBox.height - (top + height);

            const movementY = e.pageY - scope.prevPageY;
            const newHeight = clamp(MIN_SIZE, height + movementY, height + bottom);

            this.style.height = newHeight + "px";
            scope.prevPageY = e.pageY;
        };
        /** @type {ResizeHandlerGenerator} */
        const createHandleTop = (scope) => (e) => {
            const height = this.offsetHeight;
            const top = this.offsetTop;

            const movementY = e.pageY - scope.prevPageY;
            const yShift = clamp(-top, movementY, height - MIN_SIZE);
            const newHeight = height - yShift;
            const newTop = top + yShift;

            this.style.height = newHeight + "px";
            this.style.top = newTop + "px";
            scope.prevPageY = e.pageY;
        };

        /** @type {Record<string, ResizeHandlerGenerator>} */
        const handlerGeneratorMap = {
            right: createHandleRight,
            bottom: createHandleBottom,
            left: createHandleLeft,
            top: createHandleTop,
            "bottom-right": (scope) => chain(createHandleBottom(scope), createHandleRight(scope)),
            "bottom-left": (scope) => chain(createHandleBottom(scope), createHandleLeft(scope)),
            "top-right": (scope) => chain(createHandleTop(scope), createHandleRight(scope)),
            "top-left": (scope) => chain(createHandleTop(scope), createHandleLeft(scope)),
        };

        /** @type {NodeListOf<HTMLElement>} */
        const resizers = this.#r.querySelectorAll(".resizer");
        for (const resizer of resizers) {
            /** @type {Scope} */
            const scope = { prevPageX: 0, prevPageY: 0 };
            const handleResize = handlerGeneratorMap[resizer.id](scope);

            resizer.addEventListener("pointerdown", (e) => {
                e.preventDefault();
                e.stopPropagation();

                const pid = e.pointerId;
                scope.prevPageX = e.pageX;
                scope.prevPageY = e.pageY;

                /** @param {PointerEvent} e */
                const guardedResize = (e) => {
                    if (e.pointerId === pid) {
                        handleResize(e);
                        this.dispatchChangeEvent();
                    }
                };

                this.focus();
                const abortCtrl = new AbortController();

                window.addEventListener("pointermove", guardedResize, {
                    signal: abortCtrl.signal,
                });

                window.addEventListener(
                    "pointerup",
                    (e) => {
                        if (e.pointerId === pid) abortCtrl.abort();
                    },
                    { signal: abortCtrl.signal },
                );
>>>>>>> origin/master
            });
        }
    }

<<<<<<< HEAD
    disconnectedCallback() {
        this.clearSelection();
=======
    #makeDraggable() {
        let startLeft, // distance to parent's left edge (relative x-offset)
            startTop, // distance to parent's top edge (relative y-offset)
            startRight, // distance to parent's right edge
            startBottom, // distance to parent's bottom edge
            startPageX,
            startPageY;

        /** @param {MouseEvent | Touch} e */
        const handleTranslate = (e) => {
            const movementX = e.pageX - startPageX;
            const movementY = e.pageY - startPageY;

            this.style.left = clamp(0, startLeft + movementX, startLeft + startRight) + "px";
            this.style.top = clamp(0, startTop + movementY, startTop + startBottom) + "px";
        };

        /** @type {number?} */
        let currentPid = null;
        /** @param {PointerEvent} e */
        const guardedTranslate = (e) => {
            if (e.pointerId === currentPid) {
                handleTranslate(e);
                this.dispatchChangeEvent();
            }
        };

        this.addEventListener("pointerdown", (e) => {
            // abort if a pointer is already active
            if (currentPid !== null) return;
            currentPid = e.pointerId;

            // assign initial conditions
            startLeft = this.offsetLeft;
            startTop = this.offsetTop;
            startRight = this.#parentBox.width - (startLeft + this.offsetWidth);
            startBottom = this.#parentBox.height - (startTop + this.offsetHeight);
            startPageX = e.pageX;
            startPageY = e.pageY;

            this.focus();
            window.addEventListener("pointermove", guardedTranslate);
        });

        window.addEventListener("pointerup", (e) => {
            if (currentPid === null || e.pointerId !== currentPid) return;
            window.removeEventListener("pointermove", guardedTranslate);
            currentPid = null;
        });
>>>>>>> origin/master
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

<<<<<<< HEAD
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
=======
            if (e.ctrlKey && e.altKey) {
                // resize
                switch (e.key) {
                    case "ArrowUp":
                        shift *= -1;
                    case "ArrowDown": {
                        e.preventDefault();
                        const newHeight = clamp(MIN_SIZE, height + shift, height + availBottom);
                        this.style.height = newHeight + "px";
                        break;
                    }
                    case "ArrowLeft":
                        shift *= -1;
                    case "ArrowRight": {
                        e.preventDefault();
                        const newWidth = clamp(MIN_SIZE, width + shift, width + availRight);
                        this.style.width = newWidth + "px";
                        break;
                    }
                    default:
                        return;
                }
            } else {
                // translate
                switch (e.key) {
                    case "ArrowUp":
                        shift *= -1;
                    case "ArrowDown": {
                        e.preventDefault();
                        const newTop = clamp(0, availTop + shift, availTop + availBottom);
                        this.style.top = newTop + "px";
                        break;
                    }
                    case "ArrowLeft":
                        shift *= -1;
                    case "ArrowRight": {
                        e.preventDefault();
                        const newLeft = clamp(0, availLeft + shift, availLeft + availRight);
                        this.style.left = newLeft + "px";
                        break;
                    }
                    default:
                        return;
                }
            }

            this.dispatchChangeEvent();
>>>>>>> origin/master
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

    setX(x) {
        if (x < 0 || x > this.#parentBox.width - this.offsetWidth) return;
        this.style.left = x + "px";
    }

    setY(y) {
        if (y < 0 || y > this.#parentBox.height - this.offsetHeight) return;
        this.style.top = y + "px";
    }

    setWidth(width) {
        if (width < MIN_SIZE || width > this.#parentBox.width - this.offsetLeft) return;
        this.style.width = width + "px";
    }

    setHeight(height) {
        if (height < MIN_SIZE || height > this.#parentBox.height - this.offsetTop) return;
        this.style.height = height + "px";
    }
}

customElements.define("area-selector", AreaSelector);
